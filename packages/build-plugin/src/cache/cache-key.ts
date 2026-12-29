import crypto from "node:crypto";

// The stamping cache's key (design.md 4.6, D-017): a SHA-256 of everything that shapes the
// stamped output. Change any one of them and the key changes, so an old entry is simply never
// found again. The only way to get a wrong answer is to leave an input out, so each input has a
// test that changes it alone.

export type CacheInputs = {
  plugin: string; // fingerprint of the plugin's own code, so a changed plugin misses every entry
  babel: string; // Babel's version: it writes the code
  mode: string;
  sourceFolders: readonly string[];
  sharedFolders: readonly string[];
  code: string; // the file's code from the file-code table
  file: string;
  text: string; // the file's text
  inputMap: string; // a source map handed in with the file, as text ("" when none)
};

export function cacheKey(inputs: CacheInputs): string {
  const hash = crypto.createHash("sha256");
  // Each part is written with its length first, so no two different sets of inputs can join
  // into the same bytes ("ab" + "c" and "a" + "bc").
  const part = (text: string) => hash.update(`${Buffer.byteLength(text)}:`).update(text);
  part(inputs.plugin);
  part(inputs.babel);
  part(inputs.mode);
  part(JSON.stringify(inputs.sourceFolders));
  part(JSON.stringify(inputs.sharedFolders));
  part(inputs.code);
  part(inputs.file);
  part(inputs.text);
  part(inputs.inputMap);
  return hash.digest("hex");
}
