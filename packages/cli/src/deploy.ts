// `pinpoint deploy --env demo` (design.md 12.3, D-118, M3 step 8): run by CI in the app's folder
// right after the app is put on an environment, with a CI key (PINPOINT_KEY).
//
// 1. Asks the server where the environment stands: its live commit and the fix commits waiting.
// 2. Lists with git the commits that went out: previous..new, or, on the first deploy (or when the
//    previous commit is not behind the new one, as after a rollback), the newest 1000.
// 3. Checks which waiting fixes the new commit holds (`git merge-base --is-ancestor`), so a fix
//    made long before still goes live.
// 4. Sends it all; the server answers which comments a message fixed and which are now live.
// A copy of the repository holding only its newest commits (CI's usual quick download) cannot show
// what went out, so the result says so, for the command to warn (D-120).
import { deployedEnvironmentSchema, type DeployAnswer, type DeployedEnvironment } from "@pinpointjs/shared";
import { runGit, type Git } from "@pinpointjs/line-map";
import { PinpointError, type ApiClient } from "./api-client";
import { fullCommit } from "./commands";

export const MOST_COMMITS = 1000;
const MESSAGE_MOST = 10_000;

export type DeployResult = {
  answer: DeployAnswer;
  previous: string | null;
  // How many commits were read, and whether there were more than that.
  read: number;
  cut: boolean;
  // The copy holds only part of the history, so commits that went out may have been missed.
  partial: boolean;
};

export function environmentOf(given: string | undefined): DeployedEnvironment {
  if (given === "local") throw new PinpointError("local is your own computer, so it has no deploys. Use --env demo or --env production.");
  const parsed = deployedEnvironmentSchema.safeParse(given);
  if (!parsed.success) throw new PinpointError(`"pinpoint deploy" needs the environment the app was put on: --env demo or --env production.`);
  return parsed.data;
}

export async function deploy(
  ctx: { codeDir: string; project: string; client: ApiClient },
  environment: DeployedEnvironment,
  given = "HEAD",
  git: Git = runGit,
): Promise<DeployResult> {
  const commit = await fullCommit(ctx.codeDir, given, git);
  const state = await ctx.client.environmentState(ctx.project, environment);
  const previous = state.live_commit;
  // `--is-ancestor` answers by its exit code: "" when it is, null when not (or unknown here).
  const behind = async (older: string) => (await git(ctx.codeDir, ["merge-base", "--is-ancestor", older, commit])) !== null;
  const since = previous !== null && previous !== commit && (await behind(previous)) ? `${previous}..${commit}` : commit;
  const out = previous === commit ? "" : await git(ctx.codeDir, ["log", `-n${MOST_COMMITS + 1}`, "--format=%H%x00%B%x1e", since]);
  if (out === null) throw new PinpointError("Could not read the commits that went out from git.");
  const all = out
    .split("\x1e")
    .map((record) => record.replace(/^\s+/, ""))
    .filter((record) => record.includes("\0"))
    .map((record) => {
      const zero = record.indexOf("\0");
      return { commit: record.slice(0, zero).trim(), message: record.slice(zero + 1).trim().slice(0, MESSAGE_MOST) };
    });
  const commits = all.slice(0, MOST_COMMITS);
  const contains: string[] = [];
  for (const fix of state.waiting_fixes) if (fix === commit || (await behind(fix))) contains.push(fix);
  const answer = await ctx.client.reportDeploy(ctx.project, environment, { commit, previous, commits, contains });
  const partial = (await git(ctx.codeDir, ["rev-parse", "--is-shallow-repository"]))?.trim() === "true";
  return { answer, previous, read: commits.length, cut: all.length > MOST_COMMITS, partial };
}
