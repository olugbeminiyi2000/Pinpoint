import { afterEach, describe, expect, it, vi } from "vitest";
import { exampleNewComment } from "@pinpointjs/shared/testing";
import type { Comment } from "@pinpointjs/shared";
import { apiClient, SendError, type ApiClient as WholeClient, type NewExtra } from "../api-client";

type ApiClient = Pick<WholeClient, "project" | "createComment" | "uploadPicture" | "signOut"> & { addExtra?: WholeClient["addExtra"] };
const withExtras = (api: ApiClient) => ({ addExtra: async () => {}, ...api });
import { makeOutbox, PICTURE_TRIES, type Sending } from "../outbox";
import type { Picture } from "../../picture/take-pictures";

const SERVER = "http://localhost:3475";
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("the API client", () => {
  it("says a lost network is worth trying again", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const error = await apiClient(SERVER, "sample").project().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SendError);
    expect((error as SendError).retry).toBe(true);
    expect((error as SendError).message).toBe("Pinpoint can't connect right now.");
  });
  it("says when the server runs but the page's address is not the project's (D-191)", async () => {
    const fetched = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.mode === "no-cors") return new Response(null, { status: 200 });
      throw new TypeError("Failed to fetch");
    });
    globalThis.fetch = fetched as unknown as typeof fetch;
    vi.stubGlobal("location", { origin: "http://127.0.0.1:3000" });
    const error = (await apiClient(SERVER, "sample").project().catch((e: unknown) => e)) as SendError;
    vi.unstubAllGlobals();
    expect(error.message).toBe(`Pinpoint isn't set up for this address (http://127.0.0.1:3000). Add it in Pinpoint's inbox, in the project's Settings, under Where the app runs.`);
    expect(error.retry).toBe(true);
    expect(fetched.mock.calls[1]![0]).toBe(`${SERVER}/health`);
  });
  it("passes on the server's own words when it refuses, and does not try again", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(answer(400, { error: { code: "too_long", message: "The comment was not saved. It is too long." } }));
    const error = (await apiClient(SERVER, "sample").createComment(exampleNewComment()).catch((e: unknown) => e)) as SendError;
    expect(error.message).toBe("The comment was not saved. It is too long.");
    expect(error.retry).toBe(false);
  });
  it("does not try again once today's comments are used up, but does when only asked to slow down (9.5)", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(answer(429, { error: { code: "daily_limit", message: "The comment was not saved. You have sent 100 comments." } }));
    const used = (await apiClient(SERVER, "sample").createComment(exampleNewComment()).catch((e: unknown) => e)) as SendError;
    expect(used).toMatchObject({ retry: false, code: "daily_limit", message: "The comment was not saved. You have sent 100 comments." });
    globalThis.fetch = vi.fn().mockResolvedValue(answer(429, { error: { code: "too_many", message: "Slow down." } }));
    expect(((await apiClient(SERVER, "sample").createComment(exampleNewComment()).catch((e: unknown) => e)) as SendError).retry).toBe(true);
  });
  it("tries again when the server has a problem of its own", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(answer(503, null));
    const error = (await apiClient(SERVER, "sample").project().catch((e: unknown) => e)) as SendError;
    expect(error.retry).toBe(true);
  });
  it("refuses an answer missing what the widget reads", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(answer(201, { id: "x" }));
    const error = (await apiClient(SERVER, "sample").createComment(exampleNewComment()).catch((e: unknown) => e)) as SendError;
    expect(error.message).toMatch(/needs updating/);
  });
  it("sends the widget's sign-in with each call to the server, read at each call", async () => {
    const calls: [string, RequestInit][] = [];
    globalThis.fetch = vi.fn(async (url: string, init: RequestInit) => {
      calls.push([url, init]);
      return answer(200, { key: "sample", comment_max_chars: 4000 });
    }) as unknown as typeof fetch;
    let token: string | null = null;
    const api = apiClient(SERVER, "sample", () => token);
    await api.project();
    expect(new Headers(calls[0]![1].headers).has("authorization")).toBe(false);
    token = "ppw_abc";
    await api.project();
    expect(new Headers(calls[1]![1].headers).get("authorization")).toBe("Bearer ppw_abc");
  });
  it("sends the picture's bytes without the sign-in: the upload address is its own permission", async () => {
    const calls: [string, RequestInit][] = [];
    globalThis.fetch = vi.fn(async (url: string, init: RequestInit) => {
      calls.push([url, init]);
      return calls.length === 1 ? answer(201, { upload_url: `${SERVER}/api/uploads/T`, expires_at: new Date().toISOString() }) : new Response(null, { status: 204 });
    }) as unknown as typeof fetch;
    await apiClient(SERVER, "sample", () => "ppw_abc").uploadPicture("SAMPLE-1", picture);
    expect(new Headers(calls[0]![1].headers).get("authorization")).toBe("Bearer ppw_abc");
    expect(new Headers(calls[1]![1].headers).has("authorization")).toBe(false);
  });
  it("asks to sign in when the server wants it, and keeps the comment to try again once signed in", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(answer(401, { error: { code: "signed_out", message: "Sign in first." } }));
    const error = (await apiClient(SERVER, "sample").createComment(exampleNewComment()).catch((e: unknown) => e)) as SendError;
    expect(error).toMatchObject({ message: "Sign in to leave comments on this app.", retry: true, signedOut: true });
    globalThis.fetch = vi.fn().mockResolvedValue(answer(401, { error: { code: "widget_signed_out", message: "Your Pinpoint sign-in on this page ran out." } }));
    const ended = (await apiClient(SERVER, "sample", () => "ppw_abc").project().catch((e: unknown) => e)) as SendError;
    expect(ended).toMatchObject({ message: "Your Pinpoint sign-in on this page ran out.", retry: true, signedOut: true });
    globalThis.fetch = vi.fn().mockResolvedValue(answer(401, { error: { code: "other", message: "No." } }));
    const other = (await apiClient(SERVER, "sample").project().catch((e: unknown) => e)) as SendError;
    expect(other).toMatchObject({ retry: false, signedOut: false });
  });
  it("signs out by ending the sign-in it sends", async () => {
    const calls: [string, RequestInit][] = [];
    globalThis.fetch = vi.fn(async (url: string, init: RequestInit) => {
      calls.push([url, init]);
      return new Response(null, { status: 204 });
    }) as unknown as typeof fetch;
    await apiClient(SERVER, "sample", () => "ppw_abc").signOut();
    expect(calls[0]![0]).toBe(`${SERVER}/api/projects/sample/widget-token`);
    expect(calls[0]![1].method).toBe("DELETE");
    expect(new Headers(calls[0]![1].headers).get("authorization")).toBe("Bearer ppw_abc");
  });
  it("sends a picture in two steps: an upload address, then the bytes", async () => {
    const calls: [string, RequestInit][] = [];
    globalThis.fetch = vi.fn(async (url: string, init: RequestInit) => {
      calls.push([url, init]);
      return calls.length === 1 ? answer(201, { upload_url: `${SERVER}/api/uploads/T`, expires_at: new Date().toISOString() }) : answer(201, { id: "p" });
    }) as unknown as typeof fetch;
    const blob = new Blob([new Uint8Array(10)], { type: "image/webp" });
    await apiClient(SERVER, "sample").uploadPicture("SAMPLE-1", { kind: "close_up", blob, width: 10, height: 5, mixed: true });
    expect(JSON.parse(calls[0]![1].body as string)).toMatchObject({ comment: "SAMPLE-1", kind: "close_up", bytes: 10, mixed: true, content_type: "image/webp" });
    expect(calls[1]![0]).toBe(`${SERVER}/api/uploads/T`);
    expect(calls[1]![1].method).toBe("PUT");
  });
});

describe("the API client's calls for the pins (6.6, D-157)", () => {
  const full = { number: "SAMPLE-3", status: "open", kind: "bug", text: "Broken", created_at: "2026-12-01T10:00:00.000Z", author: { name: "Rita" }, thread: [], steps: [], anchor: { pp_id: "x" }, page: { url: "http://localhost:3461/" } };
  const pin = { ...full, title: null, anchor: { selector: "main" }, mine: { made: false, claimed: false, passed: false }, close_up: null };
  const answering = (body: unknown, status = 200) => {
    const calls: { url: string; method: string; auth: string | undefined; body: unknown }[] = [];
    globalThis.fetch = vi.fn(async (url: string, init: RequestInit) => {
      const headers = (init.headers ?? {}) as Record<string, string>;
      calls.push({ url, method: init.method ?? "GET", auth: headers.authorization, body: init.body ? JSON.parse(init.body as string) : undefined });
      return answer(status, body);
    }) as unknown as typeof fetch;
    return calls;
  };
  const api = () => apiClient(SERVER, "sample", () => "ppw_abc");

  it("reads the page's pins for the place it runs in, signed in, and says whether there are more", async () => {
    const calls = answering({ items: [pin], more: true });
    expect(await api().pins("demo", "/orders?id=7")).toEqual({ items: [pin], more: true });
    expect(calls[0]).toMatchObject({ url: `${SERVER}/api/projects/sample/pins?env=demo&page=%2Forders%3Fid%3D7`, method: "GET", auth: "Bearer ppw_abc" });
    answering({ items: [pin], more: "yes" });
    expect((await api().pins("demo", "/")).more).toBe(false);
  });
  it("reads what the person holds, keeping only words", async () => {
    const calls = answering({ permissions: ["view", "reply", 7] });
    expect(await api().permissions()).toEqual(["view", "reply"]);
    expect(calls[0]).toMatchObject({ url: `${SERVER}/api/projects/sample/access`, auth: "Bearer ppw_abc" });
  });
  it("reads what the new-comment box may offer: the permissions and the most links and images (D-169)", async () => {
    answering({ permissions: ["view", "pass_on"], extras_most: 3 });
    expect(await api().access()).toEqual({ permissions: ["view", "pass_on"], extrasMost: 3, look: null });
    answering({ permissions: ["view"] });
    expect((await api().access()).extrasMost).toBe(0);
  });
  it("reads the person's appearance with the access, and saves a new one through the project (D-180)", async () => {
    const colours = { accent: "light-dark(#0f766e, #2dd4bf)" };
    answering({ permissions: ["view"], appearance: { theme: "dark", accent: "#0f766e" }, colours });
    expect((await api().access()).look).toEqual({ theme: "dark", accent: "#0f766e", colours });
    answering({ permissions: ["view"], appearance: { theme: "sepia", accent: 3 }, colours: "x" });
    expect((await api().access()).look).toBeNull();
    answering({ permissions: ["view"], appearance: { theme: "light", accent: 3 }, colours: "x" });
    expect((await api().access()).look).toEqual({ theme: "light", accent: null, colours: null });
    const calls = answering({});
    await api().saveAppearance("light", "#0f766e");
    expect(calls).toEqual([{ url: `${SERVER}/api/projects/sample/appearance`, method: "PUT", auth: "Bearer ppw_abc", body: { theme: "light", accent: "#0f766e" } }]);
  });
  it("adds a link to a comment in one call, signed in (D-169)", async () => {
    const calls = answering({});
    await api().addExtra("SAMPLE-3", { kind: "link", url: "https://example.com/a", label: null });
    expect(calls).toEqual([{ url: `${SERVER}/api/comments/SAMPLE-3/links`, method: "POST", auth: "Bearer ppw_abc", body: { url: "https://example.com/a", label: null } }]);
  });
  it("adds an image in two steps, asking for an address and then sending its bytes there (D-169)", async () => {
    const calls: [string, RequestInit][] = [];
    globalThis.fetch = vi.fn(async (url: string, init: RequestInit) => {
      calls.push([url, init]);
      return calls.length === 1 ? answer(201, { upload_url: `${SERVER}/api/uploads/extras/T`, expires_at: "2026-12-28T10:00:00.000Z" }) : answer(201, {});
    }) as unknown as typeof fetch;
    const blob = new Blob([new Uint8Array(12)], { type: "image/webp" });
    await api().addExtra("SAMPLE-3", { kind: "image", blob, width: 8, height: 6, name: "mock.png" });
    expect(calls[0]![0]).toBe(`${SERVER}/api/comments/SAMPLE-3/images`);
    expect(JSON.parse(calls[0]![1].body as string)).toEqual({ width: 8, height: 6, bytes: 12, content_type: "image/webp" });
    expect(calls[1]![0]).toBe(`${SERVER}/api/uploads/extras/T`);
    expect(calls[1]![1]).toMatchObject({ method: "PUT", body: blob });
  });
  it("sends each action to its own address: a fix with its commit, a pass with who to, the rest as a change of status", async () => {
    const commit = "a".repeat(40);
    const calls = answering(full);
    await api().act("SAMPLE-3", "fix", { commit, note: "Moved it" });
    await api().act("SAMPLE-3", "pass", { to: "p-1", note: "Yours" });
    await api().act("SAMPLE-3", "claim", {});
    await api().act("SAMPLE-3", "wont_do", { text: "Not a bug" });
    await api().reply("SAMPLE-3", "On it");
    expect(calls.map((c) => [c.method, c.url.slice(SERVER.length), c.body])).toEqual([
      ["POST", "/api/comments/SAMPLE-3/fix", { commit, note: "Moved it" }],
      ["POST", "/api/comments/SAMPLE-3/pass", { to: "p-1", note: "Yours" }],
      ["POST", "/api/comments/SAMPLE-3/status", { action: "claim" }],
      ["POST", "/api/comments/SAMPLE-3/status", { action: "wont_do", text: "Not a bug" }],
      ["POST", "/api/comments/SAMPLE-3/replies", { text: "On it" }],
    ]);
    expect(calls.every((c) => c.auth === "Bearer ppw_abc")).toBe(true);
  });
  it("reads one comment in full, who it can be passed to, and a picture's address", async () => {
    let calls = answering(full);
    expect((await api().comment("SAMPLE-3")).number).toBe("SAMPLE-3");
    expect(calls[0]!.url).toBe(`${SERVER}/api/comments/SAMPLE-3`);
    calls = answering({ items: [{ id: "p-1", name: "Dana" }] });
    expect(await api().passTargets()).toEqual([{ id: "p-1", name: "Dana" }]);
    expect(calls[0]!.url).toBe(`${SERVER}/api/projects/sample/pass-to`);
    calls = answering({ url: `${SERVER}/files/T`, expires_at: "x" });
    expect(await api().pictureAddress("f-1")).toBe(`${SERVER}/files/T`);
    expect(calls[0]!.url).toBe(`${SERVER}/api/files/f-1`);
  });
  it("asks for a reload when an answer is not what this widget understands", async () => {
    const odd = async (body: unknown, ask: () => Promise<unknown>) => {
      answering(body);
      expect(((await ask().catch((e: unknown) => e)) as SendError).message).toBe("Pinpoint needs updating. Please reload the page.");
    };
    await odd({ items: "none" }, () => api().pins("demo", "/"));
    await odd({ items: [{ ...pin, anchor: null }] }, () => api().pins("demo", "/"));
    await odd({ items: [{ ...pin, mine: undefined }] }, () => api().pins("demo", "/"));
    await odd({ items: [{ ...pin, number: 3 }] }, () => api().pins("demo", "/"));
    await odd({ ...full, thread: null }, () => api().comment("SAMPLE-3"));
    await odd({ ...full, author: "Rita" }, () => api().comment("SAMPLE-3"));
    await odd({ ...full, steps: null }, () => api().comment("SAMPLE-3"));
    await odd({ ...full, anchor: null }, () => api().comment("SAMPLE-3"));
    await odd({ ...full, page: { title: "x" } }, () => api().comment("SAMPLE-3"));
    await odd({ ...full, status: undefined }, () => api().act("SAMPLE-3", "claim", {}));
    await odd({ permissions: "view" }, () => api().permissions());
    await odd({ items: [{ id: "p-1" }] }, () => api().passTargets());
    await odd({ address: "x" }, () => api().pictureAddress("f-1"));
  });
});

const made = { number: "SAMPLE-7" } as Comment;
const picture: Picture = { kind: "close_up", blob: new Blob(["x"]), width: 1, height: 1, mixed: false };
const noWait = () => Promise.resolve();
const run = (api: ApiClient, pictures: Picture[] = [], extras: NewExtra[] = []) =>
  new Promise<Sending[]>((resolve) => {
    const seen: Sending[] = [];
    makeOutbox(withExtras(api), noWait, null).send({ comment: exampleNewComment(), pictures: Promise.resolve(pictures), extras }, (s) => {
      seen.push(s);
      if (s.state !== "sending") resolve(seen);
    });
  });

describe("the outbox (design.md 6.5)", () => {
  it("reports pictures that could not be captured while keeping the comment", async () => {
    const api = { createComment: async () => made, uploadPicture: vi.fn(), addExtra: vi.fn() };
    const final = await new Promise<Sending>((resolve) => {
      makeOutbox(api, noWait, null).send({ comment: exampleNewComment(), pictures: Promise.resolve([]), expectedPictures: 2 }, (status) => {
        if (status.state !== "sending") resolve(status);
      });
    });
    expect(final).toMatchObject({ state: "sent", number: "SAMPLE-7", missingPictures: 2 });
    expect(api.uploadPicture).not.toHaveBeenCalled();
  });

  it("waits for a comment still being finished, and sends the finished one (D-073)", async () => {
    const sent: unknown[] = [];
    const api: ApiClient = {
      project: vi.fn(),
      createComment: async (c) => {
        sent.push(c.anchor.usage_chain);
        return made;
      },
      signOut: vi.fn(),
      uploadPicture: async () => {},
    };
    let finish: (c: ReturnType<typeof exampleNewComment>) => void = () => {};
    const later = new Promise<ReturnType<typeof exampleNewComment>>((resolve) => (finish = resolve));
    const seen: Sending[] = [];
    makeOutbox(withExtras(api), noWait, null).send({ comment: later, pictures: Promise.resolve([]) }, (s) => seen.push(s));
    await Promise.resolve();
    expect(seen.map((s) => s.state)).toEqual(["sending"]);
    expect(sent).toEqual([]);
    const base = exampleNewComment();
    finish({ ...base, anchor: { ...base.anchor, usage_chain: ["figure-card"], fiber_found: true } });
    await vi.waitFor(() => expect(seen.at(-1)?.state).toBe("sent"));
    expect(sent).toEqual([["figure-card"]]);
  });

  it("tries again with the same comment, so a lost answer never makes a second one", async () => {
    const sent: string[] = [];
    let tries = 0;
    const api: ApiClient = {
      project: vi.fn(),
      createComment: async (c) => {
        sent.push(c.client_id);
        if (++tries < 3) throw new SendError("The Pinpoint server cannot be reached.", true);
        return made;
      },
      signOut: vi.fn(),
      uploadPicture: async () => {},
    };
    const seen = await run(api);
    expect(sent).toHaveLength(3);
    expect(new Set(sent).size).toBe(1);
    expect(seen.at(-1)).toEqual({ state: "sent", number: "SAMPLE-7", missingPictures: 0, screenLeftOut: false, missingExtras: 0 });
    expect(seen.some((s) => s.state === "sending" && s.problem !== null)).toBe(true);
  });
  it("stops at once when the server refuses the comment", async () => {
    const create = vi.fn().mockRejectedValue(new SendError("Too long.", false));
    const seen = await run({ project: vi.fn(), createComment: create, signOut: vi.fn(), uploadPicture: vi.fn() });
    expect(create).toHaveBeenCalledTimes(1);
    expect(seen.at(-1)).toEqual({ state: "refused", problem: "Too long." });
  });
  it("says when it waits for the widget to be signed in, and sends once it is", async () => {
    let signedIn = false;
    const api: ApiClient = {
      project: vi.fn(),
      createComment: async () => {
        if (!signedIn) {
          signedIn = true;
          throw new SendError("Sign in to leave comments on this app.", true, true);
        }
        return made;
      },
      signOut: vi.fn(),
      uploadPicture: async () => {},
    };
    const seen = await run(api);
    expect(seen).toContainEqual({ state: "sending", tries: 2, problem: "Sign in to leave comments on this app.", signedOut: true });
    expect(seen.at(-1)).toEqual({ state: "sent", number: "SAMPLE-7", missingPictures: 0, screenLeftOut: false, missingExtras: 0 });
  });
  it("keeps the comment when a picture cannot be sent, and says so", async () => {
    const upload = vi.fn().mockRejectedValue(new SendError("down", true));
    const seen = await run({ project: vi.fn(), createComment: async () => made, signOut: vi.fn(), uploadPicture: upload }, [picture]);
    expect(upload).toHaveBeenCalledTimes(PICTURE_TRIES);
    expect(seen.at(-1)).toEqual({ state: "sent", number: "SAMPLE-7", missingPictures: 1, screenLeftOut: false, missingExtras: 0 });
  });

  it("says the whole-screen picture was left out when the project has used its space, without trying again (9.5)", async () => {
    const upload = vi.fn().mockRejectedValue(new SendError("The whole-screen picture was not kept.", false, false, "no_space"));
    const seen = await run({ project: vi.fn(), createComment: async () => made, signOut: vi.fn(), uploadPicture: upload }, [picture]);
    expect(upload).toHaveBeenCalledTimes(1);
    expect(seen.at(-1)).toEqual({ state: "sent", number: "SAMPLE-7", missingPictures: 0, screenLeftOut: true, missingExtras: 0 });
  });

  it("sends the links and images added in the box after the pictures, and counts one that cannot be sent (D-169)", async () => {
    const order: string[] = [];
    const link: NewExtra = { kind: "link", url: "https://example.com/frame", label: "Frame" };
    const image: NewExtra = { kind: "image", blob: new Blob(["w"], { type: "image/webp" }), width: 4, height: 3, name: "mock.png" };
    const addExtra = vi.fn(async (number: string, extra: NewExtra) => {
      order.push(`${number} ${extra.kind}`);
      if (extra.kind === "image") throw new SendError("down", true);
    });
    const seen = await run({ project: vi.fn(), createComment: async () => made, signOut: vi.fn(), uploadPicture: async () => void order.push("picture"), addExtra }, [picture], [link, image]);
    expect(order).toEqual(["picture", "SAMPLE-7 link", ...Array<string>(PICTURE_TRIES).fill("SAMPLE-7 image")]);
    expect(seen.at(-1)).toEqual({ state: "sent", number: "SAMPLE-7", missingPictures: 0, screenLeftOut: false, missingExtras: 1 });
  });
});
