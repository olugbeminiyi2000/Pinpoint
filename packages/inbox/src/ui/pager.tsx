// Pages for a long list (a house rule): which rows are showing out of how many, a choice
// of how many rows a page, and the way to the page before and after. Never "show all".
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Hint } from "./hint";
import "./pager.css";

export const ROWS_CHOICES = [10, 20, 50] as const;

export function Pager({ page, perPage, total, what, onPage, onPerPage }: { page: number; perPage: number; total: number; what: string; onPage: (page: number) => void; onPerPage: (rows: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / perPage));
  const first = total === 0 ? 0 : (page - 1) * perPage + 1;
  const last = Math.min(total, page * perPage);
  return (
    <nav className="pager" aria-label={`Pages of ${what}`}>
      <span className="pager-which soft">
        <b>
          {first.toLocaleString("en")}–{last.toLocaleString("en")}
        </b>{" "}
        of {total.toLocaleString("en")} {what}
      </span>
      <label className="pager-rows soft">
        Rows a page
        <select value={perPage} onChange={(event) => onPerPage(Number(event.target.value))}>
          {ROWS_CHOICES.map((rows) => (
            <option key={rows} value={rows}>
              {rows}
            </option>
          ))}
        </select>
      </label>
      <span className="pager-moves">
        <Hint text="Page before">
          <button type="button" className="pager-move" aria-label="Page before" disabled={page <= 1} onClick={() => onPage(page - 1)}>
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
        </Hint>
        <span className="pager-page">
          Page {page} of {pages}
        </span>
        <Hint text="Page after">
          <button type="button" className="pager-move" aria-label="Page after" disabled={page >= pages} onClick={() => onPage(page + 1)}>
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </Hint>
      </span>
    </nav>
  );
}

// Pages of a list the server reads a page at a time (the record of changes): how many are not
// known, so it says which rows show and whether there are more.
export function CursorPager({ page, perPage, shown, what, more, onBefore, onAfter, onPerPage }: { page: number; perPage: number; shown: number; what: string; more: boolean; onBefore: () => void; onAfter: () => void; onPerPage: (rows: number) => void }) {
  const first = shown === 0 ? 0 : (page - 1) * perPage + 1;
  const last = (page - 1) * perPage + shown;
  return (
    <nav className="pager" aria-label={`Pages of ${what}`}>
      <span className="pager-which soft">
        <b>
          {first.toLocaleString("en")}–{last.toLocaleString("en")}
        </b>{" "}
        {what}
        {more ? ", more after" : ""}
      </span>
      <label className="pager-rows soft">
        Rows a page
        <select value={perPage} onChange={(event) => onPerPage(Number(event.target.value))}>
          {ROWS_CHOICES.map((rows) => (
            <option key={rows} value={rows}>
              {rows}
            </option>
          ))}
        </select>
      </label>
      <span className="pager-moves">
        <Hint text="Newer">
          <button type="button" className="pager-move" aria-label="Page before" disabled={page <= 1} onClick={onBefore}>
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
        </Hint>
        <span className="pager-page">Page {page}</span>
        <Hint text="Older">
          <button type="button" className="pager-move" aria-label="Page after" disabled={!more} onClick={onAfter}>
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </Hint>
      </span>
    </nav>
  );
}
