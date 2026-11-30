import { MAX_UPLOAD_BYTES, MIN_UPLOAD_BYTES } from "@speakup/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createS3Storage } from "./storage.js";

// Pre-signing is local maths over the credentials: no request reaches AWS in these tests.
const saved = { ...process.env };
beforeAll(() => {
  process.env.AWS_ACCESS_KEY_ID = "AKIATESTTESTTEST";
  process.env.AWS_SECRET_ACCESS_KEY = "test-secret";
  delete process.env.AWS_SESSION_TOKEN;
  delete process.env.AWS_PROFILE;
});
afterAll(() => {
  process.env = saved;
});

const storage = () => createS3Storage({ region: "us-east-1", bucket: "speakup-test" });

/** The signed policy's conditions, as S3 will check them. */
function conditions(fields: Record<string, string>): unknown[] {
  const policy = fields.Policy;
  if (!policy) throw new Error("no policy");
  return (JSON.parse(Buffer.from(policy, "base64").toString("utf8")) as { conditions: unknown[] })
    .conditions;
}

describe("S3 storage", () => {
  it("signs a recording upload with the recording size range and the pending tag", async () => {
    const upload = await storage().createUpload("recordings/a.webm", "audio/webm");
    expect(upload.maxBytes).toBe(MAX_UPLOAD_BYTES);
    expect(conditions(upload.fields)).toEqual(
      expect.arrayContaining([
        ["content-length-range", MIN_UPLOAD_BYTES, MAX_UPLOAD_BYTES],
        ["eq", "$Content-Type", "audio/webm"],
        expect.arrayContaining(["eq", "$tagging"]),
      ]),
    );
  });

  it("signs an upload with the size range it's given", async () => {
    const upload = await storage().createUpload("funnel-assets/x.png", "image/png", {
      minBytes: 1234,
      maxBytes: 1234,
    });
    expect(upload.maxBytes).toBe(1234);
    expect(conditions(upload.fields)).toContainEqual(["content-length-range", 1234, 1234]);
    expect(upload.fields.tagging).toContain("<Value>pending</Value>");
  });

  it("signs a download link for one object that expires when asked", async () => {
    const url = new URL(await storage().createDownloadUrl("funnel-assets/x.png", 3600));
    expect(url.hostname).toBe("speakup-test.s3.us-east-1.amazonaws.com");
    expect(url.pathname).toBe("/funnel-assets/x.png");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("3600");
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);
  });
});
