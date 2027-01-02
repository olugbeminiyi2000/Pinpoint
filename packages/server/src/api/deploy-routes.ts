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

const REPORT_LIMIT = 16 * 1024 * 1024;

export type DeployDeps = {
  route: Router<Env>;
  store: Store;
  byKey: { project: ProjectFrom<Env>; missing: (c: Context<Env>) => Response };
  actor: (c: Context<Env>) => Actor;
};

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
      await store.recordDeploy(project.id, environment, { commit: report.commit, previous: report.previous, included: [...report.commits.map((x) => x.commit), ...report.contains] }, by);
      const { links, live: liveNow } = await readCommits(store, project, by, report.commits, (state, wantsFix) => planDeployCommit(state, wantsFix, environment));
      const live = new Set((await store.makeLive(project.id, environment)).map((n) => formatNumber(project.key, n)));
      for (const number of liveNow) live.add(number);
      const answer: DeployAnswer = { environment, commit: report.commit, links, live: [...live].sort((a, b) => Number(a.split("-").pop()) - Number(b.split("-").pop())) };
      return c.json(answer);
    },
  );
}
