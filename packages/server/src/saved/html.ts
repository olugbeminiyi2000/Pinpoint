// Writing HTML safely on the server (D-057). Every value put into a page through `html` is
// escaped, so stored text ("<script>…" typed into a comment) shows as text and never runs. Only
// what `html` itself made, or `raw`, goes in as it is.
const SAFE = Symbol("safe html");

export type Safe = { [SAFE]: true; text: string };

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ESCAPES[ch]!);
}

export function raw(text: string): Safe {
  return { [SAFE]: true, text };
}

const isSafe = (value: unknown): value is Safe => typeof value === "object" && value !== null && SAFE in value;

function part(value: unknown): string {
  if (value === null || value === undefined || value === false) return "";
  if (Array.isArray(value)) return value.map(part).join("");
  if (isSafe(value)) return value.text;
  return escapeHtml(String(value));
}

export function html(strings: TemplateStringsArray, ...values: unknown[]): Safe {
  let out = strings[0]!;
  values.forEach((value, i) => {
    out += part(value) + strings[i + 1]!;
  });
  return raw(out);
}
