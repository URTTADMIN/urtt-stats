import {
  createPlayerServiceClient,
  getPlayerSessionId,
  isSameOrigin,
} from "./_lib/player-session.js";

function json(response, status, body) {
  response.setHeader("Cache-Control", "no-store");
  return response.status(status).json(body);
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

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  const accountId = getPlayerSessionId(request);
  if (!accountId) return json(response, 401, { error: "Player session required" });

  try {
    const supabase = createPlayerServiceClient();
    if (request.method === "GET") {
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

    if (request.method !== "PUT") {
      response.setHeader("Allow", "GET, PUT");
      return json(response, 405, { error: "Method not allowed" });
    }
    if (!isSameOrigin(request)) return json(response, 403, { error: "Origin not allowed" });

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

    let currentCards = Array.isArray(account.card_collection) ? account.card_collection : [];
    let cardCollection = incomingCards;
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
    const preservedCards = currentEventCards.filter((card) => !submittedKeys.has(eventCardKey(card)));
    cardCollection = [...cardCollection, ...preservedCards];

    const { error } = await supabase
      .from("player_accounts")
      .update({
        card_collection: cardCollection,
        card_pack_stock: incomingStock,
        last_seen_at: new Date().toISOString(),
      })
      .eq("id", accountId)
      .select("id")
      .single();
    if (error) return json(response, 503, { error: "Could not save TCG state" });
    return json(response, 200, { ok: true });
  } catch (error) {
    console.error("Player TCG API failed:", error);
    return json(response, 503, { error: "TCG service temporarily unavailable" });
  }
}
