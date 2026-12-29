// @vitest-environment jsdom
// The copy box (D-103), folded when long (D-167): a long text opens to its first lines with a
// button to read the rest; Copy always takes all of it; a short text, or a box not asked to fold,
// shows whole with no button.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CopyBox } from "../ui/copy-box";

afterEach(cleanup);

const lines = (n: number) => Array.from({ length: n }, (_, i) => `line ${i + 1}`).join("\n");
const fold = { more: "Read the whole brief", less: "Show less of the brief" };

describe("a copy box asked to fold", () => {
  it("opens a long text folded, opens and folds it again, and copies all of it either way", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<CopyBox label="Brief" text={lines(11)} fold={fold} />);
    const more = screen.getByRole("button", { name: "Read the whole brief" });
    const text = document.getElementById(more.getAttribute("aria-controls")!)!;
    expect(more.getAttribute("aria-expanded")).toBe("false");
    expect(text.className).toContain("copy-folded");
    fireEvent.click(screen.getByRole("button", { name: "Copy brief" }));
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith(lines(11)));
    fireEvent.click(more);
    const less = screen.getByRole("button", { name: "Show less of the brief" });
    expect(less.getAttribute("aria-expanded")).toBe("true");
    expect(text.className).not.toContain("copy-folded");
    fireEvent.click(less);
    expect(text.className).toContain("copy-folded");
  });

  it("shows a short text whole, with no button", () => {
    render(<CopyBox label="Brief" text={lines(10)} fold={fold} />);
    expect(screen.queryByRole("button", { name: "Read the whole brief" })).toBeNull();
    expect(document.querySelector(".copy-folded")).toBeNull();
  });

  it("never folds a box not asked to", () => {
    render(<CopyBox label="Command" text={lines(30)} />);
    expect(screen.queryByRole("button", { name: /Read the whole/ })).toBeNull();
    expect(document.querySelector(".copy-folded")).toBeNull();
  });
});
