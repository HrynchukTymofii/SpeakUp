// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DEVICES, DeviceFrame, FRAME_SIZE, type Device } from "./device-frame";

/** The scroll container: the element marked with the device it draws. */
function viewport(container: HTMLElement) {
  const el = container.querySelector<HTMLElement>("[data-device]");
  if (!el) throw new Error("no viewport");
  return el;
}

describe("DeviceFrame", () => {
  it("gives the phone a 390 px wide viewport", () => {
    const { container } = render(<DeviceFrame device="phone">screen</DeviceFrame>);
    const el = viewport(container);
    expect(el).toHaveAttribute("data-device", "phone");
    expect(DEVICES.phone.width).toBe(390);
    expect(el.className).toContain(`sm:w-[${DEVICES.phone.width}px]`);
  });

  it("draws a browser bar with the address for the web", () => {
    const { container } = render(
      <DeviceFrame device="web" address="/f/spring">
        page
      </DeviceFrame>,
    );
    expect(viewport(container)).toHaveAttribute("data-device", "web");
    expect(screen.getByText("/f/spring")).toBeInTheDocument();
    expect(container.querySelector("[data-testid='browser-bar']")).not.toBeNull();
  });

  it.each(["phone", "web"] as const)(
    "makes the %s screen the funnel's width container, so screens size to it, not the window",
    (device) => {
      const { container } = render(<DeviceFrame device={device}>screen</DeviceFrame>);
      expect(viewport(container)).toHaveClass("@container/funnel");
      const framed = render(
        <DeviceFrame framed device={device}>
          screen
        </DeviceFrame>,
      );
      expect(viewport(framed.container)).toHaveClass("@container/funnel");
    },
  );

  it("renders the children inside the viewport", () => {
    const { container } = render(
      <DeviceFrame device="phone">
        <p>Hello visitor</p>
      </DeviceFrame>,
    );
    expect(viewport(container)).toContainElement(screen.getByText("Hello visitor"));
  });

  it("scrolls back to the top when scrollResetKey changes", () => {
    const { container, rerender } = render(
      <DeviceFrame device="phone" scrollResetKey="/a">
        screen
      </DeviceFrame>,
    );
    const el = viewport(container);
    el.scrollTop = 200;
    rerender(
      <DeviceFrame device="phone" scrollResetKey="/b">
        screen
      </DeviceFrame>,
    );
    expect(el.scrollTop).toBe(0);
  });

  it("hides the frame decorations from screen readers", () => {
    const { container } = render(
      <DeviceFrame device="web" address="/f/spring">
        page
      </DeviceFrame>,
    );
    expect(container.querySelector("[data-testid='browser-bar']")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });

  it("hides the viewport's own scrollbar so the phone screen stays 390 px wide", () => {
    const { container } = render(<DeviceFrame device="phone">screen</DeviceFrame>);
    expect(viewport(container)).toHaveClass("no-scrollbar");
  });

  it("fills its parent's height instead of guessing the window's", () => {
    const { container } = render(<DeviceFrame device="web">page</DeviceFrame>);
    const frame = container.firstElementChild;
    expect(frame).toHaveClass("sm:max-h-full", "sm:min-h-0");
    expect(viewport(container).className).not.toContain("100dvh");
  });
});

/** The frame's three parts: the outer chrome, the browser bar (web only) and the viewport. */
function parts(container: HTMLElement) {
  return {
    frame: container.firstElementChild as HTMLElement,
    bar: container.querySelector<HTMLElement>("[data-testid='browser-bar']"),
    viewport: viewport(container),
  };
}

/** A class list with any `sm:` prefix removed, to compare the responsive frame with the framed one. */
function unprefixed(el: HTMLElement) {
  return new Set([...el.classList].map((c) => c.replace(/^sm:/, "")));
}

const minus = (a: Set<string>, b: Set<string>) => [...a].filter((c) => !b.has(c)).sort();

describe("DeviceFrame framed", () => {
  it("draws the chrome at every window width and keeps the viewport out of the tab order", () => {
    for (const device of ["phone", "web"] as const) {
      const { container, unmount } = render(
        <DeviceFrame device={device} address="/f/spring" framed>
          screen
        </DeviceFrame>,
      );
      const { frame, bar, viewport: vp } = parts(container);
      for (const el of [frame, bar, vp]) {
        if (el) expect(el.className).not.toMatch(/(^|\s)sm:/);
      }
      expect(frame).toHaveClass("flex", "flex-col", "shadow-soft");
      expect(vp).toHaveClass("no-scrollbar", "overflow-y-auto", "[transform:translateZ(0)]");
      expect(vp).toHaveAttribute("tabindex", "-1");
      if (device === "web") expect(bar).toHaveClass("flex");
      unmount();
    }
  });

  it("fills its parent on the web and keeps the phone at its real size", () => {
    const web = parts(
      render(
        <DeviceFrame device="web" framed>
          page
        </DeviceFrame>,
      ).container,
    );
    expect(web.frame).toHaveClass("w-full", "h-full");
    expect(web.frame.className).not.toContain("1280");
    expect(web.viewport).toHaveClass("flex-1", "min-h-0");
    expect(web.viewport.className).not.toContain("800");

    const phone = parts(
      render(
        <DeviceFrame device="phone" framed>
          screen
        </DeviceFrame>,
      ).container,
    );
    expect(phone.viewport).toHaveClass(
      `w-[${DEVICES.phone.width}px]`,
      `h-[${DEVICES.phone.height}px]`,
    );
  });

  it("leaves the responsive frame alone: no tabindex on its viewport", () => {
    const { container } = render(<DeviceFrame device="phone">screen</DeviceFrame>);
    expect(viewport(container)).not.toHaveAttribute("tabindex");
  });

  /*
   * The two variants are separate literal strings (Tailwind needs whole class names), so they can
   * drift. Each responsive class is `sm:` + its framed counterpart, except for the differences
   * listed here on purpose.
   */
  const INTENDED: Record<
    Device,
    Record<"frame" | "bar" | "viewport", { responsiveOnly: string[]; framedOnly: string[] }>
  > = {
    phone: {
      // Both keep the phone at its full size; the caller scales it to fit instead of shrinking it.
      frame: { responsiveOnly: [], framedOnly: [] },
      bar: { responsiveOnly: [], framedOnly: [] },
      viewport: { responsiveOnly: [], framedOnly: [] },
    },
    web: {
      // Framed, the window fills the panel: no 1280 cap, no 800 px screen.
      frame: { responsiveOnly: ["max-h-full", "max-w-[1280px]"], framedOnly: ["h-full"] },
      // The responsive bar is hidden below sm; framed, it always shows.
      bar: { responsiveOnly: ["hidden"], framedOnly: [] },
      viewport: { responsiveOnly: ["h-[800px]"], framedOnly: ["flex-1"] },
    },
  };

  it("keeps the framed and responsive class sets in step", () => {
    for (const device of ["phone", "web"] as const) {
      const responsive = parts(
        render(
          <DeviceFrame device={device} address="/f/spring">
            x
          </DeviceFrame>,
        ).container,
      );
      const framed = parts(
        render(
          <DeviceFrame device={device} address="/f/spring" framed>
            x
          </DeviceFrame>,
        ).container,
      );
      for (const part of ["frame", "bar", "viewport"] as const) {
        const r = responsive[part];
        const f = framed[part];
        if (!r || !f) {
          expect(r).toBe(f);
          continue;
        }
        const rs = unprefixed(r);
        const fs = new Set(f.classList);
        expect({ device, part, responsiveOnly: minus(rs, fs), framedOnly: minus(fs, rs) }).toEqual({
          device,
          part,
          responsiveOnly: [...INTENDED[device][part].responsiveOnly].sort(),
          framedOnly: [...INTENDED[device][part].framedOnly].sort(),
        });
      }
    }
  });
});

describe("FRAME_SIZE", () => {
  it("is the phone screen plus the 12 px bezel on each side", () => {
    expect(FRAME_SIZE.phone).toEqual({
      width: DEVICES.phone.width + 2 * 12,
      height: DEVICES.phone.height + 2 * 12,
    });
    expect(FRAME_SIZE.phone).toEqual({ width: 414, height: 868 });
  });
});
