import type { Anchor, CommentKind, NewComment, Rect } from "@pinpointjs/shared";
import { COMMENT_TITLE_MAX } from "@pinpointjs/shared/limits";
import type { PinpointHub } from "@pinpointjs/loader";
import { visibleArea, type ScreenBox } from "../picture/take-pictures";

export type Picked = { element: Element; name: string; anchor: Anchor; box: ScreenBox; part: Rect | null };

export function newComment(hub: PinpointHub, win: Window, picked: Picked, kind: CommentKind, title: string | null, text: string, clientId: string, tagging: { forPerson: string | null; tagged: string[] } = { forPerson: null, tagged: [] }): NewComment {
  const build = hub.build;
  return {
    client_id: clientId,
    kind,
    title: title?.trim().slice(0, COMMENT_TITLE_MAX) || null,
    text: text.trim(),
    environment: build?.environment ?? hub.standalone?.environment ?? "local",
    commit: build?.commit ?? null,
    changed: build?.changed ?? false,
    page: {
      url: win.location.href.slice(0, 4096),
      title: win.document.title.slice(0, 500),
      viewport: { width: Math.max(1, Math.round(win.innerWidth)), height: Math.max(1, Math.round(win.innerHeight)), dpr: win.devicePixelRatio || 1, visible: visibleArea(win) },
      browser: win.navigator.userAgent.slice(0, 500),
    },
    app_context: hub.context(),
    anchor: picked.anchor,
    plain_name: picked.name.slice(0, 200),
    tag: picked.element.tagName.toLowerCase().slice(0, 100),
    requests: hub.requests(),
    errors: hub.errors(),
    steps: hub.standalone ? [] : hub.steps(),
    ...(tagging.forPerson ? { for_person: tagging.forPerson } : {}),
    ...(tagging.tagged.length ? { tagged: tagging.tagged } : {}),
  };
}
