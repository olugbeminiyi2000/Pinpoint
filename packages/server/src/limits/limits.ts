import type { PictureStorage } from "../pictures/picture-storage";
import type { ProjectRecord, Store } from "../store/store";

const HOUR_MS = 60 * 60 * 1000;

export function dayStart(now: number): Date {
  const day = new Date(now);
  day.setUTCHours(0, 0, 0, 0);
  return day;
}

export function untilTomorrow(now: number): string {
  const left = dayStart(now).getTime() + 24 * HOUR_MS - now;
  const hours = Math.floor(left / HOUR_MS);
  if (hours >= 1) return `in ${hours} hour${hours === 1 ? "" : "s"}`;
  const minutes = Math.max(1, Math.ceil(left / 60_000));
  return `in ${minutes} minute${minutes === 1 ? "" : "s"}`;
}

export async function commentsLeftToday(store: Store, project: ProjectRecord, personId: string, now: number): Promise<number | null> {
  const most = project.limits.comments_per_day;
  if (most === null) return null;
  return Math.max(0, most - (await store.commentsSince(project.id, personId, dayStart(now))));
}

export async function removeExpiredPictures(store: Store, pictures: PictureStorage, now: number): Promise<number> {
  let removed = 0;
  for (const expired of await store.expiredScreens(new Date(now))) {
    await pictures.remove(expired.storageKey);
    await store.removePicture(expired.id);
    removed += 1;
  }
  return removed;
}
