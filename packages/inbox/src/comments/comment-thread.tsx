// A comment's thread (design.md 10): every line oldest first, each with who and when, what they
// wrote kept as they wrote it; then the reply box for those who may reply. Ctrl+Enter sends.
import { chosenCommentSchema, STATUS_WORDS, type ChosenComment, type ThreadLine } from "@pinpointjs/shared/inbox";
import { Send } from "lucide-react";
import { COMMENT_TEXT_CEILING } from "@pinpointjs/shared/limits";
import { forwardRef, useLayoutEffect, useRef, useState } from "react";
import { exactTime, timeAgo } from "../home/project-facts";
import { messageOf, request } from "../lib/api";
import { Alert } from "../ui/alert";
import { Button } from "../ui/button";
import { Hint } from "../ui/hint";
import { ENVIRONMENT_WORDS, Face } from "./comment-words";

export function threadWords(e: ThreadLine, environment: ChosenComment["environment"]): string {
  const who = e.by?.name ?? "Pinpoint";
  const commit = (e.commit ?? "").slice(0, 7);
  switch (e.type) {
    case "created":
      return `${who} made it`;
    case "reply":
      return `${who} replied`;
    case "claimed":
      return e.to ? `${who} took it over from ${e.to.name}` : `${who} claimed it`;
    case "fix_linked":
      return commit ? `${who} marked it fixed in ${commit}` : `${who} marked it fixed, with no commit linked`;
    case "fix_live":
      return `The fix went live on ${ENVIRONMENT_WORDS[environment]}${commit ? ` in the deploy of ${commit}` : ""}`;
    case "passed":
      // With no note, it was said as the comment was made (D-169).
      return e.text ? `${who} passed it on to ${e.to?.name ?? "someone"}` : `${who} made it for ${e.to?.name ?? "someone"}`;
    case "tagged":
      return `${who} tagged ${e.to?.name ?? "someone"}`;
    case "extra_added":
      return e.text ? `${who} added a link` : `${who} added an image`;
    case "commit_mentioned":
      return `${who} mentioned it in commit ${commit}`;
    case "cleared":
      return `${who} cleared it for agents`;
    case "status":
      if (e.from_status === "in_progress" && e.to_status === "open") return `${who} let it go; it is open again`;
      // A move said as what the person did, the way it reads in the thread (D-179).
      if (e.to_status === "reopened" || e.to_status === "accepted" || e.to_status === "answered") return `${who} ${STATUS_WORDS[e.to_status]} it`;
      return `${who} marked it ${e.to_status ? STATUS_WORDS[e.to_status] : "changed"}`;
  }
}

// What someone wrote is a message (D-178): a reply, a note passing it on, the reason for reopening
// it or for won't do, an answer, a fix's note. Everything else happened without words: activity.
export const isMessage = (e: ThreadLine): boolean => e.type !== "extra_added" && (e.text ?? "").trim() !== "";

// The site a link added to the comment goes to, said in its activity line: the link itself is shown
// once, in Links and images.
const siteOf = (address: string): string => {
  try {
    return new URL(address).hostname.replace(/^www\./, "");
  } catch {
    return address;
  }
};

// The author's own comment is cleared for agents as it is made (D-220): a line with nothing to tell.
const ownClearing = (e: ThreadLine, c: ChosenComment): boolean => e.type === "cleared" && e.by?.name === c.author.name;

// The conversation (D-178), oldest first: each message with its writer's round mark, name and what
// they did, the words in a card; each piece of activity one short quiet line.
export function CommentThread({ comment, me }: { comment: ChosenComment; me: string }) {
  const messages = comment.thread.filter(isMessage).length;
  return (
    <section className="conversation" aria-labelledby={`conversation-${comment.number}`}>
      <div className="part-head">
        <h3 id={`conversation-${comment.number}`} className="part-title">
          Conversation
        </h3>
        <span className="part-count">{messages === 1 ? "1 message" : `${messages} messages`}</span>
      </div>
      <ol className="thread">
        {comment.thread.filter((e) => !ownClearing(e, comment)).map((e, n) => {
          const when = (
            <Hint text={exactTime(e.at)}>
              <span className="thread-when" tabIndex={0}>
                {timeAgo(e.at)}
              </span>
            </Hint>
          );
          const words = threadWords(e, comment.environment);
          if (!isMessage(e)) {
            return (
              <li key={`${e.at}-${n}`} className={`activity thread-${e.type}`}>
                <span className="thread-dot" aria-hidden="true" />
                <span className="activity-words">
                  {words}
                  {e.type === "extra_added" && e.text ? (
                    <>
                      {": "}
                      <a className="activity-link" href={e.text} target="_blank" rel="noopener noreferrer nofollow">
                        {siteOf(e.text)}
                      </a>
                    </>
                  ) : null}
                </span>
                {when}
              </li>
            );
          }
          const who = e.by?.name ?? "Pinpoint";
          // What they did, after their name; a plain reply needs no words.
          const doing = e.type === "reply" ? "" : words.startsWith(`${who} `) ? words.slice(who.length + 1) : words;
          return (
            <li key={`${e.at}-${n}`} className={`message thread-${e.type}${e.by?.name === me ? " message-mine" : ""}`}>
              {e.by ? <Face name={e.by.name} me={me} className="message-face" /> : <span className="avatar message-face" aria-hidden="true">P</span>}
              <div className="message-body">
                <div className="message-head">
                  <span className="message-who">{who}</span>
                  {doing ? <span className="message-doing">{doing}</span> : null}
                  {when}
                </div>
                <p className="message-text">{e.text}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// The reply box (D-174): one card holding the writing and, under it, the keys and the Reply button.
// It grows with what is written, up to REPLY_TALLEST, then scrolls; near the most a reply may hold
// it says how much is left, and past it says so in red and will not send.
export const REPLY_TALLEST = 240;
const REPLY_WARN_FROM = COMMENT_TEXT_CEILING * 0.9;
const characters = (n: number) => `${n.toLocaleString("en")} ${n === 1 ? "character" : "characters"}`;
const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

export const ReplyBox = forwardRef<HTMLTextAreaElement, { number: string; onSent: (comment: ChosenComment) => void }>(function ReplyBox({ number, onSent }, ref) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement | null>(null);
  const tooLong = text.length > COMMENT_TEXT_CEILING;
  // Grows with the words: measured from nothing each time, so it also shrinks once sent.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, REPLY_TALLEST)}px`;
    el.style.overflowY = el.scrollHeight > REPLY_TALLEST ? "auto" : "hidden";
  }, [text]);
  const send = async () => {
    if (!text.trim() || sending || tooLong) return;
    setSending(true);
    setFailed(null);
    try {
      const comment = await request("POST", `/api/comments/${encodeURIComponent(number)}/replies`, chosenCommentSchema, "Sending the reply", { text });
      setText("");
      onSent(comment);
    } catch (error) {
      setFailed(messageOf(error));
    } finally {
      setSending(false);
    }
  };
  return (
    <form
      className="reply"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      {failed ? <Alert title="The reply was not sent">{failed}</Alert> : null}
      <div className={`reply-card${tooLong ? " reply-card-wrong" : ""}`}>
        <textarea
          ref={(el) => {
            box.current = el;
            if (typeof ref === "function") ref(el);
            else if (ref) ref.current = el;
          }}
          className="reply-box"
          value={text}
          rows={2}
          aria-label="Reply"
          aria-describedby={`reply-keys-${number}`}
          aria-invalid={tooLong || undefined}
          placeholder="Write a reply"
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              void send();
            }
            if (event.key === "Escape") event.currentTarget.blur();
          }}
        />
        <div className="reply-foot">
          <span className="reply-hint" id={`reply-keys-${number}`}>
            {text.length >= REPLY_WARN_FROM ? (
              <span className={tooLong ? "reply-count reply-count-wrong" : "reply-count"} role={tooLong ? "alert" : undefined}>
                {tooLong ? `${characters(text.length - COMMENT_TEXT_CEILING)} too long` : `${characters(COMMENT_TEXT_CEILING - text.length)} left`}
              </span>
            ) : (
              <>
                <kbd>{isMac ? "⌘" : "Ctrl"}</kbd>
                <kbd>Enter</kbd>
                <span>to send</span>
              </>
            )}
          </span>
          <Button type="submit" look="primary" icon={<Send size={16} aria-hidden="true" />} busy={sending} busyText="Sending…" disabled={!text.trim() || tooLong}>
            Reply
          </Button>
        </div>
      </div>
    </form>
  );
});
