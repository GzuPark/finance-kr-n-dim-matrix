import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseSource } from './support/parse.ts';

const parse = (text: string) => parseSource({ path: 'query/a.ts', text });

test('정적 import 와 다시 내보내기의 경로를 모은다', () => {
  const text = "import { a } from './a.ts';\nimport type { T } from './t.ts';\nexport * from './r.ts';\nexport { q } from './q.ts';";

  assert.deepEqual(parse(text).specifiers, ['./a.ts', './t.ts', './r.ts', './q.ts']);
});

test('import 절 안의 주석은 경로 찾기를 흐트러뜨리지 않는다', () => {
  assert.deepEqual(parse("import { a } // it's\nfrom '../view/b.ts';").specifiers, ['../view/b.ts']);
});

test('주석이 낀 동적 import 의 경로를 모은다', () => {
  assert.deepEqual(parse("await import(/* x */ '../view/c.ts');").specifiers, ['../view/c.ts']);
});

test('치환 없는 템플릿 문자열의 동적 import 경로를 모은다', () => {
  assert.deepEqual(parse('await import(`../view/c.ts`);').specifiers, ['../view/c.ts']);
});

test('타입 자리의 import 형식도 경로를 모은다', () => {
  assert.deepEqual(parse("type X = import('./ty.ts').Y;").specifiers, ['./ty.ts']);
});

test('경로를 알 수 없는 동적 import 는 세어 둔다', () => {
  const parsed = parse('await import(`../${name}.ts`);\nawait import(name);');

  assert.equal(parsed.opaqueDynamicImports, 2);
  assert.deepEqual(parsed.specifiers, []);
});

test('문자열과 템플릿 조각의 글자를 모으고 주석은 뺀다', () => {
  const parsed = parse("// it's a note\nconst a = 'x/y';\nconst b = `p/${z}q`; /* 'c' */");

  assert.deepEqual(parsed.strings, ['x/y', 'p/', 'q']);
});
