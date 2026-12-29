import type { Layer } from "./layers";
import { escapeHtml, type Heading } from "./render";

// The web page around the rendered markdown (D-022): the layer stack as the picture at the
// top, a list of sections, then every document. Self-contained: its own CSS and script,
// fonts from Google Fonts, no other files.

export type Section = { id: string; label: string; html: string; headings: Heading[] };

export type PageInput = {
  title: string;
  summary: string;
  updated: string;
  layers: Layer[];
  sections: Section[];
  pageIdOf: (file: string) => string | undefined;
  stackId: string; // the anchor links to "the layers" land on
};

const PIN = `<svg class="pin" viewBox="0 0 24 32" aria-hidden="true"><path d="M12 1C6 1 1.5 5.6 1.5 11.4 1.5 19 12 31 12 31s10.5-12 10.5-19.6C22.5 5.6 18 1 12 1z"/><circle cx="12" cy="11.5" r="4.2"/></svg>`;

function plate(layer: Layer, pageIdOf: PageInput["pageIdOf"]): string {
  const target = layer.page ? pageIdOf(layer.page) : undefined;
  const tag = target ? "a" : "div";
  const href = target ? ` href="#${target}"` : "";
  const state = layer.started ? "on" : "off";
  return `<${tag} class="plate ${state}"${href}>
  <span class="mark">${layer.started ? PIN : ""}</span>
  <span class="num">${layer.number}</span>
  <span class="what"><b>${escapeHtml(layer.name)}</b><span>${escapeHtml(layer.role)}</span></span>
  <span class="status">${escapeHtml(layer.status)}</span>
</${tag}>`;
}

function nav(sections: Section[]): string {
  return sections
    .map((s) => {
      const subs = s.headings
        .filter((h) => h.depth === 2)
        .map((h) => `<li><a href="#${h.id}">${escapeHtml(h.text)}</a></li>`)
        .join("");
      return `<li><a class="top" href="#${s.id}">${escapeHtml(s.label)}</a>${subs ? `<ol>${subs}</ol>` : ""}</li>`;
    })
    .join("");
}

export function page(input: PageInput): string {
  const started = input.layers.filter((l) => l.started).length;
  const stack = input.layers.map((l) => plate(l, input.pageIdOf)).join("\n");
  const row = input.sections.map((s) => `<a href="#${s.id}">${escapeHtml(s.label)}</a>`).join("");
  const body = input.sections
    .map((s) => `<section class="doc" id="${s.id}">${s.html}</section>`)
    .join("\n");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(input.title)}</title>
<meta name="claude:search" content="Developer documentation for Pinpoint, a tool that pins review comments to exact elements of a running web app and tells coding agents the source file and line. It explains the tool one layer at a time, from the build plugin to the agent server, with worked examples. Reads like a technical handbook with a stacked diagram of the layers at the top.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@600;700&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
<style>
/* VOICE work: a technical handbook, calm and exact
   IDEA an engineering stack drawing, with a red pin on each layer that is already standing
   PICTURE the seven layers as plates, top to bottom in the order work flows; started ones solid and pinned
   COLOUR white ground, black ink, steel panels, one alarm red for pins and focus; night #16191c
   TYPE Inter Tight for headings, Inter for reading, JetBrains Mono for code
   LAYOUT steel band with title over the stack; below, a sticky contents list beside one reading column; phone: title, stack, a row of section links, text */
:root{color-scheme:light dark;--bg:light-dark(#ffffff,#16191c);--ink:light-dark(#0e0f10,#eef1f3);--muted:light-dark(#4b545d,#a9b3bd);--steel:light-dark(#d5dbe0,#21272e);--line:light-dark(#b3bcc5,#3b444e);--plate:light-dark(#ffffff,#1c2126);--code:light-dark(#f1f3f5,#1c2126);--red:light-dark(#e8251a,#ff5547)}
:root[data-theme=light]{color-scheme:light}
:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
html{scroll-padding-top:24px}
body{margin:0;background:var(--bg);color:var(--ink);font:16.5px/1.6 Inter,system-ui,sans-serif;overflow-x:clip}
a{color:inherit;text-decoration-color:var(--red);text-decoration-thickness:1.5px;text-underline-offset:3px}
a:focus-visible,button:focus-visible{outline:2px solid var(--red);outline-offset:2px}
h1,h2,h3,h4{font-family:"Inter Tight",Inter,sans-serif;font-weight:600;letter-spacing:-.02em;line-height:1.15;text-wrap:balance}
.band{background:var(--steel);padding:clamp(28px,4vw,56px) max(5vw,16px)}
.band-in{max-width:1240px;margin:0 auto;display:grid;grid-template-columns:minmax(0,1fr);gap:28px}
.brand{display:flex;align-items:center;gap:10px;font-weight:600;font-size:15px}
.brand .pin{width:16px;height:21px}
.band h1{font-size:clamp(34px,5vw,52px);line-height:1.05;margin:10px 0 12px;font-weight:700}
.lede{font-size:18px;max-width:62ch;margin:0}
.tags{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}
.tags span{background:var(--bg);border:1px solid var(--line);border-radius:99px;padding:3px 12px;font-size:14px}
.stack{display:grid;gap:10px;position:relative}
.stack::before{content:"";position:absolute;left:41px;top:20px;bottom:20px;border-left:2px solid var(--line)}
.plate{position:relative;display:grid;grid-template-columns:28px 40px minmax(0,1fr) minmax(0,15em);align-items:center;gap:14px;padding:12px 16px 12px 8px;border-radius:10px;text-decoration:none;color:inherit}
.plate.on{background:var(--plate);border:1.5px solid var(--ink);box-shadow:0 3px 0 var(--line)}
.plate.off{background:color-mix(in srgb,var(--steel) 60%,var(--bg));border:1.5px dashed var(--line)}
a.plate:hover{transform:translateY(-1px);box-shadow:0 5px 0 var(--line)}
.mark{display:flex;justify-content:center}
.pin{width:20px;height:27px;fill:var(--red)}
.pin circle{fill:var(--plate)}
.num{font:700 30px/1 "Inter Tight",sans-serif;text-align:center;background:var(--steel);border-radius:8px;padding:6px 0;position:relative;z-index:1}
.plate.on .num{background:var(--ink);color:var(--bg)}
.plate.off .num{color:var(--muted)}
.what b{display:block;font:600 18px/1.25 "Inter Tight",sans-serif}
.what span{display:block;color:var(--muted);font-size:15px}
.status{font-size:14px;color:var(--muted)}
.plate.on .status{color:var(--ink)}
.layout{max-width:1240px;margin:0 auto;padding:0 max(5vw,16px);display:grid;grid-template-columns:minmax(0,1fr);gap:40px}
.row{display:flex;gap:8px;overflow-x:auto;padding:16px 0;border-bottom:1px solid var(--line)}
.row a{flex:none;border:1px solid var(--line);border-radius:99px;padding:6px 14px;font-size:15px;text-decoration:none;min-height:36px}
.toc{display:none}
.toc ol{list-style:none;margin:0;padding:0}
.toc li{margin:0}
.toc .top{display:block;font-weight:600;padding:7px 0 3px;text-decoration:none}
.toc ol ol a{display:block;padding:3px 0 3px 12px;border-left:2px solid var(--line);color:var(--muted);font-size:14.5px;text-decoration:none}
.toc a.here{color:var(--ink);border-left-color:var(--red)}
main{max-width:72ch;padding-bottom:80px}
.doc{padding-top:48px;border-top:3px solid var(--ink);margin-top:96px;line-height:1.7}
.doc:first-child{border-top:0;margin-top:0}
.doc h1{font-size:clamp(30px,4vw,40px);margin:0 0 24px}
.doc h2{font-size:24px;margin:64px 0 16px}
.doc h3{font-size:19px;margin:40px 0 12px}
.doc h2+h3{margin-top:24px}
.doc p,.doc ul,.doc ol{margin:0 0 20px}
.doc li{margin:0 0 8px}
.doc li>ul,.doc li>ol{margin:8px 0 0}
.doc p,.doc li{max-width:70ch}
.doc hr{border:0;border-top:1px solid var(--line);margin:64px 0}
code{font:14px/1.5 "JetBrains Mono",ui-monospace,monospace;overflow-wrap:anywhere}
:not(pre)>code{background:var(--code);border-radius:5px;padding:1px 5px}
.code{position:relative;margin:24px 0;background:var(--code);border:1px solid var(--line);border-radius:10px}
.code pre{margin:0;padding:38px 16px 16px;overflow-x:auto}
.code pre code{overflow-wrap:normal;white-space:pre}
.lang{position:absolute;left:14px;top:9px;font-size:13px;color:var(--muted)}
.copy{position:absolute;right:8px;top:6px;font:500 13px Inter,sans-serif;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:4px 10px;min-height:28px;cursor:pointer}
.scroll{overflow-x:auto;margin:24px 0}
table{border-collapse:collapse;width:100%;font-size:15px}
th{text-align:left;font-weight:600;border-bottom:2px solid var(--ink);padding:8px 10px 8px 0;vertical-align:bottom}
td{border-bottom:1px solid var(--line);padding:8px 10px 8px 0;vertical-align:top}
blockquote{margin:24px 0;padding:4px 16px;border-left:3px solid var(--red);color:var(--muted)}
.ref{border-bottom:1px dotted var(--muted);cursor:help}
.hint{position:fixed;z-index:10;max-width:calc(100vw - 16px);padding:6px 10px;border:1px solid var(--line);border-radius:8px;background:var(--plate);color:var(--ink);font:500 13px/1.4 Inter,system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.16);pointer-events:none;overflow-wrap:anywhere;opacity:0;transform:translateY(4px);transition:opacity .15s ease,transform .15s ease}
.hint.shown{opacity:1;transform:none}
@media (prefers-reduced-motion:reduce){.hint{transition:none}}
footer{max-width:1240px;margin:0 auto;padding:24px max(5vw,16px) 48px;color:var(--muted);font-size:14px;border-top:1px solid var(--line)}
@media(min-width:900px){
.band-in{grid-template-columns:minmax(0,5fr) minmax(0,7fr);align-items:center;gap:48px}
.layout{grid-template-columns:240px minmax(0,1fr)}
.row{display:none}
.toc{display:block;position:sticky;top:0;align-self:start;max-height:100svh;overflow-y:auto;padding:32px 0}
main{padding-top:8px}
}
@media(max-width:600px){
.plate{grid-template-columns:24px 34px minmax(0,1fr);gap:10px}
.status{grid-column:3;font-size:13px}
.num{font-size:24px}
.stack::before{left:35px}
table{font-size:13px}
th,td{padding:6px 8px 6px 0}
}
@media(prefers-reduced-motion:reduce){a.plate:hover{transform:none}}
</style>
</head>
<body>
<header class="band">
  <div class="band-in">
    <div>
      <div class="brand">${PIN}<span>Pinpoint</span></div>
      <h1>${escapeHtml(input.title)}</h1>
      <p class="lede">${escapeHtml(input.summary)}</p>
      <div class="tags"><span>Updated ${escapeHtml(input.updated)}</span><span>Layers started: ${started} of ${input.layers.length}</span></div>
    </div>
    <div class="stack" id="${input.stackId}" aria-label="The layers, in the order work flows">
${stack}
    </div>
  </div>
</header>
<div class="layout">
  <nav class="toc" aria-label="Contents"><ol>${nav(input.sections)}</ol></nav>
  <div>
    <nav class="row" aria-label="Sections">${row}</nav>
    <main>
${body}
    </main>
  </div>
</div>
<footer>Made from the markdown in docs/ by tools/docs-site. The markdown is the source; this page is regenerated after every change. Dotted words point to files in the repository.</footer>
<script>
{
  for (const button of document.querySelectorAll(".copy")) {
    button.addEventListener("click", async () => {
      const text = button.parentElement.querySelector("code").textContent;
      try {
        await navigator.clipboard.writeText(text);
        button.textContent = "Copied";
      } catch {
        const range = document.createRange();
        range.selectNodeContents(button.parentElement.querySelector("code"));
        const sel = getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        button.textContent = "Selected";
      }
      setTimeout(() => (button.textContent = "Copy"), 1600);
    });
  }
  // The page's own tooltip (D-067): after a short wait on mouse hover, at once on keyboard focus;
  // centred above the word, moved in to stay on screen, below it when there is no room above.
  const hint = document.createElement("div");
  hint.className = "hint";
  hint.setAttribute("role", "tooltip");
  hint.id = "hint";
  hint.hidden = true;
  document.body.append(hint);
  let wait = 0;
  let owner = null;
  const show = (el) => {
    owner = el;
    hint.textContent = el.dataset.hint;
    hint.hidden = false;
    hint.classList.remove("shown");
    const at = el.getBoundingClientRect();
    const w = hint.offsetWidth, h = hint.offsetHeight, screenWidth = document.documentElement.clientWidth;
    const left = Math.max(8, Math.min(at.left + at.width / 2 - w / 2, screenWidth - w - 8));
    const above = at.top - 8 - h;
    hint.style.left = Math.round(left) + "px";
    hint.style.top = Math.round(above >= 8 ? above : at.bottom + 8) + "px";
    el.setAttribute("aria-describedby", "hint");
    requestAnimationFrame(() => hint.classList.add("shown"));
  };
  const hide = () => {
    clearTimeout(wait);
    if (owner) owner.removeAttribute("aria-describedby");
    owner = null;
    hint.hidden = true;
    hint.classList.remove("shown");
  };
  document.addEventListener("pointerover", (e) => {
    const el = e.target.closest && e.target.closest("[data-hint]");
    if (!el || el === owner || e.pointerType !== "mouse") return;
    hide();
    wait = setTimeout(() => show(el), 300);
  });
  document.addEventListener("pointerout", (e) => {
    const el = e.target.closest && e.target.closest("[data-hint]");
    if (el && !el.contains(e.relatedTarget)) hide();
  });
  document.addEventListener("focusin", (e) => {
    const el = e.target.closest && e.target.closest("[data-hint]");
    if (el && el.matches(":focus-visible")) show(el);
  });
  document.addEventListener("focusout", hide);
  document.addEventListener("pointerdown", hide);
  document.addEventListener("scroll", hide, { passive: true });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") hide(); });
  const links = new Map([...document.querySelectorAll(".toc ol ol a")].map((a) => [a.getAttribute("href").slice(1), a]));
  const watcher = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const link = links.get(entry.target.id);
      if (!link) continue;
      for (const a of links.values()) a.classList.remove("here");
      link.classList.add("here");
    }
  }, { rootMargin: "0px 0px -70% 0px" });
  for (const id of links.keys()) {
    const heading = document.getElementById(id);
    if (heading) watcher.observe(heading);
  }
}
</script>
</body>
</html>
`;
}
