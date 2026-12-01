/**
 * Meta Pixel (browser side).
 *
 * REAL when NEXT_PUBLIC_META_PIXEL_ID is set: the standard fbq stub is installed when measurement is allowed, and
 * fbevents.js loads only after the first screen has painted (idle or first tap, max 3 s), so the Pixel never
 * competes with the opener's portraits on a slow 4G connection inside the Instagram / Facebook app.
 * Without the env var it is a recorder: calls show in the ?debug=1 panel and the console.
 * Only lib/tracking talks to it (consent and deduplication live there).
 */
import { devlog } from "../devlog";
import type { PixelAdapter } from "../types";

type Fbq = ((...args: unknown[]) => void) & {
  queue?: unknown[];
  loaded?: boolean;
  version?: string;
  push?: unknown;
  callMethod?: (...a: unknown[]) => void;
};

declare global {
  interface Window {
    fbq?: Fbq;
    _fbq?: Fbq;
  }
}

export const PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID || "";
let installed = false;

function install() {
  if (installed || typeof window === "undefined" || !PIXEL_ID) return;
  installed = true;
  if (!window.fbq) {
    const n: Fbq = function (...args: unknown[]) {
      if (n.callMethod) n.callMethod(...args);
      else n.queue!.push(args);
    } as Fbq;
    n.push = n;
    n.loaded = true;
    n.version = "2.0";
    n.queue = [];
    window.fbq = n;
    window._fbq = n;
  }
  window.fbq!("consent", "grant");
  window.fbq!("init", PIXEL_ID);
  window.fbq!("track", "PageView");

  const load = () => {
    if (document.getElementById("fb-pixel")) return;
    const s = document.createElement("script");
    s.id = "fb-pixel";
    s.async = true;
    s.src = "https://connect.facebook.net/en_US/fbevents.js";
    document.head.appendChild(s);
  };
  const ric = (
    window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }
  ).requestIdleCallback;
  const later = () => (ric ? ric(load, { timeout: 3000 }) : setTimeout(load, 1500));
  const once = () => {
    load();
    window.removeEventListener("pointerdown", once);
  };
  window.addEventListener("pointerdown", once, { passive: true });
  if (document.readyState === "complete") later();
  else window.addEventListener("load", later, { once: true });
}

export const metaPixel: PixelAdapter = {
  load() {
    install();
    if (!PIXEL_ID)
      devlog("pixel", "PageView", { note: "NEXT_PUBLIC_META_PIXEL_ID not set — recorder" });
  },
  revoke() {
    if (PIXEL_ID && window.fbq) window.fbq("consent", "revoke");
    else devlog("pixel", "consent revoke", {});
  },
  setUser(email, externalId) {
    if (PIXEL_ID && window.fbq)
      window.fbq("init", PIXEL_ID, { em: email.trim().toLowerCase(), external_id: externalId });
    else
      devlog("pixel", "init (advanced matching)", {
        em: "<email, hashed by the Pixel>",
        external_id: externalId,
      });
  },
  track(name, standard, data, eventID) {
    if (PIXEL_ID && window.fbq)
      window.fbq(standard ? "track" : "trackCustom", name, data, { eventID });
    else devlog("pixel", `${standard ? "track" : "trackCustom"} ${name}`, { ...data, eventID });
  },
};
