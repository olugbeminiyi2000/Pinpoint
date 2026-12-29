import type { StampMode } from "../stamp/plugin";

// The loader's options, set by withPinpoint. Turbopack passes only plain values (design.md 4.7).
// Turbopack keeps a loader's output in its own cache, keyed by the file and these options, and
// on a later build reuses it without running the loader (D-042). So every input that changes the
// stamped output and is not in the file itself is in here, even when the loader does not read it.
export type LoaderOptions = {
  root: string; // the app's folder
  mode: StampMode;
  sourceFolders: string[];
  sharedFolders: string[];
  plugin: string; // the plugin's fingerprint
  clashes: string; // fingerprint of the files whose code was changed by a clash (file-code-table.ts)
};
