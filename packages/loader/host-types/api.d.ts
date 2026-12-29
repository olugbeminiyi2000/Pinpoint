// The loader's types as a host app sees them (index.d.ts adds window.__pinpoint), shipped in the
// packed copy (tools/pack-for-host.mjs) in place of the source, which reaches into Pinpoint's own
// shared package. The type tests in src/__tests__/host-types.test.ts fail if these stop matching
// the source.

export type LoaderOptions = {
  project: string;
  server: string; // the Pinpoint server, such as http://localhost:3475
  // process.env.PINPOINT_BUILD_INFO, which withPinpoint writes into a review build.
  build?: string | undefined;
};

// Starts recording and wakes Pinpoint for anyone who turned it on (?pp=1); returns whether it woke.
export function startPinpoint(options: LoaderOptions): boolean;

// A value the host app tells Pinpoint about the page, saved with each comment: short plain values.
export type ContextValue = string | number | boolean | null;

// What a host app may use of window.__pinpoint, which exists only while Pinpoint is awake.
export type PinpointHub = {
  project: string;
  server: string;
  setContext(values: Record<string, ContextValue>): void;
};
