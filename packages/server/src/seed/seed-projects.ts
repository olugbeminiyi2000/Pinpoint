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
