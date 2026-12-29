// The record of who changed the project's people, roles, keys and settings, and when (11.6, D-102,
// D-103, D-105), newest first, in pages. Each entry is one sentence.
import { changesSchema, type Change } from "@pinpointjs/shared/account";
import { Crown, FolderPlus, History, KeyRound, Link2, Link2Off, LogOut, PowerOff, RefreshCw, ServerCrash, Settings, ShieldCheck, Trash2, UserCheck, UserMinus, UserPlus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { exactTime, timeAgo } from "../home/project-facts";
import { Button } from "../ui/button";
import { EmptyState } from "../ui/empty-state";
import { Hint } from "../ui/hint";
import { CursorPager } from "../ui/pager";
import { Skeleton } from "../ui/skeleton";
import type { AreaProps } from "./project-screen";
import { useRead } from "./use-read";

const ICONS: Record<Change["what"], ReactNode> = {
  first_owner: <Crown size={16} />,
  made_owner: <Crown size={16} />,
  password_link: <KeyRound size={16} />,
  role_given: <UserCheck size={16} />,
  role_changed: <UserCheck size={16} />,
  removed: <UserMinus size={16} />,
  project_made: <FolderPlus size={16} />,
  invited: <Link2 size={16} />,
  invite_cancelled: <Link2Off size={16} />,
  joined: <UserPlus size={16} />,
  role_made: <ShieldCheck size={16} />,
  role_edited: <ShieldCheck size={16} />,
  role_deleted: <Trash2 size={16} />,
  settings_changed: <Settings size={16} />,
  project_deleted: <Trash2 size={16} />,
  key_made: <KeyRound size={16} />,
  key_turned_off: <PowerOff size={16} />,
  widget_signed_out: <LogOut size={16} />,
};

// One entry as a sentence: "Ada Lovelace gave Grace Hopper the Developer role."
export function changeWords(change: Change): string {
  const by = change.by?.name ?? "The server machine";
  const about = change.about?.name ?? "someone";
  const role = change.role ?? "a role";
  switch (change.what) {
    case "first_owner":
      return `${about} set up this server and became its first Owner.`;
    case "made_owner":
      return `${by} made ${about} an Owner.`;
    case "password_link":
      return `${by} made a new-password link for ${about}.`;
    case "role_given":
      return change.by && change.about && change.by.name === change.about.name ? `${by} became ${role}.` : `${by} gave ${about} the ${role} role.`;
    case "role_changed":
      return `${by} changed ${about}'s role from ${change.before ?? "another"} to ${role}.`;
    case "removed":
      return `${by} removed ${about}${change.role ? `, who was ${change.role}` : ""}.`;
    case "project_made":
      return `${by} added the project.`;
    case "invited":
      return `${by} made an invite link to join as ${role}.`;
    case "invite_cancelled":
      return `${by} cancelled an invite to join as ${role}.`;
    case "joined":
      return `${about} joined from an invite, as ${role}.`;
    case "role_made":
      return `${by} made the ${role} role.`;
    case "role_edited":
      return change.before ? `${by} changed the ${change.before} role and renamed it ${role}.` : `${by} changed the ${role} role.`;
    case "role_deleted":
      return `${by} deleted the ${role} role.`;
    case "settings_changed":
      return `${by} changed the ${change.note ?? "settings"}.`;
    case "project_deleted":
      return `${by} deleted the project ${change.note ?? ""}.`.replace(" .", ".");
    case "key_made":
      return `${by} made the key “${change.note ?? ""}” with the ${role} role.`;
    case "key_turned_off":
      return change.by && change.about && change.by.name === change.about.name ? `${by} turned off the key “${change.note ?? ""}”.` : `${by} turned off ${about}'s key “${change.note ?? ""}”.`;
    case "widget_signed_out":
      return `${by} signed ${about} out of Pinpoint on the app's pages.`;
  }
}

export function RecordTab({ projectKey }: AreaProps) {
  const [perPage, setPerPage] = useState(10);
  // The cursor of each page reached so far: page 1 has none.
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const page = cursors.length;
  const cursor = cursors[page - 1];
  const path = `/api/projects/${encodeURIComponent(projectKey)}/changes?limit=${perPage}${cursor ? `&next=${encodeURIComponent(cursor)}` : ""}`;
  const { read, load } = useRead(path, changesSchema, "Reading the record");
  const next = read.state === "ready" ? read.data.next : null;

  if (read.state === "failed") {
    return (
      <EmptyState tone="danger" icon={<ServerCrash size={20} />} title="The record could not be read" action={<Button icon={<RefreshCw size={16} aria-hidden="true" />} onClick={() => load()}>Try again</Button>}>
        {read.message}
      </EmptyState>
    );
  }
  if (read.state === "ready" && read.data.items.length === 0 && page === 1) {
    return (
      <EmptyState icon={<History size={20} />} title="Nothing recorded yet">
        Each change to this project's people, roles, keys and settings is written here, with who made it and when.
      </EmptyState>
    );
  }

  return (
    <section className="panel" aria-labelledby="record-title">
      <div className="panel-head">
        <h2 id="record-title" className="panel-title">
          Record of changes
        </h2>
        <p className="small soft">Who changed people, roles, keys and settings, newest first. Nothing here can be edited.</p>
      </div>
      {read.state === "loading" ? (
        <ul className="record-list" aria-busy="true" aria-label="Loading the record">
          {[0, 1, 2, 3, 4].map((n) => (
            <li key={n} className="record-row">
              <Skeleton width={32} height={32} round />
              <span className="skeleton-words">
                <Skeleton width="60%" />
              </span>
              <Skeleton width={70} height={12} />
            </li>
          ))}
        </ul>
      ) : (
        <ul className="record-list">
          {read.data.items.map((change, n) => (
            <li key={`${change.at}-${n}`} className="record-row">
              <span className={`record-icon record-${change.what}`} aria-hidden="true">
                {ICONS[change.what]}
              </span>
              <span className="record-words">{changeWords(change)}</span>
              <Hint text={exactTime(change.at)}>
                <span className="small soft record-when" tabIndex={0}>
                  {timeAgo(change.at)}
                </span>
              </Hint>
            </li>
          ))}
        </ul>
      )}
      <CursorPager
        page={page}
        perPage={perPage}
        shown={read.state === "ready" ? read.data.items.length : 0}
        what="changes"
        more={next !== null}
        onBefore={() => setCursors((list) => list.slice(0, -1))}
        onAfter={() => next && setCursors((list) => [...list, next])}
        onPerPage={(n) => {
          setPerPage(n);
          setCursors([null]);
        }}
      />
    </section>
  );
}
