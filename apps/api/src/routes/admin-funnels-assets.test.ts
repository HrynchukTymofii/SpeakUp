import { describe, expect, it } from "vitest";
import { adminHeaders, adminLoginEnv, buildTestServer, FakeDb } from "../testing/fakes.js";

// Admin app sessions; Clerk admins (ADMIN_CLERK_USER_IDS) are covered in admin-session.test.ts.
const ADMIN = adminHeaders("admin@example.com");
const env = { ...adminLoginEnv(), ADMIN_CLERK_USER_IDS: ["user_admin"] };
const LOADED = "2026-11-01T10:00:00.000Z";

const IMG = "cimage000000000000000001";
const POSTER = "cposter00000000000000001";
const VID = "cvideo000000000000000001";

/** A publishable graph whose first screen shows `media` (a statement's image/video slots). */
function withMedia(media: object) {
  return {
    version: 2,
    start: "intro",
    nodes: {
      intro: {
        template: "statement",
        content: { heading: "You're not alone", body: "Most people feel it.", ...media },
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
}

function setup() {
  const db = new FakeDb();
  db.funnels.push({
    id: "fn_main",
    slug: "main",
    status: "live",
    version: 3,
    definition: withMedia({}),
    updatedAt: new Date(LOADED),
  });
  db.funnelAssets.push(
    FakeDb.asset({ id: IMG }),
    FakeDb.asset({ id: POSTER }),
    FakeDb.asset({ id: VID, kind: "video", contentType: "video/mp4" }),
  );
  return db;
}

async function publishDraft(db: FakeDb, draft: object) {
  const app = await buildTestServer({ db, env });
  const saved = await app.inject({
    method: "PUT",
    url: "/v1/admin/funnels/main/draft",
    headers: ADMIN,
    payload: { definition: draft, expectedUpdatedAt: LOADED },
  });
  expect(saved.statusCode).toBe(200);
  return app.inject({
    method: "POST",
    url: "/v1/admin/funnels/main/publish",
    headers: ADMIN,
    payload: { expectedUpdatedAt: saved.json().funnel.updatedAt },
  });
}

describe("publishing a funnel that uses uploaded media", () => {
  it("publishes when every asset it uses is uploaded and of the slot's kind", async () => {
    const db = setup();
    const res = await publishDraft(
      db,
      withMedia({ image: { asset: IMG, alt: "" }, video: { asset: VID, poster: POSTER, alt: "" } }),
    );
    expect(res.statusCode).toBe(200);
    expect(res.json().funnel.version).toBe(4);
  });

  it("refuses an asset that doesn't exist or is still uploading, and publishes nothing", async () => {
    for (const make of [
      (db: FakeDb) => db.funnelAssets.splice(0), // gone
      (db: FakeDb) => db.funnelAssets.forEach((a) => (a.status = "pending")),
    ]) {
      const db = setup();
      make(db);
      const res = await publishDraft(db, withMedia({ image: { asset: IMG, alt: "" } }));
      expect(res.statusCode).toBe(409);
      expect(res.json().error.message).toBe(
        "A screen uses an uploaded image or video that isn't available. Pick it again.",
      );
      expect(db.funnels[0]?.version).toBe(3);
    }
  });

  it("refuses a video in an image slot (or a poster that isn't an image)", async () => {
    for (const media of [
      { image: { asset: VID, alt: "" } },
      { video: { asset: IMG, alt: "" } },
      { video: { asset: VID, poster: VID, alt: "" } },
    ]) {
      const db = setup();
      const res = await publishDraft(db, withMedia(media));
      expect(res.statusCode).toBe(409);
      expect(res.json().error.message).toBe(
        "A screen shows an uploaded file of the wrong kind (a video as an image, or the other way round).",
      );
      expect(db.funnels[0]?.version).toBe(3);
    }
  });

  it("refuses media before the media table exists, but publishes funnels without any", async () => {
    const before = setup();
    before.assetTableMissing = true;
    const withAsset = await publishDraft(before, withMedia({ image: { asset: IMG, alt: "" } }));
    expect(withAsset.statusCode).toBe(409);
    const plainDb = setup();
    plainDb.assetTableMissing = true;
    const plain = await publishDraft(
      plainDb,
      withMedia({ image: { src: "/funnel/a.png", alt: "" } }),
    );
    expect(plain.statusCode).toBe(200);
  });

  it("holds a rollback to the same rule", async () => {
    const db = setup();
    db.funnelVersions.push({
      funnelId: "fn_main",
      version: 2,
      definition: withMedia({ image: { asset: "cgone0000000000000000001", alt: "" } }),
      createdAt: new Date(),
    });
    const app = await buildTestServer({ db, env });
    const res = await app.inject({
      method: "POST",
      url: "/v1/admin/funnels/main/rollback",
      headers: ADMIN,
      payload: { version: 2, expectedUpdatedAt: LOADED },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.message).toBe(
      "Version 2 uses an uploaded image or video that isn't available. Pick it again.",
    );
  });
});
