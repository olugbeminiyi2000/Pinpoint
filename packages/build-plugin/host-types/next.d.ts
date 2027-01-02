export type PinpointOptions = {
  project: string;
  sourceFolders?: readonly string[];
  sharedFolders?: readonly string[];
};

export function withPinpoint<T extends object>(nextConfig: T, options: PinpointOptions): T;
