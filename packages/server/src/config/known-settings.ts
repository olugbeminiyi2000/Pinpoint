// Which settings exist, so one written wrongly stops the server instead of being missed (D-143).
//
// A setting the server never reads leaves its default in place without a word: a misspelt
// PINPOINT_DATABSE_URL in the Docker image would keep a team's comments in the container's SQLite
// and lose them with the next fresh disk. So at start every name that begins with PINPOINT_ must be
// one Pinpoint knows: one the server reads, or one another part of Pinpoint reads from the same
// environment. The names of Amazon's tools (AWS_...) are shared with other programs and not checked
// here; a wrong one is caught by the picture store's test at start.

// Every setting the server reads: config.ts and pictures/open-pictures.ts. docs/running.md lists
// each, with what it does and its default.
export const SERVER_SETTINGS = [
  "PINPOINT_MODE",
  "PINPOINT_HOST",
  "PINPOINT_PORT",
  "PINPOINT_PUBLIC_URL",
  "PINPOINT_DATABASE_URL",
  "PINPOINT_PICTURE_DIR",
  "PINPOINT_PICTURE_BUCKET",
  "PINPOINT_SECRET",
  "PINPOINT_SAMPLE_PROJECT",
  "PINPOINT_AUTHOR_NAME",
  "PINPOINT_AUTHOR_EMAIL",
  "PINPOINT_WIDGET_DIR",
  "PINPOINT_INBOX_DIR",
  "PINPOINT_AGENTS_NEED_CLEARING",
] as const;

// Names other parts of Pinpoint read, which may sit in the same environment as the server: the
// agent's command and MCP server, the build plugin, the compose files in deploy/, the runner
// for real accounts, and the bundling of the packages for a host app (`npm run pack:host`, which
// sends the loader's and the build plugin's bundles to a folder of its own). The server lets them be.
export const OTHER_PINPOINT_NAMES = [
  "PINPOINT_KEY",
  "PINPOINT_SERVER",
  "PINPOINT_PROJECT",
  "PINPOINT_ENVIRONMENT",
  "PINPOINT_BUILD",
  "PINPOINT_BUILD_INFO",
  "PINPOINT_DB_PASSWORD",
  "PINPOINT_BUCKET_PASSWORD",
  "PINPOINT_HOST_PORT",
  "PINPOINT_ACCOUNTS_FILE",
  "PINPOINT_OUT_DIR",
] as const;

// Pinpoint's own tests are set up with names of their own.
const TEST_PREFIX = "PINPOINT_TEST_";

const KNOWN: ReadonlySet<string> = new Set([...SERVER_SETTINGS, ...OTHER_PINPOINT_NAMES]);

// What is wrong with the names in the environment, one line each, or null when all are known.
// On Windows a name is found whatever its case, so only the spelling is checked there.
export function unknownSettings(env: NodeJS.ProcessEnv, platform: NodeJS.Platform = process.platform): string | null {
  const lines: string[] = [];
  for (const name of Object.keys(env).sort()) {
    const upper = name.toUpperCase();
    if (!upper.startsWith("PINPOINT_") || upper.startsWith(TEST_PREFIX)) continue;
    if (KNOWN.has(name)) continue;
    if (KNOWN.has(upper)) {
      if (platform !== "win32") lines.push(`Pinpoint: ${name} is not read: settings are written in capitals, as ${upper}.`);
      continue;
    }
    const near = nearest(upper);
    lines.push(`Pinpoint: ${name} is not a setting Pinpoint knows.${near ? ` Did you mean ${near}?` : ""}`);
  }
  if (lines.length === 0) return null;
  return `${lines.join("\n")}\nThe server's settings are listed in docs/running.md, under "Every setting".`;
}

// The server setting a mistyped name most likely meant: the one fewest letters away, when that is
// a few letters for its length (a third of the part after PINPOINT_, and at least two).
function nearest(name: string): string | null {
  const core = name.slice("PINPOINT_".length);
  let best: { name: string; distance: number } | null = null;
  for (const known of SERVER_SETTINGS) {
    const distance = editDistance(core, known.slice("PINPOINT_".length));
    if (!best || distance < best.distance) best = { name: known, distance };
  }
  return best && best.distance <= Math.max(2, Math.floor(core.length / 3)) ? best.name : null;
}

// How many letters must be added, removed or changed to turn one word into the other (Levenshtein),
// one row of the table at a time.
export function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(previous[j]! + 1, row[j - 1]! + 1, previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = row;
  }
  return previous[b.length]!;
}
