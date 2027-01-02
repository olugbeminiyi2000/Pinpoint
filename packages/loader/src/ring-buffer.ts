export type RingBuffer<T> = {
  push(item: T): void;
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
