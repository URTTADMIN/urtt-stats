import { randomInt } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const EVENT_ID = "URTT_CHRISTMAS_2026";
const PRIZES = [
  { rank: 1, packs: 5, arekcoins: 1000 },
  { rank: 2, packs: 3, arekcoins: 500 },
  { rank: 3, packs: 2, arekcoins: 300 },
  { rank: 4, packs: 1, arekcoins: 200 },
  { rank: 5, packs: 1, arekcoins: 100 },
];

function json(response, status, body) {
  response.setHeader("Cache-Control", "no-store");
  return response.status(status).json(body);
}

function isSameOrigin(request) {
  try { return new URL(request.headers.origin).host === request.headers.host; }
  catch { return false; }
}

function shuffle(items) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = randomInt(index + 1);
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

async function getEvent(supabase) {
  const { data, error } = await supabase.from("christmas_events")
    .select("event_id,title,registration_enabled,registration_open_at,registration_close_at,draw_at,announce_at,distribute_at,card_payload")
    .eq("event_id", EVENT_ID).maybeSingle();
  if (error || !data) throw new Error("Configuration de l’événement indisponible.");
  return data;
}

async function getAdmin(request, supabase) {
  const token = String(request.headers.authorization || "").match(/^Bearer\s+(.+)$/i)?.[1] || "";
  if (!token) return null;
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user?.email) return null;
  const email = data.user.email.trim().toLowerCase();
  if (email === "kolti@urtt.fr") return data.user;
  const { data: permission, error: permissionError } = await supabase.from("admin_permissions")
    .select("allowed_pages").ilike("user_email", email).maybeSingle();
  return !permissionError && permission?.allowed_pages?.includes("christmas-event") ? data.user : null;
}

async function audit(supabase, admin, action, details = {}) {
  const { error } = await supabase.from("christmas_event_audit").insert({
    event_id: EVENT_ID, actor_email: String(admin?.email || "admin").toLowerCase(), action, details,
  });
  if (error) console.warn("Christmas audit write failed:", error.message);
}

async function handleGet(request, response, supabase) {
  const action = String(request.query?.action || "public");
  if (action === "public") {
    const event = await getEvent(supabase);
    const [{ count, error: entriesError }, { data: draw, error: drawError }, { count: cardCount }] = await Promise.all([
      supabase.from("christmas_entries").select("id", { count: "exact", head: true }).eq("event_id", EVENT_ID).eq("valid", true),
      supabase.from("christmas_draws").select("winners,published_at").eq("event_id", EVENT_ID).maybeSingle(),
      supabase.from("christmas_reward_grants").select("id", { count: "exact", head: true }).eq("event_id", EVENT_ID).eq("reward_kind", "xmas_card"),
    ]);
    if (entriesError || drawError) return json(response, 503, { error: "Impossible de charger l’événement." });
    const published = Boolean(draw?.published_at && Date.now() >= Date.parse(event.announce_at));
    return json(response, 200, {
      event: {
        eventId: event.event_id, title: event.title, registrationEnabled: event.registration_enabled,
        registrationOpenAt: event.registration_open_at, registrationCloseAt: event.registration_close_at,
        drawAt: event.draw_at, announceAt: event.announce_at, distributeAt: event.distribute_at,
      },
      participantsCount: count || 0, cardCount: cardCount || 0,
      draw: published ? { publishedAt: draw.published_at } : null,
      winners: published ? (draw.winners || []).map(({ rank, pseudo, packs, arekcoins }) => ({ rank, pseudo, packs, arekcoins })) : [],
    });
  }
  const accountId = Number(request.query?.playerAccountId);
  if (action === "me") {
    if (!Number.isSafeInteger(accountId) || accountId < 1) return json(response, 200, { entry: null });
    const { data, error } = await supabase.from("christmas_entries").select("id,event_id,entered_at,valid")
      .eq("event_id", EVENT_ID).eq("player_account_id", accountId).maybeSingle();
    if (error) return json(response, 503, { error: "Impossible de vérifier ta participation." });
    return json(response, 200, { entry: data || null });
  }
  if (action !== "admin") return json(response, 400, { error: "Action inconnue." });
  if (!await getAdmin(request, supabase)) return json(response, 403, { error: "Accès admin refusé." });
  const event = await getEvent(supabase);
  const [{ data: entries, error: entriesError }, { data: draw, error: drawError }, { count: cardCount }, { data: auditRows, error: auditError }] = await Promise.all([
    supabase.from("christmas_entries").select("id,player_account_id,pseudo_snapshot,entered_at,valid,validity_note").eq("event_id", EVENT_ID).order("entered_at"),
    supabase.from("christmas_draws").select("winners,drawn_at,confirmed_at,published_at").eq("event_id", EVENT_ID).maybeSingle(),
    supabase.from("christmas_reward_grants").select("id", { count: "exact", head: true }).eq("event_id", EVENT_ID).eq("reward_kind", "xmas_card"),
    supabase.from("christmas_event_audit").select("id,actor_email,action,details,created_at").eq("event_id", EVENT_ID).order("created_at", { ascending: false }).limit(100),
  ]);
  if (entriesError || drawError || auditError) return json(response, 503, { error: "Impossible de charger les données admin." });
  return json(response, 200, {
    event: {
      ...event, registrationEnabled: event.registration_enabled,
      registrationOpenAt: event.registration_open_at, registrationCloseAt: event.registration_close_at,
      drawAt: event.draw_at, announceAt: event.announce_at, distributeAt: event.distribute_at,
    }, entries: entries || [], draw: draw || null, cardCount: cardCount || 0, audit: auditRows || [],
  });
}

async function handlePost(request, response, supabase) {
  if (!isSameOrigin(request)) return json(response, 403, { error: "Origine non autorisée." });
  const action = String(request.body?.action || "");
  const accountId = Number(request.body?.playerAccountId);
  if (action === "join") {
    if (!Number.isSafeInteger(accountId) || accountId < 1) return json(response, 400, { error: "Compte joueur manquant." });
    const event = await getEvent(supabase);
    const now = Date.now();
    if (!event.registration_enabled || now < Date.parse(event.registration_open_at) || now >= Date.parse(event.registration_close_at)) {
      return json(response, 409, { error: "Les inscriptions à la tombola sont fermées." });
    }
    const { data: account, error: accountError } = await supabase.from("player_accounts").select("pseudo").eq("id", accountId).maybeSingle();
    if (accountError || !account) return json(response, 404, { error: "Compte joueur introuvable." });
    const { error } = await supabase.from("christmas_entries").insert({ event_id: EVENT_ID, player_account_id: accountId, pseudo_snapshot: account.pseudo });
    if (error?.code === "23505") return json(response, 200, { ok: true, alreadyJoined: true, message: "Tu participes déjà à la tombola !" });
    if (error) return json(response, 503, { error: "Impossible d’enregistrer ta participation." });
    return json(response, 201, { ok: true, message: "Ta participation est enregistrée !" });
  }

  const admin = await getAdmin(request, supabase);
  if (!admin) return json(response, 403, { error: "Accès admin refusé." });
  const event = await getEvent(supabase);
  if (["open", "close"].includes(action)) {
    const { error } = await supabase.from("christmas_events").update({ registration_enabled: action === "open", updated_at: new Date().toISOString() }).eq("event_id", EVENT_ID);
    if (error) return json(response, 503, { error: "Impossible de modifier les inscriptions." });
    await audit(supabase, admin, action);
    return json(response, 200, { ok: true, message: action === "open" ? "Inscriptions ouvertes." : "Inscriptions fermées." });
  }
  if (action === "validate-entry") {
    const { data: draw } = await supabase.from("christmas_draws").select("event_id").eq("event_id", EVENT_ID).maybeSingle();
    if (draw) return json(response, 409, { error: "Les participations sont verrouillées après le tirage." });
    const entryId = Number(request.body?.entryId);
    const valid = Boolean(request.body?.valid);
    const { error } = await supabase.from("christmas_entries").update({ valid, validity_note: valid ? null : "Invalidée par un administrateur." }).eq("id", entryId).eq("event_id", EVENT_ID);
    if (error) return json(response, 503, { error: "Impossible de modifier cette participation." });
    await audit(supabase, admin, action, { entryId, valid });
    return json(response, 200, { ok: true, message: "Participation mise à jour." });
  }
  if (action === "draw") {
    if (Date.now() < Date.parse(event.registration_close_at)) return json(response, 409, { error: "Le tirage sera disponible après la fermeture des inscriptions." });
    const { data: existing } = await supabase.from("christmas_draws").select("winners,drawn_at,confirmed_at,published_at").eq("event_id", EVENT_ID).maybeSingle();
    if (existing) return json(response, 200, { ok: true, draw: existing, message: "Le tirage existe déjà." });
    const { data: entries, error } = await supabase.from("christmas_entries").select("player_account_id,pseudo_snapshot").eq("event_id", EVENT_ID).eq("valid", true);
    if (error) return json(response, 503, { error: "Impossible de récupérer les participants." });
    const winners = shuffle(entries || []).slice(0, PRIZES.length).map((entry, index) => ({ ...PRIZES[index], pseudo: entry.pseudo_snapshot, playerAccountId: entry.player_account_id }));
    if (!winners.length) return json(response, 409, { error: "Aucune participation valide." });
    const { data: saved, error: saveError } = await supabase.from("christmas_draws").insert({ event_id: EVENT_ID, winners }).select("winners,drawn_at,confirmed_at,published_at").single();
    if (saveError?.code === "23505") return json(response, 200, { ok: true, message: "Le tirage a déjà été enregistré." });
    if (saveError) return json(response, 503, { error: "Impossible d’enregistrer le tirage." });
    await audit(supabase, admin, action, { participants: entries?.length || 0 });
    return json(response, 200, { ok: true, draw: saved, message: "Tirage réalisé. Vérifie les résultats." });
  }
  if (["validate", "publish"].includes(action)) {
    const { data: draw } = await supabase.from("christmas_draws").select("event_id,confirmed_at,published_at").eq("event_id", EVENT_ID).maybeSingle();
    if (!draw) return json(response, 409, { error: "Effectue d’abord le tirage." });
    if (action === "publish" && (!draw.confirmed_at || Date.now() < Date.parse(event.announce_at))) return json(response, 409, { error: "Valide les résultats ; leur publication est prévue le 24 décembre à 19 h 15." });
    const patch = action === "validate" ? { confirmed_at: draw.confirmed_at || new Date().toISOString() } : { published_at: draw.published_at || new Date().toISOString() };
    const { error } = await supabase.from("christmas_draws").update(patch).eq("event_id", EVENT_ID);
    if (error) return json(response, 503, { error: "Impossible d’enregistrer cette étape." });
    await audit(supabase, admin, action);
    return json(response, 200, { ok: true, message: action === "validate" ? "Résultats validés." : "Résultats publiés." });
  }
  if (action === "distribute") {
    const { data: draw, error: drawError } = await supabase.from("christmas_draws").select("winners,published_at").eq("event_id", EVENT_ID).maybeSingle();
    if (drawError || !draw?.published_at || Date.now() < Date.parse(event.distribute_at)) return json(response, 409, { error: "La distribution suit la publication des résultats le 24 décembre à 19 h 30." });
    const { data: participants, error } = await supabase.from("christmas_entries").select("player_account_id").eq("event_id", EVENT_ID).eq("valid", true);
    if (error) return json(response, 503, { error: "Impossible de charger les participants." });
    const winners = new Map((draw.winners || []).map((winner) => [String(winner.playerAccountId), winner]));
    for (const participant of participants || []) {
      const rewards = [{ kind: "xmas_card", quantity: 1 }];
      const prize = winners.get(String(participant.player_account_id));
      if (prize) rewards.push({ kind: "packs", quantity: prize.packs }, { kind: "arekcoins", quantity: prize.arekcoins });
      for (const reward of rewards) {
        const { error: rewardError } = await supabase.rpc("grant_christmas_reward", {
          p_event_id: EVENT_ID, p_player_account_id: participant.player_account_id,
          p_reward_kind: reward.kind, p_quantity: reward.quantity,
        });
        if (rewardError) return json(response, 503, { error: `Distribution interrompue pour le compte ${participant.player_account_id}. Une relance évitera les doublons.` });
      }
    }
    await audit(supabase, admin, action, { participants: participants?.length || 0, winners: draw.winners?.length || 0 });
    return json(response, 200, { ok: true, message: `Carte XMAS distribuée à ${participants?.length || 0} participant(s).` });
  }
  return json(response, 400, { error: "Action admin inconnue." });
}

export async function handleChristmasEvent(request, response) {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return json(response, 503, { error: "Le service de l’événement n’est pas configuré." });
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    if (request.method === "GET") return await handleGet(request, response, supabase);
    if (request.method === "POST") return await handlePost(request, response, supabase);
    return json(response, 405, { error: "Méthode non autorisée." });
  } catch (error) {
    console.error("Christmas event API failed:", error);
    return json(response, 503, { error: "Le service de l’événement est indisponible." });
  }
}

