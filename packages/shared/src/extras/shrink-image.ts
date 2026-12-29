/// <reference lib="dom" />
// Shrinks an image chosen to add to a comment (D-156; the widget's new-comment box too, D-169) to WebP no longer than EXTRA_IMAGE_MAX_SIDE on
// its long side and no larger than EXTRA_IMAGE_MAX_BYTES, in the browser, before it is sent: smaller
// first by quality, then by size. What the browser cannot read is refused with plain words.
import { EXTRA_IMAGE_MAX_BYTES, EXTRA_IMAGE_MAX_SIDE } from "../limits";

export type Shrunk = { blob: Blob; width: number; height: number };

export class NotAnImage extends Error {}

const QUALITIES = [0.85, 0.7, 0.55];

export async function shrinkImage(file: Blob): Promise<Shrunk> {
  if (!file.type.startsWith("image/")) throw new NotAnImage("That file is not an image. Choose a PNG, JPEG, WebP or GIF picture.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new NotAnImage("That image could not be read. Choose a PNG, JPEG, WebP or GIF picture.");
  }
  try {
    let side = EXTRA_IMAGE_MAX_SIDE;
    for (let round = 0; round < 4; round++) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const drawing = canvas.getContext("2d");
      if (!drawing) throw new NotAnImage("This browser cannot shrink images. Add a link to the image instead.");
      drawing.drawImage(bitmap, 0, 0, width, height);
      for (const quality of QUALITIES) {
        const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/webp", quality));
        if (!blob || blob.type !== "image/webp") throw new NotAnImage("This browser cannot make WebP images. Add a link to the image instead.");
        if (blob.size <= EXTRA_IMAGE_MAX_BYTES) return { blob, width, height };
      }
      side = Math.round(side * 0.7);
    }
    throw new NotAnImage("That image stays too large even when shrunk. Add a link to where it lives instead.");
  } finally {
    bitmap.close();
  }
}
