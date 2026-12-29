import { useState } from "react";

export function getDriverNumbersForSeason(numbers, category, season, includePending = false) {
  const history = numbers?.[category] || {};
  const round = (id) => Number(String(id).replace(/^S/i, "")) || 0;
  const result = {};
  Object.keys(history).filter((id) => round(id) <= round(season)).sort((a, b) => round(a) - round(b)).forEach((id) => {
    Object.entries(history[id] || {}).forEach(([number, driverId]) => {
      if (number !== "1" || id === season || driverId === "blocked" || (result[number] === "blocked" && driverId === null)) result[number] = driverId;
    });
  });
  if (includePending) return result;
  const confirmed = history[season] || {};
  return Object.fromEntries(Object.entries(result).filter(([number]) => Object.prototype.hasOwnProperty.call(confirmed, number)));
}

export function DriverNumbersPanel({ drivers, seasons, titles, numbers = {}, onSave, categories, initialSeason }) {
  const [category, setCategory] = useState(categories[0]?.id || "F1");
  const [season, setSeason] = useState(initialSeason);
  const [selected, setSelected] = useState(null);
  const [choice, setChoice] = useState("");
  const [message, setMessage] = useState("");
  const assignments = getDriverNumbersForSeason(numbers, category, season, true);
  const confirmed = numbers[category]?.[season] || {};
  const isPending = (number) => Boolean(assignments[number]) && !Object.prototype.hasOwnProperty.call(confirmed, number);
  const seasonOrder = (id) => Number(String(id).replace(/^S/i, "")) || 0;
  const previous = [...seasons].filter((item) => seasonOrder(item.id) < seasonOrder(season)).sort((a, b) => seasonOrder(b.id) - seasonOrder(a.id))[0];
  const champion = titles.find((title) => title.seasonId === previous?.id && title.categoryId === category)?.driverId;
  const eligible = drivers.filter((driver) => (driver.participations?.[season] || []).includes(category));
  const name = (id) => drivers.find((driver) => String(driver.id) === String(id))?.name || "Pilote inconnu";
  const save = (number, driverId) => {
    if (number === 1 && driverId && driverId !== "blocked" && String(driverId) !== String(champion)) return;
    if (number !== 1 && driverId && driverId !== "blocked" && Object.entries(assignments).some(([n, id]) => n !== "1" && Number(n) !== number && String(id) === String(driverId))) {
      setMessage("Ce pilote possède déjà un numéro permanent dans cette catégorie.");
      return;
    }
    const next = { ...numbers, [category]: { ...(numbers[category] || {}), [season]: { ...(numbers[category]?.[season] || {}), [number]: driverId || null } } };
    onSave("driverNumbers", next);
    setSelected(null);
    setMessage("");
  };
  const selectNumber = (number) => {
    setSelected(number);
    setChoice(assignments[number] === "blocked" ? "" : String(assignments[number] || ""));
    setMessage("");
  };
  const button = { background: "#252b3b", color: "white", border: "1px solid #475569", borderRadius: 10, padding: "10px 14px", cursor: "pointer" };
  return <section style={{ display: "grid", gap: 16, padding: 18, background: "#172033", borderRadius: 18, color: "#f1f5f9" }}>
    <h2 style={{ margin: 0 }}>Numéros de pilotes</h2>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
      <label>Catégorie <select style={button} value={category} onChange={(e) => { setCategory(e.target.value); setSelected(null); setMessage(""); }}>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label>Saison <select style={button} value={season} onChange={(e) => { setSeason(e.target.value); setSelected(null); setMessage(""); }}>{seasons.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
    </div>
    <p style={{ margin: 0 }}>Les cases jaunes attendent une décision pour cette saison. Clique dessus pour confirmer, bloquer ou libérer le numéro. Le numéro 1 est réservé au champion de la saison précédente.</p>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(78px, 1fr))", gap: 8 }}>
      {Array.from({ length: 99 }, (_, i) => i + 1).map((number) => <button key={number} type="button" onClick={() => selectNumber(number)} style={{ ...button, minHeight: 65, display: "grid", gap: 4, background: isPending(number) ? "#493b16" : selected === number ? "#5b21b6" : assignments[number] === "blocked" ? "#4c2530" : assignments[number] ? "#26374b" : "#1c2636", borderColor: isPending(number) ? "#facc15" : assignments[number] === "blocked" ? "#fb7185" : assignments[number] ? "#38bdf8" : "#475569" }}>
        <strong style={{ fontSize: 20 }}>{number}</strong><small>{isPending(number) ? `À confirmer · ${assignments[number] === "blocked" ? "Bloqué" : name(assignments[number])}` : assignments[number] === "blocked" ? "Bloqué" : assignments[number] ? name(assignments[number]) : number === 1 ? "Champion" : "Libre"}</small>
      </button>)}
    </div>
    {selected && <div style={{ display: "grid", gap: 12, padding: 16, border: "1px solid #475569", borderRadius: 14 }}>
      <strong>Numéro {selected}</strong>
      {selected === 1 ? <p>{champion ? `Champion précédent · ${name(champion)}` : "Aucun champion enregistré pour la saison précédente."}</p> :
        <select style={button} value={choice} onChange={(e) => setChoice(e.target.value)}><option value="">Choisir un pilote</option>{eligible.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {isPending(selected) && <button type="button" style={{ ...button, background: "#594710", borderColor: "#facc15" }} onClick={() => save(selected, assignments[selected])}>{assignments[selected] === "blocked" ? "Confirmer le blocage" : "Confirmer le pilote"}</button>}
        <button type="button" style={button} disabled={selected === 1 ? !champion : !choice} onClick={() => save(selected, selected === 1 ? champion : choice)}>{assignments[selected] ? "Conserver / attribuer" : "Attribuer"}</button>
        <button type="button" style={button} onClick={() => save(selected, "blocked")}>Bloquer le numéro</button>
        <button type="button" style={button} onClick={() => save(selected, null)}>{assignments[selected] === "blocked" ? "Débloquer le numéro" : "Libérer le numéro"}</button>
        <button type="button" style={button} onClick={() => setSelected(null)}>Fermer</button>
      </div>
      {message && <p role="status">{message}</p>}
    </div>}
  </section>;
}

