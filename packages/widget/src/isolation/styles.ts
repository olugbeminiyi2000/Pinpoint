// The widget's own look, inside its Shadow DOM (design.md 6.1). Every colour and size is a style
// variable defined on the widget's own outer box, so the app's variables of the same name never
// reach it. The fonts are registered under names only Pinpoint uses (fonts.ts).
import { MONO_FAMILY, TEXT_FAMILY } from "./fonts";

// Themes (D-159): each colour of the widget's own panels as [light, dark]. The computer's choice
// picks one, unless the person chose in Help (theme.ts puts data-theme on the outer box). A browser
// without light-dark() gets the light colours.
export const COLOURS: [name: string, light: string, dark: string][] = [
  ["accent", "#2f5bd3", "#7c9cff"],
  ["accent-strong", "#1f3f99", "#a9bdff"],
  ["accent-ink", "#ffffff", "#0b1220"],
  ["accent-soft", "rgba(47, 91, 211, 0.1)", "rgba(124, 156, 255, 0.16)"],
  ["panel", "#ffffff", "#161b25"],
  ["field", "#ffffff", "#0e1117"],
  ["raised", "#f8f9fb", "#1a202b"],
  ["sunken", "#f2f4f7", "#222938"],
  ["ink", "#1d2433", "#e6e9f0"],
  ["soft", "#5b6475", "#a3abbb"],
  ["line", "#d6dbe4", "#2f3747"],
  ["danger", "#b42318", "#ff8a80"],
  ["danger-ink", "#ffffff", "#1f0a08"],
  ["danger-soft", "#fef3f2", "#3a1a1a"],
  ["ok", "#166534", "#6fdc98"],
  ["ok-soft", "#ecfdf3", "#12301f"],
  ["warn", "#93370d", "#f8b26a"],
  ["warn-soft", "#fffaeb", "#33260f"],
  ["shade", "rgba(16, 24, 40, 0.18)", "rgba(0, 0, 0, 0.55)"],
  ["shade-s", "rgba(16, 24, 40, 0.1)", "rgba(0, 0, 0, 0.4)"],
];
const plain = COLOURS.map(([name, light]) => `--pp-${name}: ${light};`).join(" ");
const themed = COLOURS.map(([name, light, dark]) => `--pp-${name}: light-dark(${light}, ${dark});`).join(" ");

export const WIDGET_CSS = `
:host { all: initial !important; position: fixed !important; inset: 0 !important; width: 0 !important; height: 0 !important;
  overflow: visible !important; z-index: 2147483647 !important; display: block !important; }
.pp {
  ${plain}
  --pp-radius: 10px; --pp-shadow: 0 8px 28px var(--pp-shade);
  /* Marks drawn on the app's own page keep one look whatever the theme: Pinpoint cannot know the
     page's colours, and brand blue with a white edge reads on light and dark pages alike. */
  --pp-mark: #2f5bd3; --pp-mark-ink: #ffffff; --pp-mark-soft: rgba(47, 91, 211, 0.1); --pp-halo: #ffffff;
  font: 14px/1.45 "${TEXT_FAMILY}", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  font-feature-settings: "cv05", "zero"; color: var(--pp-ink); color-scheme: light dark;
  -webkit-font-smoothing: antialiased;
}
@supports (color: light-dark(#000, #fff)) { .pp { ${themed} } }
.pp[data-theme="light"] { color-scheme: light; }
.pp[data-theme="dark"] { color-scheme: dark; }
.pp *, .pp *::before, .pp *::after { box-sizing: border-box; }
.pp button { font: inherit; cursor: pointer; }
.pp .icon { flex: none; display: block; }
.pp .mono { font-family: "${MONO_FAMILY}", ui-monospace, "Cascadia Mono", Consolas, monospace; font-size: 12px; }

/* The outline while picking: it never catches the mouse, so the page under it still responds. */
.outline { position: fixed; pointer-events: none; border: 2px solid var(--pp-mark); border-radius: 3px;
  background: var(--pp-mark-soft); }
.outline.area { border-style: dashed; }
/* Selected: thicker and stronger, and it no longer follows the mouse. */
.outline.locked { border-width: 3px; background: rgba(47, 91, 211, 0.16); box-shadow: 0 0 0 2px var(--pp-halo); }
.label { position: fixed; pointer-events: none; max-width: min(360px, calc(100vw - 8px)); padding: 3px 8px; border-radius: 6px;
  background: var(--pp-mark); color: var(--pp-mark-ink); font-size: 12px; line-height: 16px; }
.label .name { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

/* Tips: what to press (icons and keys), then what it does, spaced apart (D-050). */
.key { display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; padding: 0 4px;
  border: 1px solid var(--pp-line); border-bottom-width: 2px; border-radius: 4px; background: var(--pp-raised); color: var(--pp-ink);
  font-size: 11px; font-weight: 600; line-height: 1; }
.tips { display: inline-flex; align-items: center; gap: 14px; }
.tip { display: inline-flex; align-items: center; gap: 5px; }
.press { display: inline-flex; align-items: center; gap: 3px; }

/* The right-click menu on a selection: the four kinds, each with its icon and letter. */
.menu { position: fixed; width: 232px; padding: 6px; background: var(--pp-panel); border: 1px solid var(--pp-line);
  border-radius: var(--pp-radius); box-shadow: var(--pp-shadow); }
.menu-head { display: flex; flex-direction: column; padding: 4px 8px 8px; margin-bottom: 4px; border-bottom: 1px solid var(--pp-line); }
.menu-title { font-size: 12px; font-weight: 600; color: var(--pp-soft); }
.menu-name { font-size: 12px; color: var(--pp-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.menu-item { display: flex; align-items: center; gap: 10px; width: 100%; text-align: left; border: 0; border-radius: 7px;
  padding: 7px 8px; background: transparent; color: var(--pp-ink); font-weight: 600; }
.menu-item .icon { color: var(--pp-soft); }
.menu-label { flex: 1; }
.menu-item:hover, .menu-item:focus-visible { background: var(--pp-accent-soft); outline: none; }
.menu-item:hover .icon, .menu-item:focus-visible .icon { color: var(--pp-accent); }
.menu-item[data-kind="bug"] .icon { color: var(--pp-danger); }

/* Folded: one small round button in the corner, while not picking (design.md 6.2, D-055). */
.folded { position: fixed; right: 16px; bottom: 16px; display: flex; align-items: center; gap: 8px; }
.fold-button { display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; border: 0; border-radius: 50%;
  background: var(--pp-accent); color: var(--pp-accent-ink); box-shadow: var(--pp-shadow); }
.fold-button { transition: transform 0.2s ease, box-shadow 0.2s ease, background 0.2s ease; }
.fold-button:hover { background: var(--pp-accent-strong); }
/* Pinpoint's mark: on hover or keyboard focus the pointer presses in and the click marks burst out, once (D-060). */
.pp-mark { overflow: visible; }
.folded:hover .fold-button, .fold-button:focus-visible { transform: translateY(-2px); box-shadow: 0 6px 16px var(--pp-shade); }
.folded:hover .pp-mark-arrow, .fold-button:focus-visible .pp-mark-arrow { animation: pp-tap 1.4s ease both; transform-box: fill-box; transform-origin: 0 0; }
.folded:hover .pp-mark-rays, .fold-button:focus-visible .pp-mark-rays { animation: pp-burst 1.4s ease-out both; transform-box: fill-box; transform-origin: 100% 100%; }
@keyframes pp-tap { 0% { transform: translate(0, 0) scale(1); } 25% { transform: translate(-1.5px, -1.5px) scale(1.06); } 40% { transform: translate(1px, 1px) scale(0.86); } 55%, 100% { transform: translate(0, 0) scale(1); } }
@keyframes pp-burst { 0%, 38% { opacity: 0; transform: scale(0.3); } 55% { opacity: 1; transform: scale(1.25); } 75%, 100% { opacity: 1; transform: scale(1); } }
.fold-button:focus-visible { outline: 2px solid var(--pp-ink); outline-offset: 2px; }
.folded.on .fold-button, .folded.on:hover .fold-button { box-shadow: 0 0 0 3px var(--pp-halo), 0 0 0 5px var(--pp-accent), var(--pp-shadow); }
/* Pinpoint's own tooltip, for every control (hint.tsx, D-067): never the browser's title box. Placed by
   code, so it stays on screen; it fades in once placed. */
.hint { position: fixed; max-width: calc(100vw - 16px); white-space: nowrap; display: flex; align-items: center; gap: 6px;
  padding: 6px 10px; border: 1px solid var(--pp-line); border-radius: 8px; background: var(--pp-panel); color: var(--pp-ink);
  font-size: 12px; font-weight: 500; line-height: 16px; box-shadow: var(--pp-shadow); pointer-events: none;
  opacity: 0; transform: translateY(4px); transition: opacity 0.15s ease, transform 0.15s ease; }
.hint.shown { opacity: 1; transform: none; }
.hint-quiet { color: var(--pp-soft); }

/* The bar: the whole width of the screen, fixed at its bottom, while picking (D-055). */
.toolbar { position: fixed; left: 0; right: 0; bottom: 0; display: flex; align-items: center; gap: 8px; padding: 8px 16px;
  background: var(--pp-panel); border-top: 1px solid var(--pp-line); box-shadow: 0 -4px 16px var(--pp-shade-s); }
.button { display: inline-flex; align-items: center; gap: 6px; border: 1px solid transparent; border-radius: 7px;
  padding: 6px 12px; font-weight: 600; line-height: 20px; }
.button.main { background: var(--pp-accent); color: var(--pp-accent-ink); }
.button.main[aria-pressed="true"] { background: var(--pp-accent-strong); }
.button.quiet { background: transparent; color: var(--pp-ink); border-color: var(--pp-line); }
.button:focus-visible { outline: 2px solid var(--pp-ink); outline-offset: 2px; }
.button:disabled { opacity: 0.55; cursor: default; }
.lines { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; padding: 0 6px; }
.now { font-size: 12px; font-weight: 600; color: var(--pp-ink); max-width: 340px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bar-tips { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; font-size: 12px; color: var(--pp-soft); }
.bar-tips .tips { flex-wrap: wrap; row-gap: 6px; }
.link { border: 0; padding: 0; background: none; color: var(--pp-accent); font-size: 12px; font-weight: 600; }
.link:hover { text-decoration: underline; }
.icon-button { display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; border: 1px solid var(--pp-line);
  border-radius: 7px; background: transparent; color: var(--pp-ink); }
.icon-button:hover, .icon-button[aria-expanded="true"], .icon-button[aria-pressed="true"] { background: var(--pp-accent-soft); color: var(--pp-accent); }
.icon-button:focus-visible { outline: 2px solid var(--pp-ink); outline-offset: 2px; }
/* The notification: how a sending went, above the bar or the small button (D-056). */
.notice { position: fixed; right: 16px; max-width: min(380px, calc(100vw - 32px)); display: flex; align-items: center; gap: 10px;
  padding: 10px 12px; background: var(--pp-panel); color: var(--pp-ink); font-size: 12px; font-weight: 600; line-height: 18px;
  border: 1px solid var(--pp-line); border-left: 3px solid var(--pp-accent); border-radius: var(--pp-radius); box-shadow: var(--pp-shadow); }
.notice.ok { border-left-color: var(--pp-ok); }
.notice.ok .icon { color: var(--pp-ok); }
.notice.problem { border-left-color: var(--pp-danger); }
.notice.problem .icon { color: var(--pp-danger); }
.notice .icon { flex: none; }
.notice-text { overflow-wrap: anywhere; }
.notice-link { flex: none; color: var(--pp-accent); font-weight: 600; text-decoration: none; }
.notice-link:hover { text-decoration: underline; }
.notice-action { padding: 0; border: 0; background: transparent; font: inherit; cursor: pointer; }
.notice-close { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; margin: -4px -4px -4px 0;
  border: 0; border-radius: 6px; background: transparent; color: var(--pp-soft); }
.notice-close:hover { background: var(--pp-sunken); color: var(--pp-ink); }
.notice-close .icon { color: inherit; }
.spinner { flex: none; width: 14px; height: 14px; border: 2px solid var(--pp-line); border-top-color: var(--pp-accent); border-radius: 50%;
  animation: pp-turn 0.8s linear infinite; }
@keyframes pp-turn { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .spinner { animation-duration: 2.4s; } .hint, .fold-button { transition: none; } .pp-mark-arrow, .pp-mark-rays { animation: none !important; } .folded:hover .fold-button, .fold-button:focus-visible { transform: none; } }

/* The comment form, next to the picked element (design.md 6.5). */
.form { position: fixed; width: 372px; max-width: calc(100vw - 24px); padding: 14px; display: flex; flex-direction: column; gap: 10px;
  background: var(--pp-panel); border: 1px solid var(--pp-line); border-radius: var(--pp-radius); box-shadow: var(--pp-shadow); }
.form h2 { margin: 0; font-size: 14px; font-weight: 600; }
.form .where { margin: 0; color: var(--pp-soft); font-size: 12px; overflow-wrap: anywhere; }
.kinds { display: flex; gap: 4px; padding: 3px; background: var(--pp-sunken); border-radius: 8px; }
.kinds button { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 5px; border: 0; border-radius: 6px; padding: 5px 0; background: transparent; color: var(--pp-soft); font-size: 12px; font-weight: 600; }
.kinds button[aria-pressed="true"] { background: var(--pp-panel); color: var(--pp-ink); box-shadow: 0 1px 2px var(--pp-shade-s); }
.form .title { width: 100%; font: inherit; font-weight: 600; color: var(--pp-ink); background: var(--pp-field); border: 1px solid var(--pp-line); border-radius: 7px; padding: 7px 10px; }
.form .title:focus { outline: 2px solid var(--pp-accent); outline-offset: -1px; border-color: transparent; }
.form textarea { width: 100%; min-height: 96px; resize: vertical; font: inherit; color: var(--pp-ink); background: var(--pp-field);
  border: 1px solid var(--pp-line); border-radius: 7px; padding: 8px 10px; }
.form textarea:focus { outline: 2px solid var(--pp-accent); outline-offset: -1px; border-color: transparent; }
.check { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--pp-ink); }
.check input { margin: 0; accent-color: var(--pp-accent); }
.row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.count { font-size: 12px; color: var(--pp-soft); }
.count.over { color: var(--pp-danger); }
.count-line { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; }
.left-tag { display: inline-flex; align-items: center; height: 20px; padding: 0 8px; border-radius: 999px; font-size: 12px; font-weight: 600; white-space: nowrap; }
.left-tag.ok { background: var(--pp-ok-soft); color: var(--pp-ok); }
.left-tag.warn { background: var(--pp-warn-soft); color: var(--pp-warn); }
.left-tag.danger { background: var(--pp-danger-soft); color: var(--pp-danger); }
.problem-text { margin: 0; font-size: 12px; color: var(--pp-danger); }
/* Taller than the room left, the form scrolls rather than leaving the screen (D-169). */
.form { max-height: calc(100vh - 24px); overflow: auto; }
/* Tagging (D-169): the people an @ fits, under the words; who it is for. */
.tag-offer { margin: -6px 0 0; padding: 4px; list-style: none; background: var(--pp-raised); border: 1px solid var(--pp-line); border-radius: 8px; box-shadow: 0 4px 12px var(--pp-shade-s); }
.tag-person { display: flex; align-items: center; gap: 8px; padding: 5px 8px; border-radius: 6px; font-size: 12px; cursor: pointer; }
.tag-person.active { background: var(--pp-accent-soft); color: var(--pp-ink); }
.tag-initials { display: inline-grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; background: var(--pp-sunken); color: var(--pp-soft); font-size: 11px; font-weight: 600; }
.for-line { display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 600; color: var(--pp-soft); }
.for-line select { flex: 1; min-width: 0; font: inherit; font-weight: 400; color: var(--pp-ink); background: var(--pp-field); border: 1px solid var(--pp-line); border-radius: 7px; padding: 5px 8px; }
.for-line select:focus { outline: 2px solid var(--pp-accent); outline-offset: -1px; border-color: transparent; }
/* Links and images added in the box (D-169). */
.extras { display: flex; flex-direction: column; gap: 6px; }
.extras-buttons, .link-add-buttons { display: flex; flex-wrap: wrap; gap: 6px; }
.link-add-buttons { justify-content: flex-end; }
.button.small { height: 28px; padding: 0 10px; font-size: 12px; }
.extra-chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; list-style: none; }
.extra-chip { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; height: 26px; padding: 0 4px 0 8px; border: 1px solid var(--pp-line); border-radius: 999px; background: var(--pp-sunken); font-size: 12px; }
.extra-chip-words { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.extra-chip-off { display: inline-grid; place-items: center; width: 18px; height: 18px; border: 0; border-radius: 50%; background: transparent; color: var(--pp-soft); cursor: pointer; }
.extra-chip-off:hover { background: var(--pp-line); color: var(--pp-ink); }
.extra-chip-off:focus-visible { outline: 2px solid var(--pp-accent); }
.link-add { display: flex; flex-direction: column; gap: 6px; padding: 8px; border: 1px solid var(--pp-line); border-radius: 8px; background: var(--pp-raised); }
.link-add input { width: 100%; font: inherit; font-size: 12px; color: var(--pp-ink); background: var(--pp-field); border: 1px solid var(--pp-line); border-radius: 7px; padding: 6px 8px; }
.link-add input:focus { outline: 2px solid var(--pp-accent); outline-offset: -1px; border-color: transparent; }
.link-add input[aria-invalid="true"] { border-color: var(--pp-danger); }
.extras-full { margin: 0; font-size: 12px; color: var(--pp-soft); }

/* Help: everything there is to do, above the toolbar (D-050). */
.help { position: fixed; right: 16px; bottom: 76px; /* set above the bar by its height */ width: 380px; max-width: calc(100vw - 32px); max-height: calc(100vh - 100px);
  overflow: auto; padding: 14px 16px; background: var(--pp-panel); border: 1px solid var(--pp-line); border-radius: var(--pp-radius);
  box-shadow: var(--pp-shadow); outline: none; }
.help-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px; }
.help-head .icon-button { width: 28px; height: 28px; border: 0; }
.help h2 { margin: 0; font-size: 14px; font-weight: 600; }
.help h3 { margin: 12px 0 6px; font-size: 12px; font-weight: 600; color: var(--pp-soft); }
.help dl { margin: 0; display: flex; flex-direction: column; gap: 6px; }
.help-row { display: grid; grid-template-columns: 92px 1fr; align-items: center; gap: 10px; font-size: 12px; }
.help dt, .help dd { margin: 0; }
.help dt .icon { color: var(--pp-soft); }
.help-switch { margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--pp-line); }
.help-account { margin: 8px 0 4px; padding-bottom: 12px; border-bottom: 1px solid var(--pp-line); }

/* The chip shown over selected words (design.md 6.3). */
.chip { position: fixed; }

/* The pins (design.md 6.6, D-157): one per comment at its part of the page, coloured by where it stands. */
.pp { --pp-waiting: #b54708; --pp-working: #2f5bd3; --pp-fixed: #067647; --pp-done: #667085; }
/* A small dot at the part's corner (D-179), its number shown on hover, focus or while open; dots that
   would touch are one round count. The part pointed at is outlined. */
.pin { position: fixed; transform: translate(-50%, -50%); display: inline-flex; align-items: center; justify-content: center; min-width: 14px; height: 14px;
  padding: 0; border: 2px solid var(--pp-halo); border-radius: 999px; background: var(--pin, var(--pp-working)); color: #fff; font-size: 12px; font-weight: 700;
  line-height: 1; font-variant-numeric: tabular-nums; box-shadow: 0 1px 4px rgba(16, 24, 40, 0.35); transition: min-width 0.15s ease, height 0.15s ease, opacity 0.15s ease; }
.pin::before { content: ""; position: absolute; inset: -7px; border-radius: 999px; }
.pin-n { display: none; }
.pin:hover, .pin:focus-visible, .pin.chosen, .pin-group { min-width: 24px; height: 24px; padding: 0 6px; z-index: 1; }
.pin:hover .pin-n, .pin:focus-visible .pin-n, .pin.chosen .pin-n { display: inline; }
.pin:focus-visible { outline: 2px solid var(--pp-ink); outline-offset: 2px; }
.pin.chosen { box-shadow: 0 0 0 3px var(--pp-halo), 0 0 0 5px var(--pin, var(--pp-working)), 0 2px 6px rgba(16, 24, 40, 0.3); }
/* Not sure it is the right part: dashed, the colour in its ring (8.2). */
.pin.unsure { background: var(--pp-halo); color: var(--pin, var(--pp-working)); border: 2px dashed var(--pin, var(--pp-working)); }
.pin-group { background: var(--pp-panel); color: var(--pp-ink); border-color: var(--pin); }
.pin-part { position: fixed; pointer-events: none; border: 2px dashed var(--pp-mark); border-radius: 6px; background: var(--pp-mark-soft); }
.pins.quiet .pin { opacity: 0.35; pointer-events: none; }
.pin-waiting { --pin: var(--pp-waiting); }
.pin-in_progress { --pin: var(--pp-working); }
.pin-fixed { --pin: var(--pp-fixed); }
.pin-done { --pin: var(--pp-done); }
.pins-button { display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 12px; border: 1px solid var(--pp-line); border-radius: 999px;
  background: var(--pp-panel); color: var(--pp-ink); font-weight: 600; font-variant-numeric: tabular-nums; box-shadow: var(--pp-shadow); }
.pins-button .icon { color: var(--pp-accent); }
/* Solid, so the count stays readable over any page (the soft accent is see-through). */
.pins-button:hover, .pins-button[aria-expanded="true"] { background: color-mix(in srgb, var(--pp-accent) 16%, var(--pp-panel)); }
.pins-button:focus-visible { outline: 2px solid var(--pp-ink); outline-offset: 2px; }

/* Their panel: this page's comments, or one of them with its thread. */
.pins-panel { position: fixed; z-index: 2; right: 16px; width: 380px; max-height: var(--pp-room, calc(100vh - 32px)); max-width: calc(100vw - 32px); display: flex; flex-direction: column;
  background: var(--pp-panel); border: 1px solid var(--pp-line); border-radius: var(--pp-radius); box-shadow: var(--pp-shadow); overflow: hidden; }
.pins-head { flex: none; display: flex; align-items: center; gap: 8px; padding: 10px 10px 10px 14px; border-bottom: 1px solid var(--pp-line); }
.pins-head h2 { flex: 1; margin: 0; font-size: 14px; font-weight: 600; }
.pins-head .icon-button { width: 30px; height: 30px; border: 0; }
.pins-number { flex: 1; color: var(--pp-soft); }
.pins-status { display: inline-flex; align-items: center; height: 22px; padding: 0 8px; border-radius: 999px; font-size: 12px; font-weight: 600;
  color: color-mix(in srgb, var(--pin) 70%, var(--pp-ink)); background: color-mix(in srgb, var(--pin) 14%, var(--pp-panel)); }
.pins-filters { flex: none; margin: 10px 14px 0; }
.pins-count { margin-left: 2px; color: var(--pp-soft); font-variant-numeric: tabular-nums; }
.pins-switches { flex: none; display: flex; flex-wrap: wrap; gap: 6px 18px; padding: 10px 14px; border-bottom: 1px solid var(--pp-line); }
.pins-switches input { appearance: none; position: relative; flex: none; width: 28px; height: 16px; border-radius: 999px; background: var(--pp-line); transition: background 0.15s; }
.pins-switches input::after { content: ""; position: absolute; top: 2px; left: 2px; width: 12px; height: 12px; border-radius: 50%; background: var(--pp-halo); transition: transform 0.15s; }
.pins-switches input:checked { background: var(--pp-accent); }
.pins-switches input:checked::after { transform: translateX(12px); }
.pins-switches input:focus-visible { outline: 2px solid var(--pp-ink); outline-offset: 2px; }
.pins-body { flex: 1; min-height: 0; overflow: auto; padding: 10px 14px 14px; display: flex; flex-direction: column; gap: 10px; }
.pins-empty { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 24px 16px; text-align: center; color: var(--pp-soft); }
.pins-empty p { margin: 0; }
.pins-note { margin: 0; font-size: 12px; color: var(--pp-soft); }
.pins-sub { margin: 6px 0 0; font-size: 12px; font-weight: 600; color: var(--pp-soft); }
.pins-list { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 2px; }
.pins-line { display: flex; align-items: flex-start; gap: 10px; width: 100%; padding: 8px; border: 0; border-radius: 8px; background: transparent; color: var(--pp-ink); text-align: left; }
.pins-line:hover, .pins-line:focus-visible { background: var(--pp-accent-soft); outline: none; }
.pin-dot { flex: none; display: inline-flex; align-items: center; justify-content: center; min-width: 22px; height: 22px; padding: 0 5px; border-radius: 999px;
  background: var(--pin); color: #fff; font-size: 11px; font-weight: 700; font-variant-numeric: tabular-nums; }
.pin-dot.unsure { background: var(--pp-panel); color: color-mix(in srgb, var(--pin) 70%, var(--pp-ink)); border: 2px dashed var(--pin); }
.pins-words { min-width: 0; display: flex; flex-direction: column; }
.pins-title { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pins-meta { font-size: 12px; color: var(--pp-soft); overflow-wrap: anywhere; }
.pins-lost { display: flex; flex-direction: column; gap: 6px; padding-bottom: 8px; }
.pins-lost .pins-note { padding: 0 8px; }
.close-up { display: flex; align-items: center; justify-content: center; min-height: 48px; margin: 0 8px; padding: 6px; border: 1px solid var(--pp-line); border-radius: 8px; background: var(--pp-raised); }
.close-up img { display: block; max-width: 100%; max-height: 180px; object-fit: contain; }
.pins-heading { margin: 0; font-size: 16px; font-weight: 600; outline: none; overflow-wrap: anywhere; }
.pins-text { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.pins-facts { margin: 0; display: grid; grid-template-columns: auto 1fr; gap: 6px 12px; font-size: 12px; }
.pins-facts dt { color: var(--pp-soft); }
.pins-facts dd { margin: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.pins-who { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; }
.face { flex: none; display: inline-grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; background: var(--pp-sunken); color: var(--pp-soft); font-size: 10px; font-weight: 700; }
.face-me { background: var(--pp-accent); color: var(--pp-accent-ink); }
.pins-talk { display: flex; flex-direction: column; gap: 8px; padding-top: 10px; border-top: 1px solid var(--pp-line); }
.pins-sub .pins-count { margin-left: 4px; font-weight: 400; }
.pins-thread { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 8px; }
.act { display: flex; justify-content: space-between; gap: 8px; padding-left: 26px; position: relative; font-size: 12px; color: var(--pp-soft); }
.act::before { content: ""; position: absolute; left: 7px; top: 6px; width: 6px; height: 6px; border-radius: 50%; background: var(--pp-line); }
.act a { color: var(--pp-accent); }
.msg { display: flex; gap: 6px; }
.msg-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.msg-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 6px; font-size: 12px; }
.msg-head > :last-child { margin-left: auto; }
.pins-said { margin: 0; padding: 7px 10px; border: 1px solid var(--pp-line); border-radius: 8px; background: var(--pp-sunken); font-size: 12px; white-space: pre-wrap; overflow-wrap: anywhere; }
.msg.mine .pins-said { background: var(--pp-accent-soft); border-color: color-mix(in srgb, var(--pp-accent) 30%, var(--pp-line)); }
.pins-foot { flex: none; display: flex; flex-direction: column; gap: 6px; padding: 10px 14px; border-top: 1px solid var(--pp-line); }
.reply-card { display: flex; flex-direction: column; border: 1px solid var(--pp-line); border-radius: 8px; background: var(--pp-field); }
.reply-card:focus-within { border-color: var(--pp-accent); box-shadow: 0 0 0 1px var(--pp-accent); }
.reply-card.wrong { border-color: var(--pp-danger); box-shadow: 0 0 0 1px var(--pp-danger); }
.reply-card textarea { width: 100%; min-height: 44px; padding: 8px 10px; border: 0; background: transparent; color: var(--pp-ink); font: inherit; font-size: 14px; resize: none; outline: none; }
.reply-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 6px 6px 10px; border-top: 1px solid var(--pp-line); }
.pins-actions { display: flex; flex-wrap: wrap; gap: 6px; }
.button.danger { color: var(--pp-danger); }
.button.main.danger { background: var(--pp-danger); color: var(--pp-danger-ink); }
.pins-box, .pins-reply { display: flex; flex-direction: column; gap: 8px; }
.pins-box { padding: 12px; border: 1px solid var(--pp-line); border-radius: 8px; background: var(--pp-raised); }
.pins-box h3 { margin: 0; font-size: 14px; font-weight: 600; }
.field { display: flex; flex-direction: column; gap: 4px; font-size: 12px; font-weight: 600; }
.field input, .field select, .field textarea { width: 100%; font: inherit; font-weight: 400; font-size: 14px; color: var(--pp-ink); background: var(--pp-field);
  border: 1px solid var(--pp-line); border-radius: 7px; padding: 7px 10px; }
.field textarea { resize: vertical; min-height: 56px; }
.field input:focus, .field select:focus, .field textarea:focus { outline: 2px solid var(--pp-accent); outline-offset: -1px; border-color: transparent; }
.pins-inbox { flex: none; display: flex; align-items: center; gap: 6px; padding: 10px 14px; border-top: 1px solid var(--pp-line); color: var(--pp-accent);
  font-size: 12px; font-weight: 600; text-decoration: none; }
.pins-inbox:hover { text-decoration: underline; }
/* On a phone the panel takes the screen's width and under half its height, so the middle, where a
   part opened from Open in app is scrolled to, stays in view (D-158). */
@media (max-width: 480px) { .pins-panel { left: 8px; right: 8px; width: auto; max-width: none; max-height: min(45vh, var(--pp-room, 45vh)); } }
@media (prefers-reduced-motion: reduce) { .pin, .pins-switches input, .pins-switches input::after { transition: none; } }
/* Open in app (13.3, D-158): the comment's part flashes twice, a steady outline when motion is reduced. */
.flash { position: fixed; pointer-events: none; border: 3px solid var(--pp-mark); border-radius: 6px; opacity: 0;
  animation: pp-flash 0.7s ease-in-out 2; }
@keyframes pp-flash { 0%, 100% { opacity: 0; box-shadow: 0 0 0 0 rgba(47, 91, 211, 0); } 50% { opacity: 1; box-shadow: 0 0 0 6px rgba(47, 91, 211, 0.25); } }
@media (prefers-reduced-motion: reduce) { .flash { animation: none; opacity: 1; } }
.pins-steps { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 2px; }
/* The colour choice in Help (D-159). */
.help-theme { margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--pp-line); display: flex; flex-direction: column; gap: 6px; }
.help-theme h3 { margin: 0; }

/* High contrast (D-159): the computer picks every colour and drops shadows. The marks on the app's
   page and the standing colours keep their own, since their colour is what they say; focus, and
   what is chosen or on, get an outline in the computer's Highlight colour. */
@media (forced-colors: active) {
  .outline, .label, .flash, .pin, .pin-dot, .pins-status { forced-color-adjust: none; }
  .pins-switches input { border: 1px solid CanvasText; } .pins-switches input:checked { background: Highlight; } .pins-switches input::after { background: CanvasText; }
  .menu-item:focus-visible, .pins-line:focus-visible, .pins-heading:focus-visible { outline: 2px solid Highlight; outline-offset: -2px; }
  .kinds button[aria-pressed="true"], .button.main[aria-pressed="true"], .icon-button[aria-expanded="true"], .icon-button[aria-pressed="true"],
  .pins-button[aria-expanded="true"], .folded.on .fold-button { outline: 2px solid Highlight; outline-offset: 1px; }
}
`;
