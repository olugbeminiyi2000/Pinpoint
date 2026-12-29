import type { NodePath, PluginObj, PluginPass } from "@babel/core";
import * as t from "@babel/types";
import type { PieceElement } from "@pinpointjs/shared";
import { elementId } from "../ids/element-id";
import { componentOf, stampKind } from "./classify";
import { isClientFile, passUseIds, SERVER_CHAIN_ATTR, USE_ATTR, type ServerUsesReport } from "./server-uses";

// The Babel plugin that stamps every JSX tag of one file (design.md 4.2, 4.3):
//   an element (<div>) gets data-pp, a component use (<Card>) gets data-pp-at;
//   in a file without "use client", each component passes its use ids on as data-pp-sc (4.4).
// What it stamped is left in the file's metadata for the loader to write as the file's piece.

export const DRAWN_ATTR = "data-pp";

export type StampMode = "build" | "dev";

export type StampOptions = {
  file: string; // path from the app's folder, with forward slashes
  mode: StampMode;
  code: string; // the file's code from the file-code table; unused in dev mode
};

export type StampMetadata = {
  elements: PieceElement[];
  serverUses: ServerUsesReport;
};

type State = PluginPass & { opts: StampOptions; ppClient: boolean };

function tagText(name: t.JSXOpeningElement["name"]): string {
  if (t.isJSXIdentifier(name)) return name.name;
  if (t.isJSXNamespacedName(name)) return `${name.namespace.name}:${name.name.name}`;
  return `${tagText(name.object)}.${name.property.name}`;
}

function hasAttr(node: t.JSXOpeningElement, name: string): boolean {
  return node.attributes.some((a) => t.isJSXAttribute(a) && t.isJSXIdentifier(a.name) && a.name.name === name);
}

export function metadataOf(file: { metadata: object }): StampMetadata {
  return (file.metadata as { pinpoint: StampMetadata }).pinpoint;
}

export function pinpointStampPlugin(): PluginObj<State> {
  return {
    name: "pinpoint-stamp",
    pre(file) {
      (file.metadata as { pinpoint: StampMetadata }).pinpoint = { elements: [], serverUses: { components: 0, roots: 0, noRoot: [] } };
    },
    visitor: {
      Program(path, state) {
        state.ppClient = isClientFile(path.node);
      },
      Function(path, state) {
        if (!state.ppClient) passUseIds(path as NodePath<t.Function>, metadataOf(state.file).serverUses);
      },
      JSXOpeningElement(path, state) {
        // A namespaced tag (<svg:rect>) is refused by React's JSX compiler, so it never reaches
        // the page: nothing to stamp.
        if (t.isJSXNamespacedName(path.node.name)) return;
        const kind = stampKind(path);
        if (kind === null) return; // a fragment
        // A tag stamped by hand keeps its own id and takes no position.
        if (hasAttr(path.node, DRAWN_ATTR) || hasAttr(path.node, USE_ATTR)) return;
        const loc = path.node.loc;
        if (!loc) return; // made by another plugin, so not in the source
        const elements = metadataOf(state.file).elements;
        const { file, mode, code } = state.opts;
        const line = loc.start.line;
        const col = loc.start.column;
        const id = mode === "dev" ? `${file}:${line}:${col}` : elementId(code, elements.length);
        const attr = kind === "drawn" ? DRAWN_ATTR : USE_ATTR;
        // Before data-pp-sc if the pass-on is already there, and after every other attribute,
        // spreads included, so a component passing its props on cannot overwrite it (D-026).
        const attrs = path.node.attributes;
        const sc = attrs.findIndex((a) => t.isJSXAttribute(a) && t.isJSXIdentifier(a.name) && a.name.name === SERVER_CHAIN_ATTR);
        const stamp = t.jsxAttribute(t.jsxIdentifier(attr), t.stringLiteral(id));
        if (sc >= 0) attrs.splice(sc, 0, stamp);
        else attrs.push(stamp);
        elements.push({ line, col, tag: tagText(path.node.name), kind, component: componentOf(path) });
      },
    },
  };
}
