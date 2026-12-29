// The projects this server knows, made at start when missing. In M1 that is the sample app only;
// Owners add projects in the inbox from M3 (D-103). Its settings can be changed in the inbox, so a
// sample project that exists is kept as it is; saving it again only gives it roles if it has none.
import type { NewProject, Store } from "../store/store";

export const SAMPLE_PROJECT: NewProject = {
  key: "sample",
  name: "Fernleaf Goods (sample app)",
  allowedOrigins: ["http://localhost:3461", "http://127.0.0.1:3461"],
  sharedFolders: ["src/components", "src/hooks", "src/lib"],
};

export async function seedProjects(store: Store): Promise<void> {
  const found = await store.findProject(SAMPLE_PROJECT.key);
  await store.saveProject(
    found ? { key: found.key, name: found.name, allowedOrigins: found.allowedOrigins, sharedFolders: found.shared_folders } : SAMPLE_PROJECT,
  );
}
