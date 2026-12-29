// Turning an old line number into today's, from the change blocks ("hunks") of a diff
// (design.md 14.4). Pure: the git side is in today-places.ts.
//
// `git diff -U0` writes each change block's header as "@@ -a,b +c,d @@": old lines a to a+b-1
// became new lines c to c+d-1. A missing count means 1. A count of 0 means nothing on that side:
// "-a,0" is lines added after old line a; "+c,0" is lines removed, now after new line c.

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

// `inChange`: the old line itself was edited or removed; `line` is then the nearest new line.
export type MappedLine = { line: number; inChange: boolean };

export function mapLine(hunks: readonly Hunk[], oldLine: number): MappedLine {
  let shift = 0; // lines added minus lines removed above the old line so far
  for (const h of hunks) {
    if (h.oldCount === 0) {
      // Lines added after old line h.oldStart: they move the line down only if it is below.
      if (oldLine > h.oldStart) shift += h.newCount;
      else break;
      continue;
    }
    const oldEnd = h.oldStart + h.oldCount - 1;
    if (oldLine < h.oldStart) break; // blocks come in order: the rest are all below
    if (oldLine <= oldEnd) {
      // Inside the block: the same position within its new lines, or, if the block now has
      // fewer lines (or none), its last new line, or the line just before it.
      const nearest = h.newCount === 0 ? h.newStart : h.newStart + Math.min(oldLine - h.oldStart, h.newCount - 1);
      return { line: Math.max(1, nearest), inChange: true };
    }
    shift += h.newCount - h.oldCount;
  }
  return { line: oldLine + shift, inChange: false };
}
