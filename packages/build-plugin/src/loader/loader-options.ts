import type { StampMode } from "../stamp/plugin";

export type LoaderOptions = {
  root: string;
  mode: StampMode;
  sourceFolders: string[];
  sharedFolders: string[];
  plugin: string;
  clashes: string;
};
