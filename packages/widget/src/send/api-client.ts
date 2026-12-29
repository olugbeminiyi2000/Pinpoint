// Talking to the Pinpoint server (design.md 9). The answers are checked by hand for the fields
// the widget uses, so a server and widget that disagree fail with a plain message, not a broken
// screen. The shared zod schemas are not used here: they would add about 440 KB to the widget
// (D-047); the server checks everything it is sent against them.
import type { Comment, EnvironmentName, NewComment, Permission, Pin, PictureKind, ProjectSettings, ThreadEvent, UploadTicket } from "@pinpointjs/shared";
import type { ActionName } from "@pinpointjs/shared/rules";
import type { Picture } from "../picture/take-pictures";

// Why a request failed. `retry`: worth trying again later (no network, the server busy or down);
// otherwise the server refused it, and trying again would get the same answer.
export class SendError extends Error {
  constructor(
    message: string,
    readonly retry: boolean,
    // The server wants the widget signed in (a team server, 11.2). Worth trying again once signed
    // in, so a comment being sent waits for that rather than being lost.
    readonly signedOut = false,
    // The server's own word for the refusal, such as "daily_limit" or "no_space" (9.5).
    readonly code: string | null = null,
  ) {
    super(message);
  }
}

const SIGNED_OUT = new Set(["signed_out", "widget_signed_out"]);

const NO_SERVER = "Pinpoint can't connect right now.";

// A request that never arrived: the server down, or the server up but the page's address not among
// the project's, which the browser hides behind the same failure. A request the page cannot read
// (no-cors) still reaches a running server, so it tells the two apart (D-191). Still worth trying
// again: once the address is added, the next try goes through.
async function notArrived(url: string): Promise<SendError> {
  try {
    await fetch(`${url.slice(0, url.indexOf("/api/"))}/health`, { mode: "no-cors" });
  } catch {
    return new SendError(NO_SERVER, true);
  }
  return new SendError(`Pinpoint isn't set up for this address (${location.origin}). Add it in Pinpoint's inbox, in the project's Settings, under Where the app runs.`, true);
}

type Body = Record<string, unknown>;
const isBody = (value: unknown): value is Body => typeof value === "object" && value !== null && !Array.isArray(value);

async function call(url: string, init: RequestInit): Promise<Body> {
  let answer: Response;
  try {
    answer = await fetch(url, init);
  } catch {
    throw await notArrived(url);
  }
  if (answer.status === 204) return {};
  const body: unknown = await answer.json().catch(() => null);
  if (answer.ok && isBody(body)) return body;
  const error = isBody(body) && isBody(body.error) ? body.error : null;
  if (answer.status === 401 && error && SIGNED_OUT.has(String(error.code))) {
    throw new SendError(error.code === "signed_out" ? "Sign in to leave comments on this app." : String(error.message), true, true);
  }
  if (!answer.ok) {
    const message = error && typeof error.message === "string" ? error.message : "Pinpoint had a problem saving this.";
    const code = error && typeof error.code === "string" ? error.code : null;
    // Today's comments used up (9.5) is not worth trying again until tomorrow.
    const retry = answer.status >= 500 || answer.status === 408 || (answer.status === 429 && code !== "daily_limit");
    throw new SendError(message, retry, false, code);
  }
  throw notUnderstood();
}

// A comment as the pins' panel reads it: its thread must be a list; Open in app also reads where it
// was made and the steps that led there.
function fullComment(body: Body): PinComment {
  if (!isList(body.thread) || !isBody(body.author) || !isList(body.steps) || !isBody(body.anchor) || !isBody(body.page) || typeof body.page.url !== "string") throw notUnderstood();
  return has<PinComment>(body, { number: "string", status: "string", kind: "string", text: "string", created_at: "string" });
}

const notUnderstood = () => new SendError("Pinpoint needs updating. Please reload the page.", false);

// The fields the widget reads must be there, with the right kind of value.
function has<T>(body: Body, fields: Record<string, "string" | "number">): T {
  for (const [name, kind] of Object.entries(fields)) if (typeof body[name] !== kind) throw notUnderstood();
  return body as T;
}

// What the pins' panel reads of one comment (6.6, D-157).
export type PinComment = Pick<Comment, "number" | "kind" | "status" | "title" | "text" | "author" | "claimed_by" | "passed_to" | "commit" | "created_at" | "anchor" | "steps" | "page"> & { thread: ThreadEvent[] };
export type PassTarget = { id: string; name: string };
export type Look = { theme: "computer" | "light" | "dark"; accent: string | null; colours: Record<string, string> | null };
export type Access = { permissions: Permission[]; extrasMost: number; look: Look | null };
// A link or an image added in the new-comment box (D-169), sent after the comment as its pictures are.
export type NewExtra = { kind: "link"; url: string; label: string | null } | { kind: "image"; blob: Blob; width: number; height: number; name: string };

const isList = (value: unknown): value is Body[] => Array.isArray(value) && value.every(isBody);

export type ApiClient = {
  project(): Promise<ProjectSettings>;
  // The pins (6.6, D-157): what the person holds on the project, the page's comments, one in full,
  // what can be done to it, and where its close-up can be seen.
  permissions(): Promise<Permission[]>;
  // What the new-comment box may offer (D-169): the person's permissions and the most links and
  // images a comment takes.
  // And the person's appearance (D-180): their light or dark, colour, and its style variables.
  access(): Promise<Access>;
  saveAppearance(theme: Look["theme"], accent: string | null): Promise<void>;
  pins(environment: EnvironmentName, page: string): Promise<{ items: Pin[]; more: boolean }>;
  comment(number: string): Promise<PinComment>;
  act(number: string, action: ActionName, words: { text?: string; commit?: string; note?: string; to?: string }): Promise<PinComment>;
  reply(number: string, text: string): Promise<PinComment>;
  passTargets(): Promise<PassTarget[]>;
  pictureAddress(id: string): Promise<string>;
  createComment(comment: NewComment): Promise<Comment>;
  uploadPicture(commentNumber: string, picture: Picture): Promise<void>;
  addExtra(commentNumber: string, extra: NewExtra): Promise<void>;
  signOut(): Promise<void>;
};

// `token`: the widget's sign-in on a team server (11.2), read at each call so a new one counts at
// once; null on a local server, which needs none.
export function apiClient(server: string, projectKey: string, token: () => string | null = () => null): ApiClient {
  const signedIn = (init: RequestInit = {}): RequestInit => {
    const kept = token();
    return kept ? { ...init, headers: { ...(init.headers as Record<string, string> | undefined), authorization: `Bearer ${kept}` } } : init;
  };
  const json = (body: unknown): RequestInit => signedIn({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const projectUrl = `${server}/api/projects/${encodeURIComponent(projectKey)}`;
  const readAccess = async () => {
    const body = await call(`${projectUrl}/access`, signedIn());
    if (!Array.isArray(body.permissions)) throw notUnderstood();
    const a = isBody(body.appearance) ? body.appearance : null;
    const look: Look | null =
      a && (a.theme === "computer" || a.theme === "light" || a.theme === "dark") ? { theme: a.theme, accent: typeof a.accent === "string" ? a.accent : null, colours: isBody(body.colours) ? (body.colours as Record<string, string>) : null } : null;
    return { permissions: body.permissions.filter((p): p is Permission => typeof p === "string"), extrasMost: typeof body.extras_most === "number" ? body.extras_most : 0, look };
  };
  return {
    project: async () => has<ProjectSettings>(await call(projectUrl, signedIn()), { key: "string", comment_max_chars: "number" }),
    permissions: async () => (await readAccess()).permissions,
    access: readAccess,
    pins: async (environment, page) => {
      const body = await call(`${projectUrl}/pins?${new URLSearchParams({ env: environment, page })}`, signedIn());
      if (!isList(body.items)) throw notUnderstood();
      const items = body.items.map((pin) => {
        if (!isBody(pin.anchor) || !isBody(pin.mine) || !isBody(pin.author)) throw notUnderstood();
        return has<Pin>(pin, { number: "string", status: "string", kind: "string", text: "string", created_at: "string" });
      });
      return { items, more: body.more === true };
    },
    comment: async (number) => fullComment(await call(`${server}/api/comments/${encodeURIComponent(number)}`, signedIn())),
    act: async (number, action, words) => {
      const at = `${server}/api/comments/${encodeURIComponent(number)}`;
      if (action === "fix") return fullComment(await call(`${at}/fix`, json({ commit: words.commit, note: words.note })));
      if (action === "pass") return fullComment(await call(`${at}/pass`, json({ to: words.to, note: words.note })));
      return fullComment(await call(`${at}/status`, json(words.text === undefined ? { action } : { action, text: words.text })));
    },
    reply: async (number, text) => fullComment(await call(`${server}/api/comments/${encodeURIComponent(number)}/replies`, json({ text }))),
    passTargets: async () => {
      const body = await call(`${projectUrl}/pass-to`, signedIn());
      if (!isList(body.items)) throw notUnderstood();
      return body.items.map((t) => has<PassTarget>(t, { id: "string", name: "string" }));
    },
    pictureAddress: async (id) => has<{ url: string }>(await call(`${server}/api/files/${encodeURIComponent(id)}`, signedIn()), { url: "string" }).url,
    createComment: async (comment) => has<Comment>(await call(`${projectUrl}/comments`, json(comment)), { number: "string" }),
    saveAppearance: async (theme, accent) => {
      await call(`${projectUrl}/appearance`, signedIn({ method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ theme, accent }) }));
    },
    signOut: async () => {
      await call(`${projectUrl}/widget-token`, signedIn({ method: "DELETE" }));
    },
    // Two steps (9.4): ask for an upload address, then send the bytes to it.
    uploadPicture: async (commentNumber, picture) => {
      const kind: PictureKind = picture.kind;
      const ticket = has<UploadTicket>(
        await call(`${server}/api/uploads`, json({ comment: commentNumber, kind, width: picture.width, height: picture.height, bytes: picture.blob.size, mixed: picture.mixed, content_type: "image/webp" })),
        { upload_url: "string" },
      );
      await call(ticket.upload_url, { method: "PUT", headers: { "content-type": "image/webp" }, body: picture.blob });
    },
    // A link in one step; an image in two, as a picture is (D-156).
    addExtra: async (commentNumber, extra) => {
      const at = `${server}/api/comments/${encodeURIComponent(commentNumber)}`;
      if (extra.kind === "link") {
        await call(`${at}/links`, json({ url: extra.url, label: extra.label }));
        return;
      }
      const ticket = has<UploadTicket>(await call(`${at}/images`, json({ width: extra.width, height: extra.height, bytes: extra.blob.size, content_type: "image/webp" })), { upload_url: "string" });
      await call(ticket.upload_url, { method: "PUT", headers: { "content-type": "image/webp" }, body: extra.blob });
    },
  };
}
