// A short message for the person, shown by NoticeHost. Any part of the app can announce one.
export interface Notice {
  message: string;
  tone: "good" | "bad";
}

const eventName = "fernleaf:notice";

export function announce(message: string, tone: Notice["tone"] = "good") {
  window.dispatchEvent(new CustomEvent<Notice>(eventName, { detail: { message, tone } }));
}

export function onNotice(listener: (notice: Notice) => void): () => void {
  const handler = (event: Event) => listener((event as CustomEvent<Notice>).detail);
  window.addEventListener(eventName, handler);
  return () => window.removeEventListener(eventName, handler);
}
