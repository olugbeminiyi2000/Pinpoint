import { deployedEnvironmentSchema, type DeployAnswer, type DeployedEnvironment } from "@pinpointjs/shared";
import { runGit, type Git } from "@pinpointjs/line-map";
import { PinpointError, type ApiClient } from "./api-client";
import { fullCommit } from "./commands";

export const MOST_COMMITS = 1000;
const MESSAGE_MOST = 10_000;

export type DeployResult = {
  answer: DeployAnswer;
  previous: string | null;
  read: number;
  cut: boolean;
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
