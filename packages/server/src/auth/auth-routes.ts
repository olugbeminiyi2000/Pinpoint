// Signing in (design.md 11, M3 step 1): the first Owner, sign-in and sign-out, choosing a new
// password from a one-time link, and finding who a request comes from. The inbox calls these; in
// local mode (design.md 15) there is no sign-in and only the state answers.
import {
  newPasswordSchema,
  setupSchema,
  signInSchema,
  type AuthState,
  type ResetLink,
  type SignedInPerson,
} from "@pinpointjs/shared";
import type { Context, Hono, MiddlewareHandler, Next } from "hono";
import type { Router } from "../access/guard";
import { bodyLimit } from "hono/body-limit";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { describeIssue, refuse } from "../api/api-error";
import type { AccountRecord, Store } from "../store/store";
import { ADDRESS_RULES, Attempts, EMAIL_RULES, waitWords } from "./attempts";
import { checkPassword, hashPassword } from "./passwords";
import type { SetupCode } from "./setup-code";
import { looksLikeToken, newToken, tokenHash } from "./tokens";

export const SESSION_COOKIE = "pinpoint_session";
export const SESSION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export type Mode = "local" | "team";

export type AuthDeps = {
  mode: Mode;
  store: Store;
  publicUrl: string;
  setupCode: SetupCode;
  // Who local mode's requests come from (design.md 15): they hold everything.
  localPerson: { id: string; name: string; email: string };
  // Where the address a request came from is read; the tests give their own.
  addressOf?: (c: Context) => string;
  now?: () => number;
};

// What a route handler can read once the request is known to be signed in.
export type AuthVariables = { person: AccountRecord };

export function personOut(account: Pick<AccountRecord, "id" | "name" | "email" | "owner">): SignedInPerson {
  return { id: account.id, name: account.name, email: account.email, owner: account.owner };
}

export function makeAuth(deps: AuthDeps) {
  const { mode, store, publicUrl, setupCode } = deps;
  const now = deps.now ?? Date.now;
  const byEmail = new Attempts(EMAIL_RULES, now);
  const byAddress = new Attempts(ADDRESS_RULES, now);
  const secure = publicUrl.startsWith("https://");
  const addressOf = deps.addressOf ?? (() => "unknown");

  const startSession = async (c: Context, personId: string) => {
    const token = newToken();
    await store.createSession(personId, tokenHash(token), new Date(now() + SESSION_DAYS * DAY_MS));
    // HttpOnly: no script, the app's or anyone's, can read it. SameSite=Lax: other sites' pages
    // cannot make the browser send it with their requests.
    setCookie(c, SESSION_COOKIE, token, { httpOnly: true, sameSite: "Lax", secure, path: "/", maxAge: SESSION_DAYS * 24 * 60 * 60 });
  };

  // The signed-in person of this request, or null.
  const signedIn = async (c: Context): Promise<AccountRecord | null> => {
    const token = getCookie(c, SESSION_COOKIE);
    if (!looksLikeToken(token)) return null;
    return store.findSession(tokenHash(token));
  };

  // A request that changes something and carries the session cookie must come from Pinpoint's own
  // pages. Browsers say which page a request comes from (Origin); another site's page can make the
  // browser send the cookie but cannot change what Origin says (a "cross-site request forgery").
  // A request that carries its own sign-in (a key or the widget's, `Authorization: Bearer`) is
  // decided by that alone, never by the cookie, and no other site's page can add that header
  // without the browser asking first (CORS), so it is not asked where it came from here.
  const sameSiteOnly: MiddlewareHandler = async (c, next) => {
    // So is a picture sent to its upload address: the signed, short-lived address is itself the
    // permission, and no other site's page can know it.
    const ownSignIn = /^Bearer\s/i.test(c.req.header("Authorization") ?? "") || (c.req.method === "PUT" && c.req.path.startsWith("/api/uploads/"));
    if (mode === "team" && !ownSignIn && !["GET", "HEAD", "OPTIONS"].includes(c.req.method)) {
      const origin = c.req.header("Origin");
      const carriesSession = getCookie(c, SESSION_COOKIE) !== undefined;
      if (origin !== undefined && (carriesSession || c.req.path.startsWith("/api/auth/")) && !isOwnOrigin(origin, c.req.header("Host"), publicUrl)) {
        return refuse(c, 403, "wrong_site", "This request came from another site's page, so it was not carried out.");
      }
    }
    await next();
  };

  const small = bodyLimit({ maxSize: 16 * 1024, onError: (c) => refuse(c, 413, "too_large", "The request is too large.") });

  const slowedRefusal = (c: Context, waitSeconds: number) => {
    c.header("Retry-After", String(waitSeconds));
    return refuse(c, 429, "slowed", `Too many wrong tries. Wait ${waitWords(waitSeconds)}, then try again.`);
  };

  // Anyone may try: these are the way in.
  const OPEN = { open: "signing in" } as const;

  function routes<E extends { Variables: AuthVariables }>(app: Hono<E>, route: Router<E>) {
    route.get("/api/auth/state", OPEN, async (c) => {
      const person = mode === "local" ? { ...deps.localPerson, owner: true } : await signedIn(c).then((p) => (p ? personOut(p) : null));
      const state: AuthState = {
        mode,
        person,
        needs_setup: mode === "team" && setupCode.waiting && !(await store.hasOwner()),
        // Theirs (D-180), so the inbox draws in their light or dark and colour from the start.
        ...(person ? { appearance: await store.appearanceOf(person.id) } : {}),
      };
      c.header("Cache-Control", "no-store");
      return c.json(state);
    });

    // Every route below is for team mode.
    app.use("/api/auth/*", async (c, next) => {
      if (mode === "local") return refuse(c, 404, "local_mode", "This server runs in local mode, without sign-in.");
      await next();
    });

    // The first Owner (11.6).
    route.post("/api/auth/setup", OPEN, small, async (c) => {
      const address = addressOf(c);
      const slowed = byAddress.check(`setup:${address}`);
      if (slowed) return slowedRefusal(c, slowed.waitSeconds);
      if (!setupCode.waiting || (await store.hasOwner())) {
        setupCode.used();
        return refuse(c, 409, "set_up", "This server is already set up. Sign in instead.");
      }
      const parsed = setupSchema.safeParse(await jsonBody(c));
      if (!parsed.success) return refuse(c, 400, "invalid", `Not set up yet. ${describeIssue(parsed.error)}.`);
      if (!setupCode.matches(parsed.data.code)) {
        byAddress.failed(`setup:${address}`);
        return refuse(c, 400, "wrong_code", "That setup code is not the one in the server's log. The server prints it each time it starts while nobody is set up.");
      }
      const made = await store.createFirstOwner({ email: parsed.data.email, name: parsed.data.name, passwordHash: await hashPassword(parsed.data.password) });
      if ("refused" in made) {
        if (made.refused === "owner_exists") {
          setupCode.used();
          return refuse(c, 409, "set_up", "This server is already set up. Sign in instead.");
        }
        return refuse(c, 409, "email_taken", "Someone with this email can already sign in. Use another email.");
      }
      setupCode.used();
      byAddress.cleared(`setup:${address}`);
      await startSession(c, made.person.id);
      return c.json(personOut(made.person), 201);
    });

    route.post("/api/auth/sign-in", OPEN, small, async (c) => {
      const parsed = signInSchema.safeParse(await jsonBody(c));
      if (!parsed.success) return refuse(c, 400, "invalid", `Not signed in. ${describeIssue(parsed.error)}.`);
      const { email, password } = parsed.data;
      const address = addressOf(c);
      const slowed = byEmail.check(email) ?? byAddress.check(address);
      if (slowed) return slowedRefusal(c, slowed.waitSeconds);
      const account = await store.findAccount(email);
      const right = await checkPassword(account?.passwordHash ?? null, password);
      if (!account || !right || account.disabled) {
        byEmail.failed(email);
        byAddress.failed(address);
        // The same words whether the email or the password was wrong: the answer does not say who
        // has an account.
        return refuse(c, 401, "wrong_password", "The email or password is not right.");
      }
      byEmail.cleared(email);
      await startSession(c, account.id);
      return c.json(personOut(account));
    });

    route.post("/api/auth/sign-out", OPEN, async (c) => {
      const token = getCookie(c, SESSION_COOKIE);
      if (looksLikeToken(token)) await store.deleteSession(tokenHash(token));
      deleteCookie(c, SESSION_COOKIE, { path: "/", secure, httpOnly: true, sameSite: "Lax" });
      return c.body(null, 204);
    });

    // A one-time link from `pinpoint-server reset-password` (11.6).
    route.get("/api/auth/reset/:token", OPEN, async (c) => {
      const token = c.req.param("token");
      const account = looksLikeToken(token) ? await store.findPasswordReset(tokenHash(token)) : null;
      if (!account) return refuse(c, 404, "link_used", "This link has been used or has expired. Ask whoever runs the server for a new one.");
      const link: ResetLink = { name: account.name, email: account.email };
      return c.json(link);
    });

    route.post("/api/auth/reset/:token", OPEN, small, async (c) => {
      const token = c.req.param("token");
      const parsed = newPasswordSchema.safeParse(await jsonBody(c));
      if (!parsed.success) return refuse(c, 400, "invalid", `The password was not changed. ${describeIssue(parsed.error)}.`);
      const hashed = looksLikeToken(token) ? tokenHash(token) : null;
      const account = hashed ? await store.findPasswordReset(hashed) : null;
      if (!hashed || !account || !(await store.usePasswordReset(hashed, await hashPassword(parsed.data.password)))) {
        return refuse(c, 404, "link_used", "This link has been used or has expired. Ask whoever runs the server for a new one.");
      }
      byEmail.cleared(account.email);
      // Every other session was ended with the old password; this browser is signed in afresh.
      await startSession(c, account.id);
      return c.json(personOut(account));
    });
  }

  // Team mode: the request must be signed in. The person is kept for the route (`c.get("person")`).
  const requirePerson = async <E extends { Variables: AuthVariables }>(c: Context<E>, next: Next) => {
    if (mode === "local") return next();
    const person = await signedIn(c);
    if (!person) return refuse(c, 401, "signed_out", "Sign in to Pinpoint first.");
    c.set("person", person);
    await next();
  };

  return { routes, sameSiteOnly, requirePerson, signedIn, startSession };
}

async function jsonBody(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return undefined;
  }
}

// Pinpoint's own page: the address it is set up with, or the one the browser asked for (a server
// reached as 127.0.0.1 as well as localhost). Another site's page has neither.
export function isOwnOrigin(origin: string, host: string | undefined, publicUrl: string): boolean {
  if (origin === new URL(publicUrl).origin) return true;
  try {
    return host !== undefined && new URL(origin).host === host;
  } catch {
    return false;
  }
}
