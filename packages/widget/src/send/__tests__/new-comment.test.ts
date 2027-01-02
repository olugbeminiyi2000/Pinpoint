// @vitest-environment jsdom
import type { PinpointHub } from "@pinpointjs/loader";
import { describe, expect, it } from "vitest";
import { newComment, type Picked } from "../new-comment";

const hub = { build: { environment: "demo", commit: null, changed: false }, context: () => ({}), requests: () => [], errors: () => [], steps: () => [] } as unknown as PinpointHub;
const picked = { element: document.createElement("button"), name: "Button: Refund", anchor: { selector: "button" }, box: { x: 0, y: 0, w: 1, h: 1 }, part: null } as unknown as Picked;
const make = (tagging?: { forPerson: string | null; tagged: string[] }) => newComment(hub, window, picked, "change", null, "  Move it  ", "id-1", tagging);

describe("a new comment's tagging", () => {
  it("ignores host attributes that resemble recorded steps on a standalone site", () => {
    const standalone = { ...hub, build: null, standalone: { environment: "production" as const }, steps: () => { throw new Error("no source markers"); } };
    const saved = newComment(standalone, window, picked, "change", null, "Move it", "id-1");
    expect(saved).toMatchObject({ environment: "production", steps: [], commit: null });
  });

  it("carries who it is for and who it tags", () => {
    expect(make({ forPerson: "p-dana", tagged: ["p-dele", "p-rita"] })).toMatchObject({ text: "Move it", for_person: "p-dana", tagged: ["p-dele", "p-rita"] });
  });

  it("leaves both out when there are none", () => {
    for (const made of [make(), make({ forPerson: null, tagged: [] })]) {
      expect("for_person" in made).toBe(false);
      expect("tagged" in made).toBe(false);
    }
  });
});
