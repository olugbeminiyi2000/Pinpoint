// A ring buffer: a list of fixed size where the newest entry pushes out the oldest, so memory
// never grows however long the page stays open (design.md 5.3). A plain function rather than a
// class: a class field costs the bundle a helper, and every byte here is on every page.
export type RingBuffer<T> = {
  push(item: T): void;
  // Oldest first. Copies each entry, so a comment keeps what was there when it was made, even
  // when a request still waiting fills in its own entry later.
  list(): T[];
  last(): T | undefined;
};

export function ringBuffer<T extends object>(size: number): RingBuffer<T> {
  const items: T[] = [];
  return {
    push: (item) => {
      items.push(item);
      if (items.length > size) items.shift();
    },
    list: () => items.map((item) => ({ ...item })),
    last: () => items[items.length - 1],
  };
}
