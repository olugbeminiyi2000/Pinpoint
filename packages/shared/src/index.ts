// Types, zod schemas, the brief formatter, the anchor and scoring code (design.md 7, 8, 14.5).
// Every shape that crosses from one part of Pinpoint to another is a zod schema here, and its
// type is read from the schema (CLAUDE.md: never copy a type by hand).
export * from "./account/account-schemas";
export * from "./api/api-schemas";
export * from "./brief/format-brief";
export * from "./brief/instruction-signs";
export * from "./capture/anchor-schema";
export * from "./capture/build-info-schema";
export * from "./capture/element-id";
export * from "./capture/page-schema";
export * from "./capture/records-schemas";
export * from "./comment/action-schemas";
export * from "./comment/code-location-schema";
export * from "./comment/comment-schemas";
export * from "./comment/agent-clearing";
export * from "./comment/commit-words";
export * from "./comment/page-group";
export * from "./comment/search-words";
export * from "./comment/status-words";
export * from "./location/leading-location";
export * from "./location/readable-locations";
export * from "./location/manifest-locations";
export * from "./manifest/manifest-schemas";
export * from "./picture/picture-schemas";
export * from "./project/project-key";
export * from "./project/project-schemas";
