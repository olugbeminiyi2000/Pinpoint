// Stamping spike: a webpack-style loader that Turbopack runs on the source folders' .tsx files
// (design.md 4.7). It runs the Babel plugin and, in build mode, writes one manifest piece.
// Turbopack has no emitFile, so the piece is written with plain fs, through the real
// writePiece from packages/build-plugin (compiled into ./dist by the steps in spikes/README.md),
// which gives every write its own name (D-015).
const path = require("node:path");
const babel = require("@babel/core");
const plugin = require("./pp-babel-plugin.cjs");
const { writePiece } = require("./dist/manifest/write-piece.js");

module.exports = function ppLoader(source, inputMap) {
  const done = this.async();
  const opts = this.getOptions ? this.getOptions() : {};
  const root = opts.root || process.cwd();
  const rel = path.relative(root, this.resourcePath).split(path.sep).join("/");
  babel
    .transformAsync(source, {
      filename: this.resourcePath,
      babelrc: false,
      configFile: false,
      sourceMaps: true,
      inputSourceMap: inputMap || undefined,
      retainLines: true,
      parserOpts: { plugins: ["jsx", "typescript"] },
      plugins: [[plugin, { relPath: rel, mode: opts.mode || "build", position: opts.position || "last", serverUses: opts.serverUses !== false }]],
    })
    .then((result) => {
      if (opts.manifestDir) {
        // No timing or other varying field: both passes of a file must write the same text.
        writePiece(opts.manifestDir, rel, JSON.stringify({ file: rel, elements: result.metadata.ppElements || [], serverUses: result.metadata.ppServerUses }));
      }
      done(null, result.code, result.map || undefined);
    })
    .catch((err) => done(err));
};
