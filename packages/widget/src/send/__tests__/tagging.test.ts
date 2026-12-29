// Tagging with @ in the new-comment box (D-169): when an @ counts as a tag being typed, who it fits,
// how the name goes in, and who is still named at sending.
import { describe, expect, it } from "vitest";
import { fitting, putTag, taggedIn, typingTag } from "../tagging";

const PEOPLE = [
  { id: "p-dana", name: "Dana Developer" },
  { id: "p-dele", name: "Dele Okafor" },
  { id: "p-rita", name: "Rita Reviewer" },
];

describe("tagging with @", () => {
  it("finds an @ being typed at the start of the words or after a space, names with spaces too", () => {
    expect(typingTag("@", 1)).toEqual({ start: 0, query: "" });
    expect(typingTag("Ask @da", 7)).toEqual({ start: 4, query: "da" });
    expect(typingTag("Ask @Dana De", 12)).toEqual({ start: 4, query: "Dana De" });
    // The caret decides: typing earlier in the words is not a tag.
    expect(typingTag("Ask @da about it", 3)).toBeNull();
  });

  it("does not take an email address, a new line, two spaces or a long run for a tag", () => {
    expect(typingTag("mail dana@shop", 14)).toBeNull();
    expect(typingTag("@da\nna", 6)).toBeNull();
    expect(typingTag("@Dana  x", 8)).toBeNull();
    expect(typingTag(`@${"a".repeat(41)}`, 42)).toBeNull();
    expect(typingTag("no tag here", 11)).toBeNull();
  });

  it("offers the people any word of whose name starts with what was typed, at most six", () => {
    expect(fitting(PEOPLE, "d").map((p) => p.id)).toEqual(["p-dana", "p-dele"]);
    expect(fitting(PEOPLE, "OKA").map((p) => p.id)).toEqual(["p-dele"]);
    expect(fitting(PEOPLE, "dana dev").map((p) => p.id)).toEqual(["p-dana"]);
    expect(fitting(PEOPLE, "")).toHaveLength(3);
    expect(fitting(PEOPLE, "zed")).toEqual([]);
    const many = Array.from({ length: 9 }, (_, n) => ({ id: `p${n}`, name: `Ade ${n}` }));
    expect(fitting(many, "ade")).toHaveLength(6);
  });

  it("puts the chosen name in place of what was typed, the caret after it", () => {
    expect(putTag("Ask @da about it", { start: 4 }, 7, "Dana Developer")).toEqual({ text: "Ask @Dana Developer  about it", caret: 20 });
    expect(putTag("@", { start: 0 }, 1, "Rita Reviewer")).toEqual({ text: "@Rita Reviewer ", caret: 15 });
  });

  it("counts as tagged only those still named in the words, once however often they are named", () => {
    expect(taggedIn("@Dana Developer and @Dana Developer, see @Rita Reviewer", PEOPLE)).toEqual(["p-dana", "p-rita"]);
    expect(taggedIn("Dana Developer without the @", PEOPLE)).toEqual([]);
  });
});
