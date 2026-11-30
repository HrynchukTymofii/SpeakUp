import { describe, expect, it } from "vitest";
import { buildTestServer, FakeDb } from "../testing/fakes.js";

const ID = "cimage000000000000000001";

async function server() {
  const db = new FakeDb();
  const app = await buildTestServer({ db });
  const get = (id: string) => app.inject({ method: "GET", url: `/v1/assets/${id}` });
  return { db, get };
}

describe("GET /v1/assets/:id (public)", () => {
  it("redirects anyone to a short-lived link to the file, cached for less than the link lives", async () => {
    const { db, get } = await server();
    db.funnelAssets.push(FakeDb.asset({ id: ID, key: "funnel-assets/abc.png" }));
    const res = await get(ID);
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe(
      "https://s3.example.com/test-bucket/funnel-assets/abc.png?expires=3600",
    );
    const maxAge = Number(/max-age=(\d+)/.exec(String(res.headers["cache-control"]))?.[1]);
    expect(res.headers["cache-control"]).toMatch(/^private, /);
    expect(maxAge).toBeGreaterThan(0);
    expect(maxAge).toBeLessThanOrEqual(300);
    // Funnel pages on the web origin load it in <img> and <video>.
    expect(res.headers["cross-origin-resource-policy"]).toBe("cross-origin");
  });

  it("answers 404 for an unknown asset, one still uploading, and before the migration", async () => {
    const { db, get } = await server();
    db.funnelAssets.push(FakeDb.asset({ id: ID, status: "pending" }));
    for (const id of [ID, "cnope00000000000000000001"]) {
      const res = await get(id);
      expect(res.statusCode).toBe(404);
      expect(res.headers["cache-control"]).toBe("no-store");
    }
    db.assetTableMissing = true;
    expect((await get(ID)).statusCode).toBe(404);
  });

  it("answers 400 for something that can't be an asset id", async () => {
    const { get } = await server();
    expect((await get("..%2Frecordings%2Fx")).statusCode).toBe(400);
  });
});
