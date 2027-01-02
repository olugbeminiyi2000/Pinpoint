import { PROJECT_KEY_PATTERN } from "@pinpointjs/shared";
import { DEFAULT_SOURCE_FOLDERS, normaliseFolder, SourceFolderError } from "./source-condition";

export type PinpointOptions = {
  project: string;
  sourceFolders?: readonly string[];
  sharedFolders?: readonly string[];
};

export type PinpointSettings = {
  project: string;
  sourceFolders: string[];
  sharedFolders: string[];
};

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
