// Shapes every part of the API shares: paged lists and errors (design.md 9.2, 9.3).
import { z } from "zod";
import { PAGE_SIZE_DEFAULT, PAGE_SIZE_MAX } from "../limits";
export { PAGE_SIZE_DEFAULT, PAGE_SIZE_MAX };

// A list is paged by cursor: each page gives `next`, passed back to get the page after it. This
// stays right when new items arrive between pages.
export const pageQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(PAGE_SIZE_MAX).default(PAGE_SIZE_DEFAULT),
  next: z.string().min(1).max(200).optional(),
});
export type PageQuery = z.infer<typeof pageQuerySchema>;

export function pageOf<T extends z.ZodType>(item: T) {
  return z.strictObject({ items: z.array(item), next: z.string().nullable() });
}
export type PageOf<T> = { items: T[]; next: string | null };

export { apiErrorSchema, type ApiError } from "./api-error-schema";
