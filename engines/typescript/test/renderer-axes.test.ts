import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { CylinderGeometry, Mesh, Sprite } from 'three';

import { buildAxes } from '../src/renderer/axes.ts';
import type { CubeAxis } from '../src/view/index.ts';

const AXIS: CubeAxis = { axis: 'account', text: '계좌', edges: [{ from: [-1, 2, 0], to: [1, 2, 0], away: [0, 1, 0] }] };

const original = Object.getOwnPropertyDescriptor(globalThis, 'document');

before(() => {
  const canvas = { width: 0, height: 0, getContext: () => null };
  Object.defineProperty(globalThis, 'document', { value: { createElement: () => canvas }, configurable: true });
});

after(() => {
  if (original) Object.defineProperty(globalThis, 'document', original);
  else Reflect.deleteProperty(globalThis, 'document');
});

test('축마다 선 하나와 제목 하나만 더하고 끝에 다른 것을 달지 않는다', () => {
  const { group } = buildAxes([AXIS], [], '#ffffff');

  assert.equal(group.children.length, 2);
  const [line, title] = group.children;
  assert.ok(line instanceof Mesh && line.geometry instanceof CylinderGeometry);
  assert.equal(line.children.length, 0);
  assert.ok(title instanceof Sprite);
});
