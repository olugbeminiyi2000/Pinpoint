// The event shield (design.md 6.1, D-032): the app's dialogs stay open while a reviewer clicks and
// types in the widget.
//
// The loader's listeners on the window are the first of all to see each press, key, focus and
// input event. For an event that starts inside the widget, the shield stops it there, so none of
// the app's listeners ever sees it: no "clicked outside, close", no "focus left, close", no Esc.
// What the browser does by itself (focusing on a click, typing into a box) is not a listener,
// and still happens.
//
// Stopping it there also stops it for the widget's own handlers. So the shield hands the widget a
// copy of the event, sent to the same element with `composed: false`: such an event never leaves
// the Shadow DOM it starts in, so the app cannot see the copy either. (The style-isolation spike
// called the widget's handlers by hand; the copy lets the widget use Preact's ordinary handlers.)
//
// Two details:
// - A copied click would press its button a second time (a script-made click still "activates" a
//   button or a tick box). The copy is cancelled before it is sent, which skips that; the first,
//   real click has already done it.
// - When a handler cancels the copy of any other event (Esc in the widget), the real event is
//   cancelled too, so a browser dialog does not close on that Esc.

// Every property an event has, own or inherited, taken as the copy's starting values.
function initOf(event: Event): Record<string, unknown> {
  const init: Record<string, unknown> = {};
  for (const key in event) {
    const value = (event as unknown as Record<string, unknown>)[key];
    if (typeof value !== "function") init[key] = value;
  }
  return init;
}

export function shieldEvent(event: Event, ours: (node: EventTarget | null) => boolean): boolean {
  const path = event.composedPath();
  const target = path[0] ?? event.target;
  const related = (event as FocusEvent).relatedTarget ?? null;
  const fromWidget = ours(target) || (related !== null && ours(related) && (event.type === "focusout" || event.type === "blur"));
  if (!fromWidget) return false;
  // Focus leaving the app's dialog for the widget: the app must not see it, but the widget has
  // nothing to do with it.
  if (!target || !ours(target)) return true;
  const Kind = event.constructor as new (type: string, init: Record<string, unknown>) => Event;
  let copy: Event;
  try {
    copy = new Kind(event.type, { ...initOf(event), bubbles: event.bubbles, cancelable: true, composed: false });
  } catch {
    return true;
  }
  if (event.type === "click" || event.type === "dblclick" || event.type === "auxclick") copy.preventDefault();
  target.dispatchEvent(copy);
  if (copy.defaultPrevented && event.type !== "click" && event.type !== "dblclick" && event.cancelable) event.preventDefault();
  return true;
}
