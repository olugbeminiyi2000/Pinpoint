// A plain name for an element, for the label while picking and for the comment (design.md 6.4).
// Everyday words a reviewer can check by looking (D-069): never a tag or class name, and never a
// name from the app's code (a component's or a file's, such as "Menu positioner" or "Figure
// card"); the code location is saved with the comment for developers. The first of these that exists:
//   1. its accessible name, said with its kind ("Button: Save");
//   2. "Icon", for a small picture such as a chevron or a plus;
//   3. the heading inside it, when it holds one ("Card: Sales this month", or "Section: ..." for
//      a box not drawn as a card);
//   4. for a box that only wraps one thing (a library's positioner around a menu), that thing's name;
//   5. its visible text, cut to 40 characters: "Text: $12,480" for words alone, "Area: …" for a box
//      holding several things, "Card: Revenue $21,200" for one drawn as a card;
//   6. its kind alone ("Chart", "Table row", "Image"), or "Area".

const MAX = 40;

export const squash = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim();
// The words inside an element, with a space between the words of separate elements: textContent
// runs "AM", "Alex Morgan" and "Shop manager" in three spans together into "AMAlex Morgan…".
// Words marked up inside a word (<b>, <em>, <sup>…) stay joined. Stops early on a large element.
const JOINED = new Set(["b", "i", "em", "strong", "small", "sub", "sup", "mark", "code", "abbr", "s", "u", "q"]);
const TEXT_ENOUGH = 400;
// The controls a label can hold: their words (a drop-down's every option) are not the label's.
const CONTROLS = new Set(["select", "textarea", "input", "button", "datalist", "output"]);
export function textOf(node: Node | null | undefined, { leaveOutControls = false } = {}): string {
  if (!node) return "";
  let out = "";
  const walk = (parent: Node) => {
    for (let child = parent.firstChild; child && out.length < TEXT_ENOUGH; child = child.nextSibling) {
      if (child.nodeType === 3) out += child.nodeValue ?? "";
      else if (child.nodeType === 1) {
        const tag = (child as Element).tagName.toLowerCase();
        if (tag === "script" || tag === "style" || tag === "template") continue;
        if (leaveOutControls && CONTROLS.has(tag)) continue;
        const apart = !JOINED.has(tag);
        if (apart) out += " ";
        walk(child);
        if (apart) out += " ";
      }
    }
  };
  walk(node);
  return squash(out);
}
export const cutText = (text: string, size = MAX) => (text.length > size ? text.slice(0, size - 1).trimEnd() + "…" : text);

const KINDS: Record<string, string> = {
  button: "Button",
  a: "Link",
  textarea: "Text box",
  select: "Drop-down",
  img: "Image",
  svg: "Chart",
  canvas: "Chart",
  table: "Table",
  thead: "Table heading",
  tr: "Table row",
  td: "Cell",
  th: "Column heading",
  ul: "List",
  ol: "List",
  li: "List item",
  nav: "Menu",
  header: "Header",
  footer: "Footer",
  aside: "Side panel",
  main: "Main area",
  article: "Article",
  hr: "Divider",
  section: "Section",
  dialog: "Dialog",
  form: "Form",
  label: "Label",
  h1: "Heading",
  h2: "Heading",
  h3: "Heading",
  h4: "Heading",
  h5: "Heading",
  h6: "Heading",
  p: "Text",
  span: "Text",
};

const ROLE_KINDS: Record<string, string> = {
  button: "Button",
  link: "Link",
  tab: "Tab",
  menuitem: "Menu item",
  menuitemcheckbox: "Menu item",
  menuitemradio: "Menu item",
  menu: "Menu",
  menubar: "Menu",
  navigation: "Menu",
  listbox: "List",
  list: "List",
  listitem: "List item",
  option: "Choice",
  radio: "Choice",
  combobox: "Drop-down",
  textbox: "Text box",
  tablist: "Tabs",
  tabpanel: "Tab panel",
  tooltip: "Tip",
  alertdialog: "Dialog",
  heading: "Heading",
  table: "Table",
  grid: "Table",
  dialog: "Dialog",
  row: "Table row",
  cell: "Cell",
  img: "Image",
  checkbox: "Tick box",
  switch: "Switch",
  radiogroup: "Choices",
  separator: "Divider",
  progressbar: "Progress bar",
  toolbar: "Toolbar",
  banner: "Header",
  contentinfo: "Footer",
  complementary: "Side panel",
  main: "Main area",
  search: "Search",
  searchbox: "Search box",
  region: "Section",
  article: "Article",
};

export function kindOf(element: Element): string | null {
  const role = element.getAttribute("role");
  if (role && ROLE_KINDS[role]) return ROLE_KINDS[role]!;
  const tag = element.tagName.toLowerCase();
  if (tag === "input") {
    const type = (element as HTMLInputElement).type;
    if (type === "search") return "Search box";
    if (type === "checkbox") return "Tick box";
    if (type === "radio") return "Choice";
    if (type === "button" || type === "submit") return "Button";
    return "Text box";
  }
  return KINDS[tag] ?? null;
}

function labelledBy(element: Element): string {
  const ids = element.getAttribute("aria-labelledby");
  if (!ids) return "";
  return squash(ids.split(/\s+/).map((id) => textOf(element.ownerDocument.getElementById(id))).join(" "));
}

// The name assistive technology would read for it, for the elements whose name is the point.
export function accessibleName(element: Element): string | null {
  const own = squash(element.getAttribute("aria-label")) || labelledBy(element);
  if (own) return own;
  const tag = element.tagName.toLowerCase();
  const kind = kindOf(element);
  if (tag === "img") return squash(element.getAttribute("alt")) || null;
  if (kind === "Button" || kind === "Link" || kind === "Tab" || kind === "Menu item") return textOf(element) || squash(element.getAttribute("title")) || null;
  if (tag === "input" || tag === "textarea" || tag === "select") {
    const id = element.getAttribute("id");
    const label = (id ? element.ownerDocument.querySelector(`label[for="${id.replace(/["\\]/g, "\\$&")}"]`) : null) ?? element.closest("label");
    return textOf(label, { leaveOutControls: true }) || squash(element.getAttribute("placeholder")) || null;
  }
  return null;
}

// A small picture (a chevron, a plus, a bin): an icon, whatever the app's code calls it. Pictures
// drawn bigger are charts and images. A box holding only an icon is the icon too.
const ICON_MAX = 32;
function isIcon(element: Element): boolean {
  const tag = element.tagName.toLowerCase();
  if (tag !== "svg" && tag !== "img") {
    const only = elementChildren(element);
    return only.length === 1 && !textOf(element) && isIcon(only[0]!);
  }
  const box = element.getBoundingClientRect();
  return box.width > 0 && box.height > 0 && box.width <= ICON_MAX && box.height <= ICON_MAX;
}

// The children a reviewer can see: not scripts, nor the hidden helpers libraries put beside what
// they draw (focus guards, an arrow's holder marked aria-hidden, anything not displayed).
const elementChildren = (element: Element) =>
  [...element.children].filter((child) => {
    if (/^(script|style|template)$/i.test(child.tagName) || child.hasAttribute("hidden") || child.getAttribute("aria-hidden") === "true") return false;
    const view = child.ownerDocument.defaultView;
    return !view || view.getComputedStyle(child).display !== "none";
  });

// A box with no kind of its own that only wraps one thing, through any number of such boxes
// (a library's positioner, a portal's holder): the thing it wraps, if that has a name or kind.
function wrapped(element: Element): Element | null {
  let at = element;
  for (let depth = 0; depth < 8; depth++) {
    const only = elementChildren(at);
    if (only.length !== 1) return null;
    at = only[0]!;
    if (kindOf(at) || accessibleName(at) || isIcon(at)) return at;
  }
  return null;
}

// A box with a heading is a card only if it is drawn as one, with a border or a shadow; the
// plain box around a whole page or a page's title is a section (D-049).
function looksLikeCard(element: Element): boolean {
  const view = element.ownerDocument.defaultView;
  if (!view) return false;
  const cs = view.getComputedStyle(element);
  // Bordered on every side: one line under a top bar or between rows does not make a card.
  const border = ["Top", "Right", "Bottom", "Left"].every((side) => parseFloat(cs.getPropertyValue(`border-${side.toLowerCase()}-width`)) > 0 && cs.getPropertyValue(`border-${side.toLowerCase()}-style`) !== "none");
  return border || (!!cs.boxShadow && cs.boxShadow !== "none");
}

export function plainName(element: Element): string {
  const kind = kindOf(element);
  const name = accessibleName(element);
  if (name) return kind ? `${kind}: ${cutText(name)}` : cutText(name);
  if (isIcon(element)) return "Icon";
  const heading = element.matches("h1,h2,h3,h4,h5,h6") ? null : element.querySelector("h1,h2,h3,h4,h5,h6,[role=heading]");
  const headingText = textOf(heading);
  if (headingText) return `${kind === "Section" || kind === "Dialog" || kind === "Form" ? kind : looksLikeCard(element) ? "Card" : "Section"}: ${cutText(headingText)}`;
  const text = textOf(element);
  const inner = !kind || (kind === "Text" && !text) ? wrapped(element) : null;
  if (inner) return plainName(inner);
  if (text && kind !== "Chart" && kind !== "Image") return `${kind ?? (looksLikeCard(element) ? "Card" : elementChildren(element).length > 1 ? "Area" : "Text")}: ${cutText(text)}`;
  return kind === "Text" ? "Area" : (kind ?? "Area");
}
