// Starts the Pinpoint server, or runs one of its commands on the server machine (design.md 11.6):
//
//   npm run start -w @pinpointjs/server                  (the database first: npm run db:up)
//   PINPOINT_DATABASE_URL=sqlite:./pinpoint.db ...     on another database (store/open-store.ts)
//   pinpoint-server reset-password ada@example.com     a one-time link to choose a new password
//   pinpoint-server make-owner ada@example.com         make someone an Owner
//
// Starting opens the store the database address names (M3 step 13): it checks the database can be
// reached and which it is, brings its tables or collections up to date, checks it does what the
// store relies on (D-130), makes sure the sample project and the local people exist, then
// serves the API, the inbox and the saved pages.
import { serve } from "@hono/node-server";
import { getConnInfo } from "@hono/node-server/conninfo";
import { makeApp } from "./api/app";
import { removeExpiredPictures } from "./limits/limits";
import { newSetupCode, SetupCode } from "./auth/setup-code";
import { makeOwner, resetPassword } from "./commands/people-commands";
import { AGENT_PERSON, configFrom, DEFAULT_DATABASE_URL } from "./config/config";
import { openPictures } from "./pictures/open-pictures";
import { seedProjects } from "./seed/seed-projects";
import { openStore } from "./store/open-store";
import { startLine } from "./store/start-check";

const USAGE = `Usage:
  pinpoint-server                          start the server
  pinpoint-server reset-password <email>   print a one-time link to choose a new password
  pinpoint-server make-owner <email>       make someone an Owner`;

const [command, ...rest] = process.argv.slice(2);
// A setting it cannot use stops the server with its reason alone, never a stack trace.
const config = (() => {
  try {
    return configFrom();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
})();
// Pinpoint's own local database is started with a command; any other is the person's to start.
const opened = await openStore(
  config.databaseUrl,
  config.databaseUrl === DEFAULT_DATABASE_URL ? 'Start it with "npm run db:up".' : "Check PINPOINT_DATABASE_URL, and that the database is running.",
);
if (!opened.ok) {
  // Why the server will not start on this database, and nothing else.
  console.error(opened.words);
  process.exit(1);
}
const store = opened.store;
console.log(startLine(opened.check));

if (command === "reset-password" || command === "make-owner") {
  const email = rest[0];
  if (!email || rest.length > 1) {
    console.error(USAGE);
    process.exitCode = 2;
  } else {
    const result = command === "reset-password" ? await resetPassword(store, config.publicUrl, email) : await makeOwner(store, email);
    (result.ok ? console.log : console.error)(result.message);
    process.exitCode = result.ok ? 0 : 1;
  }
  await store.close();
} else if (command !== undefined && command !== "start") {
  console.error(`"${command}" is not a pinpoint-server command.\n\n${USAGE}`);
  process.exitCode = 2;
  await store.close();
} else {
  if (config.sampleProject) await seedProjects(store);
  const author = await store.savePerson(config.author.email, config.author.name);
  // In local mode an agent's actions are recorded under this person (D-079); keys replace it (M3 step 4).
  const agent = await store.savePerson(AGENT_PERSON.email, AGENT_PERSON.name);

  // A team server with no Owner yet prints a one-time setup code (11.6).
  const needsSetup = config.mode === "team" && !(await store.hasOwner());
  const code = needsSetup ? newSetupCode() : null;
  const setupCode = new SetupCode(code);

  // Where pictures are kept, checked by writing a test file there (D-137).
  const where = "refused" in config.pictures ? { ok: false as const, words: config.pictures.refused } : await openPictures(config.pictures);
  if (!where.ok) {
    console.error(where.words);
    await store.close();
    process.exit(1);
  }
  console.log(where.line);
  const pictures = where.storage;
  const app = makeApp({
    mode: config.mode,
    agentsNeedClearing: config.agentsNeedClearing,
    setupCode,
    inboxDir: config.inboxDir,
    addressOf: (c) => {
      try {
        return getConnInfo(c).remote.address ?? "unknown";
      } catch {
        return "unknown";
      }
    },
    store,
    pictures,
    secret: config.secret,
    publicUrl: config.publicUrl,
    widgetDir: config.widgetDir,
    author,
    agent,
  });

  const server = serve({ fetch: app.fetch, port: config.port, hostname: config.host }, () => {
    const listening = config.mode === "local" ? "local mode, this machine only" : `team mode, listening on ${config.host}`;
    console.log(`Pinpoint server: ${config.publicUrl} (${listening}).`);
    if (code) {
      console.log(
        [
          ``,
          `Nobody has set this server up yet. Open ${config.publicUrl}/inbox/setup and enter this setup code:`,
          ``,
          `  ${code}`,
          ``,
          `It works until the first Owner is made, and changes each time the server starts.`,
          ``,
        ].join("\n"),
      );
    }
  });

  // Whole-screen pictures a project keeps only some days after the fix (9.5): removed at start and
  // every hour after. A failure is said and tried again the next hour.
  const tidy = () =>
    void removeExpiredPictures(store, pictures, Date.now()).then(
      (removed) => removed > 0 && console.log(`Removed ${removed} whole-screen picture${removed === 1 ? "" : "s"} of comments fixed longer ago than their project keeps them.`),
      (error: unknown) => console.error(`Could not remove old pictures: ${(error as Error).message}`),
    );
  tidy();
  const tidying = setInterval(tidy, 60 * 60 * 1000);
  tidying.unref();

  const stop = () => {
    clearInterval(tidying);
    server.close();
    void store.close().finally(() => process.exit(0));
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}
