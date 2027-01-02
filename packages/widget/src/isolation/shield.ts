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
