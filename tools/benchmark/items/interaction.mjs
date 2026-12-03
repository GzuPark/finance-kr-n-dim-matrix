// From one user operation to the last draw it caused, as METHOD.md "상호작용" asks. Times are ms after the start event.
import { checkView } from './render.mjs';

const QUIET_MS = 250;
const SLICE = { view: 'slice', axis: 'account', id: 'general' };
const FRONT = { view: 'front', axis: 'account', id: 'general' };

export const conditions = {
  slice: { operation: 'axis', params: {}, start: 'change', motion: true },
  front: { operation: 'front', params: SLICE, start: 'change', motion: true },
  back: { operation: 'back', params: FRONT, start: 'click', motion: true },
  account: { operation: 'account', params: {}, start: 'change', motion: true },
  select: { operation: 'cell', params: FRONT, start: 'pointerup', motion: false, tip: true },
  hover: { operation: 'hover', params: FRONT, start: 'pointermove', motion: false, tip: true },
};

/** How long the page has gone without drawing or running a frame, at its time `now`. */
export function quietFor({ draws, frames }, now) {
  return now - Math.max(-Infinity, ...draws.map(({ at }) => at), ...frames.map(({ end }) => end));
}

/** Whether the page has answered the operation that began at `since`: its start event and a draw after it. */
export function answered({ inputs, draws }, { start: type }, since) {
  const started = inputs.find((input) => input.type === type && input.at >= since);
  return started !== undefined && draws.some(({ at }) => at >= started.at);
}

/** The values of one operation from the probe's `marks`, its first `start` event after `since` the time it began. */
export function interactionValues({ inputs, draws, frames, tips }, { start: type, motion, tip: tipped = false }, since) {
  const started = inputs.find((input) => input.type === type && input.at >= since);
  if (!started) throw new Error(`no ${type} came after the operation began`);
  const start = started.at;
  const after = draws.filter(({ at }) => at >= start);
  if (after.length === 0) throw new Error(`the page drew nothing after the ${type}`);
  const end = after.at(-1).at;
  const framed = motion ? after.find(({ frame }) => frame !== null) : undefined;
  const tip = tipped ? tips.find((at) => at >= start) : undefined;
  if (tipped && tip === undefined) throw new Error(`the tooltip did not show after the ${type}`);
  return {
    start,
    inHandler: after[0].frame === null ? after[0].at - start : null,
    firstFrame: framed ? framed.at - start : null,
    end: end - start,
    // The time the browser gave the frame's callbacks: when the frame began, which can be before the event.
    firstFrameTime: framed ? frames[framed.frame].time - start : null,
    tip: tip === undefined ? null : tip - start,
  };
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const SETTLE_MS = 10_000;

/**
 * Waits until `ready` holds for what the probe recorded, then until the page has been quiet for `QUIET_MS`: no draw
 * and no frame. METHOD.md "상호작용" "끝남".
 */
async function settle(page, ready = () => true) {
  const deadline = Date.now() + SETTLE_MS;
  while (Date.now() < deadline) {
    const { marks, now } = await page.evaluate(() => {
      const { inputs, draws, frames } = window.__benchmark;
      return { marks: { inputs, draws, frames }, now: performance.now() };
    });
    if (ready(marks) && quietFor(marks, now) >= QUIET_MS) return;
    await wait(50);
  }
  throw new Error(`the page did not settle in ${SETTLE_MS / 1000} seconds`);
}

/**
 * Where on the canvas the pointer goes, as a share of its width and height. In the front view of `general` on
 * 2026-01-01 a block sits there in both engines; the middle of the canvas is an empty cell, which neither engine
 * answers.
 */
const CELL = [0.4, 0.6];

/** The point `CELL` in CSS pixels, after checking that the canvas is what a pointer there reaches. */
async function cellPoint(page) {
  const point = await page.evaluate(([fx, fy]) => {
    const box = document.querySelector('canvas').getBoundingClientRect();
    const x = box.left + box.width * fx;
    const y = box.top + box.height * fy;
    return { x, y, canvas: document.elementFromPoint(x, y) === document.querySelector('canvas') };
  }, CELL);
  if (!point.canvas) throw new Error(`the canvas is not under the pointer at ${point.x}, ${point.y}`);
  return point;
}

const mouse = (page, type, { x, y }) => page.cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
const move = (page, point) => page.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y });

/** What the user does in each operation. Each resolves once the input has been sent. */
const OPERATIONS = {
  axis: (page) => page.selectOption('#axis', 'account'),
  front: (page) => page.click('#front'),
  back: (page) => page.click('#back'),
  account: (page) => page.click('#accounts label:first-child input'),
  cell: async (page, point) => {
    await mouse(page, 'mousePressed', point);
    await mouse(page, 'mouseReleased', point);
  },
  hover: (page, point) => move(page, point),
};

export const measure = async (page, condition) => {
  const { search, shows } = await page.evaluate(() => ({
    search: location.search,
    shows: {
      axis: document.querySelector('#axis').value,
      member: document.querySelector('#member').value,
      front: document.querySelector('#front').checked,
    },
  }));
  checkView(search, shows);
  const away = await page.evaluate(() => {
    const box = document.querySelector('#axis').getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  });
  await move(page, away);
  const point = condition.operation === 'cell' || condition.operation === 'hover' ? await cellPoint(page) : undefined;
  if (condition.operation === 'cell') await move(page, point);
  await settle(page);
  if (condition.operation === 'cell' && !(await page.evaluate(() => document.querySelector('#tip').classList.contains('shown')))) {
    throw new Error('no block is under the pointer to select');
  }
  const since = await page.evaluate(() => performance.now());
  await OPERATIONS[condition.operation](page, point);
  await settle(page, (marks) => answered(marks, condition, since));
  const marks = await page.evaluate(() => {
    const { inputs, draws, frames, tips } = window.__benchmark;
    return { inputs, draws, frames, tips };
  });
  return interactionValues(marks, condition, since);
};
