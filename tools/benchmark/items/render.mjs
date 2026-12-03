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
 * add up, so a page that asks for two frames at once still counts one.
 */
export function frameValues(frames, draws, from, to) {
  const times = [...new Set(frames.map(({ time }) => time))].sort((a, b) => a - b);
  const inWindow = times.filter((time) => frames.some((frame) => frame.time === time && frame.start >= from && frame.start < to));
  if (inWindow.length === 0) throw new Error(`no frame started between ${from} and ${to}`);
  const durations = [];
  const counts = [];
  for (const time of inWindow) {
    const indices = frames.flatMap((frame, index) => (frame.time === time ? [index] : []));
    durations.push(micro(indices.reduce((sum, index) => sum + frames[index].end - frames[index].start, 0)));
    counts.push(draws.filter((draw) => indices.includes(draw.frame)).length);
  }
  const intervals = inWindow.map((time) => {
    const before = times[times.indexOf(time) - 1];
    return before === undefined ? null : micro(time - before);
  });
  const sorted = [...durations].sort((a, b) => a - b);
  return { durations, intervals, draws: counts, median: micro(quantile(sorted, 0.5)), p95: micro(quantile(sorted, 0.95)) };
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const now = () => performance.now();

export const measure = async (page) => {
  await page.click('#rotate');
  await wait(SKIPPED_MS);
  const from = await page.evaluate(now);
  await wait(MEASURED_MS);
  const to = await page.evaluate(now);
  const { frames, draws } = await page.evaluate(() => ({
    frames: window.__benchmark.frames,
    draws: window.__benchmark.draws.map(({ frame }) => ({ frame })),
  }));
  return frameValues(frames, draws, from, to);
};
