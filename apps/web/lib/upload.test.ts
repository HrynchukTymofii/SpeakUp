import { afterEach, describe, expect, it, vi } from "vitest";
import { UploadError, uploadToS3 } from "./upload";

afterEach(() => vi.unstubAllGlobals());

const upload = {
  url: "https://s3.example.com/bucket",
  fields: { key: "recordings/x.webm", Policy: "p" },
  maxBytes: 3,
  expiresAt: "2026-11-30T10:05:00.000Z",
};

describe("uploadToS3", () => {
  it("posts the signed fields, then the file last (S3 ignores fields after it)", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    await uploadToS3(upload, new Blob(["abc"]));

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(upload.url);
    expect(init.method).toBe("POST");
    expect([...(init.body as FormData).keys()]).toEqual(["key", "Policy", "file"]);
  });

  it("fails with S3's status", async () => {
    vi.stubGlobal("fetch", async () => new Response(null, { status: 403 }));
    await expect(uploadToS3(upload, new Blob(["abc"]))).rejects.toEqual(new UploadError(403));
  });
});
