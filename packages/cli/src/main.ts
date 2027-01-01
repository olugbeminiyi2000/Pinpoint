// The `pinpoint` command (design.md 14.6, D-083). Run it in the app's folder:
//
//   pinpoint pull [--status open,in_progress] [--kind bug] [--page /products] [--file src/x]
//   pinpoint pull SAMPLE-12             (one comment, with its pictures)
//   pinpoint brief SAMPLE-12
//   pinpoint claim SAMPLE-12            pinpoint unclaim SAMPLE-12
//   pinpoint reply SAMPLE-12 "text"     pinpoint answer SAMPLE-12 "text"
//   pinpoint fixed SAMPLE-12 "what was changed" [--commit HEAD]
//   pinpoint wont-do SAMPLE-12 "why"
//   pinpoint hook install | remove | run   (Fixes SAMPLE-12 in a commit message, 12.4)
//   pinpoint agent-safety                  (Claude Code's safety skill and permission rules, D-221)
//   pinpoint upload-build                  (a review build's manifest, 4.6)
//   pinpoint deploy --env demo [--commit HEAD]   (what went out, and what is live now, 12.3)
//
// Everywhere: --project (else the app's Pinpoint settings), --server (else PINPOINT_SERVER, else
// this machine), --dir (else the current folder), --agent (recorded as the agent, D-079). A team
// server needs a key: PINPOINT_KEY (M3 step 4).
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runGit } from "@pinpointjs/line-map";
import { parseArgs } from "node:util";
import { installAgentSafety } from "./agent-safety";
import { ApiClient, DEFAULT_SERVER, PinpointError, type Fetch } from "./api-client";
import { brief, changeStatus, fixed, projectOf, pull, pullOne, reply, type Context } from "./commands";
import { FOLDER } from "./comments-folder";
import { installHook, reminderLines, removeHook, runHook } from "./hook";
import { uploadBuild } from "./upload-build";
import { deploy, environmentOf, MOST_COMMITS } from "./deploy";

const USAGE = `Pinpoint: work on review comments from the terminal.

  pinpoint pull [--status open,in_progress] [--kind bug,change] [--page /products] [--file src/folder] [--mine]
      Copies comments into ${FOLDER.replace(/\\/g, "/")}/ (only new or changed ones), with a brief each.
      --mine: only the ones you (or, with --agent, the agent) have claimed.
  pinpoint pull NUMBER                      Copies that one comment, with its brief and pictures.
  pinpoint brief NUMBER                     Shows one comment's brief, with today's lines.
  pinpoint claim NUMBER                     "I am working on it."
  pinpoint unclaim NUMBER                   Lets it go again.
  pinpoint reply NUMBER "text"              Adds a reply.
  pinpoint answer NUMBER "text"             Answers a question.
  pinpoint fixed NUMBER "what was changed" [--commit HEAD]
                                            Links the commit that fixed it.
  pinpoint wont-do NUMBER "why"             Marks it as not going to be done.
  pinpoint hook install                     After each commit, a message with "Fixes SAMPLE-12" links
                                            that commit as the fix (other numbers are mentioned).
  pinpoint hook remove                      Takes that out again.
  pinpoint agent-safety                     For Claude Code: writes Pinpoint's safety skill in
                                            .claude/skills/ and adds rules to .claude/settings.json
                                            that stop the agent reading .env files, fetching from
                                            the internet or pushing without asking.
  pinpoint upload-build                     Sends the review build just made (pinpoint-build next build)
                                            to the server, so comments on it get their files and lines.
                                            CI runs it with a CI key.
  pinpoint deploy --env demo [--commit HEAD]
                                            Tells the server that commit is now on demo (or production):
                                            fixed comments made there whose fix went out become live,
                                            and "Fixes SAMPLE-12" in the messages that went out links
                                            those fixes. CI runs it after each deploy, with a CI key.

  --project KEY    the project (else the app's Pinpoint settings)
  --server URL     the Pinpoint server (else PINPOINT_SERVER, else ${DEFAULT_SERVER})
  --dir FOLDER     the app's folder (else the current folder)
  --agent          recorded as the agent, not as you (a server in local mode)

  PINPOINT_KEY     a key made in the inbox, on the project's Keys page: a team server needs one.
                   What is done with it shows as your agent's.
`;

export type RunOptions = { env?: NodeJS.ProcessEnv; cwd?: string; print?: (text: string) => void; fetch?: Fetch };

export async function run(argv: string[], { env = process.env, cwd = process.cwd(), print = (text) => process.stdout.write(text), fetch }: RunOptions = {}): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      project: { type: "string" },
      server: { type: "string" },
      dir: { type: "string" },
      agent: { type: "boolean", default: false },
      status: { type: "string" },
      kind: { type: "string" },
      page: { type: "string" },
      file: { type: "string" },
      mine: { type: "boolean", default: false },
      commit: { type: "string" },
      env: { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const [command, number, ...words] = positionals;
  if (values.help || !command) {
    print(USAGE);
    return command || values.help ? 0 : 1;
  }
  const codeDir = path.resolve(cwd, values.dir ?? ".");
  // The hook waits at most 5 seconds for the server, so a commit is never held up for long.
  const hookRun = command === "hook" && number === "run";
  const send: Fetch | undefined = fetch ?? (hookRun ? (url, init) => globalThis.fetch(url, { ...init, signal: AbortSignal.timeout(5_000) }) : undefined);
  const client = new ApiClient({ server: values.server ?? env.PINPOINT_SERVER ?? DEFAULT_SERVER, asAgent: values.agent, key: env.PINPOINT_KEY, ...(send ? { fetch: send } : {}) });
  const ctx = async (): Promise<Context> => ({ codeDir, project: await projectOf(codeDir, values.project ?? env.PINPOINT_PROJECT), client });
  const text = words.join(" ").trim();
  const needNumber = () => {
    if (!number) throw new PinpointError(`"pinpoint ${command}" needs a comment number, such as SAMPLE-12.`);
    return number.toUpperCase();
  };
  const needText = (what: string) => {
    if (!text) throw new PinpointError(`"pinpoint ${command}" needs ${what}, in quotes after the number.`);
    return text;
  };
  const done = (said: string) => print(`${said}\n`);

  switch (command) {
    case "pull": {
      if (number) {
        if (values.status || values.kind || values.page || values.file || values.mine) throw new PinpointError(`"pinpoint pull ${number}" pulls that one comment; leave out the filters, which choose among many.`);
        const one = await pullOne(await ctx(), needNumber());
        const folder = (path.relative(cwd, path.join(codeDir, FOLDER, one.number)) || path.join(FOLDER, one.number)).replace(/\\/g, "/");
        if (one.gitignore === "added") done(`Added .pinpoint/ to .gitignore: the folder holds pictures of the app.`);
        const pictures = one.pictures.length ? `, and its pictures ${one.pictures.join(" and ")}` : "";
        done(`${one.number} is in ${folder}/: brief.md, thread.md${pictures}.`);
        return 0;
      }
      const result = await pull(await ctx(), { status: values.status, kind: values.kind, page: values.page, file: values.file, mine: values.mine ? "true" : undefined });
      const where = path.relative(cwd, path.join(codeDir, FOLDER)) || FOLDER;
      if (result.gitignore === "added") done(`Added .pinpoint/ to .gitignore: the folder holds pictures of the app.`);
      done(`${result.fetched.length} new or changed, ${result.unchanged} unchanged; ${result.total} in ${where.replace(/\\/g, "/")}/. Start with index.md.`);
      return 0;
    }
    case "brief":
      print(await brief(await ctx(), needNumber()));
      return 0;
    case "claim":
    case "unclaim": {
      const c = await changeStatus(await ctx(), needNumber(), { action: command });
      done(command === "claim" ? `${c.number} is yours: in progress.` : `${c.number} is open again.`);
      return 0;
    }
    case "answer":
    case "wont-do": {
      const action = command === "answer" ? "answer" : "wont_do";
      const c = await changeStatus(await ctx(), needNumber(), { action, text: needText(command === "answer" ? "the answer" : "the reason") });
      done(`${c.number} is ${action === "answer" ? "answered" : "marked won't do"}.`);
      return 0;
    }
    case "reply": {
      const c = await reply(await ctx(), needNumber(), needText("the reply"));
      done(`Replied on ${c.number}.`);
      return 0;
    }
    case "fixed": {
      const { comment, uncommitted, outside } = await fixed(await ctx(), needNumber(), needText("what was changed"), values.commit ?? "HEAD");
      done(`${comment.number} is fixed in ${comment.fix_commit?.slice(0, 7)}.`);
      if (uncommitted) done(`Note: this folder has changes that are not committed, so they are not in that commit.`);
      if (outside.length) done(`Note: the commit also changed files the comment is not on; the fix note names them for a developer to check.`);
      return 0;
    }
    case "upload-build": {
      const { commit, changed, project, answer, placed } = await uploadBuild(codeDir, client);
      const sent = answer.missing.length;
      done(`Uploaded the build of ${commit.slice(0, 7)}${changed ? " (with changes not in that commit)" : ""} to ${project}: ${answer.files} files, ${sent} new piece${sent === 1 ? "" : "s"}, ${answer.files - sent > 0 ? `the rest already on the server` : "none already on the server"}.`);
      if (placed > 0) done(`${placed} comment${placed === 1 ? "" : "s"} made on it now ${placed === 1 ? "has its" : "have their"} places in the code.`);
      return 0;
    }
    case "deploy": {
      const environment = environmentOf(values.env);
      const { answer, previous, read, cut, partial } = await deploy(await ctx(), environment, values.commit ?? "HEAD");
      // Every line names the server, so a terminal pointing at an old one shows it at once (D-118).
      const at = `Pinpoint at ${client.server}:`;
      const short = answer.commit.slice(0, 7);
      const went =
        previous === answer.commit
          ? "it was already the live commit"
          : previous === null
            ? `the first deploy there; read the ${read} newest commit${read === 1 ? "" : "s"}`
            : `${read} commit${read === 1 ? "" : "s"} went out since ${previous.slice(0, 7)}`;
      done(`${at} recorded the deploy of ${short} to ${environment} (${went}).`);
      if (cut) done(`${at} only the newest ${MOST_COMMITS} commits were read for comment numbers.`);
      if (partial) done(`${at} this copy of the repository has only its newest commits, so fixes in older ones may be missed. Give the deploy the whole history (in GitHub Actions: fetch-depth: 0).`);
      for (const link of answer.links) done(`${at} ${link.words}`);
      done(answer.live.length === 0 ? `${at} no comments went live.` : `${at} live on ${environment} now: ${answer.live.join(", ")}.`);
      return 0;
    }
    case "agent-safety": {
      const { skill, settings, added } = await installAgentSafety(codeDir);
      done(`Wrote Pinpoint's safety skill in ${path.relative(codeDir, skill).replace(/\\/g, "/")}.`);
      done(added.length ? `Added ${added.length} rules to ${path.relative(codeDir, settings).replace(/\\/g, "/")}: ${added.join(", ")}.` : `${path.relative(codeDir, settings).replace(/\\/g, "/")} already has every rule.`);
      done(`Commit both, so everyone's agent gets them. On macOS, Linux or WSL2, also turn on Claude Code's sandbox with /sandbox.`);
      return 0;
    }
    case "hook":
      return hook(number, { codeDir, ctx, print: done, server: values.server ?? env.PINPOINT_SERVER ?? DEFAULT_SERVER, project: values.project ?? env.PINPOINT_PROJECT });
    default:
      throw new PinpointError(`There is no "pinpoint ${command}". Run "pinpoint --help" to see the commands.`);
  }
}

// `pinpoint hook install | remove | run` (12.4, D-113). The hook runs this file with this machine's
// node by their full paths, so it works from a shell whose PATH has no node.
async function hook(
  what: string | undefined,
  { codeDir, ctx, print, server, project }: { codeDir: string; ctx: () => Promise<Context>; print: (said: string) => void; server: string; project: string | undefined },
): Promise<number> {
  switch (what) {
    case "install": {
      const bin = fileURLToPath(new URL("../bin/pinpoint.mjs", import.meta.url));
      const named = await projectOf(codeDir, project);
      const { file, replaced } = await installHook({ codeDir, project: named, server, node: process.execPath, bin }, runGit);
      print(`${replaced ? "Renewed" : "Added"} Pinpoint's lines in ${file.replace(/\\/g, "/")}.`);
      print(`From now on, a commit whose message says "Fixes ${named.toUpperCase()}-12" links that commit as the fix of ${named.toUpperCase()}-12.`);
      print(`After a commit that changes files where comments wait for a fix, it lists them, as a reminder.`);
      print(`On a team server, commit from a terminal that has PINPOINT_KEY set, so the server knows who fixed it.`);
      return 0;
    }
    case "remove": {
      const { file, removed } = await removeHook(codeDir, await projectOf(codeDir, project), runGit);
      print(removed ? `Took Pinpoint's lines out of ${file.replace(/\\/g, "/")}.` : `There were no Pinpoint lines for this project in ${file.replace(/\\/g, "/")}.`);
      return 0;
    }
    case "run":
      // Never fails a commit: whatever happens, one line, and success.
      try {
        const { links, reminder } = await runHook(await ctx(), runGit);
        const at = `Pinpoint at ${server}:`;
        for (const link of links) print(`${at} ${link.words}`);
        if (reminder) {
          const [first, ...rest] = reminderLines(reminder);
          print(`${at} ${first}`);
          for (const line of rest) print(line);
        }
      } catch (error) {
        print(`Pinpoint at ${server} could not link this commit: ${(error as Error).message} The commit stands.`);
      }
      return 0;
    default:
      throw new PinpointError(`"pinpoint hook" needs install, remove or run.`);
  }
}

// Run from the command line: a plain message on a problem, never a stack trace.
export async function main(): Promise<void> {
  try {
    process.exitCode = await run(process.argv.slice(2));
  } catch (error) {
    const known = error instanceof PinpointError || (error as { code?: string }).code?.startsWith("ERR_PARSE_ARGS");
    process.stderr.write(`${known ? (error as Error).message : `Something went wrong: ${(error as Error).stack ?? String(error)}`}\n`);
    process.exitCode = 1;
  }
}
