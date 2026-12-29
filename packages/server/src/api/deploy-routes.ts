// Deploys and "live" (design.md 12.3, D-118, M3 step 8). After CI puts a commit on an environment
// (demo or production), `pinpoint deploy` tells the server:
//
// 1. CI asks where the environment stands (`GET /api/projects/:key/environments/:env`): the commit
//    live there now, and the fix commits of comments made there that are fixed and waiting.
// 2. CI works out with git which commits went out (previous..new) and which waiting fixes the new
//    commit holds, and sends them (`POST /api/projects/:key/environments/:env/deploys`).
// 3. The server records the deploy, reads the messages that went out (`Fixes SAMPLE-12` links the
//    fix: the code is shipped, D-118), and every fixed comment made on that environment whose fix
//    went out becomes live. A fix linked later whose commit is already out is live at once.
//
// Both need `report`, the CI role's one permission (11.1, 11.6).
import { deployReportSchema, deployedEnvironmentSchema, type DeployAnswer, type DeployedEnvironment, type EnvironmentState } from "@pinpointjs/shared";
import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { ProjectFrom, Router } from "../access/guard";
import { formatNumber } from "../comment/comment-number";
import { readCommits } from "../comment/read-commits";
import { planDeployCommit } from "../comment/status-rules";
import type { Actor, Store } from "../store/store";
import { describeIssue, refuse } from "./api-error";
import type { Env } from "./app-env";

// A thousand commits with their messages at most: 10 KB each is 10 MB.
const REPORT_LIMIT = 16 * 1024 * 1024;

export type DeployDeps = {
  route: Router<Env>;
  store: Store;
  byKey: { project: ProjectFrom<Env>; missing: (c: Context<Env>) => Response };
  actor: (c: Context<Env>) => Actor;
};

// The environment named in the address, or a refusal saying which there are.
function environmentOf(c: Context<Env>): DeployedEnvironment | Response {
  const name = c.req.param("env") ?? "";
  const parsed = deployedEnvironmentSchema.safeParse(name);
  if (parsed.success) return parsed.data;
  if (name === "local") return refuse(c, 400, "no_deploys", "local is a developer's own computer, so it has no deploys. Deploy to demo or production.");
  return refuse(c, 400, "no_environment", `There is no environment called "${name}". Deploy to demo or production.`);
}

export function deployRoutes({ route, store, byKey, actor }: DeployDeps): void {
  route.get("/api/projects/:key/environments/:env", { ...byKey, needs: "report" }, async (c) => {
    const environment = environmentOf(c);
    if (environment instanceof Response) return environment;
    const state = await store.environmentState(c.get("project").id, environment);
    const answer: EnvironmentState = {
      environment,
      live_commit: state.liveCommit,
      live_since: state.liveSince?.toISOString() ?? null,
      waiting_fixes: state.waitingFixes,
    };
    return c.json(answer);
  });

  route.post(
    "/api/projects/:key/environments/:env/deploys",
    { ...byKey, needs: "report" },
    bodyLimit({ maxSize: REPORT_LIMIT, onError: (c) => refuse(c, 413, "too_large", "The deploy report is larger than the server takes.") }),
    async (c) => {
      const environment = environmentOf(c);
      if (environment instanceof Response) return environment;
      let body: unknown;
      try {
        body = await c.req.json();
      } catch {
        body = undefined;
      }
      const parsed = deployReportSchema.safeParse(body);
      if (!parsed.success) return refuse(c, 400, "invalid", `The deploy was not recorded. ${describeIssue(parsed.error)}.`);
      const report = parsed.data;
      const project = c.get("project");
      const by = actor(c);
      // Recorded first, so a fix linked from a message below is live at once if it went out here.
      await store.recordDeploy(project.id, environment, { commit: report.commit, previous: report.previous, included: [...report.commits.map((x) => x.commit), ...report.contains] }, by);
      const { links, live: liveNow } = await readCommits(store, project, by, report.commits, (state, wantsFix) => planDeployCommit(state, wantsFix, environment));
      const live = new Set((await store.makeLive(project.id, environment)).map((n) => formatNumber(project.key, n)));
      for (const number of liveNow) live.add(number);
      const answer: DeployAnswer = { environment, commit: report.commit, links, live: [...live].sort((a, b) => Number(a.split("-").pop()) - Number(b.split("-").pop())) };
      return c.json(answer);
    },
  );
}
