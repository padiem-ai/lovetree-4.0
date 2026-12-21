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

// #2880: 점검 스크립트가 서버 함수·상수를 그대로 불러 쓴다. 이름이 바뀌면 여기서 먼저 실패한다.
test('scripts/generic-smoke.mjs 를 불러도 오류가 없고 시간 제한이 서버 상수와 같다', async () => {
  const smoke = await import('../scripts/generic-smoke.mjs');
  const { TRANSLATE_GENERIC_TIMEOUT_MS } = await import('../server/text-translation.js');
  const { SCOUT_GENERIC_TIMEOUT_MS } = await import('../server/scout-draft-generic.js');
  const { AI_MODERATION_TIMEOUT_MS } = await import('../server/ai-auto-moderation.js');
  const { ASSIST_GENERIC_TIMEOUT_MS } = await import('../server/ai-assist-json-generic.js');
  const { ASSIST_ASK_TIMEOUT_MS } = await import('../server/ai-assist.js');
  assert.equal(smoke.SMOKE_TIMEOUTS.translate, TRANSLATE_GENERIC_TIMEOUT_MS);
  assert.equal(smoke.SMOKE_TIMEOUTS.scout_draft, SCOUT_GENERIC_TIMEOUT_MS);
  assert.equal(smoke.SMOKE_TIMEOUTS.moderation, AI_MODERATION_TIMEOUT_MS);
  assert.equal(smoke.SMOKE_TIMEOUTS.assist_json, ASSIST_GENERIC_TIMEOUT_MS);
  assert.equal(smoke.SMOKE_TIMEOUTS.assist_ask, ASSIST_ASK_TIMEOUT_MS);
  // 점검 실행 파일의 전체 제한(timeout 300초) 안에 다섯 기능 합이 들어가야 한다.
  assert.ok(smoke.SMOKE_TOTAL_TIMEOUT_MS <= 300_000, `total=${smoke.SMOKE_TOTAL_TIMEOUT_MS}`);
});

// #3057: 첫 글자 대기(first_content_ms)는 기능별 서버 상수 하나로 두고, 전체 제한보다 짧아야 한다.
test('#3057 첫 글자 대기 상수: 기능별 first_content_ms 가 전체 제한보다 짧고, 일반 판단은 12초+2차 후보 몫 8초가 20초 안이다', async () => {
  const { MODERATION_FIRST_CONTENT_MS } = await import('../server/ai-moderation-generic.js');
  const { AI_MODERATION_TIMEOUT_MS } = await import('../server/ai-auto-moderation.js');
  const { TRANSLATE_GENERIC_FIRST_CONTENT_MS, TRANSLATE_GENERIC_TIMEOUT_MS } = await import('../server/text-translation.js');
  const { SCOUT_GENERIC_FIRST_CONTENT_MS, SCOUT_GENERIC_TIMEOUT_MS } = await import('../server/scout-draft-generic.js');
  const { ASSIST_GENERIC_DEFAULT_FIRST_CONTENT_MS, ASSIST_GENERIC_TIMEOUT_MS } = await import('../server/ai-assist-json-generic.js');
  const { ASSIST_ASK_TIMEOUT_MS } = await import('../server/ai-assist.js');
  assert.equal(AI_MODERATION_TIMEOUT_MS, 20_000);
  assert.equal(MODERATION_FIRST_CONTENT_MS, 12_000);
  assert.ok(MODERATION_FIRST_CONTENT_MS < AI_MODERATION_TIMEOUT_MS, '첫 글자 대기 < 전체 제한');
  // 1차가 12초에 끊겨도 전체 20초 안에 2차 후보가 받는 몫 8초가 남는다.
  assert.ok(AI_MODERATION_TIMEOUT_MS - MODERATION_FIRST_CONTENT_MS >= 8_000, 'moderation 2차 후보 여유 8초');
  assert.equal(TRANSLATE_GENERIC_FIRST_CONTENT_MS, 12_000);
  assert.ok(TRANSLATE_GENERIC_FIRST_CONTENT_MS < TRANSLATE_GENERIC_TIMEOUT_MS);
  assert.equal(SCOUT_GENERIC_FIRST_CONTENT_MS, 12_000);
  assert.ok(SCOUT_GENERIC_FIRST_CONTENT_MS < SCOUT_GENERIC_TIMEOUT_MS);
  // assist_json·assist_ask 는 이번에 바꾸지 않는다(기본 10초 그대로, 전체 제한보다 짧다).
  assert.equal(ASSIST_GENERIC_DEFAULT_FIRST_CONTENT_MS, 10_000);
  assert.ok(ASSIST_GENERIC_DEFAULT_FIRST_CONTENT_MS < ASSIST_GENERIC_TIMEOUT_MS);
  assert.ok(ASSIST_GENERIC_DEFAULT_FIRST_CONTENT_MS < ASSIST_ASK_TIMEOUT_MS);
});
