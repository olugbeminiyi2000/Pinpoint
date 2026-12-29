// A project's keys (11.4, 11.6; M3 step 4, D-105): anyone on the project makes keys for their agents
// and CI, sees when each was last used, and turns their own off; those with `keys` see everyone's
// and may turn any off. A key is shown once, when made. The server says which roles a key may have,
// so only those are offered.
import { KEY_ENDS, KEY_MAX_DAYS, keyInputSchema, keyMadeSchema, keysSchema, type Key, type KeyMade, type Keys } from "@pinpointjs/shared/account";
import { KeyRound, PowerOff, RefreshCw, Search, SearchX, ServerCrash } from "lucide-react";
import { useState, type FormEvent } from "react";
import * as z from "zod/mini";
import { initials } from "../home/app-shell";
import { exactTime, timeAgo } from "../home/project-facts";
import { messageOf, request, send } from "../lib/api";
import { useForm } from "../lib/use-form";
import { Alert } from "../ui/alert";
import { Button } from "../ui/button";
import { CopyBox } from "../ui/copy-box";
import { Dialog, DialogFoot } from "../ui/dialog";
import { EmptyState } from "../ui/empty-state";
import { Hint } from "../ui/hint";
import { Pager } from "../ui/pager";
import { SelectField } from "../ui/select-field";
import { Skeleton } from "../ui/skeleton";
import { TabBar } from "../ui/tab-bar";
import { TextField } from "../ui/text-field";
import type { AreaProps } from "./project-screen";
import { useRead } from "./use-read";

// Up to this many keys show without a search or pages.
export const KEYS_AT_ONCE = 10;

type Whose = "yours" | "everyone";

export function KeysTab({ projectKey }: AreaProps) {
  const base = `/api/projects/${encodeURIComponent(projectKey)}/keys`;
  const { read, load } = useRead(base, keysSchema, "Reading the keys");
  const [making, setMaking] = useState(false);
  const [turning, setTurning] = useState<Key | null>(null);
  const [whose, setWhose] = useState<Whose>("yours");

  if (read.state === "loading") return <KeysSkeleton />;
  if (read.state === "failed") {
    return (
      <EmptyState tone="danger" icon={<ServerCrash size={20} />} title="The keys could not be read" action={<Button icon={<RefreshCw size={16} aria-hidden="true" />} onClick={() => load()}>Try again</Button>}>
        {read.message}
      </EmptyState>
    );
  }

  const keys = read.data;
  const givable = keys.roles.filter((role) => role.givable);
  const yours = keys.keys.filter((key) => key.yours);
  const shown = keys.everyone && whose === "everyone" ? keys.keys : yours;
  const working = (list: Key[]) => list.filter((key) => key.state === "working").length;
  const makeButton = givable.length ? (
    <Button look="primary" icon={<KeyRound size={16} aria-hidden="true" />} onClick={() => setMaking(true)}>
      Make a key
    </Button>
  ) : (
    <Hint text="Your role holds less than every role a key may have, so you cannot make one. Ask one of the project's admins.">
      <span tabIndex={0}>
        <Button look="primary" icon={<KeyRound size={16} aria-hidden="true" />} disabled>
          Make a key
        </Button>
      </span>
    </Hint>
  );

  return (
    <div className="area">
      {keys.keys.length === 0 ? (
        <EmptyState icon={<KeyRound size={20} />} title="No keys yet" action={makeButton}>
          A key lets an agent or CI work on {keys.project.name}'s comments as you, never with more than your role allows. Its work shows as your agent's.
        </EmptyState>
      ) : (
        <section className="panel" aria-labelledby="keys-title">
          <div className="panel-head">
            <div className="panel-heading">
              <h2 id="keys-title" className="panel-title">
                Keys
              </h2>
              <span className="count-badge">{working(keys.keys).toLocaleString("en")}</span>
            </div>
            {makeButton}
          </div>
          <p className="small soft">Each lets an agent or CI work on this project's comments as its person. Turn off any key that is lost or no longer used.</p>
          {keys.everyone ? (
            <TabBar
              label="Whose keys"
              tabs={[
                { value: "yours", label: "Yours", icon: <KeyRound size={16} aria-hidden="true" />, count: working(yours) },
                { value: "everyone", label: "Everyone's", icon: <KeyRound size={16} aria-hidden="true" />, count: working(keys.keys) },
              ]}
              value={whose}
              onChange={setWhose}
            >
              <KeyTable keys={shown} everyone={whose === "everyone"} onTurnOff={setTurning} />
            </TabBar>
          ) : (
            <KeyTable keys={shown} everyone={false} onTurnOff={setTurning} />
          )}
        </section>
      )}
      <MakeKeyDialog open={making} keys={keys} base={base} onClose={() => setMaking(false)} onMade={() => load(true)} />
      <TurnOffDialog asked={turning} base={base} onClose={() => setTurning(null)} onDone={() => load(true)} />
    </div>
  );
}

function KeysSkeleton() {
  return (
    <section className="panel" aria-busy="true" aria-label="Loading the keys">
      <div className="panel-head">
        <Skeleton width={100} height={24} />
        <Skeleton width={130} height={40} />
      </div>
      {[0, 1, 2].map((n) => (
        <div key={n} className="skeleton-row">
          <Skeleton width={32} height={32} round />
          <span className="skeleton-words">
            <Skeleton width="35%" />
            <Skeleton width="20%" height={12} />
          </span>
          <Skeleton width={90} height={24} />
        </div>
      ))}
    </section>
  );
}

const STATE_WORDS: Record<Exclude<Key["state"], "working">, string> = { turned_off: "Turned off", ran_out: "Ran out" };

function endWords(key: Key): string {
  if (key.state !== "working") return STATE_WORDS[key.state];
  if (!key.ends_at) return "No end date";
  const days = Math.ceil((new Date(key.ends_at).getTime() - Date.now()) / 86_400_000);
  return days <= 1 ? "Within a day" : `In ${days} days`;
}

function KeyTable({ keys, everyone, onTurnOff }: { keys: Key[]; everyone: boolean; onTurnOff: (key: Key) => void }) {
  const [words, setWords] = useState("");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const long = keys.length > KEYS_AT_ONCE;
  const wanted = words.trim().toLowerCase();
  const found = keys.filter((k) => !wanted || [k.name, k.role, k.hint, k.person.name, k.person.email].some((text) => text.toLowerCase().includes(wanted)));
  const pages = Math.max(1, Math.ceil(found.length / perPage));
  const shownPage = Math.min(page, pages);
  const rows = long ? found.slice((shownPage - 1) * perPage, shownPage * perPage) : found;

  if (keys.length === 0) {
    return (
      <EmptyState icon={<KeyRound size={20} />} title="You have no keys here">
        Keys you make show here. Those listed under Everyone's belong to other people on the project.
      </EmptyState>
    );
  }

  return (
    <>
      {long ? (
        <div className="list-tools area-tools">
          <label className="list-search">
            <Search size={16} aria-hidden="true" />
            <span className="visually-hidden">Find a key</span>
            <input
              type="search"
              value={words}
              placeholder={everyone ? "Find a key by name, role or person" : "Find a key by name or role"}
              onChange={(event) => {
                setWords(event.target.value);
                setPage(1);
              }}
            />
          </label>
        </div>
      ) : null}
      {found.length === 0 ? (
        <EmptyState icon={<SearchX size={20} />} title="No key matches">
          No key here has “{words.trim()}” in its name, role{everyone ? " or person" : ""}.
        </EmptyState>
      ) : (
        <table className="list-table area-table key-table">
          <thead>
            <tr>
              <th scope="col">Key</th>
              {everyone ? <th scope="col">Person</th> : null}
              <th scope="col">Role</th>
              <th scope="col">Last used</th>
              <th scope="col">Ends</th>
              <th scope="col">
                <span className="visually-hidden">Turn off</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((key) => (
              <tr key={key.id} className={key.state === "working" ? undefined : "key-off"}>
                <th scope="row">
                  <span className="person-words">
                    <span className="person-name">{key.name}</span>
                    <span className="small soft mono">{key.hint}…</span>
                  </span>
                </th>
                {everyone ? (
                  <td data-label="Person">
                    <span className="person">
                      <span className="avatar avatar-small" aria-hidden="true">
                        {initials(key.person.name)}
                      </span>
                      <span className="person-words">
                        <span>
                          {key.person.name}
                          {key.yours ? <span className="tag">You</span> : null}
                        </span>
                      </span>
                    </span>
                  </td>
                ) : null}
                <td data-label="Role">
                  <span className="role-tag">{key.role}</span>
                </td>
                <td data-label="Last used">
                  {key.last_used_at ? (
                    <Hint text={exactTime(key.last_used_at)}>
                      <span className="soft" tabIndex={0}>
                        {timeAgo(key.last_used_at)}
                      </span>
                    </Hint>
                  ) : (
                    <span className="soft">Never</span>
                  )}
                </td>
                <td data-label="Ends">
                  {key.state === "working" ? (
                    key.ends_at ? (
                      <Hint text={exactTime(key.ends_at)}>
                        <span className="soft" tabIndex={0}>
                          {endWords(key)}
                        </span>
                      </Hint>
                    ) : (
                      <span className="soft">{endWords(key)}</span>
                    )
                  ) : (
                    <span className="tag tag-off">{endWords(key)}</span>
                  )}
                </td>
                <td className="list-go">
                  {key.state === "working" ? (
                    <Hint text={`Turn off ${key.name}`}>
                      <button type="button" className="icon-button icon-danger" aria-label={`Turn off ${key.name}`} onClick={() => onTurnOff(key)}>
                        <PowerOff size={16} aria-hidden="true" />
                      </button>
                    </Hint>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {long && found.length > 0 ? (
        <Pager
          page={shownPage}
          perPage={perPage}
          total={found.length}
          what="keys"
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

const nameOnly = z.object({ name: keyInputSchema.shape.name });
const ENDS_CHOICES = [
  { value: "never", label: "No end date" },
  ...KEY_ENDS.map((days) => ({ value: String(days), label: days === 365 ? "In a year" : `In ${days} days` })),
  { value: "day", label: "On a day I choose" },
];

// A day as the date box writes it (YYYY-MM-DD, this computer's calendar), and back to whole days
// from today: the key stops at this time of day on that day.
const DAY_MS = 86_400_000;
export function dayText(at: Date): string {
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;
}
export function daysUntil(day: string, today: Date): number | null {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!parts) return null;
  const chosen = new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]));
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((chosen.getTime() - start.getTime()) / DAY_MS);
}
export function dayProblem(day: string, today: Date): string | null {
  const days = daysUntil(day, today);
  if (days === null) return "Choose the day it stops.";
  if (days < 1) return "Choose a day from tomorrow on: a key works for at least one day.";
  if (days > KEY_MAX_DAYS) return "Choose a day within ten years, or No end date.";
  return null;
}

// Where the key goes: the agent's environment, read by the CLI and the MCP server.
export function keyLines(server: string, token: string): string {
  return `PINPOINT_SERVER=${server}\nPINPOINT_KEY=${token}`;
}

function MakeKeyDialog({ open, keys, base, onClose, onMade }: { open: boolean; keys: Keys; base: string; onClose: () => void; onMade: () => void }) {
  const [made, setMade] = useState<KeyMade | null>(null);
  // Each opening starts afresh: the dialog drops its form when it closes, and nothing is made yet.
  const close = () => {
    onClose();
    setMade(null);
  };
  return (
    <Dialog
      open={open}
      onClose={close}
      title={made ? "Copy the key now" : `Make a key for ${keys.project.name}`}
      intro={made ? "It is shown only this once: Pinpoint keeps only a fingerprint of it. Put it where the agent or CI reads it." : "For one agent or CI job. It can do only what its role allows, and never more than you can."}
    >
      {made ? (
        <>
          <CopyBox label="For the agent's environment" file=".env" text={keyLines(window.location.origin, made.token)} />
          <p className="small soft">Its work shows as your agent's. If it is lost, turn it off here and make another.</p>
          <DialogFoot>
            <Button look="primary" onClick={close}>
              Done
            </Button>
          </DialogFoot>
        </>
      ) : (
        <KeyForm
          keys={keys}
          base={base}
          onCancel={close}
          onMade={(key) => {
            setMade(key);
            onMade();
          }}
        />
      )}
    </Dialog>
  );
}

function KeyForm({ keys, base, onCancel, onMade }: { keys: Keys; base: string; onCancel: () => void; onMade: (made: KeyMade) => void }) {
  const givable = keys.roles.filter((role) => role.givable);
  const form = useForm(nameOnly, { name: "" });
  const [role, setRole] = useState(givable.find((r) => r.suggested)?.name ?? givable[0]?.name ?? "");
  const [ends, setEnds] = useState("never");
  const [day, setDay] = useState("");
  const [dayWrong, setDayWrong] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const today = new Date();
  const later = (days: number) => dayText(new Date(today.getFullYear(), today.getMonth(), today.getDate() + days));
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const checked = form.submit();
    const wrongDay = ends === "day" ? dayProblem(day, new Date()) : null;
    setDayWrong(wrongDay);
    if (!checked || wrongDay) return;
    setBusy(true);
    setProblem(null);
    try {
      const body = { name: checked.name, role, ends_in_days: ends === "never" ? null : ends === "day" ? daysUntil(day, new Date()) : Number(ends) };
      onMade(await request("POST", base, keyMadeSchema, "Making the key", body));
    } catch (error) {
      setProblem(messageOf(error));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      {problem ? <Alert>{problem}</Alert> : null}
      <TextField {...form.field("name")} label="Name" hint="Where it is used, so you can tell keys apart, such as Laptop agent or CI." autoComplete="off" />
      <SelectField label="Role" hint="What it may do. A key never manages people, roles, keys or settings." choices={givable.map((r) => ({ value: r.name, label: r.name }))} value={role} onChange={(event) => setRole(event.target.value)} />
      <SelectField label="Stops working" hint="It can also be turned off at any time." choices={ENDS_CHOICES} value={ends} onChange={(event) => setEnds(event.target.value)} />
      {ends === "day" ? (
        <TextField
          type="date"
          label="Last day"
          hint="It stops at this time of day on that day."
          min={later(1)}
          max={later(KEY_MAX_DAYS)}
          value={day}
          error={dayWrong}
          onChange={(event) => {
            setDay(event.target.value);
            // Checked as it is chosen, once there is a whole day to check.
            setDayWrong(event.target.value ? dayProblem(event.target.value, new Date()) : null);
          }}
        />
      ) : null}
      <DialogFoot>
        <Button look="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" look="primary" icon={<KeyRound size={16} aria-hidden="true" />} busy={busy} busyText="Making the key…">
          Make the key
        </Button>
      </DialogFoot>
    </form>
  );
}

function TurnOffDialog({ asked, base, onClose, onDone }: { asked: Key | null; base: string; onClose: () => void; onDone: () => void }) {
  // The last key asked about, so the words stay while the box closes.
  const [key, setKey] = useState(asked);
  if (asked && asked !== key) setKey(asked);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const close = () => {
    setProblem(null);
    onClose();
  };
  const turnOff = async () => {
    if (!key) return;
    setBusy(true);
    setProblem(null);
    try {
      await send("DELETE", `${base}/${encodeURIComponent(key.id)}`, "Turning the key off");
      close();
      onDone();
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      setBusy(false);
    }
  };
  const whose = key && !key.yours ? ` It belongs to ${key.person.name}.` : "";
  return (
    <Dialog open={asked !== null} onClose={close} tone="danger" title={key ? `Turn off ${key.name}?` : "Turn off"} intro={`Anything using it stops working at once, and it cannot be turned on again.${whose}`}>
      {problem ? <Alert>{problem}</Alert> : null}
      <DialogFoot>
        <Button look="ghost" onClick={close}>
          Keep it
        </Button>
        <Button look="danger" icon={<PowerOff size={16} aria-hidden="true" />} busy={busy} busyText="Turning off…" onClick={() => void turnOff()}>
          Turn off
        </Button>
      </DialogFoot>
    </Dialog>
  );
}
