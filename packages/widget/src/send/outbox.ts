import type { Comment, NewComment } from "@pinpointjs/shared";
import type { Picture } from "../picture/take-pictures";
import { SendError, type ApiClient, type NewExtra } from "./api-client";

export const RETRY_DELAYS_MS = [1000, 3000, 10_000, 30_000, 60_000];
export const PICTURE_TRIES = 3;

export type Sending =
  | { state: "sending"; tries: number; problem: string | null; signedOut?: boolean }
  | { state: "sent"; number: string; missingPictures: number; screenLeftOut: boolean; missingExtras: number }
  | { state: "refused"; problem: string };

export type OutboxItem = { comment: NewComment | Promise<NewComment>; pictures: Promise<Picture[]>; expectedPictures?: number; extras?: NewExtra[] };

export type Outbox = {
  send(item: OutboxItem, onChange: (status: Sending) => void): void;
  waiting(): number;
};

export function makeOutbox(api: Pick<ApiClient, "createComment" | "uploadPicture" | "addExtra">, wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)), win: Window | null = typeof window === "undefined" ? null : window): Outbox {
  let waiting = 0;
  const beforeUnload = (event: BeforeUnloadEvent) => {
    event.preventDefault();
  };

  async function tryUntilDone<T>(work: () => Promise<T>, onProblem: (tries: number, problem: string, signedOut: boolean) => void, maxTries = Infinity): Promise<T> {
    for (let tries = 1; ; tries++) {
      try {
        return await work();
      } catch (error) {
        if (!(error instanceof SendError) || !error.retry || tries >= maxTries) throw error;
        onProblem(tries, error.message, error.signedOut);
        await wait(RETRY_DELAYS_MS[Math.min(tries - 1, RETRY_DELAYS_MS.length - 1)]!);
      }
    }
  }

  async function deliver(item: OutboxItem, onChange: (status: Sending) => void) {
    onChange({ state: "sending", tries: 1, problem: null });
    let comment: Comment;
    try {
      const made = await item.comment;
      comment = await tryUntilDone(
        () => api.createComment(made),
        (tries, problem, signedOut) => onChange({ state: "sending", tries: tries + 1, problem, ...(signedOut ? { signedOut } : {}) }),
      );
    } catch (error) {
      onChange({ state: "refused", problem: error instanceof Error ? error.message : "The comment was not sent." });
      return;
    }
    let missing = 0;
    let screenLeftOut = false;
    const pictures = await item.pictures.catch(() => [] as Picture[]);
    missing += Math.max(0, (item.expectedPictures ?? pictures.length) - pictures.length);
    for (const picture of pictures) {
      try {
        await tryUntilDone(() => api.uploadPicture(comment.number, picture), () => {}, PICTURE_TRIES);
      } catch (error) {
        if (error instanceof SendError && error.code === "no_space") screenLeftOut = true;
        else missing++;
      }
    }
    let missingExtras = 0;
    for (const extra of item.extras ?? []) {
      try {
        await tryUntilDone(() => api.addExtra(comment.number, extra), () => {}, PICTURE_TRIES);
      } catch {
        missingExtras++;
      }
    }
    onChange({ state: "sent", number: comment.number, missingPictures: missing, screenLeftOut, missingExtras });
  }

  return {
    send(item, onChange) {
      waiting++;
      if (waiting === 1) win?.addEventListener("beforeunload", beforeUnload);
      void deliver(item, onChange).finally(() => {
        waiting--;
        if (waiting === 0) win?.removeEventListener("beforeunload", beforeUnload);
      });
    },
    waiting: () => waiting,
  };
}
