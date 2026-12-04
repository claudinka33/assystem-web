// Zaščita spletnih obrazcev pred spamom (uporablja se samo na strežniku).
//
// 1. Past za robote (polje_za_robote) — človek polja ne vidi.
// 2. Čas izpolnjevanja (cas_izpolnjevanja, v sekundah) — robot odda v 1–2 s.
// 3. Cloudflare Turnstile — deluje, ko sta nastavljena
//    NEXT_PUBLIC_TURNSTILE_SITE_KEY in TURNSTILE_SECRET_KEY (Vercel → Environment Variables).
// 4. Vsebina — povezave in tipične spam besede: zapis se shrani kot »spam«,
//    mail se ne pošlje. V adminu (Povpraševanja → Spam) ga lahko vrneš med prava.

const NAJMANJ_SEKUND = 3;

const SPAM_BESEDE = [
  "tan-through", "tanthrough", "tan through",
  "seo", "backlink", "casino", "crypto", "bitcoin", "forex", "viagra", "cialis",
  "loan", "porn", "escort", "betting", "guest post", "rank your website",
  "web design services", "increase your traffic", "first page of google",
  "unsubscribe", "opt out", "whatsapp me", "telegram",
];

const POVEZAVA = /(https?:\/\/|\b[a-z0-9-]+\.(store|shop|online|site|xyz|top|click|link|ru|cn)\b(?!@))/i;

// Vrne: { bot: true } → tiho zavrzi (stranki pokaži »poslano«)
//       { napaka: "…" } → pokaži napako (npr. Turnstile ni uspel)
//       { spam: "razlog" } → shrani kot spam, brez maila
//       {} → vse v redu
export async function preveriObrazec(formData, besedila = []) {
  if (formData.get("polje_za_robote")) return { bot: true };

  const sekunde = Number(formData.get("cas_izpolnjevanja"));
  if (!formData.has("cas_izpolnjevanja") || !Number.isFinite(sekunde) || sekunde < NAJMANJ_SEKUND) {
    return { bot: true };
  }

  const skrivnost = process.env.TURNSTILE_SECRET_KEY;
  if (skrivnost && process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) {
    const zeton = String(formData.get("cf-turnstile-response") ?? "");
    if (!zeton) return { napaka: "Preverjanje, da niste robot, še ni končano. Počakajte trenutek in poskusite znova." };
    try {
      const odg = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ secret: skrivnost, response: zeton }),
      });
      const r = await odg.json();
      if (!r.success) return { napaka: "Preverjanje, da niste robot, ni uspelo. Osvežite stran in poskusite znova." };
    } catch (e) {
      // Če Cloudflare ni dosegljiv, obrazca ne blokiramo — ostale zaščite še veljajo.
      console.error("Turnstile:", e?.message);
    }
  }

  const besedilo = besedila
    .filter(Boolean)
    .join(" \n ")
    .toLowerCase()
    // povezave na našo stran niso sumljive
    .replace(/(https?:\/\/)?(www\.)?(as-?system|assystem)\.(si|com|eu)\S*/g, " ");
  if (POVEZAVA.test(besedilo)) return { spam: "povezava v sporočilu" };
  const beseda = SPAM_BESEDE.find((b) => new RegExp(`(^|[^a-zčšž])${b.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-zčšž]|$)`, "i").test(besedilo));
  if (beseda) return { spam: `spam beseda »${beseda}«` };

  return {};
}
