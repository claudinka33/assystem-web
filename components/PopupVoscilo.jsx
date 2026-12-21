"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { prevedeno } from "@/lib/i18n/odjemalec";

// Božično voščilo: pokaže se 3 s po odprtju strani, enkrat na vsak obisk
// (sessionStorage — ob novem odprtju strani spet). Samodejno se ugasne po KONEC.
const KONEC = Date.parse("2027-01-07T00:00:00+01:00");
const KLJUC = "as_voscilo_2026"; // sessionStorage: "1" = v tem obisku že prikazano
const BREZ = ["/voscilo", "/blagajna", "/kosarica", "/b2b", "/admin"];

const vObisku = () => {
  try {
    return sessionStorage.getItem(KLJUC) === "1";
  } catch {
    return false;
  }
};
const oznaci = () => {
  try {
    sessionStorage.setItem(KLJUC, "1");
  } catch {}
};

function PopupVoscilo() {
  const pot = usePathname() || "/";
  const [odprt, setOdprt] = useState(false);
  const [zvok, setZvok] = useState(false);
  const video = useRef(null);

  useEffect(() => {
    const predogled = new URLSearchParams(window.location.search).get("voscilo") === "1";
    if (!predogled) {
      if (Date.now() > KONEC) return;
      if (BREZ.some((p) => pot === p || pot.startsWith(p + "/") || pot.endsWith(p))) return;
      if (vObisku()) return;
    }
    const t = setTimeout(() => {
      oznaci();
      setOdprt(true);
    }, predogled ? 300 : 3000);
    return () => clearTimeout(t);
  }, [pot]);

  useEffect(() => {
    if (!odprt) return;
    const esc = (e) => e.key === "Escape" && setOdprt(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [odprt]);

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
    <div className="voscilo-zavesa" onClick={(e) => e.target === e.currentTarget && setOdprt(false)} role="dialog" aria-modal="true" aria-labelledby="voscilo-naslov">
      <div className="voscilo">
        <button type="button" className="voscilo-x" onClick={() => setOdprt(false)} aria-label="Zapri">×</button>
        <div className="voscilo-video">
          <video
            ref={video}
            src="/voscilo/zborcek-2026-720.mp4"
            poster="/voscilo/zborcek-2026-poster.jpg"
            autoPlay
            muted={!zvok}
            playsInline
            loop={!zvok}
            onClick={zvok ? undefined : vklopiZvok}
          />
          {!zvok && (
            <button type="button" className="voscilo-zvok" onClick={vklopiZvok}>
              <span aria-hidden="true">🔊</span> Prisluhnite našemu zborčku
            </button>
          )}
        </div>
        <div className="voscilo-tekst">
          <p className="voscilo-nad">Praznično voščilo</p>
          <h2 id="voscilo-naslov">
            Vesel božič in srečno <span>2027</span>
          </h2>
          <p>Hvala za zaupanje in dobro sodelovanje v letu 2026. Želimo vam mirne praznike in trdno pritrjeno novo leto.</p>
          <p className="voscilo-ekipa">Ekipa AS system</p>
        </div>
      </div>
    </div>
  );
}

export default prevedeno(PopupVoscilo);
