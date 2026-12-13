// #1611: 얕은 clone에서도 같은 화면 잡의 명령·시험·상한을 검사한다.
// #2302: 기준은 등록 한 건당 한 줄이고, 이 도구가 같은 모양을 낸다.
//   node tools/ci/screen-commands.mjs            기준 출력을 표준 출력에 보여 준다
//   node tools/ci/screen-commands.mjs --write    tools/ci/screen-commands.baseline.json을 갱신한다
//   node tools/ci/screen-commands.mjs --check    기준 파일이 워크플로와 같은지 확인한다
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { screenInvocations } from './screen-invocations.mjs';

const WORKFLOW = fileURLToPath(new URL('../../.github/workflows/preview-check.yml', import.meta.url));
const BASELINE = fileURLToPath(new URL('./screen-commands.baseline.json', import.meta.url));

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const byRegistration = (a, b) => byText(a.file, b.file) || byText(a.command, b.command) || a.timeoutMinutes - b.timeoutMinutes;

// 등록 한 건의 모양: 파일·실행 명령·시간 제한·환경값·재시도. 환경값 키는 정렬한다.
export function canonicalEntry({ file, command, timeoutMinutes, env, retry }) {
  return {
    file,
    command,
    timeoutMinutes,
    env: Object.fromEntries(Object.entries(env).sort(([a], [b]) => byText(a, b))),
    retry
  };
}

export function screenCommandContract(workflowText, jobNames) {
  const source = String(workflowText).replace(/\r\n/g, '\n');
  const heads = new Set([...source.matchAll(/^  ([a-z0-9-]+):\n/gm)].map(m => m[1]));
  const result = {};
  for (const job of jobNames) {
    if (!heads.has(job)) throw new Error('화면 잡을 찾을 수 없다: ' + job);
    const entries = screenInvocations(source, [job]).map(({ job: _job, ...entry }) => canonicalEntry(entry));
    if (!entries.length) throw new Error('기준이 비어 있는 화면 잡: ' + job);
    result[job] = entries.sort(byRegistration);
  }
  return result;
}

export function formatScreenBaseline({ sourceRevision, previousRevision, jobs }) {
  const names = Object.keys(jobs).sort(byText);
  const lines = [
    '{',
    `  "sourceRevision": ${JSON.stringify(sourceRevision)},`,
    `  "previousRevision": ${JSON.stringify(previousRevision)},`,
    '  "jobs": {'
  ];
  names.forEach((name, i) => {
    const entries = jobs[name];
    lines.push(`    ${JSON.stringify(name)}: [`);
    entries.forEach((entry, j) => {
      lines.push(`      ${JSON.stringify(canonicalEntry(entry))}${j < entries.length - 1 ? ',' : ''}`);
    });
    lines.push(`    ]${i < names.length - 1 ? ',' : ''}`);
  });
  lines.push('  }', '}', '');
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { SELECTABLE_JOBS } = await import('./screen-changes.mjs');
  const old = JSON.parse(readFileSync(BASELINE, 'utf8'));
  const jobs = screenCommandContract(readFileSync(WORKFLOW, 'utf8'), SELECTABLE_JOBS);
  const text = formatScreenBaseline({ sourceRevision: old.sourceRevision, previousRevision: old.previousRevision, jobs });
  if (process.argv.includes('--write')) writeFileSync(BASELINE, text);
  else if (process.argv.includes('--check')) {
    if (readFileSync(BASELINE, 'utf8') !== text) {
      console.error('화면 시험 기준 파일이 워크플로와 다릅니다. --write로 갱신하세요.');
      process.exitCode = 1;
    } else {
      console.log('화면 시험 기준 파일이 워크플로와 일치합니다.');
    }
  } else process.stdout.write(text);
}
