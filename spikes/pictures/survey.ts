// Picture spike: what a page holds that pictures must cope with (charts by how they are drawn,
// pop-up openers, sticky elements, scrollable areas, fonts), so cases are chosen from facts.
// A case with "survey": true in take.ts prints this for its page.
export const surveyScript = String.raw`(() => {
  const all = [...document.querySelectorAll("*")];
  const count = (sel) => document.querySelectorAll(sel).length;
  const labels = (sel) => [...document.querySelectorAll(sel)].slice(0, 6).map((e) => (e.getAttribute("aria-label") || e.textContent || "").trim().slice(0, 40));
  const canvases = [...document.querySelectorAll("canvas")].map((c) => { const r = c.getBoundingClientRect(); return Math.round(r.width) + "x" + Math.round(r.height) + (c.getContext ? "" : ""); });
  let sticky = 0, fixed = 0, scrollers = [];
  for (const el of all) {
    const cs = getComputedStyle(el);
    if (cs.position === "sticky") sticky++;
    if (cs.position === "fixed") fixed++;
    if (/(auto|scroll)/.test(cs.overflowY + cs.overflowX) && (el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2))
      scrollers.push((el.getAttribute("data-slot") || el.tagName.toLowerCase()) + " " + el.clientWidth + "x" + el.clientHeight + " of " + el.scrollWidth + "x" + el.scrollHeight);
  }
  return {
    url: location.pathname, elements: all.length,
    canvases, svgs: count("svg"), bigSvgs: [...document.querySelectorAll("svg")].filter((s) => s.getBoundingClientRect().width > 150).length,
    dialogTriggers: labels('[data-slot="dialog-trigger"]'), selects: labels('[data-slot="select-trigger"]'),
    menus: labels('[data-slot="dropdown-menu-trigger"]'),
    popupOpeners: [...document.querySelectorAll('[aria-haspopup]:not([aria-haspopup="false"]), [role="combobox"]')].slice(0, 12).map((e) => (e.getAttribute("aria-haspopup") || e.getAttribute("role")) + ": " + (e.getAttribute("aria-label") || e.textContent || "").trim().slice(0, 30)), tooltips: count('[data-slot="tooltip-trigger"]'),
    titles: count("[title]"), comboboxes: count('[data-slot="combobox-input"]'), images: count("img"), iframes: count("iframe"),
    sticky, fixed, scrollers: scrollers.slice(0, 8), pageHeight: document.documentElement.scrollHeight,
    fonts: [...new Set([...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family))],
  };
})()`;
