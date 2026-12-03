// Runs inside `ego-browser nodejs`, which hands it `taskSpace`. Opens each run's page with the probe put in first,
// waits for the engine's first blocks on the canvas, and lets the item measure. METHOD.md "재는 코드".

/** The first instanced draw on the canvas: the engine has drawn its blocks. METHOD.md "로딩". */
const drewBlocks = () =>
  window.__benchmark?.draws.some((draw) => draw.target === 'canvas' && draw.method.endsWith('Instanced')) ?? false;

const seenOnPage = async () => {
  const canvas = document.querySelector('canvas');
  const { fullVersionList } = await navigator.userAgentData.getHighEntropyValues(['fullVersionList']);
  return {
    userAgent: navigator.userAgent,
    browser: fullVersionList.map(({ brand, version }) => `${brand} ${version}`).join(', '),
    viewport: [innerWidth, innerHeight],
    dpr: devicePixelRatio,
    canvas: [canvas.width, canvas.height],
    crossOriginIsolated,
  };
};

export async function drive(taskSpace, { space, pages, query, probe, item, order, viewport, dpr }) {
  const { measure } = await import(item);
  const task = await taskSpace(space);
  try {
    const page = task.page('p1');
    await page.cdp('Emulation.setDeviceMetricsOverride', { width: viewport[0], height: viewport[1], deviceScaleFactor: dpr, mobile: false });
    await page.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await page.cdp('Page.addScriptToEvaluateOnNewDocument', { source: probe });
    const runs = [];
    for (const run of order) {
      await page.goto(`${pages[run.engine]}${query}`);
      await page.waitForFunction(drewBlocks, undefined, { timeout: 30_000 });
      runs.push({ ...run, page: await page.evaluate(seenOnPage), values: await measure(page) });
    }
    return runs;
  } finally {
    await task.finish({ keep: [] });
  }
}
