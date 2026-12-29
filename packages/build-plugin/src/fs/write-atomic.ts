import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

// Writes a file so that nobody ever reads half of it (D-015): the text goes to a temporary file
// with a name of its own, which is then renamed onto the target. A reader sees the old file,
// no file, or the whole new one. Several processes may write the same target at once; each
// rename is whole, so the target always holds one complete copy.
//
// `keepExisting` is for files whose name says what is in them, such as a cache entry named by
// its key: any copy already there is as good as this one, so it is kept. On Windows a file
// being replaced or read cannot be replaced at that moment, and eight processes writing one
// entry at once outlasted the retries (D-042); with `keepExisting` a writer that finds a copy
// there, before or after trying, simply stops.

export const TEMP_SUFFIX = ".tmp";

// On Windows a virus scanner or the search indexer can hold a brand-new file for a moment, and
// a file being read cannot be replaced. These codes mean "busy, try again".
const BUSY_CODES = new Set(["EPERM", "EBUSY", "EACCES"]);
const MAX_TRIES = 20;

const pause = new Int32Array(new SharedArrayBuffer(4));
function waitMs(ms: number): void {
  Atomics.wait(pause, 0, 0, ms);
}

// The temporary name starts with "." and ends in ".tmp", so readers can pass over it.
export function tempNameFor(target: string): string {
  return path.join(path.dirname(target), `.${path.basename(target)}.${process.pid}.${crypto.randomBytes(4).toString("hex")}${TEMP_SUFFIX}`);
}

export function writeFileAtomic(target: string, text: string | Buffer, options: { keepExisting?: boolean } = {}): void {
  if (options.keepExisting && fs.existsSync(target)) return;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const temp = tempNameFor(target);
  fs.writeFileSync(temp, text);
  for (let tryNo = 1; ; tryNo++) {
    try {
      fs.renameSync(temp, target);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (options.keepExisting && fs.existsSync(target)) {
        fs.rmSync(temp, { force: true });
        return;
      }
      if (code === undefined || !BUSY_CODES.has(code) || tryNo >= MAX_TRIES) {
        fs.rmSync(temp, { force: true });
        throw err;
      }
      waitMs(Math.min(10 * tryNo, 200)); // about 2.5 s in all
    }
  }
}
