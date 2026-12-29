// A project's people (11.3, 11.6; D-103): who is on it and their role, the invites still waiting,
// and, within the four limits, inviting someone, changing a role (saved as it is chosen) and
// removing someone, or signing them out of the widget on the app's pages (step 5). The server says
// what this person may do to whom, so only that is offered.
import { inviteMadeSchema, peopleSchema, widgetSignOutSchema, type InviteMade, type Member, type People } from "@pinpointjs/shared/account";
import { Link2, LogOut, MailPlus, RefreshCw, Search, SearchX, ServerCrash, Trash2, UserMinus, UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { initials } from "../home/app-shell";
import { exactTime, timeAgo } from "../home/project-facts";
import { messageOf, request, send } from "../lib/api";
import { Alert } from "../ui/alert";
import { Button } from "../ui/button";
import { CopyBox } from "../ui/copy-box";
import { Dialog, DialogFoot } from "../ui/dialog";
import { EmptyState } from "../ui/empty-state";
import { Hint } from "../ui/hint";
import { Pager } from "../ui/pager";
import { SelectField } from "../ui/select-field";
import { Skeleton } from "../ui/skeleton";
import { Spinner } from "../ui/spinner";
import type { AreaProps } from "./project-screen";
import { useRead } from "./use-read";

// Up to this many people show without a search or pages.
export const PEOPLE_AT_ONCE = 10;
const DEFAULT_INVITE_ROLE = "Developer";

export function PeopleTab({ projectKey, projectName }: AreaProps) {
  const base = `/api/projects/${encodeURIComponent(projectKey)}`;
  const { read, load } = useRead(`${base}/people`, peopleSchema, "Reading the people");
  const [inviting, setInviting] = useState(false);
  const [removing, setRemoving] = useState<Member | null>(null);
  const [signingOut, setSigningOut] = useState<Member | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  if (read.state === "loading") return <PeopleSkeleton />;
  if (read.state === "failed") {
    return (
      <EmptyState tone="danger" icon={<ServerCrash size={20} />} title="The people could not be read" action={<Button icon={<RefreshCw size={16} aria-hidden="true" />} onClick={() => load()}>Try again</Button>}>
        {read.message}
      </EmptyState>
    );
  }

  const people = read.data;
  const givable = people.roles.filter((role) => role.givable);
  const changed = () => {
    setProblem(null);
    load(true);
  };

  return (
    <div className="area">
      {problem ? <Alert>{problem}</Alert> : null}
      <section className="panel" aria-labelledby="people-title">
        <div className="panel-head">
          <div className="panel-heading">
            <h2 id="people-title" className="panel-title">
              People
            </h2>
            <span className="count-badge">{people.members.length.toLocaleString("en")}</span>
          </div>
          {givable.length ? (
            <Button look="primary" icon={<UserPlus size={16} aria-hidden="true" />} onClick={() => setInviting(true)}>
              Invite someone
            </Button>
          ) : (
            <Hint text="Your role holds less than every role here, so there is no role you can give.">
              <span tabIndex={0}>
                <Button look="primary" icon={<UserPlus size={16} aria-hidden="true" />} disabled>
                  Invite someone
                </Button>
              </span>
            </Hint>
          )}
        </div>
        {/* An Owner is above every project (11.6): listed only if added (as the Admin of a project
            they added in the inbox, say), and able to do everything either way (D-111). */}
        <p className="soft panel-intro">The server's Owners can do everything on every project, even when they are not listed here.</p>
        <MemberTable people={people} base={base} onChanged={changed} onProblem={setProblem} onRemove={setRemoving} onSignOut={setSigningOut} />
      </section>

      {people.invites.length ? <InviteList people={people} base={base} onChanged={changed} onProblem={setProblem} /> : null}

      <InviteDialog open={inviting} people={people} base={base} onClose={() => setInviting(false)} onMade={() => load(true)} />
      <RemoveDialog member={removing} projectName={projectName} base={base} onClose={() => setRemoving(null)} onRemoved={changed} />
      <SignOutDialog member={signingOut} projectName={projectName} base={base} onClose={() => setSigningOut(null)} />
    </div>
  );
}

function PeopleSkeleton() {
  return (
    <section className="panel" aria-busy="true" aria-label="Loading the people">
      <div className="panel-head">
        <Skeleton width={120} height={24} />
        <Skeleton width={140} height={40} />
      </div>
      {[0, 1, 2].map((n) => (
        <div key={n} className="skeleton-row">
          <Skeleton width={32} height={32} round />
          <span className="skeleton-words">
            <Skeleton width="40%" />
            <Skeleton width="25%" height={12} />
          </span>
          <Skeleton width={140} height={32} />
        </div>
      ))}
    </section>
  );
}

type RowProps = { people: People; base: string; onChanged: () => void; onProblem: (message: string) => void };
type ActionProps = { onRemove: (member: Member) => void; onSignOut: (member: Member) => void };

function MemberTable({ people, base, onChanged, onProblem, onRemove, onSignOut }: RowProps & ActionProps) {
  const [words, setWords] = useState("");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const long = people.members.length > PEOPLE_AT_ONCE;
  const wanted = words.trim().toLowerCase();
  const found = people.members.filter((m) => !wanted || m.name.toLowerCase().includes(wanted) || m.email.toLowerCase().includes(wanted) || m.role.toLowerCase().includes(wanted));
  const pages = Math.max(1, Math.ceil(found.length / perPage));
  const shownPage = Math.min(page, pages);
  const rows = long ? found.slice((shownPage - 1) * perPage, shownPage * perPage) : found;

  return (
    <>
      {long ? (
        <div className="list-tools area-tools">
          <label className="list-search">
            <Search size={16} aria-hidden="true" />
            <span className="visually-hidden">Find someone</span>
            <input
              type="search"
              value={words}
              placeholder="Find someone by name, email or role"
              onChange={(event) => {
                setWords(event.target.value);
                setPage(1);
              }}
            />
          </label>
        </div>
      ) : null}
      {found.length === 0 ? (
        <EmptyState icon={<SearchX size={20} />} title="Nobody matches">
          Nobody on this project is called “{words.trim()}”. Try part of a name, an email or a role.
        </EmptyState>
      ) : (
        <table className="list-table area-table">
          <thead>
            <tr>
              <th scope="col">Person</th>
              <th scope="col">Role</th>
              <th scope="col">On the project since</th>
              <th scope="col">
                <span className="visually-hidden">Sign out or remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((member) => (
              <MemberRow key={member.id} member={member} people={people} base={base} onChanged={onChanged} onProblem={onProblem} onRemove={onRemove} onSignOut={onSignOut} />
            ))}
          </tbody>
        </table>
      )}
      {long && found.length > 0 ? (
        <Pager
          page={shownPage}
          perPage={perPage}
          total={found.length}
          what="people"
          onPage={setPage}
          onPerPage={(n) => {
            setPerPage(n);
            setPage(1);
          }}
        />
      ) : null}
    </>
  );
}

function MemberRow({ member, people, base, onChanged, onProblem, onRemove, onSignOut }: RowProps & ActionProps & { member: Member }) {
  const [saving, setSaving] = useState(false);
  const path = `${base}/people/${encodeURIComponent(member.id)}`;
  // The roles to choose from: those this person may give, and the role held now even if not.
  const choices = people.roles.filter((role) => role.givable || role.name === member.role).map((role) => ({ value: role.name, label: role.name, disabled: !role.givable }));

  const choose = async (role: string) => {
    if (role === member.role) return;
    setSaving(true);
    try {
      await send("PUT", path, "Changing the role", { role });
      onChanged();
    } catch (error) {
      onProblem(messageOf(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <tr>
      <th scope="row">
        <span className="person">
          <span className="avatar avatar-small" aria-hidden="true">
            {initials(member.name)}
          </span>
          <span className="person-words">
            <span className="person-name">
              {member.name}
              {member.you ? <span className="tag">You</span> : null}
            </span>
            <span className="small soft person-email">{member.email}</span>
          </span>
        </span>
      </th>
      <td data-label="Role">
        {member.why_not ? (
          <Hint text={member.why_not}>
            <span className="role-tag" tabIndex={0}>
              {member.role}
            </span>
          </Hint>
        ) : (
          <span className="role-choice">
            <SelectField label={`${member.name}'s role`} hideLabel className="select-small" choices={choices} value={member.role} disabled={saving} onChange={(event) => void choose(event.target.value)} />
            {saving ? <Spinner /> : null}
          </span>
        )}
      </td>
      <td data-label="Since">
        <Hint text={exactTime(member.since)}>
          <span className="soft" tabIndex={0}>
            {timeAgo(member.since)}
          </span>
        </Hint>
      </td>
      <td className="list-go">
        {member.why_not ? null : (
          <span className="role-actions">
            <Hint text={`Sign ${member.name} out of Pinpoint on the app's pages`}>
              <button type="button" className="icon-button" aria-label={`Sign ${member.name} out of Pinpoint on the app's pages`} onClick={() => onSignOut(member)}>
                <LogOut size={16} aria-hidden="true" />
              </button>
            </Hint>
            <Hint text={`Remove ${member.name}`}>
              <button type="button" className="icon-button icon-danger" aria-label={`Remove ${member.name}`} onClick={() => onRemove(member)}>
                <UserMinus size={16} aria-hidden="true" />
              </button>
            </Hint>
          </span>
        )}
      </td>
    </tr>
  );
}

function daysLeft(iso: string): string {
  const days = Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
  return days <= 1 ? "Ends within a day" : `Ends in ${days} days`;
}

function InviteList({ people, base, onChanged, onProblem }: RowProps) {
  const [cancelling, setCancelling] = useState<string | null>(null);
  const cancel = async (id: string) => {
    setCancelling(id);
    try {
      await send("DELETE", `${base}/invites/${encodeURIComponent(id)}`, "Cancelling the invite");
      onChanged();
    } catch (error) {
      onProblem(messageOf(error));
    } finally {
      setCancelling(null);
    }
  };
  return (
    <section className="panel" aria-labelledby="invites-title">
      <div className="panel-head">
        <div className="panel-heading">
          <h2 id="invites-title" className="panel-title">
            Invites waiting
          </h2>
          <span className="count-badge">{people.invites.length.toLocaleString("en")}</span>
        </div>
        <p className="small soft">Each link works once. Cancel one that was sent to the wrong person.</p>
      </div>
      <ul className="invite-list">
        {people.invites.map((invite) => (
          <li key={invite.id} className="invite-row">
            <span className="invite-icon" aria-hidden="true">
              <Link2 size={16} />
            </span>
            <span className="person-words">
              <span>
                Joins as <b>{invite.role}</b>
              </span>
              <span className="small soft">
                {invite.made_by ? `Made by ${invite.made_by.name}. ` : ""}
                <Hint text={exactTime(invite.expires_at)}>
                  <span tabIndex={0}>{daysLeft(invite.expires_at)}</span>
                </Hint>
              </span>
            </span>
            <Button look="ghost" icon={<Trash2 size={16} aria-hidden="true" />} busy={cancelling === invite.id} busyText="Cancelling…" onClick={() => void cancel(invite.id)} aria-label={`Cancel the invite to join as ${invite.role}`}>
              Cancel
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function InviteDialog({ open, people, base, onClose, onMade }: { open: boolean; people: People; base: string; onClose: () => void; onMade: () => void }) {
  const givable = people.roles.filter((role) => role.givable);
  const start = givable.some((role) => role.name === DEFAULT_INVITE_ROLE) ? DEFAULT_INVITE_ROLE : (givable[0]?.name ?? "");
  const [role, setRole] = useState(start);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [made, setMade] = useState<InviteMade | null>(null);

  const close = () => {
    onClose();
    setMade(null);
    setProblem(null);
    setRole(start);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      setMade(await request("POST", `${base}/invites`, inviteMadeSchema, "Making the invite", { role }));
      onMade();
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={close} title={made ? "Send this link" : `Invite someone to ${people.project.name}`} intro={made ? `Whoever opens it can join as ${role}. It works once, until ${exactTime(made.expires_at)}.` : "Pinpoint sends no email: you get a link to send by chat or email yourself."}>
      {made ? (
        <>
          <CopyBox label="Invite link" text={made.link} />
          <p className="small soft">The link is shown only now. If it is lost, cancel the invite and make another.</p>
          <DialogFoot>
            <Button look="primary" onClick={close}>
              Done
            </Button>
          </DialogFoot>
        </>
      ) : (
        <form onSubmit={submit} noValidate>
          {problem ? <Alert>{problem}</Alert> : null}
          <SelectField label="Joins as" hint="What they may do on this project. You can change it later." choices={givable.map((r) => ({ value: r.name, label: r.name }))} value={role} onChange={(event) => setRole(event.target.value)} />
          <DialogFoot>
            <Button look="ghost" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" look="primary" icon={<MailPlus size={16} aria-hidden="true" />} busy={busy} busyText="Making the link…">
              Make the link
            </Button>
          </DialogFoot>
        </form>
      )}
    </Dialog>
  );
}

function RemoveDialog({ member: asked, projectName, base, onClose, onRemoved }: { member: Member | null; projectName: string; base: string; onClose: () => void; onRemoved: () => void }) {
  // The last person asked about, so the words stay while the box closes.
  const [member, setMember] = useState(asked);
  if (asked && asked !== member) setMember(asked);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const close = () => {
    setProblem(null);
    onClose();
  };
  const remove = async () => {
    if (!member) return;
    setBusy(true);
    setProblem(null);
    try {
      await send("DELETE", `${base}/people/${encodeURIComponent(member.id)}`, "Removing the person");
      close();
      onRemoved();
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={asked !== null} onClose={close} tone="danger" title={member ? `Remove ${member.name}?` : "Remove"} intro={`They will no longer see ${projectName} or its comments, and their keys for it stop working. What they wrote stays.`}>
      {problem ? <Alert>{problem}</Alert> : null}
      <DialogFoot>
        <Button look="ghost" onClick={close}>
          Keep them
        </Button>
        <Button look="danger" icon={<UserMinus size={16} aria-hidden="true" />} busy={busy} busyText="Removing…" onClick={() => void remove()}>
          Remove
        </Button>
      </DialogFoot>
    </Dialog>
  );
}

// Signing someone out of the widget on every page of the app at once: for a lost or shared
// computer. They stay on the project and sign in again from the Pinpoint button when they wish.
function SignOutDialog({ member: asked, projectName, base, onClose }: { member: Member | null; projectName: string; base: string; onClose: () => void }) {
  const [member, setMember] = useState(asked);
  if (asked && asked !== member) setMember(asked);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [ended, setEnded] = useState<number | null>(null);
  const close = () => {
    setProblem(null);
    setEnded(null);
    onClose();
  };
  const signOut = async () => {
    if (!member) return;
    setBusy(true);
    setProblem(null);
    try {
      const done = await request("DELETE", `${base}/people/${encodeURIComponent(member.id)}/widget`, widgetSignOutSchema, "Signing them out");
      setEnded(done.ended);
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      setBusy(false);
    }
  };
  const name = member?.name ?? "them";
  if (ended !== null) {
    return (
      <Dialog open={asked !== null} onClose={close} title={ended ? `${name} is signed out` : `${name} was not signed in`} intro={ended ? `Pinpoint on ${projectName}'s pages stopped working for them on ${ended === 1 ? "1 browser" : `${ended.toLocaleString("en")} browsers`}. They sign in again from the Pinpoint button when they wish.` : `They were not signed in to Pinpoint on any of ${projectName}'s pages, so nothing changed.`}>
        <DialogFoot>
          <Button look="primary" onClick={close}>
            Done
          </Button>
        </DialogFoot>
      </Dialog>
    );
  }
  return (
    <Dialog open={asked !== null} onClose={close} title={`Sign ${name} out of Pinpoint on the app's pages?`} intro={`Pinpoint stops working for them on ${projectName}'s pages in every browser they signed in on, for example a lost laptop. They stay on the project, keep their role and can sign in again.`}>
      {problem ? <Alert>{problem}</Alert> : null}
      <DialogFoot>
        <Button look="ghost" onClick={close}>
          Cancel
        </Button>
        <Button look="primary" icon={<LogOut size={16} aria-hidden="true" />} busy={busy} busyText="Signing out…" onClick={() => void signOut()}>
          Sign out
        </Button>
      </DialogFoot>
    </Dialog>
  );
}
