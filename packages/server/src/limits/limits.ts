// The limits of design.md 9.5 (D-037, D-119) that are worked out when asked: how many comments a
// person may still send today, and removing whole-screen pictures of comments fixed long enough ago.
import type { PictureStorage } from "../pictures/picture-storage";
import type { ProjectRecord, Store } from "../store/store";

const HOUR_MS = 60 * 60 * 1000;

// The start of the UTC day `now` is in: the per-day count starts again then.
export function dayStart(now: number): Date {
  const day = new Date(now);
  day.setUTCHours(0, 0, 0, 0);
  return day;
}

// "in 5 hours", "in 1 hour", "in 40 minutes": how long until the count starts again.
export function untilTomorrow(now: number): string {
  const left = dayStart(now).getTime() + 24 * HOUR_MS - now;
  const hours = Math.floor(left / HOUR_MS);
  if (hours >= 1) return `in ${hours} hour${hours === 1 ? "" : "s"}`;
  const minutes = Math.max(1, Math.ceil(left / 60_000));
  return `in ${minutes} minute${minutes === 1 ? "" : "s"}`;
}

// How many more comments the person may send to the project today; null when it sets no limit.
export async function commentsLeftToday(store: Store, project: ProjectRecord, personId: string, now: number): Promise<number | null> {
  const most = project.limits.comments_per_day;
  if (most === null) return null;
  return Math.max(0, most - (await store.commentsSince(project.id, personId, dayStart(now))));
}

// Removes the whole-screen pictures whose project keeps them a number of days after the fix, once
// those days have passed; the comment's text and close-up stay. Answers how many were removed.
export async function removeExpiredPictures(store: Store, pictures: PictureStorage, now: number): Promise<number> {
  let removed = 0;
  for (const expired of await store.expiredScreens(new Date(now))) {
    await pictures.remove(expired.storageKey);
    await store.removePicture(expired.id);
    removed += 1;
  }
  return removed;
}
