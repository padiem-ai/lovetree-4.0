// 화면 검사 결과 모으기: 화면 바뀜 판정이 먼저 성공해야 하고, 잡 건너뜀은 판정이 '안 바뀜'일 때만 통과다.
import { appendFileSync } from 'node:fs';
import { SELECTABLE_JOBS } from './screen-changes.mjs';

export function checkScreenResults(needs = {}, { readyPr = false } = {}) {
  const gate = needs['screen-changes'];
  const changed = gate?.outputs?.changed;
  const jobs = gate?.outputs?.jobs;
  const previewRequired = gate?.outputs?.preview_required;
  const deploy = needs.deploy;
  const failures = [];
  const lines = [];
  let previewNote = '';
  const selected = jobs === 'all' ? SELECTABLE_JOBS : jobs === 'none' ? [] : (jobs || '').split(',').filter(Boolean);
  if (gate?.result !== 'success') failures.push('screen-changes failed');
  if (gate?.outputs?.mode === 'full') {
    if (deploy?.result !== 'skipped' || jobs !== 'all') failures.push('invalid scheduled full run');
  } else if (previewRequired === 'false') {
    if (deploy?.result !== 'skipped') failures.push('postdeploy should be skipped for non-deployment changes');
    else previewNote = '미리보기 로그아웃 검사·겉모습 비교 건너뜀 — 배포 산출물 변경 없음(시험·문서·CI 검사 도구 등)';
  } else if (previewRequired !== 'true') {
    failures.push('invalid preview requirement');
  } else if (deploy?.result !== 'success') {
    failures.push('deploy failed');
  } else if (!deploy.outputs?.previewUrl || deploy.outputs.postdeploy !== 'success') {
    failures.push('required preview postdeploy did not complete');
  }
  if (!['true','false'].includes(changed) || !jobs ||
      (changed === 'false' && jobs !== 'none') ||
      (changed === 'true' && !selected.length) ||
      selected.some(j => !SELECTABLE_JOBS.includes(j))) failures.push('invalid screen selection');
  // A changed screen cannot silently skip either dedicated common owner job.
  if (changed === 'true' && jobs !== 'all')
    for (const name of SELECTABLE_JOBS.filter(j => j.startsWith('screen-common-')))
      if (!selected.includes(name)) failures.push(name + ': common job missing from selection');
  // Fail closed on any unknown job, even success/skipped: a stale renamed job
  // must never be silently accepted by the final results aggregator.
  for (const [name, value] of Object.entries(needs)) {
    if (!name.startsWith('screen-') || name === 'screen-changes' || SELECTABLE_JOBS.includes(name)) continue;
    failures.push(name + ': unrecognized screen job in result contract (' + value?.result + ')');
  }
  // Ready PRs with changed screens must never turn fully skipped jobs into a green check.
  if (readyPr && changed === 'true' && SELECTABLE_JOBS.every(name => needs[name]?.result === 'skipped'))
    failures.push('ready PR: all screen jobs skipped despite screen changes');
  for (const name of SELECTABLE_JOBS) {
    const result = needs[name]?.result;
    lines.push(name + ': ' + result);
    if (selected.includes(name)) {
      if (changed === 'true' && result === 'skipped')
        failures.push(name + ': changed screen job skipped');
      else if (result !== 'success')
        failures.push(name + ': selected job did not succeed (' + result + ')');
    } else if (result !== 'skipped' && result !== 'success') {
      failures.push(name + ': unexpected result (' + result + ')');
    }
  }
  return { ok: failures.length === 0, failures, lines, changed, previewNote };
}

if (process.argv[1] && process.argv[1].endsWith('screen-results.mjs')) {
  let text = '';
  process.stdin.on('data', (chunk) => { text += chunk; });
  process.stdin.on('end', () => {
    const { ok, failures, lines, previewNote } = checkScreenResults(JSON.parse(text), {readyPr: process.env.READY_PR === 'true'});
    for (const line of lines) console.log(line);
    if (previewNote) {
      console.log(previewNote);
      if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${previewNote}\n`);
    }
    if (!ok) { for (const reason of failures) console.error(reason); process.exit(1); }
  });
}
