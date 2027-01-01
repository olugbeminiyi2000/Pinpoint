// The store: the one interface through which the server reads and writes its data (design.md 9.2,
// D-023). Nothing else in the server talks to the database, so another database can be plugged in
// by writing another store. M1 builds the Postgres one (postgres-store.ts).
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

// `comments_left_today` is worked out per person when asked, so a record does not carry it.
export type ProjectRecord = Omit<ProjectSettings, "comments_left_today"> & { id: string; allowedOrigins: string[]; limits: ProjectLimits; pageNames: PageName[] };

export type PersonRecord = { id: string; email: string; name: string };

// A person as sign-in sees them (design.md 11, M3 step 1).
export type AccountRecord = PersonRecord & { owner: boolean; passwordHash: string | null; disabled: boolean };

// The first Owner (11.6): made only while there is no Owner.
export type NewOwner = { email: string; name: string; passwordHash: string };
export type FirstOwnerResult = { person: AccountRecord } | { refused: "owner_exists" | "email_taken" };

// Who did something: a person, or a person through one of their keys (step 4), whose actions are
// shown as "Ada's agent". Claims are a person's: their agents share them, and they may let go of
// anything their agents hold (D-086).
export type Actor = { personId: string; keyId: string | null };

export type CreateComment = {
  projectId: string;
  author: Actor;
  data: NewComment;
  codeLocation: CodeLocation;
  // Made by someone who may mark fixes: it is cleared for agents as it is made (D-220).
  clearedByAuthor?: boolean;
};

// `created` is false when a comment with the same client id was already made: a retry.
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

// A person's role on a project and what it lets them do (design.md 11.6).
export type MemberAccess = { role: string; permissions: Permission[] };

// Who sees the home screen's projects: an Owner sees every project, anyone else those they may view.
export type Viewer = { personId: string; owner: boolean };

// Giving a role: who gets it, on which project, which role (by name), and who gave it (null: a
// command on the server machine). `same`: they had that role already, and nothing was recorded.
export type GiveRole = { projectKey: string; personId: string; roleName: string; by: string | null };
export type GiveRoleResult = "given" | "changed" | "same" | "no_role" | "no_project";

export type ChangePage = { items: Change[]; next: string | null };

// ---------- Projects and people (M3 step 3, D-103) ----------

// A project an Owner adds in the inbox; its maker becomes its Admin (11.6).
export type NewTeamProject = NewProject & { by: string };

export type RoleRecord = { id: string; name: string; key: string | null; permissions: Permission[] };
export type RoleWithCount = RoleRecord & { people: number; keys: number };
export type RoleChange = { name: string; permissions: Permission[] };
export type SettingsChange = { name: string; allowedOrigins: string[]; sharedFolders: string[]; limits?: ProjectLimits; pageNames?: PageName[] };
export type MemberRecord = { personId: string; name: string; email: string; since: Date; role: RoleRecord };
export type InviteRecord = { id: string; role: string; madeBy: string | null; expiresAt: Date };

export type NewInvite = { projectKey: string; roleName: string; tokenHash: string; expiresAt: Date; by: string };
// An invite still usable, as its page shows it.
export type InviteFacts = { projectKey: string; projectName: string; role: string; invitedBy: string | null; expiresAt: Date };
// Joining: as the signed-in person, or as a new person with these details.
export type AcceptInvite = { tokenHash: string; as: { personId: string } | { email: string; name: string; passwordHash: string } };
export type AcceptResult =
  | { joined: { person: AccountRecord; projectKey: string } }
  | { refused: "link_used" | "email_taken" }
  | { refused: "already_member"; role: string; projectName: string };

export type CommentRef = { id: string; number: string; projectKey: string };

// ---------- Keys (design.md 11.4, 11.6, M3 step 4) ----------

// A key as its list shows it. `role` is its role's name, kept when the role is deleted.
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
// Making a key: its role by name, and its text only as a hash.
export type NewKey = { projectKey: string; personId: string; roleName: string; name: string; hint: string; tokenHash: string; endsAt: Date | null; by: string };
export type NewKeyResult = KeyRecord | "no_project" | "no_role" | "too_many";
// A key found by its hash, with all a request needs to decide what it may do: its person as
// sign-in sees them, its role's permissions now (null: its role was deleted), and its person's
// own role on its project now (null: they are no longer on it).
export type KeyAuth = {
  id: string;
  projectKey: string;
  person: AccountRecord;
  rolePermissions: Permission[] | null;
  endsAt: Date | null;
  turnedOff: boolean;
  member: MemberAccess | null;
};

// A widget token (design.md 11.2) found by its hash: its person, the project's addresses (a token
// works only from them), and the person's own role on the project now (null: no longer on it).
export type WidgetAuth = {
  id: string;
  projectKey: string;
  allowedOrigins: string[];
  person: AccountRecord;
  expiresAt: Date;
  ended: boolean;
  member: MemberAccess | null;
};
export type NewWidgetToken = { projectKey: string; personId: string; origin: string; tokenHash: string; expiresAt: Date };

// What a list may be narrowed to (D-079). `file` is a file or a folder, matched anywhere in the
// comment's code places; `page` is a path, matched with or without a query after it.
export type CommentFilter = {
  limit: number;
  next?: string | undefined;
  environment?: EnvironmentName | undefined;
  status?: CommentStatus[] | undefined;
  kind?: CommentKind[] | undefined;
  page?: string | undefined;
  file?: string | undefined;
  claimedBy?: string | undefined; // a person's id: only comments they hold (D-086)
  // The inbox's filters (M4 step 1): authors' and claimers' ids, made from `since` up to (not
  // including) `until`, and the page's group (D-150).
  author?: string[] | undefined;
  claimed?: string[] | undefined;
  since?: Date | undefined;
  until?: Date | undefined;
  group?: string | undefined;
  // Search (13.2, D-151): every word must be found, as itself or as one of the project's words
  // close to it (a typo away, or that it starts while it is being typed); and a comment's number.
  words?: SearchedWord[] | undefined;
  number?: number | undefined;
  // For you (D-175): `me` is whoever asks, so the counts can say how many wait on them; `forMe`
  // keeps only those. What waits on a person is FOR_ME below.
  me?: string | undefined;
  forMe?: boolean | undefined;
};

// What waits on a person (D-175), the same in every store:
// - still open (open, being worked on, reopened) and passed on to them, or tagging them;
// - reopened for them: they worked on it last;
// - made by them, and fixed, live or answered: for them to check.
export const FOR_ME_OPEN = ["open", "in_progress", "reopened"] as const;
export const FOR_ME_TO_CHECK = ["fixed", "live", "answered"] as const;
export type SearchedWord = { word: string; close: string[] };

// A page marker of a list ranked by search: the score and the number of the last comment given.
export const rankedCursorFor = (score: number, number: number): string => `r${score}.${number}`;
export function fromRankedCursor(cursor: string): { score: number; number: number } {
  const m = /^r(0|[1-9][0-9]{0,6})\.([1-9][0-9]{0,9})$/.exec(cursor);
  if (!m) throw new BadCursor();
  return { score: Number(m[1]), number: Number(m[2]) };
}
// The parts of a filter the inbox's counts leave out one at a time (commentFacets).
export type FacetName = "status" | "kind" | "environment" | "group" | "author" | "claimed";

// The comment's state a refused change is explained from.
export type MoveRefused = { status: CommentStatus; kind: CommentKind; claimedByActor: boolean; authoredByActor: boolean; holdsIt: boolean };
// Why a pass was refused (D-155): the comment is closed (accepted or won't do), or it has been
// passed on as many times as the project allows.
// Or someone else is working on it (D-177) and the passer may not move others' work on.
export type PassRefused = { why: "closed"; status: CommentStatus } | { why: "limit"; passes: number } | { why: "held" };
// Why an extra was refused (D-156): the comment has as many as the project allows.
export type ExtraRefused = { why: "limit"; count: number };
// An image to add to a comment, its bytes already kept under storageKey.
export type NewExtraImage = { id: string; commentId: string; actor: Actor; storageKey: string; width: number; height: number; bytes: number };
// Where an extra image's bytes are kept, and whose project it is, to show it.
export type ExtraFile = { id: string; storageKey: string; projectKey: string };
// Someone a comment may be passed on to.
export type PassTarget = { id: string; name: string };
// A commit named in a message (12.4): its full id and the message's first line, the note.
export type NamedCommit = { commit: string; line: string };
export type EnvironmentStanding = { liveCommit: string | null; liveSince: Date | null; waitingFixes: string[] };
// `included`: the deployed commit, the commits that went out with it, and the waiting fixes it holds.
export type NewDeploy = { commit: string; previous: string | null; included: string[] };

// A review build's list as CI sends it (design.md 4.6, D-018, M3 step 7).
export type BuildList = { commit: string; changed: boolean; builtAt: string; files: { code: string; file: string; piece: string }[] };
export type PieceFile = Pick<Piece, "file" | "elements">;
// A comment made on a build whose places were not known yet: placed when the build is complete.
export type WaitingComment = { id: string; anchor: Anchor };

export interface Store {
  // Makes the project if it is missing, or brings its settings up to date. A project with no
  // roles gets the default ones (access/permissions.ts).
  saveProject(project: NewProject): Promise<ProjectRecord>;
  findProject(key: string): Promise<ProjectRecord | null>;
  // Every origin any project allows (CORS, design.md 11.5).
  allowedOrigins(): Promise<string[]>;
  // Makes the person if no one has the email yet.
  savePerson(email: string, name: string): Promise<PersonRecord>;
  // A person's light or dark and main colour (D-180); the defaults for one who never chose.
  appearanceOf(personId: string): Promise<Appearance>;
  saveAppearance(personId: string, appearance: Appearance): Promise<void>;

  // ---------- Signing in (design.md 11, M3 step 1) ----------
  findAccount(email: string): Promise<AccountRecord | null>;
  hasOwner(): Promise<boolean>;
  // Makes the first Owner, in one step: two setups at the same moment cannot both pass. Recorded.
  createFirstOwner(owner: NewOwner): Promise<FirstOwnerResult>;
  // Makes an existing person an Owner, and records who did (null: the server machine); false when
  // nobody has the email.
  makeOwner(email: string, by: string | null): Promise<boolean>;
  // Sessions are found by the SHA-256 of their token; an expired one, or one of a turned-off
  // person, finds nobody.
  createSession(personId: string, tokenHash: string, expiresAt: Date): Promise<void>;
  findSession(tokenHash: string): Promise<AccountRecord | null>;
  deleteSession(tokenHash: string): Promise<void>;
  // A one-time link to choose a new password, valid until `expiresAt`. Recorded, with who made it.
  createPasswordReset(personId: string, tokenHash: string, expiresAt: Date, by: string | null): Promise<void>;
  findPasswordReset(tokenHash: string): Promise<AccountRecord | null>;
  // Sets the new password and uses the link up, in one step, and signs the person out everywhere.
  // False when the link is unknown, used or expired.
  usePasswordReset(tokenHash: string, passwordHash: string): Promise<boolean>;
  // The projects the viewer may see, how many comments each has, and the viewer's role on each.
  projectCards(viewer: Viewer): Promise<ProjectCard[]>;

  // ---------- Roles (design.md 11.6, M3 step 2) ----------
  // The person's role on the project, read fresh each time: a changed role counts on the next
  // request. Null: they have none there.
  memberAccess(personId: string, projectKey: string): Promise<MemberAccess | null>;
  // Gives a person a role on a project, or changes the one they have, and records it.
  giveRole(input: GiveRole): Promise<GiveRoleResult>;
  // Takes a person off a project, turns off their keys there, and records it; false when they were
  // not on it.
  removeMember(projectKey: string, personId: string, by: string | null): Promise<boolean>;
  // The record of changes, newest first: one project's, or (null) those above projects.
  listChanges(projectKey: string | null, page: { limit: number; next?: string | undefined }): Promise<ChangePage>;
  // How many Owners the server has (11.6: always at least one; the home asks for a second).
  ownerCount(): Promise<number>;

  // ---------- Projects and people (M3 step 3) ----------
  // Makes a project with the default roles, its maker as its Admin, and records it; "key_taken"
  // when a project has the key already.
  createProject(input: NewTeamProject): Promise<ProjectRecord | "key_taken">;
  // The project's roles, the most permissions first, each with how many people have it.
  projectRoles(projectKey: string): Promise<RoleWithCount[]>;
  // A project's own role, recorded. "name_taken": another role has the name.
  createRole(projectKey: string, role: RoleChange, by: string): Promise<RoleRecord | "name_taken" | "no_project">;
  editRole(projectKey: string, roleId: string, role: RoleChange, by: string): Promise<"done" | "name_taken" | "not_found">;
  // Refused while anyone, or any working key, has it (they are moved to another role first, or the
  // keys turned off); its waiting invites go.
  deleteRole(projectKey: string, roleId: string, by: string): Promise<"done" | "in_use" | "not_found">;
  // Changes the name, addresses and folders, and records which changed; false: no such project.
  updateSettings(projectKey: string, change: SettingsChange, by: string): Promise<boolean>;
  // Deletes the project and all it holds; recorded above projects, with its name.
  deleteProject(projectKey: string, by: string): Promise<boolean>;
  // The people on a project, by name.
  members(projectKey: string): Promise<MemberRecord[]>;
  member(projectKey: string, personId: string): Promise<MemberRecord | null>;
  // Invites not yet used, cancelled or expired, newest first.
  pendingInvites(projectKey: string): Promise<InviteRecord[]>;
  // Makes an invite and records it; false when the project has no such role.
  createInvite(input: NewInvite): Promise<boolean>;
  // Cancels a waiting invite and records it; false when there is none by that id on the project.
  cancelInvite(projectKey: string, inviteId: string, by: string): Promise<boolean>;
  findInvite(tokenHash: string): Promise<InviteFacts | null>;
  // Uses the invite up and puts the person on the project with its role, in one step: a link used
  // twice at once works once. A new person is made and can sign in; it is recorded as joined.
  acceptInvite(input: AcceptInvite): Promise<AcceptResult>;

  // ---------- Keys (M3 step 4) ----------
  // Makes a key and records it. "too_many": the person has KEYS_PER_PERSON working there already.
  createKey(input: NewKey): Promise<NewKeyResult>;
  // Finds a key by the SHA-256 of its text, working or not; null: no such key.
  findKey(tokenHash: string): Promise<KeyAuth | null>;
  // The widget signed in (11.2). Ending one by its hash, or all of a person's on a project.
  createWidgetToken(input: NewWidgetToken): Promise<boolean>;
  findWidgetToken(tokenHash: string): Promise<WidgetAuth | null>;
  widgetTokenUsed(id: string): Promise<void>;
  endWidgetToken(id: string): Promise<void>;
  // Recorded as done by `by`, when any were ended.
  endWidgetTokens(projectKey: string, personId: string, by: string): Promise<number>;
  // Notes that the key was used now, at most once a minute (it is written on every request).
  keyUsed(keyId: string): Promise<void>;
  // A project's keys, working ones first and newest first: one person's, or (null) everyone's.
  listKeys(projectKey: string, personId: string | null): Promise<KeyRecord[]>;
  findKeyOn(projectKey: string, keyId: string): Promise<KeyRecord | null>;
  // Turns a working key off and records it; false when there is none by that id, or it is off.
  turnOffKey(projectKey: string, keyId: string, by: string): Promise<boolean>;

  createComment(input: CreateComment): Promise<CreateCommentResult>;
  // `number` is the full number, "SAMPLE-12".
  getComment(number: string): Promise<Comment | null>;
  findCommentRef(number: string): Promise<CommentRef | null>;
  // Newest first, paged by cursor (design.md 9.3), narrowed by the filter.
  listComments(projectKey: string, filter: CommentFilter): Promise<PageOf<CommentSummary>>;
  // The pins of one page (6.6, D-157): the newest `limit` comments made on the page (its path, with
  // any query) in one place, of any status, each saying the asker's part in it (`me`: a person's id).
  pinsOn(projectKey: string, environment: EnvironmentName, page: string, me: string, limit: number): Promise<Pins>;
  // How many comments each choice of the inbox's filters would show, each part counted with every
  // other part of the filter applied but its own (M4 step 1).
  commentFacets(projectKey: string, filter: CommentFilter): Promise<CommentFacets>;
  // Gives every comment without a page group its group (D-150): run at start, for comments made
  // before groups were kept.
  fillPageGroups(): Promise<void>;
  // Every word the project's comments are found by, once each: what typos are matched against (D-151).
  projectWords(projectKey: string): Promise<string[]>;
  // Gives every comment without words in the search index its words, from itself and its thread:
  // run at start, for comments made before the index was kept.
  fillSearchWords(): Promise<void>;

  // Adds a reply to the thread.
  addReply(commentId: string, actor: Actor, text: string): Promise<void>;
  // Clears a comment for agents (D-220): a "cleared" line in its thread. False when it already was.
  clearForAgents(commentId: string, actor: Actor): Promise<boolean>;
  // Which of these comments of a project are cleared for agents, by number ("SAMPLE-12").
  clearedAmong(projectKey: string, numbers: readonly string[]): Promise<Set<string>>;
  // Makes a status change in one step (status-rules.ts): only if the comment's status is still one
  // of `move.from` (and its kind and claimer fit), it moves to `move.to` and the event is added.
  // Two changes at the same moment cannot both pass: the second sees the first one's status.
  // Returns null when done, or the state that stopped it.
  moveComment(commentId: string, actor: Actor, move: Move): Promise<MoveRefused | null>;
  // Passes a comment on to `to` with a note, in one step (D-155): unless it is closed, or has been
  // passed on `most` times already (null: no limit), it is with `to` now and the thread says so.
  // Its status and who is working on it stay. Returns null when done, or why not.
  passComment(commentId: string, actor: Actor, to: string, note: string, most: number | null, anyone: boolean): Promise<PassRefused | null>;
  // Adds a link, or an image already kept, to a comment, in one step with its thread line (D-156):
  // unless it has `most` extras already, counted with the comment held so two at once are counted
  // one after the other. Returns null when done, or why not.
  addLink(commentId: string, actor: Actor, url: string, label: string | null, most: number): Promise<ExtraRefused | null>;
  addExtraImage(image: NewExtraImage, most: number): Promise<ExtraRefused | null>;
  // An extra image's file, or null when there is no image extra with that id.
  findExtraImage(id: string): Promise<ExtraFile | null>;
  // Who a project's comments may be passed on to: its people whose role lets them see comments, and
  // the Owners, all able to sign in, by name.
  passTargets(projectKey: string): Promise<PassTarget[]>;
  // Links a commit named in a message, in one step (12.4, D-113): unless this commit was linked or
  // mentioned on the comment before ("already"), `plan` is asked what to do with the comment as it
  // stands now (status-rules.ts planCommit), then the fix is linked (claimed first if asked) or the
  // mention added. "live": linked, and its commit is already deployed where the comment was made.
  linkCommit(
    commentId: string,
    actor: Actor,
    named: NamedCommit,
    plan: (state: CommitState) => CommitPlan,
  ): Promise<"fixed" | "live" | "mentioned" | "already">;
  // How many comments each environment of the project has; environments with none are left out.
  environmentCounts(projectKey: string): Promise<{ environment: EnvironmentName; count: number }[]>;

  // Records a picture once per comment and kind; a second one of the same kind keeps the first,
  // and the record kept is returned.
  addPicture(picture: NewPicture): Promise<{ picture: PictureRecord; created: boolean }>;
  findPicture(id: string): Promise<PictureRecord | null>;

  // Review builds (M3 step 7). Saves a commit's list of files, replacing an earlier list of the
  // same commit, and answers the fingerprints of the pieces not stored yet.
  saveBuild(projectId: string, list: BuildList): Promise<string[]>;
  // Whether a build of the project lists this piece: only those may be sent.
  pieceListed(projectId: string, fingerprint: string): Promise<boolean>;
  // Stores a piece once; false when it was already there (the same fingerprint, the same piece).
  savePiece(fingerprint: string, piece: Piece): Promise<boolean>;
  // The commits of the project's builds that list this piece and now have every piece stored.
  buildsCompletedBy(projectId: string, fingerprint: string): Promise<string[]>;
  // The stored pieces of a commit's build for these file codes, by file code.
  buildPieces(projectId: string, commit: string, codes: string[]): Promise<Map<string, PieceFile>>;
  // Comments made on this commit whose places are not known yet, and setting their places.
  waitingComments(projectId: string, commit: string): Promise<WaitingComment[]>;
  placeComment(commentId: string, location: CodeLocation): Promise<void>;

  // ---------- Deploys (design.md 12.3, M3 step 8) ----------
  // Where a deployed environment stands: its live commit, and the fix commits of its fixed comments.
  environmentState(projectId: string, environment: DeployedEnvironment): Promise<EnvironmentStanding>;
  // Records a deploy: the environment's live commit, and every commit it now holds.
  recordDeploy(projectId: string, environment: DeployedEnvironment, deploy: NewDeploy, actor: Actor): Promise<void>;
  // Every fixed comment made on the environment whose fix commit it holds becomes live, each with a
  // `fix_live` thread line; answers their numbers (without the project key), smallest first.
  makeLive(projectId: string, environment: DeployedEnvironment): Promise<number[]>;

  // ---------- Limits (design.md 9.5, M3 step 9) ----------
  // How many comments a person has made on the project since `since` (the start of the UTC day).
  commentsSince(projectId: string, personId: string, since: Date): Promise<number>;
  // Comments still waiting for a fix whose leading place or drawn place is one of `files`, oldest
  // first, the first `most`, and how many in all (the reminder after a commit, D-123).
  waitingAt(projectId: string, files: string[], most: number): Promise<{ comments: WaitingForFix[]; total: number }>;
  // Whether a comment with this client id is already saved: a retry is never counted or refused.
  hasClientComment(projectId: string, clientId: string): Promise<boolean>;
  // The bytes the project's kept pictures take.
  spaceUsed(projectId: string): Promise<number>;
  // Marks a comment's whole-screen picture as refused for want of space.
  leaveOutScreen(commentId: string): Promise<void>;
  // Whole-screen pictures of comments fixed (or live, or accepted) more than their project's
  // number of days before `now`, still kept.
  expiredScreens(now: Date): Promise<{ id: string; storageKey: string }[]>;
  // Marks a picture removed; its file is deleted by the caller.
  removePicture(id: string): Promise<void>;

  // ---------- The database itself (D-127, D-130) ----------
  // Which database the store is on, and what it relies on that this database does not do, each
  // tried on the store's own tables and leaving nothing behind. The server will not start when
  // anything is missing.
  checkDatabase(): Promise<DatabaseCheck>;

  close(): Promise<void>;
}

// Whether Pinpoint was tested on a database: on the database itself, on a look-alike that speaks
// another's language with an engine of its own, or neither, so it was only checked at start.
export type DatabaseGroup = "tested" | "tested look-alike" | "not tested";

export type DatabaseCheck = {
  name: string; // "PostgreSQL", "TiDB", "MariaDB"
  version: string; // "17.2", "8.5.3"
  group: DatabaseGroup;
  // What the store relies on and this database does not do, in plain words; empty when nothing is.
  missing: string[];
};


// A page marker (`next`) this store did not give out.
export class BadCursor extends Error {
  constructor() {
    super("That page marker is not one this server gave out.");
  }
}
