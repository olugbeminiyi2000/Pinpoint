// The shared limits and fixed values, as plain constants with no zod: the loader and the widget
// run in the reviewer's browser and import these from "@pinpointjs/shared/limits", which keeps the
// schema library (about 440 KB) out of what the browser downloads. The schemas use the same values.

// 7.3: characters saved before and after picked words.
export const WORDS_CONTEXT = 32;
// 7.4: one picture's limits.
export const PICTURE_MAX_BYTES = 5 * 1024 * 1024;
export const PICTURE_MAX_WIDTH = 1600;
export const PICTURE_MAX_HEIGHT = 10_000;
// 7.1: what the loader's ring buffers keep.
export const MAX_REQUESTS = 50;
export const MAX_ERRORS = 20;
export const MAX_STEPS = 30;
// 5.4: values the host app may hand over with setContext.
export const MAX_CONTEXT_KEYS = 20;
// 6.5: the longest title a comment may have (D-061).
export const COMMENT_TITLE_MAX = 120;
// 9.5: the most text any project may allow in one comment.
export const COMMENT_TEXT_CEILING = 20_000;
// 9.5 (Q8, decided by the user in M3 step 9, D-119): a project's starting limits. Each is changed
// in the project's settings.
export const DEFAULT_COMMENT_MAX_CHARS = 5000;
export const DEFAULT_COMMENTS_PER_DAY = 100; // per reviewer per project, a UTC day
export const DEFAULT_SPACE_LIMIT_BYTES = 1024 * 1024 * 1024; // 1 GB
// Whole-screen pictures of fixed comments: kept as long as their comment unless a number of days is set.
export const DEFAULT_FIXED_PICTURES_KEEP_DAYS = null;
// Extras on a comment (D-108, D-156): links and small images added after it was made. A project
// allows this many on one comment, set from 0 to the ceiling by whoever holds `settings`.
// The most people one comment can name with @ as it is made (D-169).
export const TAGGED_MOST = 10;

export const DEFAULT_EXTRAS_MOST = 5;
export const EXTRAS_CEILING = 20;
// An extra image is shrunk in the browser to this long side and sent as WebP of at most this size.
export const EXTRA_IMAGE_MAX_SIDE = 1600;
export const EXTRA_IMAGE_MAX_BYTES = 1024 * 1024;
// A link's address and the words shown for it.
export const LINK_MAX_CHARS = 2000;
export const LINK_LABEL_MAX = 120;
// The share of the space at which those who manage the settings are told it is running out.
export const SPACE_WARNING_SHARE = 0.8;
// The widget says how many comments are left today from this many on.
export const COMMENTS_LEFT_SHOWN_FROM = 10;
// 9: list pages.
export const PAGE_SIZE_DEFAULT = 25;
export const PAGE_SIZE_MAX = 100;
// The environment variable withPinpoint writes the build information into.
export const BUILD_INFO_ENV = "PINPOINT_BUILD_INFO";

// React's owner chain on a comment (design.md 15): enough components to reach the page from a
// deep element, each name cut to a sensible length.
export const OWNERS_MAX = 30;
export const OWNER_NAME_MAX = 100;

// When the day's count starts again, said in the reader's own time (D-122): the count runs by the
// UTC day, so a person is told the moment that is where they are, never "midnight UTC".
// `locale` and `timeZone` are left out in a browser (its own are used) and given in tests.
function nextDayStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}

// "01:00" or "1:00 am": the time of day the count starts again.
export function dayRestartsAt(now: Date, locale?: string, timeZone?: string): string {
  // A 24-hour clock writes "01:00"; a 12-hour one "1:00 AM", never "01:00 AM".
  const twelve = new Intl.DateTimeFormat(locale, { hour: "numeric", timeZone }).resolvedOptions().hour12 === true;
  return nextDayStart(now).toLocaleTimeString(locale, { hour: twelve ? "numeric" : "2-digit", minute: "2-digit", timeZone });
}

// "tomorrow at 01:00", "today at 01:00" or "Friday 25 December at 01:00".
export function whenCommentsReturn(now: Date, locale?: string, timeZone?: string): string {
  const next = nextDayStart(now);
  const dayOf = (d: Date) => d.toLocaleDateString("en-CA", { timeZone });
  const day =
    dayOf(next) === dayOf(now)
      ? "today"
      : dayOf(next) === dayOf(new Date(now.getTime() + 24 * 60 * 60 * 1000))
        ? "tomorrow"
        : next.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long", timeZone });
  return `${day} at ${dayRestartsAt(now, locale, timeZone)}`;
}
