import { apiErrorSchema } from "@pinpointjs/shared/api-error";
import type * as z from "zod/mini";

export class ApiFailure extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number,
    readonly waitSeconds: number | null = null,
  ) {
    super(message);
  }
}

export const UNREACHABLE = "Pinpoint's server cannot be reached. Check it is running, then try again.";

async function call(method: string, path: string, body?: unknown): Promise<Response> {
  try {
    return await fetch(path, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? { Accept: "application/json" } : { Accept: "application/json", "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiFailure(UNREACHABLE, "unreachable", 0);
  }
}

async function failure(response: Response, what: string): Promise<ApiFailure> {
  try {
    const { error } = apiErrorSchema.parse(await response.json());
    const wait = response.status === 429 ? Number.parseInt(response.headers.get("Retry-After") ?? "", 10) : Number.NaN;
    return new ApiFailure(error.message, error.code, response.status, Number.isFinite(wait) && wait > 0 ? wait : null);
  } catch {
    return new ApiFailure(`${what} did not work: the server answered in a way Pinpoint does not know. Try again in a moment.`, "unknown", response.status);
  }
}

export async function request<T extends z.ZodMiniType>(method: string, path: string, schema: T, what: string, body?: unknown): Promise<z.infer<T>> {
  const response = await call(method, path, body);
  if (!response.ok) throw await failure(response, what);
  try {
    return schema.parse(await response.json());
  } catch {
    throw new ApiFailure(`${what} did not work: the server answered in a way Pinpoint does not know. Try again in a moment.`, "unknown", response.status);
  }
}

export async function send(method: string, path: string, what: string, body?: unknown): Promise<void> {
  const response = await call(method, path, body);
  if (!response.ok) throw await failure(response, what);
}

export function messageOf(error: unknown): string {
  return error instanceof ApiFailure ? error.message : UNREACHABLE;
}

export async function requestText(path: string, what: string): Promise<string> {
  let response: Response;
  try {
    response = await fetch(path, { credentials: "same-origin", headers: { Accept: "text/markdown, text/plain" } });
  } catch {
    throw new ApiFailure(UNREACHABLE, "unreachable", 0);
  }
  if (!response.ok) throw await failure(response, what);
  return response.text();
}

export async function upload<T extends z.ZodMiniType>(address: string, bytes: Blob, schema: T, what: string): Promise<z.infer<T>> {
  let response: Response;
  try {
    response = await fetch(new URL(address).pathname, { method: "PUT", credentials: "same-origin", headers: { Accept: "application/json", "Content-Type": bytes.type || "application/octet-stream" }, body: bytes });
  } catch {
    throw new ApiFailure(UNREACHABLE, "unreachable", 0);
  }
  if (!response.ok) throw await failure(response, what);
  try {
    return schema.parse(await response.json());
  } catch {
    throw new ApiFailure(`${what} did not work: the server answered in a way Pinpoint does not know. Try again in a moment.`, "unknown", response.status);
  }
}
