// Pop-upi na strani (Admin → Prodaja → Pop-up).
// Objavljen je lahko samo eden: B2B obrazec (»b2b«) ali eden od pop-upov z videom.
// Shranjeno v nastavitve.popupi kot JSON: { aktiven, seznam: [ … ] }.
export const KLJUC_POPUPI = "popupi";

export const POGOSTOST = [
  { kljuc: "obisk", naziv: "Ob vsakem obisku strani" },
  { kljuc: "enkrat", naziv: "Samo enkrat (dokler ga ne zapre)" },
  { kljuc: "dni", naziv: "Po zaprtju ne pokaži nekaj dni" },
];

export const VOSCILO_2026 = {
  id: "voscilo-2026",
  naziv: "Božično voščilo 2026 (zborček)",
  nadnaslov: "Praznično voščilo",
  naslov: "Vesel božič in srečno **2027**",
  besedilo: "Hvala za zaupanje in dobro sodelovanje v letu 2026. Želimo vam mirne praznike in trdno pritrjeno novo leto.",
  podpis: "Ekipa AS system",
  video: "/voscilo/zborcek-2026-720.mp4",
  poster: "/voscilo/zborcek-2026-poster.jpg",
  gumbZvok: "Prisluhnite našemu zborčku",
  povezava: "",
  povezavaBesedilo: "",
  zakasnitev: 3,
  samodejnoZapri: true,
  pogostost: "obisk",
  premor: 1,
  doDatuma: "2027-01-06",
  brezStrani: ["/voscilo", "/blagajna", "/kosarica", "/b2b"],
};

export const PRAZEN_VIDEO_POPUP = {
  id: "",
  naziv: "Nov pop-up",
  nadnaslov: "",
  naslov: "",
  besedilo: "",
  podpis: "",
  video: "",
  poster: "",
  gumbZvok: "Vklopi zvok",
  povezava: "",
  povezavaBesedilo: "",
  zakasnitev: 3,
  samodejnoZapri: true,
  pogostost: "obisk",
  premor: 7,
  doDatuma: "",
  brezStrani: ["/blagajna", "/kosarica", "/b2b"],
};

// Besedila, ki se prevedejo v /en in /de
export const BESEDILA_VIDEO_POPUPA = ["nadnaslov", "naslov", "besedilo", "podpis", "gumbZvok", "povezavaBesedilo"];

export function razcleniPopupe(vrednost) {
  let v = null;
  try {
    v = vrednost ? JSON.parse(vrednost) : null;
  } catch {}
  if (!v || typeof v !== "object") return { aktiven: VOSCILO_2026.id, seznam: [VOSCILO_2026] };
  const seznam = (Array.isArray(v.seznam) ? v.seznam : []).map((p) => ({ ...PRAZEN_VIDEO_POPUP, ...p }));
  return { aktiven: typeof v.aktiven === "string" ? v.aktiven : "", seznam };
}

// Ali je pop-up še veljaven (doDatuma vključno, po slovenskem času).
export function seVelja(p, zdaj = Date.now()) {
  if (!p?.doDatuma) return true;
  const konec = Date.parse(`${p.doDatuma}T23:59:59+01:00`);
  return Number.isNaN(konec) ? true : zdaj <= konec;
}
