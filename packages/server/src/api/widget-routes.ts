// The widget signed in on an app's page (design.md 11.2, 11.5, M3 step 5).
//
// - The sign-in window, an inbox page on this server, asks for a token for the person signed in,
//   one project, and the address of the app's page that opened it. The address must be one the
//   project lists; the window then sends the token to that address only (postMessage).
// - The widget sends it with each call; signing out of the widget ends it.
// - Those with `people` sign someone out of the widget on every page at once.
// Local mode has nobody to sign in: the widget needs no token there.
import { WIDGET_TOKEN_DAYS, WIDGET_TOKEN_PREFIX, widgetTokenInputSchema, type WidgetSignOut, type WidgetToken } from "@pinpointjs/shared";
import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { ProjectFrom, Router } from "../access/guard";
import { whyNotChange } from "../access/limits";
import { EVERYTHING } from "../access/permissions";
import type { Mode } from "../auth/auth-routes";
import { newToken, tokenHash } from "../auth/tokens";
import type { PersonRecord, Store } from "../store/store";
import { describeIssue, refuse } from "./api-error";
import type { Env } from "./app-env";

export type WidgetDeps = {
  route: Router<Env>;
  store: Store;
  mode: Mode;
  byKey: { project: ProjectFrom<Env>; missing: (c: Context<Env>) => Response };
  actorOf: (c: Context<Env>) => PersonRecord;
  isOwner: (c: Context<Env>) => boolean;
  now: () => number;
};

const DAY_MS = 24 * 60 * 60 * 1000;

async function jsonBody(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return undefined;
  }
}

const small = bodyLimit({ maxSize: 16 * 1024, onError: (c) => refuse(c, 413, "too_large", "The request is too large.") });

export function widgetRoutes({ route, store, mode, byKey, actorOf, isOwner, now }: WidgetDeps): void {
  const localOnly = (c: Context) => refuse(c, 409, "local_mode", "This server runs in local mode, without sign-in, so the widget needs no sign-in here.");

  // From the sign-in window: the person signed in to the inbox, for a project they are on.
  route.post("/api/widget-token", { signedIn: true }, small, async (c) => {
    if (mode === "local") return localOnly(c);
    const parsed = widgetTokenInputSchema.safeParse(await jsonBody(c));
    if (!parsed.success) return refuse(c, 400, "invalid", `No sign-in was made. ${describeIssue(parsed.error)}.`);
    const me = actorOf(c);
    const project = await store.findProject(parsed.data.project);
    const held = !project ? null : isOwner(c) ? EVERYTHING : new Set((await store.memberAccess(me.id, project.key))?.permissions ?? []);
    // Said the same whether or not the project exists, as everywhere (11.6).
    if (!project || !held?.has("view")) return refuse(c, 404, "not_found", "You are not on a project with that key, so Pinpoint cannot sign you in there.");
    const origin = parsed.data.origin;
    if (!project.allowedOrigins.includes(origin))
      return refuse(c, 403, "not_its_address", `${origin} is not one of the addresses ${project.name} runs at, so Pinpoint will not sign in there. An Admin can add it in the project's Settings.`);
    const token = WIDGET_TOKEN_PREFIX + newToken();
    const expiresAt = new Date(now() + WIDGET_TOKEN_DAYS * DAY_MS);
    await store.createWidgetToken({ projectKey: project.key, personId: me.id, origin, tokenHash: tokenHash(token), expiresAt });
    const made: WidgetToken = { token, expires_at: expiresAt.toISOString(), project: { key: project.key, name: project.name }, person: { name: me.name, email: me.email } };
    return c.json(made, 201);
  });

  // From the widget: "Sign out" ends the token it was sent with.
  route.delete("/api/projects/:key/widget-token", { ...byKey, needs: "view" }, async (c) => {
    const widget = c.get("widget");
    if (!widget) return refuse(c, 400, "not_widget", "This is the widget's own sign out: send it with the widget's sign-in.");
    await store.endWidgetToken(widget.id);
    return c.body(null, 204);
  });

  // From the People tab: sign someone out of the widget on every page of the project.
  route.delete("/api/projects/:key/people/:personId/widget", { ...byKey, needs: "people", notByKey: true }, async (c) => {
    if (mode === "local") return localOnly(c);
    // The same four limits as changing or removing them: an Admin does not sign out the Owner.
    const member = await store.member(c.get("project").key, c.req.param("personId") ?? "");
    if (!member) return refuse(c, 404, "not_found", "This person is not on the project.");
    const why = whyNotChange({ personId: actorOf(c).id, owner: isOwner(c), held: c.get("held") }, { personId: member.personId, role: member.role });
    if (why) return refuse(c, 403, "not_allowed", why);
    const ended = await store.endWidgetTokens(c.get("project").key, member.personId, actorOf(c).id);
    const out: WidgetSignOut = { ended };
    return c.json(out);
  });
}
