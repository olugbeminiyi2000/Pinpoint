import { template, type NodePath } from "@babel/core";
import * as t from "@babel/types";
import { givenName, isComponentName, isFragment } from "./classify";

export const USE_ATTR = "data-pp-at";
export const SERVER_CHAIN_ATTR = "data-pp-sc";

export type ServerUsesReport = {
  components: number;
  roots: number;
  noRoot: string[];
};

export function isClientFile(program: t.Program): boolean {
  return program.directives.some((d) => d.value.value === "use client");
}

const chainValue = template.expression(
  `[%%a%%?.["${USE_ATTR}"], %%b%%?.["${SERVER_CHAIN_ATTR}"]].filter(Boolean).join(" ") || undefined`,
);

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
      inner.skip();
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

function propsName(fn: NodePath<t.Function>): t.Identifier | null {
  const first = fn.node.params[0];
  if (t.isIdentifier(first)) return first;
  if (first && !t.isObjectPattern(first) && !t.isAssignmentPattern(first)) return null;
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
    tag.node.openingElement.attributes.push(t.jsxAttribute(t.jsxIdentifier(SERVER_CHAIN_ATTR), t.jsxExpressionContainer(value)));
  }
  report.components++;
  report.roots += tags.length;
}
