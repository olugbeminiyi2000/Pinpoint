// withPinpoint's types as a host app sees them, shipped in the packed copy (tools/pack-for-host.mjs)
// in place of the source, which reaches into Pinpoint's own shared package. The type tests in
// src/__tests__/host-types.test.ts fail if these stop matching the source.

export type PinpointOptions = {
  project: string;
  sourceFolders?: readonly string[]; // which folders to stamp; ["src"] if left out
  sharedFolders?: readonly string[]; // which of them hold shared parts
};

// Wraps next.config. It changes nothing unless PINPOINT_BUILD is "1" or "dev", which the
// pinpoint-build command sets.
export function withPinpoint<T extends object>(nextConfig: T, options: PinpointOptions): T;
