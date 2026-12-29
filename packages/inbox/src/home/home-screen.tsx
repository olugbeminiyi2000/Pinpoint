// The signed-in home (D-099): the server's projects, laid out by how many there are so the page
// fits what is on it (project-views.tsx). It answers "which project?"; a project's own dashboard
// is a later page. The inbox's comment screens replace the saved pages in M4.
import { projectCardsSchema, type ProjectCard } from "@pinpointjs/shared/account";
import { Plus, RefreshCw, ServerCrash } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { messageOf, request } from "../lib/api";
import { appLink } from "../lib/router";
import { Alert } from "../ui/alert";
import { Button, ButtonLink } from "../ui/button";
import { EmptyState } from "../ui/empty-state";
import { Hint } from "../ui/hint";
import { Skeleton } from "../ui/skeleton";
import { layoutFor } from "./project-facts";
import { CompactGrid, FeatureCards, ProjectList, ProjectWelcome } from "./project-views";
import { useFreshen } from "../lib/use-freshen";
import "./home-screen.css";

export { commentsWord } from "./project-facts";

type Projects = { state: "loading" } | { state: "ready"; items: ProjectCard[]; soleOwner: boolean } | { state: "failed"; message: string };

export function HomeScreen({ local, owner }: { local: boolean; owner: boolean }) {
  const [projects, setProjects] = useState<Projects>({ state: "loading" });

  // `quiet`: a background read (useFreshen), which keeps what is shown when it fails.
  const load = useCallback((quiet = false) => {
    if (!quiet) setProjects({ state: "loading" });
    request("GET", "/api/projects", projectCardsSchema, "Reading the projects")
      .then(({ items, sole_owner }) => setProjects({ state: "ready", items, soleOwner: sole_owner }))
      .catch((error: unknown) => {
        if (!quiet) setProjects({ state: "failed", message: messageOf(error) });
      });
  }, []);

  useEffect(() => load(), [load]);
  useFreshen(() => load(true), projects.state === "ready");

  const count = projects.state === "ready" ? projects.items.length : null;
  const layout = count === null ? null : layoutFor(count);

  return (
    <div className={`home${layout ? ` home-${layout}` : ""}`}>
      <header className="home-head">
        <div className="home-title">
          <h1>Projects</h1>
          {count ? <span className="count-badge">{count.toLocaleString("en")}</span> : null}
          {local ? (
            <Hint text="This server runs on this computer only, without sign-in: everything is done as the local reviewer.">
              <span className="mode-tag" tabIndex={0}>
                Local mode
              </span>
            </Hint>
          ) : null}
        </div>
        <div className="home-sub">
          <p className="soft">Each project is one app your team reviews with Pinpoint.</p>
          {owner && count ? (
            <ButtonLink {...appLink("/projects/new")} look="primary" icon={<Plus size={16} aria-hidden="true" />}>
              Add a project
            </ButtonLink>
          ) : null}
        </div>
      </header>

      {projects.state === "ready" && projects.soleOwner ? (
        <Alert tone="warn" title="You are this server's only Owner">
          If you lose your password, nobody can manage it. Invite someone you trust to a project, then make them an Owner on the server machine with <code className="nowrap">pinpoint-server make-owner</code> and their email.
        </Alert>
      ) : null}

      {projects.state === "loading" ? (
        <ul className="compact-grid" aria-label="Loading the projects" aria-busy="true">
          {[0, 1, 2].map((n) => (
            <li key={n} className="compact-card compact-skeleton">
              <span className="compact-head">
                <Skeleton width={36} height={36} />
                <span className="compact-title">
                  <Skeleton width="70%" />
                  <Skeleton width={64} height={16} />
                </span>
              </span>
              <Skeleton width="100%" height={6} round />
              <Skeleton width="55%" />
            </li>
          ))}
        </ul>
      ) : projects.state === "failed" ? (
        <EmptyState
          tone="danger"
          icon={<ServerCrash size={20} />}
          title="The projects could not be read"
          action={
            <Button icon={<RefreshCw size={16} aria-hidden="true" />} onClick={() => load()}>
              Try again
            </Button>
          }
        >
          {projects.message}
        </EmptyState>
      ) : layout === "welcome" ? (
        <ProjectWelcome owner={owner} />
      ) : layout === "feature" ? (
        <FeatureCards projects={projects.items} showRole={!local} local={local} />
      ) : layout === "grid" ? (
        <CompactGrid projects={projects.items} showRole={!local} local={local} />
      ) : (
        <ProjectList projects={projects.items} showRole={!local} local={local} />
      )}
    </div>
  );
}
