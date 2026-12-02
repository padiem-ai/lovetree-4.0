// B-05: 브라우저를 쓰는 시험 파일이 워크플로 어디에도 없으면 실패하게 하는 누락 검사.
// 시험 본문은 이 도구만 호출한다 — 경로 규칙은 여기 한 곳에 둔다.
// #1925: ① 시험 파일이 직접 브라우저를 띄우지 않고 도우미(tests/helpers/* 등 tests/ 안의 파일)를 거쳐 띄워도 잡는다.
//        ② 워크플로가 이름으로 뺀 시험(--test-skip-pattern)은 다른 단계가 이름으로 골라(--test-name-pattern) 돌려야 한다.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve, dirname, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TEST_DIR = resolve(ROOT, 'tests');
const WORKFLOW_DIR = resolve(ROOT, '.github', 'workflows');
const TEST_PATH = /tests\/[A-Za-z0-9_./-]+\.test\.mjs/g;
// 시험 파일 본문에서 바로 보이는 표시.
const BROWSER_PATTERNS = [
  /import\(\s*['"]playwright['"]\s*\)/,
  /from\s+['"]playwright['"]/,
  /chromium\.(?:executablePath|launch)\s*\(/,
  /LT_[A-Z0-9_]+_REQUIRE/
];
// 도우미가 브라우저를 띄우는 표시: playwright를 들여오거나 실행한다(변수 이름이 달라도 launch 호출이면 잡는다).
const LAUNCH_PATTERNS = [
  /import\(\s*['"](?:playwright|playwright-core|@playwright\/test)['"]\s*\)/,
  /from\s+['"](?:playwright|playwright-core|@playwright\/test)['"]/,
  /\.\s*(?:launch|launchPersistentContext|connectOverCDP)\s*\(/,
  /chromium\s*\.\s*executablePath\s*\(/
];
const IMPORT_PATTERNS = [
  // import x from './a.mjs' · import { a } from './a.mjs' · import './a.mjs'
  /\bimport\s+(?:[\w*$\s{},]+?\s+from\s+)?['"](\.{1,2}\/[^'"]+)['"]/g,
  // export * from './a.mjs' · export { a } from './a.mjs'
  /\bexport\s+(?:\*(?:\s+as\s+[\w$]+)?|\{[^}]*\})\s*from\s+['"](\.{1,2}\/[^'"]+)['"]/g,
  // import('./a.mjs')
  /\bimport\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g,
  // import(new URL('./a.mjs', import.meta.url)) — 글로 읽기만 하는 readFileSync(new URL(…))는 들여오기가 아니다.
  /\bimport\(\s*new\s+URL\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*,\s*import\.meta\.url\s*\)/g
];
// 줄 전체가 주석인 줄은 판정에서 뺀다(설명 글 속 낱말을 코드로 읽지 않는다).
const withoutCommentLines = source => String(source).split('\n')
  .filter(line => !/^\s*(?:\/\/|\/\*|\*)/.test(line)).join('\n');

export function localImports(source) {
  const code = withoutCommentLines(source);
  const found = new Set();
  for (const pattern of IMPORT_PATTERNS) for (const match of code.matchAll(pattern)) found.add(match[1]);
  return [...found];
}

// files: 저장소 기준 경로(tests/…) → 본문. 디스크와 무관한 순수 판정이라 시험에서 가짜 파일로 확인한다.
// 돌려주는 값: [{ file, via }] — via는 'direct'(시험 파일이 직접) 또는 브라우저를 띄우는 도우미 경로.
export function findBrowserTests(files) {
  const sources = files instanceof Map ? files : new Map(Object.entries(files));
  const launches = path => LAUNCH_PATTERNS.some(pattern => pattern.test(withoutCommentLines(sources.get(path))));
  const reach = (path, seen) => {
    for (const spec of localImports(sources.get(path))) {
      const next = posix.normalize(posix.join(posix.dirname(path), spec));
      // tests/ 밖(제품 코드·도구)은 따라가지 않는다. 없는 파일·이미 본 파일도 넘어간다.
      if (!next.startsWith('tests/') || !sources.has(next) || seen.has(next)) continue;
      seen.add(next);
      if (launches(next)) return next;
      const deeper = reach(next, seen);
      if (deeper) return deeper;
    }
    return '';
  };
  const result = [];
  for (const file of [...sources.keys()].sort()) {
    if (!/^tests\/[^/]+\.test\.mjs$/.test(file)) continue;
    if (BROWSER_PATTERNS.some(pattern => pattern.test(sources.get(file)))) { result.push({ file, via: 'direct' }); continue; }
    const via = reach(file, new Set([file]));
    if (via) result.push({ file, via });
  }
  return result;
}

function readTree(dir, prefix, out = new Map()) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = prefix + '/' + entry.name;
    if (entry.isDirectory()) readTree(resolve(dir, entry.name), path, out);
    else if (/\.(?:mjs|js)$/.test(entry.name)) out.set(path, readFileSync(resolve(dir, entry.name), 'utf8'));
  }
  return out;
}
const testSources = () => readTree(TEST_DIR, 'tests');
function workflowTexts() {
  const texts = new Map();
  for (const name of readdirSync(WORKFLOW_DIR).filter(name => name.endsWith('.yml')))
    texts.set(name, readFileSync(resolve(WORKFLOW_DIR, name), 'utf8'));
  return texts;
}

export function browserTestReasons() {
  return findBrowserTests(testSources());
}
export function browserTestFiles() {
  return browserTestReasons().map(entry => entry.file).sort();
}

// 주석 줄(YAML 주석·run 안의 셸 주석)에 적힌 경로는 실행이 아니다 — 돌린 것으로 치지 않는다.
export function referencedTestFiles(workflows) {
  const texts = workflows instanceof Map ? workflows : new Map(Object.entries(workflows));
  const found = new Set();
  for (const text of texts.values()) {
    for (const line of String(text).replace(/\r\n/g, '\n').split('\n')) {
      if (/^\s*#/.test(line)) continue;
      for (const match of line.matchAll(TEST_PATH)) found.add(match[0]);
    }
  }
  return [...found].sort();
}
export function workflowReferencedTestFiles() {
  return referencedTestFiles(workflowTexts());
}

export function missingBrowserTests() {
  const referenced = new Set(workflowReferencedTestFiles());
  return browserTestFiles().filter(path => !referenced.has(path));
}

// ---- 이름으로 뺀 시험 ----
const OPTION = name => new RegExp('--' + name + "=(?:'([^']*)'|\"([^\"]*)\"|(\\S+))", 'g');
const optionValues = (line, name) => [...line.matchAll(OPTION(name))].map(m => m[1] ?? m[2] ?? m[3]);
// node --test 의 이름 거르기는 정규식이다. /본문/깃발 꼴도 받는다.
function nameRegExp(pattern) {
  const slashed = /^\/(.+)\/([a-z]*)$/.exec(pattern);
  try { return slashed ? new RegExp(slashed[1], slashed[2]) : new RegExp(pattern); } catch { return null; }
}
export function testTitles(source) {
  const titles = [];
  for (const match of String(source).matchAll(/^\s*(?:test|it)(?:\.[a-z]+)?\(\s*(['"\x60])((?:\\.|(?!\1)[^\\\n])*)\1/gm))
    if (!match[2].includes('$' + '{')) titles.push(match[2].replace(/\\(.)/g, (_all, ch) => ch));
  return titles;
}
// 워크플로의 node --test 줄에서 (파일, 뺀 이름)과 (파일, 고른 이름)을 모은다.
export function namePatternRuns(workflows) {
  const texts = workflows instanceof Map ? workflows : new Map(Object.entries(workflows));
  const skips = [], picks = [];
  for (const [workflow, text] of texts) {
    for (const line of String(text).replace(/\r\n/g, '\n').split('\n')) {
      if (!/\bnode --test\b/.test(line) || /^\s*#/.test(line)) continue;
      const files = [...line.matchAll(TEST_PATH)].map(m => m[0]);
      const skipped = optionValues(line, 'test-skip-pattern');
      const picked = optionValues(line, 'test-name-pattern');
      for (const file of files) {
        for (const pattern of skipped) skips.push({ workflow, file, pattern });
        // patterns가 null이면 이름을 고르지 않고 파일 전체를 돈다. 같은 줄에서 다시 빼는 이름은 skipped에 남긴다.
        picks.push({ workflow, file, patterns: picked.length ? picked : null, skipped });
      }
    }
  }
  return { skips, picks };
}
// 이름으로 뺐는데 어느 워크플로도 그 이름을 돌리지 않는 시험을 찾는다.
// exceptions: [{ file, pattern, issue }] — 고치지 못해 이슈로 올려 둔 것만 적는다(이슈 번호 필수).
export function skippedTestGaps(workflows, tests, exceptions = []) {
  const sources = tests instanceof Map ? tests : new Map(Object.entries(tests));
  const { skips, picks } = namePatternRuns(workflows);
  const gaps = [];
  for (const skip of skips) {
    if (exceptions.some(x => x.file === skip.file && x.pattern === skip.pattern && Number.isInteger(x.issue))) continue;
    const skipRe = nameRegExp(skip.pattern);
    if (!skipRe) { gaps.push({ ...skip, titles: [], reason: '이름 거르기를 읽지 못함' }); continue; }
    const titles = sources.has(skip.file) ? testTitles(sources.get(skip.file)) : [];
    // 제목을 못 읽는 파일(이름을 만들어 붙이는 시험)은 같은 글자의 고르기가 있어야 한다.
    if (!titles.length) {
      if (!picks.some(run => run.file === skip.file && run.patterns?.includes(skip.pattern)))
        gaps.push({ ...skip, titles: [], reason: '같은 이름을 고르는 실행이 없음' });
      continue;
    }
    const runsElsewhere = title => picks.some(run => run.file === skip.file &&
      !run.skipped.some(p => nameRegExp(p)?.test(title)) &&
      (run.patterns === null || run.patterns.some(p => nameRegExp(p)?.test(title))));
    const lost = titles.filter(title => skipRe.test(title) && !runsElsewhere(title));
    if (lost.length) gaps.push({ ...skip, titles: lost, reason: '어느 워크플로도 돌리지 않음' });
  }
  return gaps;
}
// 고치지 못해 CI에서 빼 둔 시험은 여기에 이슈 번호와 함께 적는다. 지금은 없다.
export const SKIP_EXCEPTIONS = Object.freeze([]);
export function missingSkippedTests() {
  return skippedTestGaps(workflowTexts(), testSources(), SKIP_EXCEPTIONS);
}

export const COVERAGE_ROOT = ROOT;
