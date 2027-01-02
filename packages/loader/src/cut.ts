export const cut = (text: string, size: number) => (text.length > size ? text.slice(0, size - 1) + "…" : text);
