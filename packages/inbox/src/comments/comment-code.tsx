// Where the comment is in the code (4.4, 4.5): the place to start from, where the part is drawn and
// where it is used; which version of the code those lines belong to (design.md 15); and the fix:
// its commit, and the deploy that made it live (12.3).
import type { ChosenComment } from "@pinpointjs/shared/inbox";
import { exactTime, timeAgo } from "../home/project-facts";
import { Hint } from "../ui/hint";
import { ENVIRONMENT_WORDS } from "./comment-words";

type Place = NonNullable<ChosenComment["code_location"]["leading"]>;

const SOURCES: Record<ChosenComment["code_location"]["source"], string> = {
  readable: "Read from the page while the app ran on a computer.",
  manifest: "Read from the build's list of places.",
  none: "Not known yet: the build's list of places has not arrived.",
};

function PlaceLine({ place }: { place: Place }) {
  return (
    <span className="place">
      <code className="place-file">
        {place.file}:{place.line}:{place.col}
      </code>
      {place.component || place.shared ? (
        <span className="place-note">
          {place.component ? `in ${place.component}` : ""}
          {place.component && place.shared ? ", " : ""}
          {place.shared ? "shared code" : ""}
        </span>
      ) : null}
    </span>
  );
}

export function CommentCode({ comment }: { comment: ChosenComment }) {
  const loc = comment.code_location;
  const live = [...comment.thread].reverse().find((e) => e.type === "fix_live");
  const commit = comment.commit?.slice(0, 7) ?? null;
  return (
    <div className="code">
      <p className="code-source">{SOURCES[loc.source]}</p>
      <dl className="chosen-facts">
        <div>
          <dt>Start here</dt>
          <dd>{loc.leading ? <PlaceLine place={loc.leading} /> : <span className="soft">Not known</span>}</dd>
        </div>
        <div>
          <dt>Drawn at</dt>
          <dd>{loc.drawn_at ? <PlaceLine place={loc.drawn_at} /> : <span className="soft">Not known</span>}</dd>
        </div>
        <div>
          <dt>Used at</dt>
          <dd>
            {loc.used_at.length ? (
              <ul className="place-list">
                {loc.used_at.map((u, n) => (
                  <li key={n}>
                    <PlaceLine place={u} />
                  </li>
                ))}
              </ul>
            ) : (
              <span className="soft">{loc.fiber_found ? "Nowhere around it" : "Not seen: the page's parts could not be read"}</span>
            )}
          </dd>
        </div>
        <div>
          <dt>Version</dt>
          <dd>
            {loc.source === "readable"
              ? `The files as they were when it was made${commit ? `; the app started from ${commit}` : ""}.`
              : commit
                ? `Built from ${commit}${comment.changed ? ", with changes not yet committed" : ""}.`
                : "Not known."}
          </dd>
        </div>
        <div>
          <dt>Fix</dt>
          <dd>
            {comment.fix_commit ? (
              <>
                In <code>{comment.fix_commit.slice(0, 7)}</code>
                {live ? (
                  <span className="code-live">
                    {" "}
                    and live on {ENVIRONMENT_WORDS[comment.environment]}{" "}
                    <Hint text={exactTime(live.at)}>
                      <span tabIndex={0}>{timeAgo(live.at)}</span>
                    </Hint>
                    {live.commit ? <>, in the deploy of <code>{live.commit.slice(0, 7)}</code></> : null}
                  </span>
                ) : comment.status === "fixed" && comment.environment !== "local" ? (
                  <span className="soft">, not live yet: it goes live with the next deploy to {ENVIRONMENT_WORDS[comment.environment]} that holds it.</span>
                ) : null}
              </>
            ) : comment.thread.some((e) => e.type === "fix_linked") && (comment.status === "fixed" || comment.status === "accepted") ? (
              <span className="soft">Marked fixed with no commit linked, so a deploy does not make it live: check it on the app, then accept it.</span>
            ) : (
              <span className="soft">Not fixed yet</span>
            )}
          </dd>
        </div>
      </dl>
    </div>
  );
}
