import type { Permission } from "@pinpointjs/shared";
import type { Context, Env, Hono, MiddlewareHandler, Next } from "hono";

export type RouteRule<E extends Env = Env> =
  | { open: string }
  | { signedIn: true }
  | { owner: true }
  | { project: ProjectFrom<E>; missing: (c: Context<E>) => Response; needs: Permission; notByKey?: true };

export type ProjectFrom<E extends Env = Env> = (c: Context<E>) => Promise<string | null | Response>;

export type Method = "GET" | "POST" | "PUT" | "DELETE";

type AnyHandler<E extends Env> = (c: Context<E>, next: Next) => Response | Promise<Response | void>;
type Handlers<E extends Env> = [...AnyHandler<E>[], AnyHandler<E>];

export type Router<E extends Env> = {
  get: (path: string, rule: RouteRule<E>, ...handlers: Handlers<E>) => void;
  post: (path: string, rule: RouteRule<E>, ...handlers: Handlers<E>) => void;
  put: (path: string, rule: RouteRule<E>, ...handlers: Handlers<E>) => void;
  delete: (path: string, rule: RouteRule<E>, ...handlers: Handlers<E>) => void;
};

const RULES = new WeakMap<object, Map<string, RouteRule<never>>>();

export function routeRules(app: object): ReadonlyMap<string, RouteRule<never>> {
  return RULES.get(app) ?? new Map();
}

export function makeRouter<E extends Env>(app: Hono<E>, guard: (rule: RouteRule<E>) => MiddlewareHandler<E>): Router<E> {
  const rules = new Map<string, RouteRule<never>>();
  RULES.set(app, rules);
  const add = (method: Method) => (path: string, rule: RouteRule<E>, ...handlers: Handlers<E>) => {
    const key = `${method} ${path}`;
    if (rules.has(key)) throw new Error(`Pinpoint: the route ${key} was added twice.`);
    rules.set(key, rule as RouteRule<never>);
    const last = handlers[handlers.length - 1]!;
    const before = handlers.slice(0, -1);
    (app.on as (method: string, path: string, ...handlers: unknown[]) => unknown)(method, path, ...before, guard(rule), last);
  };
  return { get: add("GET"), post: add("POST"), put: add("PUT"), delete: add("DELETE") };
}
