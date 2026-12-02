import { describe, expect, it } from "vitest";
import { buildTestServer, FakeDb, FakeRateLimiter, FakeStorage } from "../testing/fakes.js";

const ADMIN = { authorization: "Bearer valid:user_admin" };
const NOT_ADMIN = { authorization: "Bearer valid:user_someone" };
const env = { ADMIN_CLERK_USER_IDS: ["user_admin"] };
const MB = 1024 * 1024;

const image = { name: "coach.png", contentType: "image/png", sizeBytes: 200_000 };

async function server() {
  const db = new FakeDb();
  const storage = new FakeStorage();
  const rateLimiter = new FakeRateLimiter();
  const app = await buildTestServer({ db, storage, rateLimiter, env });
  const send = (method: "GET" | "POST", url: string, payload?: object) =>
    app.inject({ method, url: `/v1${url}`, headers: ADMIN, ...(payload && { payload }) });
  return { app, db, storage, rateLimiter, send };
}

describe("funnel media: access", () => {
  it("is for admins only", async () => {
    const { app, db } = await server();
    db.funnelAssets.push(FakeDb.asset({ id: "cready000000000000000001", status: "pending" }));
    for (const route of [
      { method: "GET", url: "/v1/admin/assets" },
      { method: "POST", url: "/v1/admin/assets", payload: image },
      { method: "POST", url: "/v1/admin/assets/cready000000000000000001/complete" },
    ] as const) {
      expect((await app.inject(route)).statusCode).toBe(401);
      expect((await app.inject({ ...route, headers: NOT_ADMIN })).statusCode).toBe(403);
    }
    expect(db.funnelAssets).toHaveLength(1);
    expect(db.funnelAssets[0]?.status).toBe("pending");
  });
});

describe("starting an upload", () => {
  it("creates a pending asset and a pre-signed upload for exactly its size, under funnel-assets/", async () => {
    const { send, db, storage } = await server();
    const res = await send("POST", "/admin/assets", { ...image, width: 800, height: 600 });
    expect(res.statusCode).toBe(201);
    expect(res.headers["cache-control"]).toBe("no-store");

    const { asset, upload } = res.json();
    expect(asset).toMatchObject({
      kind: "image",
      contentType: "image/png",
      name: "coach.png",
      sizeBytes: 200_000,
      width: 800,
      height: 600,
      status: "pending",
    });
    const [row] = db.funnelAssets;
    expect(row).toMatchObject({ id: asset.id, createdBy: "user_admin", status: "pending" });
    expect(row?.key).toMatch(/^funnel-assets\/[0-9a-f-]{36}\.png$/);
    expect(storage.uploads).toEqual([
      {
        key: row?.key,
        contentType: "image/png",
        size: { minBytes: 200_000, maxBytes: 200_000 },
      },
    ]);
    expect(upload.maxBytes).toBe(200_000);
  });

  it("takes videos up to 50 MB, with their own file extension", async () => {
    const { send, db } = await server();
    const res = await send("POST", "/admin/assets", {
      name: "loop.webm",
      contentType: "video/webm",
      sizeBytes: 50 * MB,
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().asset).toMatchObject({ kind: "video", width: null, height: null });
    expect(db.funnelAssets[0]?.key).toMatch(/\.webm$/);
  });

  it("refuses other file types and files over their kind's limit, storing nothing", async () => {
    const { send, db, storage } = await server();
    for (const body of [
      { ...image, contentType: "image/svg+xml" },
      { ...image, sizeBytes: 5 * MB + 1 },
      { ...image, contentType: "video/mp4", sizeBytes: 50 * MB + 1 },
    ]) {
      expect((await send("POST", "/admin/assets", body)).statusCode).toBe(400);
    }
    expect(db.funnelAssets).toEqual([]);
    expect(storage.uploads).toEqual([]);
  });

  it("limits how many uploads an admin starts per minute", async () => {
    const { send, rateLimiter } = await server();
    rateLimiter.counts.set("assets:user_admin", 30);
    const res = await send("POST", "/admin/assets", image);
    expect(res.statusCode).toBe(429);
    expect(res.json().error.code).toBe("RATE_LIMITED");
  });
});

describe("completing an upload", () => {
  async function started() {
    const ctx = await server();
    const res = await ctx.send("POST", "/admin/assets", image);
    const id: string = res.json().asset.id;
    const key = ctx.db.funnelAssets[0]?.key ?? "";
    return { ...ctx, id, key };
  }

  it("marks the asset ready and takes the pending tag off its file", async () => {
    const { send, storage, db, id, key } = await started();
    storage.objects.set(key, 200_000);
    const res = await send("POST", `/admin/assets/${id}/complete`);
    expect(res.statusCode).toBe(200);
    expect(res.json().asset).toMatchObject({ id, status: "ready" });
    expect(db.funnelAssets[0]?.status).toBe("ready");
    expect(storage.submitted).toEqual([key]);

    // Again (a retried request): still ready, nothing more to do.
    const again = await send("POST", `/admin/assets/${id}/complete`);
    expect(again.statusCode).toBe(200);
    expect(storage.submitted).toEqual([key]);
  });

  it("refuses while the file isn't there, or isn't the declared size", async () => {
    const { send, storage, db, id, key } = await started();
    const missing = await send("POST", `/admin/assets/${id}/complete`);
    expect(missing.statusCode).toBe(409);
    expect(missing.json().error.code).toBe("UPLOAD_MISSING");

    storage.objects.set(key, 199_999);
    const wrongSize = await send("POST", `/admin/assets/${id}/complete`);
    expect(wrongSize.statusCode).toBe(409);
    expect(wrongSize.json().error.code).toBe("UPLOAD_MISSING");

    expect(db.funnelAssets[0]?.status).toBe("pending");
    expect(storage.submitted).toEqual([]);
  });

  it("answers 404 for an asset that doesn't exist, and 400 for an id that can't be one", async () => {
    const { send } = await server();
    expect(
      (await send("POST", "/admin/assets/cnope00000000000000000001/complete")).statusCode,
    ).toBe(404);
    expect((await send("POST", "/admin/assets/NOT-AN-ID/complete")).statusCode).toBe(400);
  });
});

describe("listing uploaded media", () => {
  it("lists ready assets newest first, of one kind when asked", async () => {
    const { send, db } = await server();
    db.funnelAssets.push(
      FakeDb.asset({ id: "cold00000000000000000001", createdAt: new Date("2026-11-01") }),
      FakeDb.asset({
        id: "cvideo000000000000000001",
        kind: "video",
        contentType: "video/mp4",
        createdAt: new Date("2026-11-02"),
      }),
      FakeDb.asset({ id: "cnew00000000000000000001", createdAt: new Date("2026-11-03") }),
      FakeDb.asset({ id: "cpending0000000000000001", status: "pending" }),
    );
    const all = await send("GET", "/admin/assets");
    expect(all.statusCode).toBe(200);
    expect(all.headers["cache-control"]).toBe("no-store");
    expect(all.json().assets.map((a: { id: string }) => a.id)).toEqual([
      "cnew00000000000000000001",
      "cvideo000000000000000001",
      "cold00000000000000000001",
    ]);
    const videos = await send("GET", "/admin/assets?kind=video");
    expect(videos.json().assets.map((a: { id: string }) => a.id)).toEqual([
      "cvideo000000000000000001",
    ]);
    expect((await send("GET", "/admin/assets?kind=audio")).statusCode).toBe(400);
  });
});

describe("before the migration has run", () => {
  it("answers 503 instead of a 500", async () => {
    const { send, db, storage } = await server();
    db.assetTableMissing = true;
    for (const res of [
      await send("GET", "/admin/assets"),
      await send("POST", "/admin/assets", image),
      await send("POST", "/admin/assets/cnope00000000000000000001/complete"),
    ]) {
      expect(res.statusCode).toBe(503);
      expect(res.json().error.code).toBe("NOT_CONFIGURED");
    }
    expect(storage.uploads).toEqual([]);
  });
});
