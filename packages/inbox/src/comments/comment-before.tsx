// What happened before the comment (D-149), then the page it was made on: its address, title,
// screen and browser, and anything the app said about itself.
import type { ChosenComment } from "@pinpointjs/shared/inbox";
import { CircleAlert, Globe, Keyboard, MessageSquare, MousePointerClick } from "lucide-react";
import { exactTime } from "../home/project-facts";
import { Hint } from "../ui/hint";
import { before, storyOf, type StoryLine } from "./comment-story";

const ICONS: Record<StoryLine["kind"], typeof Globe> = { step: MousePointerClick, request: Globe, error: CircleAlert, made: MessageSquare };

export function CommentBefore({ comment }: { comment: ChosenComment }) {
  const story = storyOf(comment);
  const context = Object.entries(comment.app_context);
  const { viewport } = comment.page;
  return (
    <div className="before">
      {story.length === 1 ? (
        <p className="before-none">Nothing was recorded before it: no clicks, requests or errors on the page in the moments before.</p>
      ) : (
        <ol className="story" aria-label="What happened before, oldest first">
          {story.map((line, n) => {
            const Icon = line.kind === "step" && line.words.startsWith("Pressed") ? Keyboard : ICONS[line.kind];
            return (
              <li key={n} className={`story-line story-${line.kind}${line.bad ? " story-bad" : ""}`}>
                <span className="story-icon" aria-hidden="true">
                  <Icon size={14} />
                </span>
                <span className="story-words">
                  <span className={line.kind === "request" || line.kind === "error" ? "mono story-main" : "story-main"}>{line.words}</span>
                  {line.detail ? <span className="story-detail">{line.detail}</span> : null}
                </span>
                <Hint text={exactTime(line.at)}>
                  <span className="story-when" tabIndex={0}>
                    {line.kind === "made" ? "then" : before(line.at, comment.created_at)}
                  </span>
                </Hint>
              </li>
            );
          })}
        </ol>
      )}
      <h3 className="section-title">The page</h3>
      <dl className="chosen-facts">
        <div>
          <dt>Address</dt>
          <dd className="mono">{comment.page.url}</dd>
        </div>
        <div>
          <dt>Title</dt>
          <dd>{comment.page.title || "None"}</dd>
        </div>
        <div>
          <dt>Screen</dt>
          <dd>
            {viewport.width} × {viewport.height}, scrolled to {Math.round(comment.anchor.scroll.x)}, {Math.round(comment.anchor.scroll.y)}
          </dd>
        </div>
        {context.map(([key, value]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{String(value)}</dd>
          </div>
        ))}
        <div>
          <dt>Browser</dt>
          <dd className="before-browser">{comment.page.browser}</dd>
        </div>
      </dl>
    </div>
  );
}
