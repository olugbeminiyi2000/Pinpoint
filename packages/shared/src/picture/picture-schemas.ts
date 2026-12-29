// Pictures of a comment (design.md 7.4, 9.4): a close-up of the element and, unless the reviewer
// turned it off, the whole screen. Each is uploaded on its own, after the comment is made, to a
// short-lived upload address, so large images never sit inside the comment's own request.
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
  comment: z.string().min(1), // the comment's number
  kind: pictureKindSchema,
  // The page changed on the screen while it was copied, twice running: parts may be from just
  // before or just after (D-063).
  mixed: z.boolean(),
  content_type: z.literal("image/webp"),
});
export type UploadRequest = z.infer<typeof uploadRequestSchema>;

// Where to send the picture's bytes (with PUT), and until when that address works.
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

// A short-lived address to view one picture (rule 4: pictures are private).
export const fileTicketSchema = z.strictObject({
  url: z.url(),
  expires_at: z.iso.datetime(),
});
export type FileTicket = z.infer<typeof fileTicketSchema>;
