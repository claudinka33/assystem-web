"use client";

import { useEffect, useRef, useState } from "react";
import { preload } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import VideoOzadje from "@/components/VideoOzadje";
import { prevedeno } from "@/lib/i18n/odjemalec";

const CAS = 5000; // menjava bannerja na 5 s

/* Glava domače strani: bannerji, ki se menjajo vsakih 5 s.
   bannerji: [{ tip: "video" | "slika" | "3d" (okvir = pot do 3D strani, cas = trajanje v ms), oznaka, naslov, besedilo, gumbi: [{ naziv, pot, slog, zunanja }], video, poster, slika, alt, opomba }] */
/* Prikaz B2B portala: cenik podjetja, hitro naročanje, status naročila */
function B2bZaslon() {
  const vrstice = [
    ["Jekleno sidro TXH7 10x90", "1.200 kos", "−22 %"],
    ["Udarni vijak 6x60", "5.000 kos", "−18 %"],
    ["Zidni vložek MQ 8x40", "10.000 kos", "−25 %"],
  ];
  return (
    <div className="b2bz" aria-hidden="true">
      <div className="b2bz-vrh">
        <i /><i /><i />
        <span>B2B portal · as-system.si</span>
      </div>
      <div className="b2bz-tel">
        <div className="b2bz-gl">
          <b>Vaš cenik</b>
          <em>Podjetje d.o.o.</em>
        </div>
        <div className="b2bz-isci">Hitro naročilo po šifri …</div>
        {vrstice.map(([n, k, p]) => (
          <div className="b2bz-vr" key={n}>
            <span>{n}</span>
            <span>{k}</span>
            <b>{p}</b>
            <i>+</i>
          </div>
        ))}
        <div className="b2bz-spodaj">
          <span>✓ Naročilo odpremljeno</span>
          <span>Plačilo na račun · 30 dni</span>
        </div>
      </div>
    </div>
  );
}

function HeroBannerji({ bannerji = [], h1 = true }) {
  const [i, setI] = useState(0);
  const [pavza, setPavza] = useState(false);
  const [tekst3d, setTekst3d] = useState(-1); // indeks 3D bannerja, ki že kaže besedilo
  const n = bannerji.length;
  const je3d = bannerji[i]?.tip === "3d";
  // 3D iframe: ob prvem obisku ga zažene skripta takoj, ko je HTML na svojem mestu (ne čaka hidracije;
  // pretočni HTML ga najprej postavi v skrit del strani in nato premakne — premik bi iframe naložil znova),
  // ob vrnitvi na banner pa ta učinek. src ni v propsih, da ga React nikoli ne nastavi dvakrat.
  const okvirRef = useRef(null);
  useEffect(() => {
    const f = okvirRef.current;
    if (je3d && f && !f.getAttribute("src")) f.setAttribute("src", f.dataset.src);
  }, [i, je3d]);

  // 3D banner: knjižnice in model začnejo nalagati takoj z začetkom strani
  const okvir3d = bannerji.find((b) => b.tip === "3d")?.okvir;
  if (okvir3d) {
    const mapa = okvir3d.replace(/[^/]*$/, "");
    preload(mapa + "three.min.js", { as: "script" });
    preload(mapa + "GLTFLoader.js", { as: "script" });
    preload(mapa + "txh7.glb", { as: "fetch", crossOrigin: "anonymous" });
  }

  // 3D banner sporoča iz iframa: "tekst" (stavba je sestavljena) in "konec" (animacija je končana).
  useEffect(() => {
    if (!je3d) return;
    const naSporocilo = (e) => {
      if (e.origin !== window.location.origin || !e.data?.as3d) return;
      if (e.data.as3d === "tekst") setTekst3d(i);
      if (e.data.as3d === "konec") setI((x) => (x + 1) % n); // vedno ob koncu animacije, tudi če je miška na bannerju
    };
    window.addEventListener("message", naSporocilo);
    const rezerva = setTimeout(() => setTekst3d(i), 16000); // če 3D ne steče (npr. brez WebGL)
    return () => {
      window.removeEventListener("message", naSporocilo);
      clearTimeout(rezerva);
      setTekst3d(-1); // ob vrnitvi na 3D banner animacija steče znova, besedilo pride spet na koncu
    };
  }, [i, je3d, n]);

  useEffect(() => {
    if (n < 2 || pavza) return;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setTimeout(() => setI((x) => (x + 1) % n), bannerji[i]?.cas ?? CAS); // 3D: rezervni čas, sicer zamenja ob sporočilu "konec"
    return () => clearTimeout(t);
  }, [i, n, pavza, bannerji]);

  if (!n) return null;

  return (
    <div
      className="hb"
      onMouseEnter={() => setPavza(true)}
      onMouseLeave={() => setPavza(false)}
      onFocus={() => setPavza(true)}
      onBlur={() => setPavza(false)}
      aria-roledescription="carousel"
    >
      {bannerji.map((b, k) => {
        const Naslov = h1 && k === 0 ? "h1" : "h2";
        return (
          <section
            key={k}
            className={`hero hb-sl${b.razred ? " " + b.razred : ""}${b.tip === "video" || b.tip === "3d" ? " hero-video" : ""}${b.tip === "3d" ? " hb-3d" + (k === i && tekst3d === i ? " hb-3d-tekst" : "") : ""}${b.tip === "program" ? " hb-prog" : ""}${k === i ? " on" : ""}`}
            aria-hidden={k === i ? undefined : "true"}
            inert={k === i ? undefined : true}
          >
            {b.tip === "video" && (
              <>
                <VideoOzadje src={b.video} poster={b.poster} />
                <div className="vid-tema" aria-hidden="true" />
              </>
            )}
            {b.tip === "3d" && k === i && (
              <>
                <iframe ref={okvirRef} data-src={b.okvir} className="hb-3d-okvir" title="" aria-hidden="true" tabIndex={-1} suppressHydrationWarning />
                <script
                  dangerouslySetInnerHTML={{
                    __html:
                      "(function(){var f=document.currentScript&&document.currentScript.previousElementSibling;if(!f)return;(function z(){if(f.getAttribute('src'))return;if(f.isConnected&&!f.closest('[hidden]'))f.setAttribute('src',f.getAttribute('data-src'));else setTimeout(z,30)})()})()",
                  }}
                />
              </>
            )}
            <div className="w">
              <div>
                {b.logo && (
                  <span className="hb-logo">
                    <Image src={b.logo} alt={b.logoAlt ?? ""} width={b.logoSirina ?? 220} height={b.logoVisina ?? 60} style={{ width: "auto", height: "100%" }} />
                  </span>
                )}
                {b.oznaka && <span className="kick">{b.oznaka}</span>}
                <Naslov className="hb-naslov">{b.naslov}</Naslov>
                {b.besedilo && <p>{b.besedilo}</p>}
                {b.znacke?.length > 0 && (
                  <ul className="hb-znacke">
                    {b.znacke.map((z) => (
                      <li key={z}>{z}</li>
                    ))}
                  </ul>
                )}
                {b.gumbi?.length > 0 && (
                  <div className="acts">
                    {b.gumbi.map((g) =>
                      g.slog === "video" ? (
                        <a key={g.naziv} className="b-video" href={g.pot} target="_blank" rel="noopener noreferrer">
                          <span aria-hidden="true" />
                          {g.naziv}
                        </a>
                      ) : (
                        <Link key={g.naziv} className={`b ${g.slog === "obroba" ? "b-o" : g.slog === "rdec" ? "b-r" : "b-w"}`} href={g.pot}>
                          {g.naziv}
                        </Link>
                      )
                    )}
                  </div>
                )}
              </div>
              {b.tip === "b2b" && <B2bZaslon />}
              {b.tip === "program" && b.ploscice?.length > 0 && (
                <div className="hb-plosc">
                  {b.ploscice.map((p) => (
                    <Link key={p.pot} href={p.pot} className="hb-pl">
                      <span className="hb-pl-im">
                        {p.slika && (
                          <Image src={p.slika} alt={p.naziv ?? ""} fill sizes="160px" style={{ objectFit: "contain", padding: 10, mixBlendMode: "multiply" }} />
                        )}
                      </span>
                      <b>{p.naziv}</b>
                    </Link>
                  ))}
                </div>
              )}
              {b.tip === "slika" && b.slika && (
                <div className="hero-im">
                  <Image
                    src={b.slika}
                    alt={b.alt ?? ""}
                    width={b.sirina ?? 1100}
                    height={b.visina ?? 1044}
                    priority={k === 0}
                    sizes="(max-width: 1000px) 100vw, 640px"
                    style={{ width: "100%", height: "auto" }}
                  />
                </div>
              )}
            </div>
            {b.opomba && (
              <div className="vid-oznaka" aria-hidden="true">
                {b.opomba}
              </div>
            )}
          </section>
        );
      })}

      {n > 1 && (
        <div className="hb-nadzor">
          <button type="button" className="hb-puscica" aria-label="Prejšnji banner" onClick={() => setI((x) => (x - 1 + n) % n)}>
            ‹
          </button>
          {bannerji.map((b, k) => (
            <button
              key={k}
              type="button"
              className={k === i ? "hb-pika on" : "hb-pika"}
              aria-label={`Banner ${k + 1}: ${b.naslov}`}
              aria-current={k === i ? "true" : undefined}
              onClick={() => setI(k)}
            />
          ))}
          <button type="button" className="hb-puscica" aria-label="Naslednji banner" onClick={() => setI((x) => (x + 1) % n)}>
            ›
          </button>
        </div>
      )}
    </div>
  );
}

export default prevedeno(HeroBannerji);
