import { describe, expect, it } from "vitest";
import { buildTestServer, FakeDb } from "../testing/fakes.js";

const IMG = "cimage000000000000000001";
const VID = "cvideo000000000000000001";

const graph = {
  version: 2,
  start: "intro",
  nodes: {
    intro: {
      template: "statement",
      content: {
        heading: "You're not alone",
        body: "Most people feel it.",
        image: { asset: IMG, alt: "" },
        video: { asset: VID, alt: "" },
      },
    },
    rec: { template: "recording", content: {} },
    auth: { template: "auth_gate", content: {} },
    pay: { template: "paywall", content: {} },
  },
  edges: [
    { from: "intro", exit: "next", to: "rec" },
    { from: "rec", exit: "next", to: "auth" },
    { from: "auth", exit: "next", to: "pay" },
  ],
};

function setup() {
  const db = new FakeDb();
  db.funnels.push({ slug: "spring", status: "live", version: 1, definition: graph });
  db.funnelAssets.push(
    FakeDb.asset({ id: IMG, width: 1200, height: 900 }),
    FakeDb.asset({ id: VID, kind: "video", width: null, height: null }),
  );
  return db;
}

describe("GET /v1/funnels/:slug with uploaded media", () => {
  it("sends the kind and measured size of every asset the screens use", async () => {
    const app = await buildTestServer({ db: setup() });
    const res = await app.inject({ method: "GET", url: "/v1/funnels/spring" });
    expect(res.statusCode).toBe(200);
    expect(res.json().funnel.assets).toEqual({
      [IMG]: { kind: "image", width: 1200, height: 900 },
      [VID]: { kind: "video", width: null, height: null },
    });
  });

  it("still serves the funnel when the media table isn't there yet (sizes unknown)", async () => {
    const db = setup();
    db.assetTableMissing = true;
    const app = await buildTestServer({ db });
    const res = await app.inject({ method: "GET", url: "/v1/funnels/spring" });
    expect(res.statusCode).toBe(200);
    expect(res.json().funnel.assets).toEqual({});
  });
});
