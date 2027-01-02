import type {
  Change,
  CodeLocation,
  Comment,
  CommentKind,
  CommentStatus,
  CommentFacets,
  CommentSummary,
  EnvironmentName,
  NewComment,
  PageName,
  PageOf,
  Permission,
  Picture,
  Pins,
  PictureKind,
  WaitingForFix,
  ProjectCard,
  ProjectLimits,
  ProjectSettings,
} from "@pinpointjs/shared";
import type { Anchor, Appearance, DeployedEnvironment, Piece } from "@pinpointjs/shared";
import type { CommitPlan, CommitState, Move } from "../comment/status-rules";

export type NewProject = {
  key: string;
  name: string;
  allowedOrigins: string[];
  sharedFolders: string[];
  commentMaxChars?: number;
};

export type ProjectRecord = Omit<ProjectSettings, "comments_left_today"> & { id: string; allowedOrigins: string[]; limits: ProjectLimits; pageNames: PageName[] };

export type PersonRecord = { id: string; email: string; name: string };

export type AccountRecord = PersonRecord & { owner: boolean; passwordHash: string | null; disabled: boolean };

export type NewOwner = { email: string; name: string; passwordHash: string };
export type FirstOwnerResult = { person: AccountRecord } | { refused: "owner_exists" | "email_taken" };

export type Actor = { personId: string; keyId: string | null };

export type CreateComment = {
  projectId: string;
  author: Actor;
  data: NewComment;
  codeLocation: CodeLocation;
  clearedByAuthor?: boolean;
};

export type CreateCommentResult = { comment: Comment; created: boolean };

export type NewPicture = {
  id: string;
  commentId: string;
  kind: PictureKind;
  storageKey: string;
  width: number;
  height: number;
  bytes: number;
  mixed: boolean;
};

export type PictureRecord = Picture & { storageKey: string; commentId: string; projectKey: string };

export type MemberAccess = { role: string; permissions: Permission[] };

export type Viewer = { personId: string; owner: boolean };

export type GiveRole = { projectKey: string; personId: string; roleName: string; by: string | null };
export type GiveRoleResult = "given" | "changed" | "same" | "no_role" | "no_project";

export type ChangePage = { items: Change[]; next: string | null };

export type NewTeamProject = NewProject & { by: string };

export type RoleRecord = { id: string; name: string; key: string | null; permissions: Permission[] };
export type RoleWithCount = RoleRecord & { people: number; keys: number };
export type RoleChange = { name: string; permissions: Permission[] };
export type SettingsChange = { name: string; allowedOrigins: string[]; sharedFolders: string[]; limits?: ProjectLimits; pageNames?: PageName[] };
export type MemberRecord = { personId: string; name: string; email: string; since: Date; role: RoleRecord };
export type InviteRecord = { id: string; role: string; madeBy: string | null; expiresAt: Date };

export type NewInvite = { projectKey: string; roleName: string; tokenHash: string; expiresAt: Date; by: string };
export type InviteFacts = { projectKey: string; projectName: string; role: string; invitedBy: string | null; expiresAt: Date };
export type AcceptInvite = { tokenHash: string; as: { personId: string } | { email: string; name: string; passwordHash: string } };
export type AcceptResult =
  | { joined: { person: AccountRecord; projectKey: string } }
  | { refused: "link_used" | "email_taken" }
  | { refused: "already_member"; role: string; projectName: string };

export type CommentRef = { id: string; number: string; projectKey: string };

export type KeyRecord = {
  id: string;
  name: string;
  hint: string;
  role: string;
  person: PersonRecord;
  madeAt: Date;
  lastUsedAt: Date | null;
  endsAt: Date | null;
  turnedOffAt: Date | null;
};
export type NewKey = { projectKey: string; personId: string; roleName: string; name: string; hint: string; tokenHash: string; endsAt: Date | null; by: string };
export type NewKeyResult = KeyRecord | "no_project" | "no_role" | "too_many";
export type KeyAuth = {
  id: string;
  projectKey: string;
  person: AccountRecord;
  rolePermissions: Permission[] | null;
  endsAt: Date | null;
  turnedOff: boolean;
  member: MemberAccess | null;
};

export type WidgetAuth = {
  origin: string;
  id: string;
  projectKey: string;
  allowedOrigins: string[];
  person: AccountRecord;
  expiresAt: Date;
  ended: boolean;
  member: MemberAccess | null;
};
export type NewWidgetToken = { projectKey: string; personId: string; origin: string; tokenHash: string; expiresAt: Date };

export type CommentFilter = {
  limit: number;
  next?: string | undefined;
  environment?: EnvironmentName | undefined;
  status?: CommentStatus[] | undefined;
  kind?: CommentKind[] | undefined;
  page?: string | undefined;
  file?: string | undefined;
  claimedBy?: string | undefined;
  author?: string[] | undefined;
  claimed?: string[] | undefined;
  since?: Date | undefined;
  until?: Date | undefined;
  group?: string | undefined;
  words?: SearchedWord[] | undefined;
  number?: number | undefined;
  me?: string | undefined;
  forMe?: boolean | undefined;
};

export const FOR_ME_OPEN = ["open", "in_progress", "reopened"] as const;
export const FOR_ME_TO_CHECK = ["fixed", "live", "answered"] as const;
export type SearchedWord = { word: string; close: string[] };

export const rankedCursorFor = (score: number, number: number): string => `r${score}.${number}`;
export function fromRankedCursor(cursor: string): { score: number; number: number } {
  const m = /^r(0|[1-9][0-9]{0,6})\.([1-9][0-9]{0,9})$/.exec(cursor);
  if (!m) throw new BadCursor();
  return { score: Number(m[1]), number: Number(m[2]) };
}
export type FacetName = "status" | "kind" | "environment" | "group" | "author" | "claimed";

export type MoveRefused = { status: CommentStatus; kind: CommentKind; claimedByActor: boolean; authoredByActor: boolean; holdsIt: boolean };
export type PassRefused = { why: "closed"; status: CommentStatus } | { why: "limit"; passes: number } | { why: "held" };
export type ExtraRefused = { why: "limit"; count: number };
export type NewExtraImage = { id: string; commentId: string; actor: Actor; storageKey: string; width: number; height: number; bytes: number };
export type ExtraFile = { id: string; storageKey: string; projectKey: string };
export type PassTarget = { id: string; name: string };
export type NamedCommit = { commit: string; line: string };
export type EnvironmentStanding = { liveCommit: string | null; liveSince: Date | null; waitingFixes: string[] };
export type NewDeploy = { commit: string; previous: string | null; included: string[] };

export type BuildList = { commit: string; changed: boolean; builtAt: string; files: { code: string; file: string; piece: string }[] };
export type PieceFile = Pick<Piece, "file" | "elements">;
export type WaitingComment = { id: string; anchor: Anchor };

export interface Store {
  saveProject(project: NewProject): Promise<ProjectRecord>;
  findProject(key: string): Promise<ProjectRecord | null>;
  allowedOrigins(): Promise<string[]>;
  savePerson(email: string, name: string): Promise<PersonRecord>;
  appearanceOf(personId: string): Promise<Appearance>;
  saveAppearance(personId: string, appearance: Appearance): Promise<void>;

  findAccount(email: string): Promise<AccountRecord | null>;
  hasOwner(): Promise<boolean>;
  createFirstOwner(owner: NewOwner): Promise<FirstOwnerResult>;
  makeOwner(email: string, by: string | null): Promise<boolean>;
  createSession(personId: string, tokenHash: string, expiresAt: Date): Promise<void>;
  findSession(tokenHash: string): Promise<AccountRecord | null>;
  deleteSession(tokenHash: string): Promise<void>;
  createPasswordReset(personId: string, tokenHash: string, expiresAt: Date, by: string | null): Promise<void>;
  findPasswordReset(tokenHash: string): Promise<AccountRecord | null>;
  usePasswordReset(tokenHash: string, passwordHash: string): Promise<boolean>;
  projectCards(viewer: Viewer): Promise<ProjectCard[]>;

  memberAccess(personId: string, projectKey: string): Promise<MemberAccess | null>;
  giveRole(input: GiveRole): Promise<GiveRoleResult>;
  removeMember(projectKey: string, personId: string, by: string | null): Promise<boolean>;
  listChanges(projectKey: string | null, page: { limit: number; next?: string | undefined }): Promise<ChangePage>;
  ownerCount(): Promise<number>;

  createProject(input: NewTeamProject): Promise<ProjectRecord | "key_taken">;
  projectRoles(projectKey: string): Promise<RoleWithCount[]>;
  createRole(projectKey: string, role: RoleChange, by: string): Promise<RoleRecord | "name_taken" | "no_project">;
  editRole(projectKey: string, roleId: string, role: RoleChange, by: string): Promise<"done" | "name_taken" | "not_found">;
  deleteRole(projectKey: string, roleId: string, by: string): Promise<"done" | "in_use" | "not_found">;
  updateSettings(projectKey: string, change: SettingsChange, by: string): Promise<boolean>;
  deleteProject(projectKey: string, by: string): Promise<boolean>;
  members(projectKey: string): Promise<MemberRecord[]>;
  member(projectKey: string, personId: string): Promise<MemberRecord | null>;
  pendingInvites(projectKey: string): Promise<InviteRecord[]>;
  createInvite(input: NewInvite): Promise<boolean>;
  cancelInvite(projectKey: string, inviteId: string, by: string): Promise<boolean>;
  findInvite(tokenHash: string): Promise<InviteFacts | null>;
  acceptInvite(input: AcceptInvite): Promise<AcceptResult>;

  createKey(input: NewKey): Promise<NewKeyResult>;
  findKey(tokenHash: string): Promise<KeyAuth | null>;
  createWidgetToken(input: NewWidgetToken): Promise<boolean>;
  findWidgetToken(tokenHash: string): Promise<WidgetAuth | null>;
  exchangeReviewCode(codeHash: string, tokenHash: string, now: Date, expiresAt: Date): Promise<boolean>;
  widgetTokenUsed(id: string): Promise<void>;
  endWidgetToken(id: string): Promise<void>;
  endWidgetTokens(projectKey: string, personId: string, by: string): Promise<number>;
  keyUsed(keyId: string): Promise<void>;
  listKeys(projectKey: string, personId: string | null): Promise<KeyRecord[]>;
  findKeyOn(projectKey: string, keyId: string): Promise<KeyRecord | null>;
  turnOffKey(projectKey: string, keyId: string, by: string): Promise<boolean>;

  createComment(input: CreateComment): Promise<CreateCommentResult>;
  getComment(number: string): Promise<Comment | null>;
  findCommentRef(number: string): Promise<CommentRef | null>;
  listComments(projectKey: string, filter: CommentFilter): Promise<PageOf<CommentSummary>>;
  pinsOn(projectKey: string, environment: EnvironmentName, page: string, me: string, limit: number): Promise<Pins>;
  commentFacets(projectKey: string, filter: CommentFilter): Promise<CommentFacets>;
  fillPageGroups(): Promise<void>;
  projectWords(projectKey: string): Promise<string[]>;
  fillSearchWords(): Promise<void>;

  addReply(commentId: string, actor: Actor, text: string): Promise<void>;
  clearForAgents(commentId: string, actor: Actor): Promise<boolean>;
  clearedAmong(projectKey: string, numbers: readonly string[]): Promise<Set<string>>;
  moveComment(commentId: string, actor: Actor, move: Move): Promise<MoveRefused | null>;
  passComment(commentId: string, actor: Actor, to: string, note: string, most: number | null, anyone: boolean): Promise<PassRefused | null>;
  addLink(commentId: string, actor: Actor, url: string, label: string | null, most: number): Promise<ExtraRefused | null>;
  addExtraImage(image: NewExtraImage, most: number): Promise<ExtraRefused | null>;
  findExtraImage(id: string): Promise<ExtraFile | null>;
  passTargets(projectKey: string): Promise<PassTarget[]>;
  linkCommit(
    commentId: string,
    actor: Actor,
    named: NamedCommit,
    plan: (state: CommitState) => CommitPlan,
  ): Promise<"fixed" | "live" | "mentioned" | "already">;
  environmentCounts(projectKey: string): Promise<{ environment: EnvironmentName; count: number }[]>;

  addPicture(picture: NewPicture): Promise<{ picture: PictureRecord; created: boolean }>;
  findPicture(id: string): Promise<PictureRecord | null>;

  saveBuild(projectId: string, list: BuildList): Promise<string[]>;
  pieceListed(projectId: string, fingerprint: string): Promise<boolean>;
  savePiece(fingerprint: string, piece: Piece): Promise<boolean>;
  buildsCompletedBy(projectId: string, fingerprint: string): Promise<string[]>;
  buildPieces(projectId: string, commit: string, codes: string[]): Promise<Map<string, PieceFile>>;
  waitingComments(projectId: string, commit: string): Promise<WaitingComment[]>;
  placeComment(commentId: string, location: CodeLocation): Promise<void>;

  environmentState(projectId: string, environment: DeployedEnvironment): Promise<EnvironmentStanding>;
  recordDeploy(projectId: string, environment: DeployedEnvironment, deploy: NewDeploy, actor: Actor): Promise<void>;
  makeLive(projectId: string, environment: DeployedEnvironment): Promise<number[]>;

  commentsSince(projectId: string, personId: string, since: Date): Promise<number>;
  waitingAt(projectId: string, files: string[], most: number): Promise<{ comments: WaitingForFix[]; total: number }>;
  hasClientComment(projectId: string, clientId: string): Promise<boolean>;
  spaceUsed(projectId: string): Promise<number>;
  leaveOutScreen(commentId: string): Promise<void>;
  expiredScreens(now: Date): Promise<{ id: string; storageKey: string }[]>;
  removePicture(id: string): Promise<void>;

  checkDatabase(): Promise<DatabaseCheck>;

  close(): Promise<void>;
}

export type DatabaseGroup = "tested" | "tested look-alike" | "not tested";

export type DatabaseCheck = {
  name: string;
  version: string;
  group: DatabaseGroup;
  missing: string[];
};

export class BadCursor extends Error {
  constructor() {
    super("That page marker is not one this server gave out.");
  }
}
