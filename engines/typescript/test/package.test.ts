import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import { localDependencies } from './support/manifest.ts';

test('저장소 안의 패키지를 가리키는 의존을 찾는다', () => {
  const found = localDependencies({
    dependencies: { three: '^0.170.0', 'matrix-engine': 'workspace:*' },
    devDependencies: { 'example-typescript': 'link:../../examples/typescript' },
  });

  assert.deepEqual(found, ['example-typescript', 'matrix-engine']);
});

test('엔진은 저장소의 다른 패키지에 의존하지 않는다', async () => {
  const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

  assert.deepEqual(localDependencies(manifest), []);
});
