import { z } from "zod";
import { PROJECT_KEY_PATTERN } from "./project-key-pattern";

export { PROJECT_KEY_PATTERN };

export const projectKeySchema = z
  .string()
  .regex(PROJECT_KEY_PATTERN, "a project key is up to 32 lowercase letters, digits and dashes, starting with a letter or digit");
