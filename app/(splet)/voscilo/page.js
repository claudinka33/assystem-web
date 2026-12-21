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
          <p className="voscilo-verz">
            Naj snežinke tiho padajo z neba,
            <br />
            naj toplina zbere vse, ki so doma.
            <br />
            Kar ste gradili, naj trdno stoji –
            <br />
            kot sidro v betonu vse prihodnje dni.
          </p>
          <p>Spoštovani,</p>
          <p>
            hvala za zaupanje in dobro sodelovanje v letu 2026. Želimo vam mirne, tople praznike ter zdravo, uspešno in{" "}
            <b>trdno pritrjeno leto 2027</b>.
          </p>
          <p className="voscilo-stran-info">
            <b>Se vidimo v ponedeljek, 4. 1. 2027.</b>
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
