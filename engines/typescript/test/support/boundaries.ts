import { posix } from 'node:path';

import { parseSource } from './parse.ts';
import type { SourceFile } from './sources.ts';

type Boundary = { modules: readonly string[]; packages: readonly string[] };

const BOUNDARIES: Record<string, Boundary> = {
  query: { modules: [], packages: [] },
  view: { modules: ['query'], packages: [] },
  renderer: { modules: ['view'], packages: ['three'] },
  engine: { modules: ['query', 'view', 'renderer'], packages: [] },
};

const ENTRY = 'index.ts';

export type Violation = { file: string; specifier: string; reason: string };

function moduleOf(path: string): string | undefined {
  return path.includes('/') ? path.split('/')[0] : undefined;
}

function packageOf(specifier: string): string {
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : (parts[0] ?? specifier);
}

function reasonFor(file: string, specifier: string): string | undefined {
  const from = moduleOf(file);
  const boundary = from === undefined ? undefined : BOUNDARIES[from];

  if (specifier.startsWith('node:')) return '엔진은 Node 기능을 쓰지 않음';

  if (!specifier.startsWith('.')) {
    const allowed = boundary?.packages ?? [];
    return allowed.includes(packageOf(specifier)) ? undefined : `${from ?? '공개 진입점'} 은 이 패키지를 쓸 수 없음`;
  }

  const target = posix.normalize(posix.join(posix.dirname(file), specifier));
  if (target.startsWith('..')) return 'src 밖의 파일';

  const to = moduleOf(target);
  if (to === from) return undefined;
  if (to === undefined) return '모듈은 공개 진입점을 가져올 수 없음';
  if (from !== undefined && !boundary?.modules.includes(to)) return `${from} 은 ${to} 를 가져올 수 없음`;
  return target === `${to}/${ENTRY}` ? undefined : `${to} 의 파일은 ${to}/${ENTRY} 로만 가져올 수 있음`;
}

export function findViolations(files: readonly SourceFile[]): Violation[] {
  return files.flatMap((file) => {
    if (!file.path.endsWith('.ts')) {
      return [{ file: file.path, specifier: file.path, reason: 'src 에는 .ts 파일만 둘 수 있음' }];
    }
    const from = moduleOf(file.path);
    if (from === undefined && file.path !== ENTRY) {
      return [{ file: file.path, specifier: file.path, reason: '모듈 표에 없는 파일' }];
    }
    if (from !== undefined && !(from in BOUNDARIES)) {
      return [{ file: file.path, specifier: from, reason: '모듈 표에 없는 폴더' }];
    }
    const { specifiers, opaqueDynamicImports } = parseSource(file);
    const opaque = Array.from({ length: opaqueDynamicImports }, () => ({
      file: file.path,
      specifier: '동적 import',
      reason: '경로를 글자로 알 수 없는 import',
    }));
    const found = specifiers.flatMap((specifier) => {
      const reason = reasonFor(file.path, specifier);
      return reason === undefined ? [] : [{ file: file.path, specifier, reason }];
    });
    return [...found, ...opaque];
  });
}
