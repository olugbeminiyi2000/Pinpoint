// Projects and people (design.md 11.3, 11.6; M3 step 3, D-100, D-103): an Owner adds a project or
// deletes one; a project's people page lists who is on it and the invites waiting; invites are made
// and cancelled; a role is changed and someone removed; the project's own roles are made, changed
// and deleted; its settings are changed. Each within the limits (access/limits.ts). An invite is
// opened and accepted, by someone signed in or someone new.
import {
  INVITE_DAYS,
  PERMISSIONS,
  joinSchema,
  newProjectSchema,
  projectSettingsInputSchema,
  roleChoiceSchema,
  roleInputSchema,
  type Invite,
  type InviteMade,
  type Joined,
  type People,
  type ProjectSettingsOut,
  type Roles,
} from "@pinpointjs/shared";
import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { ProjectFrom, Router } from "../access/guard";
import { whyNotChange, whyNotGive, whyNotShapeRole, type Changer } from "../access/limits";
import { KEY_ROLES } from "../access/permissions";
import { personOut, type Mode } from "../auth/auth-routes";
import { hashPassword } from "../auth/passwords";
import { looksLikeToken, newToken, tokenHash } from "../auth/tokens";
import type { AccountRecord, PersonRecord, ProjectRecord, RoleRecord, Store } from "../store/store";
import { describeIssue, refuse } from "./api-error";
import type { Env } from "./app-env";

export type ProjectDeps = {
  route: Router<Env>;
  store: Store;
  mode: Mode;
  publicUrl: string;
  byKey: { project: ProjectFrom<Env>; missing: (c: Context<Env>) => Response };
  actorOf: (c: Context<Env>) => PersonRecord;
  isOwner: (c: Context<Env>) => boolean;
  startSession: (c: Context, personId: string) => Promise<void>;
  signedIn: (c: Context) => Promise<AccountRecord | null>;
};

const DAY_MS = 24 * 60 * 60 * 1000;

// Why a role in use cannot be deleted: who has it, and what to do first (11.6).
export function inUse(role: string, people: number, keys: number): string {
  const who = [people === 0 ? null : people === 1 ? "1 person" : `${people} people`, keys === 0 ? null : keys === 1 ? "1 working key" : `${keys} working keys`].filter(Boolean).join(" and ");
  const first = [people === 0 ? null : "give them another role", keys === 0 ? null : keys === 1 ? "turn the key off" : "turn the keys off"].filter(Boolean).join(" and ");
  return `${who} ${people + keys === 1 ? "has" : "have"} the ${role} role. To delete it, ${first} first.`;
}

async function jsonBody(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return undefined;
  }
}

const small = bodyLimit({ maxSize: 16 * 1024, onError: (c) => refuse(c, 413, "too_large", "The request is too large.") });

export function projectRoutes({ route, store, mode, publicUrl, byKey, actorOf, isOwner, startSession, signedIn }: ProjectDeps): void {
  const changer = (c: Context<Env>): Changer => ({ personId: actorOf(c).id, owner: isOwner(c), held: c.get("held") });
  // The roles people may be given: the project's roles, less those made for keys.
  const peopleRoles = async (projectKey: string): Promise<RoleRecord[]> => (await store.projectRoles(projectKey)).filter((r) => !r.key || !KEY_ROLES.has(r.key));
  const noSuchRole = (c: Context, name: string) => refuse(c, 400, "no_role", `This project has no role called "${name}" for people.`);
  const localOnly = (c: Context) => refuse(c, 409, "local_mode", "This server runs in local mode, without sign-in, so there is nobody to invite. Start it in team mode to invite people.");

  // An Owner adds a project; they become its Admin (11.6).
  route.post("/api/projects", { owner: true }, small, async (c) => {
    const parsed = newProjectSchema.safeParse(await jsonBody(c));
    if (!parsed.success) return refuse(c, 400, "invalid", `The project was not added. ${describeIssue(parsed.error)}.`);
    const { name, key, allowed_origins, shared_folders } = parsed.data;
    const made = await store.createProject({ key, name, allowedOrigins: [...new Set(allowed_origins)], sharedFolders: [...new Set(shared_folders)], by: actorOf(c).id });
    if (made === "key_taken") return refuse(c, 409, "key_taken", `A project with the key "${key}" exists already. Choose another key.`);
    return c.json({ key: made.key, name: made.name }, 201);
  });

  route.get("/api/projects/:key/people", { ...byKey, needs: "people" }, async (c) => {
    const project = c.get("project");
    const me = changer(c);
    const [roles, members, invites] = await Promise.all([peopleRoles(project.key), store.members(project.key), store.pendingInvites(project.key)]);
    const people: People = {
      project: { key: project.key, name: project.name },
      members: members.map((m) => ({
        id: m.personId,
        name: m.name,
        email: m.email,
        role: m.role.name,
        since: m.since.toISOString(),
        you: m.personId === me.personId,
        why_not: whyNotChange(me, { personId: m.personId, role: m.role }),
      })),
      invites: invites.map((i) => ({ id: i.id, role: i.role, made_by: i.madeBy === null ? null : { name: i.madeBy }, expires_at: i.expiresAt.toISOString() })),
      roles: roles.map((r) => ({ name: r.name, givable: whyNotGive(me, r) === null })),
    };
    return c.json(people);
  });

  // An invite (11.3): a link for one role, valid 7 days, used once. Shown only now.
  route.post("/api/projects/:key/invites", { ...byKey, needs: "people" }, small, async (c) => {
    if (mode === "local") return localOnly(c);
    const parsed = roleChoiceSchema.safeParse(await jsonBody(c));
    if (!parsed.success) return refuse(c, 400, "invalid", `No invite was made. ${describeIssue(parsed.error)}.`);
    const project = c.get("project");
    const role = (await peopleRoles(project.key)).find((r) => r.name === parsed.data.role);
    if (!role) return noSuchRole(c, parsed.data.role);
    const why = whyNotGive(changer(c), role);
    if (why) return refuse(c, 403, "not_allowed", why);
    const token = newToken();
    const expiresAt = new Date(Date.now() + INVITE_DAYS * DAY_MS);
    await store.createInvite({ projectKey: project.key, roleName: role.name, tokenHash: tokenHash(token), expiresAt, by: actorOf(c).id });
    const made: InviteMade = { link: `${publicUrl}/inbox/invite/${token}`, expires_at: expiresAt.toISOString() };
    return c.json(made, 201);
  });

  route.delete("/api/projects/:key/invites/:id", { ...byKey, needs: "people" }, async (c) => {
    const done = await store.cancelInvite(c.get("project").key, c.req.param("id") ?? "", actorOf(c).id);
    if (!done) return refuse(c, 404, "not_found", "There is no waiting invite by that id. It may have been used, cancelled or have expired.");
    return c.body(null, 204);
  });

  // The person on the project, and whether this one may change them (the four limits).
  const target = async (c: Context<Env>) => {
    const member = await store.member(c.get("project").key, c.req.param("personId") ?? "");
    if (!member) return refuse(c, 404, "not_found", "This person is not on the project.");
    const why = whyNotChange(changer(c), { personId: member.personId, role: member.role });
    return why ? refuse(c, 403, "not_allowed", why) : member;
  };

  route.put("/api/projects/:key/people/:personId", { ...byKey, needs: "people" }, small, async (c) => {
    const parsed = roleChoiceSchema.safeParse(await jsonBody(c));
    if (!parsed.success) return refuse(c, 400, "invalid", `The role was not changed. ${describeIssue(parsed.error)}.`);
    const member = await target(c);
    if (member instanceof Response) return member;
    const project = c.get("project");
    const role = (await peopleRoles(project.key)).find((r) => r.name === parsed.data.role);
    if (!role) return noSuchRole(c, parsed.data.role);
    const why = whyNotGive(changer(c), role);
    if (why) return refuse(c, 403, "not_allowed", why);
    await store.giveRole({ projectKey: project.key, personId: member.personId, roleName: role.name, by: actorOf(c).id });
    return c.body(null, 204);
  });

  route.delete("/api/projects/:key/people/:personId", { ...byKey, needs: "people" }, async (c) => {
    const member = await target(c);
    if (member instanceof Response) return member;
    await store.removeMember(c.get("project").key, member.personId, actorOf(c).id);
    return c.body(null, 204);
  });

  // ---------- The project's own roles (11.6, `roles`) ----------
  route.get("/api/projects/:key/roles", { ...byKey, needs: "roles" }, async (c) => {
    const project = c.get("project");
    const me = changer(c);
    const roles: Roles = {
      project: { key: project.key, name: project.name },
      roles: (await store.projectRoles(project.key)).map((r) => ({
        id: r.id,
        name: r.name,
        default_role: r.key !== null,
        for_keys: r.key !== null && KEY_ROLES.has(r.key),
        permissions: PERMISSIONS.filter((p) => r.permissions.includes(p)),
        people: r.people,
        keys: r.keys,
        why_not: whyNotShapeRole(me, r, null),
      })),
      grantable: PERMISSIONS.filter((p) => me.held.has(p)),
    };
    return c.json(roles);
  });

  const nameTaken = (c: Context, name: string) => refuse(c, 409, "name_taken", `This project has a role called "${name}" already. Choose another name.`);

  route.post("/api/projects/:key/roles", { ...byKey, needs: "roles" }, small, async (c) => {
    const parsed = roleInputSchema.safeParse(await jsonBody(c));
    if (!parsed.success) return refuse(c, 400, "invalid", `The role was not made. ${describeIssue(parsed.error)}.`);
    const why = whyNotShapeRole(changer(c), null, parsed.data.permissions);
    if (why) return refuse(c, 403, "not_allowed", why);
    const made = await store.createRole(c.get("project").key, { name: parsed.data.name, permissions: [...new Set(parsed.data.permissions)] }, actorOf(c).id);
    if (made === "name_taken") return nameTaken(c, parsed.data.name);
    if (made === "no_project") return byKey.missing(c);
    return c.json({ id: made.id, name: made.name }, 201);
  });

  // The role by its id on this project, and whether this one may change it.
  const roleOf = async (c: Context<Env>, permissions: readonly string[] | null) => {
    const found = (await store.projectRoles(c.get("project").key)).find((r) => r.id === c.req.param("roleId"));
    if (!found) return refuse(c, 404, "not_found", "This project has no such role.");
    const why = whyNotShapeRole(changer(c), found, permissions as RoleRecord["permissions"] | null);
    return why ? refuse(c, 403, "not_allowed", why) : found;
  };

  route.put("/api/projects/:key/roles/:roleId", { ...byKey, needs: "roles" }, small, async (c) => {
    const parsed = roleInputSchema.safeParse(await jsonBody(c));
    if (!parsed.success) return refuse(c, 400, "invalid", `The role was not changed. ${describeIssue(parsed.error)}.`);
    const found = await roleOf(c, parsed.data.permissions);
    if (found instanceof Response) return found;
    const done = await store.editRole(c.get("project").key, found.id, { name: parsed.data.name, permissions: [...new Set(parsed.data.permissions)] }, actorOf(c).id);
    if (done === "name_taken") return nameTaken(c, parsed.data.name);
    if (done === "not_found") return refuse(c, 404, "not_found", "This project has no such role.");
    return c.body(null, 204);
  });

  route.delete("/api/projects/:key/roles/:roleId", { ...byKey, needs: "roles" }, async (c) => {
    const found = await roleOf(c, null);
    if (found instanceof Response) return found;
    const done = await store.deleteRole(c.get("project").key, found.id, actorOf(c).id);
    if (done === "in_use") return refuse(c, 409, "in_use", inUse(found.name, found.people, found.keys));
    if (done === "not_found") return refuse(c, 404, "not_found", "This project has no such role.");
    return c.body(null, 204);
  });

  // ---------- The project's settings (11.6, `settings`) ----------
  const settingsOut = async (project: Pick<ProjectRecord, "id" | "key" | "name" | "allowedOrigins" | "shared_folders" | "limits" | "pageNames">): Promise<ProjectSettingsOut> => ({
    key: project.key,
    name: project.name,
    allowed_origins: project.allowedOrigins,
    shared_folders: project.shared_folders,
    limits: project.limits,
    page_names: project.pageNames,
    space_used_bytes: await store.spaceUsed(project.id),
  });

  route.get("/api/projects/:key/settings", { ...byKey, needs: "settings" }, async (c) => c.json(await settingsOut(c.get("project"))));

  route.put("/api/projects/:key/settings", { ...byKey, needs: "settings" }, small, async (c) => {
    const parsed = projectSettingsInputSchema.safeParse(await jsonBody(c));
    if (!parsed.success) return refuse(c, 400, "invalid", `The settings were not changed. ${describeIssue(parsed.error)}.`);
    const project = c.get("project");
    const limits = parsed.data.limits ?? project.limits;
    const pageNames = parsed.data.page_names ?? project.pageNames;
    const change = { name: parsed.data.name, allowedOrigins: [...new Set(parsed.data.allowed_origins)], sharedFolders: [...new Set(parsed.data.shared_folders)], limits, pageNames };
    await store.updateSettings(project.key, change, actorOf(c).id);
    return c.json(await settingsOut({ id: project.id, key: project.key, name: change.name, allowedOrigins: change.allowedOrigins, shared_folders: change.sharedFolders, limits, pageNames }));
  });

  // Only Owners delete a project (11.6), with everything in it.
  route.delete("/api/projects/:key", { owner: true }, async (c) => {
    const done = await store.deleteProject(c.req.param("key") ?? "", actorOf(c).id);
    if (!done) return byKey.missing(c);
    return c.body(null, 204);
  });

  // ---------- Opening an invite ----------
  // Anyone with the link may read it and join: the link is the permission (32 random bytes).
  const linkUsed = (c: Context) => refuse(c, 404, "link_used", "This invite has been used, cancelled or has expired. Ask whoever sent it for a new one.");
  const OPEN = { open: "an invite link is itself the permission" } as const;

  route.get("/api/invites/:code", OPEN, async (c) => {
    const code = c.req.param("code");
    const found = mode === "team" && looksLikeToken(code) ? await store.findInvite(tokenHash(code)) : null;
    if (!found) return linkUsed(c);
    const invite: Invite = {
      project: { key: found.projectKey, name: found.projectName },
      role: found.role,
      invited_by: found.invitedBy === null ? null : { name: found.invitedBy },
      expires_at: found.expiresAt.toISOString(),
    };
    c.header("Cache-Control", "no-store");
    return c.json(invite);
  });

  route.post("/api/invites/:code/accept", OPEN, small, async (c) => {
    const code = c.req.param("code");
    if (mode !== "team" || !looksLikeToken(code)) return linkUsed(c);
    const me = await signedIn(c);
    let as: { personId: string } | { email: string; name: string; passwordHash: string };
    if (me) as = { personId: me.id };
    else {
      const parsed = joinSchema.safeParse(await jsonBody(c));
      if (!parsed.success) return refuse(c, 400, "invalid", `You have not joined yet. ${describeIssue(parsed.error)}.`);
      as = { email: parsed.data.email, name: parsed.data.name, passwordHash: await hashPassword(parsed.data.password) };
    }
    const result = await store.acceptInvite({ tokenHash: tokenHash(code), as });
    if ("refused" in result) {
      if (result.refused === "link_used") return linkUsed(c);
      if (result.refused === "already_member") return refuse(c, 409, "already_member", `You are on ${result.projectName} already, as ${result.role}.`);
      return refuse(c, 409, "email_taken", "Someone with this email can already sign in. Sign in first, then open the invite link again.");
    }
    if (!me) await startSession(c, result.joined.person.id);
    const joined: Joined = { project: result.joined.projectKey, person: personOut(result.joined.person) };
    return c.json(joined, me ? 200 : 201);
  });
}
