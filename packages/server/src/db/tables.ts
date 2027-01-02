import type { AppContext, Anchor, CHANGE_KINDS, CodeLocation, CommentKind, CommentStatus, EnvironmentName, ErrorRecord, PageName, PictureKind, PieceElement, RequestRecord, StepRecord, Viewport } from "@pinpointjs/shared";
import type { ColumnType, Generated, Selectable } from "kysely";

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
  page_names: ColumnType<PageName[] | null, string | undefined, string>;
  next_comment_number: Generated<number>;
  comment_max_chars: Generated<number>;
  comments_per_day: ColumnType<number | null, number | null | undefined, number | null>;
  space_limit_bytes: Generated<number>;
  fixed_pictures_keep_days: number | null;
  passes_most: MaybeNull<number>;
  extras_most: Generated<number>;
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
  password_hash: string | null;
  owner: Generated<boolean>;
  created_at: Generated<Date>;
  disabled_at: Time | null;
  theme: string | null;
  accent: string | null;
  tint: Generated<boolean>;
}

export interface SessionTable {
  id: Generated<string>;
  person_id: string;
  token_hash: string;
  created_at: Generated<Date>;
  expires_at: Time;
}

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
  client_id: string;
  environment_id: string;
  commit: string | null;
  changed: boolean;
  author_id: string;
  author_key_id: string | null;
  kind: CommentKind;
  status: Generated<CommentStatus>;
  title: string | null;
  text: string;
  page_url: string;
  page_path: string;
  page_group: Generated<string>;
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
  claimed_by: string | null;
  claimed_key_id: string | null;
  fix_commit: string | null;
  passed_to: MaybeNull<string>;
  screen_left_out: "no_space" | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface EventTable {
  id: Generated<string>;
  comment_id: string;
  actor_person_id: string | null;
  actor_key_id: string | null;
  type: EventType;
  text: string | null;
  from_status: string | null;
  to_status: string | null;
  commit: string | null;
  to_person_id: MaybeNull<string>;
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
  mixed: Generated<boolean>;
  removed_at: Time | null;
  created_at: Generated<Date>;
}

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
  added_key_id: string | null;
  created_at: Generated<Date>;
}

export interface RoleTable {
  id: Generated<string>;
  project_id: string;
  key: string | null;
  name: string;
  permissions: string[];
  created_at: Generated<Date>;
}

export interface MembershipTable {
  id: Generated<string>;
  project_id: string;
  person_id: string;
  role_id: string;
  created_at: Generated<Date>;
}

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

export interface BuildTable {
  id: Generated<string>;
  project_id: string;
  commit: string;
  changed: boolean;
  built_at: Time;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface PieceTable {
  fingerprint: string;
  file: string;
  elements: Json<PieceElement[]>;
  no_root: string[];
  created_at: Generated<Date>;
}

export interface CommentWordTable {
  comment_id: string;
  project_id: string;
  word: string;
  weight: number;
}

export interface BuildFileTable {
  build_id: string;
  file_code: string;
  file: string;
  piece_fingerprint: string;
}

export interface DeployTable {
  id: Generated<string>;
  environment_id: string;
  commit: string;
  previous_commit: string | null;
  by_person_id: string | null;
  by_key_id: string | null;
  deployed_at: Generated<Date>;
}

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
