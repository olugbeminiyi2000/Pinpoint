// Keys (design.md 11.4, 11.6, M3 step 4): anyone on a project makes keys for their agents and CI,
// and turns their own off; those with `keys` see and turn off everyone's. A key's role is never one
// that manages, nor one that can do more than its maker. Its full text is shown once, now; the
// server keeps only its SHA-256. Keys are for people to make: a key cannot list or make keys.
import { KEY_PREFIX, keyInputSchema, type Key, type KeyMade, type Keys } from "@pinpointjs/shared";
import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { ProjectFrom, Router } from "../access/guard";
import { keyMayHave, whyNotKeyRole, type Changer } from "../access/limits";
import type { Mode } from "../auth/auth-routes";
import { newToken, tokenHash } from "../auth/tokens";
import type { KeyRecord, PersonRecord, Store } from "../store/store";
import { describeIssue, refuse } from "./api-error";
import type { Env } from "./app-env";

export type KeyDeps = {
  route: Router<Env>;
  store: Store;
  mode: Mode;
  byKey: { project: ProjectFrom<Env>; missing: (c: Context<Env>) => Response };
  actorOf: (c: Context<Env>) => PersonRecord;
  isOwner: (c: Context<Env>) => boolean;
  now: () => number;
};

const DAY_MS = 24 * 60 * 60 * 1000;
// How many characters of a key are kept to tell it apart: "ppk_" and four more.
const HINT_LENGTH = KEY_PREFIX.length + 4;

async function jsonBody(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return undefined;
  }
}

const small = bodyLimit({ maxSize: 16 * 1024, onError: (c) => refuse(c, 413, "too_large", "The request is too large.") });

export function keyRoutes({ route, store, mode, byKey, actorOf, isOwner, now }: KeyDeps): void {
  const changer = (c: Context<Env>): Changer => ({ personId: actorOf(c).id, owner: isOwner(c), held: c.get("held") });
  const localOnly = (c: Context) => refuse(c, 409, "local_mode", "This server runs in local mode, without sign-in, so it has no keys: the agent needs none. Start it in team mode to use keys.");
  // Anyone on the project: each sees their own keys, those with `keys` everyone's.
  const ON_PROJECT = { ...byKey, needs: "view", notByKey: true } as const;

  const keyOut = (key: KeyRecord, me: string): Key => ({
    id: key.id,
    name: key.name,
    hint: key.hint,
    role: key.role,
    person: { name: key.person.name, email: key.person.email },
    yours: key.person.id === me,
    made_at: key.madeAt.toISOString(),
    last_used_at: key.lastUsedAt?.toISOString() ?? null,
    ends_at: key.endsAt?.toISOString() ?? null,
    state: key.turnedOffAt ? "turned_off" : key.endsAt && key.endsAt.getTime() <= now() ? "ran_out" : "working",
  });

  route.get("/api/projects/:key/keys", ON_PROJECT, async (c) => {
    if (mode === "local") return localOnly(c);
    const project = c.get("project");
    const me = changer(c);
    const everyone = me.held.has("keys");
    const [keys, roles] = await Promise.all([store.listKeys(project.key, everyone ? null : me.personId), store.projectRoles(project.key)]);
    const answer: Keys = {
      project: { key: project.key, name: project.name },
      keys: keys.map((k) => keyOut(k, me.personId)),
      everyone,
      // Only the roles a key may ever have: none that manages. `givable`: within the maker's own.
      roles: roles
        .filter(keyMayHave)
        .map((r) => ({ name: r.name, givable: whyNotKeyRole(me, r) === null, suggested: r.key === "agent" })),
    };
    return c.json(answer);
  });

  route.post("/api/projects/:key/keys", ON_PROJECT, small, async (c) => {
    if (mode === "local") return localOnly(c);
    const parsed = keyInputSchema.safeParse(await jsonBody(c));
    if (!parsed.success) return refuse(c, 400, "invalid", `No key was made. ${describeIssue(parsed.error)}.`);
    const project = c.get("project");
    const me = changer(c);
    const role = (await store.projectRoles(project.key)).find((r) => r.name === parsed.data.role);
    if (!role) return refuse(c, 400, "no_role", `This project has no role called "${parsed.data.role}".`);
    const why = whyNotKeyRole(me, role);
    if (why) return refuse(c, 403, "not_allowed", why);
    const token = KEY_PREFIX + newToken();
    const days = parsed.data.ends_in_days;
    const made = await store.createKey({
      projectKey: project.key,
      personId: me.personId,
      roleName: role.name,
      name: parsed.data.name,
      hint: token.slice(0, HINT_LENGTH),
      tokenHash: tokenHash(token),
      endsAt: days === null ? null : new Date(now() + days * DAY_MS),
      by: me.personId,
    });
    if (made === "too_many") return refuse(c, 409, "too_many", "You have the most working keys one person may have on this project. Turn one off first.");
    if (made === "no_role") return refuse(c, 400, "no_role", `This project has no role called "${parsed.data.role}".`);
    if (made === "no_project") return byKey.missing(c);
    const answer: KeyMade = { key: keyOut(made, me.personId), token };
    return c.json(answer, 201);
  });

  // Turning a key off: one's own, or anyone's with `keys`. A key one may not see is not there.
  route.delete("/api/projects/:key/keys/:keyId", ON_PROJECT, async (c) => {
    if (mode === "local") return localOnly(c);
    const project = c.get("project");
    const me = changer(c);
    const key = await store.findKeyOn(project.key, c.req.param("keyId") ?? "");
    if (!key || (key.person.id !== me.personId && !me.held.has("keys"))) return refuse(c, 404, "not_found", "There is no key by that id on this project.");
    if (!(await store.turnOffKey(project.key, key.id, me.personId))) return refuse(c, 409, "turned_off", "This key is turned off already.");
    return c.body(null, 204);
  });
}
