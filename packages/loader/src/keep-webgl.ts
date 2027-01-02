export function keepWebGLDrawings(win: Window & typeof globalThis): void {
  const proto = win.HTMLCanvasElement?.prototype;
  if (!proto) return;
  const getContext = proto.getContext;
  proto.getContext = function (this: HTMLCanvasElement, type: string, options?: unknown) {
    if (/^(webgl2?|experimental-webgl)$/.test(type)) {
      options = Object.assign({}, options, { preserveDrawingBuffer: true });
    }
    return (getContext as (this: HTMLCanvasElement, type: string, options?: unknown) => RenderingContext | null).call(this, type, options);
  } as typeof getContext;
}
