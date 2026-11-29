import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createDataset } from '../src/index.ts';
import { readContractInput } from './support/datasets.ts';

test('모든 규칙 파일의 규칙이 하나의 데이터로 합쳐진다', async () => {
  const dataset = createDataset(await readContractInput());

  assert.ok(dataset.rules.has('sample_fee_a1b2'));
  assert.ok(dataset.rules.has('kospi_stt_8c89'));
  assert.equal(dataset.rules.size, 19);
});
