// Passwords are kept only as argon2 hashes (rule 17.8). argon2id is the kind recommended for
// passwords: slow and memory-hungry on purpose, so guessing from a stolen copy costs a lot.
// `@node-rs/argon2` comes with the compiled code for each system, so nothing is built on install.
import { hash, verify } from "@node-rs/argon2";

// OWASP's starting point for argon2id: 19 MiB of memory, two passes, one lane.
const OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

// A hash made once, checked against when nobody has the email, so a wrong email takes as long as
// a wrong password and the answer's speed does not say who has an account.
let standIn: Promise<string> | null = null;

export async function checkPassword(storedHash: string | null, password: string): Promise<boolean> {
  if (storedHash === null) {
    standIn ??= hashPassword("pinpoint: nobody has this email");
    await verify(await standIn, password).catch(() => false);
    return false;
  }
  try {
    return await verify(storedHash, password);
  } catch {
    return false; // not an argon2 hash: nobody can sign in with it
  }
}
