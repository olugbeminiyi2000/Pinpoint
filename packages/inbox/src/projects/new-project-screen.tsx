// An Owner adds a project in the inbox (D-100, D-103): its name, a short key, the addresses its app
// runs at and its shared folders. Its maker becomes its Admin. Then the page shows the two pieces
// of code that put Pinpoint in the app, filled in, and the way to invite the team.
import { ADDRESSES_MAX, FOLDERS_MAX, appAddressSchema, newProjectKeySchema, projectMadeSchema, projectNameSchema, sharedFolderSchema } from "@pinpointjs/shared/account";
import { ArrowLeft, Lock, Plus, Settings, UserPlus } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import * as z from "zod/mini";
import { FailureAlert } from "../account/failure-alert";
import { request } from "../lib/api";
import { projectPath } from "../lib/pages";
import { appLink } from "../lib/router";
import { useFailure } from "../lib/use-failure";
import { useForm } from "../lib/use-form";
import { useList } from "../lib/use-list";
import { Button, ButtonLink } from "../ui/button";
import { CopyBox } from "../ui/copy-box";
import { EmptyState } from "../ui/empty-state";
import { ListField } from "../ui/list-field";
import { PageHead } from "../ui/page-head";
import { TextField } from "../ui/text-field";
import { configLines, keyFrom, loaderLines, scriptLines } from "./setup-lines";
import "./project-pages.css";

const nameAndKey = z.object({ name: projectNameSchema, key: newProjectKeySchema });
const HOME = [{ to: "/", label: "Projects" }];

const NEXT_STEPS = [
  { title: "You become its Admin", words: "You can invite people, give them roles and change its settings." },
  { title: "Put Pinpoint in the app", words: "The next page shows three pieces of code, filled in for this project." },
  { title: "Invite your team", words: "Each person gets a link to join, valid for 7 days." },
];

// On a server in local mode there is no sign-in, so nobody to invite (D-191).
const NEXT_STEPS_LOCAL = [
  { title: "Put Pinpoint in the app", words: "The next page shows three pieces of code, filled in for this project." },
  { title: "Comment on the app", words: "Open the app with ?pp=1 at the end of its address, and Pinpoint's button appears." },
  { title: "Comments arrive here", words: "Read them here, or hand them to a coding agent with the pinpoint command." },
];

type Made = { key: string; name: string; folders: string[] };

export function NewProjectScreen({ owner, local }: { owner: boolean; local: boolean }) {
  const [made, setMade] = useState<Made | null>(null);
  if (!owner) {
    return (
      <div className="page">
        <PageHead trail={HOME} here="Add a project" title="Add a project" />
        <EmptyState icon={<Lock size={20} />} title="Only an Owner adds projects" action={<ButtonLink {...appLink("/")} icon={<ArrowLeft size={16} aria-hidden="true" />}>Back to projects</ButtonLink>}>
          Owners look after the whole server. Ask one of them to add the project; they can make you its Admin.
        </EmptyState>
      </div>
    );
  }
  return made ? <ProjectMade made={made} local={local} /> : <NewProjectForm onMade={setMade} local={local} />;
}

function NewProjectForm({ onMade, local }: { onMade: (made: Made) => void; local: boolean }) {
  const form = useForm(nameAndKey, { name: "", key: "" });
  const [keyTyped, setKeyTyped] = useState(false);
  const addresses = useList(appAddressSchema, []);
  const folders = useList(sharedFolderSchema, []);
  const [noAddress, setNoAddress] = useState(false);
  const [busy, setBusy] = useState(false);
  const failure = useFailure();
  const boxes = useRef<Record<string, HTMLInputElement | null>>({});
  const box = (name: string) => (el: HTMLInputElement | null) => void (boxes.current[name] = el);

  const name = form.field("name");
  const key = form.field("key");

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
    failure.clear();
    try {
      const made = await request("POST", "/api/projects", projectMadeSchema, "Adding the project", { name: data.name, key: data.key, allowed_origins: origins, shared_folders: shared });
      onMade({ ...made, folders: shared });
    } catch (error) {
      failure.show(error);
      setBusy(false);
      boxes.current.key?.focus();
    }
  };

  return (
    <div className="page">
      <PageHead trail={HOME} here="Add a project" title="Add a project" intro="A project is one app your team reviews with Pinpoint." />
      <div className="new-grid">
        <form className="panel form-panel" onSubmit={submit} noValidate>
          <FailureAlert failure={failure} />
          <div className="form-pair">
            <TextField
              {...name}
              ref={box("name")}
              label="Name"
              hint="As people know the app, such as Corner Shop."
              autoFocus
              onChange={(event) => {
                name.onChange(event);
                if (!keyTyped) key.onChange({ target: { value: keyFrom(event.target.value) } });
              }}
            />
            <TextField
              {...key}
              ref={box("key")}
              label="Key"
              hint="Starts every comment's number, like shop-12. It cannot change later."
              className="key-field"
              spellCheck={false}
              autoCapitalize="off"
              onChange={(event) => {
                setKeyTyped(true);
                key.onChange(event);
              }}
            />
          </div>
          <ListField
            list={addresses}
            ref={box("addresses")}
            label="Where the app runs"
            hint="Each web address this app is opened at, such as http://localhost:3000 and its test site. Pinpoint works only on these. A different app, even one on the same computer, needs its own project, or their comments would mix and point at the wrong code."
            placeholder="http://localhost:3000"
            max={ADDRESSES_MAX}
            error={noAddress && addresses.items.length === 0 ? "Add the address the app runs at." : null}
            addLabel="Add this address"
          />
          <ListField
            list={folders}
            ref={box("folders")}
            label="Shared folders (if any)"
            hint="Folders of parts used on many pages, such as src/components. Comments then point to the page's own file first."
            placeholder="src/components"
            max={FOLDERS_MAX}
            addLabel="Add this folder"
          />
          <div className="form-foot">
            <ButtonLink {...appLink("/")} look="ghost">
              Cancel
            </ButtonLink>
            <Button type="submit" look="primary" icon={<Plus size={16} aria-hidden="true" />} busy={busy} busyText="Adding…">
              Add the project
            </Button>
          </div>
        </form>
        <aside className="panel next-panel" aria-labelledby="next-title">
          <h2 id="next-title" className="panel-title">
            What happens next
          </h2>
          <ol className="next-steps">
            {(local ? NEXT_STEPS_LOCAL : NEXT_STEPS).map((step, i) => (
              <li key={step.title}>
                <span className="next-number" aria-hidden="true">
                  {i + 1}
                </span>
                <span>
                  <b>{step.title}</b>
                  <span className="soft">{step.words}</span>
                </span>
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </div>
  );
}

function ProjectMade({ made, local }: { made: Made; local: boolean }) {
  const server = window.location.origin;
  return (
    <div className="page">
      <PageHead
        trail={HOME}
        here={made.name}
        title={`${made.name} is added`}
        tags={<span className="project-key mono">{made.key}</span>}
        intro={local ? "Put Pinpoint in the app, and its comments arrive here." : "You are its Admin. Put Pinpoint in the app and invite your team, and its comments arrive here."}
      />
      <div className="made-grid">
        <section className="panel made-code" aria-labelledby="code-title">
          <h2 id="code-title" className="panel-title">
            Put Pinpoint in the app
          </h2>
          <p className="soft">
            Add the dev packages <code>@pinpointjs/build-plugin</code> and <code>@pinpointjs/loader</code> to the app, then these three pieces of code. None of them changes anything until Pinpoint is turned on. They stay in the project's Settings, to copy again at any time.
          </p>
          <CopyBox label="Wrap the app's config" file="next.config.ts" text={configLines(made.key, made.folders)} />
          <CopyBox label="Start the loader" file="src/instrumentation-client.ts" text={loaderLines(made.key, server)} />
          <CopyBox label="Add two scripts" file="package.json, in scripts" text={scriptLines()} />
          <p className="soft">
            Then start the app with <code>npm run dev:pinpoint</code> and open it with <code>?pp=1</code> at the end of its address: Pinpoint's button appears in the corner. Add <code>.pinpoint/</code> to the app's <code>.gitignore</code>, as Pinpoint keeps its working files there.
          </p>
        </section>
        <aside className="panel made-next" aria-labelledby="made-next-title">
          <h2 id="made-next-title" className="panel-title">
            {local ? "Then" : "Then invite your team"}
          </h2>
          <p className="soft">
            {local
              ? "This server runs on this computer only, so there is nobody to invite. Its settings can be changed at any time."
              : "Each person gets a link that is valid for 7 days. Invited people are Developers unless you choose another role."}
          </p>
          <div className="made-actions">
            {local ? (
              <ButtonLink {...appLink(projectPath(made.key, "settings"))} look="primary" icon={<Settings size={16} aria-hidden="true" />}>
                Project settings
              </ButtonLink>
            ) : (
              <ButtonLink {...appLink(projectPath(made.key, "people"))} look="primary" icon={<UserPlus size={16} aria-hidden="true" />}>
                Invite people
              </ButtonLink>
            )}
            <ButtonLink {...appLink("/")} icon={<ArrowLeft size={16} aria-hidden="true" />}>
              Back to projects
            </ButtonLink>
          </div>
        </aside>
      </div>
    </div>
  );
}
