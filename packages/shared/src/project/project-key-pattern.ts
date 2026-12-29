// A project's key: short, lowercase, safe in an address and a file name ("sample", "shop"). Kept
// apart from the schemas, so the inbox can check a key without loading the full zod (D-093).
export const PROJECT_KEY_PATTERN = /^[a-z0-9][a-z0-9-]{0,31}$/;
