import type { NodePath } from "@babel/core";
import * as t from "@babel/types";

// What each JSX tag is, decided the way the compiler decides it, so there is no list of tags
// to keep up to date: any tag, now or later, falls under the same rule (design.md 4.3, D-024).

// "drawn": the tag becomes a real element in the page (<div>, <my-widget>), so it gets data-pp.
// "usage": the tag is a component being used (<Card>, <motion.div>), so it gets data-pp-at.
export type StampKind = "drawn" | "usage";

// The rule the JSX compiler uses (@babel/plugin-transform-react-jsx, getTag): a tag becomes
// the text "div" for the browser to draw, or a reference to a component in the code.
//   - a dotted name (<motion.div>, <Foo.Bar>) is always a reference: a component;
//   - a namespaced name (<svg:rect>) is always text: an element;
//   - a plain name is text if it starts with a lowercase a-z (React's isCompatTag), or if it
//     cannot be a variable name at all (<My-Widget> has a hyphen); otherwise it is a reference.
//     <this> is the one plain name that refers to something.
export function tagKind(name: t.JSXOpeningElement["name"]): StampKind {
  if (t.isJSXMemberExpression(name)) return "usage";
  if (t.isJSXNamespacedName(name)) return "drawn";
  if (name.name === "this") return "usage";
  if (t.react.isCompatTag(name.name)) return "drawn";
  return t.isValidIdentifier(name.name, false) ? "usage" : "drawn";
}

// A fragment (<Fragment>, <React.Fragment>) draws nothing and takes no attributes but `key`,
// so it is never stamped. It is known by where its name comes from, not by its spelling:
// `import { Fragment as F } from "react"` makes <F> a fragment, and a component of your own
// that happens to be called Fragment is not one. (<>...</> is not a tag at all to Babel.)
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
    if (!from) return name.object.name === "React"; // the old global React of classic setups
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

// What to stamp on this tag, or null for a fragment.
export function stampKind(path: NodePath<t.JSXOpeningElement>): StampKind | null {
  return isFragment(path) ? null : tagKind(path.node.name);
}

// The component a tag sits in: the nearest function or class around it whose name starts with
// a capital A-Z. That is React's own test of "is this a component" (isComponentName in the
// rules of hooks, isComponentishName in Fast Refresh), so helpers such as `renderRow` or a
// `.map(item => ...)` callback are passed over and the component they belong to is found.
// A nameless function takes the name it is given: `const Card = memo(() => ...)` is Card.
// Null when there is none, such as `export default function () {...}`.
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

// The name a function or class is known by: its own name, a method name, or the variable a
// nameless one is stored in (through wrapping calls such as memo and forwardRef).
const CONSTANT_NAME = /^[A-Z][A-Z0-9_]+$/;

export function givenName(p: NodePath<t.Function | t.Class>): string | null {
  const node = p.node;
  if ("id" in node && node.id && t.isIdentifier(node.id)) return node.id.name;
  if ((t.isObjectMethod(node) || t.isClassMethod(node)) && t.isIdentifier(node.key)) return node.key.name;
  // Nameless: climb out of wrapping calls whose argument it is (memo, forwardRef), then read
  // the variable it is stored in.
  let child: NodePath = p;
  let up = p.parentPath;
  let throughCall = false;
  while (up?.isCallExpression() && up.node.arguments.includes(child.node as t.Expression)) {
    child = up;
    up = up.parentPath;
    throughCall = true;
  }
  if (!up?.isVariableDeclarator() || !t.isIdentifier(up.node.id)) return null;
  // A callback stored, through its call, in a name all in capitals is a constant's helper, such as
  // `const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1)`, not a component (D-185).
  if (throughCall && CONSTANT_NAME.test(up.node.id.name)) return null;
  return up.node.id.name;
}
