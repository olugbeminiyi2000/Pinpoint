// A project's own pages (D-103, D-105): its people, its roles, its keys, its settings and the record
// of changes, each a tab with its own address. Only the tabs the person's role allows are shown:
// everyone on a project has Keys, for their own agents. Local mode has one person and no keys, so it
// has no people, roles or keys to manage.
import { projectAccessSchema, type Permission, type ProjectAccess } from "@pinpointjs/shared/account";
import { ArrowLeft, ArrowRight, FolderX, History, KeyRound, Lock, RefreshCw, ServerCrash, Settings, ShieldCheck, Users } from "lucide-react";
import { useLayoutEffect, type ReactNode } from "react";
import { projectPath, type ProjectTab } from "../lib/pages";
import { appLink, navigate } from "../lib/router";
import { SPACE_WARNING_SHARE } from "@pinpointjs/shared/limits";
import { Alert } from "../ui/alert";
import { Button, ButtonLink } from "../ui/button";
import { OpenAppButton } from "../home/open-app";
import { EmptyState } from "../ui/empty-state";
import { PageHead } from "../ui/page-head";
import { Skeleton } from "../ui/skeleton";
import { TabBar, type TabChoice } from "../ui/tab-bar";
import { KeysTab } from "./keys-tab";
import { PeopleTab } from "./people-tab";
import { RecordTab } from "./record-tab";
import { RolesTab } from "./roles-tab";
import { SettingsTab } from "./settings-tab";
import { useRead } from "./use-read";
import { commentsPath } from "../comments/comments-address";
import "./project-pages.css";

const HOME = [{ to: "/", label: "Projects" }];

const TABS: { value: ProjectTab; label: string; icon: ReactNode; needs: Permission; team: boolean }[] = [
  { value: "people", label: "People", icon: <Users size={16} aria-hidden="true" />, needs: "people", team: true },
  { value: "roles", label: "Roles", icon: <ShieldCheck size={16} aria-hidden="true" />, needs: "roles", team: true },
  { value: "keys", label: "Keys", icon: <KeyRound size={16} aria-hidden="true" />, needs: "view", team: true },
  { value: "settings", label: "Settings", icon: <Settings size={16} aria-hidden="true" />, needs: "settings", team: false },
  { value: "record", label: "Record", icon: <History size={16} aria-hidden="true" />, needs: "people", team: false },
];

// The tabs a person may open on a project: those their role allows, less people, roles and keys in
// local mode.
export function tabsFor(access: Pick<ProjectAccess, "permissions">, local: boolean): ProjectTab[] {
  return TABS.filter((tab) => access.permissions.includes(tab.needs) && !(local && tab.team)).map((tab) => tab.value);
}

export function ProjectScreen({ projectKey, tab, local, owner }: { projectKey: string; tab: ProjectTab | null; local: boolean; owner: boolean }) {
  const { read, load, set } = useRead(`/api/projects/${encodeURIComponent(projectKey)}/access`, projectAccessSchema, "Opening the project");
  const allowed = read.state === "ready" ? tabsFor(read.data, local) : [];
  const first = allowed[0];

  // The project's own address opens its first tab the person may use.
  useLayoutEffect(() => {
    if (tab === null && first) navigate(projectPath(projectKey, first), { replace: true });
  }, [tab, first, projectKey]);

  if (read.state === "loading") {
    return (
      <div className="page" aria-busy="true" aria-label="Opening the project">
        <div className="page-head">
          <Skeleton width={160} height={16} />
          <Skeleton width={280} height={36} />
        </div>
        <Skeleton width={360} height={42} />
        <div className="panel">
          {[0, 1, 2, 3].map((n) => (
            <div key={n} className="skeleton-row">
              <Skeleton width={32} height={32} round />
              <Skeleton width="30%" />
              <Skeleton width="20%" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (read.state === "failed") {
    const gone = read.status === 404;
    return (
      <div className="page">
        <PageHead trail={HOME} here={projectKey} title={gone ? "No such project" : "The project could not be opened"} />
        {gone ? (
          <EmptyState icon={<FolderX size={20} />} title="This project is not here" action={<ButtonLink {...appLink("/")} icon={<ArrowLeft size={16} aria-hidden="true" />}>Back to projects</ButtonLink>}>
            There is no project with the key “{projectKey}” that you can see. It may have been deleted, or you may not be on it.
          </EmptyState>
        ) : (
          <EmptyState tone="danger" icon={<ServerCrash size={20} />} title="The project could not be opened" action={<Button icon={<RefreshCw size={16} aria-hidden="true" />} onClick={() => load()}>Try again</Button>}>
            {read.message}
          </EmptyState>
        )}
      </div>
    );
  }

  const access = read.data;
  const project = access.project;
  const rename = (name: string) => set({ ...access, project: { ...project, name } });
  const head = (
    <PageHead
      trail={HOME}
      here={project.name}
      title={project.name}
      tags={
        <span className="project-labels">
          <span className="project-key mono">{project.key}</span>
          {local ? null : <span className="role-tag">{access.role}</span>}
        </span>
      }
      actions={
        <>
          <OpenAppButton address={project.app_address} name={project.name} />
          <ButtonLink {...appLink(commentsPath(project.key))} look="primary" iconAfter={<ArrowRight size={16} aria-hidden="true" />}>
            Open comments
          </ButtonLink>
        </>
      }
    />
  );

  if (!first) {
    return (
      <div className="page">
        {head}
        <EmptyState icon={<Lock size={20} />} title="Nothing here for your role" action={<ButtonLink {...appLink("/")} icon={<ArrowLeft size={16} aria-hidden="true" />}>Back to projects</ButtonLink>}>
          As {access.role} you can work on this project's comments, but not manage its people, roles or settings. Ask one of its admins if you need to.
        </EmptyState>
      </div>
    );
  }

  const shown = tab ?? first;
  const choices: TabChoice<ProjectTab>[] = TABS.filter((t) => allowed.includes(t.value)).map(({ value, label, icon }) => ({ value, label, icon }));
  const area = { projectKey: project.key, projectName: project.name, access, owner, local };

  return (
    <div className="page">
      {head}
      <SpaceWarning access={access} />
      <TabBar label={`${project.name}: parts`} tabs={choices} value={allowed.includes(shown) ? shown : first} onChange={(next) => navigate(projectPath(project.key, next))}>
        {!allowed.includes(shown) ? (
          <EmptyState icon={<Lock size={20} />} title="Your role does not open this part">
            As {access.role} you cannot see this part of the project. Ask one of its admins if you need to.
          </EmptyState>
        ) : shown === "people" ? (
          <PeopleTab {...area} />
        ) : shown === "roles" ? (
          <RolesTab {...area} />
        ) : shown === "keys" ? (
          <KeysTab {...area} />
        ) : shown === "settings" ? (
          <SettingsTab {...area} onRenamed={rename} />
        ) : (
          <RecordTab {...area} />
        )}
      </TabBar>
    </div>
  );
}

// Told only to those who manage the settings (9.5): the project's space is running out, or used up.
function SpaceWarning({ access }: { access: ProjectAccess }) {
  if (!access.space) return null;
  const share = access.space.used_bytes / access.space.limit_bytes;
  if (share < SPACE_WARNING_SHARE) return null;
  return share >= 1 ? (
    <Alert tone="warn" title="This project's space is used up">
      New comments come without their whole-screen picture. Change the space in Settings.
    </Alert>
  ) : (
    <Alert tone="warn" title="This project's space is running out">
      Pictures take {Math.floor(share * 100)}% of it. Change the space in Settings.
    </Alert>
  );
}

export type AreaProps = { projectKey: string; projectName: string; access: ProjectAccess; owner: boolean; local: boolean };
