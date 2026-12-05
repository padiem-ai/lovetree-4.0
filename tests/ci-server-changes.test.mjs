import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classify, INSTALL_FILES } from '../tools/ci/server-changes.mjs';

const changed = files => classify(files).changed;

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEPLOY = 'deploy/host-com2/lovetree-api/';
const read = path => readFileSync(resolve(ROOT, path), 'utf8');
// server/ 와 배포 디렉터리는 접두사로 판정하므로 설치 목록 대조에서 뺀다.
const listed = files => files.filter(f => !f.startsWith('server/') && !f.startsWith(DEPLOY)).sort();

function installScriptFiles() {
  return [...read(DEPLOY + 'install.sh').matchAll(/install -m 0644 "\$source_root\/([^"]+)"/g)].map(m => m[1]);
}

function autodeployTriggers() {
  const text = read(DEPLOY + 'autodeploy.sh');
  const block = text.slice(text.indexOf('has_api=0'), text.indexOf('if (( ! has_api ))'));
  const body = block.slice(block.indexOf('case "$file" in') + 'case "$file" in'.length, block.indexOf(') has_api=1'));
  return body.replace(/\\\n/g, '|').replace(/\n/g, '|').split('|').map(s => s.trim()).filter(Boolean);
}

test('install.sh 복사 목록·autodeploy 트리거·INSTALL_FILES가 같다', () => {
  const copied = listed(installScriptFiles());
  const triggers = listed(autodeployTriggers().filter(p => !p.includes('*')));
  assert.ok(copied.length > 20);
  assert.deepEqual(triggers, copied);
  assert.deepEqual(listed([...INSTALL_FILES]), copied);
});

test('설치 대상 목록의 파일은 모두 저장소에 있다', () => {
  for (const file of INSTALL_FILES) assert.equal(existsSync(resolve(ROOT, file)), true, file);
});

test('서버 코드·배포 스크립트·의존성이 바뀌면 서버 바뀜이다', () => {
  assert.equal(changed(['server/index.js']), true);
  assert.equal(changed(['deploy/host-com2/lovetree-api/install.sh']), true);
  assert.equal(changed(['package.json']), true);
  assert.equal(changed(['package-lock.json']), true);
});

test('서버 관련 시험이 바뀌면 서버 바뀜이다', () => {
  assert.equal(changed(['tests/admin-roles-postgres.test.mjs']), true);
  assert.equal(changed(['tests/migrations-postgres.test.mjs']), true);
  assert.equal(changed(['tests/install-preflight.test.mjs']), true);
});

test('판정 도구와 판정이 들어 있는 워크플로는 서버 바뀜이다', () => {
  assert.equal(changed(['tools/ci/server-changes.mjs']), true);
  assert.equal(changed(['.github/workflows/ci.yml']), true);
});

test('운영 설치 대상 파일 하나만 바뀌어도 서버 바뀜이다', () => {
  assert.equal(changed(['public/v41/tree-open-view.mjs']), true);
  assert.equal(changed(['public/v41/youtube-id.mjs']), true);
  assert.equal(changed(['src/domain.js']), true);
  assert.equal(changed(['tools/persona-key.mjs']), true);
  assert.equal(changed(['tools/accounts-recent.mjs']), true);
  assert.equal(changed(['public/v41/account-email-format.mjs']), true);
  assert.equal(changed(['deploy/host-com2/lovetree-api/install.sh']), true);
});

test('확실히 서버와 무관한 것은 서버 바뀜이 아니다', () => {
  assert.equal(changed(['docs/HANDOFF.md']), false);
  assert.equal(changed(['public/v41/views/track58-pinboard.html']), false);
  assert.equal(changed(['public/v41/shell.css']), false);
  assert.equal(changed(['tests/v41-moment-list.test.mjs']), false);
  assert.equal(changed(['legacy-4.0/main.js']), false);
  assert.equal(changed(['legacy-4.0/views/book.js']), false);
  assert.equal(changed(['legacy-4.0/README.md']), false);
});

test('모르는 경로와 src 새 파일은 애매하므로 서버 바뀜이다', () => {
  assert.equal(changed(['src/new-thing.js']), true);
  assert.equal(changed(['alpine/new-tool.sh']), true);
});
