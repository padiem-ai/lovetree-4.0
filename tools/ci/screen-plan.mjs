// 바뀐 파일로 돌릴 화면 시험 명령을 뽑는다(CGI에서 직접 CI를 돌릴 때 쓴다).
//   node tools/ci/screen-plan.mjs --base <sha> [--head <sha>]
// 고르기는 screen-changes.mjs의 selectJobs를 그대로 쓴다(규칙을 새로 만들지 않는다).
// 출력은 JSON 한 줄씩이다: {job, common, file, env, args, timeoutMinutes}.
//   env는 객체다 — 셸 문자열을 만들지 않으므로 Windows PowerShell에서도 그대로 쓸 수 있다.
//   args는 node 뒤 인자다(--test, --test-concurrency=1, --test-name-pattern=… 등). 파일은 file에 따로 있다.
// 전부 돌리면 첫 줄에 {"all":true,"reason":"…"}를 내고 모든 잡의 명령도 함께 낸다.
// 아무 잡도 안 고르면 아무것도 내지 않고 종료 코드는 0이다.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { selectJobs } from './screen-changes.mjs';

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

function planEntries(jobNames, baseline) {
  const wanted = new Set(jobNames);
  const entries = [];
  for (const [job, commands] of Object.entries(baseline.jobs ?? {})) {
    if (!wanted.has(job)) continue;
    for (const command of commands) {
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
        timeoutMinutes: command.timeoutMinutes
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

/**
 * 바뀐 파일로 화면 잡을 고르고 baseline에서 실행 명령을 꺼낸다.
 * {all, reason?, entries} — 아무 잡도 아니면 entries는 비어 있다.
 */
export function buildScreenPlan(changedFiles, baseline, options = {}) {
  const pick = options.selectJobs ?? selectJobs;
  const selected = pick(changedFiles);
  if (selected === 'none') return { all: false, entries: [] };
  if (selected === 'all') {
    return { all: true, reason: allReason(changedFiles), entries: planEntries(Object.keys(baseline.jobs ?? {}), baseline) };
  }
  return { all: false, entries: planEntries(String(selected).split(',').map(name => name.trim()).filter(Boolean), baseline) };
}

export function parsePlanArgs(argv = process.argv.slice(2)) {
  const result = { base: '', head: 'HEAD' };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const inline = arg.startsWith('--base=') ? ['base', arg.slice('--base='.length)]
      : arg.startsWith('--head=') ? ['head', arg.slice('--head='.length)]
        : null;
    if (inline) {
      result[inline[0]] = inline[1];
    } else if (arg === '--base' || arg === '--head') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error(arg + ' 값(커밋)이 필요하다');
      result[arg.slice(2)] = value;
      i += 1;
    } else {
      throw new Error('모르는 인자: ' + arg);
    }
  }
  if (!result.base) throw new Error('--base <sha>가 필요하다');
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
    console.error('사용법: node tools/ci/screen-plan.mjs --base <sha> [--head <sha>]');
    console.error(String(error?.message ?? error));
    process.exitCode = 2;
  }
  if (args) {
    let changed;
    try {
      changed = changedFilesBetween(args.base, args.head);
    } catch (error) {
      console.error('커밋 사이 바뀐 파일을 읽지 못했다: ' + String(error?.stderr?.toString?.() || error?.message || error).trim());
      process.exitCode = 1;
    }
    if (changed) {
      const baseline = JSON.parse(readFileSync(BASELINE, 'utf8'));
      const plan = buildScreenPlan(changed, baseline);
      const lines = [];
      if (plan.all) lines.push(JSON.stringify({ all: true, reason: plan.reason }));
      for (const entry of plan.entries) lines.push(JSON.stringify(entry));
      if (lines.length) process.stdout.write(lines.join('\n') + '\n');
    }
  }
}
