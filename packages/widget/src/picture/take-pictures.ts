// The two pictures saved with a comment (design.md 7.4), cut from one copy of the screen:
// - the close-up: the picked element (or area, or words) plus 16 px around it;
// - the screen: the whole window, the picked part outlined, saved only when asked for.
// Both are WebP at quality 0.8, at most 1600 px wide (PICTURE_MAX_WIDTH), as measured in the
// pictures spike (D-029).
import type { PictureKind } from "@pinpointjs/shared";
import { PICTURE_MAX_BYTES, PICTURE_MAX_HEIGHT, PICTURE_MAX_WIDTH } from "@pinpointjs/shared/limits";
import { captureScreen, screenDensity } from "./capture-screen";
import { watchChanges } from "./watch-changes";

export const CLOSE_UP_PADDING = 16;
const QUALITY = 0.8;
const OUTLINE = "#e4572e";

export type ScreenBox = { x: number; y: number; w: number; h: number }; // on the screen, in CSS pixels

// The part of the window the screen shows (the visual viewport), in the page's CSS pixels. On a
// desktop it is the whole window. On a phone or tablet, a page made for a wider screen is shown
// zoomed out, and the reviewer may zoom in: the whole-screen picture is this part, so it shows what
// the reviewer saw (D-063).
export function visibleArea(win: Window): { x: number; y: number; width: number; height: number } {
  const vv = win.visualViewport;
  if (!vv || !(vv.width > 0) || !(vv.height > 0)) return { x: 0, y: 0, width: win.innerWidth, height: win.innerHeight };
  return { x: Math.max(0, vv.offsetLeft), y: Math.max(0, vv.offsetTop), width: vv.width, height: vv.height };
}
// `mixed`: the page changed on the screen while it was copied, twice running, so parts of the
// picture may be from just before or just after (D-063).
export type Picture = { kind: PictureKind; blob: Blob; width: number; height: number; mixed: boolean };

const blobOf = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", quality));

// Draws part of the copy (in CSS pixels) onto a new canvas no wider than the limit.
function cut(doc: Document, source: HTMLCanvasElement, dpr: number, box: ScreenBox): { canvas: HTMLCanvasElement; k: number } {
  const k = Math.min(1, PICTURE_MAX_WIDTH / (box.w * dpr), PICTURE_MAX_HEIGHT / (box.h * dpr));
  const canvas = doc.createElement("canvas");
  canvas.width = Math.max(1, Math.round(box.w * dpr * k));
  canvas.height = Math.max(1, Math.round(box.h * dpr * k));
  canvas.getContext("2d")!.drawImage(source, box.x * dpr, box.y * dpr, box.w * dpr, box.h * dpr, 0, 0, canvas.width, canvas.height);
  return { canvas, k };
}

// The part of a box that is on the screen, or null when none of it is.
export function visiblePart(box: ScreenBox, width: number, height: number): ScreenBox | null {
  const x = Math.max(0, box.x);
  const y = Math.max(0, box.y);
  const w = Math.min(width, box.x + box.w) - x;
  const h = Math.min(height, box.y + box.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

async function encode(kind: PictureKind, canvas: HTMLCanvasElement, mixed: boolean): Promise<Picture | null> {
  // A picture over the size limit is tried again at lower quality, then left out.
  for (const quality of [QUALITY, 0.6, 0.4]) {
    const blob = await blobOf(canvas, quality);
    if (!blob || blob.type !== "image/webp") return null; // a browser that cannot make WebP
    if (blob.size <= PICTURE_MAX_BYTES) return { kind, blob, width: canvas.width, height: canvas.height, mixed };
  }
  return null;
}

// One copy of the screen. If the page changed on the screen while it was copied, it is copied again,
// once; a change during that copy too keeps the second copy, marked possibly mixed (D-063).
export const COPY_TRIES = 2;
export async function copyWhileStill(doc: Document, skip: (node: Node) => boolean): Promise<{ copy: HTMLCanvasElement; mixed: boolean; tries: number }> {
  for (let tries = 1; ; tries++) {
    const watch = watchChanges(doc, skip);
    const seen: { changed: boolean | null } = { changed: null };
    const copy = await captureScreen(doc, skip, { readDone: watch.readDone, copied: () => (seen.changed ??= watch.stop()) });
    const changed = seen.changed ?? watch.stop(); // the library did not report the end of the copy: count to now
    if (!changed || tries === COPY_TRIES) return { copy, mixed: changed, tries };
  }
}

export async function takePictures(doc: Document, target: ScreenBox, skip: (node: Node) => boolean): Promise<{ closeUp: Picture | null; screen: Picture | null }> {
  const win = doc.defaultView!;
  const dpr = screenDensity(win);
  const W = win.innerWidth;
  const H = win.innerHeight;
  const { copy, mixed } = await copyWhileStill(doc, skip);

  const shown = visiblePart(target, W, H);
  const padded = shown && visiblePart({ x: shown.x - CLOSE_UP_PADDING, y: shown.y - CLOSE_UP_PADDING, w: shown.w + 2 * CLOSE_UP_PADDING, h: shown.h + 2 * CLOSE_UP_PADDING }, W, H);
  const closeUp = padded ? await encode("close_up", cut(doc, copy, dpr, padded).canvas, mixed) : null;

  const seen = visibleArea(win);
  const whole = cut(doc, copy, dpr, { x: seen.x, y: seen.y, w: Math.min(seen.width, W - seen.x), h: Math.min(seen.height, H - seen.y) });
  if (shown) {
    const g = whole.canvas.getContext("2d")!;
    const s = dpr * whole.k;
    g.strokeStyle = OUTLINE;
    g.lineWidth = 3;
    g.strokeRect((shown.x - seen.x - 4) * s, (shown.y - seen.y - 4) * s, (shown.w + 8) * s, (shown.h + 8) * s);
  }
  const screen = await encode("screen", whole.canvas, mixed);
  return { closeUp, screen };
}
