// The CPU time of drawing the cube while it spins, per vsync, as METHOD.md "렌더링" asks. Times are ms.

const FULL = {};
const SLICE = { view: 'slice', axis: 'account', id: 'general' };

export const conditions = {
  full: { params: FULL, cpu: 1 },
  'full-slow-cpu': { params: FULL, cpu: 4 },
  slice: { params: SLICE, cpu: 1 },
  'slice-slow-cpu': { params: SLICE, cpu: 4 },
};

const SKIPPED_MS = 1000;
const MEASURED_MS = 5000;

const micro = (ms) => Math.round(ms * 1000) / 1000;

/** The value at rank `q` of `sorted`, interpolated between the two ranks around it. */
const quantile = (sorted, q) => {
  const rank = (sorted.length - 1) * q;
  const below = Math.floor(rank);
  return sorted[below] + (sorted[Math.ceil(rank)] - sorted[below]) * (rank - below);
};

/**
 * The vsyncs whose callbacks started in [`from`, `to`). Callbacks the browser ran for one vsync share its `time` and
 * add up, so a page that asks for two frames at once still counts one. `draws` counts the draws on the canvas and
 * `offscreenDraws` those on another render target.
 */
export function frameValues(frames, draws, from, to) {
  const byTime = Map.groupBy(frames.map((frame, index) => ({ ...frame, index })), ({ time }) => time);
  const times = [...byTime.keys()].sort((a, b) => a - b);
  const drawsIn = Map.groupBy(draws, ({ frame }) => frame);
  const inWindow = times.flatMap((time, order) => (byTime.get(time).some(({ start }) => start >= from && start < to) ? [{ time, order }] : []));
  if (inWindow.length === 0) throw new Error(`no frame started between ${from} and ${to}`);
  const values = { durations: [], intervals: [], draws: [], offscreenDraws: [] };
  for (const { time, order } of inWindow) {
    const callbacks = byTime.get(time);
    const drawn = callbacks.flatMap(({ index }) => drawsIn.get(index) ?? []);
    values.durations.push(micro(callbacks.reduce((sum, { start, end }) => sum + end - start, 0)));
    values.intervals.push(order === 0 ? null : micro(time - times[order - 1]));
    values.draws.push(drawn.filter(({ target }) => target === 'canvas').length);
    values.offscreenDraws.push(drawn.filter(({ target }) => target !== 'canvas').length);
  }
  const sorted = [...values.durations].sort((a, b) => a - b);
  return { ...values, median: micro(quantile(sorted, 0.5)), p95: micro(quantile(sorted, 0.95)) };
}

/** Fails unless the view the page `shows` in its controls is the one its address `search` asks for. */
export function checkView(search, shows) {
  const params = new URLSearchParams(search);
  const view = params.get('view') ?? 'full';
  const asked = view === 'full' ? { axis: '', member: '', front: false } : { axis: params.get('axis'), member: params.get('id'), front: view === 'front' };
  if (JSON.stringify(shows) !== JSON.stringify(asked)) {
    throw new Error(`the page shows the view ${JSON.stringify(shows)}, not ${JSON.stringify(asked)} that ${search} asks for`);
  }
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const now = () => performance.now();

export const measure = async (page) => {
  const { search, shows } = await page.evaluate(() => ({
    search: location.search,
    shows: {
      axis: document.querySelector('#axis').value,
      member: document.querySelector('#member').value,
      front: document.querySelector('#front').checked,
    },
  }));
  checkView(search, shows);
  await page.click('#rotate');
  await wait(SKIPPED_MS);
  const from = await page.evaluate(now);
  await wait(MEASURED_MS);
  const to = await page.evaluate(now);
  const { frames, draws } = await page.evaluate(() => ({
    frames: window.__benchmark.frames,
    draws: window.__benchmark.draws.map(({ frame, target }) => ({ frame, target })),
  }));
  return frameValues(frames, draws, from, to);
};
