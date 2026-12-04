"use client";

// Zaščita obrazca pred spamom: izmeri čas izpolnjevanja in (če je ključ nastavljen)
// prikaže nevidni Cloudflare Turnstile. Postavi jo kamorkoli znotraj <form>.
import { useEffect, useRef } from "react";
import { prevedeno } from "@/lib/i18n/odjemalec";

const KLJUC = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

let nalaganje = null;
function naloziTurnstile() {
  if (typeof window === "undefined") return Promise.reject();
  if (window.turnstile) return Promise.resolve();
  if (!nalaganje) {
    nalaganje = new Promise((ok, napaka) => {
      const s = document.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      s.async = true;
      s.onload = ok;
      s.onerror = () => {
        nalaganje = null;
        napaka();
      };
      document.head.appendChild(s);
    });
  }
  return nalaganje;
}

function ZascitaObrazca({ stanje }) {
  const sidro = useRef(null);
  const cas = useRef(null);
  const okvir = useRef(null);
  const widget = useRef(null);

  // Čas izpolnjevanja: vpiše se tik pred oddajo obrazca.
  useEffect(() => {
    const zacetek = Date.now();
    const obrazec = sidro.current?.closest("form");
    if (!obrazec) return;
    const ob = () => {
      if (cas.current) cas.current.value = String(Math.round((Date.now() - zacetek) / 1000));
    };
    obrazec.addEventListener("submit", ob, true);
    return () => obrazec.removeEventListener("submit", ob, true);
  }, []);

  // Cloudflare Turnstile (nevidno; vprašanje pokaže le, če je obiskovalec sumljiv).
  useEffect(() => {
    if (!KLJUC) return;
    let ziv = true;
    naloziTurnstile()
      .then(() => {
        if (!ziv || !okvir.current || widget.current != null) return;
        widget.current = window.turnstile.render(okvir.current, {
          sitekey: KLJUC,
          appearance: "interaction-only",
          "response-field-name": "cf-turnstile-response",
        });
      })
      .catch(() => {});
    return () => {
      ziv = false;
      if (widget.current != null && window.turnstile) {
        try {
          window.turnstile.remove(widget.current);
        } catch {}
      }
      widget.current = null;
    };
  }, []);

  // Žeton velja enkrat — po napaki ga obnovimo.
  useEffect(() => {
    if (stanje?.stanje === "napaka" && widget.current != null && window.turnstile) {
      try {
        window.turnstile.reset(widget.current);
      } catch {}
    }
  }, [stanje]);

  return (
    <span ref={sidro} style={{ display: "contents" }}>
      <input ref={cas} type="hidden" name="cas_izpolnjevanja" defaultValue="" />
      {KLJUC && <div ref={okvir} className="obr-turnstile" />}
    </span>
  );
}

export default prevedeno(ZascitaObrazca);
