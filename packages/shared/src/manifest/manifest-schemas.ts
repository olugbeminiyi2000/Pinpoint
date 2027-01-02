import { z } from "zod";
import { projectKeySchema } from "../project/project-key";

export const elementKindSchema = z.enum(["drawn", "usage"]);
export type ElementKind = z.infer<typeof elementKindSchema>;

export const pieceElementSchema = z.strictObject({
  line: z.number().int().positive(),
  col: z.number().int().nonnegative(),
  tag: z.string().min(1),
  kind: elementKindSchema,
  component: z.string().min(1).nullable(),
});
export type PieceElement = z.infer<typeof pieceElementSchema>;

export const fileCodeSchema = z.string().regex(/^[0-9a-hjkmnp-tv-z]{8}$/, "a file code is 8 base32 characters");

export const pieceSchema = z.strictObject({
  file: z.string().min(1),
  code: fileCodeSchema,
  elements: z.array(pieceElementSchema),
  noRoot: z.array(z.string().min(1)),
});
export type Piece = z.infer<typeof pieceSchema>;

export const commitSchema = z.string().regex(/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/, "a commit is 40 hex characters");

export const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/, "a fingerprint is 64 hex characters");

export const buildManifestSchema = z.strictObject({
  project: projectKeySchema,
  commit: commitSchema.nullable(),
  changed: z.boolean(),
  created_at: z.iso.datetime(),
  shared_folders: z.array(z.string().min(1)),
  files: z.record(fileCodeSchema, z.strictObject({ file: z.string().min(1), piece: sha256Schema })),
});
export type BuildManifest = z.infer<typeof buildManifestSchema>;

export const buildUploadSchema = buildManifestSchema.extend({ commit: commitSchema });
export type BuildUpload = z.infer<typeof buildUploadSchema>;

export const buildAnswerSchema = z.strictObject({
  commit: commitSchema,
  files: z.number().int().nonnegative(),
  missing: z.array(sha256Schema),
});
export type BuildAnswer = z.infer<typeof buildAnswerSchema>;

export const pieceAnswerSchema = z.strictObject({
  fingerprint: sha256Schema,
  stored: z.boolean(),
  placed: z.number().int().nonnegative(),
});
export type PieceAnswer = z.infer<typeof pieceAnswerSchema>;
