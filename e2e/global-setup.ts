import { request } from "@playwright/test";
import { OWN_ROUND, SERVER } from "./playwright.config";
import { allowTheApp } from "./tests/allow-app";

export default async function globalSetup(): Promise<void> {
  if (!OWN_ROUND) return;
  const api = await request.newContext({ baseURL: SERVER });
  await allowTheApp(api);
  await api.dispose();
}
