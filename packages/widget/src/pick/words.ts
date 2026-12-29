// Words picked with the mouse (design.md 6.3, 7.3), saved the way the W3C Web Annotation standard
// does: the exact words, and up to 32 characters before and after them inside the same stamped
// element. The words around tell two identical phrases on one page apart.
import type { Words } from "@pinpointjs/shared";
import { WORDS_CONTEXT } from "@pinpointjs/shared/limits";
import { stampedFrom } from "./stamped";

export type PickedWords = { element: Element; words: Words; box: DOMRect };

// The stamped element holding the whole selection, and the words, or null when nothing usable is
// selected (nothing, only spaces, or across two unrelated parts of the page).
export function wordsFromSelection(selection: Selection | null): PickedWords | null {
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  const exact = range.toString();
  if (!exact.trim()) return null;
  const common = range.commonAncestorContainer;
  const element = stampedFrom(common instanceof Element ? common : common.parentElement);
  if (!element) return null;
  const before = element.ownerDocument.createRange();
  before.selectNodeContents(element);
  before.setEnd(range.startContainer, range.startOffset);
  const after = element.ownerDocument.createRange();
  after.selectNodeContents(element);
  after.setStart(range.endContainer, range.endOffset);
  return {
    element,
    words: {
      exact: exact.slice(0, 2000),
      prefix: before.toString().slice(-WORDS_CONTEXT),
      suffix: after.toString().slice(0, WORDS_CONTEXT),
    },
    box: range.getBoundingClientRect(),
  };
}
