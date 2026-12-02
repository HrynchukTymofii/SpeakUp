import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { getV1 } from "../state";
import type { ScreenId } from "../types";
import { Paywall } from "./Paywall";
import { Hero } from "./Questions";

/*
 * Meta ads land EU visitors on /v1 (and /v2): the opener and the paywall are where they are asked. Render both as an
 * undecided EU visitor after hydration would see them. The floating card is portalled to <body>; render it in place.
 */
vi.mock("@/lib/store", async (orig) => ({
  ...(await orig<typeof import("@/lib/store")>()),
  useHydrated: () => true,
}));
vi.mock("@/lib/consent", async (orig) => ({
  ...(await orig<typeof import("@/lib/consent")>()),
  consentRequired: () => true,
}));
vi.mock("react-dom", async (orig) => ({
  ...(await orig<typeof import("react-dom")>()),
  createPortal: (node: unknown) => node,
}));
vi.stubGlobal("document", { body: {} });

const st = (cur: ScreenId) => ({ ...getV1(), cur, consent: null });
const spots = (html: string) => [...html.matchAll(/data-consent="(\w+)"/g)].map((m) => m[1]);

describe("v1 consent banner spots", () => {
  it("asks inline on the hero", () => {
    expect(spots(renderToStaticMarkup(<Hero st={st("hero")} next={() => {}} />))).toEqual([
      "inline",
    ]);
  });

  it("asks with the floating card on the paywall", () => {
    const html = renderToStaticMarkup(
      <Paywall st={{ ...st("paywall"), answers: { situation: "other" } }} next={() => {}} />,
    );
    expect(spots(html)).toEqual(["floating"]);
  });
});
