"use client";

import { useRef, useState } from "react";
import { prevedeno } from "@/lib/i18n/odjemalec";

// Video, ki se ob odprtju sam predvaja brez zvoka in se ponavlja; gumb vklopi zvok.
function VideoZvok({ src, poster, gumb = "Vklopi zvok" }) {
  const v = useRef(null);
  const [zvok, setZvok] = useState(false);
  function vklopi() {
    const el = v.current;
    if (!el) return;
    el.muted = false;
    el.currentTime = 0;
    el.play().catch(() => {});
    setZvok(true);
  }
  return (
    <div className="voscilo-video" style={{ height: "100%" }}>
      <video ref={v} src={src} poster={poster} autoPlay muted={!zvok} loop playsInline controls={zvok} onClick={zvok ? undefined : vklopi} style={{ objectFit: "contain" }} />
      {!zvok && (
        <button type="button" className="voscilo-zvok" onClick={vklopi}>
          <span aria-hidden="true">🔊</span> {gumb}
        </button>
      )}
    </div>
  );
}

export default prevedeno(VideoZvok);
