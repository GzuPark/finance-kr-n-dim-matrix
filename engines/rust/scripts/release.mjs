// The steps of the release workflow that are not GitHub's: `version <tag>` refuses a tag that does not name the
// package's version. RUST_PACKAGE.md "릴리스".
import { readFile } from 'node:fs/promises';

const { version } = JSON.parse(await readFile(new URL('../package/package.json', import.meta.url), 'utf8'));

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const [command, tag] = process.argv.slice(2);

if (command === 'version') {
  if (!tag?.startsWith('rust-v')) fail(`태그 ${tag} 는 rust-v<버전> 모양이 아님`);
  const tagged = tag.slice('rust-v'.length);
  if (tagged !== version) fail(`태그의 버전 ${tagged} 와 package.json 의 버전 ${version} 이 다름`);
} else {
  fail(`모르는 명령: ${command}`);
}
