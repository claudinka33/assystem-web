import Link from "next/link";
import VideoZvok from "@/components/VideoZvok";
import { prevedenaStran, prevediMetadata } from "@/lib/i18n/streznik";

const metadataSl = {
  title: "Vesel božič in srečno 2027 | AS system",
  description: "Praznično voščilo AS system: naš zborček vijakov in sider vam poje za vesel božič in srečno leto 2027.",
  alternates: { canonical: "/voscilo" },
  openGraph: { images: ["/voscilo/zborcek-2026-poster.jpg"] },
};

function Voscilo() {
  return (
    <section className="voscilo-stran">
      <div className="w">
        <p className="voscilo-nad">Praznično voščilo</p>
        <h1>
          Vesel božič in srečno <span>2027</span>
        </h1>
        <div className="voscilo-stran-video">
          <VideoZvok src="/voscilo/zborcek-2026.mp4" poster="/voscilo/zborcek-2026-poster.jpg" gumb="Prisluhnite našemu zborčku" />
        </div>
        <div className="voscilo-stran-tekst">
          <p>Spoštovani,</p>
          <p>
            letos smo za vas zapeli kar sami – naši vijaki, sidra in zidni vložki. Za nami je leto velikih korakov: prenovili smo spletno
            stran in odprli B2B portal, z nakupom nemškega podjetja ASC &amp; CAWI pa krepimo lastno proizvodnjo vijakov. Vse to je
            mogoče, ker ste z nami vi.
          </p>
          <p>
            Hvala za zaupanje in dobro sodelovanje v letu 2026. Želimo vam mirne, tople praznike ter zdravo, uspešno in{" "}
            <b>trdno pritrjeno leto 2027</b>.
          </p>
          <p className="voscilo-stran-info">
            <b>Delamo do 17. 12., 18. 12. začnemo z inventuro. Se vidimo 4. 1. 2027.</b> Povpraševanje lahko med prazniki oddate prek
            spletne strani, odgovorimo po 4. 1. 2027.
          </p>
          <p className="voscilo-ekipa">Lepe praznike, ekipa AS system</p>
          <Link href="/" className="b b-r">
            Na domačo stran
          </Link>
        </div>
      </div>
    </section>
  );
}

export default prevedenaStran(Voscilo);

export async function generateMetadata() {
  return prevediMetadata(metadataSl);
}
