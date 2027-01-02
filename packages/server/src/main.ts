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
const config = (() => {
  try {
    return configFrom();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
})();
const opened = await openStore(
  config.databaseUrl,
  config.databaseUrl === DEFAULT_DATABASE_URL ? 'Start it with "npm run db:up".' : "Check PINPOINT_DATABASE_URL, and that the database is running.",
);
if (!opened.ok) {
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
  const agent = await store.savePerson(AGENT_PERSON.email, AGENT_PERSON.name);

  const needsSetup = config.mode === "team" && !(await store.hasOwner());
  const code = needsSetup ? newSetupCode() : null;
  const setupCode = new SetupCode(code);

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
