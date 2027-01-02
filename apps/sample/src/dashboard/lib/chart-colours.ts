export function chartColours(el: Element): string[] {
  const style = getComputedStyle(el);
  return [1, 2, 3, 4, 5].map((n) => style.getPropertyValue(`--color-chart-${n}`).trim());
}
