// The sample project allows the sample app at port 3461 (the server's seed). A round of its own runs
// the app at another port (playwright.config.ts), so that address is added to the project's app
// addresses, as an Admin does in Settings, before the app asks anything of the server.
import { expect, type APIRequestContext } from "@playwright/test";
import { APP } from "../playwright.config";

export async function allowTheApp(api: APIRequestContext): Promise<void> {
  const read = await api.get("/api/projects/sample/settings");
  expect(read.status(), await read.text()).toBe(200);
  const settings = (await read.json()) as { name: string; allowed_origins: string[]; shared_folders: string[] };
  const port = new URL(APP).port;
  const wanted = [APP, `http://127.0.0.1:${port}`].filter((address) => !settings.allowed_origins.includes(address));
  if (wanted.length === 0) return;
  const changed = await api.put("/api/projects/sample/settings", {
    data: { name: settings.name, allowed_origins: [...settings.allowed_origins, ...wanted], shared_folders: settings.shared_folders },
  });
  expect(changed.status(), await changed.text()).toBe(200);
}
