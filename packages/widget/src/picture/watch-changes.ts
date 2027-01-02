export type ChangeWatch = {
  readDone(): void;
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
  const isHelper = (node: Node) => node.nodeType === 1 && ((node as Element).id || "").startsWith("__SANDBOX__");
  const shown = (node: Node): boolean => {
    if (isHelper(node) || isOurs(node)) return false;
    const el = node.nodeType === 1 ? (node as Element) : node.parentElement;
    return !!el && !isHelper(el) && onScreen(el);
  };
  const counts = (record: MutationRecord): boolean => {
    if (record.type !== "childList") return shown(record.target);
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
      observer.takeRecords();
      watching = true;
    },
    stop() {
      look(observer.takeRecords());
      observer.disconnect();
      return changed;
    },
  };
}
