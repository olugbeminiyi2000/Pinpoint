import type { Words } from "@pinpointjs/shared";
import { WORDS_CONTEXT } from "@pinpointjs/shared/limits";
import { stampedFrom } from "./stamped";

export type PickedWords = { element: Element; words: Words; box: DOMRect };

export function wordsFromSelection(selection: Selection | null, from: (element: Element | null) => Element | null = stampedFrom): PickedWords | null {
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  const exact = range.toString();
  if (!exact.trim()) return null;
  const common = range.commonAncestorContainer;
  const element = from(common instanceof Element ? common : common.parentElement);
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
