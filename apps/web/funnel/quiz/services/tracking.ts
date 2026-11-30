/**
 * One call → Meta Pixel (browser) + Conversions API (server) with a shared event_id, plus product analytics.
 * Every event carries the experiment variants and ad context. Nothing is sent before measurement consent: events
 * wait in memory and go out if the visitor accepts, or are dropped if they decline (see lib/consent.ts).
 *
 * Meta events:
 *   QuizStart (custom)        first answer (Q1)
 *   QuizComplete (custom)     loader reached
 *   Lead                      email submitted                       eventId lead.<sessionId>
 *   CompleteRegistration      tips opt-in answered (status yes/no)
 *   ViewContent               paywall shown
 *   InitiateCheckout          checkout sheet opened                 value, currency, content_ids
 *   AddPaymentInfo            pay tapped
 *   Purchase                  payment succeeded                     eventId purchase.<subscriptionId>
 */
import { writeAttributionCookies } from "@/funnel/quiz/lib/attribution";
import { measurement, onConsentChange } from "@/funnel/quiz/lib/consent";
import { isInAppBrowser } from "@/funnel/quiz/lib/device";
import { getState } from "@/funnel/quiz/lib/store";
import type { AnalyticsService, CapiTransport, PixelAdapter, TrackingService } from "./types";

const STANDARD = new Set([
  "PageView",
  "ViewContent",
  "Lead",
  "CompleteRegistration",
  "InitiateCheckout",
  "AddPaymentInfo",
  "Purchase",
]);

export async function sha256(s: string): Promise<string> {
  try {
    const buf = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(s.trim().toLowerCase()),
    );
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return `<sha256 on server: ${s.length} chars>`;
  }
}

export function createTracking({
  pixel,
  capi,
  analytics,
}: {
  pixel: PixelAdapter;
  capi: CapiTransport;
  analytics: AnalyticsService;
}): TrackingService {
  let n = 0;
  let started = false;
  let pixelOn = false;
  let identified: string | null = null;
  const waiting: (() => void)[] = [];

  const context = () => {
    const s = getState();
    return { variants: s.variants, ctx: s.ctx ?? "none", in_app: isInAppBrowser() };
  };

  /** Run now, hold until consent, or drop. */
  const gate = (fn: () => void) => {
    const m = measurement();
    if (m === "yes") fn();
    else if (m === "wait" && waiting.length < 200) waiting.push(fn);
  };

  const startMeasuring = () => {
    if (pixelOn) return;
    pixelOn = true;
    writeAttributionCookies(getState().attribution);
    pixel.load();
    if (identified) pixel.setUser(identified, getState().sessionId);
  };

  const self: TrackingService = {
    init() {
      if (started || typeof window === "undefined") return;
      started = true;
      onConsentChange(() => self.consentChanged());
      if (measurement() === "yes") startMeasuring();
    },

    consentChanged() {
      const m = measurement();
      if (m === "yes") {
        startMeasuring();
        waiting.splice(0).forEach((fn) => fn());
      } else if (m === "no") {
        waiting.length = 0;
        if (pixelOn) pixel.revoke();
      }
    },

    identify(email) {
      identified = email;
      gate(() => pixel.setUser(email, getState().sessionId));
    },

    track(name, data = {}, opts = {}) {
      if (typeof window === "undefined") return;
      const s = getState();
      const eventId = opts.eventId ?? `${name}.${s.sessionId}.${++n}`;
      const email = opts.email ?? s.email;
      const payload = { ...data, ...context() };
      const url = location.href;
      const at = Math.floor(Date.now() / 1000);
      gate(() => {
        pixel.track(name, STANDARD.has(name), payload, eventId);
        void (async () => {
          capi.send({
            event_name: name,
            event_time: at,
            event_id: eventId,
            action_source: "website",
            event_source_url: url,
            user_data: {
              em: email ? [await sha256(email)] : undefined,
              external_id: [await sha256(s.sessionId)],
              fbp: s.attribution.fbp,
              fbc: s.attribution.fbc,
              client_user_agent: navigator.userAgent,
            },
            custom_data: payload,
          });
        })();
      });
    },

    screen(id, props = {}) {
      const p = { ...props, ...context() };
      gate(() => analytics.screen(id, p));
    },

    event(name, props = {}) {
      const p = { ...props, ...context() };
      gate(() => analytics.event(name, p));
    },
  };
  return self;
}
