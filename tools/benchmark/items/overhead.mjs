// What the probe's wrapper adds to one draw call. METHOD.md "재는 코드" asks #229 to measure it once.

export const conditions = { default: {} };

/** Times `calls` empty draws through the bare drawArrays and through the wrapped one, on a canvas of its own. */
export const measure = (page) =>
  page.evaluate(() => {
    const calls = 20_000;
    const { bare } = window.__benchmark;
    const gl = bare.getContext.call(document.createElement('canvas'), 'webgl2');
    const shader = (type, source) => {
      const made = gl.createShader(type);
      gl.shaderSource(made, source);
      gl.compileShader(made);
      return made;
    };
    const program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER, '#version 300 es\nvoid main() { gl_Position = vec4(0.0); gl_PointSize = 1.0; }'));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, '#version 300 es\nprecision lowp float;\nout vec4 color;\nvoid main() { color = vec4(1.0); }'));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`the program did not link: ${gl.getProgramInfoLog(program)}`);
    gl.useProgram(program);
    const draws = window.__benchmark.draws.length;
    const time = (draw) => {
      const start = performance.now();
      for (let call = 0; call < calls; call += 1) draw.call(gl, gl.POINTS, 0, 0);
      return performance.now() - start;
    };
    const wrapped = WebGL2RenderingContext.prototype.drawArrays;
    time(bare.drawArrays);
    time(wrapped);
    const values = { calls, bareMs: time(bare.drawArrays), wrappedMs: time(wrapped) };
    const error = gl.getError();
    if (error !== gl.NO_ERROR) throw new Error(`the draws failed with GL error ${error}`);
    // The page's own draws stay as they were for an item that reads them after this one.
    window.__benchmark.draws.length = draws;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return values;
  });
