"use client";

import { useState } from "react";
import ObrazecVideoPopup from "./ObrazecVideoPopup";
import { PRAZEN_VIDEO_POPUP } from "@/lib/popupi";

// Pop-upi z videom: seznam (klik odpre urejanje) + dodajanje novega.
export default function SeznamPopupov({ seznam, aktiven }) {
  const [odprt, setOdprt] = useState(null);
  const [nov, setNov] = useState(false);

  return (
    <div className="pup-seznam">
      {seznam.map((p) => (
        <div key={p.id} className={`pup-kartica${odprt === p.id ? " odprta" : ""}`}>
          <button type="button" className="pup-kartica-glava" onClick={() => setOdprt(odprt === p.id ? null : p.id)}>
            <span className="pup-sl">{p.poster ? <img src={p.poster} alt="" /> : <span>{p.video ? "▶" : "—"}</span>}</span>
            <span className="pup-kartica-tx">
              <b>
                {p.naziv}
                {aktiven === p.id && <em className="pup-zivo">● objavljen</em>}
              </b>
              <small>{String(p.naslov || "").replace(/\*\*/g, "") || "brez naslova"}</small>
            </span>
            <span className="pup-puscica">{odprt === p.id ? "▴" : "Uredi ▾"}</span>
          </button>
          {odprt === p.id && (
            <div className="pup-kartica-telo">
              <ObrazecVideoPopup p={p} objavljen={aktiven === p.id} />
            </div>
          )}
        </div>
      ))}
      {nov ? (
        <div className="pup-kartica odprta">
          <div className="pup-kartica-telo">
            <ObrazecVideoPopup p={PRAZEN_VIDEO_POPUP} nov onKonec={() => setNov(false)} />
          </div>
        </div>
      ) : (
        <button type="button" className="gumb siv" onClick={() => { setNov(true); setOdprt(null); }}>
          + Nov pop-up z videom ali sliko
        </button>
      )}
    </div>
  );
}
