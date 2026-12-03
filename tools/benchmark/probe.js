// Put into each check page before its own scripts by CDP Page.addScriptToEvaluateOnNewDocument. It wraps what
// docs/benchmark/METHOD.md "재는 코드" lists and only notes times in window.__benchmark, the same name on both pages.
(() => {
  const now = () => performance.now();
  const canvasProto = HTMLCanvasElement.prototype;
  const glProto = WebGL2RenderingContext.prototype;
  const DRAWS = ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced'];
  const INPUTS = ['pointerdown', 'pointerup', 'click', 'input', 'change', 'pointermove'];
  const marks = { contexts: [], draws: [], frames: [], inputs: [], tips: [], wasm: [], bare: {} };
  window.__benchmark = marks;

  // A context draws to its canvas until a non-null framebuffer is bound for drawing.
  const offscreen = new WeakMap();
  let frame = null;

  const getContext = canvasProto.getContext;
  marks.bare.getContext = getContext;
  canvasProto.getContext = function (kind, ...rest) {
    if (kind === 'webgl2') marks.contexts.push(now());
    return getContext.call(this, kind, ...rest);
  };

  for (const method of ['instantiateStreaming', 'instantiate']) {
    const instantiate = WebAssembly[method];
    marks.bare[method] = instantiate;
    WebAssembly[method] = async (...args) => {
      const mark = { method, start: now(), end: undefined };
      marks.wasm.push(mark);
      const made = await instantiate.apply(WebAssembly, args);
      mark.end = now();
      return made;
    };
  }

  const bindFramebuffer = glProto.bindFramebuffer;
  marks.bare.bindFramebuffer = bindFramebuffer;
  glProto.bindFramebuffer = function (target, framebuffer) {
    if (target !== this.READ_FRAMEBUFFER) offscreen.set(this, framebuffer !== null);
    return bindFramebuffer.call(this, target, framebuffer);
  };

  for (const method of DRAWS) {
    const draw = glProto[method];
    marks.bare[method] = draw;
    glProto[method] = function (...args) {
      marks.draws.push({ at: now(), method, target: offscreen.get(this) ? 'framebuffer' : 'canvas', frame });
      return draw.apply(this, args);
    };
  }

  const requestFrame = window.requestAnimationFrame;
  marks.bare.requestAnimationFrame = requestFrame;
  window.requestAnimationFrame = (callback) =>
    requestFrame.call(window, (time) => {
      const mark = { time, start: now(), end: undefined };
      frame = marks.frames.push(mark) - 1;
      try {
        return callback(time);
      } finally {
        mark.end = now();
        frame = null;
      }
    });

  for (const type of INPUTS) {
    document.addEventListener(type, (event) => marks.inputs.push({ type: event.type, at: event.timeStamp }), {
      capture: true,
      passive: true,
    });
  }

  const shown = (classes) => classes.split(/\s+/).includes('shown');
  new MutationObserver((records) => {
    for (const { target, oldValue } of records) {
      if (target.id === 'tip' && target.classList.contains('shown') && !shown(oldValue ?? '')) marks.tips.push(now());
    }
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
})();
