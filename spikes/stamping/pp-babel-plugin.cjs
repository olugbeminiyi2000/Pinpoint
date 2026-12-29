// Stamping spike: the smallest Babel plugin that stamps element ids (design.md 4.2, 4.3).
// Throwaway: the real one is written in packages/build-plugin in M1, with tests.
// Element or component, fragments, and the component a tag sits in come from the real, tested
// rules in packages/build-plugin/src/stamp/classify.ts (D-024), compiled into ./dist.
// Option `position`: "last" (default) writes the attribute after any {...props} spread, so a
// component's own use id cannot overwrite it (D-026); "first" is the old way, kept to compare.
const crypto = require("node:crypto");
const { stampKind, componentOf } = require("./dist/stamp/classify.js");
// Option `serverUses` (default on): in files without "use client", each component passes the
// use ids it received on to what it returns, so server components leave a trace (D-028).
const { isClientFile, passUseIds } = require("./dist/stamp/server-uses.js");

const ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz"; // 32 symbols, no i, l, o, u

// First 50 bits of SHA-256, written as 10 base32 characters (design.md 4.3).
function makeId(text) {
  const bytes = crypto.createHash("sha256").update(text).digest();
  let bits = 0n;
  for (let i = 0; i < 7; i++) bits = (bits << 8n) | BigInt(bytes[i]);
  bits >>= 6n; // 56 bits read, keep the first 50
  let out = "";
  for (let i = 0; i < 10; i++) {
    out = ALPHABET[Number(bits & 31n)] + out;
    bits >>= 5n;
  }
  return out;
}

function tagText(name) {
  if (name.type === "JSXIdentifier") return name.name;
  return tagText(name.object) + "." + name.property.name;
}

module.exports = function pinpointSpikePlugin({ types: t }) {
  return {
    name: "pinpoint-spike",
    pre(file) {
      file.metadata.ppElements = [];
      file.metadata.ppServerUses = { components: 0, roots: 0, noRoot: [] };
    },
    visitor: {
      Function(path, state) {
        if (state.opts.serverUses === false || isClientFile(state.file.ast.program)) return;
        passUseIds(path, state.file.metadata.ppServerUses);
      },
      JSXOpeningElement(path, state) {
        if (t.isJSXNamespacedName(path.node.name)) return; // React refuses them; nothing to stamp
        const kind = stampKind(path);
        if (kind === null) return; // a fragment
        const has = path.node.attributes.some(
          (a) => a.type === "JSXAttribute" && (a.name.name === "data-pp" || a.name.name === "data-pp-at"),
        );
        if (has) return;
        const loc = path.node.loc;
        if (!loc) return;
        const line = loc.start.line;
        const col = loc.start.column;
        const rel = state.opts.relPath;
        const attr = kind === "drawn" ? "data-pp" : "data-pp-at";
        const id = state.opts.mode === "dev" ? `${rel}:${line}:${col}` : makeId(`${rel}:${line}:${col}`);
        const attribute = t.jsxAttribute(t.jsxIdentifier(attr), t.stringLiteral(id));
        if (state.opts.position === "first") path.node.attributes.unshift(attribute);
        else path.node.attributes.push(attribute);
        state.file.metadata.ppElements.push({
          id, file: rel, line, col, tag: tagText(path.node.name), kind, component: componentOf(path),
        });
      },
    },
  };
};
module.exports.makeId = makeId;
