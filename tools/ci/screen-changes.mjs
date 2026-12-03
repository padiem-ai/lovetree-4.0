// 이슈 947 뒤 사줄: 화면 바뀜 판정. preview-check.yml의 화면 잡들이 실제로 실행하는 시험 파일과
// 그 파일이 import하는 시험 helpers가 바뀌었을 때만 '화면 바뀜'이다. 화면 시험 목록은 워크플로
// 파일에서 자동으로 뽑는다(손으로 따로 적지 않는다 — 워크플로와 판정이 어긋나지 않게).
// 나머지 규칙: public/**·src/views/**·v41·vite 설정·package·index.html·이 워크플로 자체와
// 화면 잡이 쓰는 도구(screen-changes·postdeploy·visual-baseline·v41-*)는 화면. 문서·서버·함수·
// 일반 tools·배포 등은 화면 밖, 목록에 없는 tests/ 파일도 화면 잡이 실행하지 않으므로 화면 밖.
// 그 외 애매한 파일은 무조건 화면 바뀜이다.
//
// #2025: 고르기를 좁혔다. 손으로 적은 목록이 아니라 '화면 잡의 시험이 실제로 불러 쓰거나 읽는 파일'을
// import 와 경로 글자를 따라가 구해(아래 screenTestDependencies), 그 관계가 있는 잡만 고른다.
//   · 문서(*.md, docs/ 아래)        → 그 문서를 읽는 화면 시험이 든 잡만. 없으면 0개.
//   · 서버(server/ 아래, 있는 파일)  → 그 파일을 불러 쓰는 화면 시험이 든 잡만. 없으면 0개.
//   · 시험 쪽(tests/ 아래, 있는 파일) → 그 파일을 불러 쓰는 화면 시험이 든 잡만. 화면 잡이 돌리지도 불러 쓰지도
//     않는 시험 파일(서버 시험·단위 시험 — Check 잡이 돌린다)과, 그런 시험만 불러 쓰는 도우미는 0개.
//   · 화면 파일은 지금 규칙 그대로다. 모르는 파일·없는 파일·규칙에 없는 파일은 전부 돌린다.
//   · .github/·tools/ci/·package.json·package-lock.json 이 바뀌면 전부 돌린다. main push·예약·수동 실행도 전부다.
// 어느 잡이든 하나라도 고르면 공통 잡 넷은 함께 돈다(모음 잡 계약 — screen-results.mjs).
// 불러 쓰는 관계로 잡을 고른 때에는 공통 잡 안의 화면 검사기 범위(screens)를 좁히지 않는다(전부).
// 둘째 단계: 미분류 public/v41 소스는 그 파일을 쓰는 곳을 거슬러 올라가 영역 화면만 나올 때 그 화면의 잡만 고른다
// (아래 sourceScreens). 공용 셸·셸 입구에서 닿거나 쓰임을 모르면 전부 그대로다. 공용 셸 파일은 좁히지 않는다.
import { readFileSync, existsSync, appendFileSync, statSync, readdirSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEST_OWNERS, SHARED_SCREEN_SOURCES } from './screen-owners.mjs';
import { localImports } from './test-coverage.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const WORKFLOW = resolve(ROOT, '.github/workflows/preview-check.yml');

// 화면 잡들은 screen-board부터 deploy 직전까지 나란히 적혀 있다. 그 구간에서 이름이 적힌 시험 파일을 뽑는다.
export function screenTestFiles(workflowText = readFileSync(WORKFLOW, 'utf8')) {
  workflowText = workflowText.replace(/\r\n/g, '\n');
  const start = workflowText.indexOf('  screen-board:');
  const end = workflowText.indexOf('  deploy:');
  if (start < 0 || end < 0 || end <= start) throw new Error('워크플로에서 화면 잡 구간을 못 찾는다');
  const files = new Set();
  for (const m of workflowText.slice(start, end).matchAll(/tests\/[A-Za-z0-9_./-]+\.(?:test\.mjs|mjs|js)/g)) {
    files.add(m[0]);
  }
  return [...files].sort();
}

// 위 시험 파일들이 import하는 tests/ 보조 파일(helpers·fixture)도 화면 시험의 일부다.
export function helperFiles(testFiles) {
  const helpers = new Set();
  for (const f of testFiles) {
    const p = resolve(ROOT, f);
    if (!existsSync(p)) continue;
    for (const m of readFileSync(p, 'utf8').matchAll(/from\s+'(\.[^']+)'/g)) {
      const rel = resolve(dirname(p), m[1]).slice(ROOT.length + 1).replaceAll('\\', '/');
      if (rel.startsWith('tests/')) helpers.add(rel);
    }
  }
  return [...helpers].sort();
}

// 화면 잡이 직접 쓰는 도구만 화면으로 친다. 나머지 tools/는 서버·배포·일반 도구라 화면 밖.
const SCREEN_TOOLS = /^tools\/(?:ci\/screen-changes\.mjs|postdeploy\/|visual-baseline\/|v41-[^/]+)/;
function isScreenTool(file) {
  return SCREEN_TOOLS.test(file);
}

// 지도(추후 개발) 쪽 파일: 지도 화면·지도 시험과 helpers·지도가 쓰는 테마 공통 파일. 이 판정 도구와
// 화면 워크플로가 바뀌어도 지도 시험을 돌린다. 애매하면 바뀜으로 두지 않는다 — 지도는 지금 손대지 않으므로
// 지도 파일이 실제로 바뀐 PR만 잰다.
export const SCREENS = ['home','board','book','shelf','map','shell','explore/settings'];
export const AREA_SOURCES = [
  [/^src\/views\/orbit[^/]*\.(js|css|json)$/, ['home']],
  // 트리 상세는 별도 작업 잡이 없으며, 트리 시험을 포함한 책/셸 소유 잡을 고른다.
  [/^public\/v41\/views\/tree\//, ['shell','book']],
  [/^public\/v41\/views\/track61-tree\.html$/, ['shell','book']],
  [/^public\/v41\/views\/board\//, ['board']],
  [/^public\/v41\/views\/track58-pinboard\.html$/, ['board']],
  [/^public\/v41\/views\/book\//, ['book']],
  [/^public\/v41\/views\/track59-sketchbook\.html$/, ['book']],
  [/^public\/v41\/views\/shelf\//, ['shelf']],
  [/^public\/v41\/views\/track32-bookshelf\.html$/, ['shelf']],
  [/^public\/v41\/views\/(network|graph)\//, ['map']],
  [/^public\/v41\/views\/track56-network\.html$/, ['map']]
];
export const JOB_TOKEN = {};
export function tokenOf(job) { return job; }
export const SELECTABLE_JOBS = Object.keys(jobTestFiles());

// ---- #2025: 화면 잡의 시험이 실제로 불러 쓰거나 읽는 파일 ----
// 손으로 적지 않는다. 시험 파일에서 출발해 ① import(정적·동적)를 따라가고 ② 코드에 적힌 경로 글자
// ('../server/x.js', 'docs/design/…', new URL('../…')) 가운데 저장소에 실제로 있는 파일·폴더를 '읽는 것'으로 친다.
// 읽는 파일이 JS 면 그 안도 따라간다(넓히는 쪽). 폴더를 가리키면 그 폴더 아래 전부를 읽는 것으로 친다.
const withoutCommentLines = source => String(source).split('\n').filter(line => !/^\s*(?:\/\/|\/\*|\*)/.test(line)).join('\n');
const PATH_LITERAL = /(['"`])((?:\.{1,2}\/|(?:tests|server|docs|reference|public|src|tools|functions|deploy|v41|legacy-4\.0)\/)[^'"`\n$]*)\1/g;
const TEMPLATE_HEAD = /`((?:\.{1,2}\/|(?:tests|server|docs|reference|public|src|tools|functions|deploy|v41|legacy-4\.0)\/)[^`$\n]*)\$\{/g;
// 좁히는 대상 폴더는 경로를 잇는 자리에 이름만 적혀도(resolve(root, 'server'), join(ROOT, 'docs', …)) 그 폴더를 읽는 것으로 친다.
// 값으로 쓰인 낱말('server' 같은 기록 출처 이름)은 폴더가 아니므로 경로를 잇는 호출 안에서만 본다.
const BARE_FOLDER = /\b(?:resolve|join)\(\s*[^()\n]*?(['"])(tests|server|docs)\1/g;
// 경로 글자는 파일을 읽을 수 있는 쪽(시험·도구·서버·함수·배포 스크립트)에서만 본다. 브라우저에서 도는 앱 소스
// (public·src·v41)의 글자는 주소이지 파일 읽기가 아니다 — 그쪽은 import 만 따라간다.
const READS_FILES = /^(?:tests|tools|server|functions|deploy)\//;
// 경로를 조각으로 이어 부르는 꼴(import(pathToFileURL(path.join(here, 'helpers', 'visit-world-1929.mjs'))))은 경로 글자로
// 잡히지 않는다. 그래서 코드에 파일 이름만 적혀 있어도, 좁히는 대상(tests/·server/) 안에 그 이름의 파일이 있으면 읽는 것으로 친다.
// 같은 이름의 파일이 여럿이면 모두 넣는다(넓히는 쪽).
const FILE_NAME = /[\w@-][\w.@-]*\.(?:mjs|cjs|js|json|sql)\b/g;
const nameIndexCache = new Map();
function nameIndex(root) {
  if (nameIndexCache.has(root)) return nameIndexCache.get(root);
  const index = new Map();
  const walk = folder => {
    let entries = [];
    try { entries = readdirSync(resolve(root, folder), { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      const path = folder + '/' + entry.name;
      if (entry.isDirectory()) walk(path);
      else { if (!index.has(entry.name)) index.set(entry.name, []); index.get(entry.name).push(path); }
    }
  };
  walk('tests'); walk('server');
  nameIndexCache.set(root, index);
  return index;
}
const referenceCache = new Map();

function referencesOf(file, root) {
  const key = root + '\u0000' + file;
  if (referenceCache.has(key)) return referenceCache.get(key);
  const found = { files: new Set(), dirs: new Set() };
  referenceCache.set(key, found);
  let source;
  try { source = readFileSync(resolve(root, file), 'utf8'); } catch { return found; }
  const here = dirname(resolve(root, file));
  const repoPath = full => relative(root, full).replaceAll('\\', '/');
  const add = (spec, importing) => {
    const clean = String(spec).replace(/[?#].*$/, '');
    for (const base of clean.startsWith('.') ? [here] : [root]) {
      for (const candidate of importing ? [clean, clean + '.js', clean + '.mjs', clean + '/index.js'] : [clean]) {
        const full = resolve(base, candidate);
        const path = repoPath(full);
        if (!path || path.startsWith('..')) continue;
        let stat;
        try { stat = statSync(full); } catch { continue; }
        if (stat.isFile()) { found.files.add(path); return; }
        if (stat.isDirectory() && !importing) { found.dirs.add(path); return; }
      }
    }
  };
  for (const spec of localImports(source)) add(spec, true);
  if (!READS_FILES.test(file)) return found;
  const code = withoutCommentLines(source);
  for (const match of code.matchAll(PATH_LITERAL)) add(match[2], false);
  for (const match of code.matchAll(TEMPLATE_HEAD)) add(match[1].endsWith('/') ? match[1] : dirname(match[1]), false);
  for (const match of code.matchAll(BARE_FOLDER)) add(match[2], false);
  const names = nameIndex(root);
  for (const match of code.matchAll(FILE_NAME)) for (const path of names.get(match[0]) ?? []) if (path !== file) found.files.add(path);
  return found;
}

/** 출발 파일들이 불러 쓰거나 읽는 저장소 파일(files)과 폴더(dirs). 출발 파일 자신도 들어 있다. */
export function loadedFiles(startFiles, root = ROOT) {
  const files = new Set(), dirs = new Set();
  const visit = file => {
    if (files.has(file)) return;
    files.add(file);
    if (!/\.(?:mjs|js)$/.test(file)) return;
    const refs = referencesOf(file, root);
    for (const next of refs.files) visit(next);
    for (const dir of refs.dirs) dirs.add(dir);
  };
  for (const file of startFiles) visit(file);
  return { files, dirs };
}

const dependencyCache = new Map();
/** 화면 잡이 돌리는 시험 파일마다, 그 시험이 불러 쓰거나 읽는 파일·폴더. */
export function screenTestDependencies(jobTests = jobTestFiles(), root = ROOT) {
  const tests = [...new Set(Object.values(jobTests).flatMap(files => [...files]))].sort();
  const key = root + '\u0000' + tests.join(',');
  if (!dependencyCache.has(key)) dependencyCache.set(key, new Map(tests.map(test => [test, loadedFiles([test], root)])));
  return dependencyCache.get(key);
}
const reads = (deps, file) => deps.files.has(file) || [...deps.dirs].some(dir => file.startsWith(dir + '/'));
/** 이 파일을 불러 쓰거나 읽는 화면 시험 파일들. */
export function dependentScreenTests(file, jobTests = jobTestFiles(), root = ROOT) {
  return [...screenTestDependencies(jobTests, root)].filter(([, deps]) => reads(deps, file)).map(([test]) => test);
}
/** 이 파일을 불러 쓰거나 읽는 시험이 든 화면 잡들. */
export function dependentJobs(file, jobTests = jobTestFiles(), root = ROOT) {
  const tests = new Set(dependentScreenTests(file, jobTests, root));
  return Object.entries(jobTests).filter(([, files]) => [...files].some(test => tests.has(test))).map(([job]) => job);
}
// 화면 잡이 아닌 시험(Check 잡이 돌리는 서버 시험·단위 시험)까지 넣은 '모든 시험'이 읽는 파일 — tests/ 도우미의 쓰임을 가릴 때만 쓴다.
const allTestCache = new Map();
function usedByAnyTest(file, root) {
  if (!allTestCache.has(root)) {
    let names = [];
    try { names = readdirSync(resolve(root, 'tests')).filter(name => name.endsWith('.test.mjs')); } catch { /* 시험 폴더가 없으면 쓰임을 모른다 */ }
    allTestCache.set(root, names.map(name => loadedFiles(['tests/' + name], root)));
  }
  // 폴더를 통째로 훑는 시험(tests/ 아래 파일 목록을 세는 CI 시험 등)은 쓰임의 근거가 아니다 — 파일로 짚은 것만 센다.
  return allTestCache.get(root).some(deps => deps.files.has(file));
}
const exists = (file, root) => { try { return statSync(resolve(root, file)).isFile(); } catch { return false; } };

// ---- #2025 둘째 단계: 미분류 public/v41 소스를 쓰는 화면 ----
// 손으로 적지 않는다. 앱 소스(public·src·v41·index.html)의 글자 파일에서 그 파일 이름이 적힌 곳을 '쓰는 곳'으로 치고
// (import·script·link·주소 글자 모두 — 넓히는 쪽), 쓰는 곳을 거슬러 올라간다.
//   · 쓰는 곳이 영역이 정해진 화면 소스(AREA_SOURCES)면 그 영역.
//   · 쓰는 곳이 공용 셸이거나, 영역이 없는 html(브라우저가 바로 여는 입구)이면 전부.
//   · 쓰는 곳이 또 미분류 소스면 그 파일의 쓰는 곳으로 올라간다. 쓰는 곳이 하나도 없으면(쓰임 모름) 전부.
// 영역이 하나도 안 나와도 전부다. 돌려주는 값: 영역 이름들, 전부면 null.
const APP_TEXT = /\.(?:m?js|css|html|json)$/;
const appSourceCache = new Map();
function appSources(root) {
  if (appSourceCache.has(root)) return appSourceCache.get(root);
  const files = new Map();
  const walk = folder => {
    let entries = [];
    try { entries = readdirSync(resolve(root, folder), { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      const path = folder + '/' + entry.name;
      if (entry.isDirectory()) walk(path);
      else if (APP_TEXT.test(entry.name)) { try { files.set(path, readFileSync(resolve(root, path), 'utf8')); } catch { /* 못 읽으면 쓰는 곳으로 치지 않는다 */ } }
    }
  };
  ['public', 'src', 'v41'].forEach(walk);
  try { files.set('index.html', readFileSync(resolve(root, 'index.html'), 'utf8')); } catch { /* 없으면 그만 */ }
  appSourceCache.set(root, files);
  return files;
}
const namePattern = file => new RegExp('(?<![\\w-])' + file.split('/').at(-1).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w-])');
export function sourceUsers(file, root = ROOT) {
  const pattern = namePattern(file);
  return [...appSources(root)].filter(([path, text]) => path !== file && pattern.test(text)).map(([path]) => path);
}
export function sourceScreens(file, root = ROOT) {
  const found = new Set(), seen = new Set([file]), queue = [file];
  while (queue.length) {
    const users = sourceUsers(queue.shift(), root);
    if (!users.length) return null;
    for (const user of users) {
      if (SHARED_SCREEN_SOURCES.some(pattern => pattern.test(user))) return null;
      const owners = AREA_SOURCES.filter(([re]) => re.test(user));
      if (owners.length) { for (const [, screens] of owners) screens.forEach(x => found.add(x)); continue; }
      if (/\.html$/.test(user)) return null;
      if (!seen.has(user)) { seen.add(user); queue.push(user); }
    }
  }
  return found.size ? SCREENS.filter(x => found.has(x)) : null;
}
// 화면 시험이 이 소스를 파일로 짚어 불러 쓰거나, 시험과 그 시험이 불러 쓰는 시험 쪽 파일에 이 소스의 이름이 적혀 있으면
// 그 시험도 고른다(넓히는 쪽). 폴더째 가리킴(정적 서버가 public/v41 을 통째로 내주는 것)은 세지 않는다 — 영역이 정해진
// 화면 소스도 그렇게 다루기 때문이다(보드 소스가 바뀌면 보드 잡만 돈다).
const testTextCache = new Map();
function screenTestsNaming(file, jobTests, root) {
  const pattern = namePattern(file), named = new Set();
  const read = path => {
    const key = root + '\0' + path;
    if (!testTextCache.has(key)) { let text = ''; try { text = readFileSync(resolve(root, path), 'utf8'); } catch { /* 없는 파일 */ } testTextCache.set(key, text); }
    return testTextCache.get(key);
  };
  for (const [test, deps] of screenTestDependencies(jobTests, root)) {
    if (deps.files.has(file) || [test, ...deps.files].some(path => path.startsWith('tests/') && pattern.test(read(path)))) named.add(test);
  }
  return [...named];
}

// 좁히는 쪽보다 먼저 본다 — 이 경로가 하나라도 바뀌면 전부 돌린다.
const ALWAYS_ALL = [/^\.github\//, /^tools\/ci\//, /^package(?:-lock)?\.json$/];
// 문서: 어디에 있든 .md, 그리고 docs/ 아래. 앱 소스(public·src·v41)와 시험 폴더 안의 것은 문서로 치지 않는다.
const isDocument = file => !/^(?:public|src|v41|tests)\//.test(file) && (/\.md$/i.test(file) || file.startsWith('docs/'));

/**
 * 바뀐 파일 묶음을 가린다. all: 전부 돌린다. areas: 화면 영역(지금 규칙). tests: 바뀐 파일을 불러 쓰거나 읽는 화면 시험.
 */
function analyze(changedFiles, jobTests, root) {
  const areas = new Set(), tests = new Set();
  if (!changedFiles.length) return { all: true, areas, tests };
  for (const f of changedFiles) {
    if (!f) return { all: true, areas, tests };
    if (ALWAYS_ALL.some(pattern => pattern.test(f))) return { all: true, areas, tests };
    // 보관한 4.0은 운영 화면·화면 시험 대상이 아니다.
    if (f.startsWith('legacy-4.0/')) continue;
    // 셸·프레임 메시지는 어느 화면에서든 호출하므로 개별 영역보다 먼저 전체를 고른다.
    if (SHARED_SCREEN_SOURCES.some(pattern => pattern.test(f))) return { all: true, areas, tests };
    const owners = TEST_OWNERS[f];
    if (owners) {
      if (owners.includes('common')) return { all: true, areas, tests };
      owners.forEach(x => areas.add(x));
      continue;
    }
    const sources = AREA_SOURCES.filter(([re]) => re.test(f));
    if (sources.length) { for (const [, screens] of sources) screens.forEach(x => areas.add(x)); continue; }
    // #2025 문서: 읽는 화면 시험이 있으면 그 시험만, 없으면 화면 잡을 일으키지 않는다.
    if (isDocument(f)) { dependentScreenTests(f, jobTests, root).forEach(x => tests.add(x)); continue; }
    // #2025 서버: 실제로 있는 파일만 가린다. 그 파일을 불러 쓰는 화면 시험만 고른다.
    if (f.startsWith('server/') && exists(f, root)) { dependentScreenTests(f, jobTests, root).forEach(x => tests.add(x)); continue; }
    // #2025 시험 쪽: 불러 쓰는 화면 시험이 있으면 그 시험만. 화면 잡이 돌리지도 불러 쓰지도 않는 시험 파일과,
    // 그런 시험만 불러 쓰는 도우미는 화면 잡과 무관하다(Check 잡이 돌린다). 쓰임을 모르는 파일은 전부.
    if (f.startsWith('tests/') && exists(f, root)) {
      const users = dependentScreenTests(f, jobTests, root);
      if (users.length) { users.forEach(x => tests.add(x)); continue; }
      if (/^tests\/[^/]+\.test\.mjs$/.test(f) || usedByAnyTest(f, root)) continue;
      return { all: true, areas, tests };
    }
    // #2025 둘째 단계: 미분류 public/v41 소스 — 그 파일을 쓰는 곳을 거슬러 올라가 영역 화면만 나오면 그 화면의 잡만 고른다.
    // 셸이 쓰거나 쓰임을 모르면 아래로 내려가 전부다.
    if (f.startsWith('public/v41/') && exists(f, root)) {
      const screens = sourceScreens(f, root);
      if (screens) {
        screens.forEach(x => areas.add(x));
        screenTestsNaming(f, jobTests, root).forEach(x => tests.add(x));
        continue;
      }
    }
    // public/v41/ 미분류 파일은 안전하게 전체 화면을 실행한다.
    // 다른 미분류 소스·모르는 파일·없는 파일도 전체로 보낸다.
    return { all: true, areas, tests };
  }
  return { all: false, areas, tests };
}

// 이 값은 공통 잡의 화면 공통 검사기(LT_SCREEN_AUDIT_SCREENS)와 겉모습 비교(SELECTED_SCREENS)가 받는다.
// 검사기는 'all' 이나 영역 이름만 받는다 — 잡이 도는데 'none' 을 주면 검사기가 실패한다.
export function selectScreens(changedFiles, jobTests = jobTestFiles(), root = ROOT) {
  const { all, areas, tests } = analyze(changedFiles, jobTests, root);
  if (all) return 'all';
  // #2025: 불러 쓰는 관계로 고른 시험이 있으면 잡만 좁히고, 공통 잡 안의 검사기 범위는 좁히지 않는다(전부).
  // 바뀐 서버 파일·도우미가 어느 화면 영역에 닿는지는 근거가 없다.
  if (tests.size) return 'all';
  return SCREENS.filter(x => areas.has(x)).join(',') || 'none';
}
export function mapChanged(files, jobTests = jobTestFiles(), root = ROOT) {
  const { all, areas, tests } = analyze(files, jobTests, root);
  return all || areas.has('map') || [...tests].some(test => TEST_OWNERS[test]?.includes('map'));
}
export function jobTestFiles(workflowText = readFileSync(WORKFLOW, 'utf8')) {
  workflowText = workflowText.replace(/\r\n/g, '\n');
  const start = workflowText.indexOf('  screen-board:');
  const end = workflowText.indexOf('  deploy:');
  const section = workflowText.slice(start, end);
  const jobs = {};
  const heads = [...section.matchAll(/^  ([a-z0-9-]+):\n/gm)];
  heads.forEach((h, i) => {
    const body = section.slice(h.index, i + 1 < heads.length ? heads[i + 1].index : section.length);
    jobs[h[1]] = new Set([...body.matchAll(/tests\/[A-Za-z0-9_./-]+\.(?:test\.mjs|mjs|js)/g)].map((m) => m[0]));
  });
  return jobs;
}

export function selectJobs(changedFiles, jobTests = jobTestFiles(), root = ROOT) {
  const { all, areas, tests } = analyze(changedFiles, jobTests, typeof root === 'string' ? root : ROOT);
  if (all) return 'all';
  if (!areas.size && !tests.size) return 'none';
  const picked = [];
  for (const [job, files] of Object.entries(jobTests)) {
    if (!files.size) return 'all';
    for (const file of files) if (!TEST_OWNERS[file]) return 'all';
    // Common jobs always run on a screen change; area jobs only run for their owner areas.
    // #2025: 바뀐 파일을 불러 쓰거나 읽는 시험이 든 잡도 고른다.
    if (job.startsWith('screen-common-') || [...files].some(f =>
      tests.has(f) || TEST_OWNERS[f].some(x => areas.has(x)))) picked.push(job);
  }
  // 모든 잡이 골라졌으면 '전부'와 같다(도우미 하나를 모든 잡이 불러 쓰는 경우).
  if (picked.length === Object.keys(jobTests).length) return 'all';
  return picked.length ? picked.join(',') : 'all';
}
// 시험·문서·CI 도구만 바뀌면 Pages가 검사할 앱 산출물은 바뀌지 않는다.
const NON_DEPLOYED_PATH = /^(?:(?:tests|docs|reference|\.github)\/|tools\/(?:ci|postdeploy|visual-baseline)\/|(?:AGENTS|README|CHANGELOG)\.md$)/;
export function requiresPreview(changedFiles) {
  return changedFiles.length === 0 || changedFiles.some(file => !NON_DEPLOYED_PATH.test(file));
}

export function classify(changedFiles) {
  const screens = selectScreens(changedFiles);
  // #2025: 영역은 없어도 바뀐 파일을 불러 쓰는 시험이 있으면 화면 잡이 돈다 — 고른 잡으로 가린다.
  return { changed: selectJobs(changedFiles) !== 'none', reasons: changedFiles.map(f => String(f)), screens };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const raw = readFileSync(process.argv[2], 'utf8');
  const changed = raw.split(raw.includes('\0') ? '\0' : '\n').filter(Boolean);
  const screenMode = process.argv[3];
  const jobs = screenMode === 'draft' ? 'none' : screenMode === 'full' ? 'all' : selectJobs(changed);
  const picked = jobs === 'all' || jobs === 'none' ? jobs : selectScreens(changed);
  // 잡이 도는데 검사기 범위가 비면 안 된다 — 그런 일이 생기면 넓히는 쪽(전부)으로 둔다.
  const screens = jobs !== 'none' && picked === 'none' ? 'all' : picked;
  const map = jobs === 'all' || (jobs !== 'none' && mapChanged(changed));
  const screenChanged = jobs !== 'none';
  const previewRequired = requiresPreview(changed);
  console.log(JSON.stringify({ changed: screenChanged, jobs, screens, previewRequired, files: changed }));
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT,
    `changed=${screenChanged}\nmap_changed=${map}\njobs=${jobs}\nscreens=${screens}\npreview_required=${previewRequired}\n`);
}

export function visualScenes(selection) {
  const all = ['home','shelf','book','board','network','account'];
  const map = {home:['home'],shelf:['shelf'],book:['book'],board:['board'],map:['network'],shell:all,'explore/settings':['account','home']};
  if (selection === 'none') return '';
  if (!selection || selection === 'all') return all.join(',');
  const keys = selection.split(',');
  if (keys.some(k => !Object.hasOwn(map,k))) return all.join(',');
  const picked = new Set(keys.flatMap(k => map[k]));
  return all.filter(k => picked.has(k)).join(',');
}
