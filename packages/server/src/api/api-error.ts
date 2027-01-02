import type { ApiError } from "@pinpointjs/shared";
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { z } from "zod";

type Issues = Pick<z.core.$ZodError, "issues">;

export function refuse(c: Context, status: ContentfulStatusCode, code: string, message: string) {
  const body: ApiError = { error: { code, message } };
  return c.json(body, status);
}

export function describeIssue(error: Issues): string {
  const issue = error.issues[0];
  if (!issue) return "the request is not in the expected shape";
  const where = issue.path.join(".");
  return where ? `${where}: ${issue.message}` : issue.message;
}
