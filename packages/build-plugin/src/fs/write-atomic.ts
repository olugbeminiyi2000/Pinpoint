import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const TEMP_SUFFIX = ".tmp";

const BUSY_CODES = new Set(["EPERM", "EBUSY", "EACCES"]);
const MAX_TRIES = 20;

const pause = new Int32Array(new SharedArrayBuffer(4));
function waitMs(ms: number): void {
  Atomics.wait(pause, 0, 0, ms);
}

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
      waitMs(Math.min(10 * tryNo, 200));
    }
  }
}
