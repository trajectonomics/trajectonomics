// The blurred picture a donation may carry (#1195). The picture is shrunk to a
// 48 px long edge, then drawn back up to at most 720 px, so no account number or
// name is legible even if the blur is inverted. The edge maths is pure and unit
// tested; the canvas work runs only in the browser.

/** The long edge the picture is crushed to before it is drawn back up. */
export const BLUR_LONG_EDGE = 48;

/** The most the output's long edge may be. */
export const OUTPUT_MAX_LONG_EDGE = 720;

/** The Worker's cap on the image part. */
export const IMAGE_MAX_BYTES = 512 * 1024;

/** The first JPEG quality; a picture over the cap is retried at the second. */
const FIRST_QUALITY = 0.7;
const RETRY_QUALITY = 0.5;

/** A long edge never grows past the original, and never falls below one pixel. */
function fitLongEdge(original: number, max: number): number {
  return Math.max(1, Math.min(Math.round(original), max));
}

/** The long edge of the crushed canvas. */
export function blurLongEdge(original: number): number {
  return fitLongEdge(original, BLUR_LONG_EDGE);
}

/** The long edge of the output canvas: min(720, the original). */
export function outputLongEdge(original: number): number {
  return fitLongEdge(original, OUTPUT_MAX_LONG_EDGE);
}

function scaledSize(width: number, height: number, longEdge: number): { width: number; height: number } {
  const original = Math.max(width, height);
  const scale = original === 0 ? 1 : longEdge / original;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("donation_image"));
    image.src = source;
  });
}

function encodeJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

/**
 * The preview's picture: the stored JPEG crushed to 48 px and drawn back up to
 * min(720, its original long edge), encoded at 0.7 and retried at 0.5 when it is
 * still over the Worker's cap. Null when it cannot get under the cap.
 */
export async function blurDonationImage(
  base64: string
): Promise<{ url: string; blob: Blob } | null> {
  const source = base64.startsWith("data:") ? base64 : `data:image/jpeg;base64,${base64}`;
  const image = await loadImage(source);
  const originalLongEdge = Math.max(image.naturalWidth, image.naturalHeight);

  const crushedSize = scaledSize(image.naturalWidth, image.naturalHeight, blurLongEdge(originalLongEdge));
  const crushed = document.createElement("canvas");
  crushed.width = crushedSize.width;
  crushed.height = crushedSize.height;
  const crushedContext = crushed.getContext("2d");
  if (crushedContext === null) return null;
  crushedContext.drawImage(image, 0, 0, crushed.width, crushed.height);

  const outputSize = scaledSize(image.naturalWidth, image.naturalHeight, outputLongEdge(originalLongEdge));
  const output = document.createElement("canvas");
  output.width = outputSize.width;
  output.height = outputSize.height;
  const outputContext = output.getContext("2d");
  if (outputContext === null) return null;
  outputContext.imageSmoothingEnabled = true;
  outputContext.imageSmoothingQuality = "high";
  outputContext.drawImage(crushed, 0, 0, output.width, output.height);

  let blob = await encodeJpeg(output, FIRST_QUALITY);
  if (blob === null) return null;
  if (blob.size > IMAGE_MAX_BYTES) blob = await encodeJpeg(output, RETRY_QUALITY);
  if (blob === null || blob.size > IMAGE_MAX_BYTES) return null;
  return { url: URL.createObjectURL(blob), blob };
}

/** The exact bytes of a blob, base64, for the command's image part. */
export async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunk = 0x8000;
  for (let start = 0; start < bytes.length; start += chunk) {
    const end = Math.min(start + chunk, bytes.length);
    for (let index = start; index < end; index += 1) {
      binary += String.fromCharCode(bytes[index]!);
    }
  }
  return btoa(binary);
}
