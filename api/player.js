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
