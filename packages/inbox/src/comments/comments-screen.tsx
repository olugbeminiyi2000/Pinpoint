// A project's comments in the inbox (13.1, M4 step 3): filters on the left, the list in the middle,
// the chosen comment on the right. Everything shown is in the address (comments-address.ts). It
// works from the keyboard as in Linear (D-149), stays fresh without a reload (D-104), and fits the
// screen: three columns on a wide one, the filters in a box of their own on a middle one, and the
// list and the comment one at a time on a phone.
import { projectAccessSchema, type ProjectAccess } from "@pinpointjs/shared/account";
import { commentCountsSchema, commentLinesSchema, ENVIRONMENTS } from "@pinpointjs/shared/inbox";
import { ArrowLeft, FolderX, Inbox, Keyboard, Lock, MessageSquarePlus, RefreshCw, ServerCrash, SlidersHorizontal } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { OpenAppButton } from "../home/open-app";
import { projectPath } from "../lib/pages";
import { appLink, navigate, useSearch } from "../lib/router";
import { useRead } from "../projects/use-read";
import { Button, ButtonLink } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { EmptyState } from "../ui/empty-state";
import { Hint } from "../ui/hint";
import { PageHead } from "../ui/page-head";
import { Skeleton } from "../ui/skeleton";
import { ChosenComment } from "./chosen-comment";
import { CommentBoard } from "./comment-board";
import { CommentList } from "./comment-list";
import { commentsPath, EMPTY_VIEW, filterQuery, filtersSet, listQuery, readView, withFilters, writeView, type CommentsView } from "./comments-address";
import { FiltersPanel } from "./filters-panel";
import { KeysDialog } from "./keys-dialog";
import { useLiveRead } from "./use-live-read";
import "./comments.css";

const HOME = { to: "/", label: "Projects" };

// Wide enough for the list and the comment side by side: there, moving through the list shows
// each comment as it is reached.
export const SIDE_BY_SIDE = "(min-width: 960px)";

export function CommentsScreen({ projectKey, me }: { projectKey: string; me: string }) {
  const { read, load } = useRead(`/api/projects/${encodeURIComponent(projectKey)}/access`, projectAccessSchema, "Opening the project");
  const trail = [HOME];

  if (read.state === "loading") return <PageSkeleton />;
  if (read.state === "failed") {
    const gone = read.status === 404;
    return (
      <div className="comments-page">
        <PageHead trail={trail} here={projectKey} title={gone ? "No such project" : "The comments could not be opened"} />
        {gone ? (
          <EmptyState icon={<FolderX size={20} />} title="This project is not here" action={<ButtonLink {...appLink("/")} icon={<ArrowLeft size={16} aria-hidden="true" />}>Back to projects</ButtonLink>}>
            There is no project with the key “{projectKey}” that you can see. It may have been deleted, or you may not be on it.
          </EmptyState>
        ) : (
          <EmptyState tone="danger" icon={<ServerCrash size={20} />} title="The comments could not be opened" action={<Button icon={<RefreshCw size={16} aria-hidden="true" />} onClick={() => load()}>Try again</Button>}>
            {read.message}
          </EmptyState>
        )}
      </div>
    );
  }
  const access = read.data;
  if (!access.permissions.includes("view")) {
    return (
      <div className="comments-page">
        <PageHead trail={[HOME, { to: projectPath(access.project.key), label: access.project.name }]} here="Comments" title="Comments" />
        <EmptyState icon={<Lock size={20} />} title="Your role does not show comments" action={<ButtonLink {...appLink("/")} icon={<ArrowLeft size={16} aria-hidden="true" />}>Back to projects</ButtonLink>}>
          As {access.role} you can send this project's build reports, but not read its comments. Ask one of its admins if you need to.
        </EmptyState>
      </div>
    );
  }
  return <CommentsArea access={access} me={me} />;
}

function CommentsArea({ access, me }: { access: ProjectAccess; me: string }) {
  const project = access.project;
  const key = project.key;
  const search = useSearch();
  const view = useMemo(() => readView(search), [search.toString()]);
  // "Today" and "the last 7 days" count from when they were chosen, so the address stays the same
  // while the page is open and every read of it asks the same thing.
  const now = useMemo(() => new Date(), [view.when]);
  const base = `/api/projects/${encodeURIComponent(key)}/comments`;

  const go = useCallback((next: CommentsView, { replace = false } = {}) => navigate(commentsPath(key) + writeView(next), { replace }), [key]);
  const change = useCallback((partial: Partial<CommentsView>) => go(withFilters(view, partial)), [go, view]);

  const counts = useLiveRead(`${base}/counts?${filterQuery(view, now).toString()}`, commentCountsSchema, "Counting the comments");
  // The whole project's counts, with no filter: where it has comments at all, and whether it has any.
  const whole = useLiveRead(`${base}/counts`, commentCountsSchema, "Counting the comments");
  const places = ENVIRONMENTS.filter((env) => whole.data?.environment.some((c) => c.value === env && c.count > 0));
  // What waits on the person in the whole project (D-175), and where: For you goes to a place that has some.
  const forYou = useLiveRead(`${base}/counts?for_me=true`, commentCountsSchema, "Counting what waits on you");
  const forYouCount = forYou.data?.total ?? null;
  const forYouPlace = (view.env && forYou.data?.environment.some((c) => c.value === view.env && c.count > 0) ? view.env : null) ?? ENVIRONMENTS.find((env) => forYou.data?.environment.some((c) => c.value === env && c.count > 0)) ?? view.env;
  // Until a place is chosen, the first with comments, local first (design.md 15); for For you, the
  // first with something waiting on the person (D-175).
  const first = view.forMe ? (forYou.data ? (forYouPlace ?? places[0] ?? "local") : null) : whole.data ? (places[0] ?? "local") : null;
  useLayoutEffect(() => {
    if (view.env === null && first !== null) go({ ...view, env: first }, { replace: true });
  }, [view, first, go]);
  // The board reads its own columns; the list's read waits until the list is shown.
  const lines = useLiveRead(view.env === null || view.layout === "board" ? null : `${base}?${listQuery(view, now)}`, commentLinesSchema, "Reading the comments");
  // Goes up by one whenever a comment is changed on this page: every part showing comments reads again.
  const [fresh, setFresh] = useState(0);
  const changed = () => {
    setFresh((n) => n + 1);
    lines.refresh();
    counts.refresh();
    whole.refresh();
    forYou.refresh();
  };

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  const [focusChosen, setFocusChosen] = useState(0);
  const searchBox = useRef<HTMLInputElement>(null);
  const frame = useRef<HTMLDivElement>(null);

  const choose = useCallback((number: string, how: "press" | "move" = "press") => go({ ...view, chosen: number }, { replace: how === "move" }), [go, view]);
  const closeChosen = useCallback(() => {
    const was = view.chosen;
    go({ ...view, chosen: null });
    if (was) requestAnimationFrame(() => frame.current?.querySelector<HTMLElement>(`[data-number="${was}"]`)?.focus());
  }, [go, view]);

  const listed = lines.data?.items.map((l) => l.number) ?? [];
  useListKeys({ frame, searchBox, items: view.layout === "board" ? () => boardCards(frame.current) : () => listed, chosen: view.chosen, choose, closeChosen, openKeys: () => setKeysOpen(true), openChosen: () => setFocusChosen((n) => n + 1), blocked: filtersOpen || keysOpen });

  const total = counts.data?.total ?? null;
  const set = filtersSet(view);
  const allEmpty = whole.data !== null && whole.data.total === 0;
  const trail = [HOME, { to: projectPath(key), label: project.name }];
  const keysButton = (
    <Hint text="Keys (?)">
      <button type="button" className="icon-button keys-button" aria-label="Keys" onClick={() => setKeysOpen(true)}>
        <Keyboard size={18} aria-hidden="true" />
      </button>
    </Hint>
  );

  if (allEmpty) {
    return (
      <div className="comments-page">
        <PageHead trail={trail} here="Comments" title="Comments" actions={<OpenAppButton address={project.app_address} name={project.name} />} />
        <div className="comments-welcome">
          <EmptyState icon={<MessageSquarePlus size={20} />} title="No comments yet" action={<OpenAppButton address={project.app_address} name={project.name} />}>
            Comments are made on the app itself: open it, press Pinpoint's button in the corner, then choose the part of the page the comment is about. Each one shows here as soon as it is sent.
          </EmptyState>
        </div>
      </div>
    );
  }

  const filters = <FiltersPanel view={view} counts={counts.data} places={places} me={me} onChange={change} />;
  return (
    <div className="comments-page">
      <PageHead
        trail={trail}
        here="Comments"
        title="Comments"
        tags={total === null ? null : <span className="count-badge" aria-label={`${total} comments`}>{total.toLocaleString("en")}</span>}
        actions={
          <>
            <Hint text={view.forMe ? "Show every comment again" : "Comments passed on to you, tagging you, reopened for you, or yours to check"}>
              <Button
                className={`for-you-button${view.forMe ? " for-you-on" : ""}`}
                aria-pressed={view.forMe}
                icon={<Inbox size={16} aria-hidden="true" />}
                onClick={() => change(view.forMe ? { forMe: false } : { forMe: true, env: forYouPlace })}
              >
                For you
                {forYouCount ? <span className="count-badge count-badge-amber" aria-label={`${forYouCount} waiting on you`}>{forYouCount.toLocaleString("en")}</span> : null}
              </Button>
            </Hint>
            <Button className="filters-button" icon={<SlidersHorizontal size={16} aria-hidden="true" />} onClick={() => setFiltersOpen(true)}>
              Filters{set > 0 ? <span className="filters-button-count">{set}</span> : null}
            </Button>
            {keysButton}
            <OpenAppButton address={project.app_address} name={project.name} />
          </>
        }
      />
      <div ref={frame} className={`comments-frame${view.chosen ? " comments-frame-chosen" : ""}${view.layout === "board" ? " comments-frame-board" : ""}`}>
        <aside className="comments-filters">{filters}</aside>
        <section className="comments-list" aria-label="The comments">
          <CommentList
            ref={searchBox}
            me={me}
            projectKey={key}
            view={view}
            lines={lines}
            total={total}
            onSearch={(q) => go(withFilters(view, { q }), { replace: true })}
            onChoose={(number) => choose(number)}
            onPages={(pages) => go({ ...view, pages })}
            onRows={(rows) => change({ rows })}
            onClear={() => go({ ...EMPTY_VIEW, layout: view.layout, env: view.env, rows: view.rows, chosen: view.chosen })}
            onLayout={(layout) => go({ ...view, layout, pages: [] })}
            board={
              view.env === null ? null : (
                <CommentBoard projectKey={key} view={view} now={now} counts={counts.data} held={access.permissions} me={me} fresh={fresh} onChoose={(number) => choose(number)} onChanged={changed} />
              )
            }
          />
        </section>
        <section className="comments-chosen" aria-label="The chosen comment">
          <ChosenComment
            number={view.chosen}
            tab={view.tab}
            onTab={(tab) => go({ ...view, tab }, { replace: true })}
            onBack={closeChosen}
            focusOnOpen={focusChosen}
            held={access.permissions}
            me={me}
            extrasMost={access.extras_most}
            appAddresses={access.project.app_addresses}
            fresh={fresh}
            onChanged={changed}
          />
        </section>
      </div>
      <Dialog open={filtersOpen} onClose={() => setFiltersOpen(false)} title="Filters" intro="Each choice shows at once; the numbers say how many comments it gives.">
        <div className="filters-in-box">{filters}</div>
      </Dialog>
      <KeysDialog open={keysOpen} onClose={() => setKeysOpen(false)} />
    </div>
  );
}

// The page's keys (D-149): J or Down and K or Up move through the list, Enter opens the comment,
// Esc goes back, / goes to the search, ? lists the keys. Never while typing in a box, nor while a
// box over the page is open. Side by side, moving shows each comment as it is reached; on a narrow
// screen it only moves, and Enter opens.
function useListKeys({ frame, searchBox, items, chosen, choose, closeChosen, openKeys, openChosen, blocked }: {
  frame: RefObject<HTMLDivElement | null>;
  searchBox: RefObject<HTMLInputElement | null>;
  items: () => string[]; // asked at each key press: on the board, read from the page as it is then
  chosen: string | null;
  choose: (number: string, how: "press" | "move") => void;
  closeChosen: () => void;
  openKeys: () => void;
  openChosen: () => void;
  blocked: boolean;
}) {
  const latest = useRef({ items, chosen, choose, closeChosen, openKeys, openChosen, blocked });
  useEffect(() => {
    latest.current = { items, chosen, choose, closeChosen, openKeys, openChosen, blocked };
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const now = latest.current;
      if (now.blocked || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.closest("input, textarea, select, [contenteditable='true'], [role='dialog']") !== null)) return;
      const side = window.matchMedia?.(SIDE_BY_SIDE).matches ?? true;
      const focusedLine = target?.closest<HTMLElement>("[data-number]")?.dataset.number ?? null;
      const at = focusedLine ?? now.chosen;
      const move = (by: number) => {
        const items = now.items();
        if (items.length === 0) return;
        const index = at === null ? -1 : items.indexOf(at);
        const next = items[Math.max(0, Math.min(items.length - 1, index === -1 ? (by > 0 ? 0 : items.length - 1) : index + by))]!;
        frame.current?.querySelector<HTMLElement>(`[data-number="${next}"]`)?.focus();
        if (side) now.choose(next, "move");
      };
      switch (event.key) {
        case "j":
        case "ArrowDown":
          event.preventDefault();
          move(1);
          break;
        case "k":
        case "ArrowUp":
          event.preventDefault();
          move(-1);
          break;
        case "Enter":
          if (focusedLine) {
            event.preventDefault();
            if (focusedLine !== now.chosen) now.choose(focusedLine, "press");
            now.openChosen();
          }
          break;
        case "Escape":
          if (now.chosen) {
            event.preventDefault();
            now.closeChosen();
          }
          break;
        case "/":
          event.preventDefault();
          searchBox.current?.focus();
          break;
        case "?":
          event.preventDefault();
          now.openKeys();
          break;
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [frame, searchBox]);
}

// The board's cards in the order they are read, column after column, leaving out a column a
// narrow screen does not show.
function boardCards(frame: HTMLElement | null): string[] {
  if (!frame) return [];
  return [...frame.querySelectorAll<HTMLElement>(".board-column")]
    .filter((column) => getComputedStyle(column).display !== "none")
    .flatMap((column) => [...column.querySelectorAll<HTMLElement>("[data-number]")].map((card) => card.dataset.number!));
}

function PageSkeleton() {
  return (
    <div className="comments-page" aria-busy="true" aria-label="Opening the comments">
      <div className="page-head">
        <Skeleton width={160} height={16} />
        <Skeleton width={220} height={36} />
      </div>
      <div className="comments-frame">
        <aside className="comments-filters">
          <Skeleton width="60%" height={20} />
          {[0, 1, 2, 3, 4].map((n) => (
            <Skeleton key={n} width={`${50 + n * 8}%`} />
          ))}
        </aside>
        <section className="comments-list">
          <Skeleton width="100%" height={40} />
          {[0, 1, 2, 3, 4, 5].map((n) => (
            <Skeleton key={n} width="100%" height={52} />
          ))}
        </section>
        <section className="comments-chosen">
          <Skeleton width="70%" height={24} />
          <Skeleton width="90%" />
          <Skeleton width="80%" />
        </section>
      </div>
    </div>
  );
}
