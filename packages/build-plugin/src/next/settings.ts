import { PROJECT_KEY_PATTERN } from "@pinpointjs/shared";
import { DEFAULT_SOURCE_FOLDERS, normaliseFolder, SourceFolderError } from "./source-condition";

// What the host app tells withPinpoint (design.md 4.7).
export type PinpointOptions = {
  project: string;
  sourceFolders?: readonly string[]; // which folders to stamp; ["src"] if left out (D-013)
  sharedFolders?: readonly string[]; // which of them hold shared parts (4.5)
};

export type PinpointSettings = {
  project: string;
  sourceFolders: string[];
  sharedFolders: string[];
};

// "1" stamps for a build, with a manifest; "dev" stamps readable ids (design.md 15). Anything
// else, including nothing, leaves the app's build exactly as it was.
export type BuildSwitch = "build" | "dev" | null;

export function buildSwitch(value = process.env.PINPOINT_BUILD): BuildSwitch {
  if (value === "1") return "build";
  if (value === "dev") return "dev";
  return null;
}

export function settingsFrom(options: PinpointOptions): PinpointSettings {
  if (typeof options.project !== "string" || !PROJECT_KEY_PATTERN.test(options.project)) {
    throw new SourceFolderError(`Pinpoint: project "${String(options.project)}" must be up to 32 lowercase letters, digits and hyphens, such as "sample".`);
  }
  const sourceFolders = [...new Set((options.sourceFolders ?? DEFAULT_SOURCE_FOLDERS).map(normaliseFolder))];
  const sharedFolders = [...new Set((options.sharedFolders ?? []).map(normaliseFolder))];
  for (const shared of sharedFolders) {
    if (!sourceFolders.some((source) => shared === source || shared.startsWith(`${source}/`))) {
      throw new SourceFolderError(`Pinpoint: the shared folder "${shared}" is not inside a source folder (${sourceFolders.join(", ")}).`);
    }
  }
  return { project: options.project, sourceFolders, sharedFolders };
}
