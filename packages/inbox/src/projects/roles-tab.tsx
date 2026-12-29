// A project's roles (11.6, D-103): the six every project starts with and any its admins make, what
// each may do and how many people have it. Those with `roles` make, change and delete them, never
// putting in a role more than they may do themselves; the Admin role always holds everything.
import { roleInputSchema, roleNameSchema, rolesSchema, type Permission, type ProjectRole, type Roles } from "@pinpointjs/shared/account";
import { Bot, Pencil, Plus, RefreshCw, ServerCrash, ShieldPlus, Trash2 } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { messageOf, send } from "../lib/api";
import { sentence } from "../lib/use-form";
import { Alert } from "../ui/alert";
import { Button } from "../ui/button";
import { Dialog, DialogFoot } from "../ui/dialog";
import { EmptyState } from "../ui/empty-state";
import { Hint } from "../ui/hint";
import { Skeleton } from "../ui/skeleton";
import { TextField } from "../ui/text-field";
import { PERMISSION_GROUPS, shortWords } from "./permission-words";
import type { AreaProps } from "./project-screen";
import { useRead } from "./use-read";

type Editing = { role: ProjectRole | null } | null;

export function RolesTab({ projectKey }: AreaProps) {
  const base = `/api/projects/${encodeURIComponent(projectKey)}/roles`;
  const { read, load } = useRead(base, rolesSchema, "Reading the roles");
  const [editing, setEditing] = useState<Editing>(null);
  const [deleting, setDeleting] = useState<ProjectRole | null>(null);

  if (read.state === "loading") {
    return (
      <section className="panel" aria-busy="true" aria-label="Loading the roles">
        <div className="panel-head">
          <Skeleton width={120} height={24} />
          <Skeleton width={130} height={40} />
        </div>
        <div className="role-grid">
          {[0, 1, 2, 3].map((n) => (
            <div key={n} className="role-card">
              <Skeleton width="50%" height={20} />
              <Skeleton width="80%" />
              <Skeleton width="65%" />
            </div>
          ))}
        </div>
      </section>
    );
  }
  if (read.state === "failed") {
    return (
      <EmptyState tone="danger" icon={<ServerCrash size={20} />} title="The roles could not be read" action={<Button icon={<RefreshCw size={16} aria-hidden="true" />} onClick={() => load()}>Try again</Button>}>
        {read.message}
      </EmptyState>
    );
  }

  const roles = read.data;
  return (
    <div className="area">
      <section className="panel" aria-labelledby="roles-title">
        <div className="panel-head">
          <div className="panel-heading">
            <h2 id="roles-title" className="panel-title">
              Roles
            </h2>
            <span className="count-badge">{roles.roles.length.toLocaleString("en")}</span>
          </div>
          <Button look="primary" icon={<Plus size={16} aria-hidden="true" />} onClick={() => setEditing({ role: null })}>
            Make a role
          </Button>
        </div>
        <p className="soft panel-intro">A role is what someone may do on this project. Change one and everyone with it can do the new set at once.</p>
        <ul className="role-grid">
          {roles.roles.map((role) => (
            <RoleCard key={role.id} role={role} onEdit={() => setEditing({ role })} onDelete={() => setDeleting(role)} />
          ))}
        </ul>
      </section>
      <RoleDialog editing={editing} roles={roles} base={base} onClose={() => setEditing(null)} onSaved={() => load(true)} />
      <DeleteRoleDialog role={deleting} base={base} onClose={() => setDeleting(null)} onDeleted={() => load(true)} />
    </div>
  );
}

function RoleCard({ role, onEdit, onDelete }: { role: ProjectRole; onEdit: () => void; onDelete: () => void }) {
  const people = role.people === 1 ? "1 person" : `${role.people.toLocaleString("en")} people`;
  const keys = role.keys === 1 ? "1 working key" : `${role.keys.toLocaleString("en")} working keys`;
  const holders = role.for_keys ? (role.keys ? keys : "For agent and CI keys") : role.keys ? `${people} and ${keys}` : people;
  return (
    <li className="role-card">
      <div className="role-head">
        <span className="role-name">
          {role.for_keys ? <Bot size={16} aria-hidden="true" className="role-bot" /> : null}
          <b>{role.name}</b>
        </span>
        {role.why_not ? null : (
          <span className="role-actions">
            <Hint text={`Change ${role.name}`}>
              <button type="button" className="icon-button" aria-label={`Change ${role.name}`} onClick={onEdit}>
                <Pencil size={16} aria-hidden="true" />
              </button>
            </Hint>
            <Hint text={`Delete ${role.name}`}>
              <button type="button" className="icon-button icon-danger" aria-label={`Delete ${role.name}`} onClick={onDelete}>
                <Trash2 size={16} aria-hidden="true" />
              </button>
            </Hint>
          </span>
        )}
      </div>
      <span className="role-facts">
        <span className="small soft">{holders}</span>
        {role.default_role ? (
          <Hint text="Every project starts with this role. It can still be changed.">
            <span className="tag" tabIndex={0}>
              Built in
            </span>
          </Hint>
        ) : null}
      </span>
      <ul className="permission-tags" aria-label={`What ${role.name} may do`}>
        {role.permissions.map((p) => (
          <li key={p} className="permission-tag">
            {shortWords(p)}
          </li>
        ))}
      </ul>
      {role.why_not ? <p className="small soft role-locked">{role.why_not}</p> : null}
    </li>
  );
}

function RoleDialog({ editing, roles, base, onClose, onSaved }: { editing: Editing; roles: Roles; base: string; onClose: () => void; onSaved: () => void }) {
  const [shown, setShown] = useState(editing);
  if (editing && editing !== shown) setShown(editing);
  const role = shown?.role ?? null;
  return (
    <Dialog open={editing !== null} onClose={onClose} wide title={role ? `Change ${role.name}` : "Make a role"} intro={role ? "Everyone with this role can do the new set at once." : "Choose what people with it may do. You can only put in what your own role lets you do."}>
      {shown ? <RoleForm key={role?.id ?? "new"} role={role} roles={roles} base={base} onDone={onClose} onSaved={onSaved} /> : null}
    </Dialog>
  );
}

function RoleForm({ role, roles, base, onDone, onSaved }: { role: ProjectRole | null; roles: Roles; base: string; onDone: () => void; onSaved: () => void }) {
  const [name, setName] = useState(role?.name ?? "");
  const [chosen, setChosen] = useState<Set<Permission>>(new Set(role?.permissions ?? []));
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const nameBox = useRef<HTMLInputElement | null>(null);
  const grantable = new Set(roles.grantable);

  const nameParsed = roleNameSchema.safeParse(name);
  const nameWrong = nameParsed.success ? null : sentence(nameParsed.error.issues[0]?.message ?? "");
  const noneChosen = chosen.size === 0 ? "Choose at least one thing the role may do." : null;

  const flip = (permission: Permission) =>
    setChosen((was) => {
      const next = new Set(was);
      if (next.has(permission)) next.delete(permission);
      else next.add(permission);
      return next;
    });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    const parsed = roleInputSchema.safeParse({ name, permissions: [...chosen] });
    if (!parsed.success) {
      if (nameWrong) nameBox.current?.focus();
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      if (role) await send("PUT", `${base}/${encodeURIComponent(role.id)}`, "Changing the role", parsed.data);
      else await send("POST", base, "Making the role", parsed.data);
      onSaved();
      onDone();
    } catch (error) {
      setProblem(messageOf(error));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      {problem ? <Alert>{problem}</Alert> : null}
      <TextField ref={nameBox} label="Name" hint="Such as Designer or Tester." value={name} onChange={(event) => setName(event.target.value)} onBlur={() => setTried(Boolean(name))} error={tried ? nameWrong : null} autoFocus />
      <fieldset className="permission-picker" aria-describedby={tried && noneChosen ? "permissions-wrong" : undefined}>
        <legend className="field-label">What people with it may do</legend>
        {PERMISSION_GROUPS.map((group) => (
          <div key={group.title} className={`permission-group permission-${group.title.toLowerCase()}`}>
            <span className="permission-group-title">{group.title}</span>
            {group.items.map(({ permission, words }) => {
              const mine = grantable.has(permission);
              const box = (
                <label key={permission} className={mine ? "permission-choice" : "permission-choice permission-choice-off"}>
                  <input type="checkbox" checked={chosen.has(permission)} disabled={!mine} onChange={() => flip(permission)} />
                  <span>{words}</span>
                </label>
              );
              return mine ? (
                box
              ) : (
                <Hint key={permission} text="Your own role cannot do this, so you cannot put it in a role.">
                  {box}
                </Hint>
              );
            })}
          </div>
        ))}
        {tried && noneChosen ? (
          <p id="permissions-wrong" className="field-error" role="alert">
            {noneChosen}
          </p>
        ) : null}
      </fieldset>
      <DialogFoot>
        <Button look="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" look="primary" icon={<ShieldPlus size={16} aria-hidden="true" />} busy={busy} busyText="Saving…">
          {role ? "Save the role" : "Make the role"}
        </Button>
      </DialogFoot>
    </form>
  );
}

function DeleteRoleDialog({ role: asked, base, onClose, onDeleted }: { role: ProjectRole | null; base: string; onClose: () => void; onDeleted: () => void }) {
  const [role, setRole] = useState(asked);
  if (asked && asked !== role) setRole(asked);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const close = () => {
    setProblem(null);
    onClose();
  };
  const remove = async () => {
    if (!role) return;
    setBusy(true);
    setProblem(null);
    try {
      await send("DELETE", `${base}/${encodeURIComponent(role.id)}`, "Deleting the role");
      close();
      onDeleted();
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      setBusy(false);
    }
  };
  const inUse = role !== null && role.people + role.keys > 0;
  return (
    <Dialog
      open={asked !== null}
      onClose={close}
      tone="danger"
      title={role ? `Delete ${role.name}?` : "Delete"}
      intro={inUse ? inUseWords(role.people, role.keys) : "Nobody has this role. Deleting it cannot be undone."}
    >
      {problem ? <Alert>{problem}</Alert> : null}
      <DialogFoot>
        <Button look="ghost" onClick={close}>
          {inUse ? "OK" : "Keep it"}
        </Button>
        {inUse ? null : (
          <Button look="danger" icon={<Trash2 size={16} aria-hidden="true" />} busy={busy} busyText="Deleting…" onClick={() => void remove()}>
            Delete
          </Button>
        )}
      </DialogFoot>
    </Dialog>
  );
}

// Who has a role, and what to do before it can be deleted: the server's own words (11.6).
export function inUseWords(people: number, keys: number): string {
  const who = [people === 0 ? null : people === 1 ? "1 person" : `${people} people`, keys === 0 ? null : keys === 1 ? "1 working key" : `${keys} working keys`].filter(Boolean).join(" and ");
  const first = [people === 0 ? null : "give them another role, on the People tab", keys === 0 ? null : `turn ${keys === 1 ? "the key" : "the keys"} off, on the Keys tab`].filter(Boolean).join(", and ");
  return `${who} ${people + keys === 1 ? "has" : "have"} this role. To delete it, ${first}.`;
}
