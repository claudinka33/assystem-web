"use client";

import ZascitaObrazca from "@/components/ZascitaObrazca";
import Link from "next/link";
import { useActionState, useEffect } from "react";
import { dogodek } from "@/lib/dogodki";
import { posljiPrijavo } from "@/lib/akcije/obrazci";
import { zNalaganjem } from "@/lib/nalaganje-klient";

const oddaj = zNalaganjem(posljiPrijavo, "cv");
import { prevedeno } from "@/lib/i18n/odjemalec";

function ObrazecPrijava({ delovnaMesta = [], izbrano }) {
  const [stanje, akcija, caka] = useActionState(oddaj, null);

  // Konverzija za Google Analytics in Meta Pixel.
  useEffect(() => {
    if (stanje?.stanje === "ok") dogodek("prijava_zaposlitev");
  }, [stanje]);

  if (stanje?.stanje === "ok") {
    return (
      <div className="obr-uspeh">
        <h3>Prijava je oddana</h3>
        <p>Hvala za zanimanje. Če bo vaš profil ustrezal, vas kontaktiramo.</p>
      </div>
    );
  }

  return (
    <form action={akcija} className="obr">
      <input
        type="text"
        name="polje_za_robote"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        style={{ position: "absolute", left: "-9999px" }}
      />
      <ZascitaObrazca stanje={stanje} />

      {stanje?.stanje === "napaka" && <p className="obr-napaka">{stanje.sporocilo}</p>}

      <h3 className="obr-naslov">Prijavnica</h3>

      {delovnaMesta.length > 0 && (
        <div className="obr-polje">
          <label htmlFor="delovno_mesto_id">Delovno mesto</label>
          <select id="delovno_mesto_id" name="delovno_mesto_id" defaultValue={izbrano ?? ""}>
            <option value="">Splošna prijava</option>
            {delovnaMesta.map((d) => (
              <option key={d.id} value={d.id}>
                {d.naziv}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="obr-vrsta">
        <div className="obr-polje">
          <label htmlFor="ime">Ime in priimek *</label>
          <input id="ime" name="ime" type="text" required autoComplete="name" />
        </div>
        <div className="obr-polje">
          <label htmlFor="telefon">Telefon</label>
          <input id="telefon" name="telefon" type="tel" autoComplete="tel" />
        </div>
      </div>

      <div className="obr-polje">
        <label htmlFor="email">E-naslov *</label>
        <input id="email" name="email" type="email" required autoComplete="email" />
      </div>

      <div className="obr-polje">
        <label htmlFor="cv">Življenjepis * (PDF, DOC, PNG, JPG, do 10 MB)</label>
        <input id="cv" name="cv" type="file" accept=".pdf,.doc,.docx,.png,.jpg,.jpeg" required />
      </div>

      <div className="obr-polje">
        <label htmlFor="sporocilo">Nekaj besed o sebi</label>
        <textarea id="sporocilo" name="sporocilo" rows={5} />
      </div>

      <label className="obr-privolitev">
        <input type="checkbox" name="privolitev" required />
        <span>
          Strinjam se, da AS system d.o.o. moje podatke in življenjepis uporabi za izbirni postopek in jih hrani 1 leto
          za prihodnje razpise. Privolitev lahko kadar koli prekličem na sara.jagodic@as-system.si.{" "}
          <Link href="/zasebnost">Politika zasebnosti</Link>
        </span>
      </label>

      <button className="b b-g" type="submit" disabled={caka}>
        {caka ? "Pošiljam…" : "Oddaj prijavo"}
      </button>
    </form>
  );
}

export default prevedeno(ObrazecPrijava);
