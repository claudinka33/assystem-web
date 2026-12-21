"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { shraniVideoPopup, izbrisiVideoPopup } from "@/lib/akcije/popup";
import { POGOSTOST } from "@/lib/popupi";
import { naloziVShrambo } from "@/app/admin/nalaganje";

const poudari = (s) =>
  String(s ?? "")
    .split(/(\*\*[^*]+\*\*)/)
    .map((d, i) => (d.startsWith("**") && d.endsWith("**") ? <span key={i}>{d.slice(2, -2)}</span> : d));

// Urejanje enega pop-upa z videom (ali sliko) + predogled.
export default function ObrazecVideoPopup({ p, nov = false, objavljen = false, onKonec }) {
  const router = useRouter();
  const [stanje, akcija, caka] = useActionState(shraniVideoPopup, null);
  const [v, setV] = useState({ ...p, brezStrani: (p.brezStrani ?? []).join("\n") });
  const [nalagam, setNalagam] = useState("");
  const [napakaNal, setNapakaNal] = useState("");
  const [brisem, zacniBrisanje] = useTransition();
  const sp = (k) => (e) => setV({ ...v, [k]: e.target.value });

  useEffect(() => {
    if (stanje?.ok) {
      router.refresh();
      if (nov) onKonec?.();
    }
  }, [stanje]); // eslint-disable-line react-hooks/exhaustive-deps

  async function nalozi(e, polje) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (polje === "video" && !/\.mp4$/i.test(f.name)) return setNapakaNal("Video mora biti datoteka .mp4.");
    if (polje === "poster" && !/\.(jpe?g|png|webp)$/i.test(f.name)) return setNapakaNal("Slika mora biti JPG, PNG ali WebP.");
    setNapakaNal("");
    setNalagam(polje);
    const r = await naloziVShrambo(f, polje === "video" ? "dokumenti" : "slike");
    setNalagam("");
    if (r?.napaka) return setNapakaNal(`Napaka pri nalaganju: ${r.napaka}`);
    setV((x) => ({ ...x, [polje]: r.url }));
  }

  function izbrisi() {
    if (!confirm(`Izbrišem pop-up »${v.naziv}«?${objavljen ? " Je objavljen — s strani bo izginil." : ""}`)) return;
    zacniBrisanje(async () => {
      const r = await izbrisiVideoPopup(p.id);
      if (r?.napaka) alert(`Napaka: ${r.napaka}`);
      router.refresh();
    });
  }

  return (
    <div className="pu-ured">
      <form action={akcija} className="adm-obr" style={{ maxWidth: "none" }}>
        <input type="hidden" name="id" value={p.id} />
        <div className="adm-polje"><label>Ime (samo za administracijo)</label><input name="naziv" value={v.naziv} onChange={sp("naziv")} /></div>

        <div className="adm-polje">
          <label>Video (.mp4)</label>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <input name="video" value={v.video} onChange={sp("video")} placeholder="naloži ali prilepi povezavo do .mp4" style={{ flex: "1 1 260px" }} />
            <label className="gumb siv mini" style={{ cursor: "pointer" }}>
              {nalagam === "video" ? "Nalagam …" : "Naloži video"}
              <input type="file" accept="video/mp4" hidden onChange={(e) => nalozi(e, "video")} disabled={!!nalagam} />
            </label>
          </div>
        </div>
        <div className="adm-polje">
          <label>Slika (naslovna sličica videa ali slika pop-upa, če ni videa)</label>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <input name="poster" value={v.poster} onChange={sp("poster")} placeholder="naloži ali prilepi povezavo do slike" style={{ flex: "1 1 260px" }} />
            <label className="gumb siv mini" style={{ cursor: "pointer" }}>
              {nalagam === "poster" ? "Nalagam …" : "Naloži sliko"}
              <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => nalozi(e, "poster")} disabled={!!nalagam} />
            </label>
          </div>
          {napakaNal && <p style={{ color: "#c8102e", margin: "4px 0 0" }}>{napakaNal}</p>}
        </div>

        <div className="pu-mreza">
          <div className="adm-polje"><label>Nadnaslov</label><input name="nadnaslov" value={v.nadnaslov} onChange={sp("nadnaslov")} /></div>
          <div className="adm-polje"><label>Gumb za zvok</label><input name="gumbZvok" value={v.gumbZvok} onChange={sp("gumbZvok")} /></div>
        </div>
        <div className="adm-polje"><label>Naslov (**besedilo** = rdeče)</label><input name="naslov" value={v.naslov} onChange={sp("naslov")} /></div>
        <div className="adm-polje"><label>Besedilo</label><textarea name="besedilo" rows={3} value={v.besedilo} onChange={sp("besedilo")} /></div>
        <div className="pu-mreza">
          <div className="adm-polje"><label>Podpis</label><input name="podpis" value={v.podpis} onChange={sp("podpis")} /></div>
          <div className="adm-polje"><label>Povezava gumba (neobvezno, npr. /voscilo)</label><input name="povezava" value={v.povezava} onChange={sp("povezava")} /></div>
          <div className="adm-polje"><label>Besedilo gumba</label><input name="povezavaBesedilo" value={v.povezavaBesedilo} onChange={sp("povezavaBesedilo")} placeholder="Več" /></div>
        </div>
        <div className="pu-mreza">
          <div className="adm-polje"><label>Pokaži po (sekund)</label><input name="zakasnitev" type="number" min="0" value={v.zakasnitev} onChange={sp("zakasnitev")} /></div>
          <div className="adm-polje">
            <label>Kako pogosto</label>
            <select name="pogostost" value={v.pogostost} onChange={sp("pogostost")}>
              {POGOSTOST.map((x) => <option key={x.kljuc} value={x.kljuc}>{x.naziv}</option>)}
            </select>
          </div>
          {v.pogostost === "dni" && (
            <div className="adm-polje"><label>Po zaprtju ne pokaži (dni)</label><input name="premor" type="number" min="0" value={v.premor} onChange={sp("premor")} /></div>
          )}
          <div className="adm-polje"><label>Velja do (vključno, prazno = brez konca)</label><input name="doDatuma" type="date" value={v.doDatuma} onChange={sp("doDatuma")} /></div>
        </div>
        {v.pogostost !== "dni" && <input type="hidden" name="premor" value={v.premor} />}
        <label className="pu-vkl" style={{ fontWeight: 600 }}>
          <input type="checkbox" name="samodejnoZapri" checked={v.samodejnoZapri !== false} onChange={(e) => setV({ ...v, samodejnoZapri: e.target.checked })} />
          Ko se video konča, se pop-up sam zapre (prej ga lahko zaprejo z ×)
        </label>
        <div className="adm-polje"><label>Strani brez pop-upa (ena na vrstico, velja tudi za podstrani)</label><textarea name="brezStrani" rows={3} value={v.brezStrani} onChange={sp("brezStrani")} /></div>

        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <button className="gumb" type="submit" disabled={caka || !!nalagam}>{caka ? "Shranjujem …" : nov ? "Dodaj pop-up" : "Shrani"}</button>
          {nov && <button type="button" className="gumb siv" onClick={onKonec}>Prekliči</button>}
          {!nov && <button type="button" className="gumb siv" onClick={izbrisi} disabled={brisem}>{brisem ? "Brišem …" : "Izbriši"}</button>}
          {stanje?.ok && <span style={{ color: "#1a7f3c", fontWeight: 600 }}>✓ Shranjeno{objavljen ? " — na strani velja takoj." : "."}</span>}
          {stanje?.napaka && <span style={{ color: "#c8102e" }}>{stanje.napaka}</span>}
        </div>
      </form>

      <div className="pu-pred">
        <div className="adm-nad" style={{ marginBottom: 6 }}>Predogled</div>
        <div className="voscilo" style={{ animation: "none" }}>
          {v.video ? (
            <div className="voscilo-video"><video src={v.video} poster={v.poster || undefined} muted autoPlay loop playsInline /></div>
          ) : v.poster ? (
            <div className="voscilo-video"><img src={v.poster} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /></div>
          ) : null}
          <div className="voscilo-tekst">
            {v.nadnaslov && <p className="voscilo-nad">{v.nadnaslov}</p>}
            {v.naslov && <h2>{poudari(v.naslov)}</h2>}
            {v.besedilo && <p>{v.besedilo}</p>}
            {v.podpis && <p className="voscilo-ekipa">{v.podpis}</p>}
            {v.povezava && <span className="voscilo-povezava">{v.povezavaBesedilo || "Več"} →</span>}
          </div>
        </div>
      </div>
    </div>
  );
}
