// B-05: 브라우저를 쓰는 시험이 CI 워크플로에 한 번도 안 나오면 실패한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  browserTestFiles, browserTestReasons, workflowReferencedTestFiles, missingBrowserTests,
  findBrowserTests, localImports, referencedTestFiles,
  namePatternRuns, skippedTestGaps, testTitles, testEntries, missingSkippedTests, SKIP_EXCEPTIONS,
  unrunGatedTests, missingGatedTests
} from '../tools/ci/test-coverage.mjs';
import { loadedFiles } from '../tools/ci/screen-changes.mjs';
import { batchFiles, planBatches, readTable, testFiles, tookReport, NEW_FILE_SECONDS, WARN_SECONDS, TABLE_PATH } from '../tools/ci/v5-batches.mjs';
import { readFileSync, readdirSync, existsSync, mkdtempSync } from 'node:fs';
import { posix, join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('브라우저 시험은 모두 워크플로의 어느 단계에서든 실행된다(누락 0)', () => {
  // 러브트리 5 화면 시험은 워크플로에 파일 이름이 없다 — 묶음 번호가 내는 파일을 돌리는 것으로 친다(tools/ci/v5-batches.mjs).
  const missing = missingBrowserTests(batchFiles);
  const reasons = browserTestReasons();
  console.log('COVERAGE', JSON.stringify({ browserFiles: browserTestFiles().length, viaHelper: reasons.filter(r => r.via !== 'direct').length, workflowRefs: workflowReferencedTestFiles(batchFiles).length, missing }));
  assert.deepEqual(missing, [], 'CI에서 한 번도 돌지 않는 브라우저 시험: ' + missing.join(', '));
  // 묶음 번호를 세지 않으면 5 화면 시험은 누락으로 잡힌다(번호가 워크플로에서 빠지면 그 묶음의 파일이 드러난다).
  assert.deepEqual(missingBrowserTests().filter(file => !testFiles().includes(file)), []);
  assert.ok(missingBrowserTests().length > 0 && missingBrowserTests().every(file => testFiles().includes(file)));
  const calls = 'steps:\n  - run: |\n      files=$(node tools/ci/v5-batches.mjs 2)\n      # files=$(node tools/ci/v5-batches.mjs 3)\n      node tools/ci/v5-batches.mjs took 4 12\n';
  assert.deepEqual(referencedTestFiles({ 'five.yml': calls }, number => ['tests/batch-' + number + '.test.mjs']), ['tests/batch-2.test.mjs'], '주석 줄과 시간 적는 줄은 묶음을 돌린 것이 아니다');
  assert.deepEqual(referencedTestFiles({ 'five.yml': calls }), []);
});

test('누락 검사는 실제 브라우저 시험을 알아보고 워크플로 경로를 읽는다', () => {
  const browsers = browserTestFiles();
  assert.ok(browsers.includes('tests/v41-screen-audit-common.test.mjs'), '알려진 화면 시험 인식');
  assert.ok(browsers.includes('tests/v41-book-fullscreen-833.test.mjs'), 'REQUIRE 없는 브라우저 시험도 인식');
  assert.ok(!browsers.includes('tests/ci-screen-changes.test.mjs'), '순수 단위 시험은 제외(다른 시험 파일을 글로 읽기만 해도 브라우저 시험이 아니다)');
  const refs = workflowReferencedTestFiles();
  assert.ok(refs.includes('tests/v41-screen-audit-common.test.mjs'), '워크플로에서 경로를 읽는다');
});

// ---- #1925: 도우미를 거쳐 브라우저를 띄우는 시험 ----
// 이 파일 자신이 브라우저 시험으로 잡히지 않게, 표시가 되는 낱말은 이어 붙여 만든다.
const PW = 'play' + 'wright';
const LAUNCH = 'chromium.' + 'launch';
const EXECUTABLE = 'chromium.' + 'executablePath';
const REQUIRE_FLAG = 'LT_BOARD_' + 'REQUIRE';
const LAUNCHER = "import { chromium } from '" + PW + "';\nexport async function open() { const browser = await " + LAUNCH + "({ headless: true }); return browser; }\n";
const PLAIN = "export const port = 0;\nexport function serve() { return null; }\n";
const files = extra => ({
  'tests/helpers/launcher.mjs': LAUNCHER,
  'tests/helpers/plain.mjs': PLAIN,
  ...extra
});
const found = map => findBrowserTests(map).map(entry => entry.file + ' <- ' + entry.via);

test('#1925 도우미를 거쳐 브라우저를 띄우는 시험도 브라우저 시험으로 잡는다', () => {
  const cases = {
    '이름을 들여옴': "import { open } from './helpers/launcher.mjs';\ntest('x', () => open());\n",
    '기본값을 들여옴': "import open from './helpers/launcher.mjs';\n",
    '부작용만 들여옴(도우미가 시험을 등록)': "import './helpers/launcher.mjs';\n",
    '통째로 들여옴': "import * as launcher from './helpers/launcher.mjs';\n",
    '실행 중에 들여옴': "const { open } = await import('./helpers/launcher.mjs');\n",
    '주소로 들여옴': "const mod = await import(new URL('./helpers/launcher.mjs', import.meta.url));\n",
    '여러 줄로 들여옴': "import {\n  open,\n} from './helpers/launcher.mjs';\n"
  };
  for (const [label, source] of Object.entries(cases))
    assert.deepEqual(found(files({ 'tests/a.test.mjs': source })), ['tests/a.test.mjs <- tests/helpers/launcher.mjs'], label);
});

test('#1925 도우미가 다른 도우미를 거쳐도, 다시 내보내도 따라간다(돌고 도는 들여오기에도 멈추지 않는다)', () => {
  const map = files({
    'tests/a.test.mjs': "import { run } from './helpers/middle.mjs';\n",
    'tests/b.test.mjs': "import { open } from './helpers/barrel.mjs';\n",
    'tests/helpers/middle.mjs': "import { serve } from './plain.mjs';\nimport { open } from './deep/inner.mjs';\nexport const run = () => open();\n",
    'tests/helpers/deep/inner.mjs': "import '../middle.mjs';\nexport { open } from '../launcher.mjs';\n",
    'tests/helpers/barrel.mjs': "export * from './launcher.mjs';\n"
  });
  assert.deepEqual(found(map), ['tests/a.test.mjs <- tests/helpers/launcher.mjs', 'tests/b.test.mjs <- tests/helpers/launcher.mjs']);
});

test('#1925 도우미가 playwright를 늦게 들여오거나 받은 값으로 실행해도 잡는다', () => {
  const variants = {
    'tests/helpers/lazy.mjs': "let chromium;\ntry { ({ chromium } = await import('" + PW + "')); } catch {}\nexport const ok = () => " + EXECUTABLE + "();\n",
    'tests/helpers/passed.mjs': "export async function run(engine) { const browser = await engine.launch(); await browser.close(); }\n",
    'tests/helpers/core.mjs': "import { chromium } from '" + PW + "-core';\nexport const c = chromium;\n"
  };
  for (const [helper, source] of Object.entries(variants)) {
    const map = { [helper]: source, 'tests/a.test.mjs': "import * as h from './" + helper.slice('tests/'.length) + "';\n" };
    assert.deepEqual(found(map), ['tests/a.test.mjs <- ' + helper], helper);
  }
});

test('#1925 브라우저를 띄우지 않는 길은 잡지 않는다', () => {
  const quiet = {
    '브라우저 없는 도우미만 씀': "import { serve } from './helpers/plain.mjs';\n",
    '주석에만 적힘': "// import { open } from './helpers/launcher.mjs';\n/* import './helpers/launcher.mjs'; */\n",
    '글로 읽기만 함': "import { readFileSync } from 'node:fs';\nconst text = readFileSync(new URL('./helpers/launcher.mjs', import.meta.url), 'utf8');\n",
    'tests 밖의 파일': "import { run } from '../tools/postdeploy/postdeploy.mjs';\n",
    '없는 파일': "import { nothing } from './helpers/missing.mjs';\n"
  };
  for (const [label, source] of Object.entries(quiet))
    assert.deepEqual(found(files({ 'tests/a.test.mjs': source, 'tools/postdeploy/postdeploy.mjs': LAUNCHER })), [], label);
  const commented = files({ 'tests/a.test.mjs': "import './helpers/notes.mjs';\n",
    'tests/helpers/notes.mjs': "// 화면 시험은 import('" + PW + "') 뒤 " + LAUNCH + "()를 부른다.\nexport const none = { launch: null };\n" });
  assert.deepEqual(found(commented), [], '도우미의 주석 줄은 실행 표시가 아니다');
  assert.deepEqual(found(files({ 'tests/helpers/launcher.test-data.mjs': LAUNCHER, 'tests/fixtures/a.test.mjs': LAUNCHER })), [],
    '도우미 자신이나 하위 폴더의 파일은 시험 파일 목록에 넣지 않는다');
});

test('#1925 시험 파일이 직접 띄우면 전처럼 direct로 잡고, 들여오기 꼴을 빠짐없이 읽는다', () => {
  assert.deepEqual(findBrowserTests({ 'tests/a.test.mjs': "const { chromium } = await import('" + PW + "');\n" }), [{ file: 'tests/a.test.mjs', via: 'direct' }]);
  assert.deepEqual(findBrowserTests({ 'tests/a.test.mjs': "const need = process.env." + REQUIRE_FLAG + " === '1';\n" }), [{ file: 'tests/a.test.mjs', via: 'direct' }]);
  assert.deepEqual(localImports([
    "import a from './a.mjs';", "import { b } from \"./b.mjs\";", "import './c.mjs';", "export * from './d.mjs';",
    "export { e } from '../e.mjs';", "const f = await import('./f.mjs');", "import test from 'node:test';", "import { chromium } from '" + PW + "';"
  ].join('\n')).sort(), ['../e.mjs', './a.mjs', './b.mjs', './c.mjs', './d.mjs', './f.mjs']);
});

test('#1925 실제 저장소: 브라우저를 띄우는 도우미를 쓰는 시험은 모두 브라우저 시험으로 잡힌다', () => {
  const reasons = browserTestReasons();
  const listed = new Set(reasons.map(entry => entry.file));
  // 알려진 도우미 경유 시험: 도우미가 시험을 등록하고 브라우저를 띄운다.
  for (const file of ['tests/v41-explore-moments-1025.test.mjs', 'tests/v41-1286-moments.test.mjs'])
    assert.ok(listed.has(file), file);
  for (const entry of reasons) assert.ok(entry.via === 'direct' || entry.via.startsWith('tests/'), JSON.stringify(entry));
});

test('#1925 주석에 적힌 경로는 워크플로가 돌린 것으로 치지 않는다', () => {
  const workflow = [
    '      # 예전에는 tests/old-browser.test.mjs 도 여기서 돌았다',
    '        run: |',
    '          # node --test tests/commented-out.test.mjs',
    '          node --test tests/real.test.mjs'
  ].join('\n');
  assert.deepEqual(referencedTestFiles({ 'a.yml': workflow }), ['tests/real.test.mjs']);
});

// ---- #1925: 이름으로 뺀 시험은 다른 단계가 돌려야 한다 ----
const SUITE = "test('가: 보통 시험', () => {});\ntest('나: 느린 측정', () => {});\ntest(\"다: 느린 측정 둘\", () => {});\n";
const run = line => '        run: |\n          ' + line + '\n';

test('#1925 이름으로 뺀 시험을 다른 단계(다른 워크플로 포함)가 이름으로 골라 돌리면 빠짐이 아니다', () => {
  const tests = { 'tests/suite.test.mjs': SUITE, 'tests/other.test.mjs': "test('라: 상관없는 시험', () => {});\n" };
  const pr = run("node --test --test-concurrency=1 --test-skip-pattern='느린 측정' tests/suite.test.mjs tests/other.test.mjs");
  const nightly = run("node --test --test-name-pattern='느린 측정' tests/suite.test.mjs");
  assert.deepEqual(skippedTestGaps({ 'pr.yml': pr, 'nightly.yml': nightly }, tests), []);
  const { skips, picks } = namePatternRuns({ 'pr.yml': pr, 'nightly.yml': nightly });
  assert.deepEqual(skips.map(s => s.file + ' ' + s.pattern), ['tests/suite.test.mjs 느린 측정', 'tests/other.test.mjs 느린 측정']);
  assert.equal(picks.filter(p => p.patterns).length, 1);
  assert.deepEqual(testTitles(SUITE), ['가: 보통 시험', '나: 느린 측정', '다: 느린 측정 둘']);
});

test('#1925 이름으로 빼기만 하고 아무 데서도 돌리지 않으면 빠진 시험 이름과 함께 잡는다', () => {
  const tests = { 'tests/suite.test.mjs': SUITE };
  const pr = run("node --test --test-skip-pattern='느린 측정' tests/suite.test.mjs");
  const gaps = skippedTestGaps({ 'pr.yml': pr }, tests);
  assert.equal(gaps.length, 1);
  assert.deepEqual(gaps[0].titles, ['나: 느린 측정', '다: 느린 측정 둘']);
  assert.equal(gaps[0].file, 'tests/suite.test.mjs');
  // 일부만 고르는 실행은 나머지를 덮지 못한다.
  const partial = run("node --test --test-name-pattern='^나' tests/suite.test.mjs");
  assert.deepEqual(skippedTestGaps({ 'pr.yml': pr, 'nightly.yml': partial }, tests)[0].titles, ['다: 느린 측정 둘']);
  // 고르면서 같은 줄에서 다시 빼는 실행, 주석 처리된 실행은 돌린 것이 아니다.
  const again = run("node --test --test-name-pattern='측정' --test-skip-pattern='느린' tests/suite.test.mjs");
  assert.equal(skippedTestGaps({ 'pr.yml': pr, 'nightly.yml': again }, tests).length, 2);
  const commented = run("# node --test --test-name-pattern='느린 측정' tests/suite.test.mjs");
  assert.equal(skippedTestGaps({ 'pr.yml': pr, 'nightly.yml': commented }, tests).length, 1);
  // 다른 단계가 그 파일을 이름 거르기 없이 통째로 돌리면 덮인다.
  assert.deepEqual(skippedTestGaps({ 'pr.yml': pr, 'nightly.yml': run('node --test tests/suite.test.mjs') }, tests), []);
});

test('#1925 빼는 이름에 걸리는 시험이 없는 파일은 잡지 않고, 못 고친 것은 이슈 번호를 적어야만 예외가 된다', () => {
  const tests = { 'tests/suite.test.mjs': SUITE, 'tests/other.test.mjs': "test('라: 상관없는 시험', () => {});\n" };
  const pr = run("node --test --test-skip-pattern='느린 측정' tests/suite.test.mjs tests/other.test.mjs");
  const gaps = skippedTestGaps({ 'pr.yml': pr }, tests);
  assert.deepEqual(gaps.map(g => g.file), ['tests/suite.test.mjs'], '걸리는 시험이 없는 파일에 붙은 이름 빼기는 빠짐이 아니다');
  const exception = { file: 'tests/suite.test.mjs', pattern: '느린 측정', issue: 1925 };
  assert.deepEqual(skippedTestGaps({ 'pr.yml': pr }, tests, [exception]), []);
  assert.equal(skippedTestGaps({ 'pr.yml': pr }, tests, [{ ...exception, issue: undefined }]).length, 1, '이슈 번호 없는 예외는 받지 않는다');
  // 이름을 만들어 붙이는 시험(제목을 읽지 못함)은 같은 글자의 고르기가 있어야 한다.
  const dynamic = { ...tests, 'tests/suite.test.mjs': "for (const n of [1, 2]) test(name(n), () => {});\n" };
  assert.equal(skippedTestGaps({ 'pr.yml': pr }, dynamic).length, 1);
  assert.deepEqual(skippedTestGaps({ 'pr.yml': pr, 'n.yml': run("node --test --test-name-pattern='느린 측정' tests/suite.test.mjs") }, dynamic), []);
});

test('#1925 실제 워크플로: 이름으로 뺀 시험은 모두 다른 단계가 돌린다(빠짐 0, 예외 0)', () => {
  const gaps = missingSkippedTests();
  assert.deepEqual(gaps, [], '이름으로 빼고 아무 데서도 돌리지 않는 시험: ' + JSON.stringify(gaps));
  // 못 고쳐 빼 둔 시험은 이슈 번호와 함께 여기에만 있다. 늘리거나 줄일 때 이 단언을 함께 고친다.
  // #1920: '#1632 책장 앞뒤 5회'를 되살려 지금은 빼 둔 시험이 없다.
  assert.deepEqual(SKIP_EXCEPTIONS.map(x => x.file + ' ' + x.pattern + ' #' + x.issue), []);
});

// ---- #1923의 24번: 이름 무늬 사이로 빠지는 브라우저 시험 ----
const GATED = [
  "test('가: 브라우저 시험', { skip: REQUIRE ? false : skip, timeout: 1000 }, async () => {});",
  "test('나: 브라우저 시험 둘', {",
  "  skip: REQUIRE ? false : skip,",
  "  timeout: 1000",
  "}, async () => {});",
  "test('다: 순수 계산', () => { const skip = 1; });",
  "test('라: 브라우저 시험 셋', { skip }, async function () {});"
].join('\n') + '\n';

test('#1923 시험 선언에서 건너뜀 조건이 붙은 것(브라우저 시험)을 가려 읽는다 — 선택값이 여러 줄이어도', () => {
  assert.deepEqual(testEntries(GATED), [
    { title: '가: 브라우저 시험', gated: true }, { title: '나: 브라우저 시험 둘', gated: true },
    { title: '다: 순수 계산', gated: false }, { title: '라: 브라우저 시험 셋', gated: true }
  ], '본문 안의 낱말은 조건으로 읽지 않는다');
});

test('#1923 이름 무늬로만 도는 파일에서 어느 무늬에도 안 걸리는 브라우저 시험을 잡는다', () => {
  const tests = { 'tests/suite.test.mjs': GATED };
  const onlyA = run("node --test --test-name-pattern='^가' tests/suite.test.mjs");
  assert.deepEqual(unrunGatedTests({ 'pr.yml': onlyA }, tests), [{ file: 'tests/suite.test.mjs', titles: ['나: 브라우저 시험 둘', '라: 브라우저 시험 셋'] }],
    '기본 시험에서 도는 순수 시험(다)은 빠진 것으로 세지 않는다');
  // 나머지를 '걸리는 것만 빼고 전부'로 돌리면 새 시험이 이름 때문에 다시 빠지지 않는다.
  const rest = run("node --test --test-skip-pattern='^가' tests/suite.test.mjs");
  assert.deepEqual(unrunGatedTests({ 'pr.yml': onlyA + rest }, tests), []);
  // 나머지 실행이 하나를 더 빼면 그것은 다시 빠진 것이고, 이슈 번호가 있는 예외만 봐준다.
  const restMinus = run("node --test --test-skip-pattern='^가' --test-skip-pattern='^라' tests/suite.test.mjs");
  assert.deepEqual(unrunGatedTests({ 'pr.yml': onlyA + restMinus }, tests), [{ file: 'tests/suite.test.mjs', titles: ['라: 브라우저 시험 셋'] }]);
  assert.deepEqual(unrunGatedTests({ 'pr.yml': onlyA + restMinus }, tests, [{ file: 'tests/suite.test.mjs', pattern: '^라', issue: 1920 }]), []);
  assert.equal(unrunGatedTests({ 'pr.yml': onlyA + restMinus }, tests, [{ file: 'tests/suite.test.mjs', pattern: '^라' }]).length, 1, '이슈 번호 없는 예외는 받지 않는다');
  // 파일을 통째로 도는 실행이 있으면 빠짐이 없다. 워크플로에 없는 파일은 이 검사의 대상이 아니다(브라우저 시험 누락 검사가 본다).
  assert.deepEqual(unrunGatedTests({ 'pr.yml': run('node --test tests/suite.test.mjs') }, tests), []);
  assert.deepEqual(unrunGatedTests({ 'pr.yml': run('node --test tests/other.test.mjs') }, tests), []);
});

test('#1923 실제 워크플로: 책 시험 11개가 빠져 있던 구멍이 막혔고, 그 단계를 지우면 다시 잡힌다', () => {
  assert.deepEqual(missingGatedTests(), [], '이름 무늬 사이로 빠진 브라우저 시험이 없다');
  const workflows = new Map(readdirSync(new URL('../.github/workflows/', import.meta.url)).filter(n => n.endsWith('.yml'))
    .map(n => [n, readFileSync(new URL('../.github/workflows/' + n, import.meta.url), 'utf8')]));
  const tests = new Map(readdirSync(new URL('./', import.meta.url)).filter(n => n.endsWith('.test.mjs'))
    .map(n => ['tests/' + n, readFileSync(new URL('./' + n, import.meta.url), 'utf8')]));
  const book = 'tests/v41-book-play-584.test.mjs';
  // 지금: 예외 없이도 빠진 시험이 없다(#1920에서 '#1632 책장 앞뒤 5회'를 되살렸다).
  const now = unrunGatedTests(workflows, tests, []);
  assert.deepEqual(now, []);
  // 되살린 단계를 지운 워크플로(고치기 전 모습)에서는 책 시험 11개가 어디에서도 돌지 않는다.
  const before = new Map([...workflows].map(([name, text]) => [name, text.split('\n').filter(line => !line.includes("--test-skip-pattern='1001'")).join('\n')]));
  const holes = unrunGatedTests(before, tests, []);
  // 11개가 어디에서도 안 돌던 것에, 같은 파일에 더한 실제 브라우저 말풍선 시험(#1288, #1923의 25번) 하나와
  // #1920 5·17 시험 둘(페이지 넘김 설정, 저장한 구간 재생)과 남은 항목 시험 하나(단추·긴 낱말·마지막 상세)와
  // #791 틱톡 썸네일 시험 하나와 #791 후속(첫 순간 문구·상세 세로 칸) 시험 하나가 더해져 17개다 — 모두 이 단계에서만 돈다.
  assert.deepEqual(holes.map(g => [g.file, g.titles.length]), [[book, 17]]);
});

// ---- #1961: 관련 파일이 바뀔 때만 도는 작은 워크플로 ----
// paths 로 거른 워크플로는 시험이 읽는 파일이 목록에서 빠지면 그 파일을 바꾼 PR에서 조용히 돌지 않는다.
// 시험 파일과 그것이 (여러 단계로) 들여오는 파일이 모두 pull_request.paths 에 걸리는지 잰다.
// 넷째 값: 워크플로가 바뀔 때 도는 경로. 작은 4.1 워크플로는 자기 파일만 본다(다른 워크플로 파일은 그 잡이 쓰지 않는다).
const PATH_GATED = [
  ['board-overlay-1365.yml', 'tests/v41-board-overlay-1365.test.mjs', 'public/v41/**', '.github/workflows/board-overlay-1365.yml'],
  ['visit-caption-1765.yml', 'tests/v41-visit-caption-1765.test.mjs', 'public/v41/**', '.github/workflows/visit-caption-1765.yml'],
  ['visit-caption-1765.yml', 'tests/v41-visit-tree-save-1323.test.mjs', 'public/v41/**', '.github/workflows/visit-caption-1765.yml'],
  // 러브트리 5 화면 시험은 있는 파일 모두를 본다 — 새 시험 파일이 목록 밖의 파일을 들여오면 그 PR 에서 잡힌다.
  ...testFiles().map(file => ['v5-server-2840.yml', file, 'public/v5/**', '.github/workflows/**'])
];
const pathsOf = text => {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const start = lines.findIndex(line => /^    paths:\s*$/.test(line));
  const found = [];
  for (let i = start + 1; start >= 0 && i < lines.length && /^\s+(-|#)/.test(lines[i]); i++) {
    const match = lines[i].match(/^\s+-\s+'([^']+)'/);
    if (match) found.push(match[1]);
  }
  return found;
};
// GitHub 의 경로 무늬: ** 는 폴더 경계를 넘고 * 는 넘지 않는다.
const globRegex = pattern => new RegExp('^' + pattern.replace(/[.+^$(){}|[\]\\]/g, '\\$&').replace(/\*\*/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*') + '$');
// paths 는 위에서부터 본다 — 뒤에 적은 '!' 무늬는 앞에서 걸린 파일 가운데 그 무늬의 것을 빼고, 그 뒤의 무늬가 다시 걸 수 있다.
const covered = (patterns, file) => patterns.reduce((hit, pattern) => (pattern.startsWith('!')
  ? (globRegex(pattern.slice(1)).test(file) ? false : hit) : hit || globRegex(pattern).test(file)), false);
const dependencies = (entry, read, seen = new Set([entry])) => {
  for (const spec of localImports(read(entry))) {
    const next = posix.normalize(posix.join(posix.dirname(entry), spec));
    if (seen.has(next)) continue;
    seen.add(next);
    if (/\.m?js$/.test(next) && existsSync(new URL('../' + next, import.meta.url))) dependencies(next, read, seen);
  }
  return [...seen];
};

test('#1961 paths 로 거른 작은 워크플로: 시험과 시험이 들여오는 파일이 모두 paths 에 있고 시험을 실제로 돌린다', () => {
  const read = rel => readFileSync(new URL('../' + rel, import.meta.url), 'utf8');
  for (const [workflow, testFile, publicPath, workflowPath] of PATH_GATED) {
    const text = read('.github/workflows/' + workflow);
    const patterns = pathsOf(text);
    assert.ok(patterns.length >= 4, workflow + ': paths 가 비었다');
    // 러브트리 5 화면 시험은 묶음 번호로 돈다: 그 파일이 든 묶음의 번호를 워크플로가 부른다.
    const runs = workflow === 'v5-server-2840.yml'
      ? planBatches(readTable(), testFiles()).batches.some((list, index) => list.includes(testFile) && text.includes('files=$(node tools/ci/v5-batches.mjs ' + (index + 1) + ')'))
      : text.includes(testFile);
    assert.ok(text.includes('node --test') && runs, workflow + ': ' + testFile + ' 를 돌려야 한다');
    // 4.1 시험은 public/v41/**, 5 시험은 public/v5/** 만 본다. public/** 는 두 화면을 가리지 못한다.
    // 브라우저 도구 버전은 package*.json 이 정하고, 워크플로 자체가 바뀌어도 돈다.
    for (const always of [publicPath, 'package.json', 'package-lock.json', workflowPath])
      assert.ok(patterns.includes(always), workflow + ': ' + always + ' 가 paths 에 있어야 한다');
    assert.equal(covered(patterns, '.github/workflows/' + workflow), true, workflow + ': 자기 워크플로 파일이 바뀌면 돈다');
    assert.ok(!patterns.includes('public/**'), workflow + ': public/** 는 4.1·5 를 가리지 못한다');
    assert.ok(!patterns.includes(publicPath === 'public/v41/**' ? 'public/v5/**' : 'public/v41/**'),
      workflow + ': 반대 화면 전체 경로가 paths 에 있으면 가리지 못한다');
    const missing = dependencies(testFile, read).filter(file => !covered(patterns, file));
    assert.deepEqual(missing, [], workflow + ' paths 에서 빠진 시험 파일: ' + missing.join(', '));
  }
});

test('작은 4.1 워크플로 둘은 5 화면 시험 묶음 파일이나 5 전용 서버 파일만 바뀐 PR 에서 돌지 않고, 자기가 쓰는 파일이 바뀌면 돈다', () => {
  const read = rel => readFileSync(new URL('../' + rel, import.meta.url), 'utf8');
  const board = pathsOf(read('.github/workflows/board-overlay-1365.yml')), visit = pathsOf(read('.github/workflows/visit-caption-1765.yml'));
  const boot = pathsOf(read('.github/workflows/deploy-bundle-boot-test.yml'));
  const v5Server = ['server/v5-play-service.js', 'server/db/v5-plays-postgres.js', 'server/testing/memory-v5-play-repo.js'];
  const v5Screen = ['.github/workflows/v5-server-2840.yml', 'public/v51/app.js', 'public/v5/limone/lang/ko.js', 'tests/v5-server-browser-2840-make51.test.mjs'];
  // 안 도는 경우: 5.1 화면 파일과 5 화면 시험 묶음 파일, 5 전용 서버 파일.
  for (const file of [...v5Screen, ...v5Server]) {
    assert.equal(covered(board, file), false, '보드 덮개: ' + file);
    assert.equal(covered(visit, file), false, '방문 안내: ' + file);
  }
  // 근거: 보드 덮개 시험은 서버 파일을 하나도 불러 쓰지 않고, 방문 안내의 두 시험은 5 전용 서버 파일을 불러 쓰지 않는다.
  assert.deepEqual(dependencies('tests/v41-board-overlay-1365.test.mjs', read).filter(file => file.startsWith('server/')), []);
  const visitFiles = [...dependencies('tests/v41-visit-caption-1765.test.mjs', read), ...dependencies('tests/v41-visit-tree-save-1323.test.mjs', read)];
  assert.ok(visitFiles.filter(file => file.startsWith('server/')).length > 20, '방문 안내 시험은 서버의 진짜 코드를 올려 쓴다');
  assert.deepEqual(visitFiles.filter(file => /^server\/(?:v5-|db\/v5-|testing\/[^/]*v5)/.test(file)), []);
  // 경로를 조각으로 이어 부르는 곳까지 따라가도 같다(화면 고르기 도구의 의존 관계: import · 경로 글자 · 파일 이름).
  const reached = loadedFiles(['tests/v41-visit-caption-1765.test.mjs', 'tests/v41-visit-tree-save-1323.test.mjs', 'tests/v41-board-overlay-1365.test.mjs']);
  assert.deepEqual([...reached.files].filter(file => /^server\/(?:v5-|db\/v5-|testing\/[^/]*v5)/.test(file)), []);
  assert.deepEqual([...reached.dirs].filter(dir => dir === 'server' || dir.startsWith('server/')), [], '서버 폴더를 통째로 읽지 않는다');
  assert.deepEqual([...loadedFiles(['tests/v41-board-overlay-1365.test.mjs']).files].filter(file => file.startsWith('server/')), []);
  // 돌아야 하는 경우: 4.1 화면 파일 · 자기 시험 파일 · 꾸러미 파일은 둘 다, 함께 쓰는 서버 파일은 서버 코드를 올려 쓰는 방문 안내만.
  for (const file of ['public/v41/views/board/board.js', 'package.json', 'package-lock.json']) {
    assert.equal(covered(board, file), true, '보드 덮개: ' + file);
    assert.equal(covered(visit, file), true, '방문 안내: ' + file);
  }
  assert.equal(covered(board, 'tests/v41-board-overlay-1365.test.mjs'), true);
  for (const file of ['server/community-service.js', 'server/db/community-postgres.js', 'server/testing/memory-community-repo.js', 'server/index.js', 'functions/_lib/proxy.js', 'tests/helpers/visit-world-1929.mjs'])
    assert.equal(covered(visit, file), true, '방문 안내: ' + file);
  // 5 전용 서버 파일에 함께 쓰는 서버 파일이 섞이면 방문 안내는 돈다(걸린 파일이 하나라도 있으면 돈다).
  assert.equal([...v5Server, 'server/community-service.js'].some(file => covered(visit, file)), true);
  // 배포 꾸러미 띄우기 검사는 서버 전체를 설치해 띄우므로 5 전용 서버 파일이 바뀌어도 돈다. 5.1 화면 파일만으로는 돌지 않는다.
  for (const file of v5Server) assert.equal(covered(boot, file), true, '꾸러미 띄우기: ' + file);
  for (const file of v5Screen) assert.equal(covered(boot, file), false, '꾸러미 띄우기: ' + file);
  // '!' 무늬는 적힌 차례대로 본다.
  assert.equal(covered(['server/**', '!server/v5-*.js'], 'server/v5-a.js'), false);
  assert.equal(covered(['server/**', '!server/v5-*.js'], 'server/db/v5-a.js'), true, '* 는 폴더를 넘지 않는다');
  assert.equal(covered(['!server/v5-*.js', 'server/**'], 'server/v5-a.js'), true, '뒤에 온 무늬가 다시 건다');
  assert.equal(covered(['!server/v5-*.js'], 'server/a.js'), false);
});

test('v5 화면 시험 묶음 스물: 워크플로는 묶음 번호만 넘기고, 있는 시험 파일이 모두 꼭 한 묶음에서 돈다', () => {
  const read = rel => readFileSync(new URL('../' + rel, import.meta.url), 'utf8');
  const text = read('.github/workflows/v5-server-2840.yml').replace(/\r\n/g, '\n');
  const jobs = text.slice(text.indexOf('\njobs:\n')).split(/\n(?=  [\w-]+:\n)/).slice(1);
  assert.equal(jobs.length, 20, '묶음 스물');
  assert.deepEqual(jobs.map(job => job.match(/\n    name: (.+)\n/)[1]), jobs.map((_, i) => i ? ' ' + (i + 1) : '').map(n => '러브트리 5 서버 연결 화면' + n), '쓰던 검사 이름을 지킨다');
  const table = readTable(), files = testFiles(), plan = planBatches(table, files);
  assert.equal(table.batches, jobs.length, '표의 묶음 수와 워크플로의 잡 수가 같다');
  // 워크플로: 잡마다 자기 번호의 묶음을 받아 돌린다.
  jobs.forEach((job, index) => {
    const number = index + 1;
    assert.ok(job.includes('LT_2840_' + "REQUIRE: '1'"));
    assert.match(job, /\n        timeout-minutes: 5\n/);
    assert.doesNotMatch(job, /continue-on-error|\|\| true/, '실패를 삼키지 않는다');
    // 파일 목록은 따로 받아 둔다 — 명령 안에서 바로 받으면 도구가 실패해도 node --test 가 인자 없이 돌아 저장소의 모든 시험을 돌린다.
    assert.ok(job.includes('\n          start=$(date +%s)\n          files=$(node tools/ci/v5-batches.mjs ' + number + ')\n'
      + '          node --test --test-timeout=240000 --test-concurrency=1 $files\n'
      + '          node tools/ci/v5-batches.mjs took ' + number + ' $(( $(date +%s) - start ))\n'), number + '번 잡은 ' + number + '번 묶음을 돌리고 걸린 시간을 적는다');
    assert.equal(job.split('\n').filter(line => /\bnode --test\b/.test(line)).length, 1, number + '번 잡: 시험 명령은 하나');
  });
  // 시험 파일 이름은 워크플로에 적지 않는다 — 새 시험 파일을 더하는 PR 이 이 파일을 고치지 않는다.
  const named = text.split('\n').filter(line => !/^\s*#/.test(line)).flatMap(line => line.match(/tests\/[A-Za-z0-9_./-]+\.test\.mjs/g) || []);
  assert.deepEqual(named, [], '워크플로에 시험 파일 이름이 없다');
  assert.ok(pathsOf(text).includes('tests/v5-server-browser-2840*.test.mjs'), 'paths 는 시험 파일을 이름 무늬 한 줄로 본다');
  for (const path of [TABLE_PATH, 'tools/ci/v5-batches.mjs']) assert.ok(pathsOf(text).includes(path), '묶음 표와 도구가 바뀌면 이 워크플로가 돈다: ' + path);
  // 묶음: 있는 시험 파일이 모두 꼭 한 번씩 돈다. 빈 묶음은 없다.
  assert.ok(files.length >= 6);
  assert.deepEqual(plan.batches.flat().sort(), files, '빠지거나 두 번 도는 파일 없음');
  for (let number = 1; number <= jobs.length; number += 1) {
    assert.deepEqual(batchFiles(number), plan.batches[number - 1]);
    assert.ok(batchFiles(number).length > 0, '묶음 ' + number + ' 에 돌릴 시험이 있다');
  }
  assert.throws(() => batchFiles(0), /묶음 번호/);
  assert.throws(() => batchFiles(jobs.length + 1), /묶음 번호/);
  // 표: 파일마다 한 줄, 이름순. 저장소에 없는 파일의 줄은 두지 않는다. 표에 적은 파일은 적힌 묶음에서 적힌 차례로 돈다.
  const raw = read(TABLE_PATH).replace(/\r\n/g, '\n').split('\n');
  const listed = Object.keys(table.files);
  assert.deepEqual(listed, listed.slice().sort(), '표는 이름순이다 — 줄은 끝이 아니라 이름순 자리에 넣는다');
  assert.deepEqual(plan.stale, [], '표에만 있고 저장소에 없는 시험 파일 — 그 줄을 삭제한다');
  for (const file of listed) {
    const row = table.files[file];
    assert.equal(raw.filter(line => /^    "tests\/[^"]+": \{ "batch": \d+, "order": \d+, "seconds": \d+ \},?$/.test(line) && line.includes('"' + file + '"')).length, 1, file + ': 한 줄');
    assert.ok(Number.isInteger(row.batch) && row.batch >= 1 && row.batch <= table.batches, file + ': 묶음 번호');
    assert.ok(Number.isInteger(row.order) && row.order >= 1, file + ': 묶음 안의 차례');
    assert.ok(Number.isInteger(row.seconds) && row.seconds > 0, file + ': 잰 초');
    assert.ok(plan.batches[row.batch - 1].includes(file), file + ': 적힌 묶음에서 돈다');
  }
  // 묶음 안의 차례는 1부터 빠짐없이 적고, 묶음은 그 차례대로 돈다(표에 없는 새 파일은 그 뒤다).
  for (let index = 0; index < table.batches; index += 1) {
    const inBatch = listed.filter(file => table.files[file].batch === index + 1).sort((a, b) => table.files[a].order - table.files[b].order);
    assert.deepEqual(inBatch.map(file => table.files[file].order), inBatch.map((_, i) => i + 1), '묶음 ' + (index + 1) + ' 의 차례');
    assert.deepEqual(plan.batches[index].filter(file => table.files[file]), inBatch, '묶음 ' + (index + 1) + ' 은 적힌 차례로 돈다');
    assert.deepEqual(plan.batches[index].slice(inBatch.length), plan.batches[index].filter(file => !table.files[file]), '묶음 ' + (index + 1) + ': 새 파일은 맨 뒤');
  }
  // 표에 적은 파일만으로는 어느 묶음도 4분을 넘지 않는다(잰 초의 합). 새 파일이 들어와 넘으면 검사 요약이 알린다.
  for (let index = 0; index < table.batches; index += 1) {
    const load = listed.filter(file => table.files[file].batch === index + 1).reduce((sum, file) => sum + table.files[file].seconds, 0);
    assert.ok(load <= WARN_SECONDS, '묶음 ' + (index + 1) + ': 표의 초 합 ' + load);
  }
});

test('v5 화면 시험 묶음: 표에 없는 새 시험 파일은 아무것도 고치지 않아도 가장 가벼운 묶음에서 돌고, 표에 있는 파일의 자리는 그대로다', () => {
  const table = { batches: 3, files: {
    'tests/a.test.mjs': { batch: 1, seconds: 100 }, 'tests/b.test.mjs': { batch: 2, seconds: 50 },
    'tests/c.test.mjs': { batch: 3, seconds: 70 }, 'tests/gone.test.mjs': { batch: 3, seconds: 30 }
  } };
  const listed = ['tests/a.test.mjs', 'tests/b.test.mjs', 'tests/c.test.mjs'];
  assert.equal(NEW_FILE_SECONDS, 60, '아래 기대값은 새 파일을 60초로 칠 때의 값이다');
  // 표에 있는 파일은 적힌 묶음 그대로다. 저장소에 없는 줄은 묶음에 들지 않고 따로 알린다.
  const base = planBatches(table, listed);
  assert.deepEqual(base.batches, [['tests/a.test.mjs'], ['tests/b.test.mjs'], ['tests/c.test.mjs']]);
  assert.deepEqual([base.loads, base.fresh, base.stale], [[100, 50, 70], [], ['tests/gone.test.mjs']]);
  // 새 파일 하나: 가장 가벼운 2번 묶음(50초)에 든다.
  const one = planBatches(table, [...listed, 'tests/new-1.test.mjs']);
  assert.deepEqual(one.batches, [['tests/a.test.mjs'], ['tests/b.test.mjs', 'tests/new-1.test.mjs'], ['tests/c.test.mjs']]);
  assert.deepEqual([one.loads, one.fresh], [[100, 110, 70], ['tests/new-1.test.mjs']]);
  // 새 파일 여럿: 이름순으로 하나씩, 그때 가장 가벼운 묶음에 — 한 묶음에 몰리지 않는다.
  const many = planBatches(table, [...listed, 'tests/new-1.test.mjs', 'tests/new-2.test.mjs', 'tests/new-3.test.mjs', 'tests/new-4.test.mjs']);
  assert.deepEqual(many.batches, [
    ['tests/a.test.mjs', 'tests/new-3.test.mjs'],
    ['tests/b.test.mjs', 'tests/new-1.test.mjs', 'tests/new-4.test.mjs'],
    ['tests/c.test.mjs', 'tests/new-2.test.mjs']
  ]);
  assert.deepEqual(many.loads, [160, 170, 130]);
  // 표에 있는 파일은 새 파일이 몇 개가 와도 자리를 옮기지 않는다. 모든 파일은 꼭 한 번 돈다.
  for (const file of listed) assert.equal(many.batches.findIndex(list => list.includes(file)), table.files[file].batch - 1, file);
  assert.deepEqual(many.batches.flat().sort(), [...listed, 'tests/new-1.test.mjs', 'tests/new-2.test.mjs', 'tests/new-3.test.mjs', 'tests/new-4.test.mjs'].sort());
  // 받은 차례가 달라도, 같은 이름이 두 번 와도 답이 같다 — 잡마다 따로 셈해도 같은 묶음이 나온다.
  const shuffled = ['tests/new-4.test.mjs', 'tests/c.test.mjs', 'tests/new-2.test.mjs', 'tests/a.test.mjs', 'tests/new-1.test.mjs', 'tests/b.test.mjs', 'tests/new-3.test.mjs', 'tests/new-1.test.mjs'];
  assert.deepEqual(planBatches(table, shuffled), many);
  // 표에 차례(order)를 적으면 그 차례로 돈다. 새 파일은 그 묶음의 맨 뒤다. 차례가 없는 줄은 차례가 있는 줄 뒤에 이름순으로 온다.
  const ordered = { batches: 1, files: {
    'tests/a.test.mjs': { batch: 1, order: 3, seconds: 10 }, 'tests/b.test.mjs': { batch: 1, order: 1, seconds: 10 },
    'tests/c.test.mjs': { batch: 1, order: 2, seconds: 10 }, 'tests/e.test.mjs': { batch: 1, seconds: 10 }, 'tests/d.test.mjs': { batch: 1, seconds: 10 }
  } };
  assert.deepEqual(planBatches(ordered, ['tests/a.test.mjs', 'tests/b.test.mjs', 'tests/c.test.mjs', 'tests/d.test.mjs', 'tests/e.test.mjs', 'tests/0-new.test.mjs']).batches,
    [['tests/b.test.mjs', 'tests/c.test.mjs', 'tests/a.test.mjs', 'tests/d.test.mjs', 'tests/e.test.mjs', 'tests/0-new.test.mjs']]);
  // 무게가 같으면 번호가 작은 묶음이다.
  const even = { batches: 3, files: { 'tests/a.test.mjs': { batch: 1, seconds: 40 }, 'tests/b.test.mjs': { batch: 2, seconds: 40 }, 'tests/c.test.mjs': { batch: 3, seconds: 40 } } };
  assert.deepEqual(planBatches(even, [...listed, 'tests/new-1.test.mjs']).batches[0], ['tests/a.test.mjs', 'tests/new-1.test.mjs']);
  // 읽을 수 없는 표는 멈춘다(조용히 다른 묶음으로 보내지 않는다).
  assert.throws(() => planBatches({ files: {} }, listed), /묶음 수/);
  assert.throws(() => planBatches({ batches: 3, files: { 'tests/a.test.mjs': { batch: 4, seconds: 1 } } }, listed), /표의 줄/);
  assert.throws(() => planBatches({ batches: 3, files: { 'tests/a.test.mjs': { batch: 1 } } }, listed), /표의 줄/);
  assert.throws(() => planBatches({ batches: 3, files: { 'tests/a.test.mjs': { batch: 1, order: 0, seconds: 1 } } }, listed), /표의 줄/);
});

test('v5 화면 시험 묶음: 4분을 넘으면 검사 요약에 알리고, 넘지 않으면 걸린 시간만 적는다. 묶음이 비면 시험 명령 전에 멈춘다', () => {
  const two = ['tests/v5-server-browser-2840-a.test.mjs', 'tests/v5-server-browser-2840-b.test.mjs'];
  assert.equal(WARN_SECONDS, 240);
  assert.deepEqual(tookReport(9, 240, two), { line: '러브트리 5 서버 연결 화면 시험 묶음 9: 240초(시험 파일 2개)', warning: '' });
  const over = tookReport(9, 241, two);
  assert.equal(over.line, '러브트리 5 서버 연결 화면 시험 묶음 9: 241초(시험 파일 2개)');
  assert.match(over.warning, /묶음 9: 241초로 4분\(240초\)을 넘었다/);
  assert.ok(over.warning.includes(TABLE_PATH) && over.warning.includes('v5-server-browser-2840-a.test.mjs'), '어디를 고칠지와 지금 든 파일을 알린다');
  // 명령으로: 요약 파일에 적고, 넘으면 알림 줄을 함께 낸다. 시간 적기는 잡을 실패시키지 않는다.
  const tool = fileURLToPath(new URL('../tools/ci/v5-batches.mjs', import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), 'lt-v5-batches-'));
  const run = (args, summary) => spawnSync(process.execPath, [tool, ...args], { encoding: 'utf8', env: { ...process.env, GITHUB_STEP_SUMMARY: summary ? join(dir, summary) : '' } });
  const slow = run(['took', '1', '300'], 'slow.md');
  assert.equal(slow.status, 0);
  assert.match(slow.stdout, /^::warning title=[^\n]*::묶음 1: 300초로 4분/m);
  assert.match(readFileSync(join(dir, 'slow.md'), 'utf8'), /묶음 1: 300초\(시험 파일 \d+개\)\n\n> 묶음 1: 300초로 4분\(240초\)을 넘었다/);
  const fine = run(['took', '1', '100'], 'fine.md');
  assert.equal(fine.status, 0);
  assert.doesNotMatch(fine.stdout, /::warning/);
  assert.match(readFileSync(join(dir, 'fine.md'), 'utf8'), /^러브트리 5 서버 연결 화면 시험 묶음 1: 100초\(시험 파일 \d+개\)\n$/);
  assert.equal(run(['took', 'x', 'y']).status, 0, '시간을 못 적어도 시험 결과를 바꾸지 않는다');
  // 묶음 번호를 주면 그 묶음의 파일을 한 줄로 낸다. 없는 번호와 빈 인자는 실패로 끝나 시험 명령이 돌지 않는다.
  const first = run(['1']);
  assert.equal(first.status, 0);
  assert.deepEqual(first.stdout.trim().split(' '), batchFiles(1));
  assert.notEqual(run(['21']).status, 0);
  assert.equal(run(['21']).stdout, '');
  assert.notEqual(run([]).status, 0);
});

// 두 줄이 한 줄로 붙으면 echo 와 그 글이 시험 파일 이름으로 넘어가고, 걸린 시간도 적히지 않는다.
const gluedLines = text => text.split(/\r?\n/).filter(line => /\bnode --test\b/.test(line) && !/^\s*#/.test(line) && /\.test\.m?js['"]?\s+echo\b/.test(line));
test('시험 명령 뒤에 echo 가 한 줄로 붙은 곳이 어느 워크플로에도 없다', () => {
  assert.equal(gluedLines('  node --test tests/a.test.mjs          echo "a" >> "$S"').length, 1, '붙은 줄을 잡는다');
  assert.deepEqual(gluedLines('  node --test tests/a.test.mjs\n  echo "a" >> "$S"\n  # node --test tests/a.test.mjs echo'), [], '두 줄과 주석은 잡지 않는다');
  const dir = new URL('../.github/workflows/', import.meta.url);
  for (const name of readdirSync(dir).filter(n => /\.ya?ml$/.test(n))) assert.deepEqual(gluedLines(readFileSync(new URL(name, dir), 'utf8')), [], name);
});

test('#1961 paths 판정은 빠진 보조 파일을 잡고 폴더 경계를 지킨다', () => {
  const patterns = ['public/v41/**', 'src/*.js', 'tests/v41-board-overlay-1365.test.mjs'];
  assert.equal(covered(patterns, 'public/v41/identity.css'), true);
  assert.equal(covered(patterns, 'public/v5/app.js'), false, '4.1 경로는 5 파일에 걸리지 않는다');
  assert.equal(covered(['public/v5/**'], 'public/v5/app.js'), true);
  assert.equal(covered(['public/v5/**'], 'public/v41/identity.css'), false, '5 경로는 4.1 파일에 걸리지 않는다');
  assert.equal(covered(patterns, 'src/domain.js'), true);
  assert.equal(covered(patterns, 'src/views/orbit.js'), false, '* 는 폴더를 넘지 않는다');
  assert.equal(covered(patterns, 'tests/helpers/safe-port.mjs'), false);
  assert.deepEqual(pathsOf("on:\n  pull_request:\n    paths:\n      - 'a/**'\n      # 주석\n      - 'b.json'\n  workflow_dispatch:\n"), ['a/**', 'b.json']);
  assert.deepEqual(pathsOf('on:\n  pull_request:\n'), []);
});
