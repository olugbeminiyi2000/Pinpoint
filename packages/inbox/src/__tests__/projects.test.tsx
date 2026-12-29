// @vitest-environment jsdom
// Projects and people in the inbox (M3 step 3, D-103): adding a project, a project's people, roles,
// settings and record, and what the home offers for them. The server is a stand-in; what each page
// sends and shows is checked.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App, wantedPath } from "../app/app";
import { pageOf } from "../lib/pages";
import { dayText } from "../projects/keys-tab";
import { changeWords } from "../projects/record-tab";
import { configLines, keyFrom, loaderLines, scriptLines } from "../projects/setup-lines";
import { HintProvider } from "../ui/hint";
import { ADA, ROLE_PERMISSIONS, cards, fakeServer, openAt, projectCard, refusal, type Reply } from "./fake-server";

const GRACE = { id: "7c1f8a52-1b0e-4f7e-9d5e-2a6b9c3d4e5f", name: "Grace Hopper", email: "grace@example.com", owner: false };
const TEAM = (person = ADA) => ({ "GET /api/auth/state": { body: { mode: "team", person, needs_setup: false } } });
const LOCAL = { "GET /api/auth/state": { body: { mode: "local", person: { ...ADA, name: "Local reviewer" }, needs_setup: false } } };
const access = (role: string, key = "sample", name = "Fernleaf Goods") => ({ body: { project: { key, name, app_address: "http://localhost:3461", app_addresses: ["http://localhost:3461"] }, role, permissions: ROLE_PERMISSIONS[role], space: null, extras_most: 5 } });
const AT = "2026-12-20T10:00:00.000Z";
const LATER = new Date(Date.now() + 5 * 86_400_000).toISOString();

function showApp(address: string, routes: Record<string, Reply | ((body: unknown) => Reply)>) {
  const server = fakeServer(routes);
  openAt(address);
  render(
    <HintProvider>
      <App />
    </HintProvider>,
  );
  return server;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the app's addresses", () => {
  it("reads each page from its address", () => {
    expect(pageOf("/projects/new")).toEqual({ name: "new-project" });
    expect(pageOf("/projects/sample")).toEqual({ name: "project", key: "sample", tab: null });
    expect(pageOf("/projects/sample/roles")).toEqual({ name: "project", key: "sample", tab: "roles" });
    expect(pageOf("/projects/sample/nothing")).toEqual({ name: "unknown" });
    expect(pageOf("/invite/abc")).toEqual({ name: "invite", code: "abc" });
  });

  it("lets an invite be opened signed out, and sends local mode home from one", () => {
    const team = { mode: "team" as const, person: null, needs_setup: false };
    expect(wantedPath(team, pageOf("/invite/abc"))).toBeNull();
    expect(wantedPath(team, pageOf("/projects/sample/people"))).toBe("/sign-in");
    expect(wantedPath({ ...team, needs_setup: true }, pageOf("/invite/abc"))).toBe("/setup");
    expect(wantedPath({ mode: "local", person: ADA, needs_setup: false }, pageOf("/invite/abc"))).toBe("/");
    expect(wantedPath({ ...team, person: ADA }, pageOf("/projects/sample"))).toBeNull();
    expect(wantedPath({ ...team, person: ADA }, pageOf("/sign-in"))).toBe("/");
  });
});

describe("the home's ways in (D-103)", () => {
  it("offers an Owner Add a project, and a Manage button where the role may manage", async () => {
    showApp("/inbox", { ...TEAM(), "GET /api/projects": { body: cards([projectCard("sample", "Fernleaf Goods", {}, null, "Admin"), projectCard("shop", "Corner Shop", {}, null, "Reviewer")]) } });
    const add = await screen.findByRole("link", { name: "Add a project" });
    expect(add.getAttribute("href")).toBe("/inbox/projects/new");
    expect(screen.getByRole("link", { name: "Manage Fernleaf Goods" }).getAttribute("href")).toBe("/inbox/projects/sample");
    expect(screen.queryByRole("link", { name: "Manage Corner Shop" })).toBeNull();
    // Everyone on a team server makes keys for their own agents (D-105).
    expect(screen.getByRole("link", { name: "Your keys for Corner Shop" }).getAttribute("href")).toBe("/inbox/projects/shop/keys");
  });

  it("offers someone who is not an Owner no Add a project, and says who can", async () => {
    showApp("/inbox", { ...TEAM(GRACE), "GET /api/projects": { body: cards([]) } });
    expect(await screen.findByText(/Only an Owner of this server can add a project/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Add a project" })).toBeNull();
  });

  it("gives an empty server's Owner the button in the welcome", async () => {
    showApp("/inbox", { ...TEAM(), "GET /api/projects": { body: cards([]) } });
    const welcome = (await screen.findByRole("heading", { name: "No projects yet" })).closest("section")!;
    expect(within(welcome).getByRole("link", { name: "Add a project" })).toBeTruthy();
  });

  it("asks the only Owner for a second (11.6 limit 4)", async () => {
    showApp("/inbox", { ...TEAM(), "GET /api/projects": { body: cards([projectCard("sample", "Fernleaf Goods")], true) } });
    expect(await screen.findByText("You are this server's only Owner")).toBeTruthy();
    expect(screen.getByText("pinpoint-server make-owner")).toBeTruthy();
  });

  it("says nothing of Owners when there are two", async () => {
    showApp("/inbox", { ...TEAM(), "GET /api/projects": { body: cards([projectCard("sample", "Fernleaf Goods")]) } });
    await screen.findByRole("heading", { name: "Fernleaf Goods" });
    expect(screen.queryByText("You are this server's only Owner")).toBeNull();
  });
});

describe("adding a project (D-100)", () => {
  it("fills the key from the name, needs an address, sends the project and shows the code for the app", async () => {
    const server = showApp("/inbox/projects/new", { ...TEAM(), "POST /api/projects": { status: 201, body: { key: "corner-shop", name: "Corner Shop" } } });
    await userEvent.type(await screen.findByLabelText("Name"), "Corner Shop!");
    expect((screen.getByLabelText("Key") as HTMLInputElement).value).toBe("corner-shop");
    await userEvent.click(screen.getByRole("button", { name: "Add the project" }));
    expect(await screen.findByText("Add the address the app runs at.")).toBeTruthy();
    expect(server.calls.some((c) => c.method === "POST")).toBe(false);

    const address = screen.getByLabelText("Where the app runs");
    await userEvent.type(address, "http://localhost:3000/shop");
    await userEvent.click(screen.getByRole("button", { name: "Add this address" }));
    expect(await screen.findByText(/with nothing after the port/)).toBeTruthy();
    await userEvent.clear(address);
    await userEvent.type(address, "http://localhost:3000{Enter}");
    expect(screen.getByRole("button", { name: "Remove http://localhost:3000" })).toBeTruthy();
    // An entry typed but not added counts when the form is sent.
    await userEvent.type(screen.getByLabelText("Shared folders (if any)"), "src/components");
    await userEvent.click(screen.getByRole("button", { name: "Add the project" }));

    expect(await screen.findByRole("heading", { name: "Corner Shop is added" })).toBeTruthy();
    expect(server.calls.find((c) => c.method === "POST")?.body).toEqual({ name: "Corner Shop!", key: "corner-shop", allowed_origins: ["http://localhost:3000"], shared_folders: ["src/components"] });
    const code = [...document.querySelectorAll(".copy-text")].map((pre) => pre.textContent);
    expect(code).toEqual([configLines("corner-shop", ["src/components"]), loaderLines("corner-shop", window.location.origin), scriptLines()]);
    // The scripts are what stamp the app; the loader hands each comment the build it was made on (D-191).
    expect(scriptLines()).toContain('"dev:pinpoint": "pinpoint-build --dev next dev"');
    expect(loaderLines("corner-shop", "http://x")).toContain("build: process.env.PINPOINT_BUILD_INFO,");
    expect(screen.getByText("npm run dev:pinpoint").closest("p")?.textContent).toContain("open it with ?pp=1 at the end of its address");
    expect(screen.getByRole("link", { name: "Invite people" }).getAttribute("href")).toBe("/inbox/projects/corner-shop/people");
  });

  it("on a server in local mode, says what comes next without a team to invite (D-191)", async () => {
    showApp("/inbox/projects/new", LOCAL);
    await screen.findByLabelText("Name");
    const steps = [...document.querySelectorAll(".next-steps b")].map((b) => b.textContent);
    expect(steps).toEqual(["Put Pinpoint in the app", "Comment on the app", "Comments arrive here"]);
  });

  it("in a team, says the Admin and the team come next", async () => {
    showApp("/inbox/projects/new", TEAM());
    await screen.findByLabelText("Name");
    const steps = [...document.querySelectorAll(".next-steps b")].map((b) => b.textContent);
    expect(steps).toEqual(["You become its Admin", "Put Pinpoint in the app", "Invite your team"]);
  });

  it("keeps a typed key when the name changes, and shows the server's words for a key taken", async () => {
    showApp("/inbox/projects/new", { ...TEAM(), "POST /api/projects": refusal(409, "key_taken", 'A project with the key "shop" exists already. Choose another key.') });
    await userEvent.type(await screen.findByLabelText("Key"), "shop");
    await userEvent.type(screen.getByLabelText("Name"), "Corner Shop");
    expect((screen.getByLabelText("Key") as HTMLInputElement).value).toBe("shop");
    await userEvent.type(screen.getByLabelText("Where the app runs"), "https://shop.example.com");
    await userEvent.click(screen.getByRole("button", { name: "Add the project" }));
    expect((await screen.findByRole("alert")).textContent).toContain("exists already");
    expect(document.activeElement).toBe(screen.getByLabelText("Key"));
  });

  it("tells someone who is not an Owner that only an Owner adds projects", async () => {
    showApp("/inbox/projects/new", TEAM(GRACE));
    expect(await screen.findByRole("heading", { name: "Only an Owner adds projects" })).toBeTruthy();
    expect(screen.queryByLabelText("Name")).toBeNull();
  });

  it("makes keys from names, and the code without folders when there are none", () => {
    expect(keyFrom("  Corner Shop — Café ")).toBe("corner-shop-cafe");
    expect(keyFrom("x".repeat(40))).toHaveLength(32);
    expect(configLines("shop", [])).not.toContain("sharedFolders");
  });
});

// A project's keys as the server sends them (D-105).
const key = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id,
  name,
  hint: "ppk_Ab3x",
  role: "Agent",
  person: { name: "Grace Hopper", email: "grace@example.com" },
  yours: true,
  made_at: AT,
  last_used_at: null,
  ends_at: null,
  state: "working",
  ...extra,
});
const KEYS = (keys: unknown[], everyone = false, givable = true) => ({
  project: { key: "sample", name: "Fernleaf Goods" },
  keys,
  everyone,
  roles: [
    { name: "Full agent", givable, suggested: false },
    { name: "Agent", givable, suggested: true },
    { name: "Reviewer", givable: true, suggested: false },
  ],
});
const TOKEN = `ppk_${"a".repeat(43)}`;

const PEOPLE = {
  project: { key: "sample", name: "Fernleaf Goods" },
  members: [
    { id: ADA.id, name: "Ada Lovelace", email: "ada@example.com", role: "Admin", since: AT, you: true, why_not: "You cannot change your own role or remove yourself. Ask another admin of this project." },
    { id: GRACE.id, name: "Grace Hopper", email: "grace@example.com", role: "Developer", since: AT, you: false, why_not: null },
  ],
  invites: [{ id: "inv-1", role: "Reviewer", made_by: { name: "Ada Lovelace" }, expires_at: LATER }],
  roles: [
    { name: "Admin", givable: true },
    { name: "Developer", givable: true },
    { name: "Reviewer", givable: true },
  ],
};

describe("a project's page (D-103)", () => {
  it("opens the first part the role may use, and shows only the parts it may", async () => {
    showApp("/inbox/projects/sample", { ...TEAM(), "GET /api/projects/sample/access": access("Admin"), "GET /api/projects/sample/people": { body: PEOPLE } });
    expect(await screen.findByRole("heading", { name: "People" })).toBeTruthy();
    expect(window.location.pathname).toBe("/inbox/projects/sample/people");
    expect(within(screen.getByRole("tablist", { name: "Fernleaf Goods: parts" })).getAllByRole("tab").map((t) => t.textContent)).toEqual(["People", "Roles", "Keys", "Settings", "Record"]);
    expect(screen.getByRole("link", { name: "Open comments" }).getAttribute("href")).toBe("/inbox/projects/sample/comments");
    // Beside it, the app with Pinpoint on, in a new tab (D-111).
    expect(screen.getByRole("link", { name: "Open Fernleaf Goods with Pinpoint on" }).getAttribute("href")).toBe("http://localhost:3461/?pp=1");
    // Owners are above every project, listed or not; the page says so.
    expect(screen.getByText("The server's Owners can do everything on every project, even when they are not listed here.")).toBeTruthy();
  });

  it("in local mode has only settings and the record", async () => {
    showApp("/inbox/projects/sample", { ...LOCAL, "GET /api/projects/sample/access": access("Owner"), "GET /api/projects/sample/settings": { body: { key: "sample", name: "Fernleaf Goods", allowed_origins: ["http://localhost:3000"], shared_folders: [], limits: { comments_per_day: 100, comment_max_chars: 5000, space_limit_bytes: 1073741824, fixed_pictures_keep_days: null, passes_most: null, extras_most: 5 }, page_names: [], space_used_bytes: 12582912 } } });
    expect(await screen.findByRole("heading", { name: "General" })).toBeTruthy();
    expect(within(screen.getByRole("tablist", { name: "Fernleaf Goods: parts" })).getAllByRole("tab").map((t) => t.textContent)).toEqual(["Settings", "Record"]);
    expect(document.querySelector(".role-tag")).toBeNull();
  });

  it("opens Keys for a role with nothing to manage: everyone makes keys for their own agents", async () => {
    showApp("/inbox/projects/sample", { ...TEAM(GRACE), "GET /api/projects/sample/access": access("Reviewer"), "GET /api/projects/sample/keys": { body: KEYS([]) } });
    expect(await screen.findByRole("heading", { name: "No keys yet" })).toBeTruthy();
    expect(window.location.pathname).toBe("/inbox/projects/sample/keys");
    expect(within(screen.getByRole("tablist", { name: "Fernleaf Goods: parts" })).getAllByRole("tab").map((t) => t.textContent)).toEqual(["Keys"]);
  });

  it("tells a role that may open no part so", async () => {
    showApp("/inbox/projects/sample", { ...TEAM(GRACE), "GET /api/projects/sample/access": access("CI") });
    expect(await screen.findByRole("heading", { name: "Nothing here for your role" })).toBeTruthy();
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it("says a project it cannot see is not here, without saying more", async () => {
    showApp("/inbox/projects/secret/people", { ...TEAM(GRACE), "GET /api/projects/secret/access": refusal(404, "not_found", "There is no project with this key.") });
    expect(await screen.findByRole("heading", { name: "This project is not here" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to projects" }).getAttribute("href")).toBe("/inbox");
  });

  it("moves between parts by their tabs, each with its own address", async () => {
    showApp("/inbox/projects/sample/people", {
      ...TEAM(),
      "GET /api/projects/sample/access": access("Admin"),
      "GET /api/projects/sample/people": { body: PEOPLE },
      "GET /api/projects/sample/changes?limit=10": { body: { items: [], next: null } },
    });
    await screen.findByRole("heading", { name: "People" });
    await userEvent.click(screen.getByRole("tab", { name: "Record" }));
    expect(await screen.findByRole("heading", { name: "Nothing recorded yet" })).toBeTruthy();
    expect(window.location.pathname).toBe("/inbox/projects/sample/record");
  });
});

describe("a project's people (11.3, 11.6)", () => {
  const routes = (extra: Record<string, Reply | ((body: unknown) => Reply)> = {}) => ({ ...TEAM(), "GET /api/projects/sample/access": access("Admin"), "GET /api/projects/sample/people": { body: PEOPLE }, ...extra });

  it("offers a role and Remove only for those it may change, and says why not for the rest", async () => {
    showApp("/inbox/projects/sample/people", routes());
    const ada = (await screen.findByText("Ada Lovelace")).closest("tr")!;
    const grace = screen.getByText("Grace Hopper").closest("tr")!;
    expect(within(ada).queryByRole("combobox")).toBeNull();
    expect(within(ada).queryByRole("button", { name: /Remove/ })).toBeNull();
    expect(within(ada).queryByRole("button", { name: /Sign .* out/ })).toBeNull();
    expect(within(ada).getByText("You")).toBeTruthy();
    expect((within(grace).getByRole("combobox", { name: "Grace Hopper's role" }) as HTMLSelectElement).value).toBe("Developer");
    expect(within(grace).getByRole("button", { name: "Remove Grace Hopper" })).toBeTruthy();
    expect(within(grace).getByRole("button", { name: "Sign Grace Hopper out of Pinpoint on the app's pages" })).toBeTruthy();
  });

  it("saves a role as it is chosen, then reads the people again", async () => {
    const server = showApp("/inbox/projects/sample/people", routes({ [`PUT /api/projects/sample/people/${GRACE.id}`]: { status: 204 } }));
    await userEvent.selectOptions(await screen.findByRole("combobox", { name: "Grace Hopper's role" }), "Reviewer");
    await waitFor(() => expect(server.calls.filter((c) => c.path === "/api/projects/sample/people")).toHaveLength(2));
    expect(server.calls.find((c) => c.method === "PUT")?.body).toEqual({ role: "Reviewer" });
  });

  it("shows the server's words when a change is refused", async () => {
    showApp("/inbox/projects/sample/people", routes({ [`PUT /api/projects/sample/people/${GRACE.id}`]: refusal(403, "not_allowed", "Only an Owner may change or remove an Admin.") }));
    await userEvent.selectOptions(await screen.findByRole("combobox", { name: "Grace Hopper's role" }), "Admin");
    expect((await screen.findByRole("alert")).textContent).toBe("Only an Owner may change or remove an Admin.");
  });

  it("asks before removing someone, then removes them", async () => {
    const server = showApp("/inbox/projects/sample/people", routes({ [`DELETE /api/projects/sample/people/${GRACE.id}`]: { status: 204 } }));
    await userEvent.click(await screen.findByRole("button", { name: "Remove Grace Hopper" }));
    const dialog = await screen.findByRole("dialog", { name: "Remove Grace Hopper?" });
    expect(server.calls.some((c) => c.method === "DELETE")).toBe(false);
    await userEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(server.calls.some((c) => c.method === "DELETE" && c.path === `/api/projects/sample/people/${GRACE.id}`)).toBe(true));
  });

  it("asks before signing someone out of the widget, then says how many browsers it ended", async () => {
    const path = `/api/projects/sample/people/${GRACE.id}/widget`;
    const server = showApp("/inbox/projects/sample/people", routes({ [`DELETE ${path}`]: { body: { ended: 2 } } }));
    await userEvent.click(await screen.findByRole("button", { name: "Sign Grace Hopper out of Pinpoint on the app's pages" }));
    const dialog = await screen.findByRole("dialog", { name: "Sign Grace Hopper out of Pinpoint on the app's pages?" });
    expect(server.calls.some((c) => c.method === "DELETE")).toBe(false);
    await userEvent.click(within(dialog).getByRole("button", { name: "Sign out" }));
    const done = await screen.findByRole("dialog", { name: "Grace Hopper is signed out" });
    expect(done.textContent).toContain("on 2 browsers");
    expect(server.calls.filter((c) => c.method === "DELETE").map((c) => c.path)).toEqual([path]);
    await userEvent.click(within(done).getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("says so when the person was not signed in to the widget, and shows a refusal in the box", async () => {
    const path = `/api/projects/sample/people/${GRACE.id}/widget`;
    showApp("/inbox/projects/sample/people", routes({ [`DELETE ${path}`]: { body: { ended: 0 } } }));
    await userEvent.click(await screen.findByRole("button", { name: "Sign Grace Hopper out of Pinpoint on the app's pages" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("dialog", { name: "Grace Hopper was not signed in" })).toBeTruthy();
    cleanup();
    showApp("/inbox/projects/sample/people", routes({ [`DELETE ${path}`]: refusal(403, "not_allowed", "Only an Owner may change or remove an Admin.") }));
    await userEvent.click(await screen.findByRole("button", { name: "Sign Grace Hopper out of Pinpoint on the app's pages" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Sign out" }));
    expect((await within(dialog).findByRole("alert")).textContent).toBe("Only an Owner may change or remove an Admin.");
  });

  it("makes an invite link for a chosen role and shows it once", async () => {
    const server = showApp("/inbox/projects/sample/people", routes({ "POST /api/projects/sample/invites": { status: 201, body: { link: "http://localhost:3475/inbox/invite/abc", expires_at: LATER } } }));
    await userEvent.click(await screen.findByRole("button", { name: "Invite someone" }));
    const dialog = await screen.findByRole("dialog", { name: "Invite someone to Fernleaf Goods" });
    expect((within(dialog).getByLabelText("Joins as") as HTMLSelectElement).value).toBe("Developer");
    await userEvent.selectOptions(within(dialog).getByLabelText("Joins as"), "Reviewer");
    await userEvent.click(within(dialog).getByRole("button", { name: "Make the link" }));
    expect(await screen.findByText("http://localhost:3475/inbox/invite/abc")).toBeTruthy();
    expect(server.calls.find((c) => c.method === "POST")?.body).toEqual({ role: "Reviewer" });
  });

  it("lists the invites waiting and cancels one", async () => {
    const server = showApp("/inbox/projects/sample/people", routes({ "DELETE /api/projects/sample/invites/inv-1": { status: 204 } }));
    expect(await screen.findByText("Ends in 5 days")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Cancel the invite to join as Reviewer" }));
    await waitFor(() => expect(server.calls.some((c) => c.method === "DELETE" && c.path === "/api/projects/sample/invites/inv-1")).toBe(true));
  });

  it("cannot invite when no role can be given", async () => {
    showApp("/inbox/projects/sample/people", routes({ "GET /api/projects/sample/people": { body: { ...PEOPLE, roles: PEOPLE.roles.map((r) => ({ ...r, givable: false })) } } }));
    expect(((await screen.findByRole("button", { name: "Invite someone" })) as HTMLButtonElement).disabled).toBe(true);
  });

  it("finds people and pages them once there are many", async () => {
    const many = Array.from({ length: 14 }, (_, i) => ({ ...PEOPLE.members[1]!, id: `p${i}`, name: `Person ${String(i + 1).padStart(2, "0")}`, email: `p${i}@example.com` }));
    showApp("/inbox/projects/sample/people", routes({ "GET /api/projects/sample/people": { body: { ...PEOPLE, members: many } } }));
    await screen.findByText("Person 01");
    expect(screen.queryByText("Person 11")).toBeNull();
    await userEvent.type(screen.getByRole("searchbox", { name: "Find someone" }), "Person 12");
    expect(screen.getByText("Person 12")).toBeTruthy();
    expect(screen.queryByText("Person 01")).toBeNull();
  });

  it("says plainly when the people cannot be read, and tries again", async () => {
    let first = true;
    showApp("/inbox/projects/sample/people", routes({ "GET /api/projects/sample/people": () => (first ? ((first = false), refusal(500, "server_error", "Something went wrong on the Pinpoint server.")) : { body: PEOPLE }) }));
    expect(await screen.findByRole("heading", { name: "The people could not be read" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Grace Hopper")).toBeTruthy();
  });
});

const ROLES = {
  project: { key: "sample", name: "Fernleaf Goods" },
  roles: [
    { id: "r-admin", name: "Admin", default_role: true, for_keys: false, permissions: ROLE_PERMISSIONS.Admin, people: 1, keys: 0, why_not: "The Admin role always holds everything, so it cannot be changed or deleted." },
    { id: "r-dev", name: "Developer", default_role: true, for_keys: false, permissions: ROLE_PERMISSIONS.Developer, people: 2, keys: 1, why_not: null },
    { id: "r-design", name: "Designer", default_role: false, for_keys: false, permissions: ["view", "comment"], people: 0, keys: 0, why_not: null },
  ],
  grantable: ["view", "comment", "reply", "claim", "fix", "answer", "wont_do", "accept", "people", "roles"],
};

describe("a project's roles (11.6)", () => {
  const routes = (extra: Record<string, Reply | ((body: unknown) => Reply)> = {}) => ({ ...TEAM(GRACE), "GET /api/projects/sample/access": access("Admin"), "GET /api/projects/sample/roles": { body: ROLES }, ...extra });

  it("lists each role with what it may do, and offers changes only where allowed", async () => {
    showApp("/inbox/projects/sample/roles", routes());
    const admin = (await screen.findByText("Admin", { selector: "b" })).closest("li")!;
    expect(within(admin).queryByRole("button", { name: "Change Admin" })).toBeNull();
    expect(admin.textContent).toContain("always holds everything");
    const dev = screen.getByText("Developer", { selector: "b" }).closest("li")!;
    expect(within(dev).getByText("2 people and 1 working key")).toBeTruthy();
    expect(within(dev).getByRole("button", { name: "Change Developer" })).toBeTruthy();
  });

  it("makes a role with only what the person may give", async () => {
    const server = showApp("/inbox/projects/sample/roles", routes({ "POST /api/projects/sample/roles": { status: 201, body: { id: "r-new", name: "Tester" } } }));
    await userEvent.click(await screen.findByRole("button", { name: "Make a role" }));
    const dialog = await screen.findByRole("dialog", { name: "Make a role" });
    expect((within(dialog).getByLabelText("Change the project's settings") as HTMLInputElement).disabled).toBe(true);
    await userEvent.click(within(dialog).getByRole("button", { name: "Make the role" }));
    expect(await within(dialog).findByText("Write the role's name, such as Designer.")).toBeTruthy();
    expect(within(dialog).getByText("Choose at least one thing the role may do.")).toBeTruthy();
    await userEvent.type(within(dialog).getByLabelText("Name"), "Tester");
    await userEvent.click(within(dialog).getByLabelText("See the comments, their pictures and replies"));
    await userEvent.click(within(dialog).getByLabelText("Reply to comments"));
    await userEvent.click(within(dialog).getByRole("button", { name: "Make the role" }));
    await waitFor(() => expect(server.calls.find((c) => c.method === "POST")?.body).toEqual({ name: "Tester", permissions: ["view", "reply"] }));
  });

  it("changes a role, starting from what it holds", async () => {
    const server = showApp("/inbox/projects/sample/roles", routes({ "PUT /api/projects/sample/roles/r-design": { status: 204 } }));
    await userEvent.click(await screen.findByRole("button", { name: "Change Designer" }));
    const dialog = await screen.findByRole("dialog", { name: "Change Designer" });
    expect((within(dialog).getByLabelText("Leave comments") as HTMLInputElement).checked).toBe(true);
    await userEvent.click(within(dialog).getByLabelText("Leave comments"));
    await userEvent.click(within(dialog).getByRole("button", { name: "Save the role" }));
    await waitFor(() => expect(server.calls.find((c) => c.method === "PUT")?.body).toEqual({ name: "Designer", permissions: ["view"] }));
  });

  it("will not delete a role people have, and deletes one nobody has", async () => {
    const server = showApp("/inbox/projects/sample/roles", routes({ "DELETE /api/projects/sample/roles/r-design": { status: 204 } }));
    await userEvent.click(await screen.findByRole("button", { name: "Delete Developer" }));
    const busy = await screen.findByRole("dialog", { name: "Delete Developer?" });
    expect(busy.textContent).toContain("2 people and 1 working key have this role. To delete it, give them another role, on the People tab, and turn the key off, on the Keys tab.");
    expect(within(busy).queryByRole("button", { name: "Delete" })).toBeNull();
    await userEvent.click(within(busy).getByRole("button", { name: "OK" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete Designer" }));
    const free = await screen.findByRole("dialog", { name: "Delete Designer?" });
    await userEvent.click(within(free).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(server.calls.some((c) => c.method === "DELETE" && c.path === "/api/projects/sample/roles/r-design")).toBe(true));
  });

  it("will not delete a role only a working key has", async () => {
    const bot = { id: "r-bot", name: "Bot", default_role: false, for_keys: true, permissions: ["view", "reply"], people: 0, keys: 1, why_not: null };
    showApp("/inbox/projects/sample/roles", routes({ "GET /api/projects/sample/roles": { body: { ...ROLES, roles: [...ROLES.roles, bot] } } }));
    await userEvent.click(await screen.findByRole("button", { name: "Delete Bot" }));
    const busy = await screen.findByRole("dialog", { name: "Delete Bot?" });
    expect(busy.textContent).toContain("1 working key has this role. To delete it, turn the key off, on the Keys tab.");
    expect(within(busy).queryByRole("button", { name: "Delete" })).toBeNull();
  });
});

const SETTINGS = { key: "sample", name: "Fernleaf Goods", allowed_origins: ["http://localhost:3000"], shared_folders: ["src/components"], limits: { comments_per_day: 100, comment_max_chars: 5000, space_limit_bytes: 1073741824, fixed_pictures_keep_days: null, passes_most: null, extras_most: 5 }, page_names: [], space_used_bytes: 12582912 };

describe("a project's settings (11.6)", () => {
  const routes = (person = ADA, extra: Record<string, Reply | ((body: unknown) => Reply)> = {}) => ({ ...TEAM(person), "GET /api/projects/sample/access": access("Admin"), "GET /api/projects/sample/settings": { body: SETTINGS }, ...extra });

  it("saves only once something changed, and the page takes the new name", async () => {
    const server = showApp("/inbox/projects/sample/settings", routes(ADA, { "PUT /api/projects/sample/settings": (body) => ({ body: { key: "sample", limits: SETTINGS.limits, page_names: [], space_used_bytes: SETTINGS.space_used_bytes, ...(body as object) } }) }));
    const save = (await screen.findByRole("button", { name: "Save the settings" })) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    const name = screen.getByLabelText("Name");
    await userEvent.clear(name);
    await userEvent.type(name, "Fernleaf Shop");
    await userEvent.click(screen.getByRole("button", { name: "Remove src/components" }));
    await userEvent.click(save);
    expect(await screen.findByText(/^Saved\./)).toBeTruthy();
    expect(server.calls.find((c) => c.method === "PUT")?.body).toEqual({ name: "Fernleaf Shop", allowed_origins: ["http://localhost:3000"], shared_folders: [] });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Fernleaf Shop");
  });

  it("changes the limits, checking each box as it is typed, and says how much space is used (9.5)", async () => {
    const server = showApp("/inbox/projects/sample/settings", routes(ADA, { "PUT /api/projects/sample/settings": (body) => ({ body: { key: "sample", page_names: [], space_used_bytes: SETTINGS.space_used_bytes, ...(body as object) } }) }));
    await userEvent.click(await screen.findByRole("tab", { name: "Limits" }));
    const save = screen.getByRole("button", { name: "Save the limits" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    expect(screen.getByText("Pictures take 12 MB of 1,024 MB.")).toBeTruthy();
    const perDay = screen.getByLabelText("Comments a day, per person");
    await userEvent.clear(perDay);
    await userEvent.type(perDay, "0");
    expect(screen.getByText("From 1 to 10,000.")).toBeTruthy();
    await userEvent.clear(perDay);
    const days = screen.getByLabelText("Days pictures are kept after a fix");
    await userEvent.type(days, "90");
    const passes = screen.getByLabelText("Times one comment may be passed on");
    await userEvent.type(passes, "101");
    expect(screen.getByText("From 1 to 100.")).toBeTruthy();
    await userEvent.clear(passes);
    await userEvent.type(passes, "3");
    const extras = screen.getByLabelText("Links and images on one comment");
    await userEvent.clear(extras);
    expect(screen.getByText("Enter a number.")).toBeTruthy();
    await userEvent.type(extras, "21");
    expect(screen.getByText("From 0 to 20.")).toBeTruthy();
    await userEvent.clear(extras);
    await userEvent.type(extras, "0");
    await userEvent.click(save);
    expect(await screen.findByText(/^Saved\. New comments follow the new limits\./)).toBeTruthy();
    expect(server.calls.find((c) => c.method === "PUT")?.body).toEqual({
      name: "Fernleaf Goods",
      allowed_origins: ["http://localhost:3000"],
      shared_folders: ["src/components"],
      limits: { comments_per_day: null, comment_max_chars: 5000, space_limit_bytes: 1073741824, fixed_pictures_keep_days: 90, passes_most: 3, extras_most: 0 },
    });
  });

  it("warns when the space is running out, here and at the top of the project", async () => {
    const nearly = { ...SETTINGS, space_used_bytes: 900 * 1024 * 1024 };
    const managing = { body: { ...access("Admin").body, space: { used_bytes: nearly.space_used_bytes, limit_bytes: 1073741824 } } };
    showApp("/inbox/projects/sample/settings", routes(ADA, { "GET /api/projects/sample/access": managing, "GET /api/projects/sample/settings": { body: nearly } }));
    expect(await screen.findByText("This project's space is running out")).toBeTruthy();
    expect(await screen.findByText("The space is running out")).toBeTruthy();
    expect(screen.getAllByText(/Pictures take 87% of it\./)).toHaveLength(2);
  });

  it("lets only an Owner delete the project, once its key is typed", async () => {
    const server = showApp("/inbox/projects/sample/settings", routes(ADA, { "DELETE /api/projects/sample": { status: 204 }, "GET /api/projects": { body: cards([]) } }));
    await userEvent.click(await screen.findByRole("button", { name: "Delete the project" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete Fernleaf Goods?" });
    const confirm = within(dialog).getByRole("button", { name: "Delete for good" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    await userEvent.type(within(dialog).getByLabelText("Type sample to be sure"), "sample");
    expect(confirm.disabled).toBe(false);
    await userEvent.click(confirm);
    expect(await screen.findByRole("heading", { name: "No projects yet" })).toBeTruthy();
    expect(server.calls.some((c) => c.method === "DELETE" && c.path === "/api/projects/sample")).toBe(true);
    // The window's sending does not also save the settings form its button sits in.
    expect(server.calls.some((c) => c.method === "PUT")).toBe(false);
  });

  it("lists its parts beside them, and one press shows that part's card in place of the other (D-121, D-122)", async () => {
    showApp("/inbox/projects/sample/settings", routes(ADA));
    const parts = await screen.findByRole("tablist", { name: "Parts of the settings" });
    const items = within(parts).getAllByRole("tab");
    expect(items.map((b) => b.textContent)).toEqual(["General", "Limits", "Code for the app"]);
    expect(items.map((b) => b.getAttribute("aria-selected"))).toEqual(["true", "false", "false"]);
    expect(screen.getByRole("heading", { name: "General" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Limits" })).toBeNull();

    await userEvent.click(items[1]!);
    expect(items.map((b) => b.getAttribute("aria-selected"))).toEqual(["false", "true", "false"]);
    expect(screen.getByRole("heading", { name: "Limits" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "General" })).toBeNull();

    // The keyboard moves along the list too, and a change half made in one part waits for the return.
    await userEvent.click(items[0]!);
    await userEvent.type(screen.getByLabelText("Name"), " 2");
    items[0]!.focus();
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    expect(document.activeElement).toBe(items[2]);
    expect(screen.getByRole("heading", { name: "Code for the app" })).toBeTruthy();
    // Its three pieces behind one switch, the scripts among them (D-191).
    await userEvent.click(screen.getByRole("tab", { name: "Scripts" }));
    expect(document.querySelector(".copy-text")?.textContent).toBe(scriptLines());
    await userEvent.keyboard("{Home}");
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Fernleaf Goods 2");
  });

  it("offers no delete to an Admin who is not an Owner", async () => {
    showApp("/inbox/projects/sample/settings", routes(GRACE));
    await screen.findByRole("button", { name: "Save the settings" });
    expect(screen.queryByRole("button", { name: "Delete the project" })).toBeNull();
  });
});

describe("the record of changes (11.6)", () => {
  const change = (what: string, more: object = {}) => ({ what, by: { name: "Ada Lovelace" }, about: null, project: "sample", role: null, before: null, note: null, at: AT, ...more });

  it("says each change in a sentence", () => {
    const grace = { name: "Grace Hopper", email: "grace@example.com" };
    expect(changeWords(change("role_changed", { about: grace, role: "Reviewer", before: "Developer" }) as never)).toBe("Ada Lovelace changed Grace Hopper's role from Developer to Reviewer.");
    expect(changeWords(change("joined", { by: { name: "Grace Hopper" }, about: grace, role: "Developer" }) as never)).toBe("Grace Hopper joined from an invite, as Developer.");
    expect(changeWords(change("settings_changed", { note: "name, app addresses" }) as never)).toBe("Ada Lovelace changed the name, app addresses.");
    expect(changeWords(change("made_owner", { by: null, about: grace }) as never)).toBe("The server machine made Grace Hopper an Owner.");
  });

  it("goes back and forth through pages the server reads", async () => {
    const server = showApp("/inbox/projects/sample/record", {
      ...TEAM(),
      "GET /api/projects/sample/access": access("Admin"),
      "GET /api/projects/sample/changes?limit=10": { body: { items: [change("project_made")], next: "c10" } },
      "GET /api/projects/sample/changes?limit=10&next=c10": { body: { items: [change("role_made", { role: "Designer" })], next: null } },
    });
    expect(await screen.findByText("Ada Lovelace added the project.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Page after" }));
    expect(await screen.findByText("Ada Lovelace made the Designer role.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Page after" }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "Page before" }));
    expect(await screen.findByText("Ada Lovelace added the project.")).toBeTruthy();
    expect(server.calls.filter((c) => c.path.includes("/changes")).length).toBeGreaterThanOrEqual(3);
  });
});

// Changes made somewhere else, by another person or in another window, show without a reload: each
// page reads again when its window is come back to, and every half minute while it is looked at.
describe("changes made elsewhere show without a reload", () => {
  const comeBack = () => window.dispatchEvent(new Event("focus"));
  const reads = (server: { calls: { method: string; path: string }[] }, path: string) => server.calls.filter((c) => c.method === "GET" && c.path === path).length;

  it("shows someone who joined in another window once this one is come back to", async () => {
    let joined = false;
    const ALAN = { id: "a1", name: "Alan Turing", email: "alan@example.com", role: "Reviewer", since: AT, you: false, why_not: null };
    showApp("/inbox/projects/sample/people", { ...TEAM(), "GET /api/projects/sample/access": access("Admin"), "GET /api/projects/sample/people": () => ({ body: joined ? { ...PEOPLE, members: [...PEOPLE.members, ALAN], invites: [] } : PEOPLE }) });
    await screen.findByText("Grace Hopper");
    expect(screen.queryByText("Alan Turing")).toBeNull();
    joined = true;
    comeBack();
    // Read again in the background: given longer, as the whole test run can be slow (3 s was missed
    // twice in a busy run, D-191; it ends as soon as the name shows).
    expect(await screen.findByText("Alan Turing", undefined, { timeout: 10_000 })).toBeTruthy();
  });

  it("keeps the home's projects when a background read fails, and shows a new one on the next", async () => {
    let answer: Reply = { body: cards([projectCard("sample", "Fernleaf Goods")]) };
    showApp("/inbox", { ...TEAM(), "GET /api/projects": () => answer });
    await screen.findByText("Fernleaf Goods");
    answer = refusal(500, "server_error", "Something went wrong on the Pinpoint server.");
    comeBack();
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByText("Fernleaf Goods")).toBeTruthy();
    expect(screen.queryByText(/could not be read/)).toBeNull();
    answer = { body: cards([projectCard("sample", "Fernleaf Goods"), projectCard("shop", "Corner Shop")]) };
    await new Promise((r) => setTimeout(r, 1_050));
    comeBack();
    expect(await screen.findByText("Corner Shop")).toBeTruthy();
  });

  it("does not read the settings again underneath someone changing them", async () => {
    let name = "Fernleaf Goods";
    const server = showApp("/inbox/projects/sample/settings", { ...TEAM(), "GET /api/projects/sample/access": access("Admin"), "GET /api/projects/sample/settings": () => ({ body: { ...SETTINGS, name } }) });
    const box = (await screen.findByLabelText("Name")) as HTMLInputElement;
    await userEvent.type(box, " Shop");
    const before = reads(server, "/api/projects/sample/settings");
    name = "Renamed elsewhere";
    comeBack();
    await new Promise((r) => setTimeout(r, 50));
    expect(reads(server, "/api/projects/sample/settings")).toBe(before);
    expect(box.value).toBe("Fernleaf Goods Shop");
  });

  it("shows settings changed elsewhere when nobody is changing them here", async () => {
    let name = "Fernleaf Goods";
    showApp("/inbox/projects/sample/settings", { ...TEAM(), "GET /api/projects/sample/access": access("Admin"), "GET /api/projects/sample/settings": () => ({ body: { ...SETTINGS, name } }) });
    await screen.findByDisplayValue("Fernleaf Goods");
    name = "Renamed elsewhere";
    comeBack();
    expect(await screen.findByDisplayValue("Renamed elsewhere")).toBeTruthy();
  });
});

describe("a project's keys (11.4, 11.6, D-105)", () => {
  const routes = (body: unknown, extra: Record<string, Reply | ((body: unknown) => Reply)> = {}, role = "Developer") => ({ ...TEAM(GRACE), "GET /api/projects/sample/access": access(role), "GET /api/projects/sample/keys": { body }, ...extra });

  it("lists one's keys with their role, when each was last used and when it stops", async () => {
    showApp(
      "/inbox/projects/sample/keys",
      routes(KEYS([key("k1", "Laptop agent", { last_used_at: AT, ends_at: LATER }), key("k2", "Old CI", { state: "turned_off" })])),
    );
    const laptop = (await screen.findByText("Laptop agent")).closest("tr")!;
    expect(laptop.textContent).toContain("ppk_Ab3x…");
    expect(laptop.textContent).toContain("Agent");
    expect(laptop.textContent).toMatch(/In [45] days/);
    expect(within(laptop).getByRole("button", { name: "Turn off Laptop agent" })).toBeTruthy();
    const old = screen.getByText("Old CI").closest("tr")!;
    expect(old.textContent).toContain("Turned off");
    expect(old.className).toBe("key-off");
    expect(old.textContent).toContain("Never");
    expect(within(old).queryByRole("button")).toBeNull();
    // One working key is counted; someone who may not see everyone's has no switch.
    expect(screen.getByRole("heading", { name: "Keys" }).parentElement!.textContent).toContain("1");
    expect(screen.queryByRole("tab", { name: /Everyone's/ })).toBeNull();
  });

  it("makes a key with the Agent role first, shows it once, and starts afresh next time", async () => {
    const server = showApp(
      "/inbox/projects/sample/keys",
      routes(KEYS([]), { "POST /api/projects/sample/keys": (body) => ({ status: 201, body: { key: key("k9", (body as { name: string }).name), token: TOKEN } }) }),
    );
    // Something typed and then cancelled is gone next time.
    await userEvent.click(await screen.findByRole("button", { name: "Make a key" }));
    const first = await screen.findByRole("dialog", { name: "Make a key for Fernleaf Goods" });
    await userEvent.type(within(first).getByLabelText("Name"), "Half typed");
    await userEvent.click(within(first).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await userEvent.click(screen.getByRole("button", { name: "Make a key" }));
    const dialog = await screen.findByRole("dialog", { name: "Make a key for Fernleaf Goods" });
    expect((within(dialog).getByLabelText("Name") as HTMLInputElement).value).toBe("");
    expect((within(dialog).getByLabelText("Role") as HTMLSelectElement).value).toBe("Agent");
    await userEvent.click(within(dialog).getByRole("button", { name: "Make the key" }));
    expect(await within(dialog).findByText("Name the key, such as Laptop agent.")).toBeTruthy();
    expect(server.calls.some((c) => c.method === "POST")).toBe(false);
    await userEvent.type(within(dialog).getByLabelText("Name"), "Laptop agent");
    await userEvent.selectOptions(within(dialog).getByLabelText("Stops working"), "30");
    await userEvent.click(within(dialog).getByRole("button", { name: "Make the key" }));
    const shown = await screen.findByRole("dialog", { name: "Copy the key now" });
    expect(server.calls.find((c) => c.method === "POST")?.body).toEqual({ name: "Laptop agent", role: "Agent", ends_in_days: 30 });
    expect(shown.textContent).toContain(`PINPOINT_SERVER=${window.location.origin}`);
    expect(shown.textContent).toContain(`PINPOINT_KEY=${TOKEN}`);
    await userEvent.click(within(shown).getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByText(TOKEN, { exact: false })).toBeNull());
    await userEvent.click(screen.getByRole("button", { name: "Make a key" }));
    const again = await screen.findByRole("dialog", { name: "Make a key for Fernleaf Goods" });
    expect((within(again).getByLabelText("Name") as HTMLInputElement).value).toBe("");
  });

  it("stops on a day one chooses, from tomorrow on", async () => {
    const server = showApp(
      "/inbox/projects/sample/keys",
      routes(KEYS([]), { "POST /api/projects/sample/keys": (body) => ({ status: 201, body: { key: key("k9", (body as { name: string }).name), token: TOKEN } }) }),
    );
    await userEvent.click(await screen.findByRole("button", { name: "Make a key" }));
    const dialog = await screen.findByRole("dialog", { name: "Make a key for Fernleaf Goods" });
    await userEvent.type(within(dialog).getByLabelText("Name"), "Short job");
    expect(within(dialog).queryByLabelText("Last day")).toBeNull();
    await userEvent.selectOptions(within(dialog).getByLabelText("Stops working"), "day");
    const box = within(dialog).getByLabelText("Last day") as HTMLInputElement;
    expect(box.min).toBe(dayText(new Date(Date.now() + 86_400_000)));
    await userEvent.click(within(dialog).getByRole("button", { name: "Make the key" }));
    expect(await within(dialog).findByText("Choose the day it stops.")).toBeTruthy();
    fireEvent.change(box, { target: { value: dayText(new Date()) } });
    expect(await within(dialog).findByText("Choose a day from tomorrow on: a key works for at least one day.")).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Make the key" }));
    expect(server.calls.some((c) => c.method === "POST")).toBe(false);
    const inTwelve = new Date();
    inTwelve.setDate(inTwelve.getDate() + 12);
    fireEvent.change(box, { target: { value: dayText(inTwelve) } });
    await userEvent.click(within(dialog).getByRole("button", { name: "Make the key" }));
    await screen.findByRole("dialog", { name: "Copy the key now" });
    expect(server.calls.find((c) => c.method === "POST")?.body).toEqual({ name: "Short job", role: "Agent", ends_in_days: 12 });
  });

  it("offers only the roles a key of this person may have, and none when there is none", async () => {
    showApp("/inbox/projects/sample/keys", routes({ ...KEYS([]), roles: [{ name: "Agent", givable: false, suggested: true }] }, {}, "Reviewer"));
    const make = (await screen.findByRole("button", { name: "Make a key" })) as HTMLButtonElement;
    expect(make.disabled).toBe(true);
  });

  it("turns a key off after asking, and says whose it is when it is someone else's", async () => {
    let off = false;
    const bobs = () => key("k2", "Bob's CI", { yours: false, person: { name: "Bob Builder", email: "bob@example.com" }, state: off ? "turned_off" : "working" });
    const server = showApp(
      "/inbox/projects/sample/keys",
      routes(KEYS([], true), {
        "GET /api/projects/sample/keys": () => ({ body: KEYS([key("k1", "Laptop agent"), bobs()], true) }),
        "DELETE /api/projects/sample/keys/k2": () => {
          off = true;
          return { status: 204 };
        },
      }, "Admin"),
    );
    await userEvent.click(await screen.findByRole("tab", { name: /Everyone's/ }));
    expect(screen.getByRole("columnheader", { name: "Person" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Turn off Bob's CI" }));
    const dialog = await screen.findByRole("dialog", { name: "Turn off Bob's CI?" });
    expect(dialog.textContent).toContain("It belongs to Bob Builder.");
    await userEvent.click(within(dialog).getByRole("button", { name: "Turn off" }));
    await waitFor(() => expect(server.calls.some((c) => c.method === "DELETE" && c.path === "/api/projects/sample/keys/k2")).toBe(true));
    // The list is read again at once, so the key shows as turned off.
    await waitFor(() => expect(screen.getByText("Bob's CI").closest("tr")!.textContent).toContain("Turned off"));
  });

  it("shows one's own keys first, and everyone's behind a switch for those with `keys`", async () => {
    showApp("/inbox/projects/sample/keys", routes(KEYS([key("k1", "Laptop agent"), key("k2", "Bob's CI", { yours: false, person: { name: "Bob Builder", email: "bob@example.com" } })], true), {}, "Admin"));
    await screen.findByText("Laptop agent");
    expect(screen.queryByText("Bob's CI")).toBeNull();
    expect(screen.queryByRole("columnheader", { name: "Person" })).toBeNull();
    await userEvent.click(screen.getByRole("tab", { name: /Everyone's/ }));
    expect(await screen.findByText("Bob's CI")).toBeTruthy();
  });

  it("finds a key among many, in pages", async () => {
    const many = Array.from({ length: 14 }, (_, i) => key(`k${i}`, `Agent ${String(i + 1).padStart(2, "0")}`));
    showApp("/inbox/projects/sample/keys", routes(KEYS(many)));
    await screen.findByText("Agent 01");
    expect(screen.queryByText("Agent 11")).toBeNull();
    await userEvent.type(screen.getByRole("searchbox", { name: "Find a key" }), "Agent 12");
    expect(await screen.findByText("Agent 12")).toBeTruthy();
    expect(screen.queryByText("Agent 01")).toBeNull();
  });

  it("says when the keys could not be read, with a way to try again", async () => {
    let first = true;
    showApp("/inbox/projects/sample/keys", routes(null, { "GET /api/projects/sample/keys": () => (first ? ((first = false), refusal(500, "server_error", "Something went wrong on the Pinpoint server.")) : { body: KEYS([key("k1", "Laptop agent")]) }) }));
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Laptop agent")).toBeTruthy();
  });

  it("writes keys made and turned off in the record as sentences", () => {
    const base = { project: "sample", before: null, at: AT };
    expect(changeWords({ ...base, what: "key_made", by: { name: "Ada Lovelace" }, about: { name: "Ada Lovelace", email: "ada@example.com" }, role: "Agent", note: "Laptop agent" })).toBe("Ada Lovelace made the key “Laptop agent” with the Agent role.");
    expect(changeWords({ ...base, what: "key_turned_off", by: { name: "Ada Lovelace" }, about: { name: "Bob Builder", email: "bob@example.com" }, role: "Agent", note: "CI" })).toBe("Ada Lovelace turned off Bob Builder's key “CI”.");
    expect(changeWords({ ...base, what: "key_turned_off", by: { name: "Bob Builder" }, about: { name: "Bob Builder", email: "bob@example.com" }, role: "Agent", note: "CI" })).toBe("Bob Builder turned off the key “CI”.");
  });
});
