"use server";

import { revalidatePath } from "@/lib/predpomnilnik";
import { supabaseAdmin } from "@/lib/supabase-server";
import { zahtevajAdmina } from "@/lib/akcije/skupno";
import { KLJUC_POPUP, PRIVZETO_POPUP } from "@/lib/popup";
import { KLJUC_POPUPI, razcleniPopupe, PRAZEN_VIDEO_POPUP, POGOSTOST } from "@/lib/popupi";

const t = (v) => String(v ?? "").trim();
const vrstice = (v) => t(v).split(/\r?\n/).map((x) => x.trim()).filter(Boolean);

export async function shraniPopup(_prej, formData) {
  await zahtevajAdmina();
  const st = (k, min, max, priv) => Math.min(max, Math.max(min, Number(formData.get(k)) || priv));
  const nast = {
    vklopljen: formData.get("vklopljen") === "on",
    zakasnitev: st("zakasnitev", 0, 600, PRIVZETO_POPUP.zakasnitev),
    premor: st("premor", 0, 365, PRIVZETO_POPUP.premor),
    znacka: t(formData.get("znacka")).slice(0, 12),
    naslovLevo: t(formData.get("naslovLevo")).slice(0, 80),
    alineje: vrstice(formData.get("alineje")).slice(0, 6).map((x) => x.slice(0, 60)),
    nadnaslov: t(formData.get("nadnaslov")).slice(0, 120),
    naslov: t(formData.get("naslov")).slice(0, 120) || PRIVZETO_POPUP.naslov,
    opis: t(formData.get("opis")).slice(0, 500),
    gumb: t(formData.get("gumb")).slice(0, 40) || PRIVZETO_POPUP.gumb,
    hvalaNaslov: t(formData.get("hvalaNaslov")).slice(0, 120) || PRIVZETO_POPUP.hvalaNaslov,
    hvalaBesedilo: t(formData.get("hvalaBesedilo")).slice(0, 400),
    brezStrani: vrstice(formData.get("brezStrani")).map((x) => (x.startsWith("/") ? x : `/${x}`)).slice(0, 30),
  };
  const sb = supabaseAdmin();
  const { error } = await sb.from("nastavitve").upsert({ kljuc: KLJUC_POPUP, vrednost: JSON.stringify(nast) }, { onConflict: "kljuc" });
  if (error) return { napaka: error.message };
  revalidatePath("/", "layout");
  revalidatePath("/admin/popup");
  return { ok: true };
}

// ---------------- Več pop-upov: kateri je objavljen + pop-upi z videom ----------------

async function beriPopupe(sb) {
  const { data } = await sb.from("nastavitve").select("vrednost").eq("kljuc", KLJUC_POPUPI).maybeSingle();
  return razcleniPopupe(data?.vrednost);
}
async function pisiPopupe(sb, v) {
  const { error } = await sb.from("nastavitve").upsert({ kljuc: KLJUC_POPUPI, vrednost: JSON.stringify(v) }, { onConflict: "kljuc" });
  if (error) return { napaka: error.message };
  revalidatePath("/", "layout");
  revalidatePath("/admin/popup");
  return { ok: true };
}

// Objavi izbrani pop-up ("" = noben, "b2b" = obrazec B2B, sicer id pop-upa z videom).
export async function objaviPopup(_prej, formData) {
  await zahtevajAdmina();
  const sb = supabaseAdmin();
  const v = await beriPopupe(sb);
  const id = t(formData.get("aktiven"));
  if (id && id !== "b2b" && !v.seznam.some((p) => p.id === id)) return { napaka: "Pop-up ne obstaja." };
  return pisiPopupe(sb, { ...v, aktiven: id });
}

export async function shraniVideoPopup(_prej, formData) {
  await zahtevajAdmina();
  const sb = supabaseAdmin();
  const v = await beriPopupe(sb);
  const st = (k, min, max, priv) => {
    const n = Number(formData.get(k));
    return Number.isFinite(n) && formData.get(k) !== "" ? Math.min(max, Math.max(min, n)) : priv;
  };
  const povezava = t(formData.get("povezava")).slice(0, 300);
  const datum = t(formData.get("doDatuma"));
  const pogostost = t(formData.get("pogostost"));
  let id = t(formData.get("id"));
  if (!id) id = `popup-${Date.now().toString(36)}`;
  const p = {
    ...PRAZEN_VIDEO_POPUP,
    id,
    naziv: t(formData.get("naziv")).slice(0, 80) || "Pop-up",
    nadnaslov: t(formData.get("nadnaslov")).slice(0, 120),
    naslov: t(formData.get("naslov")).slice(0, 160),
    besedilo: t(formData.get("besedilo")).slice(0, 600),
    podpis: t(formData.get("podpis")).slice(0, 80),
    video: t(formData.get("video")).slice(0, 500),
    poster: t(formData.get("poster")).slice(0, 500),
    gumbZvok: t(formData.get("gumbZvok")).slice(0, 60),
    povezava: povezava && !/^(https?:\/\/|\/)/.test(povezava) ? `/${povezava}` : povezava,
    povezavaBesedilo: t(formData.get("povezavaBesedilo")).slice(0, 40),
    zakasnitev: st("zakasnitev", 0, 600, 3),
    samodejnoZapri: formData.get("samodejnoZapri") === "on",
    pogostost: POGOSTOST.some((x) => x.kljuc === pogostost) ? pogostost : "obisk",
    premor: st("premor", 0, 365, 7),
    doDatuma: /^\d{4}-\d{2}-\d{2}$/.test(datum) ? datum : "",
    brezStrani: vrstice(formData.get("brezStrani")).map((x) => (x.startsWith("/") ? x : `/${x}`)).slice(0, 30),
  };
  if (!p.video && !p.poster && !p.naslov) return { napaka: "Dodaj vsaj video, sliko ali naslov." };
  const seznam = v.seznam.some((x) => x.id === id) ? v.seznam.map((x) => (x.id === id ? p : x)) : [...v.seznam, p];
  const r = await pisiPopupe(sb, { ...v, seznam });
  return r.ok ? { ok: true, id } : r;
}

export async function izbrisiVideoPopup(id) {
  await zahtevajAdmina();
  const sb = supabaseAdmin();
  const v = await beriPopupe(sb);
  return pisiPopupe(sb, { aktiven: v.aktiven === id ? "" : v.aktiven, seznam: v.seznam.filter((x) => x.id !== id) });
}
