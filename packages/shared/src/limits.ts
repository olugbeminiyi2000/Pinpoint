export const WORDS_CONTEXT = 32;
export const PICTURE_MAX_BYTES = 5 * 1024 * 1024;
export const PICTURE_MAX_WIDTH = 1600;
export const PICTURE_MAX_HEIGHT = 10_000;
export const MAX_REQUESTS = 50;
export const MAX_ERRORS = 20;
export const MAX_STEPS = 30;
export const MAX_CONTEXT_KEYS = 20;
export const COMMENT_TITLE_MAX = 120;
export const COMMENT_TEXT_CEILING = 20_000;
export const DEFAULT_COMMENT_MAX_CHARS = 5000;
export const DEFAULT_COMMENTS_PER_DAY = 100;
export const DEFAULT_SPACE_LIMIT_BYTES = 1024 * 1024 * 1024;
export const DEFAULT_FIXED_PICTURES_KEEP_DAYS = null;
export const TAGGED_MOST = 10;

export const DEFAULT_EXTRAS_MOST = 5;
export const EXTRAS_CEILING = 20;
export const EXTRA_IMAGE_MAX_SIDE = 1600;
export const EXTRA_IMAGE_MAX_BYTES = 1024 * 1024;
export const LINK_MAX_CHARS = 2000;
export const LINK_LABEL_MAX = 120;
export const SPACE_WARNING_SHARE = 0.8;
export const COMMENTS_LEFT_SHOWN_FROM = 10;
export const PAGE_SIZE_DEFAULT = 25;
export const PAGE_SIZE_MAX = 100;
export const BUILD_INFO_ENV = "PINPOINT_BUILD_INFO";

export const OWNERS_MAX = 30;
export const OWNER_NAME_MAX = 100;

function nextDayStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}

export function dayRestartsAt(now: Date, locale?: string, timeZone?: string): string {
  const twelve = new Intl.DateTimeFormat(locale, { hour: "numeric", timeZone }).resolvedOptions().hour12 === true;
  return nextDayStart(now).toLocaleTimeString(locale, { hour: twelve ? "numeric" : "2-digit", minute: "2-digit", timeZone });
}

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
