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

const TEST_PREFIX = "PINPOINT_TEST_";

const KNOWN: ReadonlySet<string> = new Set([...SERVER_SETTINGS, ...OTHER_PINPOINT_NAMES]);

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

function nearest(name: string): string | null {
  const core = name.slice("PINPOINT_".length);
  let best: { name: string; distance: number } | null = null;
  for (const known of SERVER_SETTINGS) {
    const distance = editDistance(core, known.slice("PINPOINT_".length));
    if (!best || distance < best.distance) best = { name: known, distance };
  }
  return best && best.distance <= Math.max(2, Math.floor(core.length / 3)) ? best.name : null;
}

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
