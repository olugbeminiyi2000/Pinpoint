import { pageNamesSchema } from "../comment/page-group";
import * as z from "zod/mini";
import { COMMENT_TEXT_CEILING, EXTRAS_CEILING } from "../limits";
import { PROJECT_KEY_PATTERN } from "../project/project-key-pattern";
import { HEX_COLOUR } from "../appearance/readable-accent";

export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 200;
export const NAME_MAX = 80;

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

export const THEME_CHOICES = ["computer", "light", "dark"] as const;
export const appearanceSchema = z.strictObject({
  theme: z.enum(THEME_CHOICES),
  accent: z.nullable(z.string().check(z.toLowerCase(), z.regex(HEX_COLOUR, "give the colour as # and six hexadecimal digits, as #2f5bd3"))),
  tint: z.optional(z.boolean()),
});
export type Appearance = z.infer<typeof appearanceSchema>;
export const DEFAULT_APPEARANCE: Appearance = { theme: "computer", accent: null, tint: false };
export function appearanceOut(row: { theme?: string | null; accent?: string | null; tint?: boolean | number | null } | null | undefined): Appearance {
  const theme = row?.theme === "light" || row?.theme === "dark" ? row.theme : "computer";
  const accent = typeof row?.accent === "string" && HEX_COLOUR.test(row.accent) ? row.accent : null;
  return { theme, accent, tint: row?.tint === true || row?.tint === 1 };
}

export const authStateSchema = z.strictObject({
  mode: z.enum(["local", "team"]),
  person: z.nullable(signedInPersonSchema),
  needs_setup: z.boolean(),
  appearance: z.optional(appearanceSchema),
});
export type AuthState = z.infer<typeof authStateSchema>;

export const resetLinkSchema = z.strictObject({ name: z.string(), email: z.string() });
export type ResetLink = z.infer<typeof resetLinkSchema>;

const PERMISSION_NAMES = ["view", "comment", "reply", "claim", "release_any", "fix", "answer", "wont_do", "accept", "accept_own", "pass_on", "report", "settings", "people", "keys", "roles"] as const;

const howMany = z.int().check(z.nonnegative());
export const projectCardSchema = z.strictObject({
  key: z.string(),
  name: z.string(),
  comments: howMany,
  for_me: howMany,
  waiting: howMany,
  in_progress: howMany,
  fixed: howMany,
  done: howMany,
  last_comment_at: z.nullable(z.iso.datetime({ offset: true })),
  role: z.string(),
  permissions: z.array(z.enum(PERMISSION_NAMES)),
  app_address: z.string(),
});
export type ProjectCard = z.infer<typeof projectCardSchema>;
export const projectCardsSchema = z.strictObject({ items: z.array(projectCardSchema), sole_owner: z.boolean() });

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

export const PERMISSIONS = PERMISSION_NAMES;
export const permissionSchema = z.enum(PERMISSIONS);
export type Permission = z.infer<typeof permissionSchema>;

export const projectAccessSchema = z.strictObject({
  project: z.strictObject({ key: z.string(), name: z.string(), app_address: z.string(), app_addresses: z.array(z.string()) }),
  role: z.string(),
  permissions: z.array(permissionSchema),
  space: z.nullable(z.strictObject({ used_bytes: z.int().check(z.nonnegative()), limit_bytes: z.int().check(z.positive()) })),
  extras_most: z.int().check(z.nonnegative()),
  appearance: z.optional(appearanceSchema),
  colours: z.optional(z.nullable(z.record(z.string(), z.string()))),
});
export type ProjectAccess = z.infer<typeof projectAccessSchema>;

export const CHANGE_KINDS = ["first_owner", "made_owner", "password_link", "role_given", "role_changed", "removed", "project_made", "invited", "invite_cancelled", "joined", "role_made", "role_edited", "role_deleted", "settings_changed", "project_deleted", "key_made", "key_turned_off", "widget_signed_out"] as const;
export const changeSchema = z.strictObject({
  what: z.enum(CHANGE_KINDS),
  by: z.nullable(z.strictObject({ name: z.string() })),
  about: z.nullable(z.strictObject({ name: z.string(), email: z.string() })),
  project: z.nullable(z.string()),
  role: z.nullable(z.string()),
  before: z.nullable(z.string()),
  note: z.nullable(z.string()),
  at: z.iso.datetime({ offset: true }),
});
export type Change = z.infer<typeof changeSchema>;
export const changesSchema = z.strictObject({ items: z.array(changeSchema), next: z.nullable(z.string()) });

export const PROJECT_NAME_MAX = 80;
export const ADDRESSES_MAX = 20;
export const FOLDERS_MAX = 20;
export const projectNameSchema = z.string().check(z.trim(), z.minLength(1, "write the project's name, as people know the app"), z.maxLength(PROJECT_NAME_MAX, `use at most ${PROJECT_NAME_MAX} characters`));
export const newProjectKeySchema = z.string().check(
  z.trim(),
  z.minLength(1, "write a short key, such as shop"),
  z.regex(PROJECT_KEY_PATTERN, "use up to 32 lowercase letters, digits and dashes, starting with a letter or digit"),
);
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
      why_not: z.nullable(z.string()),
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

export const INVITE_DAYS = 7;
export const inviteMadeSchema = z.strictObject({ link: z.string(), expires_at: z.iso.datetime({ offset: true }) });
export type InviteMade = z.infer<typeof inviteMadeSchema>;
export const inviteSchema = z.strictObject({
  project: z.strictObject({ key: z.string(), name: z.string() }),
  role: z.string(),
  invited_by: z.nullable(z.strictObject({ name: z.string() })),
  expires_at: z.iso.datetime({ offset: true }),
});
export type Invite = z.infer<typeof inviteSchema>;
export const joinSchema = z.strictObject({ name: personNameSchema, email: emailSchema, password: passwordSchema });
export type Join = z.infer<typeof joinSchema>;
export const joinedSchema = z.strictObject({ project: z.string(), person: signedInPersonSchema });
export type Joined = z.infer<typeof joinedSchema>;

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
      default_role: z.boolean(),
      for_keys: z.boolean(),
      permissions: z.array(z.enum(PERMISSION_NAMES)),
      people: z.int().check(z.nonnegative()),
      keys: z.int().check(z.nonnegative()),
      why_not: z.nullable(z.string()),
    }),
  ),
  grantable: z.array(z.enum(PERMISSION_NAMES)),
});
export type Roles = z.infer<typeof rolesSchema>;
export type ProjectRole = Roles["roles"][number];

const between = (least: number, most: number) => z.int().check(z.minimum(least), z.maximum(most));
export const projectLimitsSchema = z.strictObject({
  comments_per_day: z.nullable(between(1, 10_000)),
  comment_max_chars: between(100, COMMENT_TEXT_CEILING),
  space_limit_bytes: between(50 * 1024 * 1024, 1024 * 1024 * 1024 * 1024),
  fixed_pictures_keep_days: z.nullable(between(1, 3650)),
  passes_most: z.nullable(between(1, 100)),
  extras_most: between(0, EXTRAS_CEILING),
});
export type ProjectLimits = z.infer<typeof projectLimitsSchema>;

export const projectSettingsInputSchema = z.strictObject({
  name: projectNameSchema,
  allowed_origins: newProjectSchema.shape.allowed_origins,
  shared_folders: newProjectSchema.shape.shared_folders,
  limits: z.optional(projectLimitsSchema),
  page_names: z.optional(pageNamesSchema),
});
export type ProjectSettingsInput = z.infer<typeof projectSettingsInputSchema>;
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

export const KEY_PREFIX = "ppk_";
export const KEY_PATTERN = /^ppk_[A-Za-z0-9_-]{43}$/;
export const KEY_NAME_MAX = 60;
export const KEYS_PER_PERSON = 20;
export const MANAGING = ["people", "keys", "roles", "settings"] as const satisfies readonly (typeof PERMISSION_NAMES)[number][];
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
  hint: z.string(),
  role: z.string(),
  person: z.strictObject({ name: z.string(), email: z.string() }),
  yours: z.boolean(),
  made_at: z.iso.datetime({ offset: true }),
  last_used_at: z.nullable(z.iso.datetime({ offset: true })),
  ends_at: z.nullable(z.iso.datetime({ offset: true })),
  state: z.enum(["working", "turned_off", "ran_out"]),
});
export type Key = z.infer<typeof keySchema>;
export const keysSchema = z.strictObject({
  project: z.strictObject({ key: z.string(), name: z.string() }),
  keys: z.array(keySchema),
  everyone: z.boolean(),
  roles: z.array(z.strictObject({ name: z.string(), givable: z.boolean(), suggested: z.boolean() })),
});
export type Keys = z.infer<typeof keysSchema>;
export const keyMadeSchema = z.strictObject({ key: keySchema, token: z.string() });
export type KeyMade = z.infer<typeof keyMadeSchema>;

export const WIDGET_TOKEN_PREFIX = "ppw_";
export const WIDGET_TOKEN_PATTERN = /^ppw_[A-Za-z0-9_-]{43}$/;
export const WIDGET_TOKEN_DAYS = 30;
export const WIDGET_TOKEN_MESSAGE = "pinpoint:widget-token";

export const reviewLaunchSchema = z.strictObject({
  origin: appAddressSchema,
  code: z.nullable(z.string().check(z.regex(/^[A-Za-z0-9_-]{43}$/))),
});
export type ReviewLaunch = z.infer<typeof reviewLaunchSchema>;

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

export const widgetSignOutSchema = z.strictObject({ ended: howMany });
export type WidgetSignOut = z.infer<typeof widgetSignOutSchema>;
