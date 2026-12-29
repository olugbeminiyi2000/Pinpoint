// Pictures in a folder on this machine (design.md 9.4, M1). Written whole then renamed into
// place, so a half-written picture is never read.
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { checkKey, type PictureStorage } from "./picture-storage";

export class DiskStorage implements PictureStorage {
  constructor(private readonly dir: string) {}

  private fileOf(key: string): string {
    return path.join(this.dir, ...checkKey(key).split("/"));
  }

  async save(key: string, bytes: Uint8Array): Promise<void> {
    const file = this.fileOf(key);
    await fs.mkdir(path.dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    await fs.writeFile(temp, bytes, { flag: "wx" });
    try {
      await fs.link(temp, file); // fails if the key is already there, which keeps the first
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    } finally {
      await fs.rm(temp, { force: true });
    }
  }

  async read(key: string): Promise<Uint8Array | null> {
    try {
      const bytes = await fs.readFile(this.fileOf(key));
      return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }

  async remove(key: string): Promise<void> {
    await fs.rm(this.fileOf(key), { force: true });
  }
}
