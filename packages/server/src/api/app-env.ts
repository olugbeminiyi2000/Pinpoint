// What the guard (access/guard.ts) leaves for a route: who is signed in, what they hold on the
// project and their role there, and what the request was found to be about.
import type { Held } from "../access/permissions";
import type { AuthVariables } from "../auth/auth-routes";
import type { KeyContext } from "../auth/key-auth";
import type { WidgetContext } from "../auth/widget-auth";
import type { CommentRef, ExtraFile, PictureRecord, ProjectRecord } from "../store/store";

// `key`: the key the request was made with (step 4), or none when a person made it.
export type Variables = AuthVariables & { held: Held; role: string; project: ProjectRecord; ref: CommentRef; picture: PictureRecord; extra: ExtraFile; key: KeyContext | undefined; widget: WidgetContext | undefined };
export type Env = { Variables: Variables };
