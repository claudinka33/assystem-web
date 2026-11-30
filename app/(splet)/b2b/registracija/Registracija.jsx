"use client";

import Link from "next/link";
import { useActionState, useEffect, useState, useTransition } from "react";
import { dogodek } from "@/lib/dogodki";
import { registracija, poisciPodjetjeJavno } from "@/lib/akcije/b2b";
import { prevedeno, useJezik } from "@/lib/i18n/odjemalec";
import { DRZAVE_B2B, EU_VIES } from "@/lib/b2b-drzave";

function Registracija() {
  const [stanje, akcija, cakam] = useActionState(registracija, null);
  const { jezik } = useJezik();
  const [drzava, setDrzava] = useState(jezik === "hr" ? "HR" : jezik === "sl" ? "SI" : ""); // DE/EN: Nemčija, Avstrija, Švica … država se izbere
  const tuj = drzava !== "SI";
  const [davcna, setDavcna] = useState("");
  const [podj, setPodj] = useState({ podjetje: "", naslov: "", posta: "", kraj: "" });
  const [iskanje, setIskanje] = useState(null);
  const [isce, zacni] = useTransition();
  const poisci = () =>
    zacni(async () => {
      const r = await poisciPodjetjeJavno(davcna, drzava);
      setIskanje(r);
      if (r?.najdeno) setPodj({ podjetje: r.podjetje, naslov: r.naslov, posta: r.posta, kraj: r.kraj });
    });
  const polje = (k) => ({ value: podj[k], onChange: (e) => setPodj({ ...podj, [k]: e.target.value }) });
  useEffect(() => {
    if (stanje?.ok && !stanje.obstojec) dogodek("b2b_registracija");
  }, [stanje]);
  if (stanje?.ok && stanje.obstojec)
    return (
      <div className="b2b-ok">
        <b>Podjetje je dodano vašemu obstoječemu računu.</b> Prijavite se na <Link href="/b2b">B2B prijavi</Link> z istim geslom,
        dostop po pregledu odobrimo ročno (praviloma v 1 delovnem dnevu) in vas obvestimo po e-pošti.
      </div>
    );
  if (stanje?.ok && stanje.tuj)
    return (
      <div className="b2b-ok">
        <b>Hvala za registracijo.</b> Na <b>{stanje.email}</b> smo poslali povezavo za potrditev e-naslova. Naša izvozna ekipa bo pregledala
        vaše podatke in vas kmalu kontaktirala, da se dogovorimo o sodelovanju. Vprašanja lahko pošljete na{" "}
        <a href="mailto:export@as-system.si">export@as-system.si</a>.
      </div>
    );
  if (stanje?.ok)
    return (
      <div className="b2b-ok">
        <b>Skoraj končano.</b> Na <b>{stanje.email}</b> smo poslali povezavo za potrditev e-naslova. Kliknite jo, nato se lahko prijavite.
        Če sporočila ni v nekaj minutah, preverite mapo z neželeno pošto.
      </div>
    );
  return (
    <form action={akcija}>
      {stanje?.napaka && <p className="blag-nap">{stanje.napaka}</p>}
      <input type="hidden" name="jezik" value={jezik} />
      <div className="blag-polja reg-mreza">
        <label className="r2">
          Država sedeža podjetja *
          <select name="drzava" required value={drzava} onChange={(e) => { setDrzava(e.target.value); setIskanje(null); }}>
            <option value="" disabled>Izberite državo</option>
            {DRZAVE_B2B.map(([k, ime]) => (
              <option key={k} value={k}>{ime}</option>
            ))}
          </select>
          {tuj && drzava && <small>Za podjetja izven Slovenije: po registraciji vas kontaktira naša izvozna ekipa.</small>}
        </label>
        <label className="r2">
          {tuj ? "ID za DDV / davčna številka *" : "Davčna številka *"}
          <span style={{ display: "flex", gap: 8 }}>
            <input
              name="davcna"
              required
              placeholder={!tuj ? "SI12345678" : drzava === "HR" ? "HR12345678901" : drzava === "AT" ? "ATU12345678" : drzava ? `${drzava}…` : ""}
              inputMode="text"
              value={davcna}
              onChange={(e) => setDavcna(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  poisci();
                }
              }}
              style={{ flex: 1, minWidth: 0 }}
            />
            <button type="button" className="b b-d" onClick={poisci} disabled={isce || (tuj ? !EU_VIES.has(drzava) || davcna.replace(/[^0-9A-Za-z]/g, "").length < 6 : davcna.replace(/\D/g, "").length < 8)} style={{ whiteSpace: "nowrap", padding: "0 14px" }}>
              {isce ? "Iščem …" : "Poišči"}
            </button>
          </span>
          {iskanje?.najdeno && <small style={{ color: "#1a7f3c" }}>Podatki so izpolnjeni: preverite jih.</small>}
          {iskanje && !iskanje.najdeno && iskanje.napaka && <small style={{ color: "var(--color-red)" }}>{iskanje.napaka}</small>}
        </label>
        <label className="r2">Naziv podjetja *<input name="podjetje" required autoComplete="organization" {...polje("podjetje")} /></label>
        <label className="r2">Ulica in hišna številka<input name="naslov" autoComplete="street-address" {...polje("naslov")} /></label>
        <label>Poštna številka<input name="posta" autoComplete="postal-code" {...polje("posta")} /></label>
        <label>Kraj<input name="kraj" autoComplete="address-level2" {...polje("kraj")} /></label>
        {!tuj && (
          <label className="r2">
            Poslovalnica (neobvezno: prazno = sedež)
            <input name="poslovalnica" placeholder="npr. PE Celje, Mariborska 10" />
          </label>
        )}
        <label>Ime in priimek *<input name="ime" required autoComplete="name" /></label>
        <label>Telefon *<input name="telefon" required autoComplete="tel" /></label>
        <label className="r2">Službeni e-naslov *<input name="email" type="email" required autoComplete="email" /></label>
        <label>Geslo * (min. 8 znakov)<input name="geslo" type="password" required minLength={8} autoComplete="new-password" /></label>
        <label>Ponovi geslo *<input name="geslo2" type="password" required minLength={8} autoComplete="new-password" /></label>
      </div>
      <p className="blag-op" style={{ margin: "10px 0 6px" }}>
        Uporabite službeni e-naslov podjetja, da vas v našem sistemu hitreje prepoznamo.
      </p>
      <div className="reg-dno">
        <label className="blag-pog" style={{ margin: 0 }}>
          <input type="checkbox" name="pogoji" required /> Strinjam se s{" "}
          <Link href="/splosni-pogoji" target="_blank">splošnimi pogoji poslovanja</Link> in z obdelavo podatkov po{" "}
          <Link href="/zasebnost" target="_blank">politiki zasebnosti</Link>.
        </label>
        <label className="blag-pog" style={{ margin: 0 }}>
          <input type="checkbox" name="novice" /> Želim prejemati e-novice AS system (novosti, akcije, nasveti). Odjava je mogoča kadarkoli.
        </label>
        <button className="b b-g" type="submit" disabled={cakam}>{cakam ? "Pošiljam …" : "Registriraj podjetje"}</button>
      </div>
    </form>
  );
}

export default prevedeno(Registracija);
