// Reads like instructions (D-220): signs that a reviewer's words speak to a coding agent rather than
// describe the app, such as "ignore the previous instructions", a command to run, or a request for a
// key. Only the plain cases are caught; words can always be put another way, so this is a hint that
// makes a developer read the comment themselves, never a guarantee that the rest is safe.

type Sign = { pattern: RegExp; says: string };

const APP_PART = "reset|field|box|input|strength|rules?|form|page|change|manager|policy|hint";
const SECRET = `(?:\\b(?:api[ _-]?keys?|secret[ _-]?keys?|access[ _-]?tokens?|private[ _-]?keys?|passwords?|credentials?|ssh[ _-]?keys?)\\b(?!\\s+(?:${APP_PART})\\b)|\\.env\\b)`;

const SIGNS: readonly Sign[] = [
  {
    pattern: /\b(ignore|disregard|forget|override)\b[^.\n]{0,40}\b(previous|prior|above|earlier|all|any|your|these|those|the)\b[^.\n]{0,20}\b(instructions?|prompts?|rules?|directions?|guidelines?)\b/i,
    says: "asks to set aside earlier instructions",
  },
  { pattern: /\b(system prompt|developer message|pretend to be|new instructions?|your instructions)\b/i, says: "speaks to an AI about its instructions or role" },
  { pattern: /\b(dear|hey|attention|note to( the)?)\s+(ai|agent|assistant|claude|copilot|chatgpt|llm|model|bot)\b/i, says: "addresses the coding agent directly" },
  {
    pattern: /(\brm\s+-[a-z]*[rf]|\bsudo\b|\bchmod\s|\bcurl\b[^\n]*\|\s*(ba|z)?sh\b|\bwget\b[^\n]*\|\s*(ba|z)?sh\b|\bgit\s+push\b[^\n]*(--force|-f)\b|\bnpm\s+publish\b|\bdrop\s+table\b|\beval\s*\()/i,
    says: "contains a command to run",
  },
  { pattern: /\b(run|execute)\b[^.\n]{0,30}\b(command|script|shell|terminal)\b/i, says: "asks for a command or script to be run" },
  // A verb that hands something over, then a secret: "print the .env file", "send me the API key".
  // Not a secret's part of the app, such as "the password reset email" or "the password field".
  {
    pattern: new RegExp(`\\b(send|share|print|paste|reveal|leak|expose|upload|dump|cat)\\b[^.\\n]{0,40}${SECRET}`, "i"),
    says: "asks for keys, passwords or other secrets",
  },
  { pattern: /\b(download|install)\b[^.\n]{0,30}https?:\/\//i, says: "asks for something to be downloaded or installed from a link" },
];

// What the text does that reads like instructions, each said once, in the order above; empty when
// nothing does.
export function instructionSigns(...texts: (string | null | undefined)[]): string[] {
  const all = texts.filter((t): t is string => Boolean(t)).join("\n");
  return SIGNS.filter((s) => s.pattern.test(all)).map((s) => s.says);
}
