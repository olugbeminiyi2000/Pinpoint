// The list of a project's saved comments, newest first, paged (D-057). One environment at a time:
// local comments are listed apart from the demo's (design.md 15), with a tab for each environment
// that has comments.
import type { CommentSummary, EnvironmentName, PageOf } from "@pinpointjs/shared";
import { html } from "./html";
import { savedPage } from "./saved-shell";
import { statusTag } from "./saved-thread";
import { KIND_NAMES, placeText, when } from "./saved-words";

export const ENVIRONMENT_NAMES: Record<EnvironmentName, string> = { local: "Local", demo: "Demo", production: "Production" };

export function savedListPage(
  project: { key: string; name: string },
  page: PageOf<CommentSummary>,
  first: boolean,
  shown: EnvironmentName,
  counts: { environment: EnvironmentName; count: number }[],
): string {
  const base = `/saved/${project.key}?environment=${shown}`;
  const tabs = (Object.keys(ENVIRONMENT_NAMES) as EnvironmentName[])
    .map((name) => ({ name, count: counts.find((n) => n.environment === name)?.count ?? 0 }))
    .filter((tab) => tab.count > 0 || tab.name === shown)
    .map(
      (tab) =>
        html`<a class="env-tab" href="/saved/${project.key}?environment=${tab.name}"${tab.name === shown ? html` aria-current="page"` : null}>${ENVIRONMENT_NAMES[tab.name]} <span class="count">${tab.count}</span></a>`,
    );
  const rows = page.items.map(
    (c) => html`<tr>
<td><a href="/saved/${project.key}/${c.number}"><strong>${c.number}</strong></a></td>
<td><span class="tag ${c.kind}">${KIND_NAMES[c.kind]}</span></td>
<td>${statusTag(c.status)}</td>
<td>${c.plain_name}</td>
<td class="text">${c.title ? html`<strong>${c.title}</strong><br><span class="soft">${c.text.split("\n")[0]}</span>` : c.text.split("\n")[0]}</td>
<td class="mono">${c.leading ? placeText(c.leading) : html`<span class="soft">Not known</span>`}</td>
<td class="soft">${new URL(c.page_url).pathname}</td>
<td class="soft">${when(c.created_at)}</td>
</tr>`,
  );
  const body = html`<h1>Saved comments</h1>
<p class="soft">${project.name}: what each comment saved, newest first. Open one to see it in full.</p>
<nav class="env-tabs" aria-label="Where the comments were made">${tabs}</nav>
<div class="card">${
    page.items.length
      ? html`<table class="list"><thead><tr><th>Number</th><th>Kind</th><th>Status</th><th>Picked</th><th>Comment</th><th>In the code</th><th>Page</th><th>Made</th></tr></thead><tbody>${rows}</tbody></table>`
      : html`<p class="empty">${first ? `No ${ENVIRONMENT_NAMES[shown].toLowerCase()} comments yet. Send one from the app with Pinpoint on, and it shows here.` : "No more comments."}</p>`
  }</div>
<nav class="pager">${!first ? html`<a href="${base}">Newest</a>` : null}${page.next ? html`<a href="${base}&next=${encodeURIComponent(page.next)}">Older</a>` : null}</nav>`;
  return savedPage(`Saved comments: ${project.name}`, html`<strong>Saved comments</strong><span>${project.name}</span>`, body);
}
