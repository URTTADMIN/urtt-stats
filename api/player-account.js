import {
  checkLoginThrottle,
  clearPlayerSessionCookie,
  createPlayerServiceClient,
  getPlayerSessionId,
  isSameOrigin,
  profileColumns,
  recordLoginAttempt,
  setPlayerSessionCookie,
} from "./_lib/player-session.js";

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

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  const includeCollection = wantsCollection(request);

  try {
    const supabase = createPlayerServiceClient();

    if (request.method === "GET") {
      const accountId = getPlayerSessionId(request);
      if (!accountId) return json(response, 401, { error: "Player session required" });
      const { data, error } = await supabase
        .from("player_accounts")
        .select(profileColumns(includeCollection))
        .eq("id", accountId)
        .maybeSingle();
      if (error) return json(response, 503, { error: "Could not load player account" });
      if (!data) {
        clearPlayerSessionCookie(response);
        return json(response, 401, { error: "Player account not found" });
      }
      return json(response, 200, { profile: data });
    }

    if (request.method === "PATCH") {
      if (!isSameOrigin(request)) return json(response, 403, { error: "Origin not allowed" });
      const accountId = getPlayerSessionId(request);
      if (!accountId) return json(response, 401, { error: "Player session required" });
      const unlockedEasterEggs = cleanEasterEggs(request.body?.unlockedEasterEggs);
      const { error } = await supabase
        .from("player_accounts")
        .update({ unlocked_easter_eggs: unlockedEasterEggs, last_seen_at: new Date().toISOString() })
        .eq("id", accountId);
      if (error) return json(response, 503, { error: "Could not save player profile" });
      return json(response, 200, { ok: true });
    }

    if (request.method !== "POST") {
      response.setHeader("Allow", "GET, POST, PATCH");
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
        .select(profileColumns(includeCollection))
        .single());
    } else if (action === "login") {
      const accessCode = String(request.body?.accessCode || "");
      if (!pseudo || !accessCode) {
        await recordLoginAttempt(supabase, throttle, false);
        return json(response, 400, { error: "Entre ton pseudo et ton code secret." });
      }
      ({ data, error } = await supabase
        .from("player_accounts")
        .select(profileColumns(includeCollection))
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
    console.error("Player account API failed:", error);
    return json(response, 503, { error: "Service de compte temporairement indisponible." });
  }
}
