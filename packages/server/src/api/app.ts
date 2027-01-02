import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import {
  appearanceSchema,
  newCommentSchema,
  commentListQuerySchema,
  type CommentListQuery,
  type CommentFacets,
  pageQuerySchema,
  PERMISSIONS,
  commitReportSchema,
  waitingQuerySchema,
  WAITING_SHOWN_MAX,
  EXTRA_IMAGE_MAX_BYTES,
  fixSchema,
  passSchema,
  pinsQuerySchema,
  newLinkSchema,
  newExtraImageSchema,
  formatBrief,
  hiddenFromAgents,
  isClearedForAgents,
  notClearedReason,
  summaryForAgents,
  replySchema,
  statusChangeSchema,
  projectKeySchema,
  uploadRequestSchema,
  type FileTicket,
  type Permission,
  type ProjectAccess,
  type ProjectSettings,
  type UploadTicket,
} from "@pinpointjs/shared";
import { appearanceVariables } from "@pinpointjs/shared/appearance";
import { PINS_MOST } from "@pinpointjs/shared/rules";
import { Hono, type Context, type MiddlewareHandler } from "hono";
import { makeRouter, type RouteRule } from "../access/guard";
import { EVERYTHING, LOCAL_AGENT, LOCAL_PERSON, whyNotAllowed, type ActorKind, type Held } from "../access/permissions";
import { makeAuth, type Mode } from "../auth/auth-routes";
import { keyOf, readKey } from "../auth/key-auth";
import { isWidgetToken, readWidgetToken } from "../auth/widget-auth";
import { SetupCode } from "../auth/setup-code";
import { inboxFile } from "./inbox-files";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { codeLocationOf } from "../comment/code-location";
import { moveFor, othersWork, planCommit, whyNot } from "../comment/status-rules";
import { isWebp, type PictureStorage } from "../pictures/picture-storage";
import { makeTicket, readTicket } from "../pictures/signed-ticket";
import { BadCursor, type Actor, type CommentFilter, type CommentRef, type PersonRecord, type Store } from "../store/store";
import type { Env } from "./app-env";
import { searchFilter, type SearchResult } from "../search/search-filter";
import { keyRoutes } from "./key-routes";
import { widgetRoutes } from "./widget-routes";
import { buildRoutes } from "./build-routes";
import { deployRoutes } from "./deploy-routes";
import { readCommits } from "../comment/read-commits";
import { commentsLeftToday, untilTomorrow } from "../limits/limits";
import { projectRoutes } from "./project-routes";
import { describeIssue, refuse } from "./api-error";
import { html } from "../saved/html";
import { savedCommentPage } from "../saved/saved-comment";
import { savedListPage } from "../saved/saved-list";

const ENVIRONMENT_ORDER = ["local", "demo", "production"] as const;
import { savedPage } from "../saved/saved-shell";

export type AppDeps = {
  mode?: Mode;
  setupCode?: SetupCode;
  inboxDir?: string;
  addressOf?: (c: Context) => string;
  now?: () => number;
  store: Store;
  pictures: PictureStorage;
  secret: Buffer;
  publicUrl: string;
  widgetDir: string;
  author: PersonRecord;
  agent: PersonRecord;
  agentsNeedClearing?: boolean;
};

export const ACTING_AS_HEADER = "X-Pinpoint-As";

type UploadData = { comment: string; commentId: string; project: string; kind: "close_up" | "screen"; width: number; height: number; bytes: number; mixed: boolean };
type ViewData = { picture: string };
type ExtraUploadData = { for: "extra"; comment: string; commentId: string; project: string; width: number; height: number; bytes: number; personId: string; keyId: string | null };
type ExtraViewData = { extra: string };

const JSON_LIMIT = 1024 * 1024;
const UPLOAD_LIMIT = 5 * 1024 * 1024;

const WIDGET_FILES: Record<string, string> = {
  "install.js": "text/javascript; charset=utf-8",
  "widget.js": "text/javascript; charset=utf-8",
  "fonts/inter.woff2": "font/woff2",
  "fonts/mono.woff2": "font/woff2",
};

async function jsonBody(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return undefined;
  }
}

type Rule = RouteRule<Env>;
export type PinpointApp = Hono<Env>;

const NO_COUNTS: CommentFacets = { total: 0, status: [], kind: [], environment: [], group: [], author: [], claimed: [], for_me: 0 };

function filterOf(query: CommentListQuery, me: string | null): CommentFilter {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { mine, since, until, q, for_me, ...rest } = query;
  return {
    ...rest,
    claimedBy: mine && me !== null ? me : undefined,
    me: me ?? undefined,
    forMe: for_me === true ? true : undefined,
    since: since === undefined ? undefined : new Date(since),
    until: until === undefined ? undefined : new Date(until),
  };
}

export function makeApp(deps: AppDeps): PinpointApp {
  const { store, pictures, secret, publicUrl, widgetDir, author, agent } = deps;
  const mode = deps.mode ?? "local";
  const needsClearing = deps.agentsNeedClearing ?? true;
  const app = new Hono<Env>();
  const auth = makeAuth({
    mode,
    store,
    publicUrl,
    setupCode: deps.setupCode ?? new SetupCode(null),
    localPerson: author,
    ...(deps.addressOf ? { addressOf: deps.addressOf } : {}),
    ...(deps.now ? { now: deps.now } : {}),
  });

  app.onError((error, c) => {
    if (error instanceof BadCursor) return refuse(c, 400, "invalid", error.message);
    console.error(error);
    return refuse(c, 500, "server_error", "Something went wrong on the Pinpoint server. The comment was not lost if the widget shows it waiting.");
  });
  app.notFound((c) => refuse(c, 404, "not_found", "There is nothing at this address."));

  app.use(
    "/api/*",
    cors({
      origin: async (origin) => ((await store.allowedOrigins()).includes(origin) ? origin : null),
      allowMethods: ["GET", "POST", "PUT", "DELETE"],
      allowHeaders: ["Content-Type", "Authorization"],
      maxAge: 600,
    }),
  );

  const keyIn = (c: Context<Env>) => (mode === "team" ? c.get("key") : undefined);
  const widgetIn = (c: Context<Env>) => (mode === "team" ? c.get("widget") : undefined);
  const kindOf = (c: Context<Env>): ActorKind => (mode === "local" ? (c.req.header(ACTING_AS_HEADER) === "agent" ? "agent" : "person") : keyIn(c) ? "agent" : "person");
  const actorOf = (c: Context<Env>): PersonRecord => (mode === "team" ? c.get("person") : kindOf(c) === "agent" ? agent : author);
  const actor = (c: Context<Env>): Actor => ({ personId: actorOf(c).id, keyId: keyIn(c)?.id ?? null });
  const isOwner = (c: Context<Env>): boolean => (mode === "local" ? kindOf(c) === "person" : !keyIn(c) && !widgetIn(c) && c.get("person").owner);
  const agentWaits = (c: Context<Env>): boolean => needsClearing && kindOf(c) === "agent";
  const waitingFor = async (c: Context<Env>, ref: CommentRef): Promise<boolean> => agentWaits(c) && !(await store.clearedAmong(ref.projectKey, [ref.number])).has(ref.number);

  const accessOn = async (c: Context<Env>, projectKey: string): Promise<{ role: string; held: Held }> => {
    if (mode === "local") return kindOf(c) === "agent" ? { role: "Agent", held: LOCAL_AGENT } : { role: "Owner", held: LOCAL_PERSON };
    const key = keyIn(c);
    if (key) return key.projectKey === projectKey ? { role: "Key", held: key.held } : { role: "", held: new Set() };
    const widget = widgetIn(c);
    if (widget) return widget.projectKey === projectKey ? { role: "Widget", held: widget.held } : { role: "", held: new Set() };
    const person = c.get("person");
    if (person.owner) return { role: "Owner", held: EVERYTHING };
    const member = await store.memberAccess(person.id, projectKey);
    return member ? { role: member.role, held: new Set(member.permissions) } : { role: "", held: new Set() };
  };

  const guard =
    (rule: Rule): MiddlewareHandler<Env> =>
    async (c, next) => {
      if ("open" in rule) return next();
      const key = keyIn(c);
      if (key && ("signedIn" in rule || "owner" in rule || rule.notByKey)) return refuse(c, 403, "not_for_keys", "A key cannot do this: it is for a person signed in to the inbox.");
      const widget = widgetIn(c);
      if (widget && ("signedIn" in rule || "owner" in rule || rule.notByKey)) return refuse(c, 403, "not_for_widget", "The widget cannot do this: it is done in the inbox.");
      if ("signedIn" in rule) return next();
      if ("owner" in rule) return isOwner(c) ? next() : refuse(c, 403, "not_allowed", "Only an Owner may do this.");
      const found = await rule.project(c);
      if (found instanceof Response) return found;
      const access = found === null ? null : await accessOn(c, found);
      if (!access || (!access.held.has("view") && !access.held.has(rule.needs))) {
        if (key && found !== key.projectKey) return refuse(c, 404, "not_found", `Nothing here for this key: it works on the project ${key.projectKey} only.`);
        if (widget && found !== widget.projectKey) return refuse(c, 404, "not_found", `Nothing here for this sign-in: it works on the project ${widget.projectKey} only.`);
        return rule.missing(c);
      }
      if (!access.held.has(rule.needs)) return refuse(c, 403, "not_allowed", whyNotAllowed(kindOf(c), rule.needs, (c.var.ref as CommentRef | undefined)?.number ?? null));
      c.set("held", access.held);
      c.set("role", access.role);
      return next();
    };
  const route = makeRouter(app, guard);

  const BY_KEY = {
    project: async (c: Context<Env>) => {
      const key = c.req.param("key") ?? "";
      const project = projectKeySchema.safeParse(key).success ? await store.findProject(key) : null;
      if (!project) return null;
      c.set("project", project);
      return project.key;
    },
    missing: (c: Context<Env>) => refuse(c, 404, "not_found", "There is no project with that key."),
  };
  const BY_NUMBER = {
    project: async (c: Context<Env>) => {
      const ref = await store.findCommentRef(c.req.param("number") ?? "");
      if (!ref) return null;
      c.set("ref", ref);
      return ref.projectKey;
    },
    missing: (c: Context<Env>) => refuse(c, 404, "not_found", "There is no comment with that number."),
  };

  route.get("/health", { open: "a check that the server is up" }, (c) => c.json({ ok: true }));

  app.use("*", auth.sameSiteOnly);
  auth.routes(app, route);
  app.use("/api/*", async (c, next) => {
    if (c.req.path === "/api/reviews/exchange" || c.req.path.startsWith("/api/auth/") || c.req.path.startsWith("/api/invites/") || (c.req.method === "PUT" && c.req.path.startsWith("/api/uploads/"))) return next();
    const text = mode === "team" ? keyOf(c.req.header("Authorization")) : null;
    if (text !== null && isWidgetToken(text)) {
      const read = await readWidgetToken(store, text, (deps.now ?? Date.now)(), c.req.header("Origin"));
      if ("refused" in read) return refuse(c, 401, "widget_signed_out", read.refused);
      c.set("widget", read.widget);
      c.set("person", read.widget.person);
      return next();
    }
    if (text !== null) {
      const read = await readKey(store, text, (deps.now ?? Date.now)());
      if ("refused" in read) return refuse(c, 401, "bad_key", read.refused);
      c.set("key", read.key);
      c.set("person", read.key.person);
      return next();
    }
    return auth.requirePerson(c, next);
  });

  const INBOX_FILES: Rule = { open: "the inbox's own files; its data comes from the API" };
  route.get("/", INBOX_FILES, (c) => c.redirect("/inbox", 302));
  route.get("/inbox", INBOX_FILES, (c) => serveInbox(c, ""));
  route.get("/inbox/*", INBOX_FILES, (c) => serveInbox(c, c.req.path.slice("/inbox/".length)));
  const serveInbox = async (c: Context, name: string) => {
    const file = await inboxFile(deps.inboxDir, name);
    if (!file) return refuse(c, 404, "not_found", "The inbox is not built. Run \"npm run build -w @pinpointjs/inbox\".");
    return c.body(new Uint8Array(file.bytes), 200, {
      "Content-Type": file.type,
      "Cache-Control": file.immutable ? "public, max-age=31536000, immutable" : "no-store",
      "Content-Security-Policy": INBOX_CSP,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    });
  };

  route.get("/widget/*", { open: "the widget's files, loaded by the apps' pages" }, async (c) => {
    const name = c.req.path.slice("/widget/".length);
    const type = WIDGET_FILES[name];
    if (!type) return refuse(c, 404, "not_found", "There is no widget file by that name.");
    let bytes: Buffer;
    try {
      bytes = await fs.readFile(path.join(widgetDir, ...name.split("/")));
    } catch {
      return refuse(c, 404, "not_found", "The widget is not built. Run \"npm run build -w @pinpointjs/widget\".");
    }
    return c.body(new Uint8Array(bytes), 200, {
      "Content-Type": type,
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "no-cache",
    });
  });

  route.get("/api/projects", { signedIn: true }, async (c) => {
    const viewer = mode === "team" ? { personId: c.get("person").id, owner: c.get("person").owner } : { personId: author.id, owner: true };
    const soleOwner = mode === "team" && viewer.owner && (await store.ownerCount()) === 1;
    return c.json({ items: await store.projectCards(viewer), sole_owner: soleOwner });
  });

  projectRoutes({ route, store, mode, publicUrl, byKey: BY_KEY, actorOf, isOwner, startSession: auth.startSession, signedIn: auth.signedIn });
  keyRoutes({ route, store, mode, byKey: BY_KEY, actorOf, isOwner, now: deps.now ?? Date.now });
  widgetRoutes({ route, store, mode, byKey: BY_KEY, actorOf, isOwner, now: deps.now ?? Date.now });
  buildRoutes({ route, store, byKey: BY_KEY });
  deployRoutes({ route, store, byKey: BY_KEY, actor });

  const commenterOf = (c: Context<Env>): Actor => (mode === "team" ? actor(c) : { personId: author.id, keyId: null });
  const clock = deps.now ?? Date.now;

  route.get("/api/projects/:key", { ...BY_KEY, needs: "view" }, async (c) => {
    const project = c.get("project");
    const settings: ProjectSettings = {
      key: project.key,
      name: project.name,
      comment_max_chars: project.comment_max_chars,
      comments_left_today: await commentsLeftToday(store, project, commenterOf(c).personId, clock()),
      shared_folders: project.shared_folders,
    };
    return c.json(settings);
  });

  route.get("/api/projects/:key/access", { ...BY_KEY, needs: "view" }, async (c) => {
    const held = c.get("held");
    const project = c.get("project");
    const space = held.has("settings") ? { used_bytes: await store.spaceUsed(project.id), limit_bytes: project.limits.space_limit_bytes } : null;
    const appearance = await store.appearanceOf(actorOf(c).id);
    const access: ProjectAccess = { project: { key: project.key, name: project.name, app_address: project.allowedOrigins[0] ?? "", app_addresses: project.allowedOrigins }, role: c.get("role"), permissions: PERMISSIONS.filter((p) => held.has(p)), space, extras_most: project.limits.extras_most, appearance, colours: appearanceVariables(appearance.accent, appearance.tint === true) };
    return c.json(access);
  });

  const saveAppearance = async (c: Context<Env>) => {
    if (keyIn(c)) return refuse(c, 403, "not_for_keys", "A key cannot do this: it is for a person.");
    const parsed = appearanceSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!parsed.success) return refuse(c, 400, "invalid", `The appearance was not saved. ${describeIssue(parsed.error)}.`);
    const next = { ...parsed.data, tint: parsed.data.tint ?? (await store.appearanceOf(actorOf(c).id)).tint === true };
    await store.saveAppearance(actorOf(c).id, next);
    return c.json(next);
  };
  const smallBody = bodyLimit({ maxSize: 1024, onError: (c) => refuse(c, 413, "too_large", "The request is too large.") });
  route.put("/api/me/appearance", { signedIn: true }, smallBody, saveAppearance);
  route.put("/api/projects/:key/appearance", { ...BY_KEY, needs: "view" }, smallBody, saveAppearance);

  route.get("/api/projects/:key/changes", { ...BY_KEY, needs: "people" }, async (c) => {
    const query = pageQuerySchema.safeParse(c.req.query());
    if (!query.success) return refuse(c, 400, "invalid", `The record cannot be read. ${describeIssue(query.error)}.`);
    return c.json(await store.listChanges(c.get("project").key, query.data));
  });

  route.get("/api/changes", { owner: true }, async (c) => {
    const query = pageQuerySchema.safeParse(c.req.query());
    if (!query.success) return refuse(c, 400, "invalid", `The record cannot be read. ${describeIssue(query.error)}.`);
    return c.json(await store.listChanges(null, query.data));
  });

  route.post("/api/projects/:key/comments", { ...BY_KEY, needs: "comment" }, bodyLimit({ maxSize: JSON_LIMIT, onError: (c) => refuse(c, 413, "too_large", "The comment is too large to send.") }), async (c) => {
    const project = c.get("project");
    const parsed = newCommentSchema.safeParse(await jsonBody(c));
    if (!parsed.success) return refuse(c, 400, "invalid", `The comment was not saved. ${describeIssue(parsed.error)}.`);
    if (parsed.data.text.length > project.comment_max_chars) {
      return refuse(c, 400, "too_long", `The comment was not saved. It is ${parsed.data.text.length} characters long; this project takes up to ${project.comment_max_chars}.`);
    }
    const forPerson = parsed.data.for_person ?? null;
    const tagged = [...new Set(parsed.data.tagged ?? [])];
    if ((forPerson !== null || tagged.length > 0) && !(await store.hasClientComment(project.id, parsed.data.client_id))) {
      if (!c.get("held").has("pass_on") || kindOf(c) === "agent") return refuse(c, 403, "not_allowed", "The comment was not saved: your role cannot tag people or say who a comment is for. Send it without them.");
      const me = actorOf(c).id;
      if (forPerson === me || (me !== null && tagged.includes(me))) return refuse(c, 400, "invalid", "The comment was not saved: you cannot tag yourself or make a comment for yourself.");
      const can = new Set((await store.passTargets(project.key)).map((t) => t.id));
      if ([forPerson, ...tagged].some((id) => id !== null && !can.has(id))) return refuse(c, 400, "invalid", `The comment was not saved: someone it tags cannot see ${project.key.toUpperCase()}.`);
    }
    const by = commenterOf(c);
    const most = project.limits.comments_per_day;
    if (most !== null && !(await store.hasClientComment(project.id, parsed.data.client_id))) {
      const now = clock();
      if ((await commentsLeftToday(store, project, by.personId, now)) === 0) {
        return refuse(c, 429, "daily_limit", `The comment was not saved. You have sent ${most} comments to ${project.key.toUpperCase()} today, the most it takes from one person in a day. You can send more ${untilTomorrow(now)}.`);
      }
    }
    const { comment, created } = await store.createComment({
      projectId: project.id,
      author: by,
      data: { ...parsed.data, for_person: forPerson, tagged },
      codeLocation: await codeLocationOf(parsed.data, project, store),
      clearedByAuthor: kindOf(c) === "person" && c.get("held").has("fix"),
    });
    return c.json(comment, created ? 201 : 200);
  });

  const searched = (key: string, filter: CommentFilter, line: string | undefined, me: string | null): Promise<SearchResult> =>
    line === undefined || line.trim() === "" ? Promise.resolve({ filter }) : searchFilter(store, key, filter, line, me);

  route.get("/api/projects/:key/comments", { ...BY_KEY, needs: "view" }, async (c) => {
    const key = c.get("project").key;
    const query = commentListQuerySchema.safeParse(c.req.query());
    if (!query.success) return refuse(c, 400, "invalid", `The list cannot be read. ${describeIssue(query.error)}.`);
    const me = actorOf(c).id;
    const found = await searched(key, filterOf(query.data, me), query.data.q, me);
    if ("refused" in found) return refuse(c, 400, "invalid", found.refused);
    if ("nothing" in found) return c.json({ items: [], next: null });
    const page = await store.listComments(key, found.filter);
    if (!agentWaits(c)) return c.json(page);
    const cleared = await store.clearedAmong(key, page.items.map((s) => s.number));
    return c.json({ ...page, items: page.items.map((s) => summaryForAgents(s, cleared.has(s.number))) });
  });

  route.get("/api/projects/:key/pins", { ...BY_KEY, needs: "view" }, async (c) => {
    const query = pinsQuerySchema.safeParse(c.req.query());
    if (!query.success) return refuse(c, 400, "invalid", `The pins cannot be read. ${describeIssue(query.error)}.`);
    const pins = await store.pinsOn(c.get("project").key, query.data.env, query.data.page, actorOf(c).id, PINS_MOST);
    if (!agentWaits(c)) return c.json(pins);
    const cleared = await store.clearedAmong(c.get("project").key, pins.items.map((p) => p.number));
    return c.json({ ...pins, items: pins.items.map((p) => summaryForAgents(p, cleared.has(p.number))) });
  });

  route.get("/api/projects/:key/comments/counts", { ...BY_KEY, needs: "view" }, async (c) => {
    const query = commentListQuerySchema.safeParse(c.req.query());
    if (!query.success) return refuse(c, 400, "invalid", `The counts cannot be read. ${describeIssue(query.error)}.`);
    const key = c.get("project").key;
    const me = actorOf(c).id;
    const found = await searched(key, filterOf(query.data, me), query.data.q, me);
    if ("refused" in found) return refuse(c, 400, "invalid", found.refused);
    return c.json("nothing" in found ? NO_COUNTS : await store.commentFacets(key, found.filter));
  });

  route.get("/api/comments/:number", { ...BY_NUMBER, needs: "view" }, async (c) => {
    const comment = await store.getComment(c.get("ref").number);
    if (!comment) return refuse(c, 404, "not_found", "There is no comment with that number.");
    return c.json(agentWaits(c) ? hiddenFromAgents(comment) : comment);
  });

  route.get("/api/comments/:number/brief", { ...BY_NUMBER, needs: "view" }, async (c) => {
    const comment = await store.getComment(c.get("ref").number);
    if (!comment) return refuse(c, 404, "not_found", "There is no comment with that number.");
    if (agentWaits(c) && !isClearedForAgents(comment)) return refuse(c, 403, "not_cleared", notClearedReason(comment.number));
    return c.body(formatBrief(comment), 200, { "Content-Type": "text/markdown; charset=utf-8" });
  });

  route.post("/api/comments/:number/clear", { ...BY_NUMBER, needs: "fix" }, async (c) => {
    const ref = c.get("ref");
    if (kindOf(c) === "agent") return refuse(c, 403, "not_allowed", `An agent may not clear ${ref.number}: a developer reads it first, then clears it in the inbox.`);
    await store.clearForAgents(ref.id, actor(c));
    return c.json(await store.getComment(ref.number));
  });

  const small = bodyLimit({ maxSize: 64 * 1024, onError: (c) => refuse(c, 413, "too_large", "The request is too large.") });

  route.post("/api/comments/:number/replies", { ...BY_NUMBER, needs: "reply" }, small, async (c) => {
    const ref = c.get("ref");
    if (await waitingFor(c, ref)) return refuse(c, 403, "not_cleared", notClearedReason(ref.number));
    const parsed = replySchema.safeParse(await jsonBody(c));
    if (!parsed.success) return refuse(c, 400, "invalid", `The reply was not saved. ${describeIssue(parsed.error)}.`);
    await store.addReply(ref.id, actor(c), parsed.data.text);
    return c.json(await store.getComment(ref.number), 201);
  });

  const move = async (c: Context<Env>, change: Parameters<typeof moveFor>[0]) => {
    const ref = c.get("ref");
    if (await waitingFor(c, ref)) return refuse(c, 403, "not_cleared", notClearedReason(ref.number));
    const held = c.get("held");
    const anyClaim = change.action === "unclaim" && held.has("release_any");
    const anyFix = held.has("release_any");
    const checking = change.action === "accept" || change.action === "reopen";
    const ownOnly = checking && !(held.has("accept") && held.has("release_any"));
    const needs: Permission = change.action === "unclaim" ? "claim" : checking ? (held.has("accept_own") ? "accept_own" : "accept") : change.action;
    if (!anyClaim && !held.has(needs)) return refuse(c, 403, "not_allowed", whyNotAllowed(kindOf(c), needs, ref.number));
    const plain = anyFix ? { ...moveFor(change), onlyHolder: false } : moveFor(change);
    const planned = anyClaim ? { ...plain, onlyClaimer: false } : ownOnly ? { ...plain, onlyAuthor: true } : plain;
    const refused = await store.moveComment(ref.id, actor(c), planned);
    if (refused) {
      if (planned.onlyKind && refused.kind !== planned.onlyKind) return refuse(c, 400, "wrong_kind", `${ref.number} is not a question, so it cannot be answered. Reply to it instead.`);
      const notTheirs = planned.from.includes(refused.status) && ((planned.onlyClaimer && !refused.claimedByActor) || (planned.onlyAuthor && !refused.authoredByActor) || (planned.onlyHolder && !refused.holdsIt));
      return refuse(c, notTheirs ? 403 : 409, notTheirs ? "forbidden" : "wrong_status", whyNot(change.action, ref.number, refused.status, planned));
    }
    return c.json(await store.getComment(ref.number));
  };

  route.post("/api/comments/:number/status", { ...BY_NUMBER, needs: "view" }, small, async (c) => {
    const parsed = statusChangeSchema.safeParse(await jsonBody(c));
    if (!parsed.success) return refuse(c, 400, "invalid", `The status was not changed. ${describeIssue(parsed.error)}.`);
    return move(c, parsed.data);
  });

  route.post("/api/comments/:number/fix", { ...BY_NUMBER, needs: "fix" }, small, async (c) => {
    const parsed = fixSchema.safeParse(await jsonBody(c));
    if (!parsed.success) return refuse(c, 400, "invalid", `The fix was not linked. ${describeIssue(parsed.error)}.`);
    return move(c, { action: "fix", ...parsed.data });
  });

  route.post("/api/comments/:number/pass", { ...BY_NUMBER, needs: "pass_on" }, small, async (c) => {
    const ref = c.get("ref");
    if (kindOf(c) === "agent") return refuse(c, 403, "not_allowed", `An agent may not pass ${ref.number} on: a person decides who works on what. Reply with your suggestion instead.`);
    const parsed = passSchema.safeParse(await jsonBody(c));
    if (!parsed.success) return refuse(c, 400, "invalid", `${ref.number} was not passed on. ${describeIssue(parsed.error)}.`);
    const { to, note } = parsed.data;
    if (to === actorOf(c).id) return refuse(c, 400, "invalid", `${ref.number} was not passed on: you cannot pass a comment to yourself.`);
    const targets = await store.passTargets(ref.projectKey);
    if (!targets.some((t) => t.id === to)) return refuse(c, 400, "invalid", `${ref.number} was not passed on: that person cannot see ${ref.projectKey.toUpperCase()}.`);
    const project = await store.findProject(ref.projectKey);
    const refused = await store.passComment(ref.id, actor(c), to, note, project?.limits.passes_most ?? null, c.get("held").has("release_any"));
    if (refused?.why === "held") return refuse(c, 403, "forbidden", othersWork(ref.number, "pass it on"));
    if (refused?.why === "closed") return refuse(c, 409, "wrong_status", `${ref.number} is ${refused.status === "accepted" ? "accepted" : "marked won't do"}, so it cannot be passed on. Reopen it first.`);
    if (refused?.why === "limit") return refuse(c, 409, "limit", `${ref.number} has been passed on ${refused.passes} times, the most ${ref.projectKey.toUpperCase()} allows. Claim it or reply instead.`);
    return c.json(await store.getComment(ref.number));
  });

  route.get("/api/projects/:key/pass-to", { ...BY_KEY, needs: "pass_on" }, async (c) => {
    const me = actorOf(c).id;
    return c.json({ items: (await store.passTargets(c.get("project").key)).filter((t) => t.id !== me) });
  });

  route.post("/api/projects/:key/commits", { ...BY_KEY, needs: "view" }, small, async (c) => {
    const parsed = commitReportSchema.safeParse(await jsonBody(c));
    if (!parsed.success) return refuse(c, 400, "invalid", `The commits were not read. ${describeIssue(parsed.error)}.`);
    const held = c.get("held");
    const may = { claim: held.has("claim"), fix: held.has("fix"), any: held.has("release_any") };
    const { links } = await readCommits(store, c.get("project"), actor(c), parsed.data.commits, (state, wantsFix) => planCommit(state, wantsFix, may));
    return c.json({ links });
  });

  route.post("/api/projects/:key/waiting-comments", { ...BY_KEY, needs: "view" }, small, async (c) => {
    const parsed = waitingQuerySchema.safeParse(await jsonBody(c));
    if (!parsed.success) return refuse(c, 400, "invalid", `The files were not read. ${describeIssue(parsed.error)}.`);
    const waiting = await store.waitingAt(c.get("project").id, [...new Set(parsed.data.files)], WAITING_SHOWN_MAX);
    if (!agentWaits(c)) return c.json(waiting);
    const cleared = await store.clearedAmong(c.get("project").key, waiting.comments.map((w) => w.number));
    return c.json({ ...waiting, comments: waiting.comments.map((w) => (cleared.has(w.number) ? w : { ...w, title: null })) });
  });

  const BY_UPLOAD = {
    project: async (c: Context<Env>) => {
      const parsed = uploadRequestSchema.safeParse(await jsonBody(c));
      if (!parsed.success) return refuse(c, 400, "invalid", `The picture cannot be sent. ${describeIssue(parsed.error)}.`);
      const ref = await store.findCommentRef(parsed.data.comment);
      if (!ref) return null;
      c.set("ref", ref);
      return ref.projectKey;
    },
    missing: (c: Context<Env>) => refuse(c, 404, "not_found", "There is no comment with that number."),
  };
  route.post("/api/uploads", { ...BY_UPLOAD, needs: "comment" }, bodyLimit({ maxSize: 16 * 1024, onError: (c) => refuse(c, 413, "too_large", "The request is too large.") }), async (c) => {
    const parsed = uploadRequestSchema.parse(await jsonBody(c));
    const ref = c.get("ref");
    if (parsed.kind === "screen") {
      const project = await store.findProject(ref.projectKey);
      if (project && (await store.spaceUsed(project.id)) + parsed.bytes > project.limits.space_limit_bytes) {
        await store.leaveOutScreen(ref.id);
        return refuse(c, 409, "no_space", `The whole-screen picture was not kept: ${ref.projectKey.toUpperCase()} has used all its space. The comment and its close-up are saved.`);
      }
    }
    const data: UploadData = {
      comment: ref.number,
      commentId: ref.id,
      project: ref.projectKey,
      kind: parsed.kind,
      width: parsed.width,
      height: parsed.height,
      bytes: parsed.bytes,
      mixed: parsed.mixed,
    };
    const { ticket, expiresAt } = makeTicket(secret, data);
    const answer: UploadTicket = { upload_url: `${publicUrl}/api/uploads/${ticket}`, expires_at: expiresAt.toISOString() };
    return c.json(answer, 201);
  });

  route.put("/api/uploads/:ticket", { open: "the signed, short-lived address is itself the permission" }, bodyLimit({ maxSize: UPLOAD_LIMIT, onError: (c) => refuse(c, 413, "too_large", "The picture is larger than the server takes.") }), async (c) => {
    const read = readTicket<UploadData>(secret, c.req.param("ticket") ?? "");
    if (!read.ok) {
      return read.reason === "expired"
        ? refuse(c, 410, "expired", "This upload address has expired. Ask for a new one.")
        : refuse(c, 403, "forbidden", "This is not an upload address this server gave out.");
    }
    const data = read.data;
    if ((data as unknown as { for?: string }).for !== undefined) return refuse(c, 403, "forbidden", "This is not an upload address for a picture.");
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    if (bytes.length !== data.bytes) return refuse(c, 400, "invalid", `The picture is ${bytes.length} bytes; ${data.bytes} were announced.`);
    if (!isWebp(bytes)) return refuse(c, 400, "invalid", "The picture is not a WebP image.");
    const id = crypto.randomUUID();
    const number = data.comment.slice(data.comment.lastIndexOf("-") + 1);
    const storageKey = `${data.project}/${number}/${id}.webp`;
    await pictures.save(storageKey, bytes);
    const { picture, created } = await store.addPicture({
      id,
      commentId: data.commentId,
      kind: data.kind,
      storageKey,
      width: data.width,
      height: data.height,
      bytes: data.bytes,
      mixed: data.mixed === true,
    });
    const { storageKey: _key, commentId: _comment, ...shown } = picture;
    void _key;
    void _comment;
    return c.json(shown, created ? 201 : 200);
  });

  const BY_PICTURE = {
    project: async (c: Context<Env>) => {
      const picture = await store.findPicture(c.req.param("id") ?? "");
      if (!picture) return null;
      c.set("picture", picture);
      return picture.projectKey;
    },
    missing: (c: Context<Env>) => refuse(c, 404, "not_found", "There is no picture with that id."),
  };
  route.get("/api/files/:id", { ...BY_PICTURE, needs: "view" }, async (c) => {
    const picture = c.get("picture");
    const { ticket, expiresAt } = makeTicket<ViewData>(secret, { picture: picture.id });
    const answer: FileTicket = { url: `${publicUrl}/files/${ticket}`, expires_at: expiresAt.toISOString() };
    return c.json(answer);
  });

  route.get("/files/:ticket", { open: "the signed, short-lived address is itself the permission" }, async (c) => {
    const read = readTicket<ViewData>(secret, c.req.param("ticket") ?? "");
    if (!read.ok) {
      return read.reason === "expired"
        ? refuse(c, 410, "expired", "This picture address has expired. Open the comment again.")
        : refuse(c, 403, "forbidden", "This is not a picture address this server gave out.");
    }
    const picture = await store.findPicture(read.data.picture);
    const bytes = picture ? await pictures.read(picture.storageKey) : null;
    if (!bytes) return refuse(c, 404, "not_found", "The picture is no longer kept.");
    return c.body(new Uint8Array(bytes), 200, { "Content-Type": "image/webp", "Cache-Control": "private, max-age=600" });
  });

  const extrasFull = (c: Context<Env>, number: string, count: number, projectKey: string) =>
    refuse(c, 409, "limit", count === 0 ? `${projectKey.toUpperCase()} does not take links or images on its comments.` : `${number} has ${count} links and images, the most ${projectKey.toUpperCase()} allows on one comment.`);

  route.post("/api/comments/:number/links", { ...BY_NUMBER, needs: "reply" }, small, async (c) => {
    const ref = c.get("ref");
    if (await waitingFor(c, ref)) return refuse(c, 403, "not_cleared", notClearedReason(ref.number));
    const parsed = newLinkSchema.safeParse(await jsonBody(c));
    if (!parsed.success) return refuse(c, 400, "invalid", `The link was not added. ${describeIssue(parsed.error)}.`);
    const project = await store.findProject(ref.projectKey);
    const most = project?.limits.extras_most ?? 0;
    const refused = await store.addLink(ref.id, actor(c), parsed.data.url, parsed.data.label, most);
    if (refused) return extrasFull(c, ref.number, refused.count, ref.projectKey);
    return c.json(await store.getComment(ref.number), 201);
  });

  route.post("/api/comments/:number/images", { ...BY_NUMBER, needs: "reply" }, small, async (c) => {
    const ref = c.get("ref");
    if (await waitingFor(c, ref)) return refuse(c, 403, "not_cleared", notClearedReason(ref.number));
    const parsed = newExtraImageSchema.safeParse(await jsonBody(c));
    if (!parsed.success) return refuse(c, 400, "invalid", `The image was not added. ${describeIssue(parsed.error)}.`);
    const project = await store.findProject(ref.projectKey);
    if (!project) return refuse(c, 404, "not_found", "There is no comment with that number.");
    const count = (await store.getComment(ref.number))?.extras.length ?? 0;
    if (count >= project.limits.extras_most) return extrasFull(c, ref.number, count, ref.projectKey);
    if ((await store.spaceUsed(project.id)) + parsed.data.bytes > project.limits.space_limit_bytes) {
      return refuse(c, 409, "no_space", `The image was not added: ${ref.projectKey.toUpperCase()} has used all its space. A link to where it already lives works instead.`);
    }
    const me = actor(c);
    const data: ExtraUploadData = { for: "extra", comment: ref.number, commentId: ref.id, project: ref.projectKey, width: parsed.data.width, height: parsed.data.height, bytes: parsed.data.bytes, personId: me.personId, keyId: me.keyId };
    const { ticket, expiresAt } = makeTicket(secret, data);
    const answer: UploadTicket = { upload_url: `${publicUrl}/api/uploads/extras/${ticket}`, expires_at: expiresAt.toISOString() };
    return c.json(answer, 201);
  });

  route.put("/api/uploads/extras/:ticket", { open: "the signed, short-lived address is itself the permission" }, bodyLimit({ maxSize: EXTRA_IMAGE_MAX_BYTES, onError: (c) => refuse(c, 413, "too_large", "The image is larger than the server takes.") }), async (c) => {
    const read = readTicket<ExtraUploadData>(secret, c.req.param("ticket") ?? "");
    if (!read.ok) {
      return read.reason === "expired"
        ? refuse(c, 410, "expired", "This upload address has expired. Add the image again.")
        : refuse(c, 403, "forbidden", "This is not an upload address this server gave out.");
    }
    const data = read.data;
    if (data.for !== "extra") return refuse(c, 403, "forbidden", "This is not an upload address for an image.");
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    if (bytes.length !== data.bytes) return refuse(c, 400, "invalid", `The image is ${bytes.length} bytes; ${data.bytes} were announced.`);
    if (!isWebp(bytes)) return refuse(c, 400, "invalid", "The image is not a WebP image.");
    const project = await store.findProject(data.project);
    if (!project) return refuse(c, 404, "not_found", "There is no comment with that number.");
    const id = crypto.randomUUID();
    const storageKey = `${data.project}/${data.comment.slice(data.comment.lastIndexOf("-") + 1)}/${id}.webp`;
    await pictures.save(storageKey, bytes);
    const refused = await store.addExtraImage({ id, commentId: data.commentId, actor: { personId: data.personId, keyId: data.keyId }, storageKey, width: data.width, height: data.height, bytes: data.bytes }, project.limits.extras_most);
    if (refused) {
      await pictures.remove(storageKey);
      return extrasFull(c, data.comment, refused.count, data.project);
    }
    return c.json(await store.getComment(data.comment), 201);
  });

  const BY_EXTRA = {
    project: async (c: Context<Env>) => {
      const extra = await store.findExtraImage(c.req.param("id") ?? "");
      if (!extra) return null;
      c.set("extra", extra);
      return extra.projectKey;
    },
    missing: (c: Context<Env>) => refuse(c, 404, "not_found", "There is no image with that id."),
  };
  route.get("/api/extras/:id", { ...BY_EXTRA, needs: "view" }, async (c) => {
    const { ticket, expiresAt } = makeTicket<ExtraViewData>(secret, { extra: c.get("extra").id });
    const answer: FileTicket = { url: `${publicUrl}/files/extras/${ticket}`, expires_at: expiresAt.toISOString() };
    return c.json(answer);
  });

  route.get("/files/extras/:ticket", { open: "the signed, short-lived address is itself the permission" }, async (c) => {
    const read = readTicket<ExtraViewData>(secret, c.req.param("ticket") ?? "");
    if (!read.ok) {
      return read.reason === "expired"
        ? refuse(c, 410, "expired", "This image address has expired. Open the comment again.")
        : refuse(c, 403, "forbidden", "This is not an image address this server gave out.");
    }
    const extra = typeof read.data.extra === "string" ? await store.findExtraImage(read.data.extra) : null;
    const bytes = extra ? await pictures.read(extra.storageKey) : null;
    if (!bytes) return refuse(c, 404, "not_found", "The image is no longer kept.");
    return c.body(new Uint8Array(bytes), 200, { "Content-Type": "image/webp", "Cache-Control": "private, max-age=600" });
  });

  const page = (c: Context, body: string, status: 200 | 404 = 200) =>
    c.html(body, status, {
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      "Cache-Control": "no-store",
    });
  const missing = (c: Context, what: string) =>
    page(c, savedPage("Not found", html`<strong>Saved comments</strong>`, html`<h1>Not found</h1><p class="soft">${what}</p>`), 404);
  const pictureUrl = (id: string) => `/files/${makeTicket<ViewData>(secret, { picture: id }).ticket}`;

  route.get("/favicon.ico", { open: "the tab icon browsers ask every server for" }, (c) => c.body(null, 204));

  app.use("/saved/*", async (c, next) => {
    if (mode === "local") return next();
    const person = await auth.signedIn(c);
    if (!person) return c.redirect(`/inbox/sign-in?next=${encodeURIComponent(c.req.path)}`, 302);
    c.set("person", person);
    return next();
  });

  const SAVED_PROJECT = {
    project: async (c: Context<Env>) => {
      const key = c.req.param("project") ?? "";
      const project = projectKeySchema.safeParse(key).success ? await store.findProject(key) : null;
      if (!project) return null;
      c.set("project", project);
      return project.key;
    },
    missing: (c: Context<Env>) => missing(c, "There is no project with that key."),
  };
  const SAVED_COMMENT = {
    project: async (c: Context<Env>) => {
      const ref = await store.findCommentRef(c.req.param("number") ?? "");
      if (!ref || ref.projectKey !== c.req.param("project")) return null;
      c.set("ref", ref);
      return ref.projectKey;
    },
    missing: (c: Context<Env>) => missing(c, "There is no comment with that number in this project."),
  };

  route.get("/saved/:project", { ...SAVED_PROJECT, needs: "view" }, async (c) => {
    const project = c.get("project");
    const key = project.key;
    const query = commentListQuerySchema.safeParse(c.req.query());
    if (!query.success) return missing(c, "That page of the list does not exist.");
    const counts = await store.environmentCounts(key);
    const shown = query.data.environment ?? ENVIRONMENT_ORDER.find((name) => counts.some((n) => n.environment === name)) ?? "local";
    let list;
    try {
      const found = await searched(key, { ...filterOf(query.data, null), environment: shown, limit: 50 }, query.data.q, null);
      if ("refused" in found) return missing(c, found.refused);
      list = "nothing" in found ? { items: [], next: null } : await store.listComments(key, found.filter);
      if (agentWaits(c)) {
        const cleared = await store.clearedAmong(key, list.items.map((s) => s.number));
        list = { ...list, items: list.items.map((s) => summaryForAgents(s, cleared.has(s.number))) };
      }
    } catch (error) {
      if (error instanceof BadCursor) return missing(c, "That page of the list does not exist.");
      throw error;
    }
    return page(c, savedListPage(project, list, !query.data.next, shown, counts));
  });

  route.get("/saved/:project/:number", { ...SAVED_COMMENT, needs: "view" }, async (c) => {
    const comment = await store.getComment(c.get("ref").number);
    if (!comment) return missing(c, "There is no comment with that number in this project.");
    const project = await store.findProject(comment.project);
    return page(c, savedCommentPage(agentWaits(c) ? hiddenFromAgents(comment) : comment, project?.name ?? comment.project, pictureUrl));
  });

  return app;
}

const INBOX_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
