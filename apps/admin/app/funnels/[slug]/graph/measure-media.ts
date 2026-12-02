/** Longest wait for a file's size: a file the browser can't read must not hold the upload up. */
const TIMEOUT_MS = 5000;

/**
 * An image's or video's size in pixels, read in the browser before it's uploaded (funnel media,
 * issue #72): screens reserve that space before the file loads. Undefined when the browser can't
 * tell (the upload goes ahead; the screen then just isn't sized up front).
 */
export async function measureMedia(
  file: File,
): Promise<{ width: number; height: number } | undefined> {
  const url = URL.createObjectURL(file);
  try {
    const size = await new Promise<{ width: number; height: number } | undefined>((resolve) => {
      const timer = setTimeout(() => resolve(undefined), TIMEOUT_MS);
      const done = (width: number, height: number) => {
        clearTimeout(timer);
        resolve(width > 0 && height > 0 ? { width, height } : undefined);
      };
      if (file.type.startsWith("video/")) {
        const video = document.createElement("video");
        video.preload = "metadata";
        video.onloadedmetadata = () => done(video.videoWidth, video.videoHeight);
        video.onerror = () => done(0, 0);
        video.src = url;
      } else {
        const image = new Image();
        image.onload = () => done(image.naturalWidth, image.naturalHeight);
        image.onerror = () => done(0, 0);
        image.src = url;
      }
    });
    return size;
  } finally {
    URL.revokeObjectURL(url);
  }
}
