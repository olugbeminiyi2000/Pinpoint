import { template, type NodePath } from "@babel/core";
import * as t from "@babel/types";
import { givenName, isComponentName, isFragment } from "./classify";

// Server components leave no trace in the browser (D-027): React in the browser never sees
// them, so where they were used is lost. This makes them leave one (D-028).
//
// Every component use already receives its use id as the prop `data-pp-at` (layer 1, step 4).
// In a file that may run on the server (no "use client"), each component passes the use ids
// it received on to what it returns, as the prop `data-pp-sc` ("server chain"):
//   - returned element (<main>): the ids become an attribute in the page, and React in the
//     browser keeps them on that element's fiber;
//   - returned client component: they become a prop of a component that does have a fiber;
//   - returned server component: they are joined onto its own id, and it passes them on.
// The value is its own use id followed by the ids it was given: innermost first.
// Nothing is wrapped, so parents that clone or inspect their children are not affected.

export const USE_ATTR = "data-pp-at";
export const SERVER_CHAIN_ATTR = "data-pp-sc";

export type ServerUsesReport = {
  components: number; // components given the pass-on
  roots: number; // returned tags that carry it
  noRoot: string[]; // components whose returned value is not a tag (`return children`)
};

export function isClientFile(program: t.Program): boolean {
  return program.directives.some((d) => d.value.value === "use client");
}

const chainValue = template.expression(
  `[%%a%%?.["${USE_ATTR}"], %%b%%?.["${SERVER_CHAIN_ATTR}"]].filter(Boolean).join(" ") || undefined`,
);

// The tags a function can return: through conditions, `&&`, fragments and brackets. A value
// that is not written as a tag here (`return children`, `return rows`) has no tag to carry it.
function returnedTags(expr: NodePath, out: Array<NodePath<t.JSXElement>>): void {
  if (expr.isJSXElement()) {
    const opening = expr.get("openingElement");
    if (isFragment(opening)) for (const child of expr.get("children")) returnedTags(child, out);
    else out.push(expr);
  } else if (expr.isJSXFragment()) {
    for (const child of expr.get("children")) returnedTags(child, out);
  } else if (expr.isJSXExpressionContainer()) {
    returnedTags(expr.get("expression") as NodePath, out);
  } else if (expr.isConditionalExpression()) {
    returnedTags(expr.get("consequent"), out);
    returnedTags(expr.get("alternate"), out);
  } else if (expr.isLogicalExpression()) {
    returnedTags(expr.get("left"), out);
    returnedTags(expr.get("right"), out);
  } else if (expr.isParenthesizedExpression() || expr.isTSAsExpression() || expr.isTSSatisfiesExpression() || expr.isTSNonNullExpression()) {
    returnedTags(expr.get("expression") as NodePath, out);
  }
}

// The tags a function returns, and whether it returns any value at all: one that only redirects
// or throws (`redirect(...)` in a Next page) draws nothing, so it has no use to pass on (D-185).
function returnsOf(fn: NodePath<t.Function>): { tags: Array<NodePath<t.JSXElement>>; returnsValue: boolean } {
  const tags: Array<NodePath<t.JSXElement>> = [];
  const body = fn.get("body");
  if (!Array.isArray(body) && !body.isBlockStatement()) {
    returnedTags(body as NodePath, tags);
    return { tags, returnsValue: true };
  }
  let returnsValue = false;
  fn.traverse({
    Function(inner) {
      inner.skip(); // a return inside a nested function is not this component's
    },
    ReturnStatement(ret) {
      const arg = ret.get("argument");
      if (!arg.node) return;
      returnsValue = true;
      returnedTags(arg as NodePath, tags);
    },
  });
  return { tags, returnsValue };
}

// The props object as a plain name. `function Card({ title })` becomes
// `function Card(_ppProps) { const { title } = _ppProps; ... }`, keeping its type.
function propsName(fn: NodePath<t.Function>): t.Identifier | null {
  const first = fn.node.params[0];
  if (t.isIdentifier(first)) return first;
  if (first && !t.isObjectPattern(first) && !t.isAssignmentPattern(first)) return null; // [a, b] or ...rest: leave it
  const id = fn.scope.generateUidIdentifier("ppProps");
  if (!first) {
    fn.node.params.push(id);
    return id;
  }
  const pattern = t.isAssignmentPattern(first) ? first.left : first;
  id.typeAnnotation = (pattern as t.ObjectPattern).typeAnnotation ?? null;
  (pattern as t.ObjectPattern).typeAnnotation = null;
  const value = t.isAssignmentPattern(first)
    ? t.conditionalExpression(t.binaryExpression("===", t.cloneNode(id), t.identifier("undefined")), first.right, t.cloneNode(id))
    : t.cloneNode(id);
  if (!t.isBlockStatement(fn.node.body)) fn.node.body = t.blockStatement([t.returnStatement(fn.node.body)]);
  fn.node.body.body.unshift(t.variableDeclaration("const", [t.variableDeclarator(pattern as t.LVal, value)]));
  fn.node.params[0] = id;
  return id;
}

// Call once per function in a file that may run on the server.
export function passUseIds(fn: NodePath<t.Function>, report: ServerUsesReport): void {
  const name = givenName(fn);
  if (name === null || !isComponentName(name)) return;
  const returned = returnsOf(fn);
  if (!returned.returnsValue) return;
  const tags = returned.tags.filter((tag) => {
    const attrs = tag.node.openingElement.attributes;
    return !t.isJSXNamespacedName(tag.node.openingElement.name) && !attrs.some((a) => t.isJSXAttribute(a) && a.name.name === SERVER_CHAIN_ATTR);
  });
  if (tags.length === 0) {
    report.noRoot.push(name);
    return;
  }
  const props = propsName(fn);
  if (props === null) return;
  for (const tag of tags) {
    const value = chainValue({ a: t.cloneNode(props), b: t.cloneNode(props) });
    // Last, after any {...props}, so a spread cannot overwrite it (D-026).
    tag.node.openingElement.attributes.push(t.jsxAttribute(t.jsxIdentifier(SERVER_CHAIN_ATTR), t.jsxExpressionContainer(value)));
  }
  report.components++;
  report.roots += tags.length;
}
