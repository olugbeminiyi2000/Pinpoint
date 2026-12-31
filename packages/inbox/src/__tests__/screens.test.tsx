// @vitest-environment jsdom
// The inbox's screens on their own (D-093): forms checked with the server's words, the password's
// show and hide, a used reset link, and the home screen while loading, empty and failed.
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ResetScreen } from "../account/reset-screen";
import { SetupScreen } from "../account/setup-screen";
import { SignInScreen } from "../account/sign-in-screen";
import { HomeScreen } from "../home/home-screen";
import { withPinpoint } from "../home/open-app";
import { layoutFor, timeAgo } from "../home/project-facts";
import { waitWords } from "../lib/use-failure";
import { initials } from "../home/app-shell";
import { HintProvider } from "../ui/hint";
import { ADA, fakeServer, projectCard, refusal } from "./fake-server";

const TOKEN = "a".repeat(43);

function show(node: React.ReactNode) {
  return render(<HintProvider>{node}</HintProvider>);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("too many wrong tries", () => {
  it("counts the wait down on screen, keeps the form from being sent, then lets it be sent again", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    try {
      const server = fakeServer({
        "POST /api/auth/sign-in": { ...(refusal(429, "slowed", "Too many wrong tries. Wait 3 seconds, then try again.") as object), headers: { "Retry-After": "3" } },
      });
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      show(<SignInScreen onSignedIn={() => {}} />);
      await user.type(screen.getByLabelText("Email"), "ada@example.com");
      await user.type(screen.getByLabelText("Password", { selector: "input" }), "not the password");
      await user.click(screen.getByRole("button", { name: "Sign in" }));
      const alert = await screen.findByRole("alert");
      const shown = () => alert.querySelector(".failure-wait")?.textContent;
      expect(shown()).toBe("3 seconds");
      expect(screen.getByRole("button", { name: "Sign in" }).hasAttribute("disabled")).toBe(true);
      // A screen reader hears the wait once; the number it reads does not change.
      expect(alert.querySelector(".visually-hidden")?.textContent).toBe("3 seconds");
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(shown()).toBe("2 seconds");
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(shown()).toBe("1 second");
      expect(alert.querySelector(".visually-hidden")?.textContent).toBe("3 seconds");
      // Enter while waiting sends nothing: the switched-off button stops the form being sent.
      await user.type(screen.getByLabelText("Password", { selector: "input" }), "{Enter}");
      expect(server.calls.filter((c) => c.path === "/api/auth/sign-in")).toHaveLength(1);
      await act(() => vi.advanceTimersByTimeAsync(1100));
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.getByRole("button", { name: "Sign in" }).hasAttribute("disabled")).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("says a long wait in minutes and seconds", () => {
    expect(waitWords(1)).toBe("1 second");
    expect(waitWords(59)).toBe("59 seconds");
    expect(waitWords(60)).toBe("1 minute");
    expect(waitWords(125)).toBe("2 minutes 5 seconds");
    expect(waitWords(900)).toBe("15 minutes");
  });
});

describe("the sign-in form", () => {
  it("says what is missing, in the server's words, and sends nothing", async () => {
    const server = fakeServer({});
    show(<SignInScreen onSignedIn={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByText("Write your email address.")).toBeTruthy();
    expect(screen.getByText("Write your password.")).toBeTruthy();
    // The keyboard is taken to the first thing to fix.
    expect(document.activeElement).toBe(screen.getByLabelText("Email"));
    expect(screen.getByLabelText("Email").getAttribute("aria-invalid")).toBe("true");
    expect(server.calls).toHaveLength(0);
  });

  it("checks a field once it is left, then again as it is typed in", async () => {
    fakeServer({});
    show(<SignInScreen onSignedIn={() => {}} />);
    const email = screen.getByLabelText("Email");
    await userEvent.type(email, "ada@");
    expect(screen.queryByText(/like ada@example.com/)).toBeNull(); // not while first typing
    await userEvent.tab();
    expect(screen.getByText("Write an email address, like ada@example.com.")).toBeTruthy();
    await userEvent.type(email, "example.com");
    expect(screen.queryByText(/like ada@example.com/)).toBeNull();
  });

  it("shows the password on request, and hides it again", async () => {
    fakeServer({});
    show(<SignInScreen onSignedIn={() => {}} />);
    const box = screen.getByLabelText("Password") as HTMLInputElement;
    expect(box.type).toBe("password");
    await userEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(box.type).toBe("text");
    expect(screen.getByRole("button", { name: "Hide password" }).getAttribute("aria-pressed")).toBe("true");
    await userEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(box.type).toBe("password");
  });

  it("is busy while the server answers, and cannot be sent twice", async () => {
    let answer: (value: Response) => void = () => {};
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((resolve) => (answer = resolve))));
    const signedIn = vi.fn();
    show(<SignInScreen onSignedIn={signedIn} />);
    await userEvent.type(screen.getByLabelText("Email"), "ada@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "correct horse battery");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    const busy = screen.getByRole("button", { name: "Signing in…" }) as HTMLButtonElement;
    expect(busy.disabled).toBe(true);
    answer(new Response(JSON.stringify(ADA), { status: 200 }));
    await waitFor(() => expect(signedIn).toHaveBeenCalledWith(ADA));
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("the setup form", () => {
  it("asks for a long enough password before sending, then sends the code and who they are", async () => {
    const server = fakeServer({ "POST /api/auth/setup": { status: 201, body: ADA } });
    const signedIn = vi.fn();
    show(<SetupScreen onSignedIn={signedIn} />);
    await userEvent.type(screen.getByLabelText("Setup code"), "abcd-efgh-jkmn");
    await userEvent.type(screen.getByLabelText("Your name"), "Ada Lovelace");
    await userEvent.type(screen.getByLabelText("Email"), "ada@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "short");
    await userEvent.click(screen.getByRole("button", { name: "Set up and sign in" }));
    expect(screen.getByText("Use at least 12 characters.")).toBeTruthy();
    expect(server.calls).toHaveLength(0);
    await userEvent.type(screen.getByLabelText("Password"), " but longer now");
    await userEvent.click(screen.getByRole("button", { name: "Set up and sign in" }));
    await waitFor(() => expect(signedIn).toHaveBeenCalledWith(ADA));
    expect(server.calls[0]?.body).toEqual({ code: "abcd-efgh-jkmn", name: "Ada Lovelace", email: "ada@example.com", password: "short but longer now" });
  });

  it("shows the server's words for a wrong code", async () => {
    fakeServer({ "POST /api/auth/setup": refusal(400, "wrong_code", "That setup code is not the one in the server's log.") });
    show(<SetupScreen onSignedIn={() => {}} />);
    await userEvent.type(screen.getByLabelText("Setup code"), "AAAA-BBBB-CCCC");
    await userEvent.type(screen.getByLabelText("Your name"), "Ada");
    await userEvent.type(screen.getByLabelText("Email"), "ada@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "correct horse battery");
    await userEvent.click(screen.getByRole("button", { name: "Set up and sign in" }));
    expect((await screen.findByRole("alert")).textContent).toBe("That setup code is not the one in the server's log.");
  });
});

describe("choosing a new password", () => {
  it("says whose password it sets, then sets it", async () => {
    const server = fakeServer({
      [`GET /api/auth/reset/${TOKEN}`]: { body: { name: "Grace Hopper", email: "grace@example.com" } },
      [`POST /api/auth/reset/${TOKEN}`]: { body: { ...ADA, name: "Grace Hopper" } },
    });
    const signedIn = vi.fn();
    show(<ResetScreen token={TOKEN} onSignedIn={signedIn} />);
    expect(await screen.findByText("Grace Hopper")).toBeTruthy();
    await userEvent.type(screen.getByLabelText("New password"), "a brand new password");
    await userEvent.click(screen.getByRole("button", { name: "Save and sign in" }));
    await waitFor(() => expect(signedIn).toHaveBeenCalled());
    expect(server.calls.at(-1)).toEqual({ method: "POST", path: `/api/auth/reset/${TOKEN}`, body: { password: "a brand new password" } });
  });

  it("says at once when the link is used up, and offers sign-in", async () => {
    fakeServer({ [`GET /api/auth/reset/${TOKEN}`]: refusal(404, "link_used", "This link has been used or has expired. Ask whoever runs the server for a new one.") });
    show(<ResetScreen token={TOKEN} onSignedIn={() => {}} />);
    expect(await screen.findByRole("heading", { name: "This link cannot be used" })).toBeTruthy();
    expect(screen.getByText(/has been used or has expired/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Go to sign-in" }).getAttribute("href")).toBe("/inbox/sign-in");
    expect(screen.queryByLabelText("New password")).toBeNull();
  });
});

describe("the home screen", () => {
  it("shows the shape of the cards while loading", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    show(<HomeScreen local={false} owner />);
    expect(screen.getByRole("list", { name: "Loading the projects" }).getAttribute("aria-busy")).toBe("true");
  });

  it("explains an empty server", async () => {
    fakeServer({ "GET /api/projects": { body: { sole_owner: false, items: [] } } });
    show(<HomeScreen local={false} owner />);
    expect(await screen.findByRole("heading", { name: "No projects yet" })).toBeTruthy();
    // The welcome fills the space with the steps that get a project going.
    expect(screen.getAllByRole("listitem").map((item) => item.querySelector("b")?.textContent)).toEqual([
      "Add the project to this server",
      "Put Pinpoint's loader in the app",
      "Open the app and leave a comment",
    ]);
  });

  it("explains a failed read and tries again", async () => {
    let first = true;
    fakeServer({
      "GET /api/projects": () => {
        if (first) {
          first = false;
          return refusal(500, "server_error", "Something went wrong on the Pinpoint server.");
        }
        return { body: { sole_owner: false, items: [projectCard("sample", "Fernleaf Goods", { waiting: 1 })] } };
      },
    });
    show(<HomeScreen local={false} owner />);
    expect(await screen.findByRole("heading", { name: "The projects could not be read" })).toBeTruthy();
    expect(screen.getByText("Something went wrong on the Pinpoint server.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("1 comment")).toBeTruthy();
  });
});

describe("the home screen's layouts (D-099): the fewer projects, the bigger each one", () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => projectCard(`app${String(i + 1).padStart(2, "0")}`, `App ${String(i + 1).padStart(2, "0")}`, { waiting: i % 4, done: 2 }));

  it("one to three: big cards, each with where every comment stands and a button to its comments", async () => {
    const server = fakeServer({
      "GET /api/projects": { body: { sole_owner: false, items: [projectCard("sample", "Fernleaf Goods", { waiting: 5, in_progress: 2, fixed: 1 }, "2026-12-20T10:00:00.000Z"), projectCard("shop", "Corner Shop")] } },
      "GET /api/projects/sample/comments?status=open,reopened&limit=3": {
        body: {
          items: [
            { number: "SAMPLE-14", kind: "bug", title: "Total is wrong after a refund", text: "The total stays the same.", plain_name: "Sales chart", created_at: "2026-12-20T10:00:00.000Z", author: { name: "Ada Lovelace" }, status: "open" },
            { number: "SAMPLE-13", kind: "change", title: null, text: "Make this bar our blue.", plain_name: "Bar", created_at: "2026-12-19T10:00:00.000Z", author: { name: "Grace Hopper" }, status: "open" },
          ],
          next_cursor: null,
        },
      },
    });
    show(<HomeScreen local={false} owner />);
    const card = (await screen.findByRole("heading", { name: "Fernleaf Goods" })).closest("li")!;
    expect(card.className).toBe("feature-card");
    expect(card.querySelector(".feature-number")?.textContent).toBe("5");
    expect([...card.querySelectorAll(".standing-key li")].map((item) => item.textContent)).toEqual(["5 waiting", "2 being worked on", "1 fixed", "0 done"]);
    expect(card.textContent).toContain("8 comments");
    expect(screen.getAllByRole("link", { name: "Open comments" }).map((link) => link.getAttribute("href"))).toEqual(["/inbox/projects/sample/comments", "/inbox/projects/shop/comments"]);
    // The room a big card has shows the newest comments waiting, each opening its saved page; a title
    // when there is one, else the comment's words.
    const newest = await within(card).findAllByRole("link", { name: /on (Sales chart|Bar)/ });
    expect(newest.map((link) => link.getAttribute("href"))).toEqual(["/inbox/projects/sample/comments?c=SAMPLE-14", "/inbox/projects/sample/comments?c=SAMPLE-13"]);
    expect(newest.map((link) => link.querySelector(".recent-text")?.textContent)).toEqual(["Total is wrong after a refund", "Make this bar our blue."]);
    // Kept fresh like the rest of the page (D-181): coming back to the window reads them again.
    const newestReads = () => server.calls.filter((call) => call.path.startsWith("/api/projects/sample/comments?status=open")).length;
    const before = newestReads();
    const shown = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    // A long wait: on a busy computer the read can come after waitFor's usual second.
    await waitFor(() => expect(newestReads()).toBe(before + 1), { timeout: 10_000 });
    shown.mockRestore();
    // A project with no comments says so, rather than a bar of zeros, and asks the server nothing.
    const empty = screen.getByRole("heading", { name: "Corner Shop" }).closest("li")!;
    expect(empty.textContent).toContain("No comments yet");
    expect(empty.querySelector(".standing-key")).toBeNull();
    expect(server.calls.some((call) => call.path.startsWith("/api/projects/shop/comments"))).toBe(false);
    // Each card opens its app with Pinpoint on, in a new tab (D-111).
    const app = within(card).getByRole("link", { name: "Open Fernleaf Goods with Pinpoint on" });
    expect(app.getAttribute("href")).toBe("http://localhost:3461/?pp=1");
    expect(app.getAttribute("target")).toBe("_blank");
    expect(app.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("says on each card how many wait on the person, and a big card links straight to them (D-175)", async () => {
    const items = [projectCard("sample", "Fernleaf Goods", { waiting: 1, in_progress: 1, for_me: 2 }), projectCard("shop", "Corner Shop", { waiting: 1 })];
    fakeServer({ "GET /api/projects": { body: { sole_owner: false, items } } });
    const big = show(<HomeScreen local={false} owner />);
    const card = (await screen.findByRole("heading", { name: "Fernleaf Goods" })).closest("li")!;
    // Said once: in its banner, not again beside the name.
    expect(card.querySelector(".for-you-tag")).toBeNull();
    const link = within(card).getByRole("link", { name: /2 comments wait on you/ });
    expect(link.getAttribute("href")).toBe("/inbox/projects/sample/comments?for=me");
    const other = screen.getByRole("heading", { name: "Corner Shop" }).closest("li")!;
    expect(other.querySelector(".for-you-tag")).toBeNull();
    expect(within(other).queryByRole("link", { name: /wait on you/ })).toBeNull();
    big.unmount();
    // A compact card says the count too.
    fakeServer({ "GET /api/projects": { body: { sole_owner: false, items: [...items, ...many(3)] } } });
    show(<HomeScreen local={false} owner />);
    const compact = (await screen.findAllByRole("link", { name: /: open comments$/ }))[0]!;
    expect(compact.querySelector(".for-you-tag")?.textContent).toBe("2 for you");
  });

  it("says the person's role on each project in team mode, and none in local mode (D-102)", async () => {
    const items = [projectCard("sample", "Fernleaf Goods", { waiting: 1 }, null, "Reviewer"), projectCard("shop", "Corner Shop", {}, null, "Developer")];
    fakeServer({ "GET /api/projects": { body: { sole_owner: false, items } } });
    const team = show(<HomeScreen local={false} owner />);
    const card = (await screen.findByRole("heading", { name: "Fernleaf Goods" })).closest("li")!;
    expect(card.querySelector(".role-tag")?.textContent).toBe("Reviewer");
    expect(screen.getByRole("heading", { name: "Corner Shop" }).closest("li")!.querySelector(".role-tag")?.textContent).toBe("Developer");
    team.unmount();
    fakeServer({ "GET /api/projects": { body: { sole_owner: false, items } } });
    show(<HomeScreen local owner />);
    await screen.findByRole("heading", { name: "Fernleaf Goods" });
    expect(document.querySelector(".role-tag")).toBeNull();
  });

  it("four to twelve: a compact grid where each whole card opens the project", async () => {
    fakeServer({ "GET /api/projects": { body: { sole_owner: false, items: many(6) } } });
    show(<HomeScreen local={false} owner />);
    const links = await screen.findAllByRole("link", { name: /: open comments$/ });
    expect(links).toHaveLength(6);
    expect(links[0]!.getAttribute("href")).toBe("/inbox/projects/app01/comments");
    expect(links[0]!.className).toBe("compact-card");
    // The app's icon sits beside Manage, outside the card's own link.
    const app = screen.getByRole("link", { name: "Open App 01 with Pinpoint on" });
    expect(app.getAttribute("href")).toBe("http://localhost:3461/?pp=1");
    expect(app.closest(".compact-card")).toBeNull();
    expect(app.nextElementSibling?.getAttribute("aria-label")).toBe("Manage App 01");
    expect(screen.queryAllByRole("heading", { level: 2 })).toHaveLength(0);
  });

  it("thirteen or more: a list with a search over every project and pages", async () => {
    fakeServer({ "GET /api/projects": { body: { sole_owner: false, items: many(25) } } });
    show(<HomeScreen local={false} owner />);
    const table = await screen.findByRole("table");
    const names = () => [...table.querySelectorAll("tbody .compact-name")].map((cell) => cell.textContent);
    expect(names()).toHaveLength(10);
    expect(table.querySelector("tbody tr .list-go a")?.getAttribute("href")).toBe("http://localhost:3461/?pp=1");
    expect(screen.getByText(/of 25 projects/).textContent).toContain("1–10");
    await userEvent.click(screen.getByRole("button", { name: "Page after" }));
    expect(names()[0]).toBe("App 11");
    await userEvent.selectOptions(screen.getByLabelText("Rows a page"), "50");
    expect(names()).toHaveLength(25);
    // The search covers every project, not only the page shown, and goes back to page 1.
    await userEvent.selectOptions(screen.getByLabelText("Rows a page"), "10");
    await userEvent.type(screen.getByRole("searchbox", { name: "Find a project" }), "app2");
    expect(names()).toEqual(["App 20", "App 21", "App 22", "App 23", "App 24", "App 25"]);
    await userEvent.clear(screen.getByRole("searchbox", { name: "Find a project" }));
    await userEvent.type(screen.getByRole("searchbox", { name: "Find a project" }), "nothing like it");
    expect(await screen.findByRole("heading", { name: "No project matches" })).toBeTruthy();
  });

  it("opens only an app address with Pinpoint on (D-111)", () => {
    expect(withPinpoint("http://localhost:3461")).toBe("http://localhost:3461/?pp=1");
    expect(withPinpoint("https://app.example.com")).toBe("https://app.example.com/?pp=1");
    expect(withPinpoint("javascript:alert(1)")).toBeNull();
    expect(withPinpoint("ws://localhost:3461")).toBeNull();
    expect(withPinpoint("http://localhost:3461/page")).toBeNull();
    expect(withPinpoint("")).toBeNull();
  });

  it("picks the layout by count at its edges", () => {
    expect([0, 1, 3, 4, 12, 13].map(layoutFor)).toEqual(["welcome", "feature", "feature", "grid", "grid", "list"]);
  });

  it("says when the last comment came in, in words", () => {
    const now = Date.parse("2026-12-22T12:00:00.000Z");
    const ago = (minutes: number) => timeAgo(new Date(now - minutes * 60_000).toISOString(), now);
    expect([ago(0), ago(1), ago(59), ago(60), ago(60 * 23), ago(60 * 24), ago(60 * 24 * 5)]).toEqual(["just now", "1 minute ago", "59 minutes ago", "1 hour ago", "23 hours ago", "yesterday", "5 days ago"]);
    expect(ago(60 * 24 * 40)).toBe("12 Nov 2026");
  });
});

describe("a person's initials", () => {
  it("are the first and last name's first letters, or a one-word name's first two", () => {
    expect(initials("Ada Lovelace")).toBe("AL");
    expect(initials("Grace Brewster Hopper")).toBe("GH");
    expect(initials("ada")).toBe("AD");
    expect(initials("  ")).toBe("?");
  });
});
