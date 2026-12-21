import { supabaseAdmin } from "@/lib/supabase-server";
import { KLJUC_POPUP, razcleniPopup } from "@/lib/popup";
import { KLJUC_POPUPI, razcleniPopupe } from "@/lib/popupi";
import ObrazecPopup from "./ObrazecPopup";
import IzbiraPopupa from "./IzbiraPopupa";
import SeznamPopupov from "./SeznamPopupov";

export const dynamic = "force-dynamic";

export default async function Popup() {
  const sb = supabaseAdmin();
  const [{ data }, { data: dv }] = await Promise.all([
    sb.from("nastavitve").select("vrednost").eq("kljuc", KLJUC_POPUP).maybeSingle(),
    sb.from("nastavitve").select("vrednost").eq("kljuc", KLJUC_POPUPI).maybeSingle(),
  ]);
  const n = razcleniPopup(data?.vrednost);
  const { aktiven, seznam } = razcleniPopupe(dv?.vrednost);
  return (
    <>
      <div className="adm-glava">
        <div>
          <div className="adm-nad">Prodaja</div>
          <h1>Pop-upi</h1>
        </div>
      </div>
      <div className="adm-telo">
        <p className="adm-namig" style={{ marginTop: 0 }}>
          Pripraviš lahko več pop-upov, na strani pa je objavljen samo tisti, ki ga označiš spodaj. Besedila se samodejno prevedejo v angleščino in nemščino.
        </p>

        <IzbiraPopupa aktiven={aktiven} seznam={seznam} b2bNaslov={n.naslov} />

        <h2 className="pup-naslov">Pop-upi z videom ali sliko</h2>
        <SeznamPopupov seznam={seznam} aktiven={aktiven} />

        <h2 className="pup-naslov">B2B obrazec »{n.naslov}«</h2>
        <p className="adm-namig" style={{ marginTop: 0 }}>
          Pokaže se obiskovalcu po izbranem času (ne B2B kupcem in ne na izbranih straneh). Oddani kontakti pridejo v »Povpraševanja« (oznaka Pop-up B2B) in v Bazo kontaktov.
          {aktiven === "b2b" ? " Trenutno je objavljen." : " Trenutno ni objavljen — objaviš ga zgoraj."}
        </p>
        <ObrazecPopup n={n} />
      </div>
    </>
  );
}
