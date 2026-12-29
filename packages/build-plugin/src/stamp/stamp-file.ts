import { transformAsync } from "@babel/core";
import type { Piece } from "@pinpointjs/shared";
import { metadataOf, pinpointStampPlugin, type StampOptions } from "./plugin";

// Stamps one source file and makes its piece. Used by the loader, on a cache miss.

export type SourceMap = object;

export type Stamped = {
  code: string;
  map: SourceMap | null;
  piece: Piece | null; // null in dev mode, which writes no manifest (design.md 15)
};

// A quick text check before a full parse (design.md 4.8, A1): a file with no "<" followed by a
// letter or ">" cannot hold a JSX tag. A false "maybe" only costs a parse; a false "no" cannot
// happen, because every JSX tag starts that way.
export function mayHaveJsx(source: string): boolean {
  return /<[A-Za-z_$>]/.test(source);
}

export async function stampFile(source: string, options: StampOptions, inputMap?: SourceMap | null): Promise<Stamped> {
  const typescript = options.file.endsWith(".tsx") || options.file.endsWith(".ts");
  if (!mayHaveJsx(source)) {
    const piece = options.mode === "build" ? { file: options.file, code: options.code, elements: [], noRoot: [] } : null;
    return { code: source, map: inputMap ?? null, piece };
  }
  const result = await transformAsync(source, {
    filename: options.file,
    babelrc: false,
    configFile: false,
    sourceMaps: true,
    inputSourceMap: (inputMap ?? undefined) as never,
    // Keeps each line where it was, so line numbers in the stamped code match the source.
    retainLines: true,
    parserOpts: { plugins: typescript ? ["jsx", "typescript"] : ["jsx"] },
    plugins: [[pinpointStampPlugin, options]],
  });
  if (!result || result.code == null) throw new Error(`Pinpoint: Babel returned nothing for ${options.file}.`);
  const meta = metadataOf({ metadata: result.metadata ?? {} });
  const piece = options.mode === "build"
    ? { file: options.file, code: options.code, elements: meta.elements, noRoot: meta.serverUses.noRoot }
    : null;
  return { code: result.code, map: (result.map as SourceMap | null) ?? null, piece };
}
