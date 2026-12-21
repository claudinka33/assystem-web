import Header from "@/components/Header";
import Footer from "@/components/Footer";
import Merjenje from "@/components/Merjenje";
import Sledenje from "@/components/Sledenje";
import PopupB2B from "@/components/PopupB2B";
import PopupVoscilo from "@/components/PopupVoscilo";
import ObvestiloVrh from "@/components/ObvestiloVrh";
import { pridobiKategorije, skriteZnamke } from "@/lib/podatki";
import { jezik } from "@/lib/i18n/streznik";
import { prevediDrevo } from "@/lib/i18n/drevo";
import { prevedi } from "@/lib/i18n/prevajalnik";
import { JezikProvider } from "@/lib/i18n/odjemalec";
import PredlogJezika from "@/components/PredlogJezika";
import NIZI_ODJEMALCA from "@/lib/i18n/nizi-odjemalca.json";
import { supabaseAdmin } from "@/lib/supabase-server";
import { KLJUC_POPUP, razcleniPopup, BESEDILA_POPUP } from "@/lib/popup";
import { KLJUC_POPUPI, razcleniPopupe, BESEDILA_VIDEO_POPUPA } from "@/lib/popupi";
import { kljuc } from "@/lib/i18n/skupno";
import { fetchPodatki } from "@/lib/predpomnilnik";
import { JsonLd, podatkiPodjetja } from "@/components/StrukturiraniPodatki";
import { ZNAMKE } from "@/lib/znamke";

// Nastavitve pop-upa (Admin → Prodaja → Pop-up), v /en in /de prevedene.
async function nastavitvePopupa(j) {
  let n;
  try {
    const { data } = await supabaseAdmin({ fetch: fetchPodatki }).from("nastavitve").select("vrednost").eq("kljuc", KLJUC_POPUP).maybeSingle();
    n = razcleniPopup(data?.vrednost);
  } catch {
    n = razcleniPopup(null);
  }
  if (j === "sl") return n;
  const nizi = [...BESEDILA_POPUP.map((k) => n[k]), ...(n.alineje ?? [])].filter(Boolean);
  const sl = await prevedi(j, nizi, { vir: "popup" }).catch(() => ({}));
  const pr = (x) => sl[kljuc(x)] ?? x;
  const out = { ...n, alineje: (n.alineje ?? []).map(pr) };
  for (const k of BESEDILA_POPUP) out[k] = pr(n[k]);
  return out;
}

// Kateri pop-up je objavljen (b2b ali pop-up z videom) in njegove nastavitve, v /en in /de prevedene.
async function objavljeniPopup(j) {
  let p;
  try {
    const { data } = await supabaseAdmin({ fetch: fetchPodatki }).from("nastavitve").select("vrednost").eq("kljuc", KLJUC_POPUPI).maybeSingle();
    p = razcleniPopupe(data?.vrednost);
  } catch {
    p = razcleniPopupe(null);
  }
  const video = p.seznam.find((x) => x.id === p.aktiven) ?? null;
  if (!video || j === "sl") return { aktiven: p.aktiven, video };
  const nizi = BESEDILA_VIDEO_POPUPA.map((k) => String(video[k] ?? "").replace(/\*\*/g, "")).filter(Boolean);
  const sl = await prevedi(j, nizi, { vir: "popup" }).catch(() => ({}));
  const out = { ...video };
  for (const k of BESEDILA_VIDEO_POPUPA) {
    const cist = String(video[k] ?? "").replace(/\*\*/g, "");
    if (cist) out[k] = sl[kljuc(cist)] ?? video[k];
  }
  return { aktiven: p.aktiven, video: out };
}

export default async function SpletLayout({ children }) {
  // Kategorije za spustni meni »Izdelki« (slika + naziv).
  const { seznam } = await pridobiKategorije();
  const skrite = await skriteZnamke();
  const kategorijeMeni = seznam.map((k) => ({ slug: k.slug, naziv: k.naziv, slika: k.slika ?? null, opis: k.opis ?? null }));

  // Jezik strani (/en, /de) in slovar za komponente v brskalniku
  const j = await jezik();
  const slovar = j === "sl" ? null : await prevedi(j, NIZI_ODJEMALCA, { vir: "odjemalec" });
  const popup = await nastavitvePopupa(j);
  const objavljen = await objavljeniPopup(j);
  const glava = <Header kategorije={kategorijeMeni} skrite={skrite} jezik={j} />;
  const noga = <Footer kategorije={kategorijeMeni} jezik={j} />;

  return (
    <JezikProvider jezik={j} slovar={slovar}>
      <JsonLd podatki={podatkiPodjetja(ZNAMKE.filter((z) => !skrite.includes(z)))} />
      {j === "sl" ? <ObvestiloVrh /> : await prevediDrevo(<ObvestiloVrh />, j)}
      {j === "sl" ? glava : await prevediDrevo(glava, j)}
      <main>{children}</main>
      {j === "sl" ? noga : await prevediDrevo(noga, j)}
      <Merjenje />
      <Sledenje />
      <PopupB2B n={{ ...popup, vklopljen: objavljen.aktiven === "b2b" }} />
      {objavljen.video && <PopupVoscilo key={objavljen.video.id} p={objavljen.video} />}
      <PredlogJezika jezik={j} />
    </JezikProvider>
  );
}
