// The newest comments waiting for someone, on a big project card (D-099): the room a big card has
// is used for what to look at first. Each opens its saved page.
import { waitingCommentsSchema, type ProjectCard, type WaitingComment } from "@pinpointjs/shared/account";
import { KINDS } from "../comments/comment-words";
import { useCallback, useEffect, useState } from "react";
import { useFreshen } from "../lib/use-freshen";
import { request } from "../lib/api";
import { Skeleton } from "../ui/skeleton";
import { timeAgo } from "./project-facts";
import { appLink } from "../lib/router";
import { commentsPath } from "../comments/comments-address";

export const RECENT_SHOWN = 3;


type Recent = { state: "loading" } | { state: "ready"; items: WaitingComment[] } | { state: "failed" };

export function RecentWaiting({ project }: { project: ProjectCard }) {
  const [recent, setRecent] = useState<Recent>({ state: "loading" });

  // Kept fresh like the rest of the page (D-104, D-181): a later read that fails keeps what is shown.
  const read = useCallback(
    (quiet: boolean, current: () => boolean) =>
      request("GET", `/api/projects/${encodeURIComponent(project.key)}/comments?status=open,reopened&limit=${RECENT_SHOWN}`, waitingCommentsSchema, "Reading the newest comments")
        .then(({ items }) => current() && setRecent({ state: "ready", items }))
        .catch(() => current() && !quiet && setRecent({ state: "failed" })),
    [project.key],
  );
  useEffect(() => {
    let current = true;
    void read(false, () => current);
    return () => {
      current = false;
    };
  }, [read]);
  useFreshen(() => void read(true, () => true), recent.state === "ready");

  return (
    <div className="recent">
      <h3 className="recent-title">Newest waiting</h3>
      {recent.state === "loading" ? (
        <ul className="recent-list" aria-busy="true" aria-label="Loading the newest comments">
          {Array.from({ length: Math.min(RECENT_SHOWN, project.waiting) }, (_, n) => (
            <li key={n} className="recent-row">
              <Skeleton width={28} height={28} />
              <span className="recent-words">
                <Skeleton width="75%" />
                <Skeleton width="45%" />
              </span>
            </li>
          ))}
        </ul>
      ) : recent.state === "failed" ? (
        <p className="recent-note soft">The newest comments could not be read. Open the comments to see them.</p>
      ) : (
        <ul className="recent-list">
          {recent.items.map((comment) => {
            const kind = KINDS[comment.kind];
            const Icon = kind.icon;
            return (
              <li key={comment.number}>
                <a className="recent-row" {...appLink(`${commentsPath(project.key)}?c=${encodeURIComponent(comment.number)}`)}>
                  <span className={`recent-kind recent-kind-${comment.kind}`} aria-label={kind.words}>
                    <Icon size={14} aria-hidden="true" />
                  </span>
                  <span className="recent-words">
                    <span className="recent-text">{comment.title ?? comment.text}</span>
                    <span className="recent-meta soft">
                      <span className="mono">{comment.number}</span> on {comment.plain_name}, by {comment.author.name}, {timeAgo(comment.created_at)}
                    </span>
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
