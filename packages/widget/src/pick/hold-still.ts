export function holdStill(doc: Document): () => void {
  const root = doc.documentElement;
  const value = root.style.getPropertyValue("overscroll-behavior");
  const priority = root.style.getPropertyPriority("overscroll-behavior");
  root.style.setProperty("overscroll-behavior", "none", "important");
  return () => {
    if (value) root.style.setProperty("overscroll-behavior", value, priority);
    else root.style.removeProperty("overscroll-behavior");
    if (!root.getAttribute("style")) root.removeAttribute("style");
  };
}
