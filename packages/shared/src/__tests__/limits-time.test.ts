import { describe, expect, it } from "vitest";
import { dayRestartsAt, whenCommentsReturn } from "../limits";

describe("when comments come back", () => {
  it("says the moment the UTC day ends, in the reader's own time zone", () => {
    const evening = new Date(Date.UTC(2026, 11, 23, 20, 0));
    expect(whenCommentsReturn(evening, "en-GB", "Africa/Lagos")).toBe("tomorrow at 01:00");
    expect(whenCommentsReturn(evening, "en-GB", "UTC")).toBe("tomorrow at 00:00");
    expect(whenCommentsReturn(evening, "en-GB", "Asia/Tokyo")).toBe("today at 09:00");
    expect(dayRestartsAt(evening, "en-GB", "Africa/Lagos")).toBe("01:00");
    expect(dayRestartsAt(evening, "en-US", "Africa/Lagos").replace(/\s/g, " ")).toBe("1:00 AM");
  });

  it("is today or tomorrow there, far east or far west", () => {
    const late = new Date(Date.UTC(2026, 11, 23, 23, 30));
    expect(whenCommentsReturn(late, "en-GB", "Pacific/Honolulu")).toBe("today at 14:00");
    const justAfter = new Date(Date.UTC(2026, 11, 24, 0, 30));
    expect(whenCommentsReturn(justAfter, "en-GB", "Pacific/Honolulu")).toBe("tomorrow at 14:00");
    const morning = new Date(Date.UTC(2026, 11, 23, 10, 30));
    expect(whenCommentsReturn(morning, "en-GB", "Pacific/Kiritimati")).toBe("today at 14:00");
  });
});
