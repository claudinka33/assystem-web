// Brskalniški del lastnega merjenja (brez piškotkov, brez localStorage).
// Pošilja oglede strani, dogodke in čas na strani na /api/obisk.

let prviOgled = true;
let aktivnaPot = null;
let od = 0;
let nabrano = 0;
let globina = 0; // največji delež strani, ki ga je obiskovalec videl (%)

// Pregledovalniki povezav v e-pošti (Microsoft Safe Links ipd. iz Dublina/Amsterdama) odprejo
// stran v pravem Chromu, a se je nikoli ne dotaknejo. Zato se obisk zapiše šele, ko se pokaže
// človek: premik miške, dotik, pomik, tipka. Do takrat dogodki čakajo v vrsti.
let clovek = false;
let vrsta = [];
function cakajNaCloveka() {
  if (cakajNaCloveka.ok) return;
  cakajNaCloveka.ok = true;
  const vrste = ["pointermove", "pointerdown", "mousemove", "touchstart", "wheel", "scroll", "keydown"];
  const potrdi = () => {
    if (clovek) return;
    clovek = true;
    vrste.forEach((v) => window.removeEventListener(v, potrdi, { capture: true }));
    const z = vrsta;
    vrsta = [];
    z.forEach((f) => f());
  };
  vrste.forEach((v) => window.addEventListener(v, potrdi, { capture: true, passive: true }));
}

export function poslji(ime, opcije = {}) {
  if (typeof window === "undefined") return;
  // avtomatizirani brskalniki (roboti, preverjanja strežnikov) se ne štejejo
  if (navigator.webdriver) return;
  if (!clovek) {
    cakajNaCloveka();
    // ref in naslov zajamemo zdaj, pošljemo ob prvem človeškem znaku
    const zdaj = { pot: opcije.pot ?? window.location.pathname, naslov: document.title || null, q: window.location.search || "" };
    if (vrsta.length < 50) vrsta.push(() => posljiZdaj(ime, opcije, zdaj));
    return;
  }
  posljiZdaj(ime, opcije);
}

function posljiZdaj(ime, { pot, vrednost, podatki, notranje } = {}, zdaj = null) {
  try {
    const telo = JSON.stringify({
      ime,
      pot: zdaj?.pot ?? pot ?? window.location.pathname,
      naslov: zdaj?.naslov ?? (document.title || null),
      q: zdaj ? zdaj.q : window.location.search || "",
      ref: ime === "ogled" && prviOgled ? document.referrer || "" : "",
      notranje: notranje ?? !(ime === "ogled" && prviOgled),
      jezik: navigator.language || null,
      w: window.screen?.width || window.innerWidth || 0,
      vrednost,
      podatki,
    });
    if (ime === "ogled") prviOgled = false;
    const blob = new Blob([telo], { type: "text/plain" });
    if (!(navigator.sendBeacon && navigator.sendBeacon("/api/obisk", blob))) {
      fetch("/api/obisk", { method: "POST", body: telo, keepalive: true }).catch(() => {});
    }
  } catch {}
}

// Čas na strani: šteje samo, ko je zavihek viden.
function izplacaj() {
  if (!aktivnaPot) return;
  if (od) {
    nabrano += Date.now() - od;
    od = document.visibilityState === "visible" ? Date.now() : 0;
  }
  const s = Math.round(nabrano / 1000);
  nabrano = 0;
  if (s >= 1)
    poslji("cas_na_strani", {
      pot: aktivnaPot,
      vrednost: Math.min(s, 1800),
      notranje: true,
      podatki: globina ? { globina } : undefined,
    });
}

let poslusam = false;
function poslusaj() {
  if (poslusam) return;
  poslusam = true;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") izplacaj();
    else od = Date.now();
  });
  window.addEventListener("pagehide", izplacaj);
  let caka = false;
  window.addEventListener(
    "scroll",
    () => {
      if (caka) return;
      caka = true;
      requestAnimationFrame(() => {
        caka = false;
        merjiGlobino();
      });
    },
    { passive: true }
  );
}

function merjiGlobino() {
  const h = document.documentElement.scrollHeight;
  if (!h) return;
  const p = Math.min(100, Math.round(((window.scrollY + window.innerHeight) / h) * 100));
  if (p > globina) globina = p;
}

export function ogledStrani(pot) {
  if (typeof window === "undefined") return;
  poslusaj();
  izplacaj();
  aktivnaPot = pot;
  nabrano = 0;
  globina = 0;
  setTimeout(merjiGlobino, 800); // kratke strani so vidne v celoti brez pomikanja
  od = document.visibilityState === "visible" ? Date.now() : 0;
  // naslov strani se nastavi malo po menjavi poti
  setTimeout(() => poslji("ogled", { pot }), 150);
}
