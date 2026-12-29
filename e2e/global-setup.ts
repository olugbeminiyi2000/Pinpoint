// Before the tests: on a round of its own, the sample project allows the app's own address (the
// server runs in local mode, where the computer's person may change settings).
import { request } from "@playwright/test";
import { OWN_ROUND, SERVER } from "./playwright.config";
import { allowTheApp } from "./tests/allow-app";

export default async function globalSetup(): Promise<void> {
  if (!OWN_ROUND) return;
  const api = await request.newContext({ baseURL: SERVER });
  await allowTheApp(api);
  await api.dispose();
}
