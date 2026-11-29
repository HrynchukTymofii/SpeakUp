/**
 * jsdom has no layout, and React Flow only shows a node once it has measured it (a
 * ResizeObserver callback reading `offsetWidth` / `offsetHeight`); click-to-connect also asks
 * `document.elementFromPoint` what is under the pointer. These stubs give every element a fixed
 * size and report it at once, so canvas tests can find nodes, handles and edges in the a11y tree.
 * Call it at the top of a component test file that renders a React Flow canvas.
 */
export function stubFlowLayout(): void {
  class MeasuringResizeObserver {
    constructor(private readonly callback: ResizeObserverCallback) {}
    observe(target: Element) {
      queueMicrotask(() =>
        this.callback([{ target } as ResizeObserverEntry], this as unknown as ResizeObserver),
      );
    }
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver = MeasuringResizeObserver as unknown as typeof ResizeObserver;
  // React Flow reads the zoom off the viewport's transform matrix (`m22`).
  globalThis.DOMMatrixReadOnly = class {
    m22 = 1;
  } as unknown as typeof DOMMatrixReadOnly;
  Object.defineProperties(HTMLElement.prototype, {
    offsetWidth: { configurable: true, get: () => 240 },
    offsetHeight: { configurable: true, get: () => 160 },
  });
  document.elementFromPoint = () => null;
}
