// The one-time setup code (design.md 11.6). A fresh team server has no Owner, and may already be on
// the internet, so the setup page asks for a code the server prints in its own log at start: only
// whoever runs the server can read it. It lives in memory only, and is gone once the first Owner is
// made.
import crypto from "node:crypto";
import { sameText } from "./tokens";

// No 0/O, 1/I/L: the code is read from a log and typed by hand.
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function newSetupCode(): string {
  const bytes = crypto.randomBytes(12);
  const chars = [...bytes].map((b) => LETTERS[b % LETTERS.length]);
  return [0, 4, 8].map((at) => chars.slice(at, at + 4).join("")).join("-");
}

// Spaces, dashes and small letters typed by a person still match.
function plain(code: string): string {
  return code.replace(/[\s-]/g, "").toUpperCase();
}

export class SetupCode {
  constructor(private code: string | null) {}

  get waiting(): boolean {
    return this.code !== null;
  }

  matches(typed: string): boolean {
    return this.code !== null && sameText(plain(this.code), plain(typed));
  }

  used(): void {
    this.code = null;
  }
}
