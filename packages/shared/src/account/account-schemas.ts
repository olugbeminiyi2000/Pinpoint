// Signing in (design.md 11, M3 step 1): what the inbox sends and what the server answers. The
// inbox checks a form with the same schemas before sending it, so a person sees the same words the
// server would answer with. Written with zod's small edition (zod/mini), which leaves out what a
// page does not use: the inbox imports only this file and the error shape (D-093).
import { pageNamesSchema } from "../comment/page-group";
import * as z from "zod/mini";
import { COMMENT_TEXT_CEILING, EXTRAS_CEILING } from "../limits";
import { PROJECT_KEY_PATTERN } from "../project/project-key-pattern";
import { HEX_COLOUR } from "../appearance/readable-accent";

// Long enough to resist guessing; no rules about kinds of characters, which make passwords harder
// to remember and no harder to guess. The upper bound keeps the hashing cheap.
export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 200;
export const NAME_MAX = 80;

// Emails are kept trimmed and in small letters, so "Ada@Example.com" and "ada@example.com" are
// one person.
export const emailSchema = z.pipe(
  z.string().check(z.trim(), z.toLowerCase(), z.minLength(1, "write your email address"), z.maxLength(254, "an email is at most 254 characters")),
  z.email("write an email address, like ada@example.com"),
);

export const passwordSchema = z
  .string()
  .check(z.minLength(PASSWORD_MIN, `use at least ${PASSWORD_MIN} characters`), z.maxLength(PASSWORD_MAX, `use at most ${PASSWORD_MAX} characters`));

export const personNameSchema = z.string().check(z.trim(), z.minLength(1, "write the name others will see"), z.maxLength(NAME_MAX, `use at most ${NAME_MAX} characters`));

export const signInSchema = z.strictObject({
  email: emailSchema,
  password: z.string().check(z.minLength(1, "write your password"), z.maxLength(PASSWORD_MAX, `use at most ${PASSWORD_MAX} characters`)),
});
export type SignIn = z.infer<typeof signInSchema>;

// The first Owner (11.6): the code the server printed in its log, and who they are.
export const setupSchema = z.strictObject({
  code: z.string().check(z.trim(), z.minLength(1, "write the setup code from the server's log"), z.maxLength(40, "the setup code is shorter than that")),
  name: personNameSchema,
  email: emailSchema,
  password: passwordSchema,
});
export type Setup = z.infer<typeof setupSchema>;

export const newPasswordSchema = z.strictObject({ password: passwordSchema });
export type NewPassword = z.infer<typeof newPasswordSchema>;

export const signedInPersonSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  email: z.string(),
  owner: z.boolean(),
});
export type SignedInPerson = z.infer<typeof signedInPersonSchema>;

// A person's appearance (D-180), kept on the server so the inbox and the widget follow one choice:
// light, dark or like the computer, and their main colour (null: Pinpoint's own blue). The server
// keeps the colour as chosen; the readable versions are worked out from it (readable-accent.ts).
export const THEME_CHOICES = ["computer", "light", "dark"] as const;
export const appearanceSchema = z.strictObject({
  theme: z.enum(THEME_CHOICES),
  accent: z.nullable(z.string().check(z.toLowerCase(), z.regex(HEX_COLOUR, "give the colour as # and six hexadecimal digits, as #2f5bd3"))),
  // The page in the colour too (D-183). Left out, as the widget does, the saved choice stays.
  tint: z.optional(z.boolean()),
});
export type Appearance = z.infer<typeof appearanceSchema>;
export const DEFAULT_APPEARANCE: Appearance = { theme: "computer", accent: null, tint: false };
// As kept by a store: anything not understood reads as the default.
export function appearanceOut(row: { theme?: string | null; accent?: string | null; tint?: boolean | number | null } | null | undefined): Appearance {
  const theme = row?.theme === "light" || row?.theme === "dark" ? row.theme : "computer";
  const accent = typeof row?.accent === "string" && HEX_COLOUR.test(row.accent) ? row.accent : null;
  return { theme, accent, tint: row?.tint === true || row?.tint === 1 };
}

// What the inbox asks first: how this server runs and who is signed in.
// `local`: no sign-in, as in M1 and M2 (design.md 15); `team`: people sign in.
export const authStateSchema = z.strictObject({
  mode: z.enum(["local", "team"]),
  person: z.nullable(signedInPersonSchema),
  needs_setup: z.boolean(), // nobody is an Owner yet: the setup page is the way in
  appearance: z.optional(appearanceSchema), // the signed-in person's (D-180); none when signed out
});
export type AuthState = z.infer<typeof authStateSchema>;

// A password-reset link, before it is used: whose password it sets.
export const resetLinkSchema = z.strictObject({ name: z.string(), email: z.string() });
export type ResetLink = z.infer<typeof resetLinkSchema>;

// The permission names (design.md 11.6), declared here, before the cards that carry them; the
// roles section below explains them.
const PERMISSION_NAMES = ["view", "comment", "reply", "claim", "release_any", "fix", "answer", "wont_do", "accept", "accept_own", "pass_on", "report", "settings", "people", "keys", "roles"] as const;

// The projects a signed-in person sees on the home screen, with where their comments stand: waiting
// for someone (open or reopened), being worked on, fixed (not yet checked), and done (accepted,
// answered or won't do); and when the last comment came in (null: none yet).
const howMany = z.int().check(z.nonnegative());
export const projectCardSchema = z.strictObject({
  key: z.string(),
  name: z.string(),
  comments: howMany,
  for_me: howMany, // what waits on the person asking (D-175): passed on to them, tagging them, reopened for them, or theirs to check
  waiting: howMany,
  in_progress: howMany,
  fixed: howMany,
  done: howMany,
  last_comment_at: z.nullable(z.iso.datetime({ offset: true })),
  role: z.string(), // the person's role on it: "Owner" for an Owner, else their role's name (D-102)
  permissions: z.array(z.enum(PERMISSION_NAMES)), // what that role lets them do there, for the buttons a card shows (D-103)
  app_address: z.string(), // the first of the app's addresses, where "Open the app" goes with Pinpoint on (D-111)
});
export type ProjectCard = z.infer<typeof projectCardSchema>;
// `sole_owner`: the person asking is the server's only Owner, so the home asks for a second (11.6).
export const projectCardsSchema = z.strictObject({ items: z.array(projectCardSchema), sole_owner: z.boolean() });

// The few newest comments waiting for someone, as the home screen's big cards show them: read from
// the project's comment list (GET /api/projects/:key/comments), keeping only what the card says.
export const waitingCommentsSchema = z.object({
  items: z.array(
    z.object({
      number: z.string(),
      kind: z.enum(["change", "bug", "question", "note"]),
      title: z.nullable(z.string()),
      text: z.string(),
      plain_name: z.string(),
      created_at: z.string(),
      author: z.object({ name: z.string() }),
    }),
  ),
});
export type WaitingComment = z.infer<typeof waitingCommentsSchema>["items"][number];

// ---------- Roles and permissions (design.md 11.6, D-088, D-102) ----------

// Each permission is one right, held per project. `accept_own` is accept limited to one's own
// comments: the Reviewer's (D-102).
export const PERMISSIONS = PERMISSION_NAMES;
export const permissionSchema = z.enum(PERMISSIONS);
export type Permission = z.infer<typeof permissionSchema>;

// What the person asking may do on one project, so a page shows only the actions they have.
export const projectAccessSchema = z.strictObject({
  // app_address: as on the project cards (D-111); app_addresses: all the app's addresses, so Open in
  // app goes to a comment's own address only when it is one of them (13.3, D-158).
  project: z.strictObject({ key: z.string(), name: z.string(), app_address: z.string(), app_addresses: z.array(z.string()) }),
  role: z.string(), // "Owner", or the role's name
  permissions: z.array(permissionSchema),
  // For those who manage the settings only: the space used and allowed (9.5), so the project's pages
  // can say when it is running out. null for anyone else.
  space: z.nullable(z.strictObject({ used_bytes: z.int().check(z.nonnegative()), limit_bytes: z.int().check(z.positive()) })),
  // The most links and images one comment may have added (D-156), so the page offers adding only
  // while there is room.
  extras_most: z.int().check(z.nonnegative()),
  // The asker's appearance (D-180), so the widget takes the person's light or dark and colour.
  appearance: z.optional(appearanceSchema),
  // Their colour's readable versions as style variables (light-dark pairs), worked out here so the
  // widget need not carry the working; null for Pinpoint's own.
  colours: z.optional(z.nullable(z.record(z.string(), z.string()))),
});
export type ProjectAccess = z.infer<typeof projectAccessSchema>;

// The record of who changed people, roles, keys and settings, and when (11.6). `by` is null for a
// command run on the server machine; `about` is the person the change was about.
export const CHANGE_KINDS = ["first_owner", "made_owner", "password_link", "role_given", "role_changed", "removed", "project_made", "invited", "invite_cancelled", "joined", "role_made", "role_edited", "role_deleted", "settings_changed", "project_deleted", "key_made", "key_turned_off", "widget_signed_out"] as const;
export const changeSchema = z.strictObject({
  what: z.enum(CHANGE_KINDS),
  by: z.nullable(z.strictObject({ name: z.string() })),
  about: z.nullable(z.strictObject({ name: z.string(), email: z.string() })),
  project: z.nullable(z.string()),
  role: z.nullable(z.string()),
  before: z.nullable(z.string()), // the role before, when one changed
  note: z.nullable(z.string()), // what else: which settings changed, a deleted project's name
  at: z.iso.datetime({ offset: true }),
});
export type Change = z.infer<typeof changeSchema>;
export const changesSchema = z.strictObject({ items: z.array(changeSchema), next: z.nullable(z.string()) });

// ---------- Projects and people (M3 step 3, D-100, D-103) ----------

// A new project, as an Owner adds it in the inbox. Each part has its own schema so the form can
// check each box, and each address in a list, as it is typed.
export const PROJECT_NAME_MAX = 80;
export const ADDRESSES_MAX = 20;
export const FOLDERS_MAX = 20;
export const projectNameSchema = z.string().check(z.trim(), z.minLength(1, "write the project's name, as people know the app"), z.maxLength(PROJECT_NAME_MAX, `use at most ${PROJECT_NAME_MAX} characters`));
export const newProjectKeySchema = z.string().check(
  z.trim(),
  z.minLength(1, "write a short key, such as shop"),
  z.regex(PROJECT_KEY_PATTERN, "use up to 32 lowercase letters, digits and dashes, starting with a letter or digit"),
);
// The address an app runs at: its origin, with nothing after the port (CORS compares exactly).
export const appAddressSchema = z.string().check(
  z.trim(),
  z.minLength(1, "write the address, such as http://localhost:3000"),
  z.refine((value) => {
    try {
      const url = new URL(value);
      return (url.protocol === "http:" || url.protocol === "https:") && url.origin === value;
    } catch {
      return false;
    }
  }, "write it like http://localhost:3000 or https://app.example.com, with nothing after the port"),
);
export const sharedFolderSchema = z.string().check(
  z.trim(),
  z.minLength(1, "write a folder, such as src/components"),
  z.maxLength(200, "use at most 200 characters"),
  z.regex(/^[A-Za-z0-9._@-]+(\/[A-Za-z0-9._@-]+)*$/, "write a folder inside the app, such as src/components, with no slash at either end"),
);
export const newProjectSchema = z.strictObject({
  name: projectNameSchema,
  key: newProjectKeySchema,
  allowed_origins: z.array(appAddressSchema).check(z.minLength(1, "add the address the app runs at"), z.maxLength(ADDRESSES_MAX, `add at most ${ADDRESSES_MAX} addresses`)),
  shared_folders: z.array(sharedFolderSchema).check(z.maxLength(FOLDERS_MAX, `add at most ${FOLDERS_MAX} folders`)),
});
export type NewProject = z.infer<typeof newProjectSchema>;
export const projectMadeSchema = z.strictObject({ key: z.string(), name: z.string() });

// A project's people page: who is on it, the invites still waiting, and the roles. `why_not`
// (null: they may) and `givable` are worked out by the server from the four limits (11.6), so the page offers only
// what will be allowed.
export const peopleSchema = z.strictObject({
  project: z.strictObject({ key: z.string(), name: z.string() }),
  members: z.array(
    z.strictObject({
      id: z.string(),
      name: z.string(),
      email: z.string(),
      role: z.string(),
      since: z.iso.datetime({ offset: true }),
      you: z.boolean(),
      why_not: z.nullable(z.string()), // why this person may not change or remove them; null: they may
    }),
  ),
  invites: z.array(
    z.strictObject({
      id: z.string(),
      role: z.string(),
      made_by: z.nullable(z.strictObject({ name: z.string() })),
      expires_at: z.iso.datetime({ offset: true }),
    }),
  ),
  roles: z.array(z.strictObject({ name: z.string(), givable: z.boolean() })),
});
export type People = z.infer<typeof peopleSchema>;
export type Member = People["members"][number];
export type PendingInvite = People["invites"][number];

export const roleChoiceSchema = z.strictObject({ role: z.string().check(z.minLength(1, "choose a role")) });
export type RoleChoice = z.infer<typeof roleChoiceSchema>;

// An invite (11.3): a link valid for 7 days, used once; anyone with it may join as its role.
export const INVITE_DAYS = 7;
export const inviteMadeSchema = z.strictObject({ link: z.string(), expires_at: z.iso.datetime({ offset: true }) });
export type InviteMade = z.infer<typeof inviteMadeSchema>;
// What the invite page shows before joining.
export const inviteSchema = z.strictObject({
  project: z.strictObject({ key: z.string(), name: z.string() }),
  role: z.string(),
  invited_by: z.nullable(z.strictObject({ name: z.string() })),
  expires_at: z.iso.datetime({ offset: true }),
});
export type Invite = z.infer<typeof inviteSchema>;
// Joining without an account: the same name, email and password as setting up.
export const joinSchema = z.strictObject({ name: personNameSchema, email: emailSchema, password: passwordSchema });
export type Join = z.infer<typeof joinSchema>;
export const joinedSchema = z.strictObject({ project: z.string(), person: signedInPersonSchema });
export type Joined = z.infer<typeof joinedSchema>;

// A project's own roles (11.6): made, changed and deleted by those with `roles`. The list says what
// each holds, how many people have it, and why this person may not change it, if they may not.
export const ROLE_NAME_MAX = 40;
export const roleNameSchema = z.string().check(z.trim(), z.minLength(1, "write the role's name, such as Designer"), z.maxLength(ROLE_NAME_MAX, `use at most ${ROLE_NAME_MAX} characters`));
export const roleInputSchema = z.strictObject({
  name: roleNameSchema,
  permissions: z.array(z.enum(PERMISSION_NAMES)).check(z.minLength(1, "choose at least one thing the role may do")),
});
export type RoleInput = z.infer<typeof roleInputSchema>;
export const rolesSchema = z.strictObject({
  project: z.strictObject({ key: z.string(), name: z.string() }),
  roles: z.array(
    z.strictObject({
      id: z.string(),
      name: z.string(),
      default_role: z.boolean(), // one of the six every project starts with
      for_keys: z.boolean(), // made for agent and CI keys (step 4), not people
      permissions: z.array(z.enum(PERMISSION_NAMES)),
      people: z.int().check(z.nonnegative()),
      keys: z.int().check(z.nonnegative()), // working keys with this role (step 4): it is in use while any has it
      why_not: z.nullable(z.string()), // why this person may not change or delete it; null: they may
    }),
  ),
  // What this person may put in a role: what they hold themselves.
  grantable: z.array(z.enum(PERMISSION_NAMES)),
});
export type Roles = z.infer<typeof rolesSchema>;
export type ProjectRole = Roles["roles"][number];

// A project's settings (11.6, `settings`): its name, the addresses its app runs at, its shared
// folders. The key cannot change: every comment's number starts with it.
// A project's limits (design.md 9.5, D-037, D-119), set by whoever holds `settings`. null: no
// limit (comments a day), or kept as long as the comment (whole-screen pictures of fixed comments).
const between = (least: number, most: number) => z.int().check(z.minimum(least), z.maximum(most));
export const projectLimitsSchema = z.strictObject({
  comments_per_day: z.nullable(between(1, 10_000)),
  comment_max_chars: between(100, COMMENT_TEXT_CEILING),
  space_limit_bytes: between(50 * 1024 * 1024, 1024 * 1024 * 1024 * 1024),
  fixed_pictures_keep_days: z.nullable(between(1, 3650)),
  passes_most: z.nullable(between(1, 100)), // how many times one comment may be passed on (D-108); null: no limit
  extras_most: between(0, EXTRAS_CEILING), // links and images one comment may have added (D-108, D-156); 0: none
});
export type ProjectLimits = z.infer<typeof projectLimitsSchema>;

// Its limits too (9.5, M3 step 9); left out, they stay as they are.
export const projectSettingsInputSchema = z.strictObject({
  name: projectNameSchema,
  allowed_origins: newProjectSchema.shape.allowed_origins,
  shared_folders: newProjectSchema.shape.shared_folders,
  limits: z.optional(projectLimitsSchema),
  page_names: z.optional(pageNamesSchema), // D-150; left out, they stay as they are
});
export type ProjectSettingsInput = z.infer<typeof projectSettingsInputSchema>;
// `space_used_bytes`: what its pictures take now, against limits.space_limit_bytes.
export const projectSettingsOutSchema = z.strictObject({
  key: z.string(),
  name: z.string(),
  allowed_origins: z.array(z.string()),
  shared_folders: z.array(z.string()),
  limits: projectLimitsSchema,
  page_names: pageNamesSchema,
  space_used_bytes: z.int().check(z.nonnegative()),
});
export type ProjectSettingsOut = z.infer<typeof projectSettingsOutSchema>;

// ---------- Keys (design.md 11.4, 11.6, M3 step 4) ----------

// A key lets an agent or CI work on one project as the person it belongs to ("Ada's agent"), with
// a role no higher than theirs. It is shown once, when made; the server keeps only its SHA-256.
// Every key starts with this, so a key pasted in the wrong place is easy to recognise.
export const KEY_PREFIX = "ppk_";
// The rest: 32 random bytes in base64url.
export const KEY_PATTERN = /^ppk_[A-Za-z0-9_-]{43}$/;
export const KEY_NAME_MAX = 60;
// How many keys one person may have working on one project at once.
export const KEYS_PER_PERSON = 20;
// What a key never holds, whatever its role says: it never manages who may do what (11.6, limit 3).
export const MANAGING = ["people", "keys", "roles", "settings"] as const satisfies readonly (typeof PERMISSION_NAMES)[number][];
// When a key stops working by itself: never (null), or after a whole number of days, at least one
// and at most KEY_MAX_DAYS (ten years). KEY_ENDS are the quick choices; any day can be chosen.
export const KEY_ENDS = [7, 30, 90, 365] as const;
export const KEY_MAX_DAYS = 3650;

export const keyNameSchema = z.string().check(z.trim(), z.minLength(1, "name the key, such as Laptop agent"), z.maxLength(KEY_NAME_MAX, `use at most ${KEY_NAME_MAX} characters`));
export const keyInputSchema = z.strictObject({
  name: keyNameSchema,
  role: z.string().check(z.minLength(1, "choose a role")),
  ends_in_days: z.nullable(z.int().check(z.gte(1, "a key works for at least one day"), z.lte(KEY_MAX_DAYS, `a key ends within ${KEY_MAX_DAYS} days`))),
});
export type KeyInput = z.infer<typeof keyInputSchema>;

export const keySchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  hint: z.string(), // its first characters, to tell keys apart: "ppk_Ab3x"
  role: z.string(),
  person: z.strictObject({ name: z.string(), email: z.string() }),
  yours: z.boolean(),
  made_at: z.iso.datetime({ offset: true }),
  last_used_at: z.nullable(z.iso.datetime({ offset: true })),
  ends_at: z.nullable(z.iso.datetime({ offset: true })),
  // Working, turned off by someone (or with its person taken off the project), or past its end date.
  state: z.enum(["working", "turned_off", "ran_out"]),
});
export type Key = z.infer<typeof keySchema>;
// A project's keys: one's own, or everyone's for those with `keys`; and the roles one may give a key.
export const keysSchema = z.strictObject({
  project: z.strictObject({ key: z.string(), name: z.string() }),
  keys: z.array(keySchema),
  everyone: z.boolean(), // the list holds everyone's keys, not only one's own
  roles: z.array(z.strictObject({ name: z.string(), givable: z.boolean(), suggested: z.boolean() })), // suggested: the Agent role, chosen first
});
export type Keys = z.infer<typeof keysSchema>;
// A key just made: the only time its full text is shown.
export const keyMadeSchema = z.strictObject({ key: keySchema, token: z.string() });
export type KeyMade = z.infer<typeof keyMadeSchema>;

// ---------- The widget signed in (design.md 11.2, M3 step 5) ----------
// The widget on the app's page cannot use the inbox's cookie (another site), so a small window on
// the server gives it a token for one person and one project, for 30 days, sent back only to an
// address the project lists. Kept by the browser on the app's page and sent as `Bearer ppw_...`.
export const WIDGET_TOKEN_PREFIX = "ppw_";
export const WIDGET_TOKEN_PATTERN = /^ppw_[A-Za-z0-9_-]{43}$/;
export const WIDGET_TOKEN_DAYS = 30;
// The message the sign-in window sends to the app's page (window.postMessage).
export const WIDGET_TOKEN_MESSAGE = "pinpoint:widget-token";

export const widgetTokenInputSchema = z.strictObject({
  project: z.string().check(z.minLength(1)),
  origin: z.string().check(z.minLength(1)),
});
export type WidgetTokenInput = z.infer<typeof widgetTokenInputSchema>;

export const widgetTokenSchema = z.strictObject({
  token: z.string(),
  expires_at: z.string(),
  project: z.strictObject({ key: z.string(), name: z.string() }),
  person: z.strictObject({ name: z.string(), email: z.string() }),
});
export type WidgetToken = z.infer<typeof widgetTokenSchema>;

// What signing someone out of the widget from the People tab ended: their sign-ins on the
// project's pages that still worked (0 when they were signed in nowhere).
export const widgetSignOutSchema = z.strictObject({ ended: howMany });
export type WidgetSignOut = z.infer<typeof widgetSignOutSchema>;
