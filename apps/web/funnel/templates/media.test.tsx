// @vitest-environment jsdom
import type { FunnelAssetsMeta } from "@speakup/shared";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FunnelAssetsProvider } from "../assets";
import { FunnelStillContext } from "../preview";
import type { FunnelStep } from "../types";
import { FunnelScreen } from "./index";

// `lib/env` validates the public env at import; the asset URLs are built from the API's URL.
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_API_URL ??= "http://localhost:4000";
});
vi.mock("../analytics", () => ({ track: vi.fn() }));

const API = process.env.NEXT_PUBLIC_API_URL;
const IMG = "cimage000000000000000001";
const POSTER = "cposter00000000000000001";
const VID = "cvideo000000000000000001";
const ASSETS: FunnelAssetsMeta = {
  [IMG]: { kind: "image", width: 1200, height: 900 },
  [POSTER]: { kind: "image", width: 720, height: 1280 },
  [VID]: { kind: "video", width: 720, height: 1280 },
};

/** Stubs `prefers-reduced-motion` (jsdom has no matchMedia). */
function prefersReducedMotion(reduce: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: reduce && query.includes("prefers-reduced-motion"),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}
afterEach(() => vi.unstubAllGlobals());

function statement(extra: object): FunnelStep {
  return {
    id: "intro",
    template: "statement",
    content: { heading: "You're not alone", body: "Most people feel it.", ...extra },
  };
}

function renderScreen(step: FunnelStep, { still = false } = {}) {
  return render(
    <FunnelStillContext.Provider value={still}>
      <FunnelAssetsProvider assets={ASSETS}>
        <FunnelScreen
          step={step}
          ctx={{ answers: {}, questionAnswers: {}, topIssues: [] }}
          onNext={vi.fn()}
        />
      </FunnelAssetsProvider>
    </FunnelStillContext.Provider>,
  );
}

const video = (container: HTMLElement) => {
  const el = container.querySelector("video");
  if (!el) throw new Error("no video");
  return el;
};

describe("uploaded media on a screen", () => {
  it("loads an uploaded image from the API, with its size reserved", () => {
    renderScreen(statement({ image: { asset: IMG, alt: "An empty stage" } }));
    const img = screen.getByRole("img", { name: "An empty stage" });
    expect(img).toHaveAttribute("src", `${API}/v1/assets/${IMG}`);
    expect(img).toHaveAttribute("width", "1200");
    expect(img).toHaveAttribute("height", "900");
  });

  it("still draws an image whose size isn't known, and site images as before", () => {
    const unknown = "cunknown0000000000000001";
    const view = renderScreen(statement({ image: { asset: unknown, alt: "Somewhere" } }));
    expect(screen.getByRole("img", { name: "Somewhere" })).toHaveAttribute(
      "src",
      `${API}/v1/assets/${unknown}`,
    );
    view.unmount();
    renderScreen(statement({ image: { src: "/funnel/stage.webp", alt: "Site" } }));
    expect(screen.getByRole("img", { name: "Site" })).toHaveAttribute("src", "/funnel/stage.webp");
  });

  it("plays a video muted, inline and looping, with its poster and size, instead of the image", () => {
    prefersReducedMotion(false);
    const { container } = renderScreen(
      statement({
        image: { asset: IMG, alt: "An empty stage" },
        video: { asset: VID, poster: POSTER, alt: "A speaker walks on stage" },
      }),
    );
    const el = video(container);
    expect(el).toHaveAttribute("src", `${API}/v1/assets/${VID}`);
    expect(el).toHaveAttribute("poster", `${API}/v1/assets/${POSTER}`);
    expect(el.muted).toBe(true);
    expect(el).toHaveAttribute("playsinline");
    expect(el).toHaveAttribute("loop");
    expect(el).toHaveAttribute("autoplay");
    expect(el).not.toHaveAttribute("controls");
    expect(el).toHaveAttribute("width", "720");
    expect(el).toHaveAttribute("height", "1280");
    expect(el).toHaveAttribute("aria-label", "A speaker walks on stage");
    expect(screen.queryByRole("img", { name: "An empty stage" })).not.toBeInTheDocument();
  });

  it("doesn't autoplay under reduced motion: the visitor gets the controls", () => {
    prefersReducedMotion(true);
    const { container } = renderScreen(statement({ video: { asset: VID, alt: "" } }));
    const el = video(container);
    expect(el).not.toHaveAttribute("autoplay");
    expect(el).toHaveAttribute("controls");
  });

  it("holds still on the editor's board: no autoplay, no controls, nothing preloaded", () => {
    prefersReducedMotion(false);
    const { container } = renderScreen(statement({ video: { asset: VID, alt: "" } }), {
      still: true,
    });
    const el = video(container);
    expect(el).not.toHaveAttribute("autoplay");
    expect(el).not.toHaveAttribute("controls");
    expect(el).toHaveAttribute("preload", "none");
    // Decorative (no alt) and not interactive: hidden from screen readers.
    expect(el).toHaveAttribute("aria-hidden", "true");
  });
});
