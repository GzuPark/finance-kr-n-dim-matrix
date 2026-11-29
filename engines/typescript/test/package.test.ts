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

test('portal 과 경로로 쓴 의존도 저장소 안의 패키지로 본다', () => {
  const found = localDependencies({
    dependencies: {
      a: 'portal:../a',
      b: '../../examples/typescript',
      c: './c',
      d: '~/d',
      e: '/abs/e',
      three: '^0.170.0',
      f: 'npm:three@0.170.0',
    },
  });

  assert.deepEqual(found, ['a', 'b', 'c', 'd', 'e']);
});

test('엔진은 저장소의 다른 패키지에 의존하지 않는다', async () => {
  const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

  assert.deepEqual(localDependencies(manifest), []);
});
