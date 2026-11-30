import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SELECTABLE_JOBS } from '../tools/ci/screen-changes.mjs';
import { checkScreenResults } from '../tools/ci/screen-results.mjs';

const SCREENS = SELECTABLE_JOBS;
const gate = (result, changed, previewRequired = changed) => ({
  result, outputs: { changed, jobs: changed === 'true' ? 'all' : 'none', preview_required: previewRequired }
});
const results = (screenResult, gateResult = gate('success', 'false')) => {
  const needs = { 'screen-changes': gateResult };
  for (const name of SCREENS) needs[name] = { result: screenResult };
  needs.deploy = gateResult.outputs.preview_required === 'true'
    ? { result: 'success', outputs: { previewUrl: 'https://candidate.lovetree-4-0.pages.dev', postdeploy: 'success' } }
    : { result: 'skipped' };
  return needs;
};

test('안 바뀜 판정이면 화면 잡이 모두 건너뛰어도 통과한다', () => {
  const r = checkScreenResults(results('skipped', gate('success', 'false')));
  assert.equal(r.ok, true, JSON.stringify(r.failures));
  assert.deepEqual(r.failures, []);
});

test('바뀜 판정인데 화면 잡 하나가 건너뛰면 실패한다', () => {
  const needs = results('success', gate('success', 'true'));
  needs['screen-home'] = { result: 'skipped' };
  const r = checkScreenResults(needs);
  assert.equal(r.ok, false);
  assert.ok(r.failures.some(line => line.includes('screen-home')), JSON.stringify(r.failures));
});

test('바뀜 판정인데 화면 잡 하나가 실패하면 모음 검사도 실패한다', () => {
  const needs = results('success', gate('success', 'true'));
  needs['screen-home'] = { result: 'failure' };
  const r = checkScreenResults(needs);
  assert.equal(r.ok, false);
  assert.ok(r.failures.some(line => line.includes('screen-home')), JSON.stringify(r.failures));
});

test('판정 잡이 취소되면 화면 잡이 모두 건너뛰어도 실패한다', () => {
  const r = checkScreenResults(results('skipped', gate('cancelled', 'false')));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some(line => line.includes('screen-changes')), JSON.stringify(r.failures));
});

test('바뀜 판정이고 화면 잡이 모두 성공이면 통과한다', () => {
  const r = checkScreenResults(results('success', gate('success', 'true')));
  assert.equal(r.ok, true, JSON.stringify(r.failures));
});


test('화면 변경 시 모든 선택 잡이 skipped이면 모음 검사는 반드시 실패한다', () => {
  const needs = results('skipped', gate('success','true'));
  needs.runner_picker = { result: 'success' };
  const result = checkScreenResults(needs);
  assert.equal(result.ok,false);
  assert.equal(result.failures.filter(x=>x.includes('changed screen job skipped')).length,SCREENS.length);
});

test('선택기 실패 또는 취소 이후 GitHub에서 화면 시험이 전부 통과하면 모음 검사도 통과한다', () => {
  for (const picker of ['failure','cancelled']) {
    const needs=results('success',gate('success','true'));
    needs.runner_picker={result:picker};
    const result=checkScreenResults(needs);
    assert.equal(result.ok,true,JSON.stringify(result.failures));
  }
});

test('unknown or renamed screen jobs are rejected even if successful or skipped', () => {
  for (const status of ['success', 'skipped', 'failure', 'cancelled']) {
    const needs = results('success', gate('success', 'true'));
    needs['screen-future'] = { result: status };
    const outcome = checkScreenResults(needs);
    assert.equal(outcome.ok, false);
    assert.ok(outcome.failures.some(reason => reason.includes('screen-future')));
  }
});

test('#1679 ready PR with changed screens rejects all skipped screen jobs explicitly', () => {
  const r = checkScreenResults(results('skipped', gate('success', 'true')), {readyPr: true});
  assert.equal(r.ok, false);
  assert.ok(r.failures.includes('ready PR: all screen jobs skipped despite screen changes'), JSON.stringify(r.failures));
});

test('#1679 ready PR with screen jobs executed succeeds', () => {
  const r = checkScreenResults(results('success', gate('success', 'true')), {readyPr: true});
  assert.equal(r.ok, true, JSON.stringify(r.failures));
});

test('#1679 draft and ready PR without changed screens may skip screen jobs', () => {
  for (const readyPr of [false, true]) {
    const r = checkScreenResults(results('skipped', gate('success', 'false')), {readyPr});
    assert.equal(r.ok, true, JSON.stringify(r.failures));
  }
});

test('#1679 ready_for_review triggers the same PR-scoped preview workflow', () => {
  const workflow = readFileSync(new URL('../.github/workflows/preview-check.yml', import.meta.url), 'utf8');
  assert.match(workflow, /types:\s*\[[^\]]*opened[^\]]*synchronize[^\]]*reopened[^\]]*ready_for_review[^\]]*\]/);
  assert.match(workflow, /group:\s*preview-check-\$\{\{\s*github\.event\.pull_request\.number\s*\|\|\s*github\.run_id\s*\}\}/);
  assert.match(workflow, /cancel-in-progress:\s*true/);
  assert.match(workflow, /READY_PR:\s*\$\{\{\s*github\.event_name == 'pull_request' && !github\.event\.pull_request\.draft\s*\}\}/);
  assert.doesNotMatch(workflow, /if:\s*always\(\)/, '취소를 막는 always 조건은 남지 않는다');
});

test('필수 배포 검사는 주소 누락, 미실행, 실패를 모두 거부한다', () => {
  const needs = results('success', gate('success', 'true'));
  for (const deploy of [
    { result: 'success', outputs: { previewUrl: '', postdeploy: 'skipped' } },
    { result: 'success', outputs: { previewUrl: 'https://candidate.lovetree-4-0.pages.dev', postdeploy: 'skipped' } },
    { result: 'skipped' },
    { result: 'failure' }
  ]) assert.equal(checkScreenResults({ ...needs, deploy }).ok, false);
  assert.equal(checkScreenResults(needs).ok, true);
  const draft = results('skipped', gate('success', 'false', 'true'));
  assert.equal(checkScreenResults({ ...draft, deploy: { result: 'skipped' } }).ok, false);
  delete needs['screen-changes'].outputs.preview_required;
  assert.equal(checkScreenResults(needs).ok, false);
});

test('배포 대상이 아닌 PR도 선택된 화면 시험을 실행하고 배포 생략 이유를 남긴다', () => {
  const needs = results('success', gate('success', 'true', 'false'));
  const outcome = checkScreenResults(needs);
  assert.equal(outcome.ok, true);
  assert.match(outcome.previewNote, /배포 산출물 변경 없음/);
  needs['screen-home'] = { result: 'failure' };
  assert.equal(checkScreenResults(needs).ok, false);
});

test('필수 주소 조회는 600초 동안 체크가 없으면 실패하며 기준 배포 조회는 계속할 수 있다', () => {
  const fixture = `
    let elapsed = 0;
    let lookups = 0;
    Date.now = () => elapsed;
    globalThis.setTimeout = (done, delay) => { elapsed += delay; queueMicrotask(done); };
    globalThis.fetch = async () => {
      lookups += 1;
      return { ok: true, json: async () => ({ check_runs: [] }) };
    };
    process.on('beforeExit', () => console.log('lookups=' + lookups + ' elapsed=' + elapsed));
  `;
  const preload = 'data:text/javascript;base64,' + Buffer.from(fixture).toString('base64');
  const entry = fileURLToPath(new URL('../tools/postdeploy/preview-url.mjs', import.meta.url));
  for (const [flag, status, lookups, elapsed] of [['--required', 1, 40, 600_000], ['--quiet', 0, 16, 240_000]]) {
    const invocation = spawnSync(process.execPath,
      ['--import', preload, entry, 'test/repo', 'deadbeef', '--wait', String(elapsed / 1000), flag], {
        encoding: 'utf8', timeout: 10_000,
        env: { ...process.env, GITHUB_TOKEN: '', GITHUB_OUTPUT: '', GITHUB_STEP_SUMMARY: '' }
      });
    assert.equal(invocation.status, status, invocation.stderr || String(invocation.error));
    assert.match(invocation.stdout, /Cloudflare Pages 배포 체크가 아직 없음/);
    assert.ok(invocation.stdout.includes('lookups=' + lookups + ' elapsed=' + elapsed), invocation.stdout);
  }
});

test('preview-check if expressions are single complete GitHub expressions', () => {
  const workflow = readFileSync(new URL('../.github/workflows/preview-check.yml', import.meta.url), 'utf8');
  const opener = '$' + '{{';
  const invalidLines = workflow.split(/\r?\n/).flatMap((line, index) => {
    const match = /^\s*if:\s*(.*?)\s*$/.exec(line);
    if (!match || !match[1].includes(opener)) return [];
    const value = match[1];
    const isComplete = value.startsWith(opener) && value.endsWith('}}') &&
      value.split(opener).length === 2 && value.split('}}').length === 2;
    return isComplete ? [] : [index + 1];
  });
  assert.deepEqual(invalidLines, [], 'if expression must have no text outside one expression');
});
