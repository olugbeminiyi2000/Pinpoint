// The pieces every project card is built from: its tile, the bar of where its comments stand with
// its key, and when the last comment came in.
import type { ProjectCard } from "@pinpointjs/shared/account";
import { Clock } from "lucide-react";
import { Hint } from "../ui/hint";
import { STANDING, exactTime, tileOf, timeAgo } from "./project-facts";

export function ProjectTile({ project, size }: { project: ProjectCard; size: "large" | "small" }) {
  const { letter, shade } = tileOf(project);
  return (
    <span className={`project-tile project-tile-${size} project-shade-${shade}`} aria-hidden="true">
      {letter}
    </span>
  );
}

// One bar in four parts, each as long as its share of the project's comments.
export function StandingBar({ project, thin = false }: { project: ProjectCard; thin?: boolean }) {
  const parts = STANDING.filter(({ part }) => project[part] > 0);
  return (
    <span className={thin ? "standing-bar standing-bar-thin" : "standing-bar"} aria-hidden="true">
      {parts.map(({ part }) => (
        <span key={part} className={`standing-part standing-${part}`} style={{ flexGrow: project[part] }} />
      ))}
    </span>
  );
}

// The bar's key: each place with its count, the places with none left out.
export function StandingKey({ project, all = false }: { project: ProjectCard; all?: boolean }) {
  const shown = all ? STANDING : STANDING.filter(({ part }) => project[part] > 0);
  return (
    <ul className="standing-key">
      {shown.map(({ part, words }) => (
        <li key={part}>
          <span className={`standing-dot standing-${part}`} aria-hidden="true" />
          <b>{project[part].toLocaleString("en")}</b> {words}
        </li>
      ))}
    </ul>
  );
}

// `plain` inside a card that is itself a link: no hint, so nothing in the link can take focus.
export function LastComment({ project, plain = false }: { project: ProjectCard; plain?: boolean }) {
  if (!project.last_comment_at) return <span className="last-comment soft">No comments yet</span>;
  if (plain)
    return (
      <span className="last-comment soft">
        <Clock size={14} aria-hidden="true" />
        Last comment {timeAgo(project.last_comment_at)}
      </span>
    );
  return (
    <Hint text={exactTime(project.last_comment_at)}>
      <span className="last-comment soft" tabIndex={0}>
        <Clock size={14} aria-hidden="true" />
        Last comment {timeAgo(project.last_comment_at)}
      </span>
    </Hint>
  );
}

// The project's key, and in team mode the person's role on it (D-102). Local mode has one person,
// who holds everything, so there is no role to say.
// `forYou`: whether to say how many wait on the person; a big card says it in its own banner instead.
export function ProjectLabels({ project, role, forYou = true }: { project: ProjectCard; role: boolean; forYou?: boolean }) {
  return (
    <span className="project-labels">
      <span className="project-key mono">{project.key}</span>
      {role ? <span className="role-tag">{project.role}</span> : null}
      {/* What waits on the person (D-175): passed on to them, tagging them, reopened for them, or theirs to check. */}
      {forYou && project.for_me > 0 ? <span className="for-you-tag">{project.for_me.toLocaleString("en")} for you</span> : null}
    </span>
  );
}
