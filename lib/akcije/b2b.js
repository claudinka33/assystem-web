"use server";

import { redirect } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { revalidatePath } from "@/lib/predpomnilnik";
import { supabaseAdmin, supabaseB2B } from "@/lib/supabase-server";
import { davcnaZDrzavo, jeTujaDavcna, imeDrzave, DRZAVE_B2B } from "@/lib/b2b-drzave";
import { jeAdminObiskovalec, trenutniB2B, jeAktiven, posebneCene, cenaPakiranjaZaKupca, normDavcna, B2B_STATUSI, prodajalneKupca, vpcArtikla } from "@/lib/b2b";
import { mailPotrditev, mailPonastavitev, mailProdajiNovaRegistracija, mailAktiviran, mailPovabilo } from "@/lib/b2b-maili";
import { poisciPoDavcni } from "@/lib/vies";
import { prijaviNaENovice } from "@/lib/enovice-resend";
import { zapisiVBazo } from "@/lib/baza";
import { zahtevajAdmina } from "@/lib/akcije/skupno";
import { cenaArtikla } from "@/lib/cene";
import { poisciAdmina } from "@/lib/admin-dostop";

const t = (v) => String(v ?? "").trim();

// ---------------- registracija ----------------
export async function registracija(_prej, formData) {
  const p = Object.fromEntries(formData);
  const drzava = DRZAVE_B2B.some(([k]) => k === p.drzava) ? p.drzava : "SI";
  const tuj = drzava !== "SI";
  const jezikMaila = ["en", "de", "hr"].includes(p.jezik) ? p.jezik : tuj ? (drzava === "HR" ? "hr" : ["DE", "AT", "CH"].includes(drzava) ? "de" : "en") : "sl";
  const podatki = {
    podjetje: t(p.podjetje),
    davcna: davcnaZDrzavo(p.davcna, drzava),
    ime: t(p.ime),
    email: t(p.email).toLowerCase(),
    telefon: t(p.telefon),
    naslov: t(p.naslov),
    posta: t(p.posta),
    kraj: t(p.kraj),
  };
  // tuje podjetje: ne gre v Vasco preverjanje, kontaktira ga izvozni oddelek
  const zacetno = tuj
    ? { status: "caka_odobritev", vasco_sporocilo: `Tuje podjetje (${imeDrzave(drzava)}): kontaktira izvoz (export@).` }
    : { status: "preverjanje" };
  const poslovalnica = t(p.poslovalnica).slice(0, 200);
  if (poslovalnica) podatki.poslovalnica_vnos = poslovalnica;
  const geslo = String(p.geslo ?? "");
  if (!podatki.podjetje || !podatki.ime || !podatki.email || !podatki.telefon) return { napaka: "Izpolni vsa obvezna polja." };
  if (!tuj && podatki.davcna.length !== 8) return { napaka: "Davčna številka ni pravilna (8 številk, npr. SI12345678)." };
  if (tuj && podatki.davcna.length < 6) return { napaka: "Vpišite ID za DDV ali davčno številko podjetja." };
  if (!/^\S+@\S+\.\S+$/.test(podatki.email)) return { napaka: "E-naslov ni pravilen." };
  if (geslo.length < 8) return { napaka: "Geslo mora imeti vsaj 8 znakov." };
  if (geslo !== String(p.geslo2 ?? "")) return { napaka: "Gesli se ne ujemata." };
  if (p.pogoji !== "on") return { napaka: "Potrdi splošne pogoje." };

  const sb = supabaseAdmin();
  await zapisiVBazo({ email: podatki.email, ime: podatki.ime, podjetje: podatki.podjetje, telefon: podatki.telefon, davcna: podatki.davcna, vir: "B2B registracija", soglasje: p.novice === "on" });
  const { data: obstaja } = await sb.from("b2b_kupci").select("id").eq("email", podatki.email).maybeSingle();
  if (obstaja) return { napaka: "Ta e-naslov je že registriran. Prijavi se ali ponastavi geslo." };

  if (p.novice === "on") {
    await prijaviNaENovice({ email: podatki.email, ime: podatki.ime, panoga: "B2B kupci" }).catch((e) =>
      console.error("Prijava na e-novice (B2B registracija):", e?.message)
    );
  }

  const { data, error } = await sb.auth.admin.generateLink({ type: "signup", email: podatki.email, password: geslo });
  if (error || !data?.user) {
    if (!/already/i.test(error?.message ?? "")) return { napaka: "Registracija ni uspela. Poskusi znova ali nas pokliči." };
    // E-naslov že ima račun (npr. admin spletne strani): z istim geslom B2B priključimo obstoječemu računu.
    const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: pr, error: pe } = await anon.auth.signInWithPassword({ email: podatki.email, password: geslo });
    if (pe || !pr?.user) return { napaka: "Ta e-naslov že ima račun. Vpiši geslo tega računa ali uporabi drug e-naslov." };
    const { data: kupec, error: e3 } = await sb
      .from("b2b_kupci")
      .insert({ ...podatki, user_id: pr.user.id, ...zacetno })
      .select("*")
      .single();
    if (e3) return { napaka: "Registracija ni uspela. Poskusi znova ali nas pokliči." };
    await mailProdajiNovaRegistracija(kupec, tuj).catch((e) => console.error("B2B obvestilo prodaji:", e?.message));
    return { ok: true, email: podatki.email, obstojec: true, tuj };
  }
  const { data: kupec, error: e2 } = await sb
    .from("b2b_kupci")
    .insert({ ...podatki, user_id: data.user.id, ...zacetno })
    .select("*")
    .single();
  if (e2) {
    await sb.auth.admin.deleteUser(data.user.id).catch(() => {});
    return { napaka: "Registracija ni uspela. Poskusi znova ali nas pokliči." };
  }
  try {
    await mailPotrditev(podatki.email, data.properties.hashed_token, jezikMaila);
  } catch (e) {
    console.error("B2B potrditveni mail:", e?.message);
    return { napaka: "Potrditvenega e-sporočila nismo mogli poslati. Pokliči nas, uredimo ročno." };
  }
  await mailProdajiNovaRegistracija(kupec, tuj).catch((e) => console.error("B2B obvestilo prodaji:", e?.message));
  return { ok: true, email: podatki.email, tuj };
}

// ---------------- prijava / odjava ----------------
export async function prijava(_prej, formData) {
  const email = t(formData.get("email")).toLowerCase();
  const geslo = String(formData.get("geslo") ?? "");
  const sb = await supabaseB2B();
  const { error } = await sb.auth.signInWithPassword({ email, password: geslo });
  if (error) {
    if (/confirm/i.test(error.message)) return { napaka: "E-naslov še ni potrjen. Klikni povezavo v e-sporočilu, ki smo ti ga poslali." };
    return { napaka: "Napačen e-naslov ali geslo." };
  }
  const naprej = t(formData.get("naprej"));
  redirect(naprej.startsWith("/") && !naprej.startsWith("//") ? naprej : "/b2b/racun");
}

export async function odjava() {
  const sb = await supabaseB2B();
  await sb.auth.signOut();
  redirect("/b2b");
}

// ---------------- geslo ----------------
export async function pozabljenoGeslo(_prej, formData) {
  const email = t(formData.get("email")).toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) return { napaka: "E-naslov ni pravilen." };
  const sb = supabaseAdmin();
  const { data: k } = await sb.from("b2b_kupci").select("id").eq("email", email).maybeSingle();
  if (k) {
    const { data, error } = await sb.auth.admin.generateLink({ type: "recovery", email });
    if (!error && data?.properties?.hashed_token) {
      try {
        await mailPonastavitev(email, data.properties.hashed_token);
      } catch (e) {
        console.error("B2B mail za geslo:", e?.message);
      }
    }
  }
  // enak odgovor ne glede na to, ali račun obstaja
  return { ok: true };
}

export async function novoGeslo(_prej, formData) {
  const geslo = String(formData.get("geslo") ?? "");
  if (geslo.length < 8) return { napaka: "Geslo mora imeti vsaj 8 znakov." };
  if (geslo !== String(formData.get("geslo2") ?? "")) return { napaka: "Gesli se ne ujemata." };
  const sb = await supabaseB2B();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return { napaka: "Povezava je potekla. Zahtevaj novo povezavo za geslo." };
  // Geslo nastavimo prek admin API — seja iz povezave v mailu dokazuje, da je uporabnik lastnik e-naslova.
  const { error } = await supabaseAdmin().auth.admin.updateUserById(user.id, { password: geslo, email_confirm: true });
  if (error) {
    console.error("B2B novo geslo:", error.code, error.message);
    if (/weak|should contain|characters/i.test(error.message))
      return { napaka: "Geslo je prešibko: uporabi vsaj 8 znakov z velikimi in malimi črkami ter številko." };
    return { napaka: `Gesla ni bilo mogoče shraniti (${error.message}). Poskusi znova ali nas pokliči.` };
  }
  // osvežimo sejo z novim geslom, da ostane prijavljen
  await sb.auth.signInWithPassword({ email: user.email, password: geslo }).catch(() => {});
  redirect("/b2b/racun?geslo=1");
}

// ---------------- podatki za glavo in cenik ----------------
export async function mojStatus() {
  const k = await trenutniB2B();
  if (!k) return null;
  return { id: k.id, podjetje: k.vasco_naziv || k.podjetje, status: k.status, aktiven: jeAktiven(k) };
}

// ---------------- košarica B2B uporabnika (strežnik, velja 3 dni) ----------------
const KOSARICA_DNI = 3;

export async function naloziKosarico() {
  const k = await trenutniB2B();
  if (!k) return null;
  const sb = supabaseAdmin();
  const { data, error } = await sb.from("b2b_kosarice").select("postavke, posodobljeno").eq("kupec_id", k.id).maybeSingle();
  if (error) return null; // tabela še ne obstaja
  if (!data) return { id: k.id, postavke: [] };
  if (Date.now() - new Date(data.posodobljeno).getTime() > KOSARICA_DNI * 86400000) {
    await sb.from("b2b_kosarice").delete().eq("kupec_id", k.id);
    return { id: k.id, postavke: [], poteklo: true };
  }
  return { id: k.id, postavke: Array.isArray(data.postavke) ? data.postavke : [] };
}

export async function shraniKosarico(postavke) {
  const k = await trenutniB2B();
  if (!k) return;
  const seznam = (Array.isArray(postavke) ? postavke : [])
    .filter((x) => x && Number(x.id) && Number(x.kolicina) > 0)
    .slice(0, 300)
    .map((x) => ({ ...x, id: Number(x.id), kolicina: Math.min(100000, Math.round(Number(x.kolicina))) }));
  const sb = supabaseAdmin();
  if (!seznam.length) await sb.from("b2b_kosarice").delete().eq("kupec_id", k.id);
  else await sb.from("b2b_kosarice").upsert({ kupec_id: k.id, postavke: seznam, posodobljeno: new Date().toISOString() });
}

// B2B cene za artikle (id-ji iz tabele artikli). Vrne null, če kupec ni aktiven B2B.
// Cene in zaloga za prijavljenega B2B uporabnika. Neprijavljen (ali zavrnjen) obiskovalec dobi null:
// cen, zaloge in naročanja ne vidi. Aktiven kupec vidi svoje cene (posebne/rabat),
// registriran, a še neodobren, vidi redne VPC cene (brez DDV).
export async function b2bCene(ids) {
  let k = await trenutniB2B();
  let admin = false;
  if (!k || k.status === "zavrnjen") {
    // administrator brez B2B prijave vidi redne VPC cene in zalogo
    if (!(await jeAdminObiskovalec())) return null;
    k = { podjetje: "Administrator" };
    admin = true;
  }
  const aktiven = !admin && jeAktiven(k);
  // tuje podjetje pred odobritvijo: brez cen in zaloge (kontaktira ga izvoz), vidi isto kot gost
  if (!admin && !aktiven && jeTujaDavcna(k.davcna)) return null;
  const podjetje = k.vasco_naziv || k.podjetje;
  const seznam = (Array.isArray(ids) ? ids : []).map(Number).filter(Boolean).slice(0, 2000);
  const tuj = !admin && jeTujaDavcna(k.davcna);
  if (!seznam.length) return { podjetje, aktiven, tuj, cene: {}, zaloga: {} };
  const sb = supabaseAdmin();
  const art = [];
  for (let i = 0; i < seznam.length; i += 300) {
    const { data } = await sb
      .from("artikli")
      .select("*")
      .in("id", seznam.slice(i, i + 300));
    art.push(...(data ?? []));
  }
  const posebne = aktiven ? await posebneCene(k.vasco_partner, art.map((a) => a.sifra)) : {};
  const cene = {};
  const zaloga = {};
  for (const a of art) {
    if (!a.objavljeno) continue;
    zaloga[a.id] = Number(a.zaloga) || 0;
    const redna = cenaArtikla(a, vpcArtikla(a) || undefined)?.neto ?? null; // redna VPC brez DDV
    const c = aktiven ? cenaPakiranjaZaKupca(a, k, posebne) : cenaArtikla(a, vpcArtikla(a) || undefined);
    if (!c) continue;
    const popust = aktiven && redna && redna > c.neto ? Math.round((1 - c.neto / redna) * 1000) / 10 : 0;
    cene[a.id] = { ...c, redna, popust };
  }
  return { podjetje, aktiven, admin, tuj, cene, zaloga };
}

// ---------------- administracija ----------------
// Shrani podatke kupca iz obrazca v adminu (tudi poslovalnico). Vrne besedilo napake ali null.
async function shraniPodatkeKupca(sb, k, formData, partner, opomba, zdaj) {
  const id = k.id;
  const nov = {
    podjetje: t(formData.get("podjetje")) || k.podjetje,
    davcna: normDavcna(formData.get("davcna")) || k.davcna,
    ime: t(formData.get("ime")) || k.ime,
    email: t(formData.get("email")).toLowerCase() || k.email,
    telefon: t(formData.get("telefon")) || null,
    naslov: t(formData.get("naslov")) || null,
    posta: t(formData.get("posta")) || null,
    kraj: t(formData.get("kraj")) || null,
    opomba_interna: opomba,
    posodobljeno: zdaj,
  };
  if (formData.has("prodajalna") && (Number(formData.get("prodajalna")) || null) !== (k.prodajalna ?? null))
    nov.prodajalna = Number(formData.get("prodajalna")) || null;
  if (!jeTujaDavcna(nov.davcna) && nov.davcna.length !== 8) return "Slovenska davčna mora imeti 8 številk (tujo vpiši s predpono države, npr. HR12345678901).";
  if (nov.email !== k.email) {
    if (!/^\S+@\S+\.\S+$/.test(nov.email)) return "E-naslov ni pravilen.";
    const { data: zaseden } = await sb.from("b2b_kupci").select("id").eq("email", nov.email).neq("id", id).maybeSingle();
    if (zaseden) return `E-naslov ${nov.email} že uporablja drug B2B kupec.`;
    if (k.user_id) {
      const { error } = await sb.auth.admin.updateUserById(k.user_id, { email: nov.email, email_confirm: true });
      if (error) return `E-naslova ni bilo mogoče spremeniti: ${error.message}`;
    }
  }
  // spremenjena davčna ali šifra partnerja -> as-terminal ponovno poveže z Vascom
  if (nov.davcna !== k.davcna || (partner && partner !== Number(k.vasco_partner))) {
    nov.vasco_partner = partner;
    nov.status = jeTujaDavcna(nov.davcna) && !partner ? "caka_odobritev" : "preverjanje";
  }
  const { error } = await sb.from("b2b_kupci").update(nov).eq("id", id);
  if (error) return "Shranjevanje ni uspelo.";
  // Komercialist podjetja: velja za vse uporabnike z isto davčno (vsi vidijo istega)
  if (formData.has("komercialist")) {
    await sb.from("b2b_kupci").update({ komercialist: t(formData.get("komercialist")) || null }).eq("davcna", nov.davcna);
  }
  // Trgovec (vidi stran Za trgovce in police) — prav tako za celo podjetje
  if (formData.has("trgovec_polje")) {
    await sb.from("b2b_kupci").update({ trgovec: formData.get("trgovec") === "on" }).eq("davcna", nov.davcna);
  }
  return null;
}

export async function adminB2B(formData) {
  await zahtevajAdmina();
  const sb = supabaseAdmin();
  const id = formData.get("id");
  const akcija = formData.get("akcija");
  const { data: k } = await sb.from("b2b_kupci").select("*").eq("id", id).single();
  if (!k) return;
  const zdaj = new Date().toISOString();
  const partner = Number(String(formData.get("vasco_partner") ?? "").replace(/\D/g, "")) || null;
  const opomba = t(formData.get("opomba_interna")) || null;

  if (akcija === "zavrni") {
    await sb.from("b2b_kupci").update({ status: "zavrnjen", opomba_interna: opomba, posodobljeno: zdaj }).eq("id", id);
  } else if (akcija === "odobri") {
    // Odobri najprej shrani vse spremembe v obrazcu (tudi izbrano poslovalnico).
    const napaka = await shraniPodatkeKupca(sb, k, formData, partner, opomba, zdaj);
    if (napaka) redirect(`/admin/b2b?napaka=${encodeURIComponent(napaka)}`);
    const { data: posodobljen } = await sb.from("b2b_kupci").select("*").eq("id", id).single();
    if (posodobljen) Object.assign(k, posodobljen);
    // Odobritev: če je partner že prenesen iz Vasca, je dostop aktiven takoj; sicer ga as-terminal prenese in aktivira.
    const novPartner = (partner && partner !== Number(k.vasco_partner)) || k.status === "preverjanje";
    if (!novPartner && k.vasco_partner && k.vasco_sync_ob) {
      await sb.from("b2b_kupci").update({ status: "aktiven", odobreno_rocno: true, opomba_interna: opomba, posodobljeno: zdaj }).eq("id", id);
      await mailAktiviran({ ...k, status: "aktiven" }).catch((e) => console.error("B2B mail aktiviran:", e?.message));
    } else {
      await sb
        .from("b2b_kupci")
        .update({ status: "preverjanje", odobreno_rocno: true, vasco_partner: partner ?? k.vasco_partner, opomba_interna: opomba, posodobljeno: zdaj })
        .eq("id", id);
    }
  } else if (akcija === "preveri") {
    await sb.from("b2b_kupci").update({ status: "preverjanje", vasco_partner: partner ?? k.vasco_partner, opomba_interna: opomba, posodobljeno: zdaj }).eq("id", id);
  } else if (akcija === "povabilo") {
    let ok = true;
    try {
      await posljiPovabilo(k);
    } catch (e) {
      ok = false;
      console.error("B2B povabilo:", e?.message);
    }
    revalidatePath("/admin/b2b");
    if (!ok) redirect(`/admin/b2b?napaka=${encodeURIComponent(`Povabila na ${k.email} ni bilo mogoče poslati. Poskusi znova.`)}`);
    redirect(`/admin/b2b?poslano=${encodeURIComponent(k.email)}`);
  } else if (akcija === "geslo") {
    // Admin ročno nastavi geslo (brez povezave po e-pošti): račun je takoj potrjen in dostop ne poteče.
    const geslo = String(formData.get("novo_geslo") ?? "");
    if (geslo.length < 8) redirect(`/admin/b2b?napaka=${encodeURIComponent("Geslo mora imeti vsaj 8 znakov.")}`);
    let uid = k.user_id;
    if (!uid) {
      const { data: nov, error } = await sb.auth.admin.createUser({ email: k.email, password: geslo, email_confirm: true });
      if (error) redirect(`/admin/b2b?napaka=${encodeURIComponent("Računa ni bilo mogoče ustvariti: " + error.message)}`);
      uid = nov.user.id;
      await sb.from("b2b_kupci").update({ user_id: uid, posodobljeno: zdaj }).eq("id", id);
    } else {
      const { error } = await sb.auth.admin.updateUserById(uid, { password: geslo, email_confirm: true });
      if (error) redirect(`/admin/b2b?napaka=${encodeURIComponent("Gesla ni bilo mogoče nastaviti: " + error.message)}`);
    }
    revalidatePath("/admin/b2b");
    redirect(`/admin/b2b?geslo=${encodeURIComponent(k.email)}`);
  } else if (akcija === "shrani") {
    const napaka = await shraniPodatkeKupca(sb, k, formData, partner, opomba, zdaj);
    if (napaka) redirect(`/admin/b2b?napaka=${encodeURIComponent(napaka)}`);
    revalidatePath("/admin/b2b");
    redirect("/admin/b2b?shranjeno=1");
  }
  revalidatePath("/admin/b2b");
  redirect(`/admin/b2b?shranjeno=${akcija === "odobri" ? "odobreno" : akcija === "zavrni" ? "zavrnjeno" : "1"}`);
}

// Izbriše B2B uporabnika. Naročila ostanejo (brez povezave na uporabnika), košarica se izbriše.
// Prijavni račun se izbriše samo, če ni admin in ga ne uporablja noben drug B2B zapis.
export async function izbrisiB2B(formData) {
  await zahtevajAdmina();
  const sb = supabaseAdmin();
  const id = String(formData.get("id") ?? "");
  const { data: k } = await sb.from("b2b_kupci").select("id, user_id, email, ime").eq("id", id).maybeSingle();
  if (!k) redirect("/admin/b2b");
  await sb.from("narocila").update({ b2b_kupec_id: null }).eq("b2b_kupec_id", id);
  const { error } = await sb.from("b2b_kupci").delete().eq("id", id);
  if (error) redirect(`/admin/b2b?napaka=${encodeURIComponent(`Brisanje ni uspelo: ${error.message}`)}`);
  if (k.user_id) {
    try {
      const { data: drugi } = await sb.from("b2b_kupci").select("id").eq("user_id", k.user_id).limit(1);
      const { data: u } = await sb.auth.admin.getUserById(k.user_id);
      const jeAdmin = u?.user ? await poisciAdmina(sb, u.user) : null;
      if (!drugi?.length && !jeAdmin) await sb.auth.admin.deleteUser(k.user_id);
    } catch (e) {
      console.error("B2B brisanje računa:", e?.message);
    }
  }
  revalidatePath("/admin/b2b");
  redirect(`/admin/b2b?izbrisano=${encodeURIComponent(k.email || k.ime || "")}`);
}

// Vklop / izklop »Računi v B2B« za podjetje (Vasco partner).
export async function preklopiRacuneB2B(formData) {
  await zahtevajAdmina();
  const partner = Number(formData.get("partner")) || null;
  if (!partner) redirect(`/admin/b2b?napaka=${encodeURIComponent("Podjetje še nima šifre partnerja iz Vasca.")}`);
  const sb = supabaseAdmin();
  const vklopi = formData.get("vklopi") === "1";
  const { error } = vklopi
    ? await sb.from("b2b_racuni_partnerji").upsert({ vasco_partner: partner }, { onConflict: "vasco_partner", ignoreDuplicates: true })
    : await sb.from("b2b_racuni_partnerji").delete().eq("vasco_partner", partner);
  if (error) redirect(`/admin/b2b?napaka=${encodeURIComponent(/b2b_racuni_partnerji/.test(error.message) ? "Najprej zaženi SQL 51-b2b-racuni.sql." : error.message)}`);
  revalidatePath("/admin/b2b");
  redirect(`/admin/b2b?shranjeno=${vklopi ? "racuni-vklop" : "racuni-izklop"}`);
}

// ---------------- ročno odprt B2B kupec (komercialist v administraciji) ----------------

// Povezava za potrditev + geslo. Nov uporabnik -> invite, obstoječ -> recovery. Vrne user_id.
async function posljiPovabilo(kupec) {
  const sb = supabaseAdmin();
  let { data, error } = await sb.auth.admin.generateLink({ type: "invite", email: kupec.email });
  let tip = "invite";
  if (error || !data?.properties?.hashed_token) {
    ({ data, error } = await sb.auth.admin.generateLink({ type: "recovery", email: kupec.email }));
    tip = "recovery";
  }
  if (error || !data?.properties?.hashed_token) throw new Error(error?.message || "povezave ni bilo mogoče ustvariti");
  await mailPovabilo(kupec, data.properties.hashed_token, tip);
  return data.user?.id ?? null;
}

// Drugi uporabniki istega podjetja (ista davčna) — aktiven z Vasco partnerjem najprej.
async function sorodniki(davcna) {
  const { data } = await supabaseAdmin().from("b2b_kupci").select("*").eq("davcna", davcna).limit(50);
  const red = (k) => (k.status === "aktiven" && k.vasco_partner ? 0 : k.vasco_partner ? 1 : 2);
  return [...(data ?? [])].sort((a, b) => red(a) - red(b));
}

// Javno iskanje (obrazec za registracijo): samo register FURS/VIES.
export async function poisciPodjetjeJavno(davcna, drzava = "SI") {
  const r = await poisciPoDavcni(davcnaZDrzavo(davcna, drzava));
  return { najdeno: Boolean(r.najdeno), napaka: r.napaka ?? null, davcna: r.davcna, podjetje: r.podjetje, naslov: r.naslov, posta: r.posta, kraj: r.kraj };
}

export async function poisciPodjetje(davcna) {
  await zahtevajAdmina();
  const d = normDavcna(davcna);
  const obst = d.length === 8 || jeTujaDavcna(d) ? await sorodniki(d) : [];
  if (obst.length) {
    const k = obst[0];
    return {
      davcna: d,
      najdeno: true,
      vir: "obstojece",
      podjetje: k.vasco_naziv || k.podjetje,
      naslov: k.naslov || k.vasco_naslov || "",
      posta: k.posta || "",
      kraj: k.kraj || "",
      vasco_partner: k.vasco_partner ? String(k.vasco_partner) : "",
      aktiven: k.status === "aktiven" && Boolean(k.vasco_partner),
      uporabniki: obst.map((x) => `${x.ime} · ${x.email} (${B2B_STATUSI[x.status] ?? x.status})`),
      prodajalne: (await prodajalneKupca(k.vasco_partner)).map((p) => ({ sifra: p.sifra, naziv: `${p.naziv2 || p.naziv}: ${p.naslov ?? ""}, ${p.posta ?? ""}` })),
    };
  }
  return await poisciPoDavcni(davcna);
}

export async function ustvariB2B(_prej, formData) {
  const admin = await zahtevajAdmina();
  const p = Object.fromEntries(formData);
  const podatki = {
    podjetje: t(p.podjetje),
    davcna: normDavcna(p.davcna),
    ime: t(p.ime),
    email: t(p.email).toLowerCase(),
    telefon: t(p.telefon) || null,
    naslov: t(p.naslov) || null,
    posta: t(p.posta) || null,
    kraj: t(p.kraj) || null,
  };
  const partner = Number(String(p.vasco_partner ?? "").replace(/\D/g, "")) || null;
  if (!podatki.podjetje || !podatki.ime || !podatki.email) return { napaka: "Vpiši podjetje, ime in e-naslov kontaktne osebe." };
  if (!jeTujaDavcna(podatki.davcna) && podatki.davcna.length !== 8) return { napaka: "Slovenska davčna mora imeti 8 številk (tujo vpiši s predpono države, npr. HR12345678901)." };
  if (!/^\S+@\S+\.\S+$/.test(podatki.email)) return { napaka: "E-naslov ni pravilen." };

  const sb = supabaseAdmin();
  const { data: obstaja } = await sb.from("b2b_kupci").select("id").eq("email", podatki.email).maybeSingle();
  if (obstaja) return { napaka: "Ta e-naslov že ima B2B dostop. Pri kupcu spodaj klikni »Pošlji povabilo za geslo«." };

  const opombe = [
    `Odprl/a: ${admin.ime || admin.email} (${new Date().toLocaleDateString("sl-SI", { timeZone: "Europe/Ljubljana" })})`,
    t(p.kontakti) ? `Kontakti: ${t(p.kontakti)}` : "",
    t(p.opomba_interna),
  ].filter(Boolean);

  let userId;
  try {
    userId = await posljiPovabilo(podatki);
  } catch (e) {
    console.error("B2B povabilo:", e?.message);
    return { napaka: "Povabila nismo mogli poslati. Preveri e-naslov in poskusi znova." };
  }
  if (!userId) return { napaka: "Računa nismo mogli ustvariti. Poskusi znova." };

  // Isto podjetje že ima B2B uporabnika s povezanim Vasco partnerjem -> nov uporabnik prevzame povezavo in je takoj aktiven.
  const vir = (await sorodniki(podatki.davcna)).find((k) => k.vasco_partner && (!partner || Number(k.vasco_partner) === partner));
  const vasco = vir
    ? {
        vasco_partner: vir.vasco_partner,
        vasco_naziv: vir.vasco_naziv,
        vasco_naslov: vir.vasco_naslov,
        vasco_posta: vir.vasco_posta,
        rok_placila: vir.rok_placila,
        rabat: vir.rabat,
        ustavljena_prodaja: vir.ustavljena_prodaja,
        vasco_emaili: vir.vasco_emaili,
        vasco_sync_ob: vir.vasco_sync_ob,
        vasco_sporocilo: vir.vasco_sporocilo,
        // nov uporabnik prevzame komercialista in oznako trgovec podjetja
        ...(vir.komercialist !== undefined ? { komercialist: vir.komercialist } : {}),
        ...(vir.trgovec !== undefined ? { trgovec: vir.trgovec } : {}),
      }
    : { vasco_partner: partner };
  const status = vir && vir.status === "aktiven" ? "aktiven" : "preverjanje";

  const { error } = await sb.from("b2b_kupci").insert({
    ...podatki,
    ...vasco,
    user_id: userId,
    status,
    odobreno_rocno: true,
    ...(Number(p.prodajalna) ? { prodajalna: Number(p.prodajalna) } : {}),
    opomba_interna: opombe.join(" · "),
  });
  if (error) {
    console.error("B2B ročni vnos:", error.message);
    return { napaka: /user_id/.test(error.message) ? "Ta uporabnik je že povezan z drugim B2B podjetjem." : "Shranjevanje ni uspelo." };
  }
  revalidatePath("/admin/b2b");
  return { ok: true, email: podatki.email, podjetje: podatki.podjetje, aktiven: status === "aktiven" };
}

// Certifikati (ETA, DoP, certifikat) izdelka — samo za prijavljene B2B uporabnike.
export async function b2bCertifikati(izdelekId) {
  const k = await trenutniB2B();
  if ((!k || k.status === "zavrnjen") && !(await jeAdminObiskovalec())) return null;
  const { data } = await supabaseAdmin()
    .from("dokumenti")
    .select("id, naziv, tip, jezik, datoteka_url")
    .eq("izdelek_id", Number(izdelekId))
    .in("tip", ["eta", "dop", "certifikat"]);
  return data ?? [];
}
