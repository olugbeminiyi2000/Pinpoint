import { transformSync, type PluginObj } from "@babel/core";
import { stampKind } from "../classify";
import { isClientFile, passUseIds, type ServerUsesReport } from "../server-uses";

// For tests: stamps a source the way the build plugin does, with readable ids "<tag>@<line>",
// and, unless `passOn` is false, adds the server pass-on in files without "use client".
// Used here and by the widget's tests, which run the result in real React.
export function stampPlugin(report: ServerUsesReport, passOn: boolean): PluginObj {
  let client = false;
  return {
    visitor: {
      Program(p) {
        client = isClientFile(p.node);
      },
      Function(p) {
        if (passOn && !client) passUseIds(p, report);
      },
      JSXOpeningElement(p, state) {
        void state;
        const kind = stampKind(p);
        if (kind === null || p.node.name.type === "JSXNamespacedName") return;
        const tag = p.node.name.type === "JSXIdentifier" ? p.node.name.name : "member";
        const attr = kind === "drawn" ? "data-pp" : "data-pp-at";
        p.node.attributes.push({
          type: "JSXAttribute",
          name: { type: "JSXIdentifier", name: attr },
          value: { type: "StringLiteral", value: `${tag}@${p.node.loc!.start.line}` },
        } as never);
      },
    },
  };
}

export function transform(source: string, passOn = true, typescript = false) {
  const report: ServerUsesReport = { components: 0, roots: 0, noRoot: [] };
  const code = transformSync(source, {
    babelrc: false,
    configFile: false,
    filename: typescript ? "x.tsx" : "x.jsx",
    parserOpts: { plugins: typescript ? ["jsx", "typescript"] : ["jsx"] },
    plugins: [stampPlugin(report, passOn)],
  })!.code!;
  return { code, report };
}

