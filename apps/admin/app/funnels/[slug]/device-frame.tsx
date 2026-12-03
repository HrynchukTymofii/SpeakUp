"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

export type Device = "phone" | "web";

/**
 * The viewports a preview draws, in CSS pixels. Phone: iPhone 12–16, the most common size.
 * Web: a common laptop window; the frame fills its column up to this width.
 */
export const DEVICES = {
  phone: { width: 390, height: 844 },
  web: { width: 1280, height: 800 },
} as const satisfies Record<Device, { width: number; height: number }>;

/** The phone's black bezel on each side: the frame's `p-3`. */
const BEZEL = 12;

/**
 * The framed phone's outer size: DEVICES.phone plus the bezel on both sides (414×868). Callers
 * that scale the framed phone to fit a box divide by this.
 */
export const FRAME_SIZE = {
  phone: {
    width: DEVICES.phone.width + 2 * BEZEL,
    height: DEVICES.phone.height + 2 * BEZEL,
  },
} as const;

type Variant = "responsive" | "framed";

/*
 * Each part has two class sets. Responsive (the test run): the chrome appears from `sm` up.
 * Framed (a preview inside a page): the same classes without the `sm:` prefix, always drawn.
 * Tailwind only sees whole literal class names, so neither set can be built from the other;
 * device-frame.test.tsx checks that they stay in step, apart from the differences noted here.
 */
const FRAME = {
  responsive: {
    // Always 414×868 from `sm` up, like the framed phone: the test run scales it to fit.
    phone:
      "sm:mx-auto sm:flex sm:w-fit sm:flex-col sm:rounded-[52px] sm:bg-ink sm:p-3 sm:shadow-soft",
    web: "sm:mx-auto sm:flex sm:max-h-full sm:min-h-0 sm:w-full sm:max-w-[1280px] sm:flex-col sm:overflow-hidden sm:rounded-3xl sm:border sm:border-line sm:bg-card sm:shadow-soft",
  },
  framed: {
    // Always 414×868: never capped by the parent's height; the caller scales it instead.
    phone: "mx-auto flex w-fit flex-col rounded-[52px] bg-ink p-3 shadow-soft",
    // Fills the parent: no 1280 cap, the parent's full height.
    web: "mx-auto flex h-full min-h-0 w-full flex-col overflow-hidden rounded-3xl border border-line bg-card shadow-soft",
  },
} as const satisfies Record<Variant, Record<Device, string>>;

const BROWSER_BAR = {
  responsive: "hidden h-10 shrink-0 items-center gap-3 border-b border-line bg-card-2 px-4 sm:flex",
  framed: "flex h-10 shrink-0 items-center gap-3 border-b border-line bg-card-2 px-4",
} as const satisfies Record<Variant, string>;

const VIEWPORT_BASE = {
  responsive:
    "@container/funnel no-scrollbar flex flex-col bg-page text-ink sm:min-h-0 sm:overflow-x-hidden sm:overflow-y-auto sm:[transform:translateZ(0)]",
  framed:
    "@container/funnel no-scrollbar flex flex-col bg-page text-ink min-h-0 overflow-x-hidden overflow-y-auto [transform:translateZ(0)]",
} as const satisfies Record<Variant, string>;

/*
 * Responsive, the web viewport asks for the device's full height and shrinks (min-h-0) when the
 * frame, capped at its parent's height (max-h-full), has less room: no window maths to drift out
 * of date. The phone's is always 390×844. Framed, the web viewport takes whatever is left under
 * the browser bar (flex-1).
 * These repeat DEVICES' numbers because Tailwind needs whole literal class names.
 */
const VIEWPORT = {
  responsive: {
    phone: "sm:w-[390px] sm:h-[844px] sm:rounded-[40px]",
    web: "sm:w-full sm:h-[800px]",
  },
  framed: {
    phone: "w-[390px] h-[844px] rounded-[40px]",
    web: "w-full flex-1",
  },
} as const satisfies Record<Variant, Record<Device, string>>;

/**
 * The chrome around a funnel preview: a phone (black bezel, 390 px screen) or a desktop browser
 * window (bar with an address pill, up to 1280 px wide). It knows nothing about funnels and never
 * scales; callers that need a smaller picture scale the whole frame.
 *
 * The viewport is the scroll container, and `translateZ(0)` makes it the containing block for
 * `position: fixed` children (the loader's question sheet, sticky Continue), so they stay inside
 * the frame instead of covering the admin page. It is also the `funnel` width container, as the
 * window is in the live funnel (apps/web start/layout.tsx): screens that change with width (the
 * paywall's two columns) follow the frame's width, not the admin's window.
 *
 * From `sm` up the web frame fills at most its parent's height, so the parent needs a definite
 * height (e.g. a flex column sized to the window); a short window gets a shorter screen that
 * scrolls. The phone is always FRAME_SIZE.phone from `sm` up: a caller with less room scales the
 * whole frame, so the phone keeps its real proportions.
 *
 * Below `sm` there is no room for chrome: the content goes full-bleed and scrolls with the page,
 * like the real funnel on a phone. All of this is CSS (`sm:` utilities), so the server and the
 * first client render agree.
 *
 * `framed` draws the chrome at every window width, for a preview inside a page (the editor): the
 * web window fills its parent, the phone is always FRAME_SIZE.phone, and the viewport stays out
 * of the tab order (it scrolls with the mouse or touch).
 */
export function DeviceFrame({
  device,
  address,
  scrollResetKey,
  framed = false,
  children,
}: {
  device: Device;
  /** Shown in the web frame's address pill, e.g. `/f/spring`. */
  address?: string;
  /** When this changes (a new screen), the viewport scrolls back to the top, like a page load. */
  scrollResetKey?: string;
  /** Always draw the chrome, at every window width (a preview inside a page). */
  framed?: boolean;
  children: ReactNode;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  // Before paint, so a new screen never flashes at the old one's scroll offset.
  useLayoutEffect(() => {
    if (viewport.current) viewport.current.scrollTop = 0;
  }, [scrollResetKey]);

  const isPhone = device === "phone";
  const variant: Variant = framed ? "framed" : "responsive";
  return (
    <div className={FRAME[variant][device]}>
      {!isPhone && (
        <div aria-hidden="true" data-testid="browser-bar" className={BROWSER_BAR[variant]}>
          <span className="flex shrink-0 gap-1.5">
            <span className="size-3 rounded-full bg-line-2" />
            <span className="size-3 rounded-full bg-line-2" />
            <span className="size-3 rounded-full bg-line-2" />
          </span>
          {address !== undefined && (
            <span className="mx-auto max-w-md min-w-0 truncate rounded-full bg-page px-4 py-1 text-xs font-semibold text-muted">
              {address}
            </span>
          )}
        </div>
      )}
      <div
        ref={viewport}
        data-device={device}
        tabIndex={framed ? -1 : undefined}
        // no-scrollbar: a classic scrollbar would eat ~17 px of the 390 px screen; a real phone
        // has none. Below `sm` the page scrolls, not this element, so it changes nothing there.
        className={`${VIEWPORT_BASE[variant]} ${VIEWPORT[variant][device]}`}
      >
        {children}
      </div>
    </div>
  );
}
