// Every route says, where it is added, what it needs (design.md 11.6, D-102), and one guard checks
// it before the route runs. Routes are added only through the router below, which keeps each
// route's rule; a test reads every route the app has and fails when one has no rule, so a new
// route cannot forget to ask.
import type { Permission } from "@pinpointjs/shared";
import type { Context, Env, Hono, MiddlewareHandler, Next } from "hono";

// What a route needs:
// - `open`: nothing, and why (the widget's files, signing in, an address that is itself the
//   permission);
// - `signedIn`: anyone signed in; the route shows each only what they may see;
// - `owner`: an Owner;
// - `project`: a permission on the project the request is about. `project` finds it; null
//   when there is none, or a response when the request itself is wrong. `missing` answers when
//   there is none, and also when the one asking may not see it: the answer does not say a project
//   they may not see exists. `notByKey`: never with a key, whatever it holds (step 4): making and
//   turning off keys is for people.
// Keys (step 4) work only on `project` routes, on their own project; `signedIn` and `owner` routes
// are for people.
export type RouteRule<E extends Env = Env> =
  | { open: string }
  | { signedIn: true }
  | { owner: true }
  | { project: ProjectFrom<E>; missing: (c: Context<E>) => Response; needs: Permission; notByKey?: true };

export type ProjectFrom<E extends Env = Env> = (c: Context<E>) => Promise<string | null | Response>;

export type Method = "GET" | "POST" | "PUT" | "DELETE";

// A route's handlers: middleware such as a body limit, then the handler that answers.
type AnyHandler<E extends Env> = (c: Context<E>, next: Next) => Response | Promise<Response | void>;
type Handlers<E extends Env> = [...AnyHandler<E>[], AnyHandler<E>];

export type Router<E extends Env> = {
  get: (path: string, rule: RouteRule<E>, ...handlers: Handlers<E>) => void;
  post: (path: string, rule: RouteRule<E>, ...handlers: Handlers<E>) => void;
  put: (path: string, rule: RouteRule<E>, ...handlers: Handlers<E>) => void;
  delete: (path: string, rule: RouteRule<E>, ...handlers: Handlers<E>) => void;
};

// The rules of each app, by "METHOD path", for the test that every route has one.
const RULES = new WeakMap<object, Map<string, RouteRule<never>>>();

export function routeRules(app: object): ReadonlyMap<string, RouteRule<never>> {
  return RULES.get(app) ?? new Map();
}

// Adds routes to `app` with their rule; `guard` turns a rule into the check run just before the
// route's own handler (after its body limit, so a body is read only once it is known to be small).
export function makeRouter<E extends Env>(app: Hono<E>, guard: (rule: RouteRule<E>) => MiddlewareHandler<E>): Router<E> {
  const rules = new Map<string, RouteRule<never>>();
  RULES.set(app, rules);
  const add = (method: Method) => (path: string, rule: RouteRule<E>, ...handlers: Handlers<E>) => {
    const key = `${method} ${path}`;
    if (rules.has(key)) throw new Error(`Pinpoint: the route ${key} was added twice.`);
    rules.set(key, rule as RouteRule<never>);
    const last = handlers[handlers.length - 1]!;
    const before = handlers.slice(0, -1);
    // Hono's own types list each handler count separately; the handlers are checked by Handlers.
    (app.on as (method: string, path: string, ...handlers: unknown[]) => unknown)(method, path, ...before, guard(rule), last);
  };
  return { get: add("GET"), post: add("POST"), put: add("PUT"), delete: add("DELETE") };
}
