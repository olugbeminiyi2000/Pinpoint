// Charts draw in steps of the shop's one green (D-039), read from the colours in globals.css so a
// colour is defined once.
export function chartColours(el: Element): string[] {
  const style = getComputedStyle(el);
  return [1, 2, 3, 4, 5].map((n) => style.getPropertyValue(`--color-chart-${n}`).trim());
}
