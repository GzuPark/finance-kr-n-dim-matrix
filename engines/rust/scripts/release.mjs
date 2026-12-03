// The steps of the release workflow that are not GitHub's: `version <tag>` refuses a tag that does not name the
// package's version, and `pack <dir>` packs the built package into `dir` with the release notes that record its
// size, copies the tarball to a name without the version, and prints the tarball's path. GitHub serves the copy
// of the newest release at `releases/latest/download/<name>`. RUST_PACKAGE.md "릴리스".
import { execFileSync } from 'node:child_process';
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { version } = JSON.parse(await readFile(new URL('../package/package.json', import.meta.url), 'utf8'));

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const bytes = (count) => `${count.toLocaleString('en-US')}바이트`;

const [command, argument] = process.argv.slice(2);

if (command === 'version') {
  const tag = argument;
  if (!tag?.startsWith('rust-v')) fail(`태그 ${tag} 는 rust-v<버전> 모양이 아님`);
  const tagged = tag.slice('rust-v'.length);
  if (tagged !== version) fail(`태그의 버전 ${tagged} 와 package.json 의 버전 ${version} 이 다름`);
} else if (command === 'pack') {
  const built = fileURLToPath(new URL('../target/package', import.meta.url));
  const [packed] = JSON.parse(execFileSync('npm', ['pack', built, '--json', '--pack-destination', argument], { encoding: 'utf8' }));
  const notes = [`묶음 \`${packed.filename}\`의 크기는 ${bytes(packed.size)}, 푼 크기는 ${bytes(packed.unpackedSize)}입니다.`, ''];
  await writeFile(join(argument, 'notes.md'), notes.join('\n'));
  await copyFile(join(argument, packed.filename), join(argument, 'gzupark-matrix-engine-rust.tgz'));
  console.log(join(argument, packed.filename));
} else {
  fail(`모르는 명령: ${command}`);
}
