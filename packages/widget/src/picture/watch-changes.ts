// Noticing a page that changes while its picture is copied (design.md 7.4, D-031, D-063).
//
// Copying a page takes from a fraction of a second to a few seconds, and the copy is made a piece
// at a time. A figure that updates in that time could appear half old and half new. The watcher
// sees every change to the page (text, elements added or taken away, attributes) and counts one
// only when:
// - it happened between the end of Pinpoint's own reading of the page (which unsticks sticky
//   elements for a moment, and must not count) and the end of the copy (later changes cannot reach
//   the copy);
// - it touched something on the screen (a change below it is not in the picture);
// - it is not inside Pinpoint's own parts.
// A canvas's drawing is copied in one step, so it is never half old and half new; nothing is
// watched for it.
export type ChangeWatch = {
  // Pinpoint's own reading is done: everything seen so far was Pinpoint's.
  readDone(): void;
  // The copy is complete. Returns whether the page changed on the screen in between.
  stop(): boolean;
};

export function watchChanges(doc: Document, ours: (node: Node) => boolean): ChangeWatch {
  const win = doc.defaultView!;
  let watching = false;
  let changed = false;

  const isOurs = (node: Node | null): boolean => {
    for (let n = node; n; n = n.parentNode ?? (n instanceof win.ShadowRoot ? n.host : null)) if (ours(n)) return true;
    return false;
  };
  const onScreen = (el: Element): boolean => {
    const r = el.getBoundingClientRect();
    return r.right > 0 && r.bottom > 0 && r.left < win.innerWidth && r.top < win.innerHeight && (r.width > 0 || r.height > 0);
  };
  // The picture library adds a hidden helper frame of its own to the page while it copies
  // (modern-screenshot's "sandbox", its id starting __SANDBOX__): not a change to the page.
  const isHelper = (node: Node) => node.nodeType === 1 && ((node as Element).id || "").startsWith("__SANDBOX__");
  const shown = (node: Node): boolean => {
    if (isHelper(node) || isOurs(node)) return false;
    const el = node.nodeType === 1 ? (node as Element) : node.parentElement;
    return !!el && !isHelper(el) && onScreen(el);
  };
  const counts = (record: MutationRecord): boolean => {
    if (record.type !== "childList") return shown(record.target);
    // Elements added or taken away are judged by themselves: something added that is not on the
    // screen (the helper frame, a hidden element) is no change to the picture. What was taken away
    // can no longer be measured; it counts if its place, the parent, is on the screen.
    const added = [...record.addedNodes].filter((n) => !isHelper(n));
    const removed = [...record.removedNodes].filter((n) => !isHelper(n));
    return added.some(shown) || (removed.length > 0 && shown(record.target));
  };
  const look = (records: MutationRecord[]) => {
    if (watching && !changed && records.some(counts)) changed = true;
  };

  const observer = new win.MutationObserver(look);
  observer.observe(doc.documentElement, { subtree: true, childList: true, characterData: true, attributes: true });
  return {
    readDone() {
      observer.takeRecords(); // Pinpoint's own, from the reading
      watching = true;
    },
    stop() {
      look(observer.takeRecords());
      observer.disconnect();
      return changed;
    },
  };
}
