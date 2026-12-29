// The middle of the comments page (13.1): the search line, then the comments found, newest first or
// best match first while searching (D-151), in pages. Each line is a real link to its own address,
// so it opens in a new tab too; pressing it shows the comment beside the list.
import type { CommentLine, CommentLines } from "@pinpointjs/shared/inbox";
import { CircleCheck, Columns3, Inbox, List, RefreshCw, SearchX, ServerCrash, Search, X } from "lucide-react";
import { forwardRef, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { initials } from "../home/app-shell";
import { exactTime, timeAgo } from "../home/project-facts";
import { appLink } from "../lib/router";
import { Button } from "../ui/button";
import { EmptyState } from "../ui/empty-state";
import { Hint } from "../ui/hint";
import { CursorPager } from "../ui/pager";
import { Skeleton } from "../ui/skeleton";
import { commentsPath, filtersSet, narrowed, writeView, type CommentsView, type Layout, type Rows } from "./comments-address";
import { firstLine, holderWords, KindMark, Named, StatusTag } from "./comment-words";
import type { LiveRead } from "./use-live-read";

export const SEARCH_PAUSE = 200;

type ListProps = {
  projectKey: string;
  view: CommentsView;
  lines: LiveRead<CommentLines> & { reload: () => void };
  total: number | null;
  onSearch: (q: string) => void;
  onChoose: (number: string) => void;
  onPages: (pages: string[]) => void;
  onRows: (rows: Rows) => void;
  onClear: () => void;
  onLayout: (layout: Layout) => void;
  board: ReactNode; // drawn in place of the lines when the board is chosen
  me: string; // the signed-in person's name, said with "Me" (D-172)
};

export const CommentList = forwardRef<HTMLInputElement, ListProps>(function CommentList({ projectKey, view, lines, total, onSearch, onChoose, onPages, onRows, onClear, onLayout, board, me }, searchRef) {
  const items = lines.data?.items ?? [];
  const searching = view.q.trim() !== "";
  const refused = lines.failed?.status === 400 ? lines.failed.message : null;

  return (
    <div className="list-area">
      <SearchLine ref={searchRef} q={view.q} refused={searching ? refused : null} onSearch={onSearch} />
      <div className="list-summary" aria-live="polite">
        {total === null ? (
          <Skeleton width={120} height={12} />
        ) : (
          <span>
            <b>{total.toLocaleString("en")}</b> {total === 1 ? "comment" : "comments"}
            <span className="soft">{view.layout === "board" ? ", by where each stands" : searching ? ", best match first" : ", newest first"}</span>
          </span>
        )}
        <LayoutSwitch layout={view.layout} onLayout={onLayout} />
      </div>
      <div className={view.layout === "board" ? "list-scroll board-scroll" : "list-scroll"}>
        {view.layout === "board" ? (
          refused ? (
            <EmptyState icon={<SearchX size={20} />} title="The search could not be read">
              {refused} Change the search, or take it away to see every comment.
            </EmptyState>
          ) : (
            board
          )
        ) : lines.failed && !refused ? (
          <EmptyState tone="danger" icon={<ServerCrash size={20} />} title="The comments could not be read" action={<Button icon={<RefreshCw size={16} aria-hidden="true" />} onClick={lines.reload}>Try again</Button>}>
            {lines.failed.message}
          </EmptyState>
        ) : refused ? (
          <EmptyState icon={<SearchX size={20} />} title="The search could not be read">
            {refused} Change the search, or take it away to see every comment.
          </EmptyState>
        ) : lines.data === null ? (
          <ListSkeleton rows={Math.min(view.rows, 8)} />
        ) : items.length === 0 ? (
          view.forMe && filtersSet(view) === 1 && !searching ? (
            <EmptyState icon={<CircleCheck size={20} />} title="Nothing waits on you here" action={<Button icon={<X size={16} aria-hidden="true" />} onClick={onClear}>Show every comment</Button>}>
              Comments passed on to you, tagging you, reopened for you, or yours to check show here.
            </EmptyState>
          ) : narrowed(view) ? (
            <EmptyState icon={<SearchX size={20} />} title="Nothing matches" action={<Button icon={<X size={16} aria-hidden="true" />} onClick={onClear}>Clear the search and filters</Button>}>
              No comment matches {searching && filtersSet(view) > 0 ? "this search with these filters" : searching ? "this search" : "these filters"}. Try fewer words or fewer filters.
            </EmptyState>
          ) : (
            <EmptyState icon={<Inbox size={20} />} title="No comments here yet">
              Comments made in this place show here as they arrive.
            </EmptyState>
          )
        ) : (
          <ol className={`lines${lines.reading ? " lines-reading" : ""}`} aria-label="Comments" aria-busy={lines.reading || undefined}>
            {items.map((line) => (
              <Line key={line.number} line={line} me={me} chosen={line.number === view.chosen} href={commentsPath(projectKey) + writeView({ ...view, chosen: line.number })} onChoose={onChoose} />
            ))}
          </ol>
        )}
      </div>
      {view.layout === "list" && lines.data !== null && !lines.failed && (items.length > 0 || view.pages.length > 0) ? (
        <CursorPager
          page={view.pages.length + 1}
          perPage={view.rows}
          shown={items.length}
          what="comments"
          more={lines.data.next !== null}
          onBefore={() => onPages(view.pages.slice(0, -1))}
          onAfter={() => lines.data?.next && onPages([...view.pages, lines.data.next])}
          onPerPage={(rows) => onRows(rows as Rows)}
        />
      ) : null}
    </div>
  );
});

// The list or the board: one switch, its choice in the address (D-149).
const LAYOUT_CHOICES: { value: Layout; label: string; icon: ReactNode }[] = [
  { value: "list", label: "List", icon: <List size={16} aria-hidden="true" /> },
  { value: "board", label: "Board", icon: <Columns3 size={16} aria-hidden="true" /> },
];

function LayoutSwitch({ layout, onLayout }: { layout: Layout; onLayout: (layout: Layout) => void }) {
  return (
    <span className="layout-switch" role="group" aria-label="Show as">
      {LAYOUT_CHOICES.map((choice) => (
        <button key={choice.value} type="button" className="layout-choice" aria-pressed={layout === choice.value} onClick={() => onLayout(choice.value)}>
          {choice.icon}
          <span>{choice.label}</span>
        </button>
      ))}
    </span>
  );
}

// The search line: words and typed filters, sent after a short pause in typing (13.2).
const SearchLine = forwardRef<HTMLInputElement, { q: string; refused: string | null; onSearch: (q: string) => void }>(function SearchLine({ q, refused, onSearch }, ref) {
  const [draft, setDraft] = useState(q);
  const sent = useRef(q);
  // A change of the address from elsewhere (Back, a link, Clear) shows in the box.
  useEffect(() => {
    if (q !== sent.current) {
      sent.current = q;
      setDraft(q);
    }
  }, [q]);
  // The pause counts from the last key only: the page draws again as its reads come in, each time
  // with a new onSearch, and that must not start the pause again (it held a search back by most of
  // a second while the page loaded, D-184). The newest onSearch is the one called, so the search
  // keeps whatever else changed meanwhile, such as a comment chosen.
  const latest = useRef(onSearch);
  useEffect(() => {
    latest.current = onSearch;
  });
  useEffect(() => {
    if (draft === sent.current) return;
    const timer = setTimeout(() => {
      sent.current = draft;
      latest.current(draft);
    }, SEARCH_PAUSE);
    return () => clearTimeout(timer);
  }, [draft]);
  // The help under the box shows while the box has focus. A press elsewhere takes the focus away,
  // and hiding the help then would move the page up under the pointer before the press is let go,
  // so the press would miss what it was on (D-184). Left by a press, the help stays until the
  // press is over and its click has landed; left by the keyboard, it goes at once.
  const pressed = useRef(false);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    const down = () => {
      pressed.current = true;
    };
    const up = () => {
      pressed.current = false;
      setTimeout(() => setHeld(false), 0);
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
    };
  }, []);
  return (
    <div className={`search-line${refused ? " search-wrong" : ""}${held ? " search-held" : ""}`}>
      <label className="search-box">
        <Search size={16} aria-hidden="true" />
        <input
          ref={ref}
          type="search"
          value={draft}
          aria-label="Search the comments"
          aria-describedby="search-help"
          aria-invalid={refused ? true : undefined}
          placeholder="Search, or type status:open, by:name, #12"
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => setHeld(pressed.current)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              if (draft) setDraft("");
              else event.currentTarget.blur();
            }
          }}
        />
        <kbd className="search-key" aria-hidden="true">
          /
        </kbd>
      </label>
      <p id="search-help" className="search-help">
        Finds words in titles, text, replies, pages and files, with small typing mistakes forgiven. Also: kind:bug, page:/path, file:src/part.
      </p>
    </div>
  );
});

function Line({ line, me, chosen, href, onChoose }: { line: CommentLine; me: string; chosen: boolean; href: string; onChoose: (number: string) => void }) {
  const plain = (event: MouseEvent<HTMLAnchorElement>) => !(event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
  const link = appLink(href);
  return (
    <li>
      <a
        className={`line${chosen ? " line-chosen" : ""}`}
        href={link.href}
        data-number={line.number}
        aria-current={chosen ? "true" : undefined}
        onClick={(event) => {
          if (!plain(event)) return;
          event.preventDefault();
          onChoose(line.number);
        }}
      >
        <KindMark kind={line.kind} />
        <span className="line-main">
          <span className="line-title">{line.title ?? firstLine(line.text)}</span>
          <span className="line-meta">
            <span className="mono line-number">{line.number}</span>
            <span className="line-fact">{line.title ? line.page_group || line.plain_name : `On ${line.plain_name}`}</span>
            <span className="line-fact">
              <Named name={line.author.name} me={me} />
            </span>
            <Hint text={exactTime(line.created_at)}>
              <span className="line-fact">{timeAgo(line.created_at)}</span>
            </Hint>
          </span>
        </span>
        <span className="line-side">
          <StatusTag status={line.status} />
          {line.claimed_by ? (
            <Hint text={`${holderWords(line.status)} ${line.claimed_by.name === me ? "you" : line.claimed_by.name}${line.status === "in_progress" && line.claimed_at ? `, since ${timeAgo(line.claimed_at)}` : ""}`}>
              <span className={`avatar line-holder${line.claimed_by.name === me ? " avatar-me" : ""}`} aria-label={`${holderWords(line.status)} ${line.claimed_by.name === me ? "you" : line.claimed_by.name}`}>
                {line.claimed_by.name === me ? "Me" : initials(line.claimed_by.name)}
              </span>
            </Hint>
          ) : null}
        </span>
      </a>
    </li>
  );
}

function ListSkeleton({ rows }: { rows: number }) {
  return (
    <ol className="lines" aria-busy="true" aria-label="Loading the comments">
      {Array.from({ length: rows }, (_, n) => (
        <li key={n} className="line line-skeleton">
          <Skeleton width={28} height={28} />
          <span className="line-main">
            <Skeleton width={`${60 + ((n * 13) % 30)}%`} />
            <Skeleton width="40%" height={12} />
          </span>
          <Skeleton width={64} height={20} />
        </li>
      ))}
    </ol>
  );
}
