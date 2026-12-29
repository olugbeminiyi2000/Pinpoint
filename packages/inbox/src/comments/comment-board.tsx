// The board (D-062, D-149, M4 step 5): the same comments as the list, in four columns by where each
// stands (the home's four places), each column read from the server with the page's filters and
// paged on its own. A card moves by dragging it to another column, or by its menu, which works
// from the keyboard and on a phone; only to a column an action the person may do leads to. A
// move is the same action as the comment's own buttons, with the same boxes and refusals.
import type { Permission } from "@pinpointjs/shared/account";
import { commentLinesSchema, type CommentCounts, type CommentLine, type Status } from "@pinpointjs/shared/inbox";
import { Menu } from "@base-ui/react/menu";
import { ChevronLeft, ChevronRight, Ellipsis, RefreshCw } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent } from "react";
import { initials } from "../home/app-shell";
import { exactTime, STANDING, timeAgo, type Standing } from "../home/project-facts";
import { messageOf } from "../lib/api";
import { appLink } from "../lib/router";
import { Alert } from "../ui/alert";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Hint } from "../ui/hint";
import { Skeleton } from "../ui/skeleton";
import { AskBox, ICONS, sendAction } from "./action-bar";
import { actionsFor, movesTo, MOVES_TO, type Action } from "./comment-actions";
import { firstLine, holderWords, KindMark, STANDING_OF, StatusTag } from "./comment-words";
import { commentsPath, filterQuery, writeView, type CommentsView } from "./comments-address";
import { useLiveRead } from "./use-live-read";
import { useWheelSideways } from "./use-wheel-sideways";

export const COLUMNS: { part: Standing; words: string; statuses: Status[] }[] = STANDING.map((s) => ({
  part: s.part,
  words: s.long,
  statuses: (Object.keys(STANDING_OF) as Status[]).filter((status) => STANDING_OF[status] === s.part),
}));

// The status each column is named for: a card in it says its status only when it is another one
// (Reopened among the waiting, Live among the fixed, Answered or Won't do among the done).
const COLUMN_STATUS: Record<Standing, Status> = { waiting: "open", in_progress: "in_progress", fixed: "fixed", done: "accepted" };

// The statuses a column asks for: its own, narrowed by the status filter. None: it shows nothing.
export const columnStatuses = (column: Standing, chosen: readonly Status[]): Status[] =>
  COLUMNS.find((c) => c.part === column)!.statuses.filter((s) => chosen.length === 0 || chosen.includes(s));

type BoardProps = {
  projectKey: string;
  view: CommentsView;
  now: Date;
  counts: CommentCounts | null;
  held: readonly Permission[];
  me: string;
  fresh: number; // changes when something changed elsewhere: every column reads again
  onChoose: (number: string) => void;
  onChanged: () => void;
};

type Pending = { number: string; actions: Action[] } | null;

export function CommentBoard({ projectKey, view, now, counts, held, me, fresh, onChoose, onChanged }: BoardProps) {
  const [shown, setShown] = useState<Standing>("waiting"); // the one column a narrow screen shows
  const [dragging, setDragging] = useState<CommentLine | null>(null);
  const [over, setOver] = useState<Standing | null>(null);
  const [choosing, setChoosing] = useState<Pending>(null);
  const [asking, setAsking] = useState<{ number: string; action: Action } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  const done = () => {
    setFailed(null);
    onChanged();
  };
  const run = async (number: string, action: Action) => {
    setChoosing(null);
    if (action.asks !== "nothing") {
      setAsking({ number, action });
      return;
    }
    try {
      await sendAction(number, action.name, { text: "", commit: "" });
      done();
    } catch (error) {
      setFailed(messageOf(error));
    }
  };
  const move = (line: CommentLine, column: Standing) => {
    const actions = movesTo(line, column, held, me);
    if (actions.length === 1) void run(line.number, actions[0]!);
    else if (actions.length > 1) setChoosing({ number: line.number, actions });
  };

  const boardRef = useRef<HTMLDivElement | null>(null);
  useWheelSideways(boardRef);

  const total = (column: Standing) => {
    if (!counts) return null;
    const wanted = columnStatuses(column, view.status);
    return counts.status.filter((c) => wanted.includes(c.value as Status)).reduce((sum, c) => sum + c.count, 0);
  };

  return (
    <div className="board-area">
      {failed ? <Alert title="That did not happen">{failed}</Alert> : null}
      <div className="board-pick" role="group" aria-label="Column shown">
        {COLUMNS.map((c) => (
          <button key={c.part} type="button" className={`board-pick-one${shown === c.part ? " board-pick-on" : ""}`} aria-pressed={shown === c.part} onClick={() => setShown(c.part)}>
            <span>{c.words}</span>
            {total(c.part) ? <span className="count-badge">{total(c.part)!.toLocaleString("en")}</span> : null}
          </button>
        ))}
      </div>
      <div className="board" ref={boardRef}>
        {COLUMNS.map((c) => (
          <Column
            key={c.part}
            projectKey={projectKey}
            column={c}
            view={view}
            now={now}
            total={total(c.part)}
            held={held}
            me={me}
            fresh={fresh}
            narrowShown={shown === c.part}
            dragging={dragging}
            over={over === c.part}
            onChoose={onChoose}
            onAct={(number, action) => void run(number, action)}
            onDrag={setDragging}
            onOver={(yes) => setOver((now) => (yes ? c.part : now === c.part ? null : now))}
            onDrop={(line) => {
              setOver(null);
              setDragging(null);
              move(line, c.part);
            }}
          />
        ))}
      </div>
      {choosing ? (
        <Dialog open onClose={() => setChoosing(null)} title={`Move ${choosing.number} to Done`} intro="Two things lead there. Choose which one this is.">
          <div className="board-choices">
            {choosing.actions.map((action) => (
              <Button key={action.name} look={action.look} icon={ICONS[action.name]} onClick={() => void run(choosing.number, action)}>
                {action.label}
              </Button>
            ))}
          </div>
        </Dialog>
      ) : null}
      {asking ? (
        <AskBox
          key={`${asking.number}-${asking.action.name}`}
          number={asking.number}
          action={asking.action}
          onClose={() => setAsking(null)}
          onDone={() => {
            setAsking(null);
            done();
          }}
        />
      ) : null}
    </div>
  );
}

type ColumnProps = {
  projectKey: string;
  column: (typeof COLUMNS)[number];
  view: CommentsView;
  now: Date;
  total: number | null;
  held: readonly Permission[];
  me: string;
  fresh: number;
  narrowShown: boolean;
  dragging: CommentLine | null;
  over: boolean;
  onChoose: (number: string) => void;
  onAct: (number: string, action: Action) => void;
  onDrag: (line: CommentLine | null) => void;
  onOver: (yes: boolean) => void;
  onDrop: (line: CommentLine) => void;
};

function Column({ projectKey, column, view, now, total, held, me, fresh, narrowShown, dragging, over, onChoose, onAct, onDrag, onOver, onDrop }: ColumnProps) {
  const statuses = columnStatuses(column.part, view.status);
  // Each column keeps its own pages; a change of filters starts them again.
  const filters = filterQuery({ ...view, status: [] }, now).toString();
  const [pages, setPages] = useState<string[]>([]);
  useEffect(() => setPages([]), [filters, view.status.join(","), view.rows]);
  const path = useMemo(() => {
    if (statuses.length === 0) return null;
    const query = new URLSearchParams(filters);
    query.set("status", statuses.join(","));
    query.set("limit", String(view.rows));
    const cursor = pages[pages.length - 1];
    if (cursor) query.set("next", cursor);
    return `/api/projects/${encodeURIComponent(projectKey)}/comments?${query.toString()}`;
  }, [filters, statuses.join(","), view.rows, pages, projectKey]);
  const read = useLiveRead(path, commentLinesSchema, "Reading the comments");
  const items = read.data && read.from === path ? read.data.items : path === null ? [] : null;

  useEffect(() => {
    if (fresh > 0) read.refresh();
    // Only a new change elsewhere reads again; the read itself is not a reason.
  }, [fresh]);

  const canDrop = dragging !== null && movesTo(dragging, column.part, held, me).length > 0;
  const titleId = `board-${column.part}`;
  const page = pages.length + 1;

  return (
    <section
      className={["board-column", `board-${column.part}`, narrowShown ? "board-column-shown" : "", dragging && !canDrop && STANDING_OF[dragging.status] !== column.part ? "board-no-drop" : "", over && canDrop ? "board-drop" : ""].filter(Boolean).join(" ")}
      aria-labelledby={titleId}
      onDragOver={(event: DragEvent) => {
        if (!canDrop) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        onOver(true);
      }}
      onDragLeave={(event: DragEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) onOver(false);
      }}
      onDrop={(event: DragEvent) => {
        event.preventDefault();
        // A browser drops only where the drag-over allowed it; the move checks again in any case.
        if (dragging) onDrop(dragging);
      }}
    >
      <h3 className="board-head" id={titleId}>
        <span className={`board-dot standing-${column.part}`} aria-hidden="true" />
        <span className="board-name">{column.words}</span>
        {total !== null ? <span className="board-count">{total.toLocaleString("en")}</span> : null}
      </h3>
      {path === null ? (
        <p className="board-empty">Not in the status filter.</p>
      ) : read.failed && !read.data ? (
        <div className="board-empty">
          <p>{read.failed.message}</p>
          <Button icon={<RefreshCw size={16} aria-hidden="true" />} onClick={read.reload}>
            Try again
          </Button>
        </div>
      ) : items === null ? (
        <div className="board-cards" aria-busy="true" aria-label={`Loading ${column.words.toLowerCase()}`}>
          {[0, 1, 2].map((n) => (
            <Skeleton key={n} width="100%" height={72} />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="board-empty board-none">{page > 1 ? "Nothing more here." : "None here."}</p>
      ) : (
        <ol className={`board-cards${read.reading ? " lines-reading" : ""}`} aria-label={column.words}>
          {items.map((line) => (
            <Card key={line.number} line={line} chosen={line.number === view.chosen} href={commentsPath(projectKey) + writeView({ ...view, chosen: line.number })} actions={actionsFor(line, held, me)} onChoose={onChoose} onAct={onAct} onDrag={onDrag} />
          ))}
        </ol>
      )}
      {read.data && (pages.length > 0 || read.data.next !== null) ? (
        <nav className="board-pager" aria-label={`Pages of ${column.words.toLowerCase()}`}>
          <Hint text="Newer">
            <button type="button" className="pager-move" aria-label="Page before" disabled={page <= 1} onClick={() => setPages((p) => p.slice(0, -1))}>
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
          </Hint>
          <span className="soft">Page {page}</span>
          <Hint text="Older">
            <button type="button" className="pager-move" aria-label="Page after" disabled={read.data.next === null} onClick={() => read.data?.next && setPages((p) => [...p, read.data!.next!])}>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </Hint>
        </nav>
      ) : null}
    </section>
  );
}

function Card({ line, chosen, href, actions, onChoose, onAct, onDrag }: { line: CommentLine; chosen: boolean; href: string; actions: Action[]; onChoose: (number: string) => void; onAct: (number: string, action: Action) => void; onDrag: (line: CommentLine | null) => void }) {
  const plain = (event: MouseEvent<HTMLAnchorElement>) => !(event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
  const link = appLink(href);
  // Dragged only by an action that moves it to another column: passing on moves it nowhere.
  const movable = actions.some((a) => MOVES_TO[a.name] !== null);
  return (
    <li
      className={`card${chosen ? " card-chosen" : ""}${movable ? " card-movable" : ""}`}
      draggable={movable}
      onDragStart={(event) => {
        event.dataTransfer.setData("text/plain", line.number);
        event.dataTransfer.effectAllowed = "move";
        onDrag(line);
      }}
      onDragEnd={() => onDrag(null)}
    >
      <a
        className="card-link"
        href={link.href}
        data-number={line.number}
        aria-current={chosen ? "true" : undefined}
        draggable={false}
        onClick={(event) => {
          if (!plain(event)) return;
          event.preventDefault();
          onChoose(line.number);
        }}
      >
        <span className="card-top">
          <KindMark kind={line.kind} size="small" />
          <span className="mono card-number">{line.number}</span>
          <span className="card-place">{line.title ? line.page_group || line.plain_name : `On ${line.plain_name}`}</span>
        </span>
        <span className="card-title">{line.title ?? firstLine(line.text)}</span>
        <span className="card-foot">
          {COLUMN_STATUS[STANDING_OF[line.status]] === line.status ? null : <StatusTag status={line.status} />}
          <Hint text={exactTime(line.created_at)}>
            <span className="card-when">{timeAgo(line.created_at)}</span>
          </Hint>
          {line.claimed_by ? (
            <Hint text={`${holderWords(line.status)} ${line.claimed_by.name}`}>
              <span className="avatar card-holder" aria-label={`${holderWords(line.status)} ${line.claimed_by.name}`}>
                {initials(line.claimed_by.name)}
              </span>
            </Hint>
          ) : null}
        </span>
      </a>
      {actions.length > 0 ? (
        <Menu.Root>
          <Hint text="Move or act">
            <Menu.Trigger className="card-menu" aria-label={`What you can do with ${line.number}`}>
              <Ellipsis size={16} aria-hidden="true" />
            </Menu.Trigger>
          </Hint>
          <Menu.Portal>
            <Menu.Positioner sideOffset={4} align="end" className="menu-positioner">
              <Menu.Popup className="menu">
                {actions.map((action) => (
                  <Menu.Item key={action.name} className="menu-item" onClick={() => onAct(line.number, action)}>
                    {ICONS[action.name]}
                    {action.label}
                  </Menu.Item>
                ))}
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ) : null}
    </li>
  );
}
