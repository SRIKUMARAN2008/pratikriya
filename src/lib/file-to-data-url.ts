/**
 * Reads a file as a data URL for sending to the server. Photos are first scaled
 * down and re-encoded as JPEG: a 6 MB phone photo becomes a few hundred KB, which
 * uploads in a fraction of the time and is read just as well by the AI.
 */

/** Longest side, in pixels, kept for photos. Enough for handwriting to stay legible. */
const MAX_SIDE = 2000;
const JPEG_QUALITY = 0.85;
/** Image types the browser can decode and that are worth re-encoding. */
const COMPRESSIBLE = new Set(["image/jpeg", "image/png", "image/webp", "image/bmp"]);

function readRaw(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("Couldn't read the file."));
    reader.readAsDataURL(file);
  });
}

/** Target size that fits within maxSide while keeping the aspect ratio. */
export function fitWithin(width: number, height: number, maxSide = MAX_SIDE) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

async function compressImage(file: File): Promise<Blob | null> {
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") return null;
  const bitmap = await createImageBitmap(file);
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    // JPEG has no transparency: paint white first so transparent PNGs don't turn black.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    return await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
    );
  } finally {
    bitmap.close();
  }
}

export async function fileToDataUrl(file: File): Promise<string> {
  if (COMPRESSIBLE.has(file.type)) {
    try {
      const smaller = await compressImage(file);
      if (smaller && smaller.size < file.size) return await readRaw(smaller);
    } catch {
      // Fall through and send the original.
    }
  }
  return readRaw(file);
}
