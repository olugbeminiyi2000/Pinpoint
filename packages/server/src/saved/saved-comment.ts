// A place in the code as a person reads it: "src/app/layout.tsx, line 24, column 12" (D-058).
const placeWords = (at: Location) => html`<code>${at.file}</code>, line ${at.line}, column ${at.col}`;

// One saved comment in full (D-057): everything the server stored, laid out to be checked by eye.
// The picked box is drawn over the whole-screen picture, where it was on the screen when the
// comment was made, so it can be seen that the right thing was picked.
import { SCREEN_LEFT_OUT, type Comment, type Location, type Picture } from "@pinpointjs/shared";
import { html, type Safe } from "./html";
import { savedPage } from "./saved-shell";
import { standing, statusTag, threadCard } from "./saved-thread";
import { KIND_NAMES, when } from "./saved-words";

const SOURCES: Record<Comment["code_location"]["source"], string> = {
  readable: "From the page's readable ids (local development)",
  manifest: "From the build's manifest",
  none: "Not known yet: no manifest for this build",
};

const pct = (value: number, of: number) => `${((value / of) * 100).toFixed(3)}%`;

// The picked element, and the area when one was dragged, over the whole-screen picture. The saved
// box is measured from the page's top-left corner; the picture shows the screen, which was
// scrolled by `scroll`.
function boxesOnScreen(c: Comment): Safe {
  const { rect, scroll, area } = c.anchor;
  // The screen picture is the part the screen showed (D-063): zoomed on a phone or tablet.
  const seen = c.page.viewport.visible ?? { x: 0, y: 0, width: c.page.viewport.width, height: c.page.viewport.height };
  const { width, height } = seen;
  const box = (x: number, y: number, w: number, h: number, kind: string) =>
    html`<span class="box ${kind}" style="left:${pct(x, width)};top:${pct(y, height)};width:${pct(w, width)};height:${pct(h, height)}"></span>`;
  const x = rect.x - scroll.x - seen.x;
  const y = rect.y - scroll.y - seen.y;
  return html`${box(x, y, rect.w, rect.h, "element")}${area ? box(x + area.x, y + area.y, area.w, area.h, "area") : null}`;
}

function picture(c: Comment, p: Picture | undefined, title: string, url: (id: string) => string, overlay: boolean): Safe {
  if (!p) return html`<div class="card"><h2>${title}</h2><p class="soft">${overlay && c.screen_left_out ? SCREEN_LEFT_OUT[c.screen_left_out] : "Not included."}</p></div>`;
  return html`<div class="card"><h2>${title}</h2>
${p.mixed ? html`<p class="mixed">Possibly mixed: the page changed while this picture was taken, twice running, so parts of it may be from just before or just after.</p>` : null}
<div class="picture"><img src="${url(p.id)}" alt="${title}" width="${p.width}" height="${p.height}">${overlay ? boxesOnScreen(c) : null}</div>
<p class="soft">${p.width} by ${p.height} pixels, ${Math.round(p.bytes / 1024)} KB${overlay ? ". The orange frame was drawn when the picture was taken; the blue box is drawn here from the saved place. Sitting together, they show the place was saved right." : ""}</p></div>`;
}

function place(label: string, at: Location | null): Safe {
  if (!at) return html`<dt>${label}</dt><dd class="soft">Not known</dd>`;
  const what = [at.tag && `<${at.tag}>`, at.component && `in ${at.component}`, at.shared && "shared code"].filter(Boolean).join(" ");
  return html`<dt>${label}</dt><dd>${placeWords(at)}${what ? html` <span class="soft">${what}</span>` : null}</dd>`;
}

function picked(c: Comment): Safe {
  const a = c.anchor;
  const how = a.words ? "Words" : a.area ? "An area of an element" : "An element";
  return html`<div class="card"><h2>What was picked</h2>
<dl class="facts">
<dt>Name</dt><dd><strong>${c.plain_name}</strong></dd>
<dt>Picked</dt><dd>${how}</dd>
${a.words ? html`<dt>Words</dt><dd class="words"><span class="around">${a.words.prefix}</span><mark>${a.words.exact}</mark><span class="around">${a.words.suffix}</span></dd>` : null}
${a.area ? html`<dt>Area</dt><dd>${Math.round(a.area.w)} by ${Math.round(a.area.h)}, at ${Math.round(a.area.x)}, ${Math.round(a.area.y)} inside the element</dd>` : null}
<dt>Its box</dt><dd>${Math.round(a.rect.w)} by ${Math.round(a.rect.h)}, at ${Math.round(a.rect.x)}, ${Math.round(a.rect.y)} on the page</dd>
${a.text ? html`<dt>Its words</dt><dd>${a.text}</dd>` : null}
${a.accessible_name ? html`<dt>Accessible name</dt><dd>${a.accessible_name}</dd>` : null}
${a.role ? html`<dt>Role</dt><dd>${a.role}</dd>` : null}
<dt>Id</dt><dd><code>${a.pp_id}</code>${a.index > 0 ? html` <span class="soft">number ${a.index + 1} with this id on the page</span>` : null}</dd>
<dt>Way in the page</dt><dd><code>${a.css_path}</code></dd>
</dl></div>`;
}

function code(c: Comment): Safe {
  const loc = c.code_location;
  return html`<div class="card"><h2>Where it is in the code</h2>
<dl class="facts">
<dt>How it was found</dt><dd>${SOURCES[loc.source]}</dd>
<dt></dt><dd class="soft">Each place is a file, and the line and column where the element's tag starts in it.</dd>
${place("Start here", loc.leading)}
${place("Drawn at", loc.drawn_at)}
${c.anchor.owners?.length ? html`<dt>Made by</dt><dd class="mono">${[...c.anchor.owners].reverse().join(" › ")}</dd>` : null}
<dt>Used at</dt><dd>${loc.used_at.length ? loc.used_at.map((u, i) => html`${i ? html`<br>` : null}${placeWords(u)}${u.component ? html` <span class="soft">in ${u.component}</span>` : null}`) : html`<span class="soft">${loc.fiber_found ? "Nowhere around it" : "Not seen (React's tree could not be read)"}</span>`}</dd>
</dl></div>`;
}

function records(c: Comment): Safe {
  const context = Object.entries(c.app_context);
  return html`<div class="card"><h2>The page</h2>
<dl class="facts">
<dt>Address</dt><dd>${/^https?:\/\//.test(c.page.url) ? html`<a href="${c.page.url}">${c.page.url}</a>` : c.page.url}</dd>
<dt>Title</dt><dd>${c.page.title}</dd>
<dt>Screen</dt><dd>${c.page.viewport.width} by ${c.page.viewport.height}, pixel ratio ${c.page.viewport.dpr}; scrolled to ${c.anchor.scroll.x}, ${c.anchor.scroll.y}</dd>
<dt>Browser</dt><dd class="soft">${c.page.browser}</dd>
${context.map(([k, v]) => html`<dt>${k}</dt><dd>${String(v)}</dd>`)}
</dl></div>
<div class="card"><h2>Requests before it (${c.requests.length})</h2>${
    c.requests.length
      ? html`<table><thead><tr><th>Method</th><th>Address</th><th>Status</th><th>Time</th></tr></thead><tbody>${c.requests.map(
          (r) => html`<tr><td>${r.method}</td><td class="mono">${r.url}</td><td>${r.status ?? "No answer"}</td><td>${r.ms === null ? "" : `${r.ms} ms`}</td></tr>`,
        )}</tbody></table>`
      : html`<p class="soft">None recorded.</p>`
  }</div>
<div class="card"><h2>Errors before it (${c.errors.length})</h2>${
    c.errors.length
      ? html`<table><tbody>${c.errors.map((e) => html`<tr><td>${e.kind}</td><td class="mono">${e.message}</td><td class="mono soft">${e.source ?? ""}</td></tr>`)}</tbody></table>`
      : html`<p class="soft">None recorded.</p>`
  }</div>
<div class="card"><h2>Steps before it (${c.steps.length})</h2>${
    c.steps.length
      ? html`<table><tbody>${c.steps.map((s) => html`<tr><td>${s.kind === "key" ? `Pressed ${s.key}` : "Clicked"}</td><td>${s.name}</td><td class="soft">${s.path}</td></tr>`)}</tbody></table>`
      : html`<p class="soft">None recorded.</p>`
  }</div>`;
}

// Which version of the code the line numbers belong to (design.md 15).
// - Readable ids (local development): the files as they were when the comment was made. The
//   commit is the one the dev server started from, read once at its start: files may have been
//   changed, or a commit made, since, so it only says where the work began.
// - A stamped build: the commit it was built from, with a flag when the build had changes not in it.
function revision(c: Comment): Safe {
  const commit = c.commit ? c.commit.slice(0, 7) : null;
  if (c.code_location.source === "readable") {
    return html`<span class="tag">Lines from the working copy when it was made</span>${commit ? html`<span class="tag">Dev server started from <span class="mono">${commit}</span></span>` : null}`;
  }
  return html`${commit ? html`<span class="tag mono">${commit}</span>` : null}${c.changed ? html`<span class="tag">With unsaved changes</span>` : null}`;
}

export function savedCommentPage(c: Comment, projectName: string, pictureUrl: (id: string) => string): string {
  const screen = c.pictures.find((p) => p.kind === "screen");
  const closeUp = c.pictures.find((p) => p.kind === "close_up");
  // The title, when the reviewer gave one (D-061); the number stays the comment's name.
  const body = html`<h1>${c.number}</h1>
${c.title ? html`<h2 class="comment-title">${c.title}</h2>` : null}
<div class="tags"><span class="tag ${c.kind}">${KIND_NAMES[c.kind]}</span>${statusTag(c.status)}<span class="tag">${c.environment}</span>${revision(c)}</div>
<p class="soft">By ${c.author.name}, ${when(c.created_at)}</p>
${standing(c)}
<div class="card"><p class="text-block">${c.text}</p></div>
${threadCard(c)}
<div class="grid">${picked(c)}${code(c)}</div>
${picture(c, screen, "The whole screen", pictureUrl, true)}
${picture(c, closeUp, "Close-up", pictureUrl, false)}
${records(c)}
<div class="card"><details><summary>Everything as stored</summary><pre class="mono">${JSON.stringify(c, null, 2)}</pre></details></div>`;
  return savedPage(
    `${c.number}: ${c.title ?? c.plain_name}`,
    html`<a href="/saved/${c.project}">Saved comments</a><span>/</span><strong>${c.number}</strong><span class="soft">${projectName}</span>`,
    body,
  );
}
