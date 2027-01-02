import { firstLine, readCommitWords, type CommitLink } from "@pinpointjs/shared";
import type { Actor, ProjectRecord, Store } from "../store/store";
import type { CommitPlan, CommitState } from "./status-rules";

export type CommitRule = (state: CommitState, wantsFix: boolean) => CommitPlan;

export async function readCommits(store: Store, project: ProjectRecord, actor: Actor, commits: { commit: string; message: string }[], rule: CommitRule): Promise<{ links: CommitLink[]; live: string[] }> {
  const links: CommitLink[] = [];
  const live: string[] = [];
  for (const { commit, message } of commits) {
    const words = readCommitWords(message, project.key);
    const named = { commit, line: firstLine(message) };
    const short = commit.slice(0, 7);
    for (const [number, wantsFix] of [...words.fixes.map((n) => [n, true] as const), ...words.mentions.map((n) => [n, false] as const)]) {
      const ref = await store.findCommentRef(number);
      if (!ref || ref.projectKey !== project.key) {
        links.push({ commit, number, outcome: "not_found", words: `There is no ${number} on this project, so nothing changed.` });
        continue;
      }
      let note: string | null = null;
      const outcome = await store.linkCommit(ref.id, actor, named, (state) => {
        const plan = rule(state, wantsFix);
        if (plan.kind === "mention") note = plan.note;
        return plan;
      });
      const said =
        outcome === "fixed"
          ? `${number} is fixed in ${short}.`
          : outcome === "live"
            ? `${number} is fixed in ${short}, and already live where it was made.`
            : outcome === "already"
              ? `${number} already has ${short}; nothing changed.`
              : `${number}: mentioned in ${short}.${note ? ` ${note}` : ""}`;
      if (outcome === "live") live.push(number);
      links.push({ commit, number, outcome: outcome === "live" ? "fixed" : outcome, words: said });
    }
  }
  return { links, live };
}
