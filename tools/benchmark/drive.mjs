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

/**
 * The CDP commands that put the browser in `condition` before a run. Every run sends all of them, so a condition never
 * inherits the one before it. METHOD.md "로딩".
 */
export const browserFor = ({ cache = true, network, cpu = 1 }) => [
  ['Network.setCacheDisabled', { cacheDisabled: !cache }],
  [
    'Network.emulateNetworkConditions',
    network
      ? { offline: false, latency: network.latencyMs, downloadThroughput: network.downloadBitsPerSecond / 8, uploadThroughput: network.uploadBitsPerSecond / 8 }
      : { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 },
  ],
  ['Emulation.setCPUThrottlingRate', { rate: cpu }],
];

/** The page's address with the query every run shares and the `params` its condition adds. */
export function urlFor(page, query, { params = {} }) {
  const url = new URL(`${page}${query}`);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  return url.href;
}

export async function drive(taskSpace, { space, pages, query, probe, item, order, viewport, dpr }) {
  const { conditions, measure } = await import(item);
  const task = await taskSpace(space);
  try {
    const page = task.page('p1');
    await page.cdp('Emulation.setDeviceMetricsOverride', { width: viewport[0], height: viewport[1], deviceScaleFactor: dpr, mobile: false });
    await page.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await page.cdp('Page.addScriptToEvaluateOnNewDocument', { source: probe });
    await page.cdp('Network.enable', {});
    const open = async (url) => {
      await page.goto(url);
      await page.waitForFunction(drewBlocks, undefined, { timeout: 30_000 });
    };
    const runs = [];
    for (const run of order) {
      const condition = conditions[run.condition];
      for (const [method, params] of browserFor(condition)) await page.cdp(method, params);
      const url = urlFor(pages[run.engine], query, condition);
      for (let warmup = 0; warmup < (condition.warmups ?? 0); warmup += 1) await open(url);
      await open(url);
      runs.push({ ...run, page: await page.evaluate(seenOnPage), values: await measure(page, condition) });
    }
    return runs;
  } finally {
    await task.finish({ keep: [] });
  }
}
