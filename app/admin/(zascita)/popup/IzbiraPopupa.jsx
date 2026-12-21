"use client";

import { useActionState, useState } from "react";
import { objaviPopup } from "@/lib/akcije/popup";
import { seVelja } from "@/lib/popupi";

// Izbira, kateri pop-up je objavljen na strani (samo eden naenkrat).
export default function IzbiraPopupa({ aktiven, seznam, b2bNaslov }) {
  const [stanje, akcija, caka] = useActionState(objaviPopup, null);
  const [izbran, setIzbran] = useState(aktiven);
  const moznosti = [
    { id: "", naziv: "Noben pop-up", opis: "Na strani se ne prikaže noben pop-up." },
    { id: "b2b", naziv: `B2B obrazec »${b2bNaslov}«`, opis: "Obrazec za kontakt podjetij (nastavitve spodaj)." },
    ...seznam.map((p) => ({
      id: p.id,
      naziv: p.naziv,
      opis: [p.video ? "video" : p.poster ? "slika" : "besedilo", `po ${p.zakasnitev} s`, p.doDatuma ? `velja do ${p.doDatuma.split("-").reverse().join(". ")}` : "brez končnega datuma"].join(" · "),
      potekel: !seVelja(p),
    })),
  ];
  const spremenjeno = izbran !== aktiven;

  return (
    <form action={akcija} className="pup-izbira">
      <div className="pup-izbira-glava">
        <b>Objavljen pop-up</b>
        <span>Na strani je lahko objavljen samo en pop-up. Označi ga in klikni Objavi.</span>
      </div>
      {moznosti.map((m) => (
        <label key={m.id || "nic"} className={`pup-moz${izbran === m.id ? " on" : ""}`}>
          <input type="radio" name="aktiven" value={m.id} checked={izbran === m.id} onChange={() => setIzbran(m.id)} />
          <span className="pup-moz-tx">
            <b>
              {m.naziv}
              {aktiven === m.id && <em className="pup-zivo">● objavljen</em>}
              {m.potekel && <em className="pup-potekel">potekel</em>}
            </b>
            <small>{m.opis}</small>
          </span>
          {m.id && aktiven === m.id && (
            <a className="gumb siv mini" href={m.id === "b2b" ? "/?popup=1" : `/?popup=${m.id}`} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
              Predogled ↗
            </a>
          )}
        </label>
      ))}
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 10 }}>
        <button className="gumb" type="submit" disabled={caka || !spremenjeno}>{caka ? "Objavljam …" : "Objavi"}</button>
        {stanje?.ok && !spremenjeno && <span style={{ color: "#1a7f3c", fontWeight: 600 }}>✓ Objavljeno — na strani velja takoj.</span>}
        {stanje?.napaka && <span style={{ color: "#c8102e" }}>Napaka: {stanje.napaka}</span>}
        {spremenjeno && <span style={{ color: "#8a5a00" }}>Izbira še ni objavljena — klikni Objavi.</span>}
      </div>
    </form>
  );
}
