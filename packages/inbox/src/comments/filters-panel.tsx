// The comments page's filters (13.1): where the comments were made, their status and kind, the
// page, who made them, who is working on them, when, and a file or folder. Each choice shows how
// many comments picking it gives (the counts leave out their own part, D-150), so a person sees
// where the work is before choosing. A part with nothing to choose is left out, and a long part
// (pages, people) gets its own search over all its choices.
import { COMMENT_KINDS, COMMENT_STATUSES, ENVIRONMENTS, type CommentCounts, type Environment } from "@pinpointjs/shared/inbox";
import { CalendarCheck, CalendarClock, CalendarDays, CalendarRange, Check, File, FolderSearch, Inbox, Search, X, type LucideIcon } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
import { initials } from "../home/app-shell";
import { Skeleton } from "../ui/skeleton";
import { filtersSet, WHEN_CHOICES, type CommentsView, type When } from "./comments-address";
import { ENVIRONMENT_ICONS, ENVIRONMENT_WORDS, KINDS, KindMark, Face, StatusMark, statusWords } from "./comment-words";

export const LONG_PART = 6;

const WHEN_WORDS: Record<When, string> = { any: "Any time", today: "Today", "7d": "Last 7 days", "30d": "Last 30 days" };
const WHEN_ICONS: Record<When, LucideIcon> = { any: CalendarRange, today: CalendarCheck, "7d": CalendarDays, "30d": CalendarClock };

// `icon`: the mark before the words, which says what kind of choice it is at a glance.
type Choice = { value: string; label: ReactNode; words: string; count: number | null; icon?: ReactNode };

const plainIcon = (Icon: LucideIcon) => <Icon className="filter-icon" size={16} aria-hidden="true" />;
const personIcon = (name: string) => (
  <span className="avatar filter-avatar" aria-hidden="true">
    {initials(name)}
  </span>
);

const toggled = <T,>(list: T[], value: T): T[] => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

// A chosen value keeps its line even when nothing has it now, so it can be taken away again.
function withChosen(choices: Choice[], chosen: string[], label: (value: string) => string, icon?: (words: string) => ReactNode): Choice[] {
  const missing = chosen.filter((value) => !choices.some((c) => c.value === value));
  return [...choices, ...missing.map((value) => ({ value, label: label(value), words: label(value), count: 0, icon: icon?.(label(value)) }))];
}

// `places`: where the project has comments at all, so each stays offered even when the other
// filters leave it none, and a person can always move to it.
export function FiltersPanel({ view, counts, places, me, onChange }: { view: CommentsView; counts: CommentCounts | null; places: Environment[]; me: string; onChange: (change: Partial<CommentsView>) => void }) {
  if (counts === null) return <FiltersSkeleton />;
  const set = filtersSet(view);
  const count = <T extends string>(list: { value: T; count: number }[], value: T) => list.find((c) => c.value === value)?.count ?? 0;

  const environments = ENVIRONMENTS.filter((env) => places.includes(env) || env === view.env);
  const statuses = COMMENT_STATUSES.filter((s) => count(counts.status, s) > 0 || view.status.includes(s));
  const kinds = COMMENT_KINDS.filter((k) => count(counts.kind, k) > 0 || view.kind.includes(k));
  const groups = withChosen(
    counts.group.map((g) => ({ value: g.value, label: g.value, words: g.value, count: g.count, icon: plainIcon(File) })),
    view.group ? [view.group] : [],
    (v) => v,
    () => plainIcon(File),
  );
  const names = new Map([...counts.author, ...counts.claimed].map((p) => [p.id, p.name]));
  const nameOf = (id: string) => names.get(id) ?? "Someone no longer listed";
  // The signed-in person's round mark reads Me in place of their initials; the name follows (D-172).
  const person = (p: { id: string; name: string; count: number }) => ({ value: p.id, label: p.name, words: p.name, count: p.count, icon: p.name === me ? <Face name={p.name} me={me} className="filter-avatar" /> : personIcon(p.name) });
  const authors = withChosen(counts.author.map(person), view.author, nameOf, personIcon);
  const claimers = withChosen(counts.claimed.map(person), view.claimed, nameOf, personIcon);

  return (
    <div className="filters" aria-label="Filters">
      <div className="filters-head">
        <h2 className="filters-title">Filters</h2>
        {set > 0 ? (
          <button
            type="button"
            className="filters-clear"
            onClick={() => onChange({ forMe: false, status: [], kind: [], group: null, author: [], claimed: [], when: "any", file: "" })}
          >
            <X size={14} aria-hidden="true" />
            Clear {set === 1 ? "the filter" : `all ${set}`}
          </button>
        ) : null}
      </div>

      <FilterPart
        legend="For you"
        choices={[{ value: "me", label: "Waiting on you", words: "Waiting on you", count: counts.for_me, icon: plainIcon(Inbox) }]}
        chosen={view.forMe ? ["me"] : []}
        onPick={() => onChange({ forMe: !view.forMe })}
      />

      {environments.length > 0 ? (
        <FilterPart
          legend="Where"
          kind="radio"
          choices={environments.map((env) => ({ value: env, label: ENVIRONMENT_WORDS[env], words: ENVIRONMENT_WORDS[env], count: count(counts.environment, env), icon: plainIcon(ENVIRONMENT_ICONS[env]) }))}
          chosen={view.env ? [view.env] : []}
          onPick={(value) => onChange({ env: value as Environment })}
        />
      ) : null}

      {statuses.length > 0 ? (
        <FilterPart
          legend="Status"
          choices={statuses.map((s) => ({ value: s, label: statusWords(s), words: statusWords(s), count: count(counts.status, s), icon: <StatusMark status={s} /> }))}
          chosen={view.status}
          onPick={(value) => onChange({ status: toggled(view.status, value as (typeof view.status)[number]) })}
        />
      ) : null}

      {kinds.length > 0 ? (
        <FilterPart
          legend="Kind"
          choices={kinds.map((k) => ({
            value: k,
            label: KINDS[k].words,
            icon: <KindMark kind={k} size="small" />,
            words: KINDS[k].words,
            count: count(counts.kind, k),
          }))}
          chosen={view.kind}
          onPick={(value) => onChange({ kind: toggled(view.kind, value as (typeof view.kind)[number]) })}
        />
      ) : null}

      {groups.length > 0 ? (
        <FilterPart legend="Page" kind="radio-off" find="Find a page" choices={groups} chosen={view.group ? [view.group] : []} onPick={(value) => onChange({ group: view.group === value ? null : value })} />
      ) : null}

      {authors.length > 1 || view.author.length > 0 ? (
        <FilterPart legend="Made by" find="Find a person" choices={authors} chosen={view.author} onPick={(value) => onChange({ author: toggled(view.author, value) })} />
      ) : null}

      {claimers.length > 0 ? (
        <FilterPart legend="Being worked on by" find="Find a person" choices={claimers} chosen={view.claimed} onPick={(value) => onChange({ claimed: toggled(view.claimed, value) })} />
      ) : null}

      <FilterPart
        legend="Made"
        kind="radio"
        choices={WHEN_CHOICES.map((w) => ({ value: w, label: WHEN_WORDS[w], words: WHEN_WORDS[w], count: null, icon: plainIcon(WHEN_ICONS[w]) }))}
        chosen={[view.when]}
        onPick={(value) => onChange({ when: value as When })}
      />

      <FileFilter file={view.file} onChange={(file) => onChange({ file })} />
    </div>
  );
}

// One part of the filters: a list of choices, each with its count. "radio-off" is one choice at
// most, which a second press takes away again.
function FilterPart({ legend, choices, chosen, onPick, kind = "check", find }: { legend: string; choices: Choice[]; chosen: string[]; onPick: (value: string) => void; kind?: "check" | "radio" | "radio-off"; find?: string }) {
  const [words, setWords] = useState("");
  const name = useId();
  const long = find !== undefined && choices.length > LONG_PART;
  const wanted = words.trim().toLowerCase();
  const found = long ? choices.filter((c) => c.words.toLowerCase().includes(wanted)) : choices;
  // The chosen first, then the most comments: what matters is always seen.
  const shown = long ? [...found].sort((a, b) => Number(chosen.includes(b.value)) - Number(chosen.includes(a.value)) || (b.count ?? 0) - (a.count ?? 0)).slice(0, LONG_PART) : found;
  const left = found.length - shown.length;
  return (
    <fieldset className="filter-part">
      <legend className="filter-legend">{legend}</legend>
      {long ? (
        <label className="filter-find">
          <Search size={14} aria-hidden="true" />
          <input type="search" value={words} placeholder={find} aria-label={`${find}, among ${choices.length}`} onChange={(event) => setWords(event.target.value)} />
        </label>
      ) : null}
      <ul className="filter-choices">
        {shown.map((choice) => {
          const on = chosen.includes(choice.value);
          return (
            <li key={choice.value}>
              <label className={`filter-choice${on ? " filter-on" : ""}`}>
                <input
                  className="filter-input"
                  type={kind === "check" ? "checkbox" : "radio"}
                  name={kind === "check" ? undefined : name}
                  checked={on}
                  onChange={() => onPick(choice.value)}
                  onClick={kind === "radio-off" && on ? () => onPick(choice.value) : undefined}
                />
                {choice.icon ?? null}
                <span className="filter-name">{choice.label}</span>
                {on ? <Check className="filter-tick" size={14} aria-hidden="true" /> : null}
                {choice.count === null ? null : <span className="filter-count">{choice.count.toLocaleString("en")}</span>}
              </label>
            </li>
          );
        })}
      </ul>
      {long && found.length === 0 ? <p className="filter-note">Nothing called “{words.trim()}”.</p> : null}
      {left > 0 ? <p className="filter-note">{left === 1 ? "1 more" : `${left} more`}: type to find {left === 1 ? "it" : "them"}.</p> : null}
    </fieldset>
  );
}

// A file or folder of the code: the comments on parts of the page that it draws (Pinpoint reads which
// file each part comes from, from the page while the app runs on a computer or from a build's list). Applied when Enter is pressed
// or the box is left, so a half-typed path is never sent.
function FileFilter({ file, onChange }: { file: string; onChange: (file: string) => void }) {
  const help = useId();
  const [draft, setDraft] = useState(file);
  useEffect(() => setDraft(file), [file]);
  const apply = () => draft.trim() !== file && onChange(draft.trim());
  return (
    <fieldset className="filter-part">
      <legend className="filter-legend">In the code</legend>
      <label className="filter-find">
        <FolderSearch size={14} aria-hidden="true" />
        <input
          type="search"
          value={draft}
          placeholder="A file or folder"
          aria-label="A file or folder of the code"
          aria-describedby={help}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={apply}
          onKeyDown={(event) => {
            if (event.key === "Enter") apply();
          }}
        />
      </label>
      <p id={help} className="filter-note">
        Shows the comments on parts of the page that a file or folder of your app's code draws, such as <code>src/checkout</code>. Press Enter to use it.
      </p>
    </fieldset>
  );
}

function FiltersSkeleton() {
  return (
    <div className="filters" aria-busy="true" aria-label="Loading the filters">
      <Skeleton width={80} height={20} />
      {[4, 3, 4].map((rows, part) => (
        <div key={part} className="filter-part">
          <Skeleton width={70} height={12} />
          {Array.from({ length: rows }, (_, n) => (
            <span key={n} className="filter-choice">
              <Skeleton width={16} height={16} />
              <Skeleton width="55%" />
              <Skeleton width={20} height={12} />
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}
