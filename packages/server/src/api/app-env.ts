import type { Held } from "../access/permissions";
import type { AuthVariables } from "../auth/auth-routes";
import type { KeyContext } from "../auth/key-auth";
import type { WidgetContext } from "../auth/widget-auth";
import type { CommentRef, ExtraFile, PictureRecord, ProjectRecord } from "../store/store";

export type Variables = AuthVariables & { held: Held; role: string; project: ProjectRecord; ref: CommentRef; picture: PictureRecord; extra: ExtraFile; key: KeyContext | undefined; widget: WidgetContext | undefined };
export type Env = { Variables: Variables };
