// A WebGL canvas forgets its drawing once it is shown, unless asked to keep it, and a forgotten
// drawing comes out blank in a picture (design.md 7.4, D-030). While Pinpoint is awake, every WebGL
// canvas the app makes from now on is asked to keep it (`preserveDrawingBuffer`). This must run
// before the app makes its canvases, which is why the loader starts first.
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
