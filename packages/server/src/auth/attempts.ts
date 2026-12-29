// Slows sign-in down after a few wrong tries (design.md 21, M3 step 1). Counted twice: for the
// email, so one account cannot be guessed at from many places, and for the address the tries come
// from, so one place cannot try many accounts. After the free tries, each further wrong try must
// wait twice as long as the one before, up to 15 minutes. A right password clears the email's
// count. Kept in memory: one server process, and a restart only gives the free tries back.

export type Slowed = { waitSeconds: number };

type Count = { failures: number; until: number; last: number };

export type AttemptRules = { free: number; firstWaitMs: number; maxWaitMs: number; forgetAfterMs: number };

export const EMAIL_RULES: AttemptRules = { free: 5, firstWaitMs: 30_000, maxWaitMs: 15 * 60_000, forgetAfterMs: 60 * 60_000 };
// A team behind one office address shares it, so the address gets more free tries.
export const ADDRESS_RULES: AttemptRules = { free: 20, firstWaitMs: 30_000, maxWaitMs: 15 * 60_000, forgetAfterMs: 60 * 60_000 };

export class Attempts {
  private readonly counts = new Map<string, Count>();

  constructor(private readonly rules: AttemptRules, private readonly now: () => number = Date.now) {}

  // Null when a try may be made now; else how long to wait.
  check(key: string): Slowed | null {
    const count = this.fresh(key);
    if (!count || count.until <= this.now()) return null;
    return { waitSeconds: Math.ceil((count.until - this.now()) / 1000) };
  }

  failed(key: string): void {
    const count = this.fresh(key) ?? { failures: 0, until: 0, last: 0 };
    count.failures += 1;
    count.last = this.now();
    const over = count.failures - this.rules.free;
    if (over >= 0) count.until = this.now() + Math.min(this.rules.firstWaitMs * 2 ** over, this.rules.maxWaitMs);
    this.counts.set(key, count);
    if (this.counts.size > 10_000) this.sweep();
  }

  cleared(key: string): void {
    this.counts.delete(key);
  }

  // A count with no try for an hour is forgotten.
  private fresh(key: string): Count | undefined {
    const count = this.counts.get(key);
    if (count && this.now() - count.last > this.rules.forgetAfterMs && count.until <= this.now()) {
      this.counts.delete(key);
      return undefined;
    }
    return count;
  }

  private sweep(): void {
    for (const key of [...this.counts.keys()]) this.fresh(key);
  }
}

// "2 minutes", "45 seconds": for the refusal's message.
export function waitWords(seconds: number): string {
  if (seconds < 60) return `${seconds} second${seconds === 1 ? "" : "s"}`;
  const minutes = Math.ceil(seconds / 60);
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}
