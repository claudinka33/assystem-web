"use server";

import { supabaseAdmin } from "@/lib/supabase-server";
import { cenaArtikla, zaokrozi, DDV, izracunajPostnino, DOPLACILO_POVZETJE } from "@/lib/cene";
import { posljiPotrdila } from "@/lib/narocila-potrdila";
import { izracunajPopust, zabeleziUporabo } from "@/lib/popusti";
import { prijaviNaENovice } from "@/lib/enovice-resend";
import { zapisiVBazo } from "@/lib/baza";
import { jeTujaDavcna } from "@/lib/b2b-drzave";
import { Resend } from "resend";
import { prevedi } from "@/lib/i18n/prevajalnik";
import { kljuc } from "@/lib/i18n/skupno";
import { jeZaposleni, trenutniB2B, jeAktiven, posebneCene, cenaPakiranjaZaKupca, jeTestniB2B } from "@/lib/b2b";
import { stripeVklopljen, paypalVklopljen, stripeSeja, paypalNarocilo } from "@/lib/placila";

// Načini plačila, ki so trenutno na voljo (kartica/PayPal samo, ko so ključi v Vercelu).
async function naciniNaVoljo() {
  return ["predracun", "povzetje", ...(stripeVklopljen() ? ["kartica"] : []), ...(paypalVklopljen() ? ["paypal"] : [])];
}
export async function pridobiPlacila() {
  return naciniNaVoljo();
}
const SPLETNO = ["kartica", "paypal"];

export async function pridobiDostave() {
  const { data } = await supabaseAdmin()
    .from("dostava")
    .select("id, naziv, koda, cena, brezplacno_nad")
    .eq("aktivno", true)
    .order("vrstni_red");
  // Osebni prevzem prepoznamo po nazivu; če ga v tabeli ni, ga dodamo.
  const vrstice = (data ?? []).map((d) => ({ ...d, koda: /prevzem/i.test(d.naziv) ? "osebno" : d.koda }));
  if (vrstice.some((d) => d.koda === "osebno")) return vrstice;
  return [...vrstice, { id: 0, naziv: "Osebni prevzem: Šmarje pri Jelšah", koda: "osebno", cena: 0, brezplacno_nad: null }];
}

// B2C naročilo iz košarice. Cene in dostavo izračuna strežnik iz baze.
export async function oddajNarocilo(vnos) {
  const sb = supabaseAdmin();
  const p = vnos?.podatki ?? {};
  const postavke = (vnos?.postavke ?? []).filter((x) => x.id && x.kolicina > 0).slice(0, 200);

  // Prijavljen aktiven B2B kupec: cene po njegovem ceniku, plačilo na račun, naslov iz Vasca.
  const kupec = await trenutniB2B();
  const b2b = jeAktiven(kupec);
  const test = b2b && jeTestniB2B(kupec);
  if (!b2b) return { napaka: "Spletno naročanje je na voljo samo odobrenim B2B kupcem." };
  if (jeTujaDavcna(kupec.davcna)) return { napaka: "Za podjetja izven Slovenije pošljite povpraševanje, naša izvozna ekipa vam pripravi ponudbo." };
  if (jeZaposleni(kupec)) return { napaka: "Zaposleni AS system ne oddajajo spletnih naročil (dostop je samo za ogled)." };
  if (b2b) {
    if (kupec.ustavljena_prodaja && !test) return { napaka: "Spletno naročanje je za vaše podjetje ustavljeno. Pokličite nas." };
    p.placilo = "racun";
  }

  const obvezno = b2b ? ["ime", "email", "telefon"] : ["ime", "email", "telefon", "ulica", "posta", "kraj"];
  if (obvezno.some((k) => !String(p[k] ?? "").trim())) return { napaka: "Izpolni vsa obvezna polja." };
  if (!/^\S+@\S+\.\S+$/.test(p.email)) return { napaka: "E-naslov ni pravilen." };
  if (!postavke.length) return { napaka: "Košarica je prazna." };
  if (!b2b && !(await naciniNaVoljo()).includes(p.placilo)) return { napaka: "Izberi način plačila." };
  if (!p.pogoji) return { napaka: "Potrdi splošne pogoje." };

  const sv = await sestaviVrstice(postavke, b2b ? kupec : null);
  if (sv.napaka) return { napaka: sv.napaka };
  const vrstice = sv.vrstice;

  const dostave = await pridobiDostave();
  const d = dostave.find((x) => String(x.id) === String(p.dostava)) ?? dostave[0];
  if (p.placilo === "povzetje" && d.koda === "osebno") return { napaka: "Plačilo po povzetju je mogoče samo z dostavo." };

  // koda za popust (izračun samo na strežniku)
  let popust = null;
  if (String(p.koda ?? "").trim()) {
    popust = await izracunajPopust(p.koda, vrstice, { b2b });
    if (popust.napaka) return { napaka: popust.napaka };
    for (const v of vrstice) if (popust.poVrsticah[v.artikel_id]) v.popust_neto = popust.poVrsticah[v.artikel_id];
  }

  const blagoNeto = zaokrozi(vrstice.reduce((s, v) => s + v.vrstica_neto, 0));
  const popustNeto = popust?.popustNeto ?? 0;
  const neto = zaokrozi(blagoNeto - popustNeto);
  const brutoBlago = zaokrozi(neto * (1 + DDV));
  // poštnina po vrednosti blaga pred popustom (kupec ne izgubi brezplačne dostave zaradi kode)
  const postnina = zaokrozi(
    (popust?.brezplacnaDostava ? 0 : izracunajPostnino(d, zaokrozi(blagoNeto * (1 + DDV)))) +
      (p.placilo === "povzetje" ? DOPLACILO_POVZETJE : 0)
  );
  const ddv = zaokrozi(neto * DDV + (postnina - postnina / (1 + DDV)));
  const skupaj = zaokrozi(brutoBlago + postnina);

  let naslov = { naziv: p.podjetje || null, ime: p.ime, ulica: p.ulica, posta: p.posta, kraj: p.kraj, drzava: p.drzava || "SI", telefon: p.telefon };
  let naslovDostava = naslov;
  let prodajalna = null;
  const b2bPolja = {};
  if (b2b) {
    naslov = { naziv: kupec.vasco_naziv || kupec.podjetje, ime: p.ime, ulica: kupec.vasco_naslov || kupec.naslov, posta: kupec.vasco_posta || `${kupec.posta ?? ""} ${kupec.kraj ?? ""}`.trim(), kraj: "", drzava: "SI", telefon: p.telefon, davcna: kupec.davcna };
    naslovDostava = naslov;
    // Dostava na drug naslov (npr. gradbišče): kupec ga vpiše na blagajni
    const drug = d.koda !== "osebno" && p.prodajalna === "drug";
    if (drug) {
      const t = (v, n) => String(v ?? "").trim().slice(0, n);
      const dn = { naziv: t(p.dost_naziv, 120), ulica: t(p.dost_ulica, 120), posta: t(p.dost_posta, 10), kraj: t(p.dost_kraj, 80), telefon: t(p.dost_telefon, 40) };
      if (!dn.naziv || !dn.ulica || !dn.posta || !dn.kraj) return { napaka: "Za dostavo na drug naslov vpišite prejemnika, ulico, poštno številko in kraj." };
      naslovDostava = { naziv: dn.naziv, ime: p.ime, ulica: dn.ulica, posta: dn.posta, kraj: dn.kraj, drzava: "SI", telefon: dn.telefon || p.telefon, drugNaslov: true };
      p._drugNaslov = `DOSTAVA NA DRUG NASLOV: ${dn.naziv}, ${dn.ulica}, ${dn.posta} ${dn.kraj}${dn.telefon ? `, tel. ${dn.telefon}` : ""}`;
      p.prodajalna = "";
    } else if (kupec.prodajalna) p.prodajalna = kupec.prodajalna; // uporabnik poslovalnice naroča samo zanjo
    if (d.koda !== "osebno" && p.prodajalna) {
      const { data: pr } = await sb
        .from("b2b_prodajalne")
        .select("sifra, naziv, naziv2, naslov, posta")
        .eq("vasco_partner", kupec.vasco_partner)
        .eq("sifra", Number(p.prodajalna))
        .maybeSingle();
      if (pr) {
        prodajalna = pr.sifra;
        naslovDostava = { naziv: pr.naziv2 || pr.naziv, ime: p.ime, ulica: pr.naslov, posta: pr.posta, kraj: "", drzava: "SI", telefon: p.telefon };
      }
    }
    Object.assign(b2bPolja, { b2b_kupec_id: kupec.id, vasco_partner: kupec.vasco_partner, prodajalna });
  }
  const opomba = [test ? "TESTNO NAROČILO — ne pošiljaj" : "", p._drugNaslov || "", p.narocilnica ? `Naročilnica kupca: ${String(p.narocilnica).slice(0, 40)}` : "", p.opomba || ""].filter(Boolean).join("\n") || null;
  const { data: nar, error } = await sb
    .from("narocila")
    .insert({
      ...b2bPolja,
      tip: b2b ? "B2B" : "B2C",
      kontakt_ime: p.ime,
      kontakt_email: p.email,
      kontakt_telefon: p.telefon,
      naslov_racun: naslov,
      naslov_dostava: naslovDostava,
      neto,
      ddv,
      postnina,
      popust: popust ? popust.popustBruto : 0,
      ...(popust ? { popust_koda: popust.koda } : {}),
      skupaj,
      valuta: "EUR",
      nacin_placila: p.placilo,
      status_placila: "neplačano",
      nacin_dostave: d.naziv,
      status: "novo",
      opomba_kupca: opomba,
    })
    .select("id, stevilka")
    .single();
  if (error || !nar) return { napaka: "Naročila ni bilo mogoče shraniti. Poskusi znova ali nas pokliči." };

  let stevilka = nar.stevilka;
  if (!stevilka) {
    stevilka = `SN-${new Date().getFullYear()}-${String(nar.id).padStart(5, "0")}`;
    await sb.from("narocila").update({ stevilka }).eq("id", nar.id);
  }
  await sb.from("narocilo_postavke").insert(vrstice.map((v) => ({ ...v, narocilo_id: nar.id })));
  if (popust) await zabeleziUporabo(popust.id).catch(() => {});

  await zapisiVBazo({ email: p.email, ime: p.ime, podjetje: p.podjetje, telefon: p.telefon, vir: b2b ? "naročilo B2B" : "spletno naročilo", soglasje: Boolean(p.novice) });

  // Kupec je odkljukal prijavo na e-novice
  if (p.novice) {
    await prijaviNaENovice({ email: p.email, ime: p.ime, panoga: b2b ? "B2B kupci" : "Spletni kupci (B2C)" }).catch((e) =>
      console.error("Prijava na e-novice (naročilo):", e?.message)
    );
  }

  // Kartica / PayPal: potrdilo gre šele, ko je plačilo potrjeno (webhook ali vrnitev s plačila).
  if (SPLETNO.includes(p.placilo)) {
    try {
      const pl = await zacniPlacilo({ id: nar.id, stevilka, skupaj, kontakt_email: p.email, nacin_placila: p.placilo });
      return { stevilka, skupaj, placilo: p.placilo, preusmeritev: pl.url };
    } catch (e) {
      console.error("Začetek spletnega plačila ni uspel:", e?.message);
      return { napaka: `Naročilo ${stevilka} je shranjeno, plačila pa ni bilo mogoče začeti. Pokličite nas ali izberite plačilo po predračunu.` };
    }
  }

  await posljiPotrdila(nar.id);
  return { stevilka, skupaj, placilo: p.placilo };
}

async function zacniPlacilo(n) {
  const pl = n.nacin_placila === "kartica" ? await stripeSeja(n) : await paypalNarocilo(n);
  await supabaseAdmin().from("narocila").update({ placilo_ref: pl.ref }).eq("id", n.id);
  return pl;
}

// Ponovni poskus plačila (stran /blagajna/preklic). Samo za neplačana spletna plačila.
export async function ponovnoPlacaj(stevilka) {
  const { data: n } = await supabaseAdmin()
    .from("narocila")
    .select("id, stevilka, skupaj, kontakt_email, nacin_placila, status_placila, status")
    .eq("stevilka", String(stevilka ?? ""))
    .single();
  if (!n || !SPLETNO.includes(n.nacin_placila)) return { napaka: "Naročila ni mogoče najti." };
  if (n.status_placila === "plačano") return { napaka: "Naročilo je že plačano." };
  if (n.status === "preklicano") return { napaka: "Naročilo je preklicano." };
  try {
    return { preusmeritev: (await zacniPlacilo(n)).url };
  } catch (e) {
    return { napaka: "Plačila trenutno ni mogoče začeti. Pokličite nas." };
  }
}

// Cene postavk iz baze (B2C ali po ceniku B2B kupca).
async function sestaviVrstice(postavke, kupec, { brezZaloge = false } = {}) {
  const sb = supabaseAdmin();
  const { data: art } = await sb
    .from("artikli")
    .select("*")
    .in("id", postavke.map((x) => x.id));
  const poId = Object.fromEntries((art ?? []).map((a) => [a.id, a]));
  const posebne = kupec ? await posebneCene(kupec.vasco_partner, (art ?? []).map((a) => a.sifra)) : null;
  const vrstice = [];
  for (const x of postavke) {
    const a = poId[x.id];
    const c = a && a.objavljeno ? (kupec ? cenaPakiranjaZaKupca(a, kupec, posebne) : cenaArtikla(a)) : null;
    if (!c) return { napaka: `Artikla ${a?.sifra ?? x.id} trenutno ni mogoče naročiti prek spleta.` };
    if (!brezZaloge && !(Number(a.zaloga) > 0)) return { napaka: `Artikla ${a.sifra} ${a.dimenzija ?? ""} trenutno ni na zalogi. Odstranite ga iz košarice ali nas vprašajte za rok dobave.` };
    const kol = Math.min(Math.max(1, Math.floor(x.kolicina)), 9999);
    vrstice.push({
      artikel_id: a.id,
      sifra: a.sifra,
      naziv: `${a.naziv}${a.dimenzija ? " " + a.dimenzija : ""}`,
      kolicina: kol,
      enota: c.kos > 1 ? `pak (${c.kos} kos)` : "kos",
      cena_neto: c.neto,
      ddv_stopnja: DDV * 100,
      vrstica_neto: zaokrozi(c.neto * kol),
    });
  }
  return { vrstice };
}

// Predogled kode na blagajni: vrne opis in znesek popusta (z DDV) ali napako.
export async function preveriKodo(koda, postavke) {
  const k = await trenutniB2B();
  const b2b = jeAktiven(k);
  const seznam = (Array.isArray(postavke) ? postavke : []).filter((x) => x.id && x.kolicina > 0).slice(0, 200);
  if (!seznam.length) return { napaka: "Košarica je prazna." };
  const sv = await sestaviVrstice(seznam, b2b ? k : null);
  if (sv.napaka) return { napaka: sv.napaka };
  const r = await izracunajPopust(koda, sv.vrstice, { b2b });
  if (r.napaka) return { napaka: r.napaka };
  return { koda: r.koda, opis: r.opis, popustBruto: r.popustBruto, popustNeto: r.popustNeto, brezplacnaDostava: r.brezplacnaDostava };
}

// Slike za košarico: slika izdelka za vsak artikel (dokler artikli nimajo svojih fotografij).
export async function slikeArtiklov(ids) {
  const seznam = (Array.isArray(ids) ? ids : []).map(Number).filter(Boolean).slice(0, 200);
  if (!seznam.length) return {};
  const sb = supabaseAdmin();
  const { data: art } = await sb.from("artikli").select("id, izdelek_id").in("id", seznam);
  const izd = [...new Set((art ?? []).map((a) => a.izdelek_id).filter(Boolean))];
  if (!izd.length) return {};
  const { data: iz } = await sb.from("izdelki").select("id, slika_url").in("id", izd);
  const slika = Object.fromEntries((iz ?? []).map((i) => [i.id, i.slika_url]));
  return Object.fromEntries((art ?? []).filter((a) => slika[a.izdelek_id]).map((a) => [a.id, slika[a.izdelek_id]]));
}

// Nazivi izdelkov za košarico v jeziku strani (v košarici je shranjen naziv iz jezika, v katerem je bil artikel dodan).
export async function naziviArtiklov(ids, jezik = "sl") {
  const seznam = (Array.isArray(ids) ? ids : []).map(Number).filter(Boolean).slice(0, 200);
  if (!seznam.length) return {};
  const sb = supabaseAdmin();
  const { data: art } = await sb.from("artikli").select("id, izdelek_id, naziv").in("id", seznam);
  const izd = [...new Set((art ?? []).map((a) => a.izdelek_id).filter(Boolean))];
  const { data: iz } = izd.length ? await sb.from("izdelki").select("id, naziv").in("id", izd) : { data: [] };
  const poIzd = Object.fromEntries((iz ?? []).map((i) => [i.id, i.naziv]));
  const sl = Object.fromEntries((art ?? []).map((a) => [a.id, poIzd[a.izdelek_id] || a.naziv]).filter(([, n]) => n));
  if (!["en", "de", "hr"].includes(jezik)) return sl;
  try {
    const slovar = await prevedi(jezik, [...new Set(Object.values(sl))], { vir: "kosarica" });
    return Object.fromEntries(Object.entries(sl).map(([id, n]) => [id, slovar[kljuc(n)] || n]));
  } catch {
    return sl;
  }
}

// Tuji B2B kupec: namesto naročila pošlje povpraševanje izvozni ekipi (cena brez DDV, dostava po dogovoru).
const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const evro = (n) => `${Number(n ?? 0).toLocaleString("sl-SI", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

export async function povprasevanjeTujina(vnos) {
  const kupec = await trenutniB2B();
  if (!jeAktiven(kupec) || !jeTujaDavcna(kupec.davcna)) return { napaka: "Povpraševanje je na voljo samo odobrenim tujim B2B kupcem." };
  const p = vnos?.podatki ?? {};
  const t = (v, n = 200) => String(v ?? "").trim().slice(0, n);
  const ime = t(p.ime, 120), email = t(p.email, 160).toLowerCase(), telefon = t(p.telefon, 40);
  if (!ime || !email || !telefon) return { napaka: "Izpolni vsa obvezna polja." };
  if (!/^\S+@\S+\.\S+$/.test(email)) return { napaka: "E-naslov ni pravilen." };
  if (!p.pogoji) return { napaka: "Potrdi splošne pogoje." };
  const postavke = (vnos?.postavke ?? []).filter((x) => x.id && x.kolicina > 0).slice(0, 200);
  if (!postavke.length) return { napaka: "Košarica je prazna." };
  const sv = await sestaviVrstice(postavke, kupec, { brezZaloge: true });
  if (sv.napaka) return { napaka: sv.napaka };
  const vrstice = sv.vrstice;
  const neto = zaokrozi(vrstice.reduce((s, v) => s + v.vrstica_neto, 0));
  const podjetje = kupec.vasco_naziv || kupec.podjetje;
  const sedez = [kupec.vasco_naslov || kupec.naslov, kupec.vasco_posta || `${kupec.posta ?? ""} ${kupec.kraj ?? ""}`.trim()].filter(Boolean).join(", ");
  const drug = p.kam === "drug";
  const dostava = drug
    ? [t(p.dost_naziv, 120), t(p.dost_ulica, 120), `${t(p.dost_posta, 12)} ${t(p.dost_kraj, 80)}`.trim(), t(p.dost_drzava, 60), t(p.dost_telefon, 40)].filter(Boolean).join(", ")
    : `Sedež: ${sedez}`;
  if (drug && (!t(p.dost_ulica) || !t(p.dost_kraj))) return { napaka: "Vpišite naslov dostave (ulica in kraj)." };
  const opomba = t(p.opomba, 1000), narocilnica = t(p.narocilnica, 40);

  const besedilo = [
    `Povpraševanje iz B2B portala (tuji kupec, davčna ${kupec.davcna}${kupec.vasco_partner ? `, Vasco ${kupec.vasco_partner}` : ""})`,
    `Dostava: ${dostava}`,
    narocilnica ? `Št. naročilnice kupca: ${narocilnica}` : "",
    opomba ? `Opomba: ${opomba}` : "",
    "",
    ...vrstice.map((v) => `${v.kolicina} × ${v.sifra} ${v.naziv} (${v.enota}) à ${evro(v.cena_neto)} = ${evro(v.vrstica_neto)}`),
    `Skupaj brez DDV: ${evro(neto)}`,
  ].filter((x) => x !== "").join("\n");

  const { error } = await supabaseAdmin().from("povprasevanja").insert({
    ime,
    email,
    podjetje,
    telefon,
    sporocilo: besedilo,
    vir: "b2b-tujina",
    izdelki: vrstice.map((v) => ({ naziv: v.naziv, sifra: v.sifra, kolicina: v.kolicina, enota: v.enota, cena_neto: v.cena_neto })),
  });
  if (error) return { napaka: "Povpraševanja ni bilo mogoče shraniti. Poskusite znova ali pišite na export@as-system.si." };

  const kljuc = process.env.RESEND_API_KEY;
  if (kljuc) {
    const vr = vrstice
      .map((v) => `<tr><td style="padding:6px 8px;border-bottom:1px solid #eee;">${v.kolicina}×</td><td style="padding:6px 8px;border-bottom:1px solid #eee;"><b>${esc(v.sifra)}</b><br>${esc(v.naziv)} <span style="color:#777">(${esc(v.enota)})</span></td><td style="padding:6px 8px;border-bottom:1px solid #eee;text-align:right;">${evro(v.cena_neto)}</td><td style="padding:6px 8px;border-bottom:1px solid #eee;text-align:right;"><b>${evro(v.vrstica_neto)}</b></td></tr>`)
      .join("");
    const html = `<div style="max-width:680px;font-family:Arial,sans-serif;font-size:14px;color:#1a1d21;">
      <h2 style="color:#C8102E;margin:0 0 12px;">Povpraševanje tujega B2B kupca</h2>
      <p><b>${esc(podjetje)}</b> · ${esc(kupec.davcna)}${kupec.vasco_partner ? ` · Vasco ${esc(kupec.vasco_partner)}` : ""}<br>${esc(ime)} · <a href="mailto:${esc(email)}">${esc(email)}</a> · ${esc(telefon)}</p>
      <p><b>Dostava:</b> ${esc(dostava)}${narocilnica ? `<br><b>Naročilnica kupca:</b> ${esc(narocilnica)}` : ""}${opomba ? `<br><b>Opomba:</b> ${esc(opomba)}` : ""}</p>
      <table style="width:100%;border-collapse:collapse;font-size:13px;"><tr style="background:#f3f4f5;"><th style="padding:6px 8px;text-align:left;">Kol.</th><th style="padding:6px 8px;text-align:left;">Artikel</th><th style="padding:6px 8px;text-align:right;">Cena / pak.</th><th style="padding:6px 8px;text-align:right;">Vrednost</th></tr>${vr}
      <tr><td colspan="3" style="padding:8px;text-align:right;"><b>Skupaj brez DDV</b></td><td style="padding:8px;text-align:right;"><b>${evro(neto)}</b></td></tr></table>
      <p style="color:#555;">Cene so po ceniku kupca na portalu. Pripravite ponudbo s prevozom in DDV obravnavo za izvoz. Odgovor na ta mail gre neposredno kupcu.</p>
    </div>`;
    try {
      await new Resend(kljuc).emails.send({
        from: `AS system splet <${process.env.EMAIL_POSILJATELJ || "splet@assystem.si"}>`,
        to: ["export@as-system.si", "claudia.seidl@as-system.si"],
        replyTo: email,
        subject: `Povpraševanje (B2B tujina): ${podjetje} · ${evro(neto)}`,
        html,
      });
    } catch (e) {
      console.error("Povpraševanje tujina mail:", e?.message);
    }
  }
  await zapisiVBazo({ email, ime, podjetje, telefon, vir: "povpraševanje B2B tujina" }).catch(() => {});
  return { ok: true };
}
