export type Hunk = { oldStart: number; oldCount: number; newStart: number; newCount: number };

const HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

export function parseHunks(diff: string): Hunk[] {
  const hunks: Hunk[] = [];
  for (const line of diff.split("\n")) {
    const m = HEADER.exec(line);
    if (!m) continue;
    hunks.push({ oldStart: Number(m[1]), oldCount: m[2] === undefined ? 1 : Number(m[2]), newStart: Number(m[3]), newCount: m[4] === undefined ? 1 : Number(m[4]) });
  }
  return hunks;
}

export type MappedLine = { line: number; inChange: boolean };

export function mapLine(hunks: readonly Hunk[], oldLine: number): MappedLine {
  let shift = 0;
  for (const h of hunks) {
    if (h.oldCount === 0) {
      if (oldLine > h.oldStart) shift += h.newCount;
      else break;
      continue;
    }
    const oldEnd = h.oldStart + h.oldCount - 1;
    if (oldLine < h.oldStart) break;
    if (oldLine <= oldEnd) {
      const nearest = h.newCount === 0 ? h.newStart : h.newStart + Math.min(oldLine - h.oldStart, h.newCount - 1);
      return { line: Math.max(1, nearest), inChange: true };
    }
    shift += h.newCount - h.oldCount;
  }
  return { line: oldLine + shift, inChange: false };
}
