// Države za B2B registracijo. Slovenija gre po običajni poti (Vasco, cene),
// tuja podjetja čakajo na izvozni oddelek (export@), ki jih kontaktira.
// Davčna tujega podjetja se hrani s predpono države (npr. HR12345678901, ATU12345678).

export const EU_VIES = new Set(["AT", "BE", "BG", "CY", "CZ", "DE", "DK", "EE", "ES", "FI", "FR", "GR", "HR", "HU", "IE", "IT", "LT", "LU", "LV", "MT", "NL", "PL", "PT", "RO", "SE", "SK", "SI"]);

export const DRZAVE_B2B = [
  ["SI", "Slovenija"],
  ["HR", "Hrvaška"],
  ["AT", "Avstrija"],
  ["DE", "Nemčija"],
  ["IT", "Italija"],
  ["HU", "Madžarska"],
  ["BA", "Bosna in Hercegovina"],
  ["RS", "Srbija"],
  ["ME", "Črna gora"],
  ["MK", "Severna Makedonija"],
  ["XK", "Kosovo"],
  ["AL", "Albanija"],
  ["CH", "Švica"],
  ["CZ", "Češka"],
  ["SK", "Slovaška"],
  ["PL", "Poljska"],
  ["RO", "Romunija"],
  ["BG", "Bolgarija"],
  ["SE", "Švedska"],
  ["DK", "Danska"],
  ["FI", "Finska"],
  ["NO", "Norveška"],
  ["EE", "Estonija"],
  ["LV", "Latvija"],
  ["LT", "Litva"],
  ["NL", "Nizozemska"],
  ["BE", "Belgija"],
  ["LU", "Luksemburg"],
  ["FR", "Francija"],
  ["ES", "Španija"],
  ["PT", "Portugalska"],
  ["IE", "Irska"],
  ["GB", "Združeno kraljestvo"],
  ["GR", "Grčija"],
  ["CY", "Ciper"],
  ["MT", "Malta"],
  ["UA", "Ukrajina"],
  ["TR", "Turčija"],
  ["IS", "Islandija"],
  ["MD", "Moldavija"],
  ["IL", "Izrael"],
  ["AE", "Združeni arabski emirati"],
  ["SA", "Savdska Arabija"],
  ["US", "Združene države Amerike"],
  ["CA", "Kanada"],
  ["MX", "Mehika"],
  ["BR", "Brazilija"],
  ["AU", "Avstralija"],
  ["NZ", "Nova Zelandija"],
  ["ZA", "Južna Afrika"],
  ["IN", "Indija"],
  ["CN", "Kitajska"],
  ["JP", "Japonska"],
  ["KR", "Južna Koreja"],
  ["SG", "Singapur"],
];

export const imeDrzave = (iso) => DRZAVE_B2B.find(([k]) => k === iso)?.[1] ?? iso;

// Davčna, kot jo vpiše kupec, + izbrana država -> zapis v bazi.
export function davcnaZDrzavo(vnos, drzava = "SI") {
  const s = String(vnos ?? "").toUpperCase().replace(/[\s.\-/]/g, "");
  const cc = /^[A-Z]{2}$/.test(drzava) ? drzava : "SI";
  if (cc === "SI") return s.replace(/^SI/, "").replace(/\D/g, "");
  const brez = s.startsWith(cc) || (cc === "GR" && s.startsWith("EL")) ? s.slice(2) : s;
  return cc + brez.replace(/[^0-9A-Z]/g, "");
}

export const jeTujaDavcna = (d) => /^[A-Z]{2}/.test(String(d ?? ""));
export const drzavaDavcne = (d) => (jeTujaDavcna(d) ? String(d).slice(0, 2) : "SI");
export const prikazDavcne = (d) => (d ? (jeTujaDavcna(d) ? d : `SI${d}`) : "");
