// Getting back in (design.md 11.6). There is no email in v1, so whoever runs the server machine,
// who is trusted already, can make a one-time link to choose a new password, or make someone an
// Owner. Both work on the database directly, so the server need not be running. Both are recorded
// as done by the server machine (11.6).
import { emailSchema } from "@pinpointjs/shared";
import { newToken, tokenHash } from "../auth/tokens";
import type { Store } from "../store/store";

export const RESET_LINK_MINUTES = 60;

export type CommandResult = { ok: boolean; message: string };

export async function resetPassword(store: Store, publicUrl: string, email: string, now = Date.now()): Promise<CommandResult> {
  const parsed = emailSchema.safeParse(email);
  if (!parsed.success) return { ok: false, message: `"${email}" is not an email address.` };
  const account = await store.findAccount(parsed.data);
  if (!account) return { ok: false, message: `Nobody on this server has the email ${parsed.data}.` };
  if (account.disabled) return { ok: false, message: `${parsed.data} has been removed from this server, so they cannot sign in.` };
  const token = newToken();
  await store.createPasswordReset(account.id, tokenHash(token), new Date(now + RESET_LINK_MINUTES * 60_000), null);
  return {
    ok: true,
    message: [
      `A link for ${account.name} (${account.email}) to choose a new password:`,
      ``,
      `  ${publicUrl}/inbox/reset/${token}`,
      ``,
      `It works once, for ${RESET_LINK_MINUTES} minutes. Send it to them yourself; using it signs them out everywhere else.`,
    ].join("\n"),
  };
}

export async function makeOwner(store: Store, email: string): Promise<CommandResult> {
  const parsed = emailSchema.safeParse(email);
  if (!parsed.success) return { ok: false, message: `"${email}" is not an email address.` };
  const account = await store.findAccount(parsed.data);
  if (!account) return { ok: false, message: `Nobody on this server has the email ${parsed.data}. They need an account first.` };
  if (account.owner) return { ok: true, message: `${account.name} (${account.email}) is already an Owner.` };
  await store.makeOwner(parsed.data, null);
  return { ok: true, message: `${account.name} (${account.email}) is now an Owner: they hold every permission on every project.` };
}
