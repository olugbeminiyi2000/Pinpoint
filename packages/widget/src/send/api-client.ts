import type { Comment, EnvironmentName, NewComment, Permission, Pin, PictureKind, ProjectSettings, ThreadEvent, UploadTicket } from "@pinpointjs/shared";
import type { ActionName } from "@pinpointjs/shared/rules";
import type { Picture } from "../picture/take-pictures";

export class SendError extends Error {
  constructor(
    message: string,
    readonly retry: boolean,
    readonly signedOut = false,
    readonly code: string | null = null,
  ) {
    super(message);
  }
}

const SIGNED_OUT = new Set(["signed_out", "widget_signed_out"]);

const NO_SERVER = "Pinpoint can't connect right now.";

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
    const retry = answer.status >= 500 || answer.status === 408 || (answer.status === 429 && code !== "daily_limit");
    throw new SendError(message, retry, false, code);
  }
  throw notUnderstood();
}

function fullComment(body: Body): PinComment {
  if (!isList(body.thread) || !isBody(body.author) || !isList(body.steps) || !isBody(body.anchor) || !isBody(body.page) || typeof body.page.url !== "string") throw notUnderstood();
  return has<PinComment>(body, { number: "string", status: "string", kind: "string", text: "string", created_at: "string" });
}

const notUnderstood = () => new SendError("Pinpoint needs updating. Please reload the page.", false);

function has<T>(body: Body, fields: Record<string, "string" | "number">): T {
  for (const [name, kind] of Object.entries(fields)) if (typeof body[name] !== kind) throw notUnderstood();
  return body as T;
}

export type PinComment = Pick<Comment, "number" | "kind" | "status" | "title" | "text" | "author" | "claimed_by" | "passed_to" | "commit" | "created_at" | "anchor" | "steps" | "page"> & { thread: ThreadEvent[] };
export type PassTarget = { id: string; name: string };
export type Look = { theme: "computer" | "light" | "dark"; accent: string | null; colours: Record<string, string> | null };
export type Access = { permissions: Permission[]; extrasMost: number; look: Look | null };
export type NewExtra = { kind: "link"; url: string; label: string | null } | { kind: "image"; blob: Blob; width: number; height: number; name: string };

const isList = (value: unknown): value is Body[] => Array.isArray(value) && value.every(isBody);

export type ApiClient = {
  project(): Promise<ProjectSettings>;
  permissions(): Promise<Permission[]>;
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
    uploadPicture: async (commentNumber, picture) => {
      const kind: PictureKind = picture.kind;
      const ticket = has<UploadTicket>(
        await call(`${server}/api/uploads`, json({ comment: commentNumber, kind, width: picture.width, height: picture.height, bytes: picture.blob.size, mixed: picture.mixed, content_type: "image/webp" })),
        { upload_url: "string" },
      );
      await call(ticket.upload_url, { method: "PUT", headers: { "content-type": "image/webp" }, body: picture.blob });
    },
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
