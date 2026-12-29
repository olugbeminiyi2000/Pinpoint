// Screen tests wait for what a page shows with findBy..., 1 second by default. Alone, every inbox
// page appears well within that; inside the full run, beside the server's database tests, a page
// took longer and 7 tests failed only for that (23 Dec 2026). A missing element still fails, after
// 5 seconds instead of 1. Only screen tests (with a document) load Testing Library.
if (typeof document !== "undefined") {
  const { configure } = await import("@testing-library/dom");
  configure({ asyncUtilTimeout: 5_000 });
}

// A module, so it may wait at the top (vitest runs setup files as modules).
export {};
