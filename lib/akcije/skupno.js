"use server";

import { revalidatePath } from "@/lib/predpomnilnik";
import { redirect } from "next/navigation";
import { supabaseAdmin, trenutniAdmin } from "@/lib/supabase-server";
import { slugify, stevilo } from "@/lib/pomoc";
import { normZnamka } from "@/lib/znamke";

// Vsaka akcija najprej preveri, ali je uporabnik res administrator.
export async function zahtevajAdmina() {
  const admin = await trenutniAdmin();
  if (!admin) redirect("/admin/prijava");
  return admin;
}

// ---------------- KATEGORIJE ----------------
export async function shraniKategorijo(formData) {
  await zahtevajAdmina();
  const sb = supabaseAdmin();

  const id = formData.get("id");
  const naziv = formData.get("naziv")?.trim();
  const podatki = {
    naziv,
    slug: slugify(formData.get("slug")?.trim() || naziv),
    opis: formData.get("opis")?.trim() || null,
    slika_url: formData.get("slika_url")?.trim() || null,
    nadrejena_id: formData.get("nadrejena_id") || null,
    vrstni_red: Number(formData.get("vrstni_red") || 0),
    objavljeno: formData.get("objavljeno") === "on",
    seo_naslov: formData.get("seo_naslov")?.trim() || null,
    seo_opis: formData.get("seo_opis")?.trim() || null,
  };

  const { error } = id
    ? await sb.from("kategorije").update(podatki).eq("id", id)
    : await sb.from("kategorije").insert(podatki);
  if (error) throw new Error(error.message);

  revalidatePath("/admin/kategorije");
  revalidatePath("/program");
  osveziSplet();
  redirect("/admin/kategorije");
}

export async function izbrisiKategorijo(formData) {
  await zahtevajAdmina();
  await supabaseAdmin().from("kategorije").delete().eq("id", formData.get("id"));
  revalidatePath("/admin/kategorije");
  revalidatePath("/program");
}

// ---------------- IZDELKI ----------------
export async function shraniIzdelek(formData) {
  await zahtevajAdmina();
  const sb = supabaseAdmin();

  const id = formData.get("id");
  const naziv = formData.get("naziv")?.trim();
  const seznam = (v) =>
    (v || "")
      .split("\n")
      .map((x) => x.trim())
      .filter(Boolean);

  const podatki = {
    naziv,
    slug: slugify(formData.get("slug")?.trim() || naziv),
    kategorija_id: formData.get("kategorija_id") || null,
    kratek_opis: formData.get("kratek_opis")?.trim() || null,
    opis: formData.get("opis")?.trim() || null,
    tehnicni_opis: formData.get("tehnicni_opis")?.trim() || null,
    uporaba: seznam(formData.get("uporaba")),
    prednosti: seznam(formData.get("prednosti")),
    ...(formData.has("slika_url") ? { slika_url: formData.get("slika_url")?.trim() || null } : {}),
    material: formData.get("material")?.trim() || null,
    eta_stevilka: formData.get("eta_stevilka")?.trim() || null,
    vrstni_red: Number(formData.get("vrstni_red") || 0),
    objavljeno: formData.get("objavljeno") === "on",
    seo_naslov: formData.get("seo_naslov")?.trim() || null,
    seo_opis: formData.get("seo_opis")?.trim() || null,
  };

  // Znamka je v ločenem stolpcu; če ga v bazi še ni, se izdelek shrani brez nje.
  const zZnamko = { ...podatki, znamka: normZnamka(formData.get("znamka")) };

  let izdelekId = id;
  if (id) {
    const { error } = await sb.from("izdelki").update(zZnamko).eq("id", id);
    if (error) {
      const r2 = await sb.from("izdelki").update(podatki).eq("id", id);
      if (r2.error) throw new Error(r2.error.message);
    }
  } else {
    let { data, error } = await sb.from("izdelki").insert(zZnamko).select("id").single();
    if (error) ({ data, error } = await sb.from("izdelki").insert(podatki).select("id").single());
    if (error || !data) throw new Error(error?.message || "Izdelek ni bil shranjen.");
    izdelekId = data?.id;
  }

  // Dodatne kategorije (izdelek prikazan na več mestih)
  if (formData.has("dodatne_kategorije_poslano") && izdelekId) {
    const izbrane = [...new Set(formData.getAll("dodatne_kategorije").map(String))].filter((k) => k && k !== String(podatki.kategorija_id ?? ""));
    await sb.from("izdelki_kategorije").delete().eq("izdelek_id", izdelekId);
    if (izbrane.length) await sb.from("izdelki_kategorije").insert(izbrane.map((k) => ({ izdelek_id: izdelekId, kategorija_id: k })));
  }

  revalidatePath("/admin/izdelki");
  osveziSplet();
  redirect(`/admin/izdelki/${izdelekId}`);
}

export async function izbrisiIzdelek(formData) {
  await zahtevajAdmina();
  await supabaseAdmin().from("izdelki").delete().eq("id", formData.get("id"));
  revalidatePath("/admin/izdelki");
  redirect("/admin/izdelki");
}

// ---------------- ARTIKLI ----------------
export async function shraniArtikel(formData) {
  await zahtevajAdmina();
  const sb = supabaseAdmin();

  const id = formData.get("id");
  const izdelekId = formData.get("izdelek_id");
  const podatki = {
    izdelek_id: izdelekId,
    sifra: formData.get("sifra")?.trim(),
    naziv: formData.get("naziv")?.trim(),
    ean: formData.get("ean")?.trim() || null,
    dimenzija: formData.get("dimenzija")?.trim() || null,
    premer: stevilo(formData.get("premer")),
    dolzina: stevilo(formData.get("dolzina")),
    enota: formData.get("enota")?.trim() || "kos",
    pakiranje: stevilo(formData.get("pakiranje")),
    teza_g: stevilo(formData.get("teza_g")),
    cena_mpc: stevilo(formData.get("cena_mpc")),
    zaloga: stevilo(formData.get("zaloga")),
    min_narocilo: Number(formData.get("min_narocilo") || 1),
    v_trgovini: formData.get("v_trgovini") === "on",
    objavljeno: formData.get("objavljeno") === "on",
  };

  const { error } = id
    ? await sb.from("artikli").update(podatki).eq("id", id)
    : await sb.from("artikli").insert(podatki);
  if (error) throw new Error(error.message);

  revalidatePath(`/admin/izdelki/${izdelekId}`);
}

// Premakni artikle (po začetku šifre) v drug izdelek; ostali podatki artiklov ostanejo
export async function premakniArtikle(formData) {
  await zahtevajAdmina();
  const sb = supabaseAdmin();
  const izId = formData.get("izdelek_id");
  const cilj = formData.get("cilj_id");
  const predpona = formData.get("predpona")?.trim();
  if (!izId || !cilj || !predpona || String(cilj) === String(izId)) return;
  const { error } = await sb.from("artikli").update({ izdelek_id: cilj }).eq("izdelek_id", izId).ilike("sifra", `${predpona}%`);
  if (error) throw new Error(error.message);
  revalidatePath(`/admin/izdelki/${izId}`);
  revalidatePath(`/admin/izdelki/${cilj}`);
  osveziSplet();
}

export async function izbrisiArtikel(formData) {
  await zahtevajAdmina();
  await supabaseAdmin().from("artikli").delete().eq("id", formData.get("id"));
  revalidatePath(`/admin/izdelki/${formData.get("izdelek_id")}`);
}

// ---------------- DOKUMENTI ----------------
export async function shraniDokument(formData) {
  await zahtevajAdmina();
  const izdelekId = formData.get("izdelek_id");
  await supabaseAdmin().from("dokumenti").insert({
    izdelek_id: izdelekId,
    naziv: formData.get("naziv")?.trim(),
    tip: formData.get("tip"),
    jezik: formData.get("jezik") || "sl",
    datoteka_url: formData.get("datoteka_url")?.trim(),
  });
  revalidatePath(`/admin/izdelki/${izdelekId}`);
  osveziSplet();
}

export async function izbrisiDokument(formData) {
  await zahtevajAdmina();
  await supabaseAdmin().from("dokumenti").delete().eq("id", formData.get("id"));
  revalidatePath(`/admin/izdelki/${formData.get("izdelek_id")}`);
  osveziSplet();
}

// ---------------- NOVICE ----------------
export async function shraniNovico(formData) {
  await zahtevajAdmina();
  const sb = supabaseAdmin();
  const id = formData.get("id");
  const naslov = formData.get("naslov")?.trim();
  const podatki = {
    naslov,
    slug: slugify(formData.get("slug")?.trim() || naslov),
    povzetek: formData.get("povzetek")?.trim() || null,
    vsebina: formData.get("vsebina")?.trim() || null,
    slika_url: formData.get("slika_url")?.trim() || null,
    objavljeno_dne: formData.get("objavljeno_dne") || new Date().toISOString().slice(0, 10),
    objavljeno: formData.get("objavljeno") === "on",
    seo_naslov: formData.get("seo_naslov")?.trim() || null,
    seo_opis: formData.get("seo_opis")?.trim() || null,
  };

  const zVrsto = formData.has("vrsta") ? { ...podatki, vrsta: formData.get("vrsta") || "aktualno" } : podatki;
  let { error } = id
    ? await sb.from("novice").update(zVrsto).eq("id", id)
    : await sb.from("novice").insert(zVrsto);
  // stolpec "vrsta" morda še ne obstaja — shrani brez njega
  if (error && /vrsta/.test(error.message)) {
    ({ error } = id
      ? await sb.from("novice").update(podatki).eq("id", id)
      : await sb.from("novice").insert(podatki));
  }
  if (error) throw new Error(error.message);

  revalidatePath("/admin/novice");
  revalidatePath("/aktualno");
  redirect("/admin/novice");
}

export async function izbrisiNovico(formData) {
  await zahtevajAdmina();
  await supabaseAdmin().from("novice").delete().eq("id", formData.get("id"));
  revalidatePath("/admin/novice");
}

// ---------------- POVPRAŠEVANJA ----------------
export async function spremeniStatusPovprasevanja(formData) {
  await zahtevajAdmina();
  // Status velja za vsa povpraševanja v niti stranke, opomba za zadnje
  const ids = formData.getAll("id").filter(Boolean);
  const opombaId = formData.get("opomba_id") || ids[ids.length - 1];
  await supabaseAdmin().from("povprasevanja").update({ status: formData.get("status") }).in("id", ids);
  await supabaseAdmin()
    .from("povprasevanja")
    .update({ opomba: formData.get("opomba")?.trim() || null })
    .eq("id", opombaId);
  revalidatePath("/admin/povprasevanja");
  revalidatePath("/admin");
}

// Sporočilo, ki ga je zaščita označila kot spam, vrnemo med prava povpraševanja.
export async function niSpamPovprasevanje(formData) {
  await zahtevajAdmina();
  const id = formData.get("id");
  if (!id) return;
  const sb = supabaseAdmin();
  const { data } = await sb.from("povprasevanja").select("opomba").eq("id", id).maybeSingle();
  const vir = String(data?.opomba ?? "").match(/Prvotni vir: (\S+)/)?.[1] || "kontakt";
  await sb.from("povprasevanja").update({ vir, status: "novo", opomba: null }).eq("id", id);
  revalidatePath("/admin/povprasevanja");
  revalidatePath("/admin");
}

// ---------------- NASTAVITVE ----------------
export async function shraniNastavitve(formData) {
  await zahtevajAdmina();
  const sb = supabaseAdmin();
  const vnosi = [];
  for (const [kljuc, vrednost] of formData.entries()) {
    if (kljuc.startsWith("n_")) {
      vnosi.push({ kljuc: kljuc.slice(2), vrednost: String(vrednost) });
    }
  }
  for (const v of vnosi) {
    const { error } = await sb.from("nastavitve").update({ vrednost: v.vrednost }).eq("kljuc", v.kljuc);
    if (error) throw new Error(error.message);
  }
  revalidatePath("/admin/nastavitve");
  revalidatePath("/");
}

// ---------------- NALAGANJE SLIK ----------------
export async function naloziDatoteko(formData) {
  await zahtevajAdmina();
  const datoteka = formData.get("datoteka");
  const vedro = formData.get("vedro") || "slike";
  if (!datoteka || datoteka.size === 0) return { napaka: "Ni datoteke" };

  const koncnica = datoteka.name.split(".").pop().toLowerCase();
  const ime = `${slugify(datoteka.name.replace(/\.[^.]+$/, ""))}-${Date.now()}.${koncnica}`;

  const sb = supabaseAdmin();
  const { error } = await sb.storage
    .from(vedro)
    .upload(ime, datoteka, { contentType: datoteka.type, upsert: false });

  if (error) return { napaka: error.message };

  const { data } = sb.storage.from(vedro).getPublicUrl(ime);
  return { url: data.publicUrl };
}

// Neposredno nalaganje velikih datotek (katalogi, PDF-ji): strežnik izda enkratno
// podpisano povezavo, brskalnik pa datoteko naloži naravnost v shrambo — mimo
// omejitve 4,5 MB na zahtevo pri Vercelu.
export async function pripraviNalaganje(imeDatoteke, vedro = "slike") {
  await zahtevajAdmina();
  if (!["slike", "dokumenti"].includes(vedro)) return { napaka: "Neznano vedro" };
  const koncnica = String(imeDatoteke).split(".").pop().toLowerCase().replace(/[^a-z0-9]/g, "");
  const pot = `${slugify(String(imeDatoteke).replace(/\.[^.]+$/, "")) || "datoteka"}-${Date.now()}.${koncnica}`;
  const sb = supabaseAdmin();
  const { data, error } = await sb.storage.from(vedro).createSignedUploadUrl(pot);
  if (error) return { napaka: error.message };
  const { data: javno } = sb.storage.from(vedro).getPublicUrl(pot);
  return { pot, token: data.token, url: javno.publicUrl };
}

// Osveži celotno javno stran po spremembi slik, videov ali dokumentov.
function osveziSplet() {
  revalidatePath("/", "layout");
}

// Več slik naenkrat v galerijo izdelka.
export async function dodajVGalerijoVec(izdelekId, urlji) {
  await zahtevajAdmina();
  const sb = supabaseAdmin();
  const { data } = await sb.from("izdelki").select("galerija").eq("id", izdelekId).single();
  const galerija = Array.isArray(data?.galerija) ? data.galerija : [];
  const nova = [...galerija, ...(urlji ?? []).filter((u) => u && !galerija.includes(u))];
  const { error } = await sb.from("izdelki").update({ galerija: nova }).eq("id", izdelekId);
  if (error) return { napaka: error.message };
  revalidatePath(`/admin/izdelki/${izdelekId}`);
  osveziSplet();
  return { ok: true };
}

// Nov vrstni red galerije (vlečenje) — prva slika je lahko tudi glavna.
export async function shraniGalerijo(izdelekId, galerija, glavna) {
  await zahtevajAdmina();
  const posodobitev = { galerija: (galerija ?? []).filter(Boolean) };
  if (glavna !== undefined) posodobitev.slika_url = glavna || null;
  const { error } = await supabaseAdmin().from("izdelki").update(posodobitev).eq("id", izdelekId);
  if (error) return { napaka: error.message };
  revalidatePath(`/admin/izdelki/${izdelekId}`);
  osveziSplet();
  return { ok: true };
}

// Videi izdelka: YouTube [{ id, naslov, samodejno }] ali lastni MP4 [{ mp4, poster, naslov, samodejno }]
const jePovezava = (u) => typeof u === "string" && (/^\/[A-Za-z0-9/_.-]+$/.test(u) || /^https:\/\/[^\s"'<>]+$/.test(u));
export async function shraniVideeIzdelka(izdelekId, videi) {
  await zahtevajAdmina();
  const cisti = (videi ?? [])
    .filter((v) => v && (jePovezava(v.mp4) || /^[A-Za-z0-9_-]{6,20}$/.test(v.id)))
    .map((v) => {
      const naslov = String(v.naslov ?? "").slice(0, 200);
      if (jePovezava(v.mp4)) return { mp4: v.mp4, poster: jePovezava(v.poster) ? v.poster : null, naslov, samodejno: !!v.samodejno };
      return { id: v.id, naslov, samodejno: !!v.samodejno };
    });
  const { error } = await supabaseAdmin().from("izdelki").update({ videi: cisti }).eq("id", izdelekId);
  if (error) {
    if (/videi/.test(error.message)) return { napaka: "V bazi še ni stolpca »videi«, zaženi SQL iz navodil." };
    return { napaka: error.message };
  }
  revalidatePath(`/admin/izdelki/${izdelekId}`);
  osveziSplet();
  return { ok: true };
}

// Dokument brez izdelka ali z njim (katalogi, letaki, certifikati) — stran Gradiva.
export async function shraniGradivo(formData) {
  await zahtevajAdmina();
  const izdelekId = formData.get("izdelek_id") || null;
  const url = formData.get("datoteka_url")?.trim();
  if (!url) return;
  await supabaseAdmin().from("dokumenti").insert({
    izdelek_id: izdelekId,
    naziv: formData.get("naziv")?.trim() || "Dokument",
    tip: formData.get("tip") || "katalog",
    jezik: formData.get("jezik") || "sl",
    datoteka_url: url,
  });
  revalidatePath("/admin/gradiva");
  if (izdelekId) revalidatePath(`/admin/izdelki/${izdelekId}`);
  osveziSplet();
}

export async function izbrisiGradivo(formData) {
  await zahtevajAdmina();
  await supabaseAdmin().from("dokumenti").delete().eq("id", formData.get("id"));
  revalidatePath("/admin/gradiva");
  osveziSplet();
}

// ---------------- VSEBINSKI BLOKI ----------------
export async function shraniVsebino(formData) {
  await zahtevajAdmina();
  const kljuc = formData.get("kljuc");
  const { error } = await supabaseAdmin()
    .from("vsebine")
    .update({
      naslov: formData.get("naslov")?.trim() || null,
      besedilo: formData.get("besedilo")?.trim() || null,
      slika_url: formData.get("slika_url")?.trim() || null,
    })
    .eq("kljuc", kljuc);
  if (error) throw new Error(error.message);

  revalidatePath("/admin/vsebine");
  revalidatePath("/");
  redirect("/admin/vsebine");
}

// ---------------- UVOZ ARTIKLOV IZ EXCELA ----------------
// Prilepi stolpce iz preglednice. Vrstice locuje nova vrstica,
// stolpce tabulator ali podpicje. Obstojeci artikli se posodobijo po sifri.
export async function uvoziArtikle(prejsnje, formData) {
  await zahtevajAdmina();

  const izdelekId = formData.get("izdelek_id");
  const surovo = (formData.get("podatki") || "").trim();
  if (!surovo) return { stanje: "napaka", sporocilo: "Polje je prazno." };

  const vrstice = surovo.split(/\r?\n/).filter((v) => v.trim());
  const artikli = [];
  let preskoceno = 0;

  vrstice.forEach((vrstica, i) => {
    const p = vrstica.split(/\t|;/).map((x) => x.trim());
    const [sifra, naziv, dimenzija, ean, pakiranje, cena, zaloga, teza] = p;

    if (i === 0 && /sifra|šifra/i.test(sifra || "")) return;
    if (!sifra || !naziv) {
      preskoceno += 1;
      return;
    }

    artikli.push({
      izdelek_id: izdelekId,
      sifra,
      naziv,
      dimenzija: dimenzija || null,
      ean: ean || null,
      pakiranje: stevilo(pakiranje),
      cena_mpc: stevilo(cena),
      zaloga: stevilo(zaloga),
      teza_g: stevilo(teza),
      objavljeno: true,
      v_trgovini: true,
    });
  });

  if (artikli.length === 0) {
    return { stanje: "napaka", sporocilo: "Ni uporabnih vrstic. Prvi stolpec mora biti šifra, drugi naziv." };
  }

  const { error } = await supabaseAdmin()
    .from("artikli")
    .upsert(artikli, { onConflict: "sifra" });

  if (error) return { stanje: "napaka", sporocilo: error.message };

  revalidatePath(`/admin/izdelki/${izdelekId}`);
  return {
    stanje: "ok",
    sporocilo: `Uvoženih ${artikli.length} artiklov.${preskoceno ? ` Preskočenih vrstic: ${preskoceno}.` : ""}`,
  };
}

// ---------------- GALERIJA IZDELKA ----------------
export async function dodajVGalerijo(formData) {
  await zahtevajAdmina();
  const izdelekId = formData.get("izdelek_id");
  const url = formData.get("slika_url")?.trim();
  if (!url) return;

  const sb = supabaseAdmin();
  const { data } = await sb.from("izdelki").select("galerija").eq("id", izdelekId).single();
  const galerija = Array.isArray(data?.galerija) ? data.galerija : [];

  if (!galerija.includes(url)) {
    await sb.from("izdelki").update({ galerija: [...galerija, url] }).eq("id", izdelekId);
  }
  revalidatePath(`/admin/izdelki/${izdelekId}`);
  osveziSplet();
}

export async function odstraniIzGalerije(formData) {
  await zahtevajAdmina();
  const izdelekId = formData.get("izdelek_id");
  const url = formData.get("url");

  const sb = supabaseAdmin();
  const { data } = await sb.from("izdelki").select("galerija").eq("id", izdelekId).single();
  const galerija = Array.isArray(data?.galerija) ? data.galerija : [];

  await sb
    .from("izdelki")
    .update({ galerija: galerija.filter((g) => g !== url) })
    .eq("id", izdelekId);

  revalidatePath(`/admin/izdelki/${izdelekId}`);
  osveziSplet();
}

// ---------------- DELOVNA MESTA ----------------
export async function shraniDelovnoMesto(formData) {
  await zahtevajAdmina();
  const sb = supabaseAdmin();

  const id = formData.get("id");
  const naziv = formData.get("naziv")?.trim();
  const seznam = (v) =>
    (v || "")
      .split("\n")
      .map((x) => x.trim())
      .filter(Boolean);

  const podatki = {
    naziv,
    slug: slugify(formData.get("slug")?.trim() || naziv),
    lokacija: formData.get("lokacija")?.trim() || null,
    vrsta: formData.get("vrsta")?.trim() || null,
    kratek_opis: formData.get("kratek_opis")?.trim() || null,
    opis: formData.get("opis")?.trim() || null,
    naloge: seznam(formData.get("naloge")),
    pricakujemo: seznam(formData.get("pricakujemo")),
    ponujamo: seznam(formData.get("ponujamo")),
    slika_url: formData.get("slika_url")?.trim() || null,
    rok_prijave: formData.get("rok_prijave") || null,
    vrstni_red: Number(formData.get("vrstni_red") || 0),
    aktivno: formData.get("aktivno") === "on",
    seo_naslov: formData.get("seo_naslov")?.trim() || null,
    seo_opis: formData.get("seo_opis")?.trim() || null,
  };

  const { error } = id
    ? await sb.from("delovna_mesta").update(podatki).eq("id", id)
    : await sb.from("delovna_mesta").insert(podatki);
  if (error) throw new Error(error.message);

  revalidatePath("/admin/delovna-mesta");
  revalidatePath("/zaposlitev");
  redirect("/admin/delovna-mesta");
}

export async function izbrisiDelovnoMesto(formData) {
  await zahtevajAdmina();
  await supabaseAdmin().from("delovna_mesta").delete().eq("id", formData.get("id"));
  revalidatePath("/admin/delovna-mesta");
  revalidatePath("/zaposlitev");
}

// Gumb »Na spletu« v seznamu delovnih mest: prikaži / skrij oglas na strani Zaposlitev.
export async function preklopiDelovnoMesto(id, vidno) {
  await zahtevajAdmina();
  const { error } = await supabaseAdmin().from("delovna_mesta").update({ aktivno: Boolean(vidno) }).eq("id", id);
  revalidatePath("/admin/delovna-mesta");
  revalidatePath("/zaposlitev");
  return error ? { napaka: error.message } : { ok: true };
}

// Nov vrstni red kategorij (drag & drop v adminu). ids = id-ji v novem zaporedju
// znotraj ene ravni (glavne kategorije ali podkategorije enega starša).
export async function shraniVrstniRedKategorij(ids) {
  await zahtevajAdmina();
  const sb = supabaseAdmin();
  const seznam = (Array.isArray(ids) ? ids : []).map((x) => Number(x)).filter(Number.isFinite);
  const rezultati = await Promise.all(
    seznam.map((id, i) => sb.from("kategorije").update({ vrstni_red: (i + 1) * 10 }).eq("id", id))
  );
  const napaka = rezultati.find((r) => r.error)?.error;
  if (napaka) return { ok: false, napaka: napaka.message };
  // osveži admin in celotno javno stran (meni Izdelki, /program …)
  revalidatePath("/admin/kategorije");
  revalidatePath("/", "layout");
  return { ok: true };
}

// Hitra kljukica »Zaključeno« (odpre / zapre nit povpraševanj ene stranke)
export async function preklopiZakljucenoPovprasevanje(ids, zakljuceno) {
  await zahtevajAdmina();
  const seznam = (Array.isArray(ids) ? ids : []).filter(Boolean);
  if (!seznam.length) return { ok: false };
  const { error } = await supabaseAdmin().from("povprasevanja").update({ status: zakljuceno ? "zaključeno" : "v obdelavi" }).in("id", seznam);
  revalidatePath("/admin/povprasevanja");
  revalidatePath("/admin");
  return { ok: !error };
}
