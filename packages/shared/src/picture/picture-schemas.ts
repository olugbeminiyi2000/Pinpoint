import { z } from "zod";
import { PICTURE_MAX_BYTES, PICTURE_MAX_WIDTH, PICTURE_MAX_HEIGHT } from "../limits";
export { PICTURE_MAX_BYTES, PICTURE_MAX_WIDTH, PICTURE_MAX_HEIGHT };

export const pictureKindSchema = z.enum(["close_up", "screen"]);
export type PictureKind = z.infer<typeof pictureKindSchema>;

export const pictureSizeSchema = z.strictObject({
  width: z.number().int().positive().max(PICTURE_MAX_WIDTH),
  height: z.number().int().positive().max(PICTURE_MAX_HEIGHT),
  bytes: z.number().int().positive().max(PICTURE_MAX_BYTES),
});

export const uploadRequestSchema = pictureSizeSchema.extend({
  comment: z.string().min(1),
  kind: pictureKindSchema,
  mixed: z.boolean(),
  content_type: z.literal("image/webp"),
});
export type UploadRequest = z.infer<typeof uploadRequestSchema>;

export const uploadTicketSchema = z.strictObject({
  upload_url: z.url(),
  expires_at: z.iso.datetime(),
});
export type UploadTicket = z.infer<typeof uploadTicketSchema>;

export const pictureSchema = pictureSizeSchema.extend({
  id: z.uuid(),
  kind: pictureKindSchema,
  mixed: z.boolean(),
});
export type Picture = z.infer<typeof pictureSchema>;

export const fileTicketSchema = z.strictObject({
  url: z.url(),
  expires_at: z.iso.datetime(),
});
export type FileTicket = z.infer<typeof fileTicketSchema>;
