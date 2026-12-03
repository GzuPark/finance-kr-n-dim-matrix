// From opening the page to the engine's first blocks on the canvas, under the four conditions of METHOD.md "로딩".
// Times are ms of the page's performance.now(), whose 0 is the start of navigation.

const SLOW_NETWORK = { latencyMs: 150, downloadBitsPerSecond: 1_638_400, uploadBitsPerSecond: 768_000 };

export const conditions = {
  cold: { cache: false },
  warm: { cache: true, warmups: 3 },
  'slow-network': { cache: false, network: SLOW_NETWORK },
  'slow-cpu': { cache: false, cpu: 4 },
};

const SCRIPT_OR_WASM = /\.(js|wasm)$/;

/** The values of one load from the probe's `marks` and the page's resource timing entries. */
export function loadingValues({ contexts, draws, wasm }, resources) {
  const fetched = resources.map(({ name, startTime, responseEnd, transferSize }) => ({
    path: new URL(name).pathname,
    start: startTime,
    end: responseEnd,
    transferSize,
  }));
  return {
    downloaded: Math.max(...fetched.filter(({ path }) => SCRIPT_OR_WASM.test(path)).map(({ end }) => end)),
    wasm: wasm[0]?.end ?? null,
    context: contexts[0],
    firstDraw: draws[0].at,
    blocks: draws.find((draw) => draw.target === 'canvas' && draw.method.endsWith('Instanced')).at,
    resources: fetched,
  };
}

export const measure = async (page) => {
  const { marks, resources } = await page.evaluate(() => ({
    marks: window.__benchmark,
    resources: performance.getEntriesByType('resource').map(({ name, startTime, responseEnd, transferSize }) => ({ name, startTime, responseEnd, transferSize })),
  }));
  return loadingValues(marks, resources);
};
