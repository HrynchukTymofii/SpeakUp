import type { PresignedUpload } from "@speakup/shared";

/** S3 rejected the upload (expired policy, wrong type, file too big…). */
export class UploadError extends Error {
  constructor(readonly status: number) {
    super(`Upload failed (${status})`);
    this.name = "UploadError";
  }
}

/**
 * Uploads a funnel media file straight to S3 with a pre-signed POST (from the API's admin assets
 * route, through this app's proxy), reporting progress (0–1) as it goes: `fetch` can't, so this
 * uses XMLHttpRequest. The file never passes through this app or the API. No Authorization
 * header and no cookies: the signed `fields` are the permission, for this one key, content type
 * and size range, for a few minutes. The bucket's CORS allows this app's origin
 * (`speakup:adminOrigin` in infra/cdk).
 */
export function uploadToS3WithProgress(
  upload: PresignedUpload,
  file: Blob,
  onProgress: (fraction: number) => void,
): Promise<void> {
  const form = new FormData();
  for (const [name, value] of Object.entries(upload.fields)) form.append(name, value);
  // S3 ignores every form field that comes after the file, so the file must be last.
  form.append("file", file);
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", upload.url);
    xhr.upload.onprogress = (event) => {
      if (event.total > 0) onProgress(event.loaded / event.total);
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new UploadError(xhr.status));
    xhr.onerror = () => reject(new UploadError(0));
    xhr.send(form);
  });
}
