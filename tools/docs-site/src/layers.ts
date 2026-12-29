// Reads the list of layers from docs/README.md, so the drawing at the top of the web page
// comes from the markdown and never goes out of step with it.
//   - the table "| # | Layer | Page | Status |" gives number, name, page and status;
//   - the drawing in the first code block gives each layer's one-line role.

export type Layer = {
  number: number;
  name: string;
  role: string;
  page: string | null; // the markdown file of its page, if written
  status: string;
  started: boolean; // proven or built in part; false while only designed
};

// "[1] build plugin ........ stamps a short id ..." and the indented line under it.
export function readRoles(drawing: string): Map<number, string> {
  const roles = new Map<number, string>();
  let current: number | null = null;
  for (const line of drawing.split(/\r?\n/)) {
    const start = /\[(\d+)\]\s+.+?\s\.{2,}\s+(.+)$/.exec(line);
    if (start) {
      current = Number(start[1]);
      roles.set(current, start[2]!.trim());
      continue;
    }
    const more = /^\s*\|?\s{4,}([a-z].*)$/.exec(line);
    if (more && current !== null && !line.includes("[")) {
      roles.set(current, `${roles.get(current)} ${more[1]!.trim()}`);
    } else {
      current = null;
    }
  }
  return roles;
}

// One row of the layer table, as plain cell texts. The page cell may be a markdown link.
export function readLayer(cells: string[], roles: ReadonlyMap<number, string>): Layer {
  const [num = "", name = "", pageCell = "", status = ""] = cells.map((c) => c.trim());
  const number = Number(num);
  const link = /\[[^\]]*\]\(([^)#]+)[^)]*\)/.exec(pageCell);
  return {
    number,
    name,
    role: roles.get(number) ?? "",
    page: link ? link[1]! : null,
    status,
    started: !/^designed\b/i.test(status),
  };
}
