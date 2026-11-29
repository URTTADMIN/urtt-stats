import { randomInt } from "node:crypto";
import {
  checkLoginThrottle,
  clearPlayerSessionCookie,
  createPlayerServiceClient,
  getPlayerSessionId,
  isSameOrigin,
  profileColumns,
  recordLoginAttempt,
  setPlayerSessionCookie,
} from "../lib/player-session.js";

function json(response, status, body) {
  response.setHeader("Cache-Control", "no-store");
  return response.status(status).json(body);
}

function wantsCollection(request) {
  return request.query?.includeCollection === "1" || request.body?.includeCollection === true;
}

function cleanEasterEggs(value) {
  return Array.isArray(value)
    ? [...new Set(value.map((item) => String(item || "").trim()).filter(Boolean))].slice(0, 100)
    : [];
}

function isEventCard(card) {
  const rarity = String(card?.rarity?.id || card?.rarityId || "").toUpperCase();
  const eventId = String(card?.eventId || "").toUpperCase();
  const cardKey = String(card?.cardId || card?.id || "").toLowerCase();
  return rarity === "XMAS" || eventId === "URTT_CHRISTMAS_2026" || cardKey.includes("urtt-christmas-2026");
}

function eventCardKey(card) {
  return String(card?.cardId || card?.id || "");
}

const CHRISTMAS_EVENT_ID = "URTT_CHRISTMAS_2026";
const CHRISTMAS_PRIZES = [
  { rank: 1, packs: 5, arekcoins: 1000 },
  { rank: 2, packs: 3, arekcoins: 500 },
  { rank: 3, packs: 2, arekcoins: 300 },
  { rank: 4, packs: 1, arekcoins: 200 },
  { rank: 5, packs: 1, arekcoins: 100 },
];

function shuffleSecurely(items) {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

async function getChristmasAdmin(request, supabase) {
  const token = String(request.headers.authorization || "").match(/^Bearer\s+(.+)$/i)?.[1] || "";
  if (!token) return null;
  const { data, error } = await supabase.auth.getUser(token);
  const user = data?.user;
  if (error || !user?.email) return null;
  const email = user.email.trim().toLowerCase();
  if (email === "kolti@urtt.fr") return user;
  const { data: permission, error: permissionError } = await supabase
    .from("admin_permissions")
    .select("allowed_pages")
    .ilike("user_email", email)
    .maybeSingle();
  if (permissionError || !permission?.allowed_pages?.includes("christmas-event")) return null;
  return user;
}

async function getChristmasEvent(supabase) {
  const { data, error } = await supabase.from("christmas_events")
    .select("event_id,title,registration_enabled,registration_open_at,registration_close_at,draw_at,announce_at,distribute_at,card_payload")
    .eq("event_id", CHRISTMAS_EVENT_ID)
    .maybeSingle();
  if (error || !data) throw new Error("La configuration de l’événement de Noël est indisponible.");
  return data;
}

async function recordChristmasAdminAction(supabase, admin, action, details = {}) {
  const { error } = await supabase.from("christmas_event_audit").insert({
    event_id: CHRISTMAS_EVENT_ID,
    actor_email: String(admin?.email || "admin").toLowerCase(),
    action,
    details,
  });
  if (error) console.warn("Christmas admin audit write failed:", error.message);
}

async function handleChristmasGet(request, response, supabase) {
  const action = String(request.query?.action || "public");
  if (action === "public") {
    const event = await getChristmasEvent(supabase);
    const [{ count, error: countError }, { data: draw, error: drawError }, { count: cardCount }] = await Promise.all([
      supabase.from("christmas_entries").select("id", { count: "exact", head: true }).eq("event_id", CHRISTMAS_EVENT_ID).eq("valid", true),
      supabase.from("christmas_draws").select("winners,drawn_at,confirmed_at,published_at").eq("event_id", CHRISTMAS_EVENT_ID).maybeSingle(),
      supabase.from("christmas_reward_grants").select("id", { count: "exact", head: true }).eq("event_id", CHRISTMAS_EVENT_ID).eq("reward_kind", "xmas_card"),
    ]);
    if (countError || drawError) return json(response, 503, { error: "Impossible de charger l’événement de Noël." });
    const published = Boolean(draw?.published_at && new Date() >= new Date(event.announce_at));
    return json(response, 200, {
      event: {
        ...event,
        registrationEnabled: event.registration_enabled,
        registrationOpenAt: event.registration_open_at,
        registrationCloseAt: event.registration_close_at,
        drawAt: event.draw_at,
        announceAt: event.announce_at,
        distributeAt: event.distribute_at,
        registration_enabled: undefined,
      },
      participantsCount: count || 0,
      cardCount: cardCount || 0,
      draw: published ? { publishedAt: draw.published_at } : null,
      // Public results must not expose internal player account identifiers.
      winners: published ? (draw.winners || []).map(({ rank, pseudo, packs, arekcoins }) => ({ rank, pseudo, packs, arekcoins })) : [],
    });
  }
  if (action === "me") {
    const accountId = getPlayerSessionId(request);
    if (!accountId) return json(response, 401, { error: "Connecte-toi à ton compte joueur pour participer." });
    const { data, error } = await supabase.from("christmas_entries")
      .select("id,event_id,entered_at,valid")
      .eq("event_id", CHRISTMAS_EVENT_ID)
      .eq("player_account_id", accountId)
      .maybeSingle();
    if (error) return json(response, 503, { error: "Impossible de vérifier ta participation." });
    return json(response, 200, { entry: data || null });
  }
  if (action === "admin") {
    if (!await getChristmasAdmin(request, supabase)) return json(response, 403, { error: "Accès admin Christmas refusé." });
    const event = await getChristmasEvent(supabase);
    const [{ data: entries, error: entriesError }, { data: draw, error: drawError }, { count: cardCount }, { data: audit, error: auditError }] = await Promise.all([
      supabase.from("christmas_entries").select("id,player_account_id,pseudo_snapshot,entered_at,valid,validity_note").eq("event_id", CHRISTMAS_EVENT_ID).order("entered_at", { ascending: true }),
      supabase.from("christmas_draws").select("winners,drawn_at,confirmed_at,published_at").eq("event_id", CHRISTMAS_EVENT_ID).maybeSingle(),
      supabase.from("christmas_reward_grants").select("id", { count: "exact", head: true }).eq("event_id", CHRISTMAS_EVENT_ID).eq("reward_kind", "xmas_card"),
      supabase.from("christmas_event_audit").select("id,actor_email,action,details,created_at").eq("event_id", CHRISTMAS_EVENT_ID).order("created_at", { ascending: false }).limit(100),
    ]);
    if (entriesError || drawError || auditError) return json(response, 503, { error: "Impossible de charger les données admin Christmas." });
    const eventForUi = {
      ...event,
      registrationEnabled: event.registration_enabled,
      registrationOpenAt: event.registration_open_at,
      registrationCloseAt: event.registration_close_at,
      drawAt: event.draw_at,
      announceAt: event.announce_at,
      distributeAt: event.distribute_at,
    };
    return json(response, 200, { event: eventForUi, entries: entries || [], draw: draw || null, cardCount: cardCount || 0, audit: audit || [] });
  }
  return json(response, 400, { error: "Action Christmas inconnue." });
}

async function handleChristmasPost(request, response, supabase) {
  if (!isSameOrigin(request)) return json(response, 403, { error: "Origin not allowed" });
  const action = String(request.body?.action || "");
  if (action === "join") {
    const accountId = getPlayerSessionId(request);
    if (!accountId) return json(response, 401, { error: "Connecte-toi à ton compte joueur pour participer." });
    const event = await getChristmasEvent(supabase);
    const now = Date.now();
    if (!event.registration_enabled || now < Date.parse(event.registration_open_at) || now >= Date.parse(event.registration_close_at)) {
      return json(response, 409, { error: "Les inscriptions à la tombola sont fermées." });
    }
    const { data: account, error: accountError } = await supabase.from("player_accounts").select("pseudo").eq("id", accountId).maybeSingle();
    if (accountError || !account) return json(response, 401, { error: "Compte joueur introuvable." });
    const { error } = await supabase.from("christmas_entries").insert({ event_id: CHRISTMAS_EVENT_ID, player_account_id: accountId, pseudo_snapshot: account.pseudo });
    if (error?.code === "23505") return json(response, 200, { ok: true, alreadyJoined: true, message: "Tu participes déjà à la tombola !" });
    if (error) return json(response, 503, { error: "Impossible d’enregistrer ta participation." });
    return json(response, 201, { ok: true, message: "Ta participation à la tombola est enregistrée !" });
  }

  const admin = await getChristmasAdmin(request, supabase);
  if (!admin) return json(response, 403, { error: "Accès admin Christmas refusé." });
  const event = await getChristmasEvent(supabase);
  if (["open", "close"].includes(action)) {
    const { error } = await supabase.from("christmas_events").update({ registration_enabled: action === "open", updated_at: new Date().toISOString() }).eq("event_id", CHRISTMAS_EVENT_ID);
    if (error) return json(response, 503, { error: "Impossible de modifier les inscriptions." });
    await recordChristmasAdminAction(supabase, admin, action);
    return json(response, 200, { ok: true, message: action === "open" ? "Inscriptions ouvertes." : "Inscriptions fermées." });
  }
  if (action === "validate-entry") {
    const { data: existingDraw } = await supabase.from("christmas_draws").select("event_id").eq("event_id", CHRISTMAS_EVENT_ID).maybeSingle();
    if (existingDraw) return json(response, 409, { error: "Les participations sont verrouillées après le tirage." });
    const entryId = Number(request.body?.entryId);
    const { error } = await supabase.from("christmas_entries").update({ valid: Boolean(request.body?.valid), validity_note: request.body?.valid ? null : "Invalidée par un administrateur." }).eq("id", entryId).eq("event_id", CHRISTMAS_EVENT_ID);
    if (error) return json(response, 503, { error: "Impossible de modifier cette participation." });
    await recordChristmasAdminAction(supabase, admin, action, { entryId, valid: Boolean(request.body?.valid) });
    return json(response, 200, { ok: true, message: "Participation mise à jour." });
  }
  if (action === "draw") {
    if (Date.now() < Date.parse(event.registration_close_at)) return json(response, 409, { error: "Le tirage sera disponible après la fermeture des inscriptions." });
    const { data: previous } = await supabase.from("christmas_draws").select("winners,drawn_at,confirmed_at,published_at").eq("event_id", CHRISTMAS_EVENT_ID).maybeSingle();
    if (previous) return json(response, 200, { ok: true, draw: previous, message: "Le tirage existe déjà ; aucun nouveau tirage n’a été lancé." });
    const { data: entries, error } = await supabase.from("christmas_entries").select("player_account_id,pseudo_snapshot").eq("event_id", CHRISTMAS_EVENT_ID).eq("valid", true);
    if (error) return json(response, 503, { error: "Impossible de récupérer les participants valides." });
    const selected = shuffleSecurely(entries || []).slice(0, CHRISTMAS_PRIZES.length).map((entry, index) => ({ ...CHRISTMAS_PRIZES[index], pseudo: entry.pseudo_snapshot, playerAccountId: entry.player_account_id }));
    if (!selected.length) return json(response, 409, { error: "Aucune participation valide pour effectuer le tirage." });
    const { data: draw, error: drawError } = await supabase.from("christmas_draws").insert({ event_id: CHRISTMAS_EVENT_ID, winners: selected }).select("winners,drawn_at,confirmed_at,published_at").single();
    if (drawError?.code === "23505") {
      const { data: existing } = await supabase.from("christmas_draws").select("winners,drawn_at,confirmed_at,published_at").eq("event_id", CHRISTMAS_EVENT_ID).single();
      return json(response, 200, { ok: true, draw: existing, message: "Le tirage a déjà été enregistré." });
    }
    if (drawError) return json(response, 503, { error: "Impossible d’enregistrer le tirage." });
    await recordChristmasAdminAction(supabase, admin, action, { validParticipants: entries?.length || 0, winners: selected.map((winner) => winner.playerAccountId) });
    return json(response, 200, { ok: true, draw, message: "Tirage effectué. Vérifie les résultats avant de les valider." });
  }
  if (action === "validate" || action === "publish") {
    const { data: draw, error: readError } = await supabase.from("christmas_draws").select("event_id,confirmed_at,published_at").eq("event_id", CHRISTMAS_EVENT_ID).maybeSingle();
    if (readError || !draw) return json(response, 409, { error: "Effectue d’abord le tirage." });
    if (action === "publish") {
      if (!draw.confirmed_at) return json(response, 409, { error: "Valide les résultats avant leur publication." });
      if (Date.now() < Date.parse(event.announce_at)) return json(response, 409, { error: "La publication est prévue le 24 décembre à 19 h 15." });
    }
    const patch = action === "validate" ? { confirmed_at: draw.confirmed_at || new Date().toISOString() } : { published_at: draw.published_at || new Date().toISOString() };
    const { error } = await supabase.from("christmas_draws").update(patch).eq("event_id", CHRISTMAS_EVENT_ID);
    if (error) return json(response, 503, { error: "Impossible d’enregistrer cette étape." });
    await recordChristmasAdminAction(supabase, admin, action);
    return json(response, 200, { ok: true, message: action === "validate" ? "Résultats validés." : "Résultats publiés." });
  }
  if (action === "distribute") {
    const { data: draw, error: drawError } = await supabase.from("christmas_draws").select("winners,confirmed_at,published_at").eq("event_id", CHRISTMAS_EVENT_ID).maybeSingle();
    if (drawError || !draw?.published_at) return json(response, 409, { error: "Les résultats doivent être publiés avant la distribution." });
    if (Date.now() < Date.parse(event.distribute_at)) return json(response, 409, { error: "La distribution est prévue le 24 décembre à 19 h 30." });
    const { data: participants, error: participantError } = await supabase.from("christmas_entries").select("player_account_id").eq("event_id", CHRISTMAS_EVENT_ID).eq("valid", true);
    if (participantError) return json(response, 503, { error: "Impossible de charger les participants valides." });
    const prizeByAccount = new Map((draw.winners || []).map((winner) => [String(winner.playerAccountId), winner]));
    for (const participant of participants || []) {
      const rewards = [{ kind: "xmas_card", quantity: 1 }];
      const prize = prizeByAccount.get(String(participant.player_account_id));
      if (prize) rewards.push({ kind: "packs", quantity: prize.packs }, { kind: "arekcoins", quantity: prize.arekcoins });
      for (const reward of rewards) {
        const { error } = await supabase.rpc("grant_christmas_reward", {
          p_event_id: CHRISTMAS_EVENT_ID,
          p_player_account_id: participant.player_account_id,
          p_reward_kind: reward.kind,
          p_quantity: reward.quantity,
        });
        if (error) return json(response, 503, { error: `Distribution interrompue pour le compte ${participant.player_account_id}. La relancer reprendra sans doublon.` });
      }
    }
    await recordChristmasAdminAction(supabase, admin, action, { participants: participants?.length || 0, winners: draw.winners?.length || 0 });
    return json(response, 200, { ok: true, message: `Carte XMAS distribuée à ${participants?.length || 0} participant(s) valide(s). Récompenses des gagnants distribuées.` });
  }
  return json(response, 400, { error: "Action admin Christmas inconnue." });
}

async function handleGet(request, response, supabase) {
  const action = String(request.query?.action || "session");
  const accountId = getPlayerSessionId(request);
  if (!accountId) return json(response, 401, { error: "Player session required" });

  if (action === "tcg") {
    const { data, error } = await supabase
      .from("player_accounts")
      .select("id,card_collection,card_pack_stock")
      .eq("id", accountId)
      .maybeSingle();
    if (error) return json(response, 503, { error: "Could not load TCG state" });
    if (!data) return json(response, 404, { error: "Player account not found" });
    return json(response, 200, {
      cardCollection: Array.isArray(data.card_collection) ? data.card_collection : [],
      cardPackStock: data.card_pack_stock || {},
    });
  }
  if (action !== "session") return json(response, 400, { error: "Unknown player action" });

  const { data, error } = await supabase
    .from("player_accounts")
    .select(profileColumns(wantsCollection(request)))
    .eq("id", accountId)
    .maybeSingle();
  if (error) return json(response, 503, { error: "Could not load player account" });
  if (!data) {
    clearPlayerSessionCookie(response);
    return json(response, 401, { error: "Player account not found" });
  }
  return json(response, 200, { profile: data });
}

async function handleTcgSave(request, response, supabase) {
  if (!isSameOrigin(request)) return json(response, 403, { error: "Origin not allowed" });
  const accountId = getPlayerSessionId(request);
  if (!accountId) return json(response, 401, { error: "Player session required" });
  const incomingCards = request.body?.cardCollection;
  const incomingStock = request.body?.cardPackStock;
  if (!Array.isArray(incomingCards) || incomingCards.length > 10000 || !incomingStock || typeof incomingStock !== "object" || Array.isArray(incomingStock)) {
    return json(response, 400, { error: "Invalid TCG data" });
  }

  const { data: account, error: readError } = await supabase
    .from("player_accounts")
    .select("card_collection,card_pack_stock")
    .eq("id", accountId)
    .maybeSingle();
  if (readError || !account) return json(response, 503, { error: "Could not verify current TCG state" });

  let cardCollection = incomingCards;
  const currentCards = Array.isArray(account.card_collection) ? account.card_collection : [];
  const currentStock = account.card_pack_stock || {};
  const latestObtainedAt = incomingCards.reduce((latest, card) => Math.max(latest, Number(card?.obtainedAtMs) || 0), 0);
  const resetAt = Number(currentStock.cardCollectionResetAt) || 0;
  if (resetAt > (Number(incomingStock.cardCollectionResetAt) || 0) && resetAt > latestObtainedAt) {
    cardCollection = [];
    incomingStock.cardCollectionResetAt = resetAt;
  }

  const currentEventCards = currentCards.filter(isEventCard);
  const currentEventKeys = new Set(currentEventCards.map(eventCardKey));
  const submittedEventCards = cardCollection.filter(isEventCard);
  if (submittedEventCards.some((card) => !currentEventKeys.has(eventCardKey(card)))) {
    return json(response, 403, { error: "Event cards can only be granted by the event service" });
  }
  const submittedKeys = new Set(submittedEventCards.map(eventCardKey));
  cardCollection = [...cardCollection, ...currentEventCards.filter((card) => !submittedKeys.has(eventCardKey(card)))];

  const { error } = await supabase
    .from("player_accounts")
    .update({ card_collection: cardCollection, card_pack_stock: incomingStock, last_seen_at: new Date().toISOString() })
    .eq("id", accountId)
    .select("id")
    .single();
  if (error) return json(response, 503, { error: "Could not save TCG state" });
  return json(response, 200, { ok: true });
}

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  try {
    const supabase = createPlayerServiceClient();

    if (request.query?.resource === "christmas") {
      if (request.method === "GET") return await handleChristmasGet(request, response, supabase);
      if (request.method === "POST") return await handleChristmasPost(request, response, supabase);
      response.setHeader("Allow", "GET, POST");
      return json(response, 405, { error: "Method not allowed" });
    }

    if (request.method === "GET") return await handleGet(request, response, supabase);
    if (request.method === "PUT") return await handleTcgSave(request, response, supabase);
    if (request.method === "PATCH") {
      if (!isSameOrigin(request)) return json(response, 403, { error: "Origin not allowed" });
      const accountId = getPlayerSessionId(request);
      if (!accountId) return json(response, 401, { error: "Player session required" });
      if (request.body?.action !== "easter-eggs") return json(response, 400, { error: "Unknown player action" });
      const { error } = await supabase
        .from("player_accounts")
        .update({ unlocked_easter_eggs: cleanEasterEggs(request.body.unlockedEasterEggs), last_seen_at: new Date().toISOString() })
        .eq("id", accountId);
      if (error) return json(response, 503, { error: "Could not save player profile" });
      return json(response, 200, { ok: true });
    }

    if (request.method !== "POST") {
      response.setHeader("Allow", "GET, POST, PATCH, PUT");
      return json(response, 405, { error: "Method not allowed" });
    }
    if (!isSameOrigin(request)) return json(response, 403, { error: "Origin not allowed" });

    const action = String(request.body?.action || "");
    if (action === "logout") {
      clearPlayerSessionCookie(response);
      return json(response, 200, { ok: true });
    }

    const pseudo = String(request.body?.pseudo || "").trim();
    const throttle = await checkLoginThrottle(supabase, pseudo, request);
    if (!throttle.allowed) return json(response, 429, { error: "Trop de tentatives. Réessaie dans 15 minutes." });

    let data;
    let error;
    if (action === "signup") {
      const discordName = String(request.body?.discordName || "").trim();
      const accessCode = String(request.body?.accessCode || "");
      if (!pseudo || pseudo.length > 40 || !discordName || discordName.length > 80 || accessCode.length < 4 || accessCode.length > 128) {
        await recordLoginAttempt(supabase, throttle, false);
        return json(response, 400, { error: "Vérifie le pseudo, le nom Discord et le code secret (4 caractères minimum)." });
      }
      ({ data, error } = await supabase
        .from("player_accounts")
        .insert({ pseudo, discord_name: discordName, access_code: accessCode, last_seen_at: new Date().toISOString() })
        .select(profileColumns(wantsCollection(request)))
        .single());
    } else if (action === "login") {
      const accessCode = String(request.body?.accessCode || "");
      if (!pseudo || !accessCode) {
        await recordLoginAttempt(supabase, throttle, false);
        return json(response, 400, { error: "Entre ton pseudo et ton code secret." });
      }
      ({ data, error } = await supabase
        .from("player_accounts")
        .select(profileColumns(wantsCollection(request)))
        .eq("pseudo", pseudo)
        .eq("access_code", accessCode)
        .maybeSingle());
      if (data && !error) {
        const { error: seenError } = await supabase
          .from("player_accounts")
          .update({ last_seen_at: new Date().toISOString() })
          .eq("id", data.id);
        if (seenError) return json(response, 503, { error: "Impossible de mettre à jour le compte." });
      }
    } else {
      await recordLoginAttempt(supabase, throttle, false);
      return json(response, 400, { error: "Action de compte inconnue." });
    }

    if (error || !data) {
      await recordLoginAttempt(supabase, throttle, false);
      if (action === "signup" && error?.code === "23505") return json(response, 409, { error: "Ce pseudo est déjà utilisé." });
      if (action === "login" && !error) return json(response, 401, { error: "Pseudo ou code secret incorrect." });
      console.error("Player account operation failed:", error);
      return json(response, 503, { error: action === "signup" ? "Impossible de créer le compte joueur." : "Impossible de connecter le compte joueur." });
    }

    await recordLoginAttempt(supabase, throttle, true);
    setPlayerSessionCookie(response, data.id);
    return json(response, action === "signup" ? 201 : 200, { profile: data });
  } catch (error) {
    console.error("Player API failed:", error);
    return json(response, 503, { error: "Service de compte temporairement indisponible." });
  }
}

