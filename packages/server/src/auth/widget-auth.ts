import { PERMISSIONS, WIDGET_TOKEN_PATTERN } from "@pinpointjs/shared";
import { EVERYTHING, keyHolds, type Held } from "../access/permissions";
import type { AccountRecord, Store } from "../store/store";
import { tokenHash } from "./tokens";

export type WidgetContext = { id: string; projectKey: string; person: AccountRecord; held: Held };

export type WidgetRead = { widget: WidgetContext } | { refused: string };

const SIGN_IN_AGAIN = "Sign in again from the Pinpoint button on the page.";

export const isWidgetToken = (text: string) => text.startsWith("ppw_");

export async function readWidgetToken(store: Store, text: string, now: number, origin: string | undefined): Promise<WidgetRead> {
  if (!WIDGET_TOKEN_PATTERN.test(text)) return { refused: `This sign-in is not one Pinpoint made. ${SIGN_IN_AGAIN}` };
  const found = await store.findWidgetToken(tokenHash(text));
  if (!found || found.ended) return { refused: `You were signed out of Pinpoint on this page. ${SIGN_IN_AGAIN}` };
  if (found.expiresAt.getTime() <= now) return { refused: `Your Pinpoint sign-in on this page ran out. ${SIGN_IN_AGAIN}` };
  if (origin === undefined || !found.allowedOrigins.includes(origin)) return { refused: `This page is not one of ${found.projectKey}'s addresses, so Pinpoint does not take its sign-in here.` };
  if (found.person.disabled) return { refused: "This account can no longer sign in to Pinpoint." };
  const personHeld = found.person.owner ? EVERYTHING : found.member ? new Set(found.member.permissions) : null;
  if (!personHeld) return { refused: `You are no longer on ${found.projectKey}. Ask one of its Admins to invite you again.` };
  await store.widgetTokenUsed(found.id);
  return { widget: { id: found.id, projectKey: found.projectKey, person: found.person, held: keyHolds(PERMISSIONS, personHeld) } };
}
