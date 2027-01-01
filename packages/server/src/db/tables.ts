// The database tables (design.md 10), as the SQL store sees them through Kysely (D-125). The tables
// themselves are made by the migrations (migrations/postgres/); this file only tells TypeScript what
// each row holds, so a wrong column name or type is caught before the query runs.
//
// Columns keep their database names (snake_case). `Generated` marks a column the database fills
// when a row is made without it (an id, a time, a default). JSON documents are read as their shape
// and written as JSON text.
// M1 has the tables a local comment needs; M3 step 1 adds sign-in (sessions, password resets), step 2
// roles, memberships and the record of changes, step 3 invites, step 4 keys, step 5 widget tokens,
// step 7 builds and pieces (manifests from CI), step 8 deploys, step 9 limits.
import type { AppContext, Anchor, CHANGE_KINDS, CodeLocation, CommentKind, CommentStatus, EnvironmentName, ErrorRecord, PageName, PictureKind, PieceElement, RequestRecord, StepRecord, Viewport } from "@pinpointjs/shared";
import type { ColumnType, Generated, Selectable } from "kysely";

// A JSON document: read as its shape, written as JSON text (the store's accent turns it into text).
type Json<T> = ColumnType<T, string, string>;
type Time = ColumnType<Date, Date | string, Date | string>;

type ChangeKind = (typeof CHANGE_KINDS)[number];

export type EventType = "created" | "reply" | "status" | "claimed" | "fix_linked" | "fix_live" | "commit_mentioned" | "passed" | "extra_added" | "tagged" | "cleared";

type MaybeNull<T> = ColumnType<T | null, T | null | undefined, T | null>;

export interface ProjectTable {
  id: Generated<string>;
  key: string;
  name: string;
  allowed_origins: Generated<string[]>;
  shared_folders: Generated<string[]>;
  // D-150. Empty (null) only on MySQL and TiDB, for a project made before the store wrote it (0002).
  page_names: ColumnType<PageName[] | null, string | undefined, string>;
  // The number the next comment gets. Taken and raised in one statement, inside the comment's own
  // transaction, so two comments never share a number (design.md 10).
  next_comment_number: Generated<number>;
  comment_max_chars: Generated<number>;
  // The limits of 9.5 (D-119): comments per reviewer per day (null: none), the space its pictures
  // may take, and how many days whole-screen pictures of fixed comments are kept (null: as long as
  // the comment).
  comments_per_day: ColumnType<number | null, number | null | undefined, number | null>;
  space_limit_bytes: Generated<number>;
  fixed_pictures_keep_days: number | null;
  passes_most: MaybeNull<number>; // D-155: how many times one comment may be passed on; null: no limit
  extras_most: Generated<number>; // D-156: links and images one comment may have added; 5 to start
  created_at: Generated<Date>;
}

export interface EnvironmentTable {
  id: Generated<string>;
  project_id: string;
  name: EnvironmentName;
  base_url: string | null;
  live_commit: string | null;
  live_since: Time | null;
}

export interface PersonTable {
  id: Generated<string>;
  email: string;
  name: string;
  password_hash: string | null; // argon2 (rule 8); null: cannot sign in (local mode's people)
  owner: Generated<boolean>; // Owners hold every permission on every project (design.md 11.6)
  created_at: Generated<Date>;
  disabled_at: Time | null;
  theme: string | null; // D-180: "light" or "dark"; null: like the computer
  accent: string | null; // D-180: the main colour as chosen, #rrggbb; null: Pinpoint's own
  tint: Generated<boolean>; // D-183: the page in the colour too
}

// A signed-in browser (design.md 11, M3 step 1). Only the SHA-256 of its token is kept (rule 8).
export interface SessionTable {
  id: Generated<string>;
  person_id: string;
  token_hash: string;
  created_at: Generated<Date>;
  expires_at: Time;
}

// A one-time link to choose a new password (11.6): kept as a hash, valid for an hour, used once.
export interface PasswordResetTable {
  id: Generated<string>;
  person_id: string;
  token_hash: string;
  created_at: Generated<Date>;
  expires_at: Time;
  used_at: Time | null;
}

export interface CommentTable {
  id: Generated<string>;
  project_id: string;
  number: number;
  client_id: string; // made by the widget once per comment: a retry finds the comment it made
  environment_id: string;
  commit: string | null;
  changed: boolean;
  author_id: string;
  author_key_id: string | null; // made through one of the author's keys: shown as "Ada's agent"
  kind: CommentKind;
  status: Generated<CommentStatus>;
  title: string | null; // null: none given (D-061)
  text: string;
  page_url: string;
  page_path: string;
  page_group: Generated<string>; // D-077, D-150: "" until the server works it out
  page_title: string;
  viewport: Json<Viewport>;
  browser: string;
  app_context: Json<AppContext>;
  anchor: Json<Anchor>;
  plain_name: string;
  tag: string;
  code_location: Json<CodeLocation>;
  requests: Json<RequestRecord[]>;
  errors: Json<ErrorRecord[]>;
  steps: Json<StepRecord[]>;
  claimed_by: string | null; // who claimed it last, kept after it is fixed or answered (12.2)
  claimed_key_id: string | null;
  fix_commit: string | null; // the commit linked as its fix (12.3)
  passed_to: MaybeNull<string>; // who it was last passed on to (D-155)
  screen_left_out: "no_space" | null; // the whole-screen picture was refused: out of space (9.5)
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

// The thread: never edited or deleted, read in time order (design.md 10).
export interface EventTable {
  id: Generated<string>;
  comment_id: string;
  actor_person_id: string | null;
  actor_key_id: string | null; // done through a key: "Ada's agent"
  type: EventType;
  text: string | null;
  from_status: string | null;
  to_status: string | null;
  commit: string | null;
  to_person_id: MaybeNull<string>; // "passed": who it was passed on to (D-155); "claimed": who it was taken over from (D-166)
  // The line's place in its comment's thread, 1 for the first: the thread is read in this order (D-129).
  seq: number;
  created_at: Generated<Date>;
}

export interface PictureTable {
  id: Generated<string>;
  comment_id: string;
  kind: PictureKind;
  storage_key: string;
  width: number;
  height: number;
  bytes: number;
  mixed: Generated<boolean>; // the page changed while it was copied (D-063)
  removed_at: Time | null; // removed from storage some days after its comment was fixed (9.5)
  created_at: Generated<Date>;
}

// A link or small image added to a comment after it was made (D-108, D-156). An image's bytes are
// kept where pictures are, under storage_key.
export interface ExtraTable {
  id: string;
  comment_id: string;
  kind: "link" | "image";
  url: string | null;
  label: string | null;
  storage_key: string | null;
  width: number | null;
  height: number | null;
  bytes: number | null;
  added_by: string;
  added_key_id: string | null; // the key it was added with, by an agent
  created_at: Generated<Date>;
}

// A named set of permissions on one project (design.md 11.6). `key` names a default role.
export interface RoleTable {
  id: Generated<string>;
  project_id: string;
  key: string | null;
  name: string;
  permissions: string[];
  created_at: Generated<Date>;
}

// A person's role on a project: one each. Owners need none.
export interface MembershipTable {
  id: Generated<string>;
  project_id: string;
  person_id: string;
  role_id: string;
  created_at: Generated<Date>;
}

// Who changed people, roles, keys or settings, and when (11.6). Never edited or deleted. `seq`
// orders it and pages it; `project_id` null: a change above projects (Owners).
export interface ChangeRecordTable {
  seq: Generated<number>;
  project_id: string | null;
  by_person_id: string | null;
  what: ChangeKind;
  about_person_id: string | null;
  role: string | null;
  before: string | null;
  note: string | null;
  created_at: Generated<Date>;
}

// A link to join a project with a role (11.3): valid for 7 days, used once, kept as a hash.
export interface InviteTable {
  id: Generated<string>;
  project_id: string;
  role_id: string;
  token_hash: string;
  made_by: string | null;
  created_at: Generated<Date>;
  expires_at: Time;
  used_at: Time | null;
  used_by: string | null;
  cancelled_at: Time | null;
}

// A key for an agent or CI (11.4, 11.6). Never deleted, only turned off; its role's name is kept.
export interface AccessKeyTable {
  id: Generated<string>;
  project_id: string;
  person_id: string;
  role_id: string | null;
  role_name: string;
  name: string;
  hint: string;
  token_hash: string;
  created_at: Generated<Date>;
  last_used_at: Time | null;
  ends_at: Time | null;
  turned_off_at: Time | null;
  turned_off_by: string | null;
}

// The widget signed in on an app's page (11.2): one person, one project, 30 days, kept as a hash.
export interface WidgetTokenTable {
  id: Generated<string>;
  project_id: string;
  person_id: string;
  origin: string;
  token_hash: string;
  created_at: Generated<Date>;
  last_used_at: Time | null;
  expires_at: Time;
  ended_at: Time | null;
}

// Review builds (4.6, D-018): one commit's list of files, each pointing at its piece.
export interface BuildTable {
  id: Generated<string>;
  project_id: string;
  commit: string;
  changed: boolean; // built with changes not in the commit
  built_at: Time; // when the build made its manifest
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

// One file's stamped tags, stored once under the SHA-256 of its text and never changed.
export interface PieceTable {
  fingerprint: string;
  file: string;
  elements: Json<PieceElement[]>;
  no_root: string[];
  created_at: Generated<Date>;
}

// One word of a comment, for search (13.2, D-151): folded and stemmed, with the weight of the best
// place it was found in (search/search-index.ts).
export interface CommentWordTable {
  comment_id: string;
  project_id: string;
  word: string;
  weight: number;
}

// A build's list: file code to path and piece. The piece may not be stored yet while CI sends it.
export interface BuildFileTable {
  build_id: string;
  file_code: string;
  file: string;
  piece_fingerprint: string;
}

// A deploy CI reported (12.3): the commit now live on the environment, and who reported it.
export interface DeployTable {
  id: Generated<string>;
  environment_id: string;
  commit: string;
  previous_commit: string | null;
  by_person_id: string | null;
  by_key_id: string | null;
  deployed_at: Generated<Date>;
}

// Every commit an environment's deploys have held, and the deploy that first held it.
export interface DeployedCommitTable {
  environment_id: string;
  commit: string;
  deploy_id: string;
}

export interface Database {
  project: ProjectTable;
  environment: EnvironmentTable;
  person: PersonTable;
  session: SessionTable;
  password_reset: PasswordResetTable;
  comment: CommentTable;
  event: EventTable;
  picture: PictureTable;
  extra: ExtraTable;
  role: RoleTable;
  membership: MembershipTable;
  change_record: ChangeRecordTable;
  invite: InviteTable;
  access_key: AccessKeyTable;
  widget_token: WidgetTokenTable;
  build: BuildTable;
  piece: PieceTable;
  build_file: BuildFileTable;
  deploy: DeployTable;
  deployed_commit: DeployedCommitTable;
  comment_word: CommentWordTable;
}

export type ProjectRow = Selectable<ProjectTable>;
export type PictureRow = Selectable<PictureTable>;
