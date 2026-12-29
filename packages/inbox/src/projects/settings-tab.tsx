// A project's settings (11.6, D-103): its name, the addresses its app runs at and its shared
// folders, changed by those with `settings`; its limits (9.5, D-119); the code that puts Pinpoint in
// its app, again; and, for an Owner only, deleting it, with its key typed to be sure.
// A list of the parts stands beside the card shown, so every part is known at once; pressing one
// shows its card in place of the other (D-121, D-122). Deleting is a quiet button at the foot of
// General.
import { ADDRESSES_MAX, FOLDERS_MAX, appAddressSchema, projectNameSchema, projectSettingsOutSchema, sharedFolderSchema, type ProjectSettingsOut } from "@pinpointjs/shared/account";
import { Check, FileCode2, FileCog, Gauge, RefreshCw, Save, ServerCrash, SlidersHorizontal, SquareTerminal, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import * as z from "zod/mini";
import { messageOf, request, send } from "../lib/api";
import { navigate } from "../lib/router";
import { useForm } from "../lib/use-form";
import { useList } from "../lib/use-list";
import { Alert } from "../ui/alert";
import { Button } from "../ui/button";
import { CopyBox } from "../ui/copy-box";
import { Dialog, DialogFoot } from "../ui/dialog";
import { EmptyState } from "../ui/empty-state";
import { ListField } from "../ui/list-field";
import { Skeleton } from "../ui/skeleton";
import { TabBar } from "../ui/tab-bar";
import { TextField } from "../ui/text-field";
import type { AreaProps } from "./project-screen";
import { LimitsPanel } from "./limits-panel";
import { configLines, loaderLines, scriptLines } from "./setup-lines";
import { useRead } from "./use-read";

const nameOnly = z.object({ name: projectNameSchema });

// The parts of Settings, by their headings' ids, in page order.
const PARTS = [
  { id: "settings-title", label: "General", icon: <SlidersHorizontal size={16} aria-hidden="true" /> },
  { id: "limits-title", label: "Limits", icon: <Gauge size={16} aria-hidden="true" /> },
  { id: "code-title", label: "Code for the app", icon: <FileCode2 size={16} aria-hidden="true" /> },
] as const;
type PartId = (typeof PARTS)[number]["id"];

export function SettingsTab({ projectKey, owner, onRenamed }: AreaProps & { onRenamed: (name: string) => void }) {
  const path = `/api/projects/${encodeURIComponent(projectKey)}/settings`;
  // While someone is changing the form, it is not read again underneath them.
  const [editingSettings, setEditingSettings] = useState(false);
  const [editingLimits, setEditingLimits] = useState(false);
  const { read, load, set } = useRead(path, projectSettingsOutSchema, "Reading the settings", !editingSettings && !editingLimits);
  // Said for a moment after saving; kept here, as the form starts afresh from what was saved.
  const [saved, setSaved] = useState(false);
  const [limitsSaved, setLimitsSaved] = useState(false);
  const [part, setPart] = useState<PartId>(PARTS[0].id);

  useEffect(() => {
    if (!saved && !limitsSaved) return;
    const timer = setTimeout(() => {
      setSaved(false);
      setLimitsSaved(false);
    }, 2500);
    return () => clearTimeout(timer);
  }, [saved, limitsSaved]);

  if (read.state === "loading") {
    return (
      <div className="settings-layout" aria-busy="true" aria-label="Loading the settings">
        <div className="settings-nav">
          {PARTS.map((part) => (
            <Skeleton key={part.id} width="80%" height={20} />
          ))}
        </div>
        <div className="settings-sections">
          <section className="panel">
            <Skeleton width={140} height={24} />
            {[0, 1, 2].map((n) => (
              <span key={n} className="skeleton-words">
                <Skeleton width={120} />
                <Skeleton width="100%" height={40} />
              </span>
            ))}
          </section>
        </div>
      </div>
    );
  }
  if (read.state === "failed") {
    return (
      <EmptyState tone="danger" icon={<ServerCrash size={20} />} title="The settings could not be read" action={<Button icon={<RefreshCw size={16} aria-hidden="true" />} onClick={() => load()}>Try again</Button>}>
        {read.message}
      </EmptyState>
    );
  }

  const settings = read.data;
  // Every part stays made while another is shown, so half-done changes are still there on return.
  const shows = (id: PartId) => ({ id: `${id}-part`, role: "tabpanel", "aria-labelledby": `${id}-tab`, hidden: part !== id });
  return (
    <div className="settings-layout">
      <PartList current={part} onChoose={setPart} />
      <div className="settings-sections">
        <div {...shows("settings-title")}>
          <SettingsForm
            key={JSON.stringify(settings)}
            settings={settings}
            path={path}
            saved={saved}
            onEditing={setEditingSettings}
            onSaved={(out) => {
              setSaved(true);
              set(out);
              onRenamed(out.name);
            }}
            deleting={owner ? <DeleteProject settings={settings} /> : null}
          />
        </div>
        <div {...shows("limits-title")}>
          <LimitsPanel
            key={`limits-${JSON.stringify(settings.limits)}`}
            settings={settings}
            path={path}
            saved={limitsSaved}
            onEditing={setEditingLimits}
            onSaved={(out) => {
              setLimitsSaved(true);
              set(out);
            }}
          />
        </div>
        <div {...shows("code-title")}>
          <section className="panel" aria-labelledby="code-title">
            <h2 id="code-title" className="panel-title">
              Code for the app
            </h2>
            <p className="soft">These three pieces put Pinpoint in the app. Change the folders here and in the config together.</p>
            <CodeSwitch settings={settings} />
          </section>
        </div>
      </div>
    </div>
  );
}

// The list of parts (D-122): pressing one shows its card in place of the one shown, without moving
// the page. A list of tabs standing on end: Up and Down (or Home and End) move along it.
function PartList({ current, onChoose }: { current: PartId; onChoose: (id: PartId) => void }) {
  const tabs = useRef<Record<string, HTMLButtonElement | null>>({});
  const step = (event: KeyboardEvent<HTMLButtonElement>, at: number) => {
    const to = event.key === "ArrowDown" ? (at + 1) % PARTS.length : event.key === "ArrowUp" ? (at - 1 + PARTS.length) % PARTS.length : event.key === "Home" ? 0 : event.key === "End" ? PARTS.length - 1 : null;
    if (to === null) return;
    event.preventDefault();
    const id = PARTS[to]!.id;
    onChoose(id);
    tabs.current[id]?.focus();
  };
  return (
    <nav className="settings-nav" aria-label="Parts of the settings">
      <div role="tablist" aria-orientation="vertical" aria-label="Parts of the settings">
        {PARTS.map((one, at) => (
          <button
            key={one.id}
            ref={(el) => void (tabs.current[one.id] = el)}
            type="button"
            role="tab"
            id={`${one.id}-tab`}
            aria-selected={current === one.id}
            aria-controls={`${one.id}-part`}
            tabIndex={current === one.id ? 0 : -1}
            className="settings-nav-item"
            onClick={() => onChoose(one.id)}
            onKeyDown={(event) => step(event, at)}
          >
            {one.icon}
            {one.label}
          </button>
        ))}
      </div>
    </nav>
  );
}

function CodeSwitch({ settings }: { settings: ProjectSettingsOut }) {
  const [shown, setShown] = useState<"config" | "loader" | "scripts">("config");
  return (
    <TabBar
      label="Which piece of code"
      tabs={[
        { value: "config", label: "Config", icon: <FileCog size={16} aria-hidden="true" /> },
        { value: "loader", label: "Loader", icon: <FileCode2 size={16} aria-hidden="true" /> },
        { value: "scripts", label: "Scripts", icon: <SquareTerminal size={16} aria-hidden="true" /> },
      ]}
      value={shown}
      onChange={setShown}
    >
      {shown === "config" ? (
        <CopyBox label="Wrap the app's config" file="next.config.ts" text={configLines(settings.key, settings.shared_folders)} />
      ) : shown === "loader" ? (
        <CopyBox label="Start the loader" file="src/instrumentation-client.ts" text={loaderLines(settings.key, window.location.origin)} />
      ) : (
        <CopyBox label="Add two scripts" file="package.json, in scripts" text={scriptLines()} />
      )}
    </TabBar>
  );
}

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

function SettingsForm({ settings, path, saved, onEditing, onSaved, deleting }: { settings: ProjectSettingsOut; path: string; saved: boolean; onEditing: (editing: boolean) => void; onSaved: (out: ProjectSettingsOut) => void; deleting: ReactNode }) {
  const form = useForm(nameOnly, { name: settings.name });
  const addresses = useList(appAddressSchema, settings.allowed_origins);
  const folders = useList(sharedFolderSchema, settings.shared_folders);
  const [noAddress, setNoAddress] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const boxes = useRef<Record<string, HTMLInputElement | null>>({});
  const box = (name: string) => (el: HTMLInputElement | null) => void (boxes.current[name] = el);

  const changed = form.values.name.trim() !== settings.name || !same(addresses.items, settings.allowed_origins) || !same(folders.items, settings.shared_folders) || addresses.draft.trim() !== "" || folders.draft.trim() !== "";

  useEffect(() => {
    onEditing(changed);
  }, [changed, onEditing]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const data = form.submit();
    const origins = addresses.take();
    const shared = folders.take();
    const missing = origins !== null && origins.length === 0;
    setNoAddress(missing);
    if (!data || !origins || !shared || missing) {
      const wrong = form.firstWrong() ?? (!origins || missing ? "addresses" : "folders");
      boxes.current[wrong]?.focus();
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const out = await request("PUT", path, projectSettingsOutSchema, "Saving the settings", { name: data.name, allowed_origins: origins, shared_folders: shared });
      onSaved(out);
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="panel form-panel" onSubmit={submit} noValidate aria-labelledby="settings-title">
      <h2 id="settings-title" className="panel-title">
        General
      </h2>
      {problem ? <Alert>{problem}</Alert> : null}
      {saved ? (
        <Alert tone="info">
          Saved. The app's pages use the new settings from their next load.
        </Alert>
      ) : null}
      <div className="form-pair">
        <TextField {...form.field("name")} ref={box("name")} label="Name" hint="As people know the app." />
        <TextField label="Key" value={settings.key} readOnly className="key-field" hint="Starts every comment's number, so it cannot change." />
      </div>
      <ListField
        list={addresses}
        ref={box("addresses")}
        label="Where the app runs"
        hint="Each web address this app is opened at. Pinpoint works only on these. A different app, even one on the same computer, needs its own project, or their comments would mix and point at the wrong code."
        placeholder="http://localhost:3000"
        max={ADDRESSES_MAX}
        error={noAddress && addresses.items.length === 0 ? "Add the address the app runs at." : null}
        addLabel="Add this address"
      />
      <ListField list={folders} ref={box("folders")} label="Shared folders (if any)" hint="Folders of parts used on many pages, such as src/components. Comments then point to the page's own file first." placeholder="src/components" max={FOLDERS_MAX} addLabel="Add this folder" />
      <div className="form-foot">
        {deleting}
        <Button type="submit" look="primary" icon={<Save size={16} aria-hidden="true" />} busy={busy} busyText="Saving…" disabled={!changed}>
          Save the settings
        </Button>
      </div>
    </form>
  );
}

function DeleteProject({ settings }: { settings: ProjectSettingsOut }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const sure = typed.trim() === settings.key;

  const close = () => {
    setOpen(false);
    setTyped("");
    setProblem(null);
  };

  const remove = async (event: FormEvent) => {
    event.preventDefault();
    // The window is drawn elsewhere on the page, but React passes its sending up to the settings
    // form around this button: stop it there, or deleting would also save the settings.
    event.stopPropagation();
    if (!sure) return;
    setBusy(true);
    setProblem(null);
    try {
      await send("DELETE", `/api/projects/${encodeURIComponent(settings.key)}`, "Deleting the project");
      navigate("/", { replace: true });
    } catch (error) {
      setProblem(messageOf(error));
      setBusy(false);
    }
  };

  return (
    <>
      <Button look="ghost" className="foot-start quiet-danger" icon={<Trash2 size={16} aria-hidden="true" />} onClick={() => setOpen(true)}>
        Delete the project
      </Button>
      <Dialog open={open} onClose={close} tone="danger" title={`Delete ${settings.name}?`} intro="Its comments, pictures, replies, roles, invites and keys go with it, for everyone, and cannot be brought back. Only Owners can do this.">
        <form onSubmit={remove} noValidate>
          {problem ? <Alert>{problem}</Alert> : null}
          <TextField
            label={`Type ${settings.key} to be sure`}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            autoComplete="off"
            spellCheck={false}
            autoCapitalize="off"
            className="key-field"
            autoFocus
            hint={sure ? <span className="sure"><Check size={12} aria-hidden="true" /> That is its key.</span> : "Its key, as on the project's page."}
          />
          <DialogFoot>
            <Button look="ghost" onClick={close}>
              Keep it
            </Button>
            <Button type="submit" look="danger" icon={<Trash2 size={16} aria-hidden="true" />} busy={busy} busyText="Deleting…" disabled={!sure}>
              Delete for good
            </Button>
          </DialogFoot>
        </form>
      </Dialog>
    </>
  );
}
