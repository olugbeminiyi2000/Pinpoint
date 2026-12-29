// When the day's comments come back, said in the reader's own time (9.5, D-122).
import { describe, expect, it } from "vitest";
import { dayRestartsAt, whenCommentsReturn } from "../limits";

describe("when comments come back", () => {
  it("says the moment the UTC day ends, in the reader's own time zone", () => {
    // 23 Dec 2026, 20:00 UTC.
    const evening = new Date(Date.UTC(2026, 11, 23, 20, 0));
    expect(whenCommentsReturn(evening, "en-GB", "Africa/Lagos")).toBe("tomorrow at 01:00");
    expect(whenCommentsReturn(evening, "en-GB", "UTC")).toBe("tomorrow at 00:00");
    // Already the 24th in Tokyo (05:00); the count starts again there at 09:00 the same day.
    expect(whenCommentsReturn(evening, "en-GB", "Asia/Tokyo")).toBe("today at 09:00");
    expect(dayRestartsAt(evening, "en-GB", "Africa/Lagos")).toBe("01:00");
    // A 12-hour clock, as in the United States: no leading zero.
    expect(dayRestartsAt(evening, "en-US", "Africa/Lagos").replace(/\s/g, " ")).toBe("1:00 AM");
  });

  it("is today or tomorrow there, far east or far west", () => {
    // 23 Dec, 23:30 UTC is 13:30 on the 23rd in Honolulu; the next UTC day starts at 14:00 there,
    // the same day. Just after midnight UTC it is still the 23rd there, and the count starts again
    // on the 24th at 14:00: tomorrow.
    const late = new Date(Date.UTC(2026, 11, 23, 23, 30));
    expect(whenCommentsReturn(late, "en-GB", "Pacific/Honolulu")).toBe("today at 14:00");
    const justAfter = new Date(Date.UTC(2026, 11, 24, 0, 30));
    expect(whenCommentsReturn(justAfter, "en-GB", "Pacific/Honolulu")).toBe("tomorrow at 14:00");
    // Kiritimati is 14 hours ahead: at 10:30 UTC on the 23rd it is 00:30 on the 24th there, and the
    // count starts again at 14:00 that day.
    const morning = new Date(Date.UTC(2026, 11, 23, 10, 30));
    expect(whenCommentsReturn(morning, "en-GB", "Pacific/Kiritimati")).toBe("today at 14:00");
  });
});
