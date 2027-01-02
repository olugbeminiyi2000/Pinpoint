export type Layer = {
  number: number;
  name: string;
  role: string;
  page: string | null;
  status: string;
  started: boolean;
};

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
