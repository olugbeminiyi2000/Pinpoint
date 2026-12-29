// The shape of the manifest, shared by the build plugin that writes it and the server, CLI and
// MCP server that read it (design.md 4.6). Each shape is a zod schema, and its type is read from
// the schema, so the check and the type can never disagree.
import { z } from "zod";
import { projectKeySchema } from "../project/project-key";

// "drawn": a tag that becomes a real element (<div>), stamped data-pp.
// "usage": a component being used (<Card>), stamped data-pp-at.
export const elementKindSchema = z.enum(["drawn", "usage"]);
export type ElementKind = z.infer<typeof elementKindSchema>;

// One stamped tag. Its id is the file's code followed by its position in `elements`.
export const pieceElementSchema = z.strictObject({
  line: z.number().int().positive(), // 1-based, as editors count
  col: z.number().int().nonnegative(), // 0-based, as Babel counts
  tag: z.string().min(1), // "span", "Card", "motion.div"
  kind: elementKindSchema,
  component: z.string().min(1).nullable(), // the component the tag sits in, read from the source
});
export type PieceElement = z.infer<typeof pieceElementSchema>;

// Base32 without i, l, o, u (design.md 4.3).
export const fileCodeSchema = z.string().regex(/^[0-9a-hjkmnp-tv-z]{8}$/, "a file code is 8 base32 characters");

// What one source file contributed to a build. The same file text always gives the same piece,
// so a piece is stored once under its fingerprint and shared by every build that has it.
export const pieceSchema = z.strictObject({
  file: z.string().min(1), // path from the app's folder, with forward slashes
  code: fileCodeSchema,
  elements: z.array(pieceElementSchema),
  // Components in a server file whose returned value is not a tag (`return children`): their
  // use cannot be passed on, so a brief lists their use sites from the manifest instead (4.4).
  noRoot: z.array(z.string().min(1)),
});
export type Piece = z.infer<typeof pieceSchema>;

// A git commit id: 40 hex characters (64 in a repository that uses SHA-256).
export const commitSchema = z.string().regex(/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/, "a commit is 40 hex characters");

export const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/, "a fingerprint is 64 hex characters");

// A build's manifest: a short list pointing at pieces by fingerprint (SHA-256 of the piece's text).
export const buildManifestSchema = z.strictObject({
  project: projectKeySchema,
  commit: commitSchema.nullable(), // null when not in git or no commit yet
  changed: z.boolean(), // the working copy had changes not in `commit`
  created_at: z.iso.datetime(),
  shared_folders: z.array(z.string().min(1)),
  files: z.record(fileCodeSchema, z.strictObject({ file: z.string().min(1), piece: sha256Schema })), // keyed by file code
});
export type BuildManifest = z.infer<typeof buildManifestSchema>;

// What CI sends to upload a build (M3 step 7): its manifest, which must name its commit, because
// comments find their build by the commit they were made on.
export const buildUploadSchema = buildManifestSchema.extend({ commit: commitSchema });
export type BuildUpload = z.infer<typeof buildUploadSchema>;

// The server's answer: the pieces it does not have yet, for CI to send next (D-018).
export const buildAnswerSchema = z.strictObject({
  commit: commitSchema,
  files: z.number().int().nonnegative(),
  missing: z.array(sha256Schema),
});
export type BuildAnswer = z.infer<typeof buildAnswerSchema>;

// The answer to one piece sent: stored now, or already there. When the build's last missing piece
// arrives, the comments made on it that were waiting get their places (`placed`).
export const pieceAnswerSchema = z.strictObject({
  fingerprint: sha256Schema,
  stored: z.boolean(),
  placed: z.number().int().nonnegative(),
});
export type PieceAnswer = z.infer<typeof pieceAnswerSchema>;
