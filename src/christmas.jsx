import { useEffect, useMemo, useState } from "react";
import { supabase } from "./supabaseClient";

export const CHRISTMAS_EVENT_ID = "URTT_CHRISTMAS_2026";
export const DEFAULT_APPEARANCE = {
  activeTheme: "classic",
  snowEnabled: true,
  snowIntensity: "medium",
  decorationsEnabled: true,
  festiveAnimations: true,
  startAt: "2026-12-01T00:00:00+01:00",
  endAt: "2026-12-31T23:59:59+01:00",
};

async function callEventApi(action, { method = "GET", body = null, playerAccountId = null } = {}) {
  const { data } = await supabase.auth.getSession();
  const headers = { "Content-Type": "application/json" };
  if (data.session?.access_token) headers.Authorization = `Bearer ${data.session.access_token}`;
  const url = new URL("/api/public-data", window.location.origin);
  url.searchParams.set("resource", "christmas");
  if (method === "GET") {
    url.searchParams.set("action", action);
    if (playerAccountId) url.searchParams.set("playerAccountId", String(playerAccountId));
  }
  const response = await fetch(url, {
    method,
    credentials: "same-origin",
    headers,
    ...(method === "GET" ? {} : { body: JSON.stringify({ action, ...body, ...(playerAccountId ? { playerAccountId } : {}) }) }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "Le service de Noël est indisponible.");
  return payload;
}

function useChristmasEvent(playerId) {
  const [data, setData] = useState(null);
  const [entry, setEntry] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const refresh = async () => {
    try {
      setError("");
      const result = await callEventApi("public");
      setData(result);
      if (playerId) {
        const own = await callEventApi("me", { playerAccountId: playerId });
        setEntry(own.entry || null);
      } else setEntry(null);
    } catch (cause) {
      setError(cause.message);
    }
  };
  useEffect(() => { refresh(); }, [playerId]);
  const join = async () => {
    setBusy(true);
    setError("");
    try {
      await callEventApi("join", { method: "POST", playerAccountId: playerId });
      await refresh();
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  };
  return { data, entry, busy, error, join, refresh };
}

function getCountdown(target) {
  const remaining = Math.max(0, (new Date(target).getTime() || 0) - Date.now());
  const days = Math.floor(remaining / 86400000);
  const hours = Math.floor((remaining % 86400000) / 3600000);
  const minutes = Math.floor((remaining % 3600000) / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);
  return `${days} j ${String(hours).padStart(2, "0")} h ${String(minutes).padStart(2, "0")} min ${String(seconds).padStart(2, "0")} s`;
}

export function ChristmasPublicPage({ playerProfile }) {
  const { data, entry, busy, error, join, refresh } = useChristmasEvent(playerProfile?.id);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const event = data?.event;
  const nextDate = event?.registrationOpenAt || "2026-12-01T00:00:00+01:00";
  const registrationOpen = Boolean(event?.registrationEnabled && now >= Date.parse(event.registrationOpenAt) && now < Date.parse(event.registrationCloseAt));
  const days = Array.from({ length: 24 }, (_, index) => index + 1);

  return (
    <section className="urtt-christmas-page">
      <header className="urtt-christmas-hero">
        <span className="urtt-christmas-eyebrow">🎄 ÉVÉNEMENT URTT · DÉCEMBRE 2026</span>
        <h1>URTT Christmas 2026</h1>
        <p>24 jours de fête, une carte exclusive et la grande tombola de Noël.</p>
        <div className="urtt-christmas-countdown"><small>{registrationOpen ? "Clôture des inscriptions dans" : "Ouverture des inscriptions dans"}</small><strong>{getCountdown(registrationOpen ? event.registrationCloseAt : nextDate)}</strong></div>
        <div className="urtt-christmas-metrics"><span><strong>{data?.participantsCount ?? "—"}</strong> participants</span><span><strong>24</strong> jours de Noël</span><span><strong>5</strong> gagnants</span></div>
      </header>

      <div className="urtt-christmas-advent" aria-label="Calendrier de décembre">
        {days.map((day) => <span key={day} className={day === new Date(now).getDate() && new Date(now).getMonth() === 11 ? "is-today" : ""}>{day}</span>)}
      </div>

      <div className="urtt-christmas-grid">
        <article className="urtt-christmas-panel">
          <span className="urtt-christmas-icon">🎟️</span>
          <h2>La grande tombola</h2>
          <p>Une participation gratuite par compte. Aucun ticket supplémentaire et aucun avantage lié au nombre de participations.</p>
          <div className="urtt-christmas-prizes">
            {[{ rank: "1er", packs: 5, coins: 1000 }, { rank: "2e", packs: 3, coins: 500 }, { rank: "3e", packs: 2, coins: 300 }, { rank: "4e", packs: 1, coins: 200 }, { rank: "5e", packs: 1, coins: 100 }].map((prize) => <div key={prize.rank}><b>{prize.rank}</b><span>{prize.packs} pack{prize.packs > 1 ? "s" : ""} + {prize.coins.toLocaleString("fr-FR")} AREKCOINS</span></div>)}
          </div>
          {entry ? <p className="urtt-christmas-success" role="status">✓ Tu participes déjà à la tombola !</p> : playerProfile?.id ? <button type="button" disabled={!registrationOpen || busy} onClick={join} className="urtt-christmas-button">{busy ? "Inscription…" : registrationOpen ? "Participer à la tombola" : "Inscriptions fermées"}</button> : <p className="urtt-christmas-muted">Connecte-toi avec ton compte joueur depuis le bouton en haut à droite pour participer.</p>}
          {error && <p className="urtt-christmas-error" role="alert">{error}</p>}
          <small>Inscriptions prévues le 24 décembre, de 10 h à 18 h (heure de Paris). Tirage à 19 h.</small>
        </article>

        <article className="urtt-christmas-panel urtt-christmas-card-panel">
          <span className="urtt-christmas-icon">✨</span>
          <h2>Carte exclusive</h2>
          <p>Chaque participation validée recevra la carte événementielle URTT Christmas 2026, indépendamment du résultat du tirage.</p>
          <div className="urtt-xmas-card-preview"><span className="urtt-xmas-card-badge">XMAS</span><div className="urtt-xmas-card-art"><img src="/christmas-2026-card.svg" alt="Illustration URTT Christmas 2026" /></div><strong>URTT Christmas 2026</strong><small>Christmas Edition 2026</small></div>
        </article>
      </div>

      {data?.winners?.length > 0 && <article className="urtt-christmas-panel urtt-christmas-results"><span className="urtt-christmas-eyebrow">RÉSULTATS · {new Date(data.draw?.publishedAt || Date.now()).toLocaleDateString("fr-FR")}</span><h2>Les gagnants de la tombola</h2><div className="urtt-christmas-winners">{data.winners.map((winner) => <div key={winner.rank} className={`urtt-christmas-winner rank-${winner.rank}`}><b>{winner.rank === 1 ? "🥇" : winner.rank === 2 ? "🥈" : winner.rank === 3 ? "🥉" : `${winner.rank}e`}</b><strong>{winner.pseudo}</strong><span>{winner.packs} pack{winner.packs > 1 ? "s" : ""} · {winner.arekcoins.toLocaleString("fr-FR")} AREKCOINS</span></div>)}</div></article>}
      <button type="button" className="urtt-christmas-refresh" onClick={refresh}>Actualiser l’événement</button>
    </section>
  );
}

export function ChristmasEventAdminPanel() {
  const [event, setEvent] = useState(null);
  const [entries, setEntries] = useState([]);
  const [draw, setDraw] = useState(null);
  const [audit, setAudit] = useState([]);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const refresh = async () => {
    try {
      const result = await callEventApi("admin");
      setEvent(result.event);
      setEntries(result.entries || []);
      setDraw(result.draw || null);
      setAudit(result.audit || []);
    } catch (cause) { setError(cause.message); }
  };
  useEffect(() => { refresh(); }, []);
  const action = async (name, options = {}) => {
    if (["draw", "publish", "distribute"].includes(name) && !window.confirm({ draw: "Effectuer le tirage définitif ? Il ne pourra pas être relancé.", publish: "Publier les résultats de la tombola ?", distribute: "Distribuer les cartes et récompenses ? Les distributions déjà faites ne seront pas dupliquées." }[name])) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await callEventApi(name, { method: "POST", body: options });
      setMessage(result.message || "Modification enregistrée.");
      await refresh();
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  };
  const filteredEntries = useMemo(() => entries.filter((item) => String(item.pseudo_snapshot || "").toLowerCase().includes(search.toLowerCase())), [entries, search]);
  return <div className="urtt-christmas-admin">
    <article className="urtt-christmas-panel"><h2>🎄 Événement Christmas 2026</h2><p>{entries.length} participation{entries.length > 1 ? "s" : ""} enregistrée{entries.length > 1 ? "s" : ""}</p><div className="urtt-christmas-admin-actions"><button disabled={busy || event?.registrationEnabled} onClick={() => action("open")}>Ouvrir les inscriptions</button><button disabled={busy || !event?.registrationEnabled} onClick={() => action("close")}>Fermer les inscriptions</button><button disabled={busy || Boolean(draw)} onClick={() => action("draw")}>Effectuer le tirage</button><button disabled={busy || !draw || Boolean(draw.confirmedAt)} onClick={() => action("validate")}>Valider les résultats</button><button disabled={busy || !draw?.confirmedAt || Boolean(draw.publishedAt)} onClick={() => action("publish")}>Publier les résultats</button><button disabled={busy || !draw?.publishedAt} onClick={() => action("distribute")}>Distribuer cartes et récompenses</button></div>{message && <p className="urtt-christmas-success" role="status">{message}</p>}{error && <p className="urtt-christmas-error" role="alert">{error}</p>}<p className="urtt-christmas-muted">Les étapes sont enregistrées côté serveur. Le tirage et les distributions sont protégés contre les doublons.</p></article>
    {draw?.winners?.length > 0 && <article className="urtt-christmas-panel"><h3>{draw.publishedAt ? "Résultats publiés" : "Tirage à valider"}</h3>{draw.winners.map((winner) => <p key={winner.rank}>{winner.rank} · {winner.pseudo} — {winner.packs} packs, {winner.arekcoins} AREKCOINS</p>)}</article>}
    <article className="urtt-christmas-panel"><h3>Participants</h3><input className="urtt-christmas-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher un joueur"/><div className="urtt-christmas-entry-list">{filteredEntries.map((entry) => <div key={entry.id}><strong>{entry.pseudo_snapshot}</strong><span>{new Date(entry.entered_at).toLocaleString("fr-FR")}</span><label><input type="checkbox" checked={entry.valid} onChange={(event) => action("validate-entry", { entryId: entry.id, valid: event.target.checked })}/>Participation valide</label></div>)}{filteredEntries.length === 0 && <p className="urtt-christmas-muted">Aucun participant.</p>}</div></article>
    <article className="urtt-christmas-panel"><h3>Carte XMAS</h3><p>{event?.cardCount || 0} cartes distribuées sur {entries.filter((entry) => entry.valid).length} participants valides.</p><p className="urtt-christmas-muted">Les distributions déjà effectuées peuvent être relancées sans créer de doublon.</p></article>
    <article className="urtt-christmas-panel"><h3>Historique des opérations</h3><div className="urtt-christmas-entry-list">{audit.map((item) => <div key={item.id}><strong>{({ open: "Ouverture des inscriptions", close: "Fermeture des inscriptions", draw: "Tirage réalisé", validate: "Résultats validés", publish: "Résultats publiés", distribute: "Récompenses distribuées", "validate-entry": "Participation modifiée" })[item.action] || item.action}</strong><span>{new Date(item.created_at).toLocaleString("fr-FR")}</span><span>{item.actor_email}</span></div>)}{audit.length === 0 && <p className="urtt-christmas-muted">Aucune opération enregistrée pour le moment.</p>}</div></article>
  </div>;
}

export function AppearanceAdminPanel({ appearance = DEFAULT_APPEARANCE, onUpdate, isSaving, onPreview }) {
  const settings = { ...DEFAULT_APPEARANCE, ...(appearance || {}) };
  const [preview, setPreview] = useState("");
  const update = (key, value) => onUpdate({ ...settings, [key]: value });
  return <div className="urtt-christmas-admin">
    {[{ id: "classic", name: "Thème classique", description: "L’apparence habituelle d’URTT Stats.", icon: "🏁" }, { id: "christmas", name: "Christmas 2026", description: "Vert sapin, rouge profond, doré et neige animée.", icon: "🎄" }].map((theme) => <article key={theme.id} className={`urtt-christmas-panel urtt-theme-choice ${settings.activeTheme === theme.id ? "is-active" : ""}`}><span className="urtt-christmas-icon">{theme.icon}</span><h2>{theme.name}</h2><p>{theme.description}</p>{settings.activeTheme === theme.id && <b className="urtt-christmas-success">Thème actif</b>}<div className="urtt-christmas-admin-actions"><button disabled={isSaving || settings.activeTheme === theme.id} onClick={() => update("activeTheme", theme.id)}>Activer ce thème</button><button onClick={() => { const next = preview === theme.id ? "" : theme.id; setPreview(next); onPreview(next); }}>{preview === theme.id ? "Terminer l’aperçu" : "Prévisualiser"}</button></div></article>)}
    <article className="urtt-christmas-panel"><h2>Réglages de Noël</h2><label className="urtt-christmas-option"><input type="checkbox" checked={settings.snowEnabled} onChange={(event) => update("snowEnabled", event.target.checked)}/>Neige animée</label><label className="urtt-christmas-option">Intensité<select value={settings.snowIntensity} onChange={(event) => update("snowIntensity", event.target.value)}><option value="low">Faible</option><option value="medium">Moyenne</option><option value="high">Élevée</option></select></label><label className="urtt-christmas-option"><input type="checkbox" checked={settings.decorationsEnabled} onChange={(event) => update("decorationsEnabled", event.target.checked)}/>Décorations de Noël</label><label className="urtt-christmas-option"><input type="checkbox" checked={settings.festiveAnimations} onChange={(event) => update("festiveAnimations", event.target.checked)}/>Animations festives</label><p className="urtt-christmas-muted">Retour automatique au thème classique après le 31 décembre 2026.</p></article>
  </div>;
}

export function ChristmasBackdrop({ active = false, appearance = DEFAULT_APPEARANCE }) {
  useEffect(() => {
    if (!active || !appearance.snowEnabled || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const canvas = document.getElementById("urtt-christmas-snow");
    const context = canvas?.getContext("2d", { alpha: true });
    if (!canvas || !context) return undefined;
    let frame = 0;
    let flakes = [];
    let width = 0;
    let height = 0;
    const countForScreen = () => Math.min(appearance.snowIntensity === "high" ? 100 : appearance.snowIntensity === "low" ? 34 : 62, Math.max(18, Math.round(window.innerWidth / 16)));
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth; height = window.innerHeight;
      canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`; canvas.style.height = `${height}px`;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      flakes = Array.from({ length: countForScreen() }, () => ({ x: Math.random() * width, y: Math.random() * height, radius: 1 + Math.random() * 2.6, speed: .35 + Math.random() * 1.05, drift: (Math.random() - .5) * .35, phase: Math.random() * 6.3 }));
    };
    const draw = () => {
      context.clearRect(0, 0, width, height);
      for (const flake of flakes) {
        flake.y += flake.speed; flake.x += flake.drift + Math.sin(flake.phase + flake.y / 55) * .25;
        if (flake.y > height + 6) { flake.y = -5; flake.x = Math.random() * width; }
        if (flake.x < -5) flake.x = width + 5; else if (flake.x > width + 5) flake.x = -5;
        context.beginPath(); context.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2);
        context.fillStyle = `rgba(255,255,255,${.28 + flake.radius / 8})`; context.fill();
      }
      frame = window.requestAnimationFrame(draw);
    };
    resize(); draw();
    window.addEventListener("resize", resize, { passive: true });
    return () => { window.cancelAnimationFrame(frame); window.removeEventListener("resize", resize); context.clearRect(0, 0, width, height); };
  }, [active, appearance.snowEnabled, appearance.snowIntensity]);
  return active ? <><canvas id="urtt-christmas-snow" aria-hidden="true" className="urtt-christmas-snow" />{appearance.decorationsEnabled && <div className={`urtt-christmas-garland${appearance.festiveAnimations ? " is-animated" : ""}`} aria-hidden="true">✦ · ● · ✧ · ● · ✦ · ● · ✧ · ● · ✦</div>}</> : null;
}

