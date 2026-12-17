// MCP strežnik za Claude: administracija assystem.si (branje + izbrane spremembe).
// Naslov: https://assystem.si/api/mcp/<MCP_KLJUC>  (ključ je v Vercel env MCP_KLJUC)
// Spremembe gredo po isti poti kot v /admin: supabaseAdmin + osvežitev predpomnilnika.
import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase-server";
import { revalidatePath } from "@/lib/predpomnilnik";
import { mailAktiviran } from "@/lib/b2b-maili";
import { normZnamka } from "@/lib/znamke";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const sb = () => supabaseAdmin();
const danes = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Ljubljana" });
const minusDni = (n) => {
  const d = new Date(danes() + "T12:00:00");
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
};
const omeji = (n, privzeto, max) => Math.min(Math.max(Number(n) || privzeto, 1), max);
const izberi = (obj, dovoljeno) =>
  Object.fromEntries(Object.entries(obj ?? {}).filter(([k, v]) => dovoljeno.includes(k) && v !== undefined));

function napakaCe(error) {
  if (error) throw new Error(error.message);
}
async function vse(gradi, max = 50000) {
  const out = [];
  for (let od = 0; od < max; od += 1000) {
    const { data, error } = await gradi().range(od, od + 999);
    napakaCe(error);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}
function osveziSplet() {
  revalidatePath("/", "layout");
  revalidatePath("/admin", "layout");
}
function dnevnik(orodje, args) {
  console.log(`[MCP admin] ${orodje} ${JSON.stringify(args).slice(0, 500)}`);
}
const cist = (v) => String(v ?? "").replace(/[,()%*]/g, " ").trim();
const sez = (v) => (Array.isArray(v) ? v.map(String).map((x) => x.trim()).filter(Boolean) : String(v ?? "").split("\n").map((x) => x.trim()).filter(Boolean));

// ---------------------------------------------------------------- BRANJE
const BRANJE = {
  pregled: {
    opis: "Hiter pregled administracije: nova povpraševanja, B2B kupci, ki čakajo, naročila in prijave na delo zadnjih 30 dni, obiski zadnjih 7 dni.",
    shema: {},
    run: async () => {
      const s = sb();
      const [p, b, n, z, o] = await Promise.all([
        s.from("povprasevanja").select("id,status", { count: "exact" }).neq("status", "zaključeno").neq("vir", "spam"),
        s.from("b2b_kupci").select("id,status").in("status", ["preverjanje", "caka_odobritev"]),
        s.from("narocila").select("id,skupaj,status").gte("ustvarjeno", minusDni(30)),
        s.from("prijave_zaposlitev").select("id,status").gte("ustvarjeno", minusDni(30)),
        vse(() => s.from("obiski").select("obiskovalec,kanal").gte("cas", minusDni(7)).neq("kanal", "Interno")),
      ]);
      return {
        odprta_povprasevanja: p.data?.length ?? 0,
        b2b_caka: b.data ?? [],
        narocila_30_dni: { stevilo: n.data?.length ?? 0, skupaj_eur: Math.round((n.data ?? []).reduce((a, x) => a + Number(x.skupaj || 0), 0) * 100) / 100 },
        prijave_zaposlitev_30_dni: z.data?.length ?? 0,
        obiski_7_dni: { ogledi: o.length, obiskovalci: new Set(o.map((x) => x.obiskovalec)).size },
      };
    },
  },

  povprasevanja: {
    opis: "Povpraševanja s spletne strani (kontakt, pop-up B2B, rok dobave) z vsebino sporočila in odgovori. Filtri: status, od (datum), iskanje.",
    shema: { status: { type: "string" }, od: { type: "string" }, iskanje: { type: "string" }, limit: { type: "number" } },
    run: async ({ status, od, iskanje, limit }) => {
      let q = sb().from("povprasevanja").select("id,ustvarjeno,ime,podjetje,email,telefon,sporocilo,izdelki,vir,status,opomba,odgovori").order("ustvarjeno", { ascending: false }).limit(omeji(limit, 30, 200));
      if (status) q = q.eq("status", status);
      if (od) q = q.gte("ustvarjeno", od);
      if (iskanje) q = q.or(`ime.ilike.%${cist(iskanje)}%,podjetje.ilike.%${cist(iskanje)}%,email.ilike.%${cist(iskanje)}%,sporocilo.ilike.%${cist(iskanje)}%`);
      const { data, error } = await q;
      napakaCe(error);
      return data;
    },
  },

  narocila: {
    opis: "Spletna naročila (B2B) z zneski, statusom, prenosom v Vasco in po želji postavkami. Filtri: od, status, iskanje (številka, podjetje, e-mail).",
    shema: { od: { type: "string" }, status: { type: "string" }, iskanje: { type: "string" }, postavke: { type: "boolean" }, limit: { type: "number" } },
    run: async ({ od, status, iskanje, postavke, limit }) => {
      let q = sb().from("narocila")
        .select(`id,stevilka,ustvarjeno,tip,kontakt_ime,kontakt_email,naslov_racun,naslov_dostava,neto,ddv,postnina,popust,skupaj,nacin_placila,nacin_dostave,status,opomba_kupca,opomba_interna,vasco_st,vasco_predracun,vasco_napaka,vasco_partner,prodajalna,popust_koda${postavke ? ",narocilo_postavke(sifra,naziv,kolicina,enota,cena_neto,vrstica_neto)" : ""}`)
        .order("ustvarjeno", { ascending: false }).limit(omeji(limit, 30, 200));
      if (od) q = q.gte("ustvarjeno", od);
      if (status) q = q.eq("status", status);
      if (iskanje) q = q.or(`stevilka.ilike.%${cist(iskanje)}%,kontakt_email.ilike.%${cist(iskanje)}%,kontakt_ime.ilike.%${cist(iskanje)}%`);
      const { data, error } = await q;
      napakaCe(error);
      return data;
    },
  },

  prijave_zaposlitev: {
    opis: "Prijave na delovna mesta (ime, e-mail, delovno mesto, sporočilo, status).",
    shema: { od: { type: "string" }, limit: { type: "number" } },
    run: async ({ od, limit }) => {
      let q = sb().from("prijave_zaposlitev").select("id,ustvarjeno,delovno_mesto_naziv,ime,email,telefon,sporocilo,status,cv_url").order("ustvarjeno", { ascending: false }).limit(omeji(limit, 30, 200));
      if (od) q = q.gte("ustvarjeno", od);
      const { data, error } = await q;
      napakaCe(error);
      return data;
    },
  },

  b2b_kupci: {
    opis: "B2B kupci (uporabniki portala): podjetje, davčna, status (preverjanje/caka_odobritev/aktiven/zavrnjen), Vasco partner, poslovalnica, komercialist, trgovec. Iskanje po podjetju, davčni, e-mailu.",
    shema: { iskanje: { type: "string" }, status: { type: "string" }, limit: { type: "number" } },
    run: async ({ iskanje, status, limit }) => {
      let q = sb().from("b2b_kupci")
        .select("id,ustvarjeno,email,ime,telefon,podjetje,davcna,naslov,posta,kraj,status,vasco_partner,vasco_naziv,prodajalna,poslovalnica_vnos,komercialist,trgovec,rok_placila,ustavljena_prodaja,opomba_interna,vasco_sporocilo")
        .order("ustvarjeno", { ascending: false }).limit(omeji(limit, 50, 300));
      if (status) q = q.eq("status", status);
      if (iskanje) q = q.or(`podjetje.ilike.%${cist(iskanje)}%,vasco_naziv.ilike.%${cist(iskanje)}%,davcna.ilike.%${cist(iskanje)}%,email.ilike.%${cist(iskanje)}%`);
      const { data, error } = await q;
      napakaCe(error);
      return data;
    },
  },

  b2b_poslovalnice: {
    opis: "Poslovalnice (prodajalne) Vasco partnerja — za dodelitev poslovalnice B2B kupcu.",
    shema: { vasco_partner: { type: "number" } },
    obvezno: ["vasco_partner"],
    run: async ({ vasco_partner }) => {
      const { data, error } = await sb().from("b2b_prodajalne").select("sifra,naziv,naziv2,naslov,posta,email").eq("vasco_partner", vasco_partner).order("sifra");
      napakaCe(error);
      return data;
    },
  },

  statistika_obiska: {
    opis: "Statistika obiska spletne strani (brez internih obiskov). Razdelitev po: dan, drzava, trg, kanal, stran, kampanja, naprava, jezik, vir. Vrne oglede in unikatne obiskovalce. Privzeto zadnjih 30 dni po dnevih.",
    shema: { od: { type: "string" }, do: { type: "string" }, po: { type: "string", enum: ["dan", "drzava", "trg", "kanal", "stran", "kampanja", "naprava", "jezik", "vir"] }, top: { type: "number" } },
    run: async ({ od = minusDni(30), do: dO = danes(), po = "dan", top = 30 }) => {
      const rows = await vse(() => sb().from("obiski").select("cas,obiskovalec,drzava,trg,kanal,pot,utm_campaign,naprava,jezik,vir_host").gte("cas", od).lte("cas", dO + "T23:59:59").neq("kanal", "Interno"), 200000);
      const kljuc = (r) => ({ dan: r.cas?.slice(0, 10), drzava: r.drzava, trg: r.trg, kanal: r.kanal, stran: r.pot, kampanja: r.utm_campaign, naprava: r.naprava, jezik: r.jezik, vir: r.vir_host })[po] ?? "(ni podatka)";
      const g = {};
      for (const r of rows) {
        const k = kljuc(r);
        g[k] ??= { ogledi: 0, obiskovalci: new Set() };
        g[k].ogledi++;
        g[k].obiskovalci.add(r.obiskovalec);
      }
      let vrstice = Object.entries(g).map(([k, v]) => ({ [po]: k, ogledi: v.ogledi, obiskovalci: v.obiskovalci.size }));
      vrstice = po === "dan" ? vrstice.sort((a, b) => a.dan.localeCompare(b.dan)) : vrstice.sort((a, b) => b.ogledi - a.ogledi).slice(0, omeji(top, 30, 300));
      return { obdobje: { od, do: dO }, skupaj: { ogledi: rows.length, obiskovalci: new Set(rows.map((r) => r.obiskovalec)).size }, vrstice };
    },
  },

  enovice: {
    opis: "E-novice kampanje: naziv, zadeva, segment, status, kdaj poslano in statistika (prejemniki, odprli, kliknili, odjave, odbiti).",
    shema: { limit: { type: "number" } },
    run: async ({ limit }) => {
      const { data, error } = await sb().from("enovice_kampanje").select("id,naziv,zadeva,segment_ime,status,nacrtovano_za,poslano_ob,statistika,statistika_ob").order("ustvarjeno", { ascending: false }).limit(omeji(limit, 20, 100));
      napakaCe(error);
      return (data ?? []).map((k) => {
        const s = k.statistika ?? {};
        return { ...k, statistika: { prejemniki: s.prejemniki, dostavljeno: s.dostavljeno, odprli: s.odprli, kliknili: s.kliknili, odjave: s.odjave, odbiti: s.odbiti, pritozbe: s.pritozbe, povezave: (s.povezave ?? []).filter((p) => !/unsubscribe/.test(p.url)) } };
      });
    },
  },

  kategorije: {
    opis: "Seznam kategorij programa (id, naziv, slug, nadrejena, objavljeno).",
    shema: {},
    run: async () => {
      const { data, error } = await sb().from("kategorije").select("id,nadrejena_id,slug,naziv,opis,vrstni_red,objavljeno,seo_naslov,seo_opis").order("vrstni_red");
      napakaCe(error);
      return data;
    },
  },

  izdelki: {
    opis: "Seznam izdelkov (izdelek = stran izdelka z več artikli). Iskanje po nazivu ali slugu, filter po kategoriji ali znamki.",
    shema: { iskanje: { type: "string" }, kategorija_id: { type: "number" }, znamka: { type: "string" }, limit: { type: "number" } },
    run: async ({ iskanje, kategorija_id, znamka, limit }) => {
      let q = sb().from("izdelki").select("id,slug,naziv,kategorija_id,znamka,objavljeno,vrstni_red,slika_url").order("naziv").limit(omeji(limit, 100, 300));
      if (iskanje) q = q.or(`naziv.ilike.%${cist(iskanje)}%,slug.ilike.%${cist(iskanje)}%`);
      if (kategorija_id) q = q.eq("kategorija_id", kategorija_id);
      if (znamka) q = q.eq("znamka", znamka);
      const { data, error } = await q;
      napakaCe(error);
      return data;
    },
  },

  izdelek: {
    opis: "Celoten izdelek z vsemi besedili (opis, uporaba, prednosti, SEO …) in njegovimi artikli.",
    shema: { id: { type: "number" }, slug: { type: "string" }, artikli_limit: { type: "number" } },
    run: async ({ id, slug, artikli_limit }) => {
      let q = sb().from("izdelki").select("*");
      q = id ? q.eq("id", id) : q.eq("slug", slug);
      const { data: iz, error } = await q.maybeSingle();
      napakaCe(error);
      if (!iz) return { napaka: "Izdelka ni." };
      const { data: art } = await sb().from("artikli").select("id,sifra,naziv,dimenzija,pakiranje,enota,cena_vpc,cena_mpc,zaloga,objavljeno,v_trgovini,slika_url,min_narocilo").eq("izdelek_id", iz.id).order("sifra").limit(omeji(artikli_limit, 200, 1000));
      return { izdelek: iz, artikli: art };
    },
  },

  artikli: {
    opis: "Iskanje artiklov po šifri (začetek ali cela), nazivu ali EAN. Vrne tudi, ali je objavljen, v trgovini in na razprodaji.",
    shema: { iskanje: { type: "string" }, objavljeno: { type: "boolean" }, limit: { type: "number" } },
    obvezno: ["iskanje"],
    run: async ({ iskanje, objavljeno, limit }) => {
      let q = sb().from("artikli").select("id,izdelek_id,sifra,naziv,ean,dimenzija,pakiranje,enota,cena_vpc,cena_mpc,zaloga,objavljeno,v_trgovini,slika_url,min_narocilo").or(`sifra.ilike.${cist(iskanje)}%,naziv.ilike.%${cist(iskanje)}%,ean.eq.${cist(iskanje)}`).order("sifra").limit(omeji(limit, 100, 500));
      if (objavljeno !== undefined) q = q.eq("objavljeno", objavljeno);
      const { data, error } = await q;
      napakaCe(error);
      const { data: rz } = await sb().from("artikli_razprodaja").select("sifra").in("sifra", (data ?? []).map((a) => a.sifra));
      const r = new Set((rz ?? []).map((x) => x.sifra));
      return (data ?? []).map((a) => ({ ...a, razprodaja: r.has(a.sifra) }));
    },
  },

  vsebine: {
    opis: "Vsebinski bloki strani (naslovi in besedila na domači strani, ASfix, private label, proizvodnja, kontakt, o nas, zaposlitev). Brez ključa vrne seznam.",
    shema: { kljuc: { type: "string" } },
    run: async ({ kljuc }) => {
      let q = sb().from("vsebine").select("kljuc,stran,naslov,besedilo,slika_url,posodobljeno").order("kljuc");
      if (kljuc) q = q.eq("kljuc", kljuc);
      const { data, error } = await q;
      napakaCe(error);
      return data;
    },
  },

  novice: {
    opis: "Članki Aktualno/novosti. Brez id vrne seznam, z id celoten članek.",
    shema: { id: { type: "number" } },
    run: async ({ id }) => {
      if (id) {
        const { data, error } = await sb().from("novice").select("*").eq("id", id).maybeSingle();
        napakaCe(error);
        return data;
      }
      const { data, error } = await sb().from("novice").select("id,slug,naslov,povzetek,objavljeno,objavljeno_dne,vrsta").order("objavljeno_dne", { ascending: false });
      napakaCe(error);
      return data;
    },
  },

  prevodi: {
    opis: "Prevodi strani (en, de, hr). Iskanje po slovenskem izvirniku ali prevodu. rocno=true pomeni ročno popravljen prevod.",
    shema: { iskanje: { type: "string" }, jezik: { type: "string", enum: ["en", "de", "hr"] }, limit: { type: "number" } },
    obvezno: ["iskanje"],
    run: async ({ iskanje, jezik, limit }) => {
      let q = sb().from("prevodi").select("id,jezik,vir,prevod,rocno,izvor,posodobljeno").or(`vir.ilike.%${cist(iskanje)}%,prevod.ilike.%${cist(iskanje)}%`).limit(omeji(limit, 50, 300));
      if (jezik) q = q.eq("jezik", jezik);
      const { data, error } = await q;
      napakaCe(error);
      return data;
    },
  },
};

// ---------------------------------------------------------------- PISANJE
const POLJA_IZDELEK = ["naziv", "kratek_opis", "opis", "tehnicni_opis", "uporaba", "prednosti", "material", "eta_stevilka", "objavljeno", "seo_naslov", "seo_opis", "znamka", "kategorija_id", "vrstni_red", "slika_url"];
const POLJA_ARTIKEL = ["objavljeno", "v_trgovini", "slika_url", "min_narocilo", "dimenzija", "izdelek_id"];
const POLJA_KATEGORIJA = ["naziv", "opis", "objavljeno", "vrstni_red", "seo_naslov", "seo_opis", "slika_url", "nadrejena_id"];
const POLJA_B2B = ["prodajalna", "opomba_interna", "telefon", "naslov", "posta", "kraj", "ime"];

const PISANJE = {
  uredi_izdelek: {
    opis: `Spremeni izdelek. Dovoljena polja: ${POLJA_IZDELEK.join(", ")}. uporaba in prednosti sta seznama vrstic. Sprememba slovenskega besedila se samodejno na novo prevede v EN/DE/HR ob naslednjem obisku.`,
    shema: { id: { type: "number" }, polja: { type: "object" } },
    obvezno: ["id", "polja"],
    run: async ({ id, polja }) => {
      const p = izberi(polja, POLJA_IZDELEK);
      if ("uporaba" in p) p.uporaba = sez(p.uporaba);
      if ("prednosti" in p) p.prednosti = sez(p.prednosti);
      if ("znamka" in p) p.znamka = normZnamka(p.znamka);
      if (!Object.keys(p).length) throw new Error("Ni dovoljenih polj za spremembo.");
      p.posodobljeno = new Date().toISOString();
      const { data, error } = await sb().from("izdelki").update(p).eq("id", id).select("id,slug,naziv").single();
      napakaCe(error);
      osveziSplet();
      return { ok: true, izdelek: data, spremenjeno: Object.keys(p) };
    },
  },

  uredi_artikle: {
    opis: `Spremeni enega ali več artiklov naenkrat po šifrah (največ 500). Dovoljena polja: ${POLJA_ARTIKEL.join(", ")} (izdelek_id = premik artikla v drug izdelek). Cene, zaloge in nazivi pridejo iz Vasca in se tu ne spreminjajo.`,
    shema: { sifre: { type: "array", items: { type: "string" } }, polja: { type: "object" } },
    obvezno: ["sifre", "polja"],
    run: async ({ sifre, polja }) => {
      const p = izberi(polja, POLJA_ARTIKEL);
      if (!Object.keys(p).length) throw new Error("Ni dovoljenih polj za spremembo.");
      const s = sez(sifre).slice(0, 500);
      const { data, error } = await sb().from("artikli").update(p).in("sifra", s).select("sifra");
      napakaCe(error);
      osveziSplet();
      const najdene = new Set((data ?? []).map((x) => x.sifra));
      return { ok: true, spremenjenih: najdene.size, ni_najdenih: s.filter((x) => !najdene.has(x)) };
    },
  },

  razprodaja: {
    opis: "Doda artikle na razprodajo ali jih odstrani z nje (po šifrah).",
    shema: { akcija: { type: "string", enum: ["dodaj", "odstrani"] }, sifre: { type: "array", items: { type: "string" } } },
    obvezno: ["akcija", "sifre"],
    run: async ({ akcija, sifre }) => {
      const s = sez(sifre).slice(0, 500);
      if (akcija === "odstrani") {
        const { error } = await sb().from("artikli_razprodaja").delete().in("sifra", s);
        napakaCe(error);
      } else {
        const { data: art } = await sb().from("artikli").select("sifra,naziv").in("sifra", s);
        const { error } = await sb().from("artikli_razprodaja").upsert((art ?? []).map((a) => ({ sifra: a.sifra, naziv: a.naziv })), { onConflict: "sifra" });
        napakaCe(error);
      }
      osveziSplet();
      return { ok: true, akcija, sifre: s.length };
    },
  },

  uredi_kategorijo: {
    opis: `Spremeni kategorijo. Dovoljena polja: ${POLJA_KATEGORIJA.join(", ")}.`,
    shema: { id: { type: "number" }, polja: { type: "object" } },
    obvezno: ["id", "polja"],
    run: async ({ id, polja }) => {
      const p = izberi(polja, POLJA_KATEGORIJA);
      if (!Object.keys(p).length) throw new Error("Ni dovoljenih polj za spremembo.");
      const { data, error } = await sb().from("kategorije").update(p).eq("id", id).select("id,naziv").single();
      napakaCe(error);
      osveziSplet();
      return { ok: true, kategorija: data };
    },
  },

  uredi_vsebino: {
    opis: "Spremeni vsebinski blok strani po ključu (naslov, besedilo, slika_url).",
    shema: { kljuc: { type: "string" }, naslov: { type: "string" }, besedilo: { type: "string" }, slika_url: { type: "string" } },
    obvezno: ["kljuc"],
    run: async ({ kljuc, ...ostalo }) => {
      const p = izberi(ostalo, ["naslov", "besedilo", "slika_url"]);
      if (!Object.keys(p).length) throw new Error("Ni sprememb.");
      p.posodobljeno = new Date().toISOString();
      const { data, error } = await sb().from("vsebine").update(p).eq("kljuc", kljuc).select("kljuc");
      napakaCe(error);
      if (!data?.length) throw new Error(`Vsebine s ključem ${kljuc} ni.`);
      osveziSplet();
      return { ok: true, kljuc };
    },
  },

  shrani_novico: {
    opis: "Ustvari nov članek Aktualno (brez id) ali spremeni obstoječega (z id). Polja: naslov, povzetek, vsebina, slika_url, objavljeno, objavljeno_dne, vrsta (aktualno/novost), seo_naslov, seo_opis. Nov članek je privzeto NEobjavljen (osnutek).",
    shema: { id: { type: "number" }, polja: { type: "object" } },
    obvezno: ["polja"],
    run: async ({ id, polja }) => {
      const p = izberi(polja, ["naslov", "povzetek", "vsebina", "slika_url", "objavljeno", "objavljeno_dne", "vrsta", "seo_naslov", "seo_opis", "slug"]);
      if (!id) {
        if (!p.naslov) throw new Error("Nov članek potrebuje naslov.");
        p.slug ??= p.naslov.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        p.objavljeno ??= false;
        p.objavljeno_dne ??= danes();
        p.vrsta ??= "aktualno";
      }
      const r = id ? await sb().from("novice").update(p).eq("id", id).select("id,slug,naslov,objavljeno").single() : await sb().from("novice").insert(p).select("id,slug,naslov,objavljeno").single();
      napakaCe(r.error);
      osveziSplet();
      return { ok: true, novica: r.data };
    },
  },

  popravi_prevod: {
    opis: "Ročno popravi prevod (id iz orodja prevodi). Ročni popravek ostane za vedno.",
    shema: { id: { type: "number" }, prevod: { type: "string" } },
    obvezno: ["id", "prevod"],
    run: async ({ id, prevod }) => {
      if (!String(prevod).trim()) throw new Error("Prevod ne sme biti prazen.");
      const { error } = await sb().from("prevodi").update({ prevod: String(prevod).trim(), rocno: true, posodobljeno: new Date().toISOString() }).eq("id", id);
      napakaCe(error);
      osveziSplet();
      return { ok: true };
    },
  },

  uredi_b2b_kupca: {
    opis: `Spremeni B2B kupca. Polja: ${POLJA_B2B.join(", ")} (prodajalna = številka poslovalnice iz b2b_poslovalnice). Za podjetje (vse uporabnike z isto davčno): komercialist ("Žan Seidl", "Manja Part" …) in trgovec (true/false).`,
    shema: { id: { type: "string" }, polja: { type: "object" }, komercialist: { type: "string" }, trgovec: { type: "boolean" } },
    obvezno: ["id"],
    run: async ({ id, polja, komercialist, trgovec }) => {
      const s = sb();
      const { data: k } = await s.from("b2b_kupci").select("id,davcna").eq("id", id).maybeSingle();
      if (!k) throw new Error("B2B kupca ni.");
      const p = izberi(polja, POLJA_B2B);
      if (Object.keys(p).length) {
        p.posodobljeno = new Date().toISOString();
        napakaCe((await s.from("b2b_kupci").update(p).eq("id", id)).error);
      }
      if (komercialist !== undefined) napakaCe((await s.from("b2b_kupci").update({ komercialist: komercialist || null }).eq("davcna", k.davcna)).error);
      if (trgovec !== undefined) napakaCe((await s.from("b2b_kupci").update({ trgovec: !!trgovec }).eq("davcna", k.davcna)).error);
      revalidatePath("/admin/b2b");
      return { ok: true };
    },
  },

  odobri_b2b: {
    opis: "Odobri B2B kupca (kot gumb Odobri v administraciji). Če je kupec že povezan z Vasco partnerjem, postane aktiven takoj in dobi e-mail o aktivaciji; sicer gre v preverjanje in ga as-terminal poveže z Vascom.",
    shema: { id: { type: "string" }, vasco_partner: { type: "number" } },
    obvezno: ["id"],
    run: async ({ id, vasco_partner }) => {
      const s = sb();
      const { data: k } = await s.from("b2b_kupci").select("*").eq("id", id).maybeSingle();
      if (!k) throw new Error("B2B kupca ni.");
      const zdaj = new Date().toISOString();
      const partner = Number(vasco_partner) || null;
      const novPartner = (partner && partner !== Number(k.vasco_partner)) || k.status === "preverjanje";
      let rezultat;
      if (!novPartner && k.vasco_partner && k.vasco_sync_ob) {
        napakaCe((await s.from("b2b_kupci").update({ status: "aktiven", odobreno_rocno: true, posodobljeno: zdaj }).eq("id", id)).error);
        await mailAktiviran({ ...k, status: "aktiven" }).catch((e) => console.error("B2B mail aktiviran:", e?.message));
        rezultat = "aktiven — kupec je dobil e-mail o aktivaciji";
      } else {
        napakaCe((await s.from("b2b_kupci").update({ status: "preverjanje", odobreno_rocno: true, vasco_partner: partner ?? k.vasco_partner, posodobljeno: zdaj }).eq("id", id)).error);
        rezultat = "preverjanje — as-terminal ga poveže z Vascom in aktivira";
      }
      revalidatePath("/admin/b2b");
      return { ok: true, email: k.email, status: rezultat };
    },
  },

  zavrni_b2b: {
    opis: "Zavrni B2B kupca (status zavrnjen) z interno opombo. Kupec ne dobi e-maila.",
    shema: { id: { type: "string" }, opomba: { type: "string" } },
    obvezno: ["id"],
    run: async ({ id, opomba }) => {
      napakaCe((await sb().from("b2b_kupci").update({ status: "zavrnjen", opomba_interna: opomba || null, posodobljeno: new Date().toISOString() }).eq("id", id)).error);
      revalidatePath("/admin/b2b");
      return { ok: true };
    },
  },
};

const NAVODILA =
  "Administracija spletne strani assystem.si (AS system d.o.o., pritrdilna tehnika). Odgovarjaj v slovenščini. " +
  "Pred vsako spremembo (orodja uredi_*, shrani_*, odobri_*, zavrni_*, razprodaja, popravi_prevod) najprej preberi trenutno stanje, " +
  "uporabnici pokaži, kaj boš spremenil (prej → potem), in počakaj na njeno potrditev. " +
  "Cene, zaloge in nazivi artiklov prihajajo iz Vasca in jih tu ne spreminjaj. Spreminjaj samo slovenska besedila; prevodi EN/DE/HR se naredijo sami, ročno jih popravljaj s popravi_prevod. " +
  "Ime blagovne znamke se piše ASfix. Spremembe so na spletu vidne v nekaj sekundah.";

// ---------------------------------------------------------------- MCP protokol
const VSA = { ...BRANJE, ...PISANJE };
const shemaOrodja = (o) => ({ type: "object", properties: o.shema ?? {}, ...(o.obvezno ? { required: o.obvezno } : {}) });

async function obdelaj(msg) {
  const { id, method, params } = msg ?? {};
  if (id === undefined || id === null) return null;
  const ok = (result) => ({ jsonrpc: "2.0", id, result });
  switch (method) {
    case "initialize":
      return ok({ protocolVersion: params?.protocolVersion ?? "2025-06-18", capabilities: { tools: { listChanged: false } }, serverInfo: { name: "AS system spletna administracija", version: "1.0.0" }, instructions: NAVODILA });
    case "ping":
      return ok({});
    case "tools/list":
      return ok({
        tools: [
          ...Object.entries(BRANJE).map(([name, o]) => ({ name, description: o.opis, inputSchema: shemaOrodja(o), annotations: { readOnlyHint: true, openWorldHint: false } })),
          ...Object.entries(PISANJE).map(([name, o]) => ({ name, description: o.opis, inputSchema: shemaOrodja(o), annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } })),
        ],
      });
    case "tools/call": {
      const o = VSA[params?.name];
      if (!o) return { jsonrpc: "2.0", id, error: { code: -32602, message: `Neznano orodje: ${params?.name}` } };
      try {
        if (PISANJE[params.name]) dnevnik(params.name, params.arguments ?? {});
        const rez = await o.run(params?.arguments ?? {});
        return ok({ content: [{ type: "text", text: JSON.stringify(rez) }] });
      } catch (e) {
        return ok({ isError: true, content: [{ type: "text", text: `Napaka: ${e?.message ?? e}` }] });
      }
    }
    case "resources/list":
      return ok({ resources: [] });
    case "prompts/list":
      return ok({ prompts: [] });
    default:
      return { jsonrpc: "2.0", id, error: { code: -32601, message: `Metoda ni podprta: ${method}` } };
  }
}

// Ključ: Vercel env MCP_KLJUC ali SHA-256 odtis ključa v tabeli nastavitve (kljuc = mcp_kljuc_hash).
let odtisPredpomnjen = null;
async function dovoljeno(params) {
  const { kljuc } = await params;
  if (!kljuc || kljuc.length < 24) return false;
  if (process.env.MCP_KLJUC) return kljuc === process.env.MCP_KLJUC;
  if (!odtisPredpomnjen) {
    const { data } = await sb().from("nastavitve").select("vrednost").eq("kljuc", "mcp_kljuc_hash").maybeSingle();
    odtisPredpomnjen = data?.vrednost || null;
  }
  return Boolean(odtisPredpomnjen) && createHash("sha256").update(kljuc).digest("hex") === odtisPredpomnjen;
}

export async function POST(request, { params }) {
  if (!(await dovoljeno(params))) return new NextResponse("Forbidden", { status: 403 });
  let telo;
  try {
    telo = await request.json();
  } catch {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }
  const paket = Array.isArray(telo);
  const odgovori = (await Promise.all((paket ? telo : [telo]).map(obdelaj))).filter(Boolean);
  if (!odgovori.length) return new NextResponse(null, { status: 202 });
  return NextResponse.json(paket ? odgovori : odgovori[0], { headers: { "Cache-Control": "no-store" } });
}

export async function GET(request, { params }) {
  if (!(await dovoljeno(params))) return new NextResponse("Forbidden", { status: 403 });
  return new NextResponse("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
}
