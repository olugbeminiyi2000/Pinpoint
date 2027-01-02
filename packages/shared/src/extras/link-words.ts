export function linkText(x: { url: string | null; label: string | null }): string {
  if (x.label) return x.label;
  try {
    const u = new URL(x.url ?? "");
    return `${u.host}${u.pathname === "/" ? "" : u.pathname}`;
  } catch {
    return x.url ?? "";
  }
}

export function addressWrong(text: string): string | null {
  const t = text.trim();
  if (!t) return "Write the address.";
  if (!/^https?:\/\//i.test(t)) return "Give the full address, starting with http:// or https://.";
  try {
    new URL(t);
  } catch {
    return "That is not an address a browser can open.";
  }
  return null;
}
