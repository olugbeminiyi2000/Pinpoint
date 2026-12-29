// Requests from the widget signed in on an app's page (design.md 11.2, M3 step 5). The widget sends
// `Authorization: Bearer ppw_...`. The token is found by its SHA-256 and checked on every request:
// still on, not past its 30 days, its person able to sign in and still on its project, and the
// request coming from one of the project's own addresses (11.5), so a token copied to another site
// does nothing there. It acts as its person, with what they hold on the project today, never
// managing who may do what: the widget only reads the project and sends comments.
import { PERMISSIONS, WIDGET_TOKEN_PATTERN } from "@pinpointjs/shared";
import { EVERYTHING, keyHolds, type Held } from "../access/permissions";
import type { AccountRecord, Store } from "../store/store";
import { tokenHash } from "./tokens";

export type WidgetContext = { id: string; projectKey: string; person: AccountRecord; held: Held };

export type WidgetRead = { widget: WidgetContext } | { refused: string };

const SIGN_IN_AGAIN = "Sign in again from the Pinpoint button on the page.";

// Whether what came with `Authorization: Bearer` is a widget token rather than a key.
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
