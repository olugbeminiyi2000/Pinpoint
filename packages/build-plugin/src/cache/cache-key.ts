import crypto from "node:crypto";

export type CacheInputs = {
  plugin: string;
  babel: string;
  mode: string;
  sourceFolders: readonly string[];
  sharedFolders: readonly string[];
  code: string;
  file: string;
  text: string;
  inputMap: string;
};

export function cacheKey(inputs: CacheInputs): string {
  const hash = crypto.createHash("sha256");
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
