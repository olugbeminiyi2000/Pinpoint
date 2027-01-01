// The right of the comments page (13.1, M4 step 4): the comment chosen in the list, read on its own,
// so it shows even when the filters no longer list it. What it says, where and by whom, and what
// the person may do to it, stay at the top; below, behind tabs held in the address: its pictures
// and thread with the reply box, what happened before it, its places in the code, and its brief.
import type { Permission } from "@pinpointjs/shared/account";
import { chosenCommentSchema, type ChosenComment as Chosen } from "@pinpointjs/shared/inbox";
import { OpenInAppButton } from "../home/open-app";
import { ArrowLeft, ClipboardList, FileCode, FileQuestion, History, MessageSquare, MousePointerClick, RefreshCw, ServerCrash } from "lucide-react";
import { useEffect, useRef, useState, type RefObject } from "react";
import { exactTime, timeAgo } from "../home/project-facts";
import { Button } from "../ui/button";
import { EmptyState } from "../ui/empty-state";
import { Hint } from "../ui/hint";
import { Skeleton } from "../ui/skeleton";
import { TabBar } from "../ui/tab-bar";
import { ActionBar } from "./action-bar";
import { AgentClearing } from "./agent-clearing";
import { actionsFor } from "./comment-actions";
import { CommentBefore } from "./comment-before";
import { CommentBrief } from "./comment-brief";
import { CommentCode } from "./comment-code";
import { CommentExtras } from "./comment-extras";
import { CommentPictures } from "./comment-pictures";
import { pathOf, storyOf } from "./comment-story";
import { CommentThread, ReplyBox } from "./comment-thread";
import { ENVIRONMENT_WORDS, firstLine, holderWords, KINDS, KindMark, Face, StatusTag } from "./comment-words";
import type { Tab } from "./comments-address";
import { useLiveRead } from "./use-live-read";
import { THREAD_EVERY } from "../lib/use-freshen";

type Props = {
  number: string | null;
  tab: Tab;
  onTab: (tab: Tab) => void;
  onBack: () => void;
  focusOnOpen: number;
  held: readonly Permission[];
  me: string;
  extrasMost: number; // links and images the project allows on one comment (D-156)
  appAddresses: readonly string[]; // the app's addresses, for Open in app (13.3, D-158)
  fresh: number; // changes when a comment was changed elsewhere on the page (the board): read again
  onChanged: () => void; // the list and counts read again, quietly
};

export function ChosenComment({ number, tab, onTab, onBack, focusOnOpen, held, me, extrasMost, appAddresses, fresh, onChanged }: Props) {
  const read = useLiveRead(number ? `/api/comments/${encodeURIComponent(number)}` : null, chosenCommentSchema, "Reading the comment", THREAD_EVERY);
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = read.data && read.data.number === number ? read.data : null;

  useEffect(() => {
    if (fresh > 0) read.refresh();
  }, [fresh]);

  // Enter on a line brings the keyboard here, to the comment's heading.
  useEffect(() => {
    if (focusOnOpen > 0) heading.current?.focus();
  }, [focusOnOpen, shown?.number]);

  if (number === null) {
    return (
      <EmptyState icon={<MousePointerClick size={20} />} title="Choose a comment">
        Press a comment in the list to read it here. With the keyboard, <kbd>J</kbd> and <kbd>K</kbd> move through the list and <kbd>?</kbd> shows every key.
      </EmptyState>
    );
  }
  if (read.failed && !shown) {
    const gone = read.failed.status === 404;
    return gone ? (
      <EmptyState icon={<FileQuestion size={20} />} title="This comment is not here" action={<BackButton onBack={onBack} />}>
        There is no comment {number} that you can see. It may be in another project, or the number may be mistyped.
      </EmptyState>
    ) : (
      <EmptyState tone="danger" icon={<ServerCrash size={20} />} title="The comment could not be read" action={<Button icon={<RefreshCw size={16} aria-hidden="true" />} onClick={read.reload}>Try again</Button>}>
        {read.failed.message}
      </EmptyState>
    );
  }
  if (!shown) return <ChosenSkeleton />;
  return (
    <ChosenBody
      comment={shown}
      tab={tab}
      onTab={onTab}
      held={held}
      me={me}
      extrasMost={extrasMost}
      appAddresses={appAddresses}
      headingRef={heading}
      onBack={onBack}
      onChanged={(changed) => {
        read.set(changed);
        onChanged();
      }}
    />
  );
}

function ChosenBody({ comment, tab, onTab, held, me, extrasMost, appAddresses, headingRef, onBack, onChanged }: { comment: Chosen; tab: Tab; onTab: (tab: Tab) => void; held: readonly Permission[]; me: string; extrasMost: number; appAddresses: readonly string[]; headingRef: RefObject<HTMLHeadingElement | null>; onBack: () => void; onChanged: (comment: Chosen) => void }) {
  const replyBox = useRef<HTMLTextAreaElement>(null);
  const [wantsReply, setWantsReply] = useState(0);
  const mayReply = held.includes("reply");
  const actions = actionsFor(comment, held, me);
  const passes = comment.thread.filter((e) => e.type === "passed").length;
  // Those named with @ as it was made (D-169), each once.
  const tagged = [...new Set(comment.thread.filter((e) => e.type === "tagged" && e.to).map((e) => e.to!.name))];
  const replies = comment.thread.filter((e) => e.type !== "created").length;
  const before = storyOf(comment).length - 1;
  // With no title, the comment's first line is its heading, as in the list, and the rest its text.
  const heading = comment.title ?? firstLine(comment.text);
  const rest = comment.title ? comment.text : comment.text.slice(comment.text.indexOf(heading) + heading.length).trim();

  // R: the reply box, on the Comment tab, once it is drawn.
  useEffect(() => {
    if (wantsReply > 0 && tab === "comment") replyBox.current?.focus();
  }, [wantsReply, tab]);

  return (
    <article className="chosen" aria-labelledby="chosen-title">
      <div className="chosen-bar">
        <span className="chosen-back">
          <BackButton onBack={onBack} />
        </span>
        <span className="mono chosen-number">{comment.number}</span>
        <span className="chosen-tags">
          <span className="chosen-kind">
            <KindMark kind={comment.kind} size="small" />
            {KINDS[comment.kind].words}
          </span>
          <StatusTag status={comment.status} />
        </span>
      </div>
      <h2 id="chosen-title" className="chosen-title" ref={headingRef} tabIndex={-1}>
        {heading}
      </h2>
      {rest ? <p className="chosen-text">{rest}</p> : null}
      <dl className="chosen-facts chosen-facts-top">
        <div>
          <dt>On</dt>
          <dd>{comment.plain_name}</dd>
        </div>
        <div>
          <dt>Page</dt>
          <dd className="chosen-page-row">
            <span className="mono chosen-page">{pathOf(comment.page.url)}</span>
            <OpenInAppButton pageUrl={comment.page.url} appAddresses={appAddresses} number={comment.number} />
          </dd>
        </div>
        <div>
          <dt>Made by</dt>
          <dd className="chosen-person">
            <Person name={comment.author.name} me={me} />
            <span className="soft">
              <Hint text={exactTime(comment.created_at)}>
                <span tabIndex={0}>{timeAgo(comment.created_at)}</span>
              </Hint>
              , on {ENVIRONMENT_WORDS[comment.environment]}
            </span>
          </dd>
        </div>
        {comment.claimed_by ? (
          <div>
            <dt>{holderWords(comment.status)}</dt>
            <dd className="chosen-person">
              <Person name={comment.claimed_by.name} me={me} />
            </dd>
          </div>
        ) : null}
        {comment.passed_to ? (
          <div>
            <dt>Passed on to</dt>
            <dd className="chosen-person">
              <Person name={comment.passed_to.name} me={me} />
              {passes > 1 ? <span className="soft">, passed on {passes} times</span> : null}
            </dd>
          </div>
        ) : null}
        {tagged.length ? (
          <div>
            <dt>Tagged</dt>
            <dd className="chosen-person">
              {tagged.map((name) => (
                <Person key={name} name={name} me={me} />
              ))}
            </dd>
          </div>
        ) : null}
      </dl>
      {held.includes("fix") ? <AgentClearing comment={comment} onChanged={onChanged} /> : null}
      <ActionBar
        comment={comment}
        actions={actions}
        onChanged={onChanged}
        onReplyKey={
          mayReply
            ? () => {
                onTab("comment");
                setWantsReply((n) => n + 1);
              }
            : null
        }
      />
      <TabBar
        label="Parts of the comment"
        value={tab}
        onChange={onTab}
        tabs={[
          { value: "comment", label: "Thread", icon: <MessageSquare size={16} aria-hidden="true" />, count: replies || undefined },
          { value: "before", label: "Before it", icon: <History size={16} aria-hidden="true" />, count: before || undefined },
          { value: "code", label: "Code", icon: <FileCode size={16} aria-hidden="true" /> },
          { value: "brief", label: "Brief", icon: <ClipboardList size={16} aria-hidden="true" /> },
        ]}
      >
        {tab === "comment" ? (
          <div className="chosen-part">
            <CommentPictures comment={comment} />
            <CommentExtras comment={comment} mayAdd={mayReply} most={extrasMost} onChanged={onChanged} />
            <CommentThread comment={comment} me={me} />
            {mayReply ? <ReplyBox key={comment.number} ref={replyBox} number={comment.number} onSent={onChanged} /> : null}
          </div>
        ) : tab === "before" ? (
          <CommentBefore comment={comment} />
        ) : tab === "code" ? (
          <CommentCode comment={comment} />
        ) : (
          <CommentBrief number={comment.number} updatedAt={comment.updated_at} />
        )}
      </TabBar>
    </article>
  );
}

// A person in the comment's facts: their round mark (initials, or Me), then their name.
function Person({ name, me }: { name: string; me: string }) {
  return (
    <span className="chosen-who">
      <Face name={name} me={me} className="chosen-avatar" />
      {name}
    </span>
  );
}

// On a narrow screen the comment takes the list's place: this goes back to it (as Esc does).
function BackButton({ onBack }: { onBack: () => void }) {
  return (
    <Hint text="Back to the list (Esc)">
      <button type="button" className="chosen-back-button" aria-label="Back to the list" onClick={onBack}>
        <ArrowLeft size={16} aria-hidden="true" />
      </button>
    </Hint>
  );
}

function ChosenSkeleton() {
  return (
    <div className="chosen" aria-busy="true" aria-label="Loading the comment">
      <div className="chosen-bar">
        <Skeleton width={90} height={14} />
        <Skeleton width={120} height={20} />
      </div>
      <Skeleton width="70%" height={24} />
      <Skeleton width="95%" />
      <Skeleton width="80%" />
      <div className="chosen-facts">
        {[0, 1, 2, 3].map((n) => (
          <Skeleton key={n} width={`${50 + n * 10}%`} height={12} />
        ))}
      </div>
    </div>
  );
}
