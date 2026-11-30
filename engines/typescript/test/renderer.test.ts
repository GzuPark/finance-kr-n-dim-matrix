import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createRenderer } from '../src/renderer/index.ts';

function canvasWith(getContext: () => unknown): HTMLCanvasElement {
  return { getContext } as unknown as HTMLCanvasElement;
}

test('WebGL2 를 얻지 못하면 렌더러 대신 실패를 값으로 돌려준다', () => {
  assert.deepEqual(createRenderer(canvasWith(() => null)), { ok: false, reason: 'webgl_unavailable' });
});

test('WebGL2 를 얻다가 던져도 실패를 값으로 돌려준다', () => {
  const throwing = canvasWith(() => {
    throw new Error('context lost');
  });
  assert.deepEqual(createRenderer(throwing), { ok: false, reason: 'webgl_unavailable' });
});
