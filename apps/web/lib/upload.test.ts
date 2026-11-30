import { afterEach, describe, expect, it, vi } from "vitest";
import { UploadError, uploadToS3WithProgress } from "./upload";

/** A stand-in for the browser's XMLHttpRequest: records the request, the test finishes it. */
class FakeXhr {
  static last: FakeXhr | null = null;
  method = "";
  url = "";
  body: FormData | null = null;
  status = 0;
  upload = { onprogress: null as ((e: { loaded: number; total: number }) => void) | null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() {
    FakeXhr.last = this;
  }
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  send(body: FormData) {
    this.body = body;
  }
}

afterEach(() => vi.unstubAllGlobals());

const upload = {
  url: "https://s3.example.com/bucket",
  fields: { key: "funnel-assets/x.png", Policy: "p" },
  maxBytes: 3,
  expiresAt: "2026-11-30T10:05:00.000Z",
};

describe("uploadToS3WithProgress", () => {
  it("posts the signed fields then the file, and reports progress", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    const progress = vi.fn();
    const done = uploadToS3WithProgress(upload, new Blob(["abc"]), progress);
    const xhr = FakeXhr.last;
    if (!xhr) throw new Error("no request");
    expect([xhr.method, xhr.url]).toEqual(["POST", upload.url]);
    // S3 ignores every form field after the file, so the file is last.
    expect([...(xhr.body?.keys() ?? [])]).toEqual(["key", "Policy", "file"]);
    xhr.upload.onprogress?.({ loaded: 1, total: 4 });
    expect(progress).toHaveBeenCalledWith(0.25);
    xhr.status = 204;
    xhr.onload?.();
    await expect(done).resolves.toBeUndefined();
  });

  it("fails with S3's status, or 0 when the network fails", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    const refused = uploadToS3WithProgress(upload, new Blob(["abc"]), () => {});
    FakeXhr.last!.status = 403;
    FakeXhr.last!.onload?.();
    await expect(refused).rejects.toEqual(new UploadError(403));

    const offline = uploadToS3WithProgress(upload, new Blob(["abc"]), () => {});
    FakeXhr.last!.onerror?.();
    await expect(offline).rejects.toEqual(new UploadError(0));
  });
});
