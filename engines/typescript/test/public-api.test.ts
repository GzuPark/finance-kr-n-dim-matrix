import assert from 'node:assert/strict';
import { test } from 'node:test';

import * as api from '../src/index.ts';

test('공개 진입점이 내보내는 값은 createMatrix, createView, createEngine, colors 와 두 오류 클래스뿐이다', () => {
  assert.deepEqual(Object.keys(api).sort(), ['DataError', 'QueryError', 'colors', 'createEngine', 'createMatrix', 'createView']);
});
