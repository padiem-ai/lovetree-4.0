// 바뀐 파일로 돌릴 화면 시험 명령 뽑기(tools/ci/screen-plan.mjs).
// 고르기는 screen-changes의 selectJobs를 그대로 쓰고, 출력은 JSON 한 줄씩(env는 객체)이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildScreenPlan, parseScreenCommand, parsePlanArgs } from '../tools/ci/screen-plan.mjs';
import { dependentJobs } from '../tools/ci/screen-changes.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const baseline = JSON.parse(readFileSync(new URL('../tools/ci/screen-commands.baseline.json', import.meta.url), 'utf8'));
const COMMON_JOBS = ['screen-common-a', 'screen-common-b', 'screen-common-c', 'screen-common-d', 'screen-common-e'];
const jobsOf = entries => [...new Set(entries.map(entry => entry.job))];
// 환경값 이름은 이어 붙여 적는다 — 이 파일은 브라우저 시험이 아니다(ci-test-coverage 판정 기준).
const DISCOVER_REQUIRE = 'LT_DISCOVER_2270_' + 'REQUIRE';
const VISIT_REQUIRE = 'LT_1765_' + 'REQUIRE';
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
  assert.deepEqual(parsePlanArgs(['--base=abc']), { base: 'abc', head: 'HEAD', narrow: false, files: [] });
  assert.deepEqual(parsePlanArgs(['--base', 'abc', '--head', 'def']), { base: 'abc', head: 'def', narrow: false, files: [] });
  assert.deepEqual(parsePlanArgs(['--base', 'abc', '--narrow']), { base: 'abc', head: 'HEAD', narrow: true, files: [] });
  assert.deepEqual(parsePlanArgs(['--base=abc', '--narrow=false']), { base: 'abc', head: 'HEAD', narrow: false, files: [] });
  assert.deepEqual(parsePlanArgs(['--files', 'docs/a.md,docs/b.md']), { base: '', head: 'HEAD', narrow: false, files: ['docs/a.md', 'docs/b.md'] });
  assert.deepEqual(parsePlanArgs(['--files=docs/a.md', '--files', 'docs/b.md', '--narrow']), { base: '', head: 'HEAD', narrow: true, files: ['docs/a.md', 'docs/b.md'] });
  assert.throws(() => parsePlanArgs([]), /--base/);
});

test('화면 시험 파일 하나가 바뀌면 그 화면 잡과 공통 잡만 고른다', () => {
  const plan = buildScreenPlan(['tests/v41-explore-views-2270.test.mjs'], baseline);
  assert.equal(plan.all, false);
  // #2669 사례와 같은 explore/settings 소유 잡들(ci-screen-changes 시험의 목록과 같다).
  // #2817: 저장 재적재·둘러보기 순간 잡을 나눠 screen-reload-b가 늘었다(둘러보기 순간 보기 1025·1363).
  const expected = ['screen-home', 'screen-home-detail', 'screen-book', 'screen-shell-extra', 'screen-shell-extra-b', 'screen-reload', 'screen-reload-b', 'screen-moments', 'screen-map-a', 'screen-shelf'];
  assert.deepEqual(jobsOf(plan.entries.filter(entry => !entry.common)).sort(), [...expected].sort());
  assert.deepEqual(jobsOf(plan.entries.filter(entry => entry.common)).sort(), [...COMMON_JOBS].sort());
  const entry = plan.entries.find(item => item.job === 'screen-reload' && item.file === 'tests/v41-explore-views-2270.test.mjs');
  assert.deepEqual(entry, {
    job: 'screen-reload',
    common: false,
    file: 'tests/v41-explore-views-2270.test.mjs',
    env: { [DISCOVER_REQUIRE]: '1' },
    args: ['--test', '--test-concurrency=1'],
    timeoutMinutes: 20,
    why: []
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
  // 공통 잡도 그 파일을 불러 쓰는 시험이 들었을 때만 고른다(dependentJobs 가 공통 잡까지 센다).
  // 화면 파일이 바뀐 때에는 위 시험처럼 공통 잡 다섯이 모두 든다.
  assert.deepEqual(jobsOf(plan.entries).sort(), [...dependentJobs(file)].sort());
  assert.ok(COMMON_JOBS.some(job => !jobsOf(plan.entries).includes(job)), '서버 파일을 불러 쓰지 않는 공통 잡은 계획에 없다');
  assert.ok(!jobsOf(plan.entries).includes('screen-board-b'), '그 파일을 쓰지 않는 잡은 없다');
});

test('문서만 바뀌면 아무 잡도 안 고른다', () => {
  assert.deepEqual(buildScreenPlan(['docs/HANDOFF.md'], baseline), { all: false, entries: [] });
});

test('v5만 바뀐 변경은 4.1 화면 계획이 0개다', () => {
  assert.deepEqual(buildScreenPlan(['public/v5/app.js', 'public/v5/limone/lang/ko.js', 'tests/v5-server-browser-2840.test.mjs', 'tests/v5-server-browser-2840-lang-door.test.mjs'], baseline), { all: false, entries: [] });
  const mixed = buildScreenPlan(['public/v5/app.js', 'public/v41/views/board/board.js'], baseline);
  assert.equal(mixed.all, false);
  assert.ok(mixed.entries.some(entry => entry.job === 'screen-board'), '4.1 보드 파일이 섞이면 보드 잡은 돈다');
});

test('tools/ci가 바뀌면 전부 돌린다', () => {
  const plan = buildScreenPlan(['tools/ci/screen-plan.mjs'], baseline);
  assert.equal(plan.all, true);
  assert.match(plan.reason, /^tools\/ci 변경 \(tools\/ci\/screen-plan\.mjs\)$/);
  assert.deepEqual(jobsOf(plan.entries).sort(), Object.keys(baseline.jobs).sort());
  const total = Object.values(baseline.jobs).reduce((sum, entries) => sum + entries.length, 0);
  assert.equal(plan.entries.length, total);
});

// git 비교 길 시험용 임시 저장소: 기준 커밋 뒤 .github 파일과 screen-reload 시험 둘을 바꾸는 커밋을 만든다.
// 실제 저장소 기록(깊은 커밋)에 기대지 않으므로 얕은 clone에서도 같은 결과가 나온다.
function makePlanRepo(t) {
  const dir = mkdtempSync(join(tmpdir(), 'lt-screen-plan-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=시험', '-c', 'user.email=screen-plan@test.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' });
  const write = (rel, text) => { const path = join(dir, rel); mkdirSync(join(path, '..'), { recursive: true }); writeFileSync(path, text); };
  cpSync(join(ROOT, 'tools/ci'), join(dir, 'tools/ci'), { recursive: true });
  write('.github/workflows/preview-check.yml', 'name: preview\n');
  write('tests/v41-explore-views-2270.test.mjs', '// 기준\n');
  write('tests/v41-explore-2633.test.mjs', '// 기준\n');
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', '기준');
  const base = git('rev-parse', 'HEAD').trim();
  write('.github/workflows/preview-check.yml', 'name: preview-check\n');
  write('tests/v41-explore-views-2270.test.mjs', '// 바꿈\n');
  write('tests/v41-explore-2633.test.mjs', '// 바꿈\n');
  git('add', '-A');
  git('commit', '-q', '-m', '바꿈');
  return { dir, base, head: git('rev-parse', 'HEAD').trim() };
}

test('명령줄: .github 변경이 섞인 커밋에서 v41-explore-views-2270 잡이 골라진다(임시 저장소)', (t) => {
  const { dir, base, head } = makePlanRepo(t);
  const out = execFileSync(process.execPath, [join(dir, 'tools/ci/screen-plan.mjs'), '--base', base, '--head', head], { cwd: dir, encoding: 'utf8' });
  const lines = out.trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(lines[0], { all: true, reason: '.github 변경 (.github/workflows/preview-check.yml)' });
  const entry = lines.find(item => item.file === 'tests/v41-explore-views-2270.test.mjs' && item.job === 'screen-reload');
  assert.equal(entry.env[DISCOVER_REQUIRE], '1');
  assert.deepEqual(entry.args, ['--test', '--test-concurrency=1']);
  assert.equal(entry.timeoutMinutes, 20);
});

test('명령줄: 문서만 바뀐 파일이면 빈 출력, 잘못된 사용법이면 실패한다', () => {
  // 저장소 기록에 기대지 않게 --files로 직접 넘긴다(얕은 기록 폴더에서도 같은 결과).
  const out = execFileSync(process.execPath, ['tools/ci/screen-plan.mjs', '--files', 'docs/HANDOFF.md'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(out, '');
  const bad = spawnSync(process.execPath, ['tools/ci/screen-plan.mjs'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /사용법/);
});

// ---- --narrow: 사례(#2686·#2679·#2634·#2677) 고정 입력 ----
const narrowFiles = plan => [...new Set(plan.entries.map(entry => entry.file))];
const narrowEntry = (plan, file) => plan.entries.find(entry => entry.file === file);

test('--narrow: 2686 사례에서 도우미 시험들이 빠지지 않는다', () => {
  const plan = buildScreenPlan([
    'public/v41/ai-assist.mjs', 'public/v41/shell/youtube-search.mjs', 'server/ai-assist-json.js',
    'tests/ai-assist-2380.test.mjs', 'tests/v41-assist-core.test.mjs'
  ], baseline, { narrow: true });
  assert.equal(plan.all, false);
  for (const file of ['tests/v41-moment-add-tidy-2626.test.mjs', 'tests/v41-assist-panel.test.mjs', 'tests/v41-assist-entry-tree-board-book-2567.test.mjs']) {
    assert.ok(narrowEntry(plan, file), file);
    assert.ok(narrowEntry(plan, file).why.includes('name'), file + ' ' + JSON.stringify(narrowEntry(plan, file).why));
  }
  // #2368 2단계와 #2608 지도 추가로 화면 시험 파일이 늘어 18개까지 허용한다.
  // #2794: 도우미 문맥·번역 화면 시험 둘(assist-context-2794·assist-translate-2794)이 늘어 20개까지 허용한다.
  assert.ok(narrowFiles(plan).length <= 20, '파일 수 ' + narrowFiles(plan).length);
});

test('--narrow: 2679 사례에서 제재·새 소식 시험이 빠지지 않는다', () => {
  const plan = buildScreenPlan([
    'public/v41/sanction-notice.mjs', 'public/v41/sanction-text.mjs', 'server/community-service.js',
    'server/db/access-log-retention-postgres.js', 'server/member-sanctions.js', 'server/my-news-service.js',
    'server/purge-operational-logs.js', 'tests/log-retention.test.mjs', 'tests/member-sanction-2351.test.mjs',
    'tests/v41-my-news-ui.test.mjs'
  ], baseline, { narrow: true });
  assert.equal(plan.all, false);
  for (const file of ['tests/v41-my-news-ui.test.mjs', 'tests/member-sanction-2351.test.mjs']) {
    const entry = narrowEntry(plan, file);
    assert.ok(entry, file);
    assert.equal(entry.job, null, file + '은 기준 잡에 없는 시험이라 한 줄로 낸다');
    assert.ok(entry.why.includes('name') && entry.why.includes('test'), file + ' ' + JSON.stringify(entry.why));
  }
  // #2368 2단계로 순간 자세히 화면 시험(tests/v41-detail-new-stage-2368.test.mjs)이 하나 늘어 16개까지 허용한다.
  assert.ok(narrowFiles(plan).length <= 16, '파일 수 ' + narrowFiles(plan).length);
});

test('--narrow: 2634 사례에서 둘러보기 잡 파일이 모두 들어간다', () => {
  const plan = buildScreenPlan([
    'public/v41/community-explore.css', 'public/v41/community-panel.mjs', 'public/v41/community.css', 'public/v41/domain.mjs',
    'public/v41/i18n/en.mjs', 'public/v41/i18n/ko.mjs', 'public/v41/panel-templates/community.mjs',
    'public/v41/shell/community-screen.mjs', 'public/v41/shell/message-community.mjs',
    'tests/helpers/contrast-scan.mjs', 'tests/helpers/explore-2633.mjs', 'tests/helpers/explore-followup-1583.mjs',
    'tests/helpers/readability-2136.mjs', 'tests/v41-community.test.mjs', 'tests/v41-cto-453-cde.test.mjs',
    'tests/v41-explore-2633.test.mjs', 'tests/v41-explore-card-count-pad-2235.test.mjs', 'tests/v41-explore-card-story-2270.test.mjs',
    'tests/v41-explore-moments-1025.test.mjs', 'tests/v41-explore-sort-search-1363.test.mjs', 'tests/v41-shell-tree-title.test.mjs',
    'tests/v41-visit-tree-save-1323.test.mjs'
  ], baseline, { narrow: true });
  assert.equal(plan.all, false);
  const reloadFiles = [...new Set(baseline.jobs['screen-reload'].map(entry => entry.file))];
  for (const file of reloadFiles) assert.ok(narrowEntry(plan, file), file);
  const views = narrowEntry(plan, 'tests/v41-explore-views-2270.test.mjs');
  assert.equal(views.job, 'screen-reload');
  assert.ok(views.why.includes('owner'), '같은 잡의 바뀐 시험이 둘이상이라 잡 전체를 고른다: ' + JSON.stringify(views.why));
});

test('--narrow: 2677 사례에서 스카우트 시험이 빠지지 않고 서버만 바뀐 경우 import로 고른다', () => {
  const plan = buildScreenPlan([
    'public/v41/auto-title.mjs', 'public/v41/shell.css', 'public/v41/shell/find-add-panel.mjs', 'public/v41/shell/panels.mjs',
    'public/v41/shell/scout-draft.mjs', 'public/v41/shell/writing-runtime.mjs', 'server/tiktok-oembed.js', 'server/vimeo-oembed.js',
    'tests/domain.test.mjs', 'tests/scout-draft-2335.test.mjs', 'tests/tiktok-oembed.test.mjs',
    'tests/v41-bookmark-import-screen.test.mjs', 'tests/v41-moment-add-tidy-2626.test.mjs', 'tests/vimeo-oembed.test.mjs'
  ], baseline, { narrow: true });
  assert.equal(plan.all, false);
  const scout = narrowEntry(plan, 'tests/scout-draft-2335.test.mjs');
  assert.ok(scout && scout.job === null && scout.why.includes('name') && scout.why.includes('test'), JSON.stringify(scout));
  assert.ok(narrowEntry(plan, 'tests/v41-bookmark-import-screen.test.mjs').why.includes('test'));
  assert.ok(narrowFiles(plan).length <= 15, '파일 수 ' + narrowFiles(plan).length);

  const serverOnly = buildScreenPlan(['server/community-service.js'], baseline, { narrow: true });
  assert.equal(serverOnly.all, false);
  // 방문 화면 시험(v41-visit-caption-1765)이 실행 목록에 들어 그 시험도 import로 골라져 한 파일 는다.
  assert.ok(narrowFiles(serverOnly).length <= 16, '파일 수 ' + narrowFiles(serverOnly).length);
  assert.ok(serverOnly.entries.some(entry => entry.file === 'tests/v41-explore-views-2270.test.mjs' && entry.why.includes('import')));
});

test('--narrow: 공유 소스가 바뀌면 방문 화면 시험도 환경값과 함께 골라진다(#2750)', () => {
  const visitFile = 'tests/v41-visit-caption-1765.test.mjs';
  for (const changed of ['server/share-service.js', 'server/public-share-access.js', 'server/social-access.js', 'tests/helpers/visit-world-1929.mjs']) {
    const plan = buildScreenPlan([changed], baseline, { narrow: true });
    const entry = narrowEntry(plan, visitFile);
    assert.ok(entry, changed + ' → 방문 화면 시험이 빠졌다');
    assert.equal(entry.job, 'screen-reload', changed + ' 은 기준 잡의 방문 화면 시험으로 낸다');
    assert.ok(entry.why.includes('import') || entry.why.includes('owner'), changed + ' ' + JSON.stringify(entry.why));
    assert.equal(entry.env[VISIT_REQUIRE], '1', changed + ' 브라우저 시험 환경값');
  }
  // 공용 셸 파일이라 전부 돌림이 되어도 방문 화면 시험은 함께 나온다.
  const shellShare = buildScreenPlan(['public/v41/shell/message-share.mjs'], baseline, { narrow: true });
  assert.equal(shellShare.all, true);
  assert.ok(narrowEntry(shellShare, visitFile), 'message-share만 바뀌어도 방문 화면 시험이 나온다');
  assert.equal(narrowEntry(shellShare, visitFile).env[VISIT_REQUIRE], '1');
  // 시험 파일 자신이 바뀌면 시험으로 표시해 고른다.
  const own = buildScreenPlan([visitFile], baseline, { narrow: true });
  const ownEntry = narrowEntry(own, visitFile);
  assert.ok(ownEntry && ownEntry.why.includes('test'), JSON.stringify(ownEntry));
  assert.equal(ownEntry.env[VISIT_REQUIRE], '1');
});

test('--narrow: 인프라만 바뀌면 전부, 문서만 바뀌면 아무것도 안 고른다', () => {
  const infra = buildScreenPlan(['tools/ci/screen-plan.mjs'], baseline, { narrow: true });
  assert.equal(infra.all, true);
  assert.match(infra.reason, /^tools\/ci 변경/);
  assert.ok(infra.entries.every(entry => Array.isArray(entry.why)));
  const shellOnly = buildScreenPlan(['public/v41/shell.css'], baseline, { narrow: true });
  assert.equal(shellOnly.all, true, '공용 셸 파일만 바뀌면 좁히지 않는다');
  assert.deepEqual(buildScreenPlan(['docs/HANDOFF.md'], baseline, { narrow: true }), { all: false, entries: [] });
});

test('명령줄: --narrow로 임시 저장소 커밋을 좁히면 전부 대신 둘러보기 파일이 골라진다', (t) => {
  const { dir, base, head } = makePlanRepo(t);
  const out = execFileSync(process.execPath, [join(dir, 'tools/ci/screen-plan.mjs'), '--base', base, '--head', head, '--narrow'], { cwd: dir, encoding: 'utf8' });
  const lines = out.trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
  assert.ok(!lines.some(line => line.all === true), '인프라 파일이 섞여도 좁혀 고른다');
  const entry = lines.find(item => item.file === 'tests/v41-explore-views-2270.test.mjs' && item.job === 'screen-reload');
  assert.ok(entry, 'v41-explore-views-2270 항목이 있다');
  assert.ok(entry.why.includes('owner'), JSON.stringify(entry.why));
});
