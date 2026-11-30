"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useKosarica, izprazni } from "@/lib/kosarica";
import { povprasevanjeTujina } from "@/lib/akcije/narocila";
import { eur, zaokrozi } from "@/lib/cene";
import { useB2BCene } from "@/lib/b2b-klient";
import { Ikona, Koraki } from "@/components/trgovina/Deli";
import { prevedeno } from "@/lib/i18n/odjemalec";

// Blagajna za odobrenega tujega B2B kupca: ne odda naročila, ampak povpraševanje izvozni ekipi
// (cene brez DDV, prevoz in DDV obravnava po dogovoru).
function BlagajnaTujina({ kupec }) {
  const p = useKosarica();
  const b2b = useB2BCene(p.map((x) => x.id));
  const [napaka, setNapaka] = useState("");
  const [kam, setKam] = useState("sedez");
  const [poslano, setPoslano] = useState(false);
  const [cakam, zacni] = useTransition();

  const glava = (
    <div className="trg-glava">
      <h1>Povpraševanje <small>B2B · {kupec.podjetje}</small></h1>
      <Koraki korak={2} />
    </div>
  );
  if (poslano)
    return (
      <>
        {glava}
        <div className="trg-prazno">
          <Ikona ime="racun" velikost={40} />
          <h2>Hvala, povpraševanje je poslano.</h2>
          <p>Naša izvozna ekipa vam pripravi ponudbo s prevozom in vam jo pošlje po e-pošti. Vprašanja: <a href="mailto:export@as-system.si">export@as-system.si</a></p>
          <Link className="b b-r" href="/program">Na prodajni program</Link>
        </div>
      </>
    );
  if (!p.length)
    return (
      <>
        {glava}
        <div className="trg-prazno">
          <Ikona ime="vozicek" velikost={40} />
          <h2>Košarica je prazna</h2>
          <p>Za povpraševanje najprej dodajte izdelke.</p>
          <Link className="b b-r" href="/program">Na prodajni program</Link>
        </div>
      </>
    );
  if (!b2b) return <>{glava}<p>Nalagam vaše cene …</p></>;

  const cena = (x) => b2b.cene[x.id] ?? null;
  const neto = zaokrozi(p.reduce((s, x) => s + (cena(x)?.neto ?? 0) * x.kolicina, 0));

  function poslji(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    setNapaka("");
    zacni(async () => {
      const r = await povprasevanjeTujina({
        podatki: { ...f, kam, pogoji: f.pogoji === "on" },
        postavke: p.map((x) => ({ id: x.id, kolicina: x.kolicina })),
      });
      if (r?.napaka) return setNapaka(r.napaka);
      izprazni();
      setPoslano(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  return (
    <>
      {glava}
      <form onSubmit={poslji} className="trg-mreza">
        <div>
          <section className="trg-kar">
            <div className="trg-kar-g">
              <h2><b>1</b>Kupec in kontakt</h2>
              <span>{kupec.podjetje} · {kupec.naslov}</span>
            </div>
            <div className="trg-kar-t">
              <div className="bl-polja">
                <label>Kontaktna oseba<input name="ime" required defaultValue={kupec.ime} autoComplete="name" /></label>
                <label>E-pošta za odgovor<input name="email" type="email" required defaultValue={kupec.email} autoComplete="email" /></label>
                <label>Telefon<input name="telefon" required defaultValue={kupec.telefon} autoComplete="tel" /></label>
                <label className="s3">Vaša št. naročilnice (neobvezno)<input name="narocilnica" maxLength={40} /></label>
                <label className="s3">Opomba (rok, posebne zahteve)<input name="opomba" maxLength={1000} /></label>
              </div>
            </div>
          </section>

          <section className="trg-kar">
            <div className="trg-kar-g"><h2><b>2</b>Dostava</h2></div>
            <div className="trg-kar-t">
              <p className="bl-tuj-info">Prevoz v tujino in ceno prevoza pripravi naša izvozna ekipa v ponudbi.</p>
              <div className="bl-kam">
                <h3>Kam pošljemo?</h3>
                <label className={kam === "sedez" ? "on" : ""}>
                  <input type="radio" name="_kam" checked={kam === "sedez"} onChange={() => setKam("sedez")} />
                  <span><b>Na sedež podjetja</b><small>{kupec.naslov}</small></span>
                </label>
                <label className={kam === "drug" ? "on" : ""}>
                  <input type="radio" name="_kam" checked={kam === "drug"} onChange={() => setKam("drug")} />
                  <span><b>Na drug naslov</b><small>Na primer v vaše skladišče ali k vaši stranki</small></span>
                </label>
                {kam === "drug" && (
                  <div className="bl-polja bl-kam-polja">
                    <label className="s3">Prejemnik *<input name="dost_naziv" required maxLength={120} /></label>
                    <label className="s3">Ulica in hišna številka *<input name="dost_ulica" required maxLength={120} autoComplete="shipping street-address" /></label>
                    <label>Poštna številka<input name="dost_posta" maxLength={12} autoComplete="shipping postal-code" /></label>
                    <label>Kraj *<input name="dost_kraj" required maxLength={80} autoComplete="shipping address-level2" /></label>
                    <label>Država<input name="dost_drzava" maxLength={60} autoComplete="shipping country-name" /></label>
                    <label>Kontakt na naslovu (telefon)<input name="dost_telefon" maxLength={40} inputMode="tel" /></label>
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>

        <aside className="trg-pov">
          <div className="trg-kar">
            <div className="trg-kar-g">
              <h2>Vaše povpraševanje</h2>
              <Link href="/kosarica" style={{ fontSize: 12.5, textDecoration: "underline" }}>uredi</Link>
            </div>
            <div className="trg-kar-t">
              <div className="bl-art">
                {p.map((x) => (
                  <div key={x.id}>
                    <span>{x.kolicina}×</span>
                    <span title={`${x.naziv} ${x.dimenzija ?? ""}`}>
                      {x.naziv} {x.dimenzija}
                      <small className="bl-pak">{x.sifra}</small>
                    </span>
                    <b>{cena(x) ? eur(zaokrozi(cena(x).neto * x.kolicina)) : "—"}</b>
                  </div>
                ))}
              </div>
              <div className="trg-sk"><span>Skupaj brez DDV</span><b>{eur(neto)}</b></div>
              <div className="trg-sk-ddv">Prevoz in DDV po ponudbi izvozne ekipe</div>
              <label className="bl-pog">
                <input type="checkbox" name="pogoji" required />
                <span>Strinjam se s <Link href="/splosni-pogoji" target="_blank">splošnimi pogoji poslovanja</Link>.</span>
              </label>
              {napaka && <div className="bl-nap">{napaka}</div>}
              <button className="trg-gumb" type="submit" disabled={cakam}>
                {cakam ? "Pošiljam …" : "Pošlji povpraševanje"}
              </button>
            </div>
          </div>
        </aside>
      </form>
    </>
  );
}

export default prevedeno(BlagajnaTujina);
