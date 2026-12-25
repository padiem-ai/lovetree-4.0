// 이슈 947 뒤 사줄: 화면 바뀜 판정. preview-check.yml의 화면 잡들이 실제로 실행하는 시험 파일과
// 그 파일이 import하는 시험 helpers가 바뀌었을 때만 '화면 바뀜'이다. 화면 시험 목록은 워크플로
// 파일에서 자동으로 뽑는다(손으로 따로 적지 않는다 — 워크플로와 판정이 어긋나지 않게).
// 나머지 규칙: public/v41/**·src/views/**·v41·vite 설정·package·index.html·이 워크플로 자체와
// 화면 잡이 쓰는 도구(screen-changes·postdeploy·visual-baseline·v41-*)는 화면. 문서·서버·함수·
// 일반 tools·배포 등은 화면 밖, 목록에 없는 tests/ 파일도 화면 잡이 실행하지 않으므로 화면 밖.
// 러브트리 5 화면·사전·도우미(public/v5/**)도 4.1 화면 잡의 바뀜이 아니다 — 5 서버 연결 워크플로가 따로 고른다.
// 두 화면이 함께 쓰는 공용 파일(package·.github·tools/ci·v41 공용 셸·시험 도우미)은 위의 공용 규칙이 고른다.
// 그 외 애매한 파일은 무조건 화면 바뀜이다.
//
// #2025: 고르기를 좁혔다. 손으로 적은 목록이 아니라 '화면 잡의 시험이 실제로 불러 쓰거나 읽는 파일'을
// import 와 경로 글자를 따라가 구해(아래 screenTestDependencies), 그 관계가 있는 잡만 고른다.
//   · 문서(*.md, docs/ 아래)        → 그 문서를 읽는 화면 시험이 든 잡만. 없으면 0개.
//   · 서버(server/ 아래, 있는 파일)  → 그 파일을 불러 쓰는 화면 시험이 든 잡만. 없으면 0개.
//   · 시험 쪽(tests/ 아래, 있는 파일) → 그 파일을 불러 쓰는 화면 시험이 든 잡만. 화면 잡이 돌리지도 불러 쓰지도
//     않는 시험 파일(서버 시험·단위 시험 — Check 잡이 돌린다)과, 그런 시험만 불러 쓰는 도우미는 0개.
//   · 일반 도구(tools/ 아래, 있는 파일) → 그 파일을 불러 쓰는 화면 시험이 든 잡만. 없으면 0개. 화면 잡이 직접 부르는 도구·빌드 설정이 쓰는 도구는 전부.
//   · 화면 파일은 지금 규칙 그대로다. 모르는 파일·없는 파일·규칙에 없는 파일은 전부 돌린다.
//   · .github/·tools/ci/·package.json·package-lock.json 이 바뀌면 전부 돌린다. main push·예약·수동 실행도 전부다.
//     단 5 화면 시험의 묶음을 정하는 파일 셋(V5_ONLY_WORKFLOWS: 묶음 워크플로 · 묶음 도구 · 표)은 4.1 화면 잡이 쓰지 않으므로 예외다 — 아래 isV5OnlyWorkflow.
// 화면 영역이나 브라우저가 받는 화면 소스로 잡을 고르면 공통 잡은 모두 함께 돈다(모음 잡 계약 — screen-results.mjs).
// 서버·Pages 함수·시험 도우미·일반 도구·문서처럼 시험 쪽에서만 읽는 파일로 고른 때에는 공통 잡도 그 파일을 불러 쓰는 시험이 들었을 때만 돈다(commonScope).
// 불러 쓰는 관계로 잡을 고른 때에는 공통 잡 안의 화면 검사기 범위(screens)를 좁히지 않는다(전부).
import { readFileSync, existsSync, appendFileSync, statSync, readdirSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEST_OWNERS, SHARED_SCREEN_SOURCES, PANEL_TEMPLATE_SOURCES, SCREEN_SOURCE_OWNERS, SCREEN_STYLE_OWNERS } from './screen-owners.mjs';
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
  ...PANEL_TEMPLATE_SOURCES,
  [/^public\/v41\/board/, ['board']],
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
const exists = (file, root) => { try { return statSync(resolve(root, file)).isFile(); } catch { return false; } };
const ADDRESS_STRING = /'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)"|`((?:\\.|[^`\\])*)`/g;
const ADDRESS_PATH = /(?:^|[^A-Za-z0-9_./-])(\/(?:[A-Za-z0-9_@~%.-]+\/)*[A-Za-z0-9_@~%.-]+\.(?:mjs|js|html|css|json|svg|png|jpe?g|webp|gif|woff2?|ico))(?=[?#]|$|[^\w.-])/g;

function resolveAddressPath(pathname, root) {
  let clean = String(pathname || '').replace(/[?#].*$/, '');
  try { clean = decodeURIComponent(clean); } catch { /* 주소 글자는 그대로 둔다 */ }
  const rel = clean.replace(/^\/+/, '');
  if (!rel || rel.endsWith('/')) return '';
  const candidates = [];
  if (rel.startsWith('v41/') || rel.startsWith('v51/')) candidates.push('public/' + rel);
  candidates.push('public/' + rel, rel);
  for (const candidate of candidates) {
    const normalized = candidate.replaceAll('\\', '/');
    if (normalized && !normalized.startsWith('..') && exists(normalized, root)) return normalized;
  }
  return '';
}

// 주소로 부르는 HTML 화면이 실제로 불러오는 모듈(script src, modulepreload)도 따라간다.
function htmlScriptReferences(file, root) {
  let source = '';
  try { source = readFileSync(resolve(root, file), 'utf8'); } catch { return []; }
  const found = [];
  for (const tag of source.matchAll(/<\s*(script|link)\b[^>]*>/gi)) {
    const text = tag[0];
    if (tag[1].toLowerCase() === 'link' && !/\brel\s*=\s*["'][^"']*modulepreload/i.test(text)) continue;
    const attr = text.match(/\b(?:src|href)\s*=\s*["']([^"']+)["']/i);
    if (!attr) continue;
    const spec = attr[1].trim();
    if (!spec || /^(?:[a-z]+:)?\/\//i.test(spec) || spec.startsWith('data:') || spec.startsWith('#')) continue;
    let target = '';
    if (spec.startsWith('/')) target = resolveAddressPath(spec, root);
    else {
      const rel = relative(root, resolve(root, dirname(file), spec)).replaceAll('\\', '/');
      if (rel && !rel.startsWith('..') && exists(rel, root)) target = rel;
    }
    if (target) found.push(target);
  }
  return found;
}

function addressReferences(code, root) {
  const found = [];
  for (const match of code.matchAll(ADDRESS_STRING)) {
    const text = match[1] ?? match[2] ?? match[3] ?? '';
    for (const pathMatch of text.matchAll(ADDRESS_PATH)) {
      const target = resolveAddressPath(pathMatch[1], root);
      if (!target) continue;
      found.push(target);
      if (target.endsWith('.html')) found.push(...htmlScriptReferences(target, root));
    }
  }
  return found;
}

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
  // 주소 글자로 부르는 파일도 센다 — '/admin.html', '/v41/x.mjs', HTML script 주소 등.
  const code = withoutCommentLines(source);
  for (const target of addressReferences(code, root)) found.files.add(target);
  if (!READS_FILES.test(file)) return found;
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
/** 파일을 정확히 불러 쓰는(폴더 읽기로 넓히지 않은) 화면 시험과 잡. import 를 끝까지 따라가고 주소 글자도 센다. */
export function sourceDependentScreenTests(file, jobTests = jobTestFiles(), root = ROOT) {
  return [...screenTestDependencies(jobTests, root)].filter(([, deps]) => deps.files.has(file)).map(([test]) => test);
}
export function sourceDependentJobs(file, jobTests = jobTestFiles(), root = ROOT) {
  const tests = new Set(sourceDependentScreenTests(file, jobTests, root));
  return Object.entries(jobTests).filter(([, files]) => [...files].some(test => tests.has(test))).map(([job]) => job);
}
// 화면 소스 파일을 여러 화면 영역이 함께 쓰면 뼈대·공용 모듈로 보고 전부 돌린다.
// 한 영역(예: 셸 부팅)만 쓰는 파일은 그 파일을 쓰는 시험의 잡만 고른다.
const importerCache = new Map();
const sourceArea = file => {
  let match = file.match(/^public\/v41\/views\/([^/]+)\//);
  if (match) return ({ graph: 'map', network: 'map', track61: 'shell' })[match[1]] ?? match[1];
  if (/^src\/views\/orbit/.test(file)) return 'home';
  match = file.match(/^src\/views\/([^/]+)\//);
  if (match) return match[1];
  if (/^public\/v41\/shell(?:\/|\.mjs$)/.test(file) || /^public\/v41\/assist(?:\/|\.mjs$)/.test(file)) return 'shell';
  if (/^public\/v41\/views\/track(?:32|56|58|59|61)[^/]*\.html$/.test(file)) {
    return { 32: 'shelf', 56: 'map', 58: 'board', 59: 'book', 61: 'shell' }[file.match(/track(\d+)/)[1]];
  }
  return '';
};
function sourceImporters(root) {
  if (importerCache.has(root)) return importerCache.get(root);
  const importers = new Map();
  const walk = folder => {
    let entries = [];
    try { entries = readdirSync(resolve(root, folder), { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      const path = folder + '/' + entry.name;
      if (entry.isDirectory()) walk(path);
      else if (/\.(?:mjs|js)$/.test(entry.name)) {
        let refs;
        try { refs = referencesOf(path, root); } catch { continue; }
        for (const target of refs.files) {
          if (target === path || !/\.(?:mjs|js)$/.test(target)) continue;
          if (!importers.has(target)) importers.set(target, new Set());
          importers.get(target).add(path);
        }
      }
    }
  };
  for (const folder of ['public/v41', 'src', 'functions']) walk(folder);
  importerCache.set(root, importers);
  return importers;
}
function sharedAcrossAreas(file, root) {
  const areas = new Set();
  for (const importer of sourceImporters(root).get(file) ?? []) {
    const area = sourceArea(importer);
    if (area) areas.add(area);
    if (areas.size >= 2) return true;
  }
  return false;
}
// 4.1 첫 화면 index.html 이 직접 불러오는 고전 스크립트·모듈은 모든 화면이 쓰는 뼈대다.
const indexScriptCache = new Map();
function indexScriptFiles(root) {
  if (indexScriptCache.has(root)) return indexScriptCache.get(root);
  const files = new Set();
  let source = '';
  try { source = readFileSync(resolve(root, 'public/v41/index.html'), 'utf8'); } catch { /* 없다 */ }
  for (const match of source.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) {
    const spec = match[1].trim();
    let target = '';
    if (spec.startsWith('/')) target = resolveAddressPath(spec, root);
    else {
      const rel = relative(root, resolve(root, 'public/v41', spec)).replaceAll('\\', '/');
      if (rel && !rel.startsWith('..') && exists(rel, root)) target = rel;
    }
    if (target) files.add(target);
  }
  indexScriptCache.set(root, files);
  return files;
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
// 좁히는 쪽보다 먼저 본다 — 이 경로가 하나라도 바뀌면 전부 돌린다.
const ALWAYS_ALL = [/^\.github\//, /^tools\/ci\//, /^package(?:-lock)?\.json$/];
// 5·5.1 전용 파일만 바뀐 PR 은 4.1 화면 시험을 돌리지 않는다.
// 4.1 이 함께 쓰는 파일은 이 목록에 들지 않는다 — public/v41/**, 핵심 서버 파일, functions/ 의 4.1 주소와 함께 쓰는 _lib 등.
// 4.1 화면 시험이나 4.1 소스가 public/v5·public/v51 파일을 실제로 불러 쓰면 그 파일은 목록에서 뺀다.
export const V5_ONLY_PATTERNS = [
  /^server\/v5-[^/]*\.js$/,
  /^server\/db\/v5-[^/]*\.js$/,
  /^server\/testing\/[^/]*v5[^/]*$/,
  /^public\/v5\//,
  /^public\/v51\//,
  /^tests\/v5-[^/]*\.test\.mjs$/,
  /^docs\//,
  // Pages 함수는 파일 자리가 곧 주소다 — functions/v51/ 아래는 /v51/ 주소만 받는다. 화면 시험은 Pages 함수를 띄우지 않으므로
  // 시험이 직접 불러 쓸 때만 닿는다. 4.1 화면 시험이 이 파일을 불러 쓰게 되면 아래 isV5OnlyAllowed 의 확인에 걸려 예외가 풀린다.
  /^functions\/v51\//
];
// 5 서버 연결 화면 시험의 묶음을 정하는 파일들: 묶음 워크플로와, 묶음마다 돌릴 파일을 내는 도구 · 표(tools/ci/v5-batches.*).
// 4.1 화면 잡은 이 파일들을 쓰지 않는다 — 이 셋만의 예외이고, 다른 워크플로와 .github/ · tools/ci/ 의 나머지는 전처럼 전부 돌린다.
export const V5_ONLY_WORKFLOWS = ['.github/workflows/v5-server-2840.yml', 'tools/ci/v5-batches.mjs', 'tools/ci/v5-batches.json'];
// 화면 워크플로의 단계가 직접 돌리는 tools/ci 도구(주석 줄은 뺀다)와, 그 도구가 import 로 불러 쓰는 파일.
const screenControlCache = new Map();
function screenControlFiles(root) {
  if (screenControlCache.has(root)) return screenControlCache.get(root);
  let workflow = '';
  try { workflow = readFileSync(resolve(root, '.github/workflows/preview-check.yml'), 'utf8'); } catch { /* 화면 워크플로가 없으면 돌리는 도구도 없다 */ }
  const files = new Set();
  const visit = file => {
    if (files.has(file)) return;
    files.add(file);
    let source = '';
    try { source = readFileSync(resolve(root, file), 'utf8'); } catch { return; }
    for (const spec of localImports(source)) {
      const next = relative(root, resolve(root, dirname(file), spec)).replaceAll('\\', '/');
      if (next && !next.startsWith('..')) visit(next);
    }
  };
  for (const line of workflow.replace(/\r\n/g, '\n').split('\n')) {
    if (/^\s*#/.test(line)) continue;
    for (const match of line.matchAll(/tools\/ci\/[A-Za-z0-9_.-]+\.mjs/g)) visit(match[0]);
  }
  screenControlCache.set(root, files);
  return files;
}
// 안전장치: 4.1 화면 시험이 이 파일(이나 그 폴더)을 읽게 되거나, 4.1 화면 워크플로가 이 파일을 부르게 되면 예외가 풀려 전부 돈다.
// 묶음 도구와 표는 화면 워크플로가 돌리는 판정 도구(화면 바뀜 판정 · 모음 잡)가 불러 쓰게 되어도 예외가 풀린다.
function isV5OnlyWorkflow(file, jobTests, root) {
  if (!V5_ONLY_WORKFLOWS.includes(file)) return false;
  if (dependentScreenTests(file, jobTests, root).length) return false;
  if (file.startsWith('tools/ci/') && V5_ONLY_WORKFLOWS.some(tool => tool.startsWith('tools/ci/') && screenControlFiles(root).has(tool))) return false;
  let screenWorkflow = '';
  try { screenWorkflow = readFileSync(resolve(root, '.github/workflows/preview-check.yml'), 'utf8'); } catch { /* 화면 워크플로가 없으면 부르는 곳도 없다 */ }
  return !screenWorkflow.includes(file.split('/').pop());
}
// ---- 일반 도구(tools/)를 쓰는 화면 시험 ----
// 도구는 경로를 조각으로 이어 부르는 곳이 있다(path.join(root, 'tools', 'x.mjs')) — import 나 경로 글자로는 잡히지 않는다.
// 그래서 화면 시험이 불러 쓰거나 읽는 시험 쪽 파일(tests·tools·server·functions·deploy)의 코드에 ① 그 도구의 파일 이름이 적혀 있거나
// ② 'tools' 라는 조각 뒤에 파일 이름 글자가 바로 오지 않으면(폴더를 통째로 짚거나 이름을 변수로 잇는 꼴) 그 시험도 쓰는 것으로 친다(넓히는 쪽).
const BARE_TOOLS = /(['"])tools\1(\s*,\s*(['"])[^'"\n]*\.[A-Za-z0-9]+\3)?/g;
const toolMentionCache = new Map();
function toolMentions(file, root) {
  const key = root + '\u0000' + file;
  if (toolMentionCache.has(key)) return toolMentionCache.get(key);
  const found = { names: new Set(), folder: false };
  toolMentionCache.set(key, found);
  let code = '';
  try { code = withoutCommentLines(readFileSync(resolve(root, file), 'utf8')); } catch { return found; }
  for (const match of code.matchAll(FILE_NAME)) found.names.add(match[0]);
  for (const match of code.matchAll(BARE_TOOLS)) if (!match[2]) found.folder = true;
  return found;
}
/** 이 도구 파일을 불러 쓰거나 읽거나, 이름·폴더로 짚는 화면 시험 파일들. */
export function toolDependentScreenTests(file, jobTests = jobTestFiles(), root = ROOT) {
  const name = file.split('/').pop();
  const users = new Set(dependentScreenTests(file, jobTests, root));
  for (const [test, deps] of screenTestDependencies(jobTests, root)) {
    if (users.has(test)) continue;
    for (const loaded of deps.files) {
      if (loaded === file || !READS_FILES.test(loaded) || !/\.(?:mjs|js)$/.test(loaded)) continue;
      const mentions = toolMentions(loaded, root);
      if (mentions.folder || mentions.names.has(name)) { users.add(test); break; }
    }
  }
  return [...users];
}

// 도구 파일이 시험 밖에서 화면 잡에 닿는 길: 화면 워크플로의 단계가 직접 부르거나(경로를 적는다), package.json 의 명령이 부르거나,
// 빌드 설정이 불러 쓴다. 워크플로·package.json 에 적힌 경로는 앞부분만 맞아도(폴더·이름 앞머리) 닿는 것으로 친다(넓히는 쪽).
const outsideUseCache = new Map();
function usedOutsideTests(file, root) {
  if (!outsideUseCache.has(root)) {
    const mentions = new Set();
    for (const source of ['.github/workflows/preview-check.yml', 'package.json']) {
      let text = '';
      try { text = readFileSync(resolve(root, source), 'utf8'); } catch { /* 없으면 적힌 것도 없다 */ }
      for (const match of text.matchAll(/tools\/[A-Za-z0-9_./-]*/g)) mentions.add(match[0]);
    }
    // 적힌 도구와 빌드 설정이 다시 불러 쓰거나 읽는 파일·폴더까지 따라간다. tools/ci/ 는 따라가지 않는다 — 그 폴더는 바뀌면 늘 전부이고,
    // 고르는 도구 자신이 저장소 폴더 이름을 두루 적고 있어 따라가면 모든 도구가 닿는 것으로 나온다.
    const reached = loadedFiles(['vite.config.js', ...[...mentions].filter(mention => !mention.startsWith('tools/ci') && exists(mention, root))], root);
    outsideUseCache.set(root, { mentions: [...mentions], reached });
  }
  const { mentions, reached } = outsideUseCache.get(root);
  return reached.files.has(file) || [...reached.dirs].some(dir => file.startsWith(dir + '/')) || mentions.some(mention => file.startsWith(mention));
}
// 문서: 어디에 있든 .md, 그리고 docs/ 아래. 앱 소스(public·src·v41)와 시험 폴더 안의 것은 문서로 치지 않는다.
const isDocument = file => !/^(?:public|src|v41|tests)\//.test(file) && (/\.md$/i.test(file) || file.startsWith('docs/'));

const v5UsedCache = new Map();
// 4.1 이 실제로 불러 쓰는 public/v5·public/v51 파일. 4.1 화면 시험의 의존 관계와 4.1 소스의 import·주소를 본다.
export function v5FilesUsedBy41(jobTests = jobTestFiles(), root = ROOT) {
  const tests = [...new Set(Object.values(jobTests).flatMap(files => [...files]))].sort();
  const key = root + '\u0000' + tests.join(',');
  if (v5UsedCache.has(key)) return v5UsedCache.get(key);
  const used = new Set();
  const addPath = (path) => {
    const clean = String(path).replace(/[?#].*$/, '').replaceAll('\\', '/');
    if (clean.endsWith('/')) return;
    if (clean.startsWith('public/v5/') || clean.startsWith('public/v51/')) used.add(clean);
  };
  const walkAdd = (folder) => {
    let entries = [];
    try { entries = readdirSync(resolve(root, folder), { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      const path = folder + '/' + entry.name;
      if (entry.isDirectory()) walkAdd(path);
      else addPath(path);
    }
  };
  for (const [, deps] of screenTestDependencies(jobTests, root)) {
    for (const file of deps.files) addPath(file);
    for (const dir of deps.dirs) {
      if (dir === 'public/v5' || dir.startsWith('public/v5/') || dir === 'public/v51' || dir.startsWith('public/v51/')) walkAdd(dir);
    }
  }
  // 4.1 브라우저 소스의 상대 import 와 /v5/·/v51/ 주소도 본다(주석 줄은 빼고).
  const visit = (folder) => {
    let entries = [];
    try { entries = readdirSync(resolve(root, folder), { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      const rel = folder + '/' + entry.name;
      if (entry.isDirectory()) { visit(rel); continue; }
      if (!/\.(?:m?js|html|css)$/.test(entry.name)) continue;
      let source;
      try { source = readFileSync(resolve(root, rel), 'utf8'); } catch { continue; }
      const code = withoutCommentLines(source);
      for (const spec of localImports(code)) {
        if (!spec.startsWith('.')) continue;
        addPath(relative(root, resolve(root, dirname(rel), spec)));
      }
      for (const match of code.matchAll(/['"`](\/[^'"`\s]*)['"`]/g)) {
        let pathname;
        try { pathname = new URL(match[1], 'https://example.invalid').pathname; } catch { continue; }
        if (pathname === '/v5' || pathname.startsWith('/v5/') || pathname === '/v51' || pathname.startsWith('/v51/')) {
          addPath('public' + pathname);
        }
      }
    }
  };
  for (const folder of ['public/v41', 'src', 'v41']) visit(folder);
  v5UsedCache.set(key, used);
  return used;
}

// functions/_lib 의 파일을 불러 쓰는 곳(functions/·server/)이 모두 5 전용 함수(functions/v51/)뿐이면 그 파일도 5 전용이다.
// 손으로 적지 않고 실제 import 로 가린다 — 다른 함수나 서버가 불러 쓰게 되면 예외가 풀린다. 쓰는 곳이 하나도 없으면 모르는 파일이다.
const functionUserCache = new Map();
function usedOnlyByV51Functions(file, root) {
  if (!functionUserCache.has(root)) {
    const users = new Map();
    const walk = folder => {
      let entries = [];
      try { entries = readdirSync(resolve(root, folder), { withFileTypes: true }); } catch { return; }
      for (const entry of entries) {
        const path = folder + '/' + entry.name;
        if (entry.isDirectory()) walk(path);
        else if (/\.(?:mjs|js)$/.test(entry.name)) for (const target of referencesOf(path, root).files) {
          if (target === path) continue;
          if (!users.has(target)) users.set(target, new Set());
          users.get(target).add(path);
        }
      }
    };
    walk('functions'); walk('server');
    functionUserCache.set(root, users);
  }
  const users = [...(functionUserCache.get(root).get(file) ?? [])];
  return users.length > 0 && users.every(user => user.startsWith('functions/v51/'));
}

function isV5OnlyAllowed(file, jobTests, root) {
  if (isV5OnlyWorkflow(file, jobTests, root)) return true;
  const v51Library = file.startsWith('functions/_lib/') && usedOnlyByV51Functions(file, root);
  if (!v51Library && !V5_ONLY_PATTERNS.some(pattern => pattern.test(file))) return false;
  // 4.1 화면 시험이 실제로 읽는 문서는 기존 관계 규칙으로 그 시험 잡만 돌린다.
  if (file.startsWith('docs/')) return dependentScreenTests(file, jobTests, root).length === 0;
  if (file.startsWith('public/v5/') || file.startsWith('public/v51/')) return !v5FilesUsedBy41(jobTests, root).has(file);
  // 서버·함수·시험 쪽 5 전용 파일도 4.1 화면 시험이 불러 쓰게 되면 5 전용이 아니다 — 아래의 불러 쓰는 관계 규칙으로 넘긴다.
  return dependentScreenTests(file, jobTests, root).length === 0;
}
/** 바뀐 파일이 모두 5·5.1 전용 목록에 들면 4.1 화면 시험을 돌리지 않는다. */
export function isV5OnlyChange(changedFiles, jobTests = jobTestFiles(), root = ROOT) {
  return changedFiles.length > 0 && changedFiles.every(file => isV5OnlyAllowed(String(file || ''), jobTests, root));
}

/**
 * 바뀐 파일 묶음을 가린다. all: 전부 돌린다. areas: 화면 영역(지금 규칙). tests: 바뀐 파일을 불러 쓰거나 읽는 화면 시험.
 */
function analyze(changedFiles, jobTests, root) {
  const areas = new Set(), tests = new Set();
  // 브라우저가 받는 화면 소스(public/v41·src)를 불러 쓰는 관계로 고른 적이 있는가 — 공통 잡을 줄여도 되는지 가릴 때 쓴다(아래 commonScope).
  let screenSource = false;
  if (!changedFiles.length) return { all: true, areas, tests };
  for (const f of changedFiles) {
    if (!f) return { all: true, areas, tests };
    // 5 화면 시험의 묶음 파일만은 .github/ 규칙보다 먼저 본다(4.1 화면 시험이 읽지 않을 때만 예외).
    if (isV5OnlyWorkflow(f, jobTests, root)) continue;
    if (ALWAYS_ALL.some(pattern => pattern.test(f))) return { all: true, areas, tests };
    // 보관한 4.0은 운영 화면·화면 시험 대상이 아니다.
    if (f.startsWith('legacy-4.0/')) continue;
    // 5·5.1 전용 파일(서버·시험·문서 포함)만 바뀌면 4.1 화면 잡을 일으키지 않는다.
    // 삭제되거나 이름이 바뀐 파일도 경로 규칙으로 가린다 — 모르는 파일은 아래에서 전부로 간다.
    if (isV5OnlyAllowed(f, jobTests, root)) continue;
    // 러브트리 5 화면·사전·도우미와 5.1 미리 보기 껍데기(public/v51/)는 5 서버 연결 워크플로 몫이다 — 4.1 화면 잡을 일으키지 않는다.
    // 단 4.1 이 public/v5 의 파일을 불러 쓰면 그 파일은 예외로 두고 전부 돌린다.
    if (f.startsWith('public/v5/') || f.startsWith('public/v51/')) return { all: true, areas, tests };
    const sourceOwners = SCREEN_SOURCE_OWNERS[f];
    if (sourceOwners) { sourceOwners.forEach(area => areas.add(area)); continue; }
    // 공용 셸과 프레임 메시지는 어느 화면에서든 호출하므로 전체를 고른다.
    if (SHARED_SCREEN_SOURCES.some(pattern => pattern.test(f))) return { all: true, areas, tests };
    const owners = TEST_OWNERS[f] ?? SCREEN_STYLE_OWNERS[f];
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
    // 화면 시험이 읽지 않는 서버 파일은 화면 잡을 일으키지 않는다(서버 시험은 Check 잡이 돌린다).
    if (f.startsWith('server/') && exists(f, root)) { dependentScreenTests(f, jobTests, root).forEach(x => tests.add(x)); continue; }
    // #2025 시험 쪽: 불러 쓰는 화면 시험이 있으면 그 시험만. 화면 잡이 돌리지도 불러 쓰지도 않는 시험 파일과,
    // 그런 시험만 불러 쓰는 도우미는 화면 잡과 무관하다(Check 잡이 돌린다). 쓰임을 모르는 파일은 전부.
    if (f.startsWith('tests/') && exists(f, root)) {
      const users = dependentScreenTests(f, jobTests, root);
      if (users.length) { users.forEach(x => tests.add(x)); continue; }
      if (/^tests\/[^/]+\.test\.mjs$/.test(f) || usedByAnyTest(f, root)) continue;
      return { all: true, areas, tests };
    }
    // 일반 도구(tools/ 아래, 있는 파일): 서버 파일과 같이 가린다 — 그 파일을 불러 쓰거나 읽는 화면 시험이 든 잡만 고르고, 없으면 화면 잡을 일으키지 않는다.
    // 도구는 node 로만 돌고 브라우저에는 가지 않는다. 다만 화면 잡이 직접 부르는 도구(SCREEN_TOOLS), 화면 워크플로나 package.json 이 이름을 적은 도구,
    // 빌드 설정(vite.config.js)이 불러 쓰는 도구는 시험 밖에서 화면 잡에 닿으므로 아래로 내려가 전부 돌린다. tools/ci/ 는 위에서 이미 전부다.
    if (f.startsWith('tools/') && exists(f, root) && !isScreenTool(f) && !usedOutsideTests(f, root)) {
      toolDependentScreenTests(f, jobTests, root).forEach(x => tests.add(x));
      continue;
    }
    // public/v41·functions·src 소스: 이 파일을 정말 불러 쓰는 화면 시험의 잡만 고른다.
    // import 를 끝까지 따라가고 주소 글자로 부르는 곳도 센다. 여러 화면 영역이 함께 쓰는 뼈대·공용 모듈,
    // 쓰는 곳을 찾지 못한 파일, 없는 파일은 전부 돌린다.
    if (/^(?:public\/v41|functions|src)\//.test(f) && /\.(?:mjs|js)$/.test(f)) {
      if (!exists(f, root)) return { all: true, areas, tests };
      if (sharedAcrossAreas(f, root) || indexScriptFiles(root).has(f)) return { all: true, areas, tests };
      const users = sourceDependentScreenTests(f, jobTests, root);
      if (users.length) { users.forEach(x => tests.add(x)); if (!f.startsWith('functions/')) screenSource = true; continue; }
      return { all: true, areas, tests };
    }
    // public/v41/ 미분류 파일은 안전하게 전체 화면을 실행한다.
    // 다른 미분류 소스·모르는 파일·없는 파일도 전체로 보낸다.
    return { all: true, areas, tests };
  }
  return { all: false, areas, tests, screenSource };
}

// 공통 잡 다섯을 언제 모두 돌리는가.
//   'all'   — 화면 영역이 바뀌었거나 브라우저가 받는 화면 소스(public/v41·src)가 바뀌었다. 공통 검사기는 모든 화면을 훑으므로 전부 돈다(모음 잡 계약).
//   'tests' — 서버(server/)·Pages 함수(functions/)·시험 도우미(tests/)·일반 도구(tools/)·문서로만 고른 때. 이 파일들은 시험을 돌리는 쪽(node)에서만
//             읽고 브라우저에는 가지 않는다. 그래서 그 파일을 불러 쓰는 시험이 든 잡만 영향을 받는다 — 공통 잡도 그런 시험이 들었을 때만 돈다.
//             (공통 잡의 시험이 그 파일을 불러 쓰면 그 공통 잡은 고른다 — tests/ci-screen-changes.test.mjs 가 모든 화면 시험의 의존 관계로 확인한다.)
const commonScopeOf = ({ all, areas, tests, screenSource }) => (!all && !areas.size && tests.size && !screenSource ? 'tests' : 'all');
export function commonScope(changedFiles, jobTests = jobTestFiles(), root = ROOT) {
  return commonScopeOf(analyze(changedFiles, jobTests, root));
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
  const found = analyze(changedFiles, jobTests, typeof root === 'string' ? root : ROOT);
  const { all, areas, tests } = found;
  if (all) return 'all';
  if (!areas.size && !tests.size) return 'none';
  const everyCommon = commonScopeOf(found) === 'all';
  const picked = [];
  for (const [job, files] of Object.entries(jobTests)) {
    if (!files.size) return 'all';
    for (const file of files) if (!TEST_OWNERS[file]) return 'all';
    // Common jobs always run on a screen change; area jobs only run for their owner areas.
    // #2025: 바뀐 파일을 불러 쓰거나 읽는 시험이 든 잡도 고른다.
    // 시험 쪽에서만 읽는 파일로 고른 때(commonScope 'tests')에는 공통 잡도 그 파일을 불러 쓰는 시험이 들었을 때만 고른다.
    if ((everyCommon && job.startsWith('screen-common-')) || [...files].some(f =>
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
  const jobs = screenMode === 'full' ? 'all' : selectJobs(changed);
  const picked = jobs === 'all' || jobs === 'none' ? jobs : selectScreens(changed);
  // 잡이 도는데 검사기 범위가 비면 안 된다 — 그런 일이 생기면 넓히는 쪽(전부)으로 둔다.
  const screens = jobs !== 'none' && picked === 'none' ? 'all' : picked;
  const map = jobs === 'all' || (jobs !== 'none' && mapChanged(changed));
  const screenChanged = jobs !== 'none';
  const previewRequired = requiresPreview(changed);
  // 모음 잡이 공통 잡 빠짐을 가릴 때 쓴다. 전부·0개일 때는 'all'(공통 잡을 빼지 않는다).
  const common = jobs === 'all' || jobs === 'none' ? 'all' : commonScope(changed);
  console.log(JSON.stringify({ changed: screenChanged, jobs, screens, common, previewRequired, files: changed }));
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT,
    `changed=${screenChanged}\nmap_changed=${map}\njobs=${jobs}\nscreens=${screens}\ncommon=${common}\npreview_required=${previewRequired}\n`);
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
