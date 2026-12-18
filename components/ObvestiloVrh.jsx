import Link from "next/link";

// Obvestilo na vrhu vseh strani (inventura in prazniki). Samo se skrije po DO.
const DO = new Date("2027-01-04T00:00:00+01:00");

function jePretekel() {
  return Date.now() >= DO.getTime();
}

export default function ObvestiloVrh() {
  if (jePretekel()) return null;
  return (
    <div className="obv-vrh" role="status">
      <div className="w">
        <b>Obvestilo</b>
        <span>
          Od 18. do 23. 12. 2026 imamo inventuro, nato gremo na božično-novoletne praznike. V tem času nismo dosegljivi, na e-pošto odgovorimo po 4. 1. 2027.
        </span>
        <Link href="/aktualno/inventura-2026-prazniki">Več o tem →</Link>
      </div>
    </div>
  );
}
