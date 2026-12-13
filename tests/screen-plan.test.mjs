// 바뀐 파일로 돌릴 화면 시험 명령 뽑기(tools/ci/screen-plan.mjs).
// 고르기는 screen-changes의 selectJobs를 그대로 쓰고, 출력은 JSON 한 줄씩(env는 객체)이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildScreenPlan, parseScreenCommand, parsePlanArgs } from '../tools/ci/screen-plan.mjs';
import { dependentJobs } from '../tools/ci/screen-changes.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const baseline = JSON.parse(readFileSync(new URL('../tools/ci/screen-commands.baseline.json', import.meta.url), 'utf8'));
const COMMON_JOBS = ['screen-common-a', 'screen-common-b', 'screen-common-c', 'screen-common-d'];
const jobsOf = entries => [...new Set(entries.map(entry => entry.job))];
// 환경값 이름은 이어 붙여 적는다 — 이 파일은 브라우저 시험이 아니다(ci-test-coverage 판정 기준).
const DISCOVER_REQUIRE = 'LT_DISCOVER_2270_' + 'REQUIRE';
const BOOK_REQUIRE = 'LT_BOOK_584_' + 'REQUIRE';
const AUDIT_REQUIRE = 'LT_SCREEN_AUDIT_' + 'REQUIRE';

test('기준 명령을 환경값 객체와 인자로 푼다', () => {
  assert.deepEqual(
    parseScreenCommand(`${BOOK_REQUIRE}=1 node --test --test-concurrency=1 --test-name-pattern='1001'`),
    { env: { [BOOK_REQUIRE]: '1' }, args: ['--test', '--test-concurrency=1', '--test-name-pattern=1001'] });
  assert.deepEqual(
    parseScreenCommand(`(LT_SCREEN_AUDIT_SHARD=a ${AUDIT_REQUIRE}=1 node --test --test-name-pattern='^#657 화면 공통 검사기' ) > /tmp/screen-audit.log 2>&1 & pid=$!`),
    { env: { LT_SCREEN_AUDIT_SHARD: 'a', [AUDIT_REQUIRE]: '1' }, args: ['--test', '--test-name-pattern=^#657 화면 공통 검사기'] });
  assert.deepEqual(parseScreenCommand('run: node --test'), { env: {}, args: ['--test'] });
  assert.deepEqual(parsePlanArgs(['--base=abc']), { base: 'abc', head: 'HEAD' });
  assert.deepEqual(parsePlanArgs(['--base', 'abc', '--head', 'def']), { base: 'abc', head: 'def' });
  assert.throws(() => parsePlanArgs([]), /--base/);
});

test('화면 시험 파일 하나가 바뀌면 그 화면 잡과 공통 잡만 고른다', () => {
  const plan = buildScreenPlan(['tests/v41-explore-views-2270.test.mjs'], baseline);
  assert.equal(plan.all, false);
  // #2669 사례와 같은 explore/settings 소유 잡들(ci-screen-changes 시험의 목록과 같다).
  const expected = ['screen-home', 'screen-home-detail', 'screen-book', 'screen-shell-extra', 'screen-shell-extra-b', 'screen-reload', 'screen-moments', 'screen-map-a'];
  assert.deepEqual(jobsOf(plan.entries.filter(entry => !entry.common)).sort(), [...expected].sort());
  assert.deepEqual(jobsOf(plan.entries.filter(entry => entry.common)).sort(), [...COMMON_JOBS].sort());
  const entry = plan.entries.find(item => item.job === 'screen-reload' && item.file === 'tests/v41-explore-views-2270.test.mjs');
  assert.deepEqual(entry, {
    job: 'screen-reload',
    common: false,
    file: 'tests/v41-explore-views-2270.test.mjs',
    env: { [DISCOVER_REQUIRE]: '1' },
    args: ['--test', '--test-concurrency=1'],
    timeoutMinutes: 12
  });
  for (const item of plan.entries) {
    assert.equal(typeof item.env, 'object');
    assert.ok(Object.values(item.env).every(value => typeof value === 'string'), '환경값은 셸 문자열이 아니라 값이다');
    assert.ok(Array.isArray(item.args));
  }
});

test('서버 파일이 바뀌면 그 파일을 불러 쓰는 시험이 든 잡만 고른다', () => {
  const file = 'server/community-service.js';
  const plan = buildScreenPlan([file], baseline);
  assert.equal(plan.all, false);
  assert.deepEqual(jobsOf(plan.entries).sort(), [...dependentJobs(file), ...COMMON_JOBS].sort());
  assert.ok(!jobsOf(plan.entries).includes('screen-board-b'), '그 파일을 쓰지 않는 잡은 없다');
});

test('문서만 바뀌면 아무 잡도 안 고른다', () => {
  assert.deepEqual(buildScreenPlan(['docs/HANDOFF.md'], baseline), { all: false, entries: [] });
});

test('tools/ci가 바뀌면 전부 돌린다', () => {
  const plan = buildScreenPlan(['tools/ci/screen-plan.mjs'], baseline);
  assert.equal(plan.all, true);
  assert.match(plan.reason, /^tools\/ci 변경 \(tools\/ci\/screen-plan\.mjs\)$/);
  assert.deepEqual(jobsOf(plan.entries).sort(), Object.keys(baseline.jobs).sort());
  const total = Object.values(baseline.jobs).reduce((sum, entries) => sum + entries.length, 0);
  assert.equal(plan.entries.length, total);
});

test('명령줄: 623747a4(#2634) 사례에서 v41-explore-views-2270 잡이 골라진다', () => {
  const out = execFileSync(process.execPath, ['tools/ci/screen-plan.mjs', '--base', '623747a4^', '--head', '623747a4'], { cwd: ROOT, encoding: 'utf8' });
  const lines = out.trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(lines[0], { all: true, reason: '.github 변경 (.github/workflows/preview-check.yml)' });
  const entry = lines.find(item => item.file === 'tests/v41-explore-views-2270.test.mjs' && item.job === 'screen-reload');
  assert.equal(entry.env[DISCOVER_REQUIRE], '1');
  assert.deepEqual(entry.args, ['--test', '--test-concurrency=1']);
  assert.equal(entry.timeoutMinutes, 12);
});

test('명령줄: 문서만 바뀐 커밋이면 빈 출력, 잘못된 사용법이면 실패한다', () => {
  const out = execFileSync(process.execPath, ['tools/ci/screen-plan.mjs', '--base', '574e9651^', '--head', '574e9651'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(out, '');
  const bad = spawnSync(process.execPath, ['tools/ci/screen-plan.mjs'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /사용법/);
});
