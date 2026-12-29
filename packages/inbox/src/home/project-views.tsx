// The four ways the home screen lays out the projects (D-099), chosen by how many there are, so the
// page is never half empty and never a long scroll:
//   none       a welcome that fills the space, like the sign-in screens: the scene and the steps
//   1 to 3     big cards with room for where every comment stands
//   4 to 12    a compact grid: the main facts only, the whole card a link
//   13 or more a dense list with a search and pages
import type { ProjectCard } from "@pinpointjs/shared/account";
import { ArrowRight, ChevronRight, CircleCheck, Inbox, KeyRound, MessageSquareDashed, MessageSquareText, Plus, Search, SearchX, Settings2 } from "lucide-react";
import { useState } from "react";
import { PinpointScene } from "../account/pinpoint-scene";
import { projectPath } from "../lib/pages";
import { appLink } from "../lib/router";
import { ButtonLink } from "../ui/button";
import { EmptyState } from "../ui/empty-state";
import { Hint } from "../ui/hint";
import { Pager } from "../ui/pager";
import { OpenAppButton, OpenAppIcon } from "./open-app";
import { commentsWord, matches } from "./project-facts";
import { LastComment, ProjectLabels, ProjectTile, StandingBar, StandingKey } from "./project-parts";
import { RecentWaiting } from "./recent-waiting";
import { commentsPath } from "../comments/comments-address";

// A project's comments, in the inbox (13.1).
const opened = (project: ProjectCard) => appLink(commentsPath(project.key));
// Straight to what waits on the person (D-175); the comments page picks a place that has some.
const forYou = (project: ProjectCard) => appLink(`${commentsPath(project.key)}?for=me`);

// Whether the person may manage a project, so its card offers the way to its own pages (D-103):
// people and roles in team mode, its settings in either.
export function mayManage(project: ProjectCard, local: boolean): boolean {
  return project.permissions.includes("settings") || (!local && (project.permissions.includes("people") || project.permissions.includes("roles")));
}

// The way into a project's own pages from its card: Manage for those who manage it, Keys for
// everyone else on a team server (each makes keys for their own agents, D-105), none in local mode
// for those who cannot manage.
export function projectDoor(project: ProjectCard, local: boolean): "manage" | "keys" | null {
  if (mayManage(project, local)) return "manage";
  return !local && project.permissions.includes("view") ? "keys" : null;
}

type ViewProps = { projects: ProjectCard[]; showRole: boolean; local: boolean };

const DOORS = {
  manage: { words: "Manage", icon: Settings2, tab: undefined },
  keys: { words: "Your keys for", icon: KeyRound, tab: "keys" },
} as const;

function DoorIcon({ project, local }: { project: ProjectCard; local: boolean }) {
  const door = projectDoor(project, local);
  if (!door) return null;
  const { words, icon: Icon, tab } = DOORS[door];
  return (
    <Hint text={`${words} ${project.name}`}>
      <a className="manage-link" {...appLink(projectPath(project.key, tab))} aria-label={`${words} ${project.name}`}>
        <Icon size={16} aria-hidden="true" />
      </a>
    </Hint>
  );
}

const STEPS = [
  { title: "Add the project to this server", words: "An Owner adds it, with the web addresses the app runs on." },
  { title: "Put Pinpoint's loader in the app", words: "One line in the app's start file wakes Pinpoint on its pages." },
  { title: "Open the app and leave a comment", words: "Point at any part of a page. The comment shows up here at once." },
];

export function ProjectWelcome({ owner }: { owner: boolean }) {
  return (
    <section className="welcome" aria-labelledby="welcome-title">
      <div className="welcome-art">
        <PinpointScene />
      </div>
      <div className="welcome-words">
        <h2 id="welcome-title">No projects yet</h2>
        <p className="soft">A project is one app your team reviews with Pinpoint. Three steps get one going:</p>
        <ol className="welcome-steps">
          {STEPS.map((step, i) => (
            <li key={step.title}>
              <span className="welcome-number" aria-hidden="true">
                {i + 1}
              </span>
              <span>
                <b>{step.title}</b>
                <span className="soft">{step.words}</span>
              </span>
            </li>
          ))}
        </ol>
        {owner ? (
          <div>
            <ButtonLink {...appLink("/projects/new")} look="primary" icon={<Plus size={16} aria-hidden="true" />}>
              Add a project
            </ButtonLink>
          </div>
        ) : (
          <p className="small soft">Only an Owner of this server can add a project. Ask one to add yours, or to invite you to one.</p>
        )}
      </div>
    </section>
  );
}

export function FeatureCards({ projects, showRole, local }: ViewProps) {
  return (
    <ul className={`feature-cards feature-cards-${projects.length}`}>
      {projects.map((project) => (
        <li key={project.key} className="feature-card">
          <div className="feature-inner">
            <div className="feature-head">
              <ProjectTile project={project} size="large" />
              <div className="feature-title">
                <h2 className="feature-name">{project.name}</h2>
                <ProjectLabels project={project} role={showRole} forYou={false} />
              </div>
            </div>
            <div className="feature-open">
              {projectDoor(project, local) === "manage" ? (
                <ButtonLink {...appLink(projectPath(project.key))} icon={<Settings2 size={16} aria-hidden="true" />} aria-label={`Manage ${project.name}`}>
                  Manage
                </ButtonLink>
              ) : projectDoor(project, local) === "keys" ? (
                <ButtonLink {...appLink(projectPath(project.key, "keys"))} icon={<KeyRound size={16} aria-hidden="true" />} aria-label={`Your keys for ${project.name}`}>
                  Keys
                </ButtonLink>
              ) : null}
              <OpenAppButton address={project.app_address} name={project.name} />
              <ButtonLink {...opened(project)} look="primary" iconAfter={<ArrowRight size={16} aria-hidden="true" />}>
                Open comments
              </ButtonLink>
            </div>
            {project.comments === 0 ? (
              <div className="feature-none">
                <MessageSquareDashed size={20} aria-hidden="true" />
                <span>
                  <b>No comments yet</b>
                  <span className="soft">Press Open the app, then point at any part of a page to leave the first one.</span>
                </span>
              </div>
            ) : (
              <>
                <div className="feature-body">
                  {project.for_me > 0 ? (
                    <a className="feature-for-you" {...forYou(project)}>
                      <Inbox size={16} aria-hidden="true" />
                      <span>
                        <b>{project.for_me === 1 ? "1 comment waits on you" : `${project.for_me.toLocaleString("en")} comments wait on you`}</b>
                        <span className="soft">Passed on to you, tagging you, reopened for you, or yours to check</span>
                      </span>
                      <ArrowRight size={16} aria-hidden="true" className="feature-for-you-arrow" />
                    </a>
                  ) : null}
                  <div className="feature-big">
                    <span className="feature-number">{project.waiting.toLocaleString("en")}</span>
                    <span className="soft">{project.waiting === 1 ? "comment waiting for someone" : "comments waiting for someone"}</span>
                  </div>
                  <div className="feature-standing">
                    <StandingBar project={project} />
                    <StandingKey project={project} all />
                  </div>
                </div>
                {project.waiting > 0 ? (
                  <RecentWaiting project={project} />
                ) : (
                  <p className="feature-clear soft">
                    <CircleCheck size={16} aria-hidden="true" />
                    Nothing is waiting: every comment has someone on it or is done.
                  </p>
                )}
                <div className="feature-foot">
                  <span className="feature-total soft">
                    <MessageSquareText size={14} aria-hidden="true" />
                    {commentsWord(project.comments)}
                  </span>
                  <LastComment project={project} />
                </div>
              </>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function CompactGrid({ projects, showRole, local }: ViewProps) {
  return (
    <ul className="compact-grid">
      {projects.map((project) => (
        <li key={project.key} className="compact-item">
          <a className="compact-card" {...opened(project)} aria-label={`${project.name}: open comments`}>
            <span className="compact-head">
              <ProjectTile project={project} size="small" />
              <span className="compact-title">
                <span className="compact-name">{project.name}</span>
                <ProjectLabels project={project} role={showRole} />
              </span>
              <ChevronRight size={16} aria-hidden="true" className="compact-arrow" />
            </span>
            <StandingBar project={project} thin />
            <span className="compact-facts">
              <StandingKey project={project} />
              {project.comments === 0 ? <span className="soft">No comments yet</span> : null}
            </span>
            {project.comments > 0 ? <LastComment project={project} plain /> : null}
          </a>
          <span className="card-doors">
            <OpenAppIcon address={project.app_address} name={project.name} />
            <DoorIcon project={project} local={local} />
          </span>
        </li>
      ))}
    </ul>
  );
}

export function ProjectList({ projects, showRole, local }: ViewProps) {
  const [words, setWords] = useState("");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const found = projects.filter((project) => matches(project, words));
  const pages = Math.max(1, Math.ceil(found.length / perPage));
  const shownPage = Math.min(page, pages);
  const rows = found.slice((shownPage - 1) * perPage, shownPage * perPage);

  return (
    <section className="project-list" aria-label="Projects">
      <div className="list-tools">
        <label className="list-search">
          <Search size={16} aria-hidden="true" />
          <span className="visually-hidden">Find a project</span>
          <input
            type="search"
            value={words}
            placeholder="Find a project by name or key"
            onChange={(event) => {
              setWords(event.target.value);
              setPage(1);
            }}
          />
        </label>
      </div>
      {found.length === 0 ? (
        <EmptyState icon={<SearchX size={20} />} title="No project matches">
          Nothing is called “{words.trim()}”. Try part of a name or a key.
        </EmptyState>
      ) : (
        <>
          <table className="list-table">
            <thead>
              <tr>
                <th scope="col">Project</th>
                <th scope="col" className="list-number">
                  Waiting
                </th>
                <th scope="col" className="list-number">
                  Being worked on
                </th>
                <th scope="col" className="list-number">
                  Fixed
                </th>
                <th scope="col" className="list-number">
                  Done
                </th>
                <th scope="col">Last comment</th>
                <th scope="col">
                  <span className="visually-hidden">Open</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((project) => (
                <tr key={project.key}>
                  <th scope="row">
                    <a className="list-project" {...opened(project)}>
                      <ProjectTile project={project} size="small" />
                      <span className="compact-title">
                        <span className="compact-name">{project.name}</span>
                        <ProjectLabels project={project} role={showRole} />
                      </span>
                    </a>
                  </th>
                  <td className="list-number" data-label="Waiting">
                    <span className={project.waiting > 0 ? "list-waiting" : "soft"}>{project.waiting.toLocaleString("en")}</span>
                  </td>
                  <td className="list-number" data-label="Being worked on">
                    {project.in_progress.toLocaleString("en")}
                  </td>
                  <td className="list-number" data-label="Fixed">
                    {project.fixed.toLocaleString("en")}
                  </td>
                  <td className="list-number" data-label="Done">
                    {project.done.toLocaleString("en")}
                  </td>
                  <td data-label="Last comment">
                    <LastComment project={project} />
                  </td>
                  <td className="list-go">
                    <OpenAppIcon address={project.app_address} name={project.name} />
                    <DoorIcon project={project} local={local} />
                    <a {...opened(project)} className="list-go-link" aria-label={`${project.name}: open comments`}>
                      <ChevronRight size={16} aria-hidden="true" />
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager
            page={shownPage}
            perPage={perPage}
            total={found.length}
            what="projects"
            onPage={setPage}
            onPerPage={(rows) => {
              setPerPage(rows);
              setPage(1);
            }}
          />
        </>
      )}
    </section>
  );
}
