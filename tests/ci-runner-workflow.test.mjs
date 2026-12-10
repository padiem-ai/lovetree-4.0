import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { JOBS } from '../tools/ci/pick-runners.mjs';
import { screenCommandContract } from '../tools/ci/screen-commands.mjs';

const workflow=readFileSync(new URL('../.github/workflows/preview-check.yml',import.meta.url),'utf8');
const baseline=JSON.parse(readFileSync(new URL('../tools/ci/screen-commands.baseline.json',import.meta.url),'utf8'));
const jobBody=name=>{
  const re=new RegExp('^  '+name+':\\n','m');
  const head=re.exec(workflow);
  assert.ok(head,'잡이 존재해야 함 '+name);
  const start=head.index+head[0].length;
  const tail=workflow.slice(start);
  const next=/^  [\w-]+:\n/m.exec(tail);
  return tail.slice(0,next?.index??tail.length);
};

test('CGI 빈자리 판정은 선택된 화면 잡 각각의 runs-on 출력을 제공한다',()=>{
  const picker=jobBody('runner_picker');
  assert.match(picker,/secrets\.RUNNER_PICKER_TOKEN/);
  assert.match(picker,/needs\.screen-changes\.outputs\.jobs/);
  assert.match(picker,/node tools\/ci\/pick-runners\.mjs/);
  for(const job of JOBS){
    const key=job.replaceAll('-','_');
    assert.match(picker,new RegExp(key+': \\$\\{\\{ steps\\.pick\\.outputs\\.'+key+' \\}\\}'));
    const block=jobBody(job);
    assert.ok(block.includes("runs-on: ${{ fromJSON(needs.runner_picker.outputs."+key+" || '[\"ubuntu-latest\"]') }}"),job);
    assert.match(block,/needs: \[screen-changes, runner_picker\]/,job);
    assert.match(block,/npm_config_cache=\$HOME\/\.npm-runner-\$RUNNER_NAME/,job);
    assert.match(block,/node tools\/ci\/has-playwright-browser\.mjs/,job);
    assert.match(block,/npx playwright install chromium/,job);
    assert.ok(block.indexOf('npm_config_cache=') < block.indexOf('actions/setup-node@v4'),job);
    assert.match(block,/runner\.environment == 'self-hosted'/,job);
  }
});
test('실행기·브라우저 준비 변경은 기존 화면 시험 명령과 대기 계약을 보존한다',()=>{
  const after=screenCommandContract(workflow,JOBS);
  for(const job of JOBS)assert.deepEqual(after[job],baseline.jobs[job],job);
  assert.ok(!workflow.includes('npm_config_cache=$HOME/.npm-lovetree-ci-cache'));
});
test('PR 번호로 실행을 묶고 앞 실행을 취소한다',()=>{
  // #1925: main push 전용 그룹이 더해졌다. PR 실행의 그룹 이름과 앞 실행 취소는 그대로다.
  assert.ok(workflow.includes("format('preview-check-{0}', github.event.pull_request.number || github.run_id)"));
  assert.ok(workflow.includes("cancel-in-progress: ${{ github.event_name == 'pull_request' || github.event_name == 'push' }}"));
});

test('실행기 선택 실패·취소 시에도 선택된 화면 잡이 GitHub 기본 실행기를 쓴다', () => {
  const picker=jobBody('runner_picker');
  assert.match(picker,/id: pick\n\s+continue-on-error: true\n/);
  assert.match(picker,/RUNNER_PICKER_TOKEN: \$\{\{ secrets\.RUNNER_PICKER_TOKEN \}\}/);
  for(const job of JOBS){
    const block=jobBody(job);
    const key=job.replaceAll('-','_');
    assert.match(block,/if: \$\{\{ !cancelled\(\) && needs\.screen-changes\.result == 'success'/,
      job+' 이전 선택기 실패로 자동 건너뛰지 않음');
    assert.ok(block.includes("runs-on: ${{ fromJSON(needs.runner_picker.outputs."+key+" || '[\"ubuntu-latest\"]') }}"),
      job+' 선택기 출력이 없으면 GitHub');
  }
});

test('자체 실행기 setup-node 캐시 복원은 금지하고 GitHub cache npm은 유지한다', () => {
  for(const job of JOBS){
    const block=jobBody(job);
    assert.match(block,
      /- uses: actions\/setup-node@v4\n\s+if: runner\.environment == 'self-hosted'\n\s+with:\n\s+node-version: 22\n\s+- uses: actions\/setup-node@v4\n\s+if: runner\.environment != 'self-hosted'\n\s+with:\n\s+node-version: 22\n\s+cache: npm/,
      job+' 자체 실행기에서는 cache npm 복원을 하지 않음');
    assert.equal((block.match(/cache: npm/g)||[]).length,1,job+' GitHub 캐시 한 개');
    assert.ok(block.indexOf('npm_config_cache=$HOME/.npm-runner-$RUNNER_NAME') <
      block.indexOf('actions/setup-node@v4'),job+' 공용 캐시 설정 순서');
  }
});

const previewJobs = ['screen-changes', 'runner_picker', ...JOBS, 'deploy', 'visual', 'preview'];
const diffOutputs = { changed: 'true', jobs: 'all', preview_required: 'true' };

function runnablePreviewJobs(github, outputs = diffOutputs) {
  const results = {};
  for (const name of previewJobs) {
    const header = jobBody(name).split('\n    steps:')[0];
    const dependencies = header.match(/^    needs: (.*)$/m)?.[1] ?? '';
    const needs = Object.fromEntries(dependencies.replace(/[\[\]]/g, '').split(', ')
      .filter(Boolean).map(job => [job, results[job]]));
    const condition = header.match(/^    if: \$\{\{ (.+) \}\}$/m)?.[1] ?? 'true';
    const expression = condition.replace(/needs\.([\w-]+)\./g, "needs['$1'].");
    // GitHub은 상태를 직접 확인하지 않는 조건에 success()를 덧붙인다.
    const upstreamAllowsRun = condition.includes('cancelled()') ||
      Object.values(needs).every(job => job.result === 'success');
    const runs = upstreamAllowsRun && runInNewContext(expression, {
      github, needs, cancelled: () => false,
      contains: (text, value) => text.includes(value),
      format: (pattern, value) => pattern.replace('{0}', value)
    });
    results[name] = { result: runs ? 'success' : 'skipped', outputs: name === 'screen-changes' && runs ? outputs : {} };
  }
  return previewJobs.filter(name => results[name].result === 'success');
}

const pr = (action, draft) => ({
  event_name: 'pull_request', ref: 'refs/pull/1/merge', event: { action, pull_request: { draft } }
});

test('초안을 열거나 다시 초안으로 바꾸면 필수 모음 잡까지 화면 잡이 0개다', () => {
  assert.match(workflow, /types: \[opened, synchronize, reopened, ready_for_review, converted_to_draft\]/);
  for (const action of ['opened', 'synchronize', 'reopened', 'converted_to_draft']) {
    assert.deepEqual(runnablePreviewJobs(pr(action, true)), [], action);
  }
  assert.deepEqual(runnablePreviewJobs(pr('converted_to_draft', false)), [], '초안 전환 사건을 따른다');
});

test('검토 준비 전환과 커밋 푸시는 고른 화면 잡과 필수 모음 잡을 실행한다', () => {
  const expected = ['screen-changes', 'runner_picker', ...JOBS, 'deploy', 'preview'];
  for (const action of ['opened', 'synchronize', 'reopened', 'ready_for_review']) {
    assert.deepEqual(runnablePreviewJobs(pr(action, false)), expected, action);
  }
  assert.deepEqual(runnablePreviewJobs(pr('ready_for_review', true)), expected, '검토 준비 전환 사건을 따른다');
  const jobs = 'screen-home,screen-common-a,screen-common-b,screen-common-c,screen-common-d';
  assert.deepEqual(runnablePreviewJobs(pr('synchronize', false), { ...diffOutputs, jobs }),
    ['screen-changes', 'runner_picker', ...JOBS.filter(name => jobs.split(',').includes(name)), 'deploy', 'preview']);
  assert.deepEqual(runnablePreviewJobs(pr('synchronize', false), {
    changed: 'false', jobs: 'none', preview_required: 'false'
  }), ['screen-changes', 'runner_picker', 'preview']);
});

test('겉모습 비교는 모든 PR에서 0개이고 main 푸시와 예약·수동 실행에서 한 번씩 돈다', () => {
  for (const draft of [true, false]) {
    assert.equal(runnablePreviewJobs(pr('opened', draft)).filter(name => name === 'visual').length, 0);
  }
  for (const event_name of ['push', 'schedule', 'workflow_dispatch']) {
    const outputs = { ...diffOutputs, preview_required: 'false' };
    const github = { event_name, ref: 'refs/heads/main', event: {} };
    assert.deepEqual(runnablePreviewJobs(github, outputs),
      ['screen-changes', 'runner_picker', ...JOBS, 'visual', 'preview']);
    assert.ok(!runnablePreviewJobs({ ...github, ref: 'refs/heads/other' }, outputs).includes('visual'));
  }
});

// ---- 2026-12-03: ci.yml 의 check 잡도 자체 실행기가 살아 있고 비어 있을 때만 그쪽으로 간다 ----
const ci = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
const ciJob = name => {
  const head = new RegExp('^  ' + name + ':\\n', 'm').exec(ci);
  assert.ok(head, 'ci.yml 에 잡이 있다 ' + name);
  const tail = ci.slice(head.index + head[0].length);
  const next = /^  [\w-]+:\n/m.exec(tail);
  return tail.slice(0, next?.index ?? tail.length);
};
const envLine = (text, key) => (text.match(new RegExp('^\\s+' + key + ': .*$', 'm')) || [''])[0].trim();

test('check 잡 앞에 실행기 고르는 잡이 있고, 화면 잡 배정과 같은 토큰·같은 조회 입력을 쓴다', () => {
  const picker = ciJob('check-runner');
  const screen = jobBody('runner_picker');
  assert.match(picker, /\n    runs-on: ubuntu-latest\n/, '고르는 잡은 늘 GitHub 실행기에서 돈다');
  assert.match(picker, /id: pick\n\s+continue-on-error: true\n/, '고르는 단계가 실패해도 잡은 막히지 않는다');
  assert.match(picker, /run: node tools\/ci\/pick-runners\.mjs check\n/);
  assert.match(picker, /sparse-checkout: tools\/ci/);
  assert.match(picker, /labels: \$\{\{ steps\.pick\.outputs\.labels \}\}/);
  for (const key of ['USE_CGI_RUNNER', 'GITHUB_EVENT_NAME', 'GITHUB_REPOSITORY', 'HEAD_REPO', 'RUNNER_PICKER_TOKEN']) {
    assert.ok(envLine(picker, key), key + ' 를 넘긴다');
    assert.equal(envLine(picker, key), envLine(screen, key), key + ': 화면 잡 배정과 같다');
  }
  assert.match(picker, /secrets\.RUNNER_PICKER_TOKEN/);
  assert.deepEqual([...new Set([...ci.matchAll(/secrets\.([A-Za-z0-9_]+)/g)].map(m => m[1]))], ['RUNNER_PICKER_TOKEN'], '새 비밀값을 요구하지 않는다');
});
test('check 잡은 고른 실행기만 쓰고, 고르기가 실패해도 돌며, 필수 검사 이름은 그대로다', () => {
  const check = ciJob('check');
  assert.match(check, /^    needs: \[os-changes, check-runner\]\n/);
  assert.ok(check.includes("    if: ${{ !cancelled() && needs.os-changes.result == 'success' }}\n"), '고르는 잡이 실패해도 돌고, 운영체제 판정이 실패하면 전처럼 돌지 않는다');
  assert.ok(check.includes("    runs-on: ${{ fromJSON(matrix.os == 'ubuntu-latest' && needs.check-runner.outputs.labels || format('[\"{0}\"]', matrix.os)) }}\n"),
    '우분투만 고른 값을 쓰고(비면 ubuntu-latest), Windows 는 windows-latest 그대로');
  assert.match(check, /\n    strategy:\n      matrix:\n        os: \[ubuntu-latest, windows-latest\]\n/);
  assert.doesNotMatch(check, /\n    name:/, '잡 이름을 정하지 않는다 — 검사 이름은 "check (행렬 값)" 그대로다');
  assert.ok(!/self-hosted|USE_CGI_RUNNER|vars\./.test(check), 'check 잡은 변수를 직접 보고 자체 실행기로 가지 않는다');
  assert.ok(!/self-hosted/.test(ciJob('check-runner').replace(/#.*$/gm, '')), '고르는 잡도 이름을 하드코딩하지 않는다');
  assert.ok(ci.includes('  check:\n'), '잡 id check 는 그대로다');
  assert.deepEqual([...ci.slice(ci.indexOf('\njobs:\n')).matchAll(/^  ([\w-]+):\n/gm)].map(m => m[1]).slice(0, 3), ['os-changes', 'check-runner', 'check']);
});
