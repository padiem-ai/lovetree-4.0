// 바뀐 파일로 돌릴 화면 시험 명령을 뽑는다(CGI에서 직접 CI를 돌릴 때 쓴다).
//   node tools/ci/screen-plan.mjs --base <sha> [--head <sha>] [--narrow]
//   node tools/ci/screen-plan.mjs --files <a,b> [--narrow]   (바뀐 파일 목록을 직접 받는다 — git 기록이 얕을 때)
// 고르기는 screen-changes.mjs의 selectJobs를 그대로 쓴다(규칙을 새로 만들지 않는다).
// 출력은 JSON 한 줄씩이다: {job, common, file, env, args, timeoutMinutes, why}.
//   env는 객체다 — 셸 문자열을 만들지 않으므로 Windows PowerShell에서도 그대로 쓸 수 있다.
//   args는 node 뒤 인자다(--test, --test-concurrency=1, --test-name-pattern=… 등). 파일은 file에 따로 있다.
//   why는 고른 이유(owner·import·name·test)다. 좁히지 않으면 빈 배열이다.
// 전부 돌리면 첫 줄에 {"all":true,"reason":"…"}를 내고 모든 잡의 명령도 함께 낸다.
// 아무 잡도 안 고르면 아무것도 내지 않고 종료 코드는 0이다.
// --narrow: 전부 돌림 대신 바뀐 파일과 연결된 시험 파일만 고른다(아래 narrowSelection).
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, posix, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { selectJobs, screenTestDependencies } from './screen-changes.mjs';
import { TEST_OWNERS, SCREEN_SOURCE_OWNERS, SCREEN_STYLE_OWNERS, SHARED_SCREEN_SOURCES, SCREEN_SOURCE_TESTS, SCREEN_TEST_ENV } from './screen-owners.mjs';
import { localImports } from './test-coverage.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BASELINE = resolve(ROOT, 'tools/ci/screen-commands.baseline.json');
const COMMON_JOB = /^screen-common-/;
const ENV_ASSIGNMENT = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/;

const cleanValue = value => {
  const text = String(value);
  return text.length >= 2 && ((text.startsWith("'") && text.endsWith("'")) || (text.startsWith('"') && text.endsWith('"')))
    ? text.slice(1, -1)
    : text;
};

function tokenize(text) {
  const tokens = [];
  let current = '', quote = null, started = false;
  for (const ch of String(text)) {
    if (quote) {
      if (ch === quote) quote = null;
      else current += ch;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      started = true;
    } else if (/\s/.test(ch)) {
      if (started || current) tokens.push(current);
      current = '';
      started = false;
    } else current += ch;
  }
  if (started || current) tokens.push(current);
  return tokens;
}

/** 기준 명령 한 줄을 환경값 객체와 node 뒤 인자로 푼다(앞 환경 할당·run: 접두사·뒤 리다이렉트/배경 표기 제거). */
export function parseScreenCommand(command) {
  let text = String(command ?? '').trim();
  // 뒤에 붙은 리다이렉트·배경 실행 표기("> /tmp/x.log 2>&1 & pid=$!" 등)는 명령이 아니다.
  text = text.replace(/\s*>\s*\S*\s+2>&1\s*&\s*[A-Za-z_][A-Za-z0-9_]*=\$!\s*$/, '').trim();
  text = text.replace(/\s*&\s*[A-Za-z_][A-Za-z0-9_]*=\$!\s*$/, '').trim();
  // 공통 잡 일부는 "( 환경… node … )" 모양이다.
  if (text.startsWith('(')) text = text.slice(1).trim();
  if (text.endsWith(')')) text = text.slice(0, -1).trim();
  const tokens = tokenize(text);
  if (tokens[0] === 'run:') tokens.shift();
  const env = {};
  while (tokens.length && ENV_ASSIGNMENT.test(tokens[0])) {
    const [, name, value] = tokens.shift().match(ENV_ASSIGNMENT);
    env[name] = cleanValue(value);
  }
  if (tokens[0] === 'node') tokens.shift();
  return { env, args: tokens };
}

function planEntries(jobNames, baseline, whyOf = () => []) {
  const wanted = new Set(jobNames);
  const entries = [];
  for (const [job, commands] of Object.entries(baseline.jobs ?? {})) {
    if (!wanted.has(job)) continue;
    for (const command of commands) {
      const why = whyOf(command.file);
      if (why === null) continue;
      const parsed = parseScreenCommand(command.command);
      const env = {};
      for (const [name, value] of Object.entries(command.env ?? {})) env[name] = cleanValue(value);
      Object.assign(env, parsed.env);
      entries.push({
        job,
        common: COMMON_JOB.test(job),
        file: command.file,
        env,
        args: parsed.args,
        timeoutMinutes: command.timeoutMinutes,
        why
      });
    }
  }
  return entries;
}

function allReason(changedFiles) {
  for (const file of changedFiles) {
    if (file.startsWith('.github/')) return `.github 변경 (${file})`;
    if (file.startsWith('tools/ci/')) return `tools/ci 변경 (${file})`;
    if (file === 'package.json' || file === 'package-lock.json') return `package 변경 (${file})`;
  }
  return '화면 고르기 규칙상 전부 돌림으로 판정됨';
}

// ---- --narrow: 전부 돌림 대신 연결된 시험 파일만 고른다 ----
// 기준: (a) owners 표 — 바뀐 시험 파일이 속한 잡(같은 잡의 바뀐 시험이 둘 이상일 때 그 잡 전체),
//        소스 소유 파일은 그 영역의 시험(15개 이하일 때만). (b) import — 서버만 바뀐 경우 그 서버 파일을
//        불러 쓰는 시험, 시험 도우미(tests/helpers/)를 불러 쓰는 시험(screenTestDependencies의 실제 파일 기준).
// (c) name — 바뀐 파일 이름의 화면 단서가 시험 파일 이름·직접 들여오는 도우미 이름에 들어 있거나,
//        시험 본문이 그 파일의 경로 글자('/', 하이픈 이름)를 읽는다. (d) 바뀐 시험 파일 자체.
// 연결이 한 파일에서 15개를 넘으면 넓게 퍼지는 공용 연결로 보고 그 길은 쓰지 않는다.
// .github/·tools/ci/·package*.json·공용 셸 파일만 바뀌면 좁히지 않고 전부 돌린다.
const NARROW_CUES = ['assist', 'explore', 'community', 'sanction', 'my-news', 'bookmark', 'scout', 'tree-path', 'board', 'book', 'shelf', 'map'];
const WHY_ORDER = ['owner', 'import', 'name', 'test'];
const isAlwaysFile = file => /^\.github\//.test(file) || /^tools\/ci\//.test(file)
  || file === 'package.json' || file === 'package-lock.json'
  || SHARED_SCREEN_SOURCES.some(pattern => pattern.test(file)) || /(^|\/)index\.html$/.test(file);
const baseName = file => posix.basename(file);
const stemOf = file => baseName(file).replace(/\.[^.]+$/, '');
const needleOf = file => {
  const segments = stemOf(file).split('-');
  if (segments.length < 2) return null;
  return segments.length >= 3 ? segments.slice(0, 2).join('-') : segments.join('-');
};
const orderedWhy = set => WHY_ORDER.filter(why => set.has(why));

function narrowSelection(changedFiles, baseline) {
  const jobsOfFile = new Map();
  const filesOfJob = new Map();
  for (const [job, commands] of Object.entries(baseline.jobs ?? {})) {
    filesOfJob.set(job, new Set());
    for (const command of commands) {
      filesOfJob.get(job).add(command.file);
      if (!jobsOfFile.has(command.file)) jobsOfFile.set(command.file, new Set());
      jobsOfFile.get(command.file).add(job);
    }
  }
  const baselineTests = [...jobsOfFile.keys()];
  const deps = screenTestDependencies();
  const filesOnlyDeps = file => [...deps].filter(([, loaded]) => loaded.files.has(file)).map(([test]) => test);
  const sourceCache = new Map();
  const sourceOf = file => {
    if (!sourceCache.has(file)) {
      const path = resolve(ROOT, file);
      sourceCache.set(file, existsSync(path) ? readFileSync(path, 'utf8') : '');
    }
    return sourceCache.get(file);
  };
  const directHelperNames = test => localImports(sourceOf(test))
    .map(spec => posix.normalize(posix.join(posix.dirname(test), spec)))
    .filter(path => path.startsWith('tests/') && path !== test)
    .map(path => baseName(path));
  const selected = new Map();
  const add = (test, why) => {
    if (!selected.has(test)) selected.set(test, new Set());
    selected.get(test).add(why);
  };
  const changedTests = changedFiles.filter(file => /^tests\/[^/]+\.test\.mjs$/.test(file));
  const universe = [...new Set([...baselineTests, ...changedTests])];
  // (d) 바뀐 화면 시험 파일 자체.
  for (const file of changedTests) if (jobsOfFile.has(file)) add(file, 'test');
  // (a) 같은 잡의 바뀐 시험이 둘이상이면 그 잡의 파일들.
  const perJob = new Map();
  for (const file of changedTests) for (const job of jobsOfFile.get(file) ?? []) {
    if (!perJob.has(job)) perJob.set(job, new Set());
    perJob.get(job).add(file);
  }
  for (const [job, files] of perJob) if (files.size >= 2) for (const test of filesOfJob.get(job) ?? []) add(test, 'owner');
  // (a) 소스 소유 파일은 그 영역의 시험(15개 이하일 때만).
  for (const file of changedFiles) {
    const areas = SCREEN_SOURCE_OWNERS[file] || SCREEN_STYLE_OWNERS[file] || [];
    const owned = baselineTests.filter(test => (TEST_OWNERS[test] || []).some(area => areas.includes(area)));
    if (owned.length && owned.length <= 15) for (const test of owned) add(test, 'owner');
  }
  // (b) import — 서버만 바뀐 경우 그 서버 파일을 쓰는 시험, 도우미를 쓰는 시험.
  const serverOnly = changedFiles.length > 0 && changedFiles.every(file => file.startsWith('server/'));
  for (const file of changedFiles) {
    if (!(serverOnly && file.startsWith('server/')) && !file.startsWith('tests/helpers/')) continue;
    const users = filesOnlyDeps(file);
    if (users.length && users.length <= 15) for (const test of users) add(test, 'import');
  }
  // (c) 이름 단서 — 시험 이름, 직접 들여오는 도우미 이름, 경로 글자.
  for (const file of changedFiles) {
    if (file.startsWith('tests/')) continue;
    const cues = NARROW_CUES.filter(cue => baseName(file).includes(cue));
    const needle = needleOf(file);
    if (!cues.length && !needle) continue;
    for (const test of universe) {
      if (jobsOfFile.has(test) && cues.some(cue => baseName(test).includes(cue))) { add(test, 'name'); continue; }
      if (jobsOfFile.has(test) && cues.length && directHelperNames(test).some(name => cues.some(cue => name.includes(cue)))) { add(test, 'name'); continue; }
      if (needle) {
        const source = sourceOf(test);
        if (source.includes('/' + needle) || source.includes(needle + '.mjs')) add(test, 'name');
      }
    }
  }
  // (d) 기준에 없는 바뀐 시험은 다른 길로 이미 골라졌을 때만 함께 넣는다(아래에서 시험 자체로 표시).
  for (const file of changedTests) if (selected.has(file)) selected.get(file).add('test');
  return { selected, jobsOfFile };
}

// #2750: 소스 파일이 시험을 직접 짚는 소유(SCREEN_SOURCE_TESTS)는 기준 명령에 없는 시험도 고른다.
// 바뀐 소스가 그 시험을 짚거나, 시험 파일 자신이 바뀌면 함께 낸다. 이미 계획에 있는 파일은 건너뛴다.
const OWNED_TEST_FILES = new Set(Object.values(SCREEN_SOURCE_TESTS).flat());
function ownedTestEntries(changedFiles, presentFiles) {
  const wanted = new Map();
  const addWanted = (test, why) => { if (!wanted.has(test)) wanted.set(test, new Set()); wanted.get(test).add(why); };
  for (const file of changedFiles) {
    for (const test of SCREEN_SOURCE_TESTS[file] || []) addWanted(test, 'owner');
    if (OWNED_TEST_FILES.has(file)) addWanted(file, 'test');
  }
  return [...wanted.keys()].sort().filter(test => !presentFiles.has(test)).map(test => ({
    job: null, common: false, file: test, env: { ...(SCREEN_TEST_ENV[test] || {}) }, args: ['--test'], timeoutMinutes: null, why: orderedWhy(wanted.get(test))
  }));
}

function buildNarrowPlan(changedFiles, baseline) {
  if (!changedFiles.length || changedFiles.every(isAlwaysFile)) {
    const entries = planEntries(Object.keys(baseline.jobs ?? {}), baseline);
    entries.push(...ownedTestEntries(changedFiles, new Set(entries.map(entry => entry.file))));
    return { all: true, reason: allReason(changedFiles), entries };
  }
  const { selected, jobsOfFile } = narrowSelection(changedFiles, baseline);
  const entries = planEntries(Object.keys(baseline.jobs ?? {}), baseline,
    file => (selected.has(file) ? orderedWhy(selected.get(file)) : null));
  // 기준 잡에 없는 시험 파일은 그 파일만 돌리는 한 줄로 낸다(잡·환경값·시간 제한은 기준에 없다).
  for (const file of [...selected.keys()].filter(test => !jobsOfFile.has(test)).sort()) {
    entries.push({ job: null, common: false, file, env: {}, args: ['--test'], timeoutMinutes: null, why: orderedWhy(selected.get(file)) });
  }
  entries.push(...ownedTestEntries(changedFiles, new Set(entries.map(entry => entry.file))));
  return { all: false, entries };
}

/**
 * 바뀐 파일로 화면 잡을 고르고 baseline에서 실행 명령을 꺼낸다.
 * {all, reason?, entries} — 아무 잡도 아니면 entries는 비어 있다.
 */
export function buildScreenPlan(changedFiles, baseline, options = {}) {
  if (options.narrow) return buildNarrowPlan(changedFiles, baseline);
  const pick = options.selectJobs ?? selectJobs;
  const selected = pick(changedFiles);
  if (selected === 'none') return { all: false, entries: [] };
  if (selected === 'all') {
    return { all: true, reason: allReason(changedFiles), entries: planEntries(Object.keys(baseline.jobs ?? {}), baseline) };
  }
  return { all: false, entries: planEntries(String(selected).split(',').map(name => name.trim()).filter(Boolean), baseline) };
}

export function parsePlanArgs(argv = process.argv.slice(2)) {
  const result = { base: '', head: 'HEAD', narrow: false, files: [] };
  const addFiles = text => {
    for (const file of String(text).split(',').map(value => value.trim()).filter(Boolean)) result.files.push(file);
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const inline = arg.startsWith('--base=') ? ['base', arg.slice('--base='.length)]
      : arg.startsWith('--head=') ? ['head', arg.slice('--head='.length)]
        : arg.startsWith('--narrow=') ? ['narrow', arg.slice('--narrow='.length)]
          : arg.startsWith('--files=') ? ['files', arg.slice('--files='.length)]
            : null;
    if (inline) {
      if (inline[0] === 'files') addFiles(inline[1]);
      else result[inline[0]] = inline[0] === 'narrow' ? inline[1] !== 'false' : inline[1];
    } else if (arg === '--narrow') {
      result.narrow = true;
    } else if (arg === '--base' || arg === '--head' || arg === '--files') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error(arg + ' 값(커밋)이 필요하다');
      if (arg === '--files') addFiles(value);
      else result[arg.slice(2)] = value;
      i += 1;
    } else {
      throw new Error('모르는 인자: ' + arg);
    }
  }
  if (!result.base && !result.files.length) throw new Error('--base <sha>가 필요하다');
  return result;
}

function changedFilesBetween(base, head) {
  const out = execFileSync('git', ['diff', '--name-only', `${base}..${head}`], { cwd: ROOT, encoding: 'utf8' });
  return out.split('\n').map(line => line.trim()).filter(Boolean);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  let args;
  try {
    args = parsePlanArgs();
  } catch (error) {
    console.error('사용법: node tools/ci/screen-plan.mjs --base <sha> [--head <sha>] [--narrow] | --files <a,b> [--narrow]');
    console.error(String(error?.message ?? error));
    process.exitCode = 2;
  }
  if (args) {
    let changed;
    try {
      changed = args.files.length ? args.files : changedFilesBetween(args.base, args.head);
    } catch (error) {
      console.error('커밋 사이 바뀐 파일을 읽지 못했다: ' + String(error?.stderr?.toString?.() || error?.message || error).trim());
      process.exitCode = 1;
    }
    if (changed) {
      const baseline = JSON.parse(readFileSync(BASELINE, 'utf8'));
      const plan = buildScreenPlan(changed, baseline, { narrow: args.narrow });
      const lines = [];
      if (plan.all) lines.push(JSON.stringify({ all: true, reason: plan.reason }));
      for (const entry of plan.entries) lines.push(JSON.stringify(entry));
      if (lines.length) process.stdout.write(lines.join('\n') + '\n');
    }
  }
}
