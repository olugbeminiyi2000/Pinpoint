// Where a comment stands, and its thread, on the saved comment page (M2 step 6, D-089): so a
// person sees what an agent did (claimed it, replied, marked it fixed) without opening a brief.
// The words follow the brief's thread (format-brief.ts), so both say the same.
import { STATUS_WORDS, type Comment, type ThreadEvent } from "@pinpointjs/shared";
import { html, type Safe } from "./html";
import { when } from "./saved-words";

const sentence = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

// The status as a coloured tag: open work, work going on, done, closed without a fix.
const TONE: Record<Comment["status"], string> = {
  open: "open",
  reopened: "reopened",
  in_progress: "working",
  fixed: "done",
  live: "done",
  accepted: "done",
  answered: "done",
  wont_do: "closed",
};

export function statusTag(status: Comment["status"]): Safe {
  return html`<span class="tag status ${TONE[status]}">${sentence(STATUS_WORDS[status])}</span>`;
}

// The newest event of one of these types.
const last = (c: Comment, type: ThreadEvent["type"]) => [...c.thread].reverse().find((e) => e.type === type) ?? null;

// One line under the heading: who holds it, or how it ended.
export function standing(c: Comment): Safe | null {
  if (c.status === "in_progress" && c.claimed_by) {
    const claimed = last(c, "claimed");
    return html`<p class="standing working">Being worked on by <strong>${c.claimed_by.name}</strong>${claimed ? `, since ${when(claimed.at)}` : ""}.</p>`;
  }
  if (c.status === "reopened" && c.claimed_by) return html`<p class="standing working">Reopened for <strong>${c.claimed_by.name}</strong>, who worked on it last.</p>`;
  if ((c.status === "fixed" || c.status === "live" || c.status === "accepted") && c.fix_commit) {
    const fix = last(c, "fix_linked");
    const live = c.status === "fixed" ? null : last(c, "fix_live");
    return html`<p class="standing done">Fixed in <span class="mono">${c.fix_commit.slice(0, 7)}</span>${fix?.by ? html` by <strong>${fix.by.name}</strong>` : null}${fix ? `, ${when(fix.at)}` : ""}.${live ? ` Live on ${c.environment} since ${when(live.at)}.` : ""}</p>`;
  }
  // Marked fixed with no commit (D-164).
  if (c.status === "fixed" || c.status === "accepted") {
    const fix = last(c, "fix_linked");
    if (fix) return html`<p class="standing done">Fixed${fix.by ? html` by <strong>${fix.by.name}</strong>` : null}, ${when(fix.at)}, with no commit linked.</p>`;
  }
  return null;
}

function eventWords(e: ThreadEvent, environment: string): Safe {
  const who = html`<strong>${e.by?.name ?? "Pinpoint"}</strong>`;
  switch (e.type) {
    case "created":
      return html`${who} made it.`;
    case "reply":
      return html`${who} replied:`;
    case "claimed":
      return e.to ? html`${who} took it over from ${e.to.name}.` : html`${who} claimed it.`;
    case "fix_linked":
      return e.commit ? html`${who} marked it fixed in <span class="mono">${e.commit.slice(0, 7)}</span>:` : html`${who} marked it fixed, with no commit linked:`;
    case "fix_live":
      return html`The fix went live on ${environment}${e.commit ? html` in the deploy of <span class="mono">${e.commit.slice(0, 7)}</span>` : null}.`;
    case "passed":
      // With no note, it was said as the comment was made (D-169).
      return e.text ? html`${who} passed it on to <strong>${e.to?.name ?? "someone"}</strong>:` : html`${who} made it for <strong>${e.to?.name ?? "someone"}</strong>.`;
    case "tagged":
      return html`${who} tagged <strong>${e.to?.name ?? "someone"}</strong>.`;
    case "extra_added":
      return e.text ? html`${who} added a link:` : html`${who} added an image.`;
    case "commit_mentioned":
      return html`${who} mentioned it in commit <span class="mono">${(e.commit ?? "").slice(0, 7)}</span>:`;
    case "cleared":
      return html`${who} cleared it for agents.`;
    case "status":
      if (e.from_status === "in_progress" && e.to_status === "open") return html`${who} let it go; it is open again.`;
      return html`${who} marked it ${e.to_status ? STATUS_WORDS[e.to_status] : "changed"}${e.text ? ":" : "."}`;
  }
}

// Every event, oldest first, each with who and when; what they wrote kept as they wrote it.
export function threadCard(c: Comment): Safe {
  // The author's own comment is cleared for agents as it is made (D-220): nothing to tell.
  const shown = c.thread.filter((e) => !(e.type === "cleared" && e.by?.name === c.author.name));
  const items = shown.map(
    (e) => html`<li class="event ${e.type}">
<div class="event-head"><span>${eventWords(e, c.environment)}</span><span class="soft">${when(e.at)}</span></div>
${e.text ? html`<p class="text-block said">${e.text}</p>` : null}
</li>`,
  );
  const more = shown.length > 1 ? null : html`<p class="soft">No replies or changes yet.</p>`;
  return html`<div class="card"><h2>Thread (${shown.length})</h2><ol class="thread">${items}</ol>${more}</div>`;
}
