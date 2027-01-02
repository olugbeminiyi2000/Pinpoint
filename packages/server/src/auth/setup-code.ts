import crypto from "node:crypto";
import { sameText } from "./tokens";

const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function newSetupCode(): string {
  const bytes = crypto.randomBytes(12);
  const chars = [...bytes].map((b) => LETTERS[b % LETTERS.length]);
  return [0, 4, 8].map((at) => chars.slice(at, at + 4).join("")).join("-");
}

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
