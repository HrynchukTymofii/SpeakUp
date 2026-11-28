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

/*
 * The viewport asks for the device's full height and shrinks (min-h-0) when the frame, capped at
 * its parent's height (max-h-full), has less room: no window maths to drift out of date.
 * Tailwind needs these as whole literal class names, so they repeat DEVICES' numbers.
 */
const VIEWPORT = {
  phone: "sm:w-[390px] sm:h-[844px] sm:rounded-[40px]",
  web: "sm:w-full sm:h-[800px]",
} as const satisfies Record<Device, string>;

/**
 * The chrome around a funnel preview: a phone (black bezel, 390 px screen) or a desktop browser
 * window (bar with an address pill, up to 1280 px wide). It knows nothing about funnels and never
 * scales; callers that need a smaller picture scale the whole frame.
 *
 * The viewport is the scroll container, and `translateZ(0)` makes it the containing block for
 * `position: fixed` children (the loader's question sheet, sticky Continue), so they stay inside
 * the frame instead of covering the admin page.
 *
 * From `sm` up the frame fills at most its parent's height, so the parent needs a definite height
 * (e.g. a flex column sized to the window); a short window gets a shorter screen that scrolls.
 *
 * Below `sm` there is no room for chrome: the content goes full-bleed and scrolls with the page,
 * like the real funnel on a phone. All of this is CSS (`sm:` utilities), so the server and the
 * first client render agree.
 */
export function DeviceFrame({
  device,
  address,
  scrollResetKey,
  children,
}: {
  device: Device;
  /** Shown in the web frame's address pill, e.g. `/f/spring`. */
  address?: string;
  /** When this changes (a new screen), the viewport scrolls back to the top, like a page load. */
  scrollResetKey?: string;
  children: ReactNode;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  // Before paint, so a new screen never flashes at the old one's scroll offset.
  useLayoutEffect(() => {
    if (viewport.current) viewport.current.scrollTop = 0;
  }, [scrollResetKey]);

  const isPhone = device === "phone";
  return (
    <div
      className={
        isPhone
          ? "sm:mx-auto sm:flex sm:max-h-full sm:min-h-0 sm:w-fit sm:flex-col sm:rounded-[52px] sm:bg-ink sm:p-3 sm:shadow-soft"
          : "sm:mx-auto sm:flex sm:max-h-full sm:min-h-0 sm:w-full sm:max-w-[1280px] sm:flex-col sm:overflow-hidden sm:rounded-3xl sm:border sm:border-line sm:bg-card sm:shadow-soft"
      }
    >
      {!isPhone && (
        <div
          aria-hidden="true"
          data-testid="browser-bar"
          className="hidden h-10 shrink-0 items-center gap-3 border-b border-line bg-card-2 px-4 sm:flex"
        >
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
        // no-scrollbar: a classic scrollbar would eat ~17 px of the 390 px screen; a real phone
        // has none. Below `sm` the page scrolls, not this element, so it changes nothing there.
        className={`no-scrollbar flex flex-col bg-page text-ink sm:min-h-0 sm:overflow-x-hidden sm:overflow-y-auto sm:[transform:translateZ(0)] ${VIEWPORT[device]}`}
      >
        {children}
      </div>
    </div>
  );
}
