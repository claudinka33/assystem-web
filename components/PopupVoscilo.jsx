"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { prevedeno } from "@/lib/i18n/odjemalec";
import { seVelja } from "@/lib/popupi";

// Pop-up z videom (npr. božično voščilo). Nastavitve: Admin → Prodaja → Pop-up.
// Pogostost: »obisk« = ob vsakem odprtju strani (sessionStorage),
// »enkrat« = dokler ga obiskovalec ne zapre, »dni« = po zaprtju premor N dni.

// **besedilo** -> rdeče poudarjeno
const poudari = (s) =>
  String(s ?? "")
    .split(/(\*\*[^*]+\*\*)/)
    .map((d, i) => (d.startsWith("**") && d.endsWith("**") ? <span key={i}>{d.slice(2, -2)}</span> : d));

const beri = (shramba, k) => {
  try {
    return window[shramba].getItem(k) || "";
  } catch {
    return "";
  }
};
const pisi = (shramba, k, v) => {
  try {
    window[shramba].setItem(k, v);
  } catch {}
};

function PopupVoscilo({ p }) {
  const pot = usePathname() || "/";
  const [odprt, setOdprt] = useState(false);
  const [zvok, setZvok] = useState(false);
  const video = useRef(null);
  const KLJUC = `as_popup_${p?.id}`;

  useEffect(() => {
    if (!p?.id) return;
    const predogled = new URLSearchParams(window.location.search).get("popup") === p.id;
    if (!predogled) {
      if (!seVelja(p)) return;
      if ((p.brezStrani ?? []).some((b) => pot === b || pot.startsWith(b + "/") || pot.endsWith(b))) return;
      if (p.pogostost === "obisk" && beri("sessionStorage", KLJUC)) return;
      if (p.pogostost === "enkrat" && beri("localStorage", KLJUC)) return;
      if (p.pogostost === "dni") {
        const v = Number(beri("localStorage", KLJUC));
        if (v && Date.now() - v < Number(p.premor || 0) * 86400000) return;
      }
    }
    const t = setTimeout(() => {
      if (p.pogostost === "obisk") pisi("sessionStorage", KLJUC, "1");
      setOdprt(true);
    }, predogled ? 300 : Number(p.zakasnitev ?? 3) * 1000);
    return () => clearTimeout(t);
  }, [pot]); // eslint-disable-line react-hooks/exhaustive-deps

  function zapri() {
    if (p.pogostost === "enkrat") pisi("localStorage", KLJUC, "1");
    if (p.pogostost === "dni") pisi("localStorage", KLJUC, String(Date.now()));
    setOdprt(false);
  }

  useEffect(() => {
    if (!odprt) return;
    const esc = (e) => e.key === "Escape" && zapri();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  });

  function vklopiZvok() {
    const v = video.current;
    if (!v) return;
    v.muted = false;
    v.currentTime = 0;
    v.play().catch(() => {});
    setZvok(true);
  }

  if (!odprt) return null;

  return (
    <div className="voscilo-zavesa" onClick={(e) => e.target === e.currentTarget && zapri()} role="dialog" aria-modal="true" aria-labelledby="voscilo-naslov">
      <div className="voscilo">
        <button type="button" className="voscilo-x" onClick={zapri} aria-label="Zapri">×</button>
        {p.video ? (
          <div className="voscilo-video">
            <video
              ref={video}
              src={p.video}
              poster={p.poster || undefined}
              autoPlay
              muted={!zvok}
              playsInline
              onEnded={p.samodejnoZapri === false ? undefined : zapri}
              onClick={zvok ? undefined : vklopiZvok}
            />
            {!zvok && (
              <button type="button" className="voscilo-zvok" onClick={vklopiZvok}>
                <span aria-hidden="true">🔊</span> {p.gumbZvok || "Vklopi zvok"}
              </button>
            )}
          </div>
        ) : p.poster ? (
          <div className="voscilo-video">
            <img src={p.poster} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
          </div>
        ) : null}
        <div className="voscilo-tekst">
          {p.nadnaslov && <p className="voscilo-nad">{p.nadnaslov}</p>}
          {p.naslov && <h2 id="voscilo-naslov">{poudari(p.naslov)}</h2>}
          {p.besedilo && <p>{p.besedilo}</p>}
          {p.podpis && <p className="voscilo-ekipa">{p.podpis}</p>}
          {p.povezava && (
            <Link href={p.povezava} className="voscilo-povezava" onClick={zapri}>
              {p.povezavaBesedilo || "Več"} →
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

export default prevedeno(PopupVoscilo);
