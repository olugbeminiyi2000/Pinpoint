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
        writePiece(opts.manifestDir, rel, JSON.stringify({ file: rel, elements: result.metadata.ppElements || [], serverUses: result.metadata.ppServerUses }));
      }
      done(null, result.code, result.map || undefined);
    })
    .catch((err) => done(err));
};
