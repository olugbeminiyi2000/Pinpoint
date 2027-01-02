import type { NodePath } from "@babel/core";
import * as t from "@babel/types";

export type StampKind = "drawn" | "usage";

export function tagKind(name: t.JSXOpeningElement["name"]): StampKind {
  if (t.isJSXMemberExpression(name)) return "usage";
  if (t.isJSXNamespacedName(name)) return "drawn";
  if (name.name === "this") return "usage";
  if (t.react.isCompatTag(name.name)) return "drawn";
  return t.isValidIdentifier(name.name, false) ? "usage" : "drawn";
}

const REACT_SOURCES = new Set(["react"]);

export function isFragment(path: NodePath<t.JSXOpeningElement>): boolean {
  const name = path.node.name;
  if (t.isJSXIdentifier(name)) {
    const binding = path.scope.getBinding(name.name);
    const from = binding?.path;
    return (
      !!from &&
      from.isImportSpecifier() &&
      importedName(from.node) === "Fragment" &&
      REACT_SOURCES.has((from.parent as t.ImportDeclaration).source.value)
    );
  }
  if (t.isJSXMemberExpression(name) && t.isJSXIdentifier(name.object) && name.property.name === "Fragment") {
    const from = path.scope.getBinding(name.object.name)?.path;
    if (!from) return name.object.name === "React";
    return (
      (from.isImportDefaultSpecifier() || from.isImportNamespaceSpecifier()) &&
      REACT_SOURCES.has((from.parent as t.ImportDeclaration).source.value)
    );
  }
  return false;
}

function importedName(specifier: t.ImportSpecifier): string {
  const imported = specifier.imported;
  return t.isIdentifier(imported) ? imported.name : imported.value;
}

export function stampKind(path: NodePath<t.JSXOpeningElement>): StampKind | null {
  return isFragment(path) ? null : tagKind(path.node.name);
}

export function componentOf(path: NodePath): string | null {
  for (let p = path.parentPath; p; p = p.parentPath) {
    if (p.isFunction() || p.isClass()) {
      const name = givenName(p as NodePath<t.Function | t.Class>);
      if (name !== null && isComponentName(name)) return name;
    }
  }
  return null;
}

export function isComponentName(name: string): boolean {
  return /^[A-Z]/.test(name);
}

const CONSTANT_NAME = /^[A-Z][A-Z0-9_]+$/;

export function givenName(p: NodePath<t.Function | t.Class>): string | null {
  const node = p.node;
  if ("id" in node && node.id && t.isIdentifier(node.id)) return node.id.name;
  if ((t.isObjectMethod(node) || t.isClassMethod(node)) && t.isIdentifier(node.key)) return node.key.name;
  let child: NodePath = p;
  let up = p.parentPath;
  let throughCall = false;
  while (up?.isCallExpression() && up.node.arguments.includes(child.node as t.Expression)) {
    child = up;
    up = up.parentPath;
    throughCall = true;
  }
  if (!up?.isVariableDeclarator() || !t.isIdentifier(up.node.id)) return null;
  if (throughCall && CONSTANT_NAME.test(up.node.id.name)) return null;
  return up.node.id.name;
}
