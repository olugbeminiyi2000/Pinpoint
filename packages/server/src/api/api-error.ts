// Refused requests answer with one shape (apiErrorSchema in @pinpointjs/shared): a stable code for
// code to act on, and a plain-English message for a person.
import type { ApiError } from "@pinpointjs/shared";
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { z } from "zod";

// What a failed check of either zod edition carries (the API's shapes use full zod, sign-in's use
// zod/mini, D-093).
type Issues = Pick<z.core.$ZodError, "issues">;

export function refuse(c: Context, status: ContentfulStatusCode, code: string, message: string) {
  const body: ApiError = { error: { code, message } };
  return c.json(body, status);
}

// The first problem zod found, said plainly: "text: write what should change".
export function describeIssue(error: Issues): string {
  const issue = error.issues[0];
  if (!issue) return "the request is not in the expected shape";
  const where = issue.path.join(".");
  return where ? `${where}: ${issue.message}` : issue.message;
}
