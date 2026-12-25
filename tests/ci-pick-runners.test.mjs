import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assignRunners, activeJobs, onlineCGIRunners, pickRunners, pickCheckRunner, checkOutputs, checkSummary,
  githubOutputs, githubSummary, AVG_SECONDS, MEASURED_SECONDS, JOBS, CGI_EXCLUDED_JOBS, TIME_SENSITIVE_JOBS,
  cgiAllowance, cgiCapacity, cgiConcurrency, countCGIBacklog, compareQueues, meanSeconds, queueLines } from '../tools/ci/pick-runners.mjs';

const env = {
  SCREEN_CHANGED: 'true',
  SCREEN_JOBS: 'all',
  USE_CGI_RUNNER: '1',
  GITHUB_EVENT_NAME: 'pull_request',
  GITHUB_REPOSITORY: 'padiem-ai/lovetree-4.0',
  HEAD_REPO: 'padiem-ai/lovetree-4.0',
  RUNNER_PICKER_TOKEN: '시험용-가짜값'
};
const response = runners => async () => ({
  ok: true, json: async () => ({ total_count: runners.length, runners })
});
const runners = n => [
  ...Array.from({ length:n }, (_, i) => ({
    name: 'CGI-LOVETREE-CI' + (i+1), status: 'online', busy: false
  })),
  { name: 'CGI-LOVETREE-CI9', status:'online', busy: true },
  { name: 'CGI-LOVETREE-CI8', status:'offline', busy: false },
  { name: 'unrelated-runner', status:'online', busy: false }
];

// 화면 잡 배정과 check 잡 배정이 같은 조회를 쓰는지 확인하는 가짜 서버다.
// 실행기 목록과, 돌거나 기다리는 실행·그 잡을 모두 흉내 낸다.
const CGI_JOB_LABELS = ['self-hosted', 'Linux', 'X64', 'cgi'];
const cgiRunners = (online, { busy = 0, offline = 0 } = {}) => [
  ...Array.from({ length: online }, (_, i) => ({ name: 'CGI-LOVETREE-CI' + (i + 1), status: 'online', busy: i < busy })),
  ...Array.from({ length: offline }, (_, i) => ({ name: 'CGI-OLD-' + (i + 1), status: 'offline', busy: false })),
  { name: 'unrelated-runner', status: 'online', busy: false }
];
const QUEUED_RUN = 9001;
const screenApi = ({ online = 6, busy = 0, offline = 0, backlog = 0, githubBacklog = 0 } = {}) => {
  const runnerList = cgiRunners(online, { busy, offline });
  const runs = (backlog || githubBacklog) ? [{ id: QUEUED_RUN, status: 'queued' }] : [];
  const hosted = githubBacklog || (backlog ? 1 : 0);
  const jobs = [
    ...Array.from({ length: backlog }, (_, i) => ({ id: i + 1, status: 'queued', labels: CGI_JOB_LABELS })),
    ...Array.from({ length: hosted }, (_, i) => ({ id: 900 + i, status: 'queued', labels: ['ubuntu-latest'] }))
  ];
  return async (url) => {
    const u = new URL(url);
    const json = body => ({ ok: true, json: async () => body });
    if (u.pathname.endsWith('/actions/runners')) return json({ total_count: runnerList.length, runners: runnerList });
    if (u.pathname.endsWith('/actions/runs')) return json({ total_count: runs.length, workflow_runs: runs });
    const match = u.pathname.match(/\/actions\/runs\/(\d+)\/jobs$/);
    if (match) {
      // 쪽 매김을 흉내 낸다 — 100개를 넘는 목록도 같은 잡을 거듭 세지 않게 한다.
      const page = Math.max(1, Number(u.searchParams.get('page') || 1));
      const slice = jobs.slice((page - 1) * 100, page * 100);
      return json({ total_count: jobs.length, jobs: match[1] === String(QUEUED_RUN) ? slice : [] });
    }
    return { ok: false, json: async () => ({}) };
  };
};
const secondsOf = job => MEASURED_SECONDS[job] ?? AVG_SECONDS[job] ?? 0;
const orderedJobs = (selection = 'all') => activeJobs(selection).sort((a, b) => secondsOf(b) - secondsOf(a) || a.localeCompare(b));
const eligible = (selection = 'all') => orderedJobs(selection).filter(job => !CGI_EXCLUDED_JOBS.includes(job));
const expectedCGI = (selection, allowance) => eligible(selection).slice(0, Math.max(0, allowance));

test('잡 목록 및 평균 정렬 기준은 26개 화면 잡이다', () => {
  // #2794: 셀 잡에 몰려 12분을 넘던 도우미 시험들을 screen-assist 잡으로 옮겨 21개가 됐다.
  // #2817: 긴 잡 넷을 시험 파일 단위로 나눠 넷이 늘어 25개가 됐다.
  // 지도 도구 줄 잡을 둘로 나눠(screen-map-c) 26개가 됐다.
  assert.equal(JOBS.length, 26);
  assert.deepEqual([...activeJobs('all')].sort(), [...JOBS].sort());
  assert.deepEqual(activeJobs('none'), []);
  assert.throws(() => activeJobs('screen-unknown'), /알 수 없는/);
  assert.ok(AVG_SECONDS['screen-map-a'] > AVG_SECONDS['screen-home']);
});
test('#1925 가장 긴 화면 잡의 평균은 9분 아래다 — 넘으면 잡을 나누거나 시험을 옮긴다', () => {
  // 2026-12-12: 첫 화면 952 시험 파일을 둘로 나눠(v41-home-screen-952·v41-home-screen-952-moments) screen-home 예외를 없앴다 — 모든 잡이 9분 아래다.
  for (const [job, seconds] of Object.entries(MEASURED_SECONDS)) assert.ok(seconds < 540, job + ' 평균 ' + seconds + '초');
  assert.deepEqual(Object.keys(MEASURED_SECONDS).sort(), [...JOBS].sort(), '잰 평균은 화면 잡 전부에 있다');
  assert.deepEqual(Object.keys(AVG_SECONDS).sort(), [...JOBS].sort(), 'CGI 평균도 화면 잡 전부에 있다');
  for (const job of ['screen-moments', 'screen-common-c', 'screen-common-d', 'screen-board-c', 'screen-home-detail', 'screen-shell-extra-b',
    'screen-reload-b', 'screen-book-b', 'screen-shell-b', 'screen-common-e'])
    assert.ok(JOBS.includes(job), job + ' — 나눈 잡도 실행기 배정 목록에 있다');
});

test('#1924 실행마다 정해진 동시 배정 상한이 없다 — CGI 몫 전체를 채운다', async () => {
  const source = readFileSync(new URL('../tools/ci/pick-runners.mjs', import.meta.url), 'utf8');
  assert.equal(source.includes('CGI_MAX_PER_RUN'), false, '실행당 상한 상수를 없앴다');
  assert.equal(source.includes('CHECK_MIN_FREE'), false, 'check 의 남겨 둔 자리 규칙을 없앴다');
  const plan = await pickRunners(env, screenApi({ online: 6, backlog: 0 }));
  assert.equal(plan.capacity, 6);
  assert.equal(plan.allowance, 6);
  assert.equal(plan.chosen.length, Math.min(6, eligible().length), '6개까지 CGI로 간다(한 대에 잡 하나씩)');
  assert.deepEqual(plan.chosen, expectedCGI('all', 6), '긴 잡부터CGI 몫을 채운다');
});
test('#1924 온라인 6대·걸린 잡 10 → CGI 0개(대수보다 걸린 일이 많다)', async () => {
  const plan = await pickRunners(env, screenApi({ online: 6, backlog: 10 }));
  assert.equal(plan.capacity, 6);
  assert.equal(plan.backlog, 10);
  assert.equal(plan.allowance, 0);
  assert.deepEqual(plan.chosen, expectedCGI('all', 0));
  assert.equal(plan.reason, 'CGI 일감 꽉 참');
});
test('#1924 CGI 일이 6개면 몫이 없어 0개다', async () => {
  const plan = await pickRunners(env, screenApi({ online: 6, backlog: 6 }));
  assert.equal(plan.allowance, 0);
  assert.deepEqual(plan.chosen, []);
  assert.equal(plan.reason, 'CGI 일감 꽉 참');
});
test('#1924 온라인 4대·CGI 일 3이면 남은 몫 1개만 보낸다', async () => {
  const plan = await pickRunners(env, screenApi({ online: 4, backlog: 3 }));
  assert.equal(plan.capacity, 4);
  assert.equal(plan.allowance, 1);
  assert.deepEqual(plan.chosen, expectedCGI('all', 1));
});
test('#1924 온라인 CGI 가 0대면 실행·잡 조회를 하지 않고 GitHub 로 간다', async () => {
  let ranLookup = false;
  const fetcher = async (url) => {
    if (new URL(url).pathname.endsWith('/actions/runs')) ranLookup = true;
    return screenApi({ online: 0 })(url);
  };
  const plan = await pickRunners(env, fetcher);
  assert.equal(plan.available, 0);
  assert.deepEqual(plan.chosen, []);
  assert.equal(plan.reason, '온라인 CGI 없음');
  assert.equal(ranLookup, false, '온라인 대수가 0이면 일감 조회도 하지 않는다');
});
test('CGI 온라인 0대이면 모든 화면 잡은 GitHub로 간다', async () => {
  const result=await pickRunners(env, screenApi({ online: 0, offline: 4 }));
  assert.equal(result.available, 0);
  assert.equal(result.chosen.length, 0);
  assert.equal(Object.values(result.labels).filter(v => v.includes('cgi')).length, 0);
});
test('선택한 잡 가운데 실측 평균이 긴 순서로 CGI 몫을 채운다', async () => {
  const settings = {...env, SCREEN_JOBS:'screen-home,screen-board,screen-map-a,screen-shelf'};
  const result=await pickRunners(settings, screenApi({ online: 4, backlog: 0 }));
  assert.deepEqual(result.ordered, ['screen-home','screen-board','screen-shelf','screen-map-a']);
  assert.deepEqual(result.chosen, expectedCGI(settings.SCREEN_JOBS, 4));
  assert.deepEqual(result.labels['screen-board'], ['self-hosted','Linux','X64','cgi']);
  assert.deepEqual(result.labels['screen-common-a'], ['ubuntu-latest'], '고르지 않은 잡은 GitHub');

});
test('#1924 예전 상한과 달리 map-a 도 몫이 남으면 CGI로 간다', async () => {
  const plan = await pickRunners(env, screenApi({ online: 26, backlog: 0 }));
  assert.deepEqual(expectedCGI('all', 26), plan.chosen);
  for (const job of eligible()) assert.deepEqual(plan.labels[job], ['self-hosted','Linux','X64','cgi'], job);

});
test('제외 목록이 비었다 — 네 잡은 CGI에서 통과해 풀렸다', async () => {
  assert.deepEqual(CGI_EXCLUDED_JOBS, [], '책·첫 화면 네 잡은 CGI 실행에서 통과했다(47345726614)');
  const result = await pickRunners(env, screenApi({ online: 19, backlog: 0 }));
  assert.equal(result.available, 19);
  assert.equal(result.capacity, 19);
  for (const job of ['screen-book', 'screen-book-screen', 'screen-home', 'screen-home-followup'])
    assert.deepEqual(result.labels[job], ['self-hosted','Linux','X64','cgi'], job + ' 이제 CGI에서 돈다');
  for(const job of JOBS.filter(j=>!result.chosen.includes(j)))
    assert.deepEqual(result.labels[job],['ubuntu-latest']);
});

test('온라인 대수는 바쁜 대수도 세고, 일감 양은 온라인 × 1 에서 걸린 잡을 뺀다', () => {
  assert.equal(onlineCGIRunners({runners:runners(2)}), 3, '바쁜 CI9 도 온라인');
  assert.throws(()=>onlineCGIRunners({message:'error'}),/응답 오류/);
  assert.equal(cgiCapacity(6), 6);
  assert.equal(cgiCapacity(10), 10);
  assert.equal(cgiCapacity(0), 0);
  assert.equal(cgiCapacity(-3), 0);
  assert.equal(cgiConcurrency(10), 10, '동시 실행 수는 고정값이 아니라 온라인 대수다');
  assert.equal(cgiConcurrency(6), 6);
  assert.equal(cgiConcurrency(0), 0);
  assert.equal(cgiAllowance(6, 3), 3, '6 − 3 = 3');
  assert.equal(cgiAllowance(4, 3), 1, '4 − 3 = 1');
  assert.equal(cgiAllowance(4, 7), 0);
  assert.equal(cgiAllowance(4, 8), 0);
  assert.equal(cgiAllowance(0, 0), 0);
  const jobs = [
    { status: 'queued', labels: CGI_JOB_LABELS },
    { status: 'in_progress', labels: CGI_JOB_LABELS },
    { status: 'completed', labels: CGI_JOB_LABELS },
    { status: 'queued', labels: ['ubuntu-latest'] },
    { status: 'queued', labels: ['self-hosted', 'Linux', 'X64'] }
  ];
  assert.equal(countCGIBacklog(jobs), 2, 'cgi 라벨이 붙은 돌거나 기다리는 잡만');
  assert.throws(() => countCGIBacklog({}), /잡 응답 오류/);
});
test('토큰 없거나 변수 0이면 API를 부르지 않고 GitHub만 고른다', async () => {
  const unexpected = async () => {throw new Error('API를 불러서는 안 됩니다')};
  const withoutToken=await pickRunners({...env,RUNNER_PICKER_TOKEN:''}, unexpected);
  const switchedOff=await pickRunners({...env,USE_CGI_RUNNER:'0'}, unexpected);
  assert.equal(withoutToken.chosen.length,0);
  assert.equal(switchedOff.chosen.length,0);
  assert.match(withoutToken.reason,/토큰/);
  assert.match(switchedOff.reason,/꺼짐/);
});
test('포크 PR 또는 비PR 실행이면 GitHub를 사용한다', async () => {
  const unexpected = async () => {throw new Error('API를 불러서는 안 됩니다')};
  for(const changes of [
    {HEAD_REPO:'another/fork'},
    {GITHUB_EVENT_NAME:'workflow_dispatch'},
    {GITHUB_EVENT_NAME:'schedule'},
    {GITHUB_EVENT_NAME:'push'}
  ]) {
    const result=await pickRunners({...env,...changes},unexpected);
    assert.equal(result.chosen.length,0);
  }
});
test('조회 실패면 안전하게 전부 GitHub로 되돌린다', async () => {
  const unavailable = async () => ({ok:false,json:async()=>({})});
  const runsBroken = async (url) => {
    if (new URL(url).pathname.endsWith('/actions/runs')) return { ok: false, json: async () => ({}) };
    return screenApi({ online: 6 })(url);
  };
  const jobsBroken = async (url) => {
    if (/\/actions\/runs\/\d+\/jobs$/.test(new URL(url).pathname)) return { ok: false, json: async () => ({}) };
    return screenApi({ online: 6, backlog: 2 })(url);
  };
  for(const fetcher of [unavailable, async()=>{throw Error('API 오류')},async()=>({ok:true,json:async()=>({other:[]})}), runsBroken, jobsBroken]){
    const result=await pickRunners(env,fetcher);
    assert.equal(result.chosen.length,0);
    assert.match(result.reason,/실행기 조회 실패/);
  }
});
test('실행 목록이 상한에 닿아도 그때까지 센 잡으로 몫을 계산한다', async () => {
  // 실행 200개가 줄을 섰다고 가짜 응답을 만든다 — 조회는 멈추지만 세었던 잡으로 CGI 몫을 남긴다.
  const many = Array.from({ length: 200 }, (_, i) => ({ id: 7000 + i, status: 'queued' }));
  const fake = async (url) => {
    const u = new URL(url);
    if (u.pathname.endsWith('/actions/runners')) return { ok: true, json: async () => ({ total_count: 6, runners: cgiRunners(6) }) };
    if (u.pathname.endsWith('/actions/runs')) return { ok: true, json: async () => ({ workflow_runs: many }) };
    if (/\/actions\/runs\/\d+\/jobs$/.test(u.pathname)) {
      const runId = Number(u.pathname.match(/\/actions\/runs\/(\d+)\/jobs$/)[1]);
      const labels = runId < 7010 ? CGI_JOB_LABELS : ['ubuntu-latest'];
      return { ok: true, json: async () => ({ jobs: [{ id: 1, status: 'queued', labels }] }) };
    }
    return { ok: false, json: async () => ({}) };
  };
  const plan = await pickRunners(env, fake);
  assert.notEqual(plan.reason, '실행기 조회 실패', '무조건 GitHub로 돌리지 않는다');
  assert.equal(plan.backlog, 10, '여기까지 센 CGI 잡 10개');
  assert.equal(plan.capacity, 6);
  // #2192: 여기까지 센 GitHub 대기 잡 190개라 기다림이 길다 — CGI 대기(619초)가 닿을 때까지 몫을 늘린다(늘린 몫 42).
  assert.equal(plan.githubBacklog, 190);
  assert.equal(plan.extra, 42, 'floor(3274 × 6 ÷ 371) − 10 = 42');
  assert.equal(plan.allowance, 42, '기존 몫 0(온라인 6 − 걸린 10) + 늘린 몫 42');
});
test('비어있는 화면 잡 목록에서도 API를 조회하지 않는다',async()=>{
  let called=false;
  const result=await pickRunners({...env,SCREEN_CHANGED:'false',SCREEN_JOBS:'none'},async()=>{
    called=true;throw Error('should not call');
  });
  assert.equal(called,false);
  assert.deepEqual(result.ordered,[]);
  assert.equal(result.chosen.length,0);
});
test('출력은 잡별로 26개이고 비밀 문자열을 포함하지 않는다',async()=>{
  const result=await pickRunners(env,screenApi({ online: 2, backlog: 0 }));
  const output=githubOutputs(result);
  assert.match(output,/screen_common_c=\["self-hosted","Linux","X64","cgi"\]/);
  assert.match(output,/screen_map_a=\["ubuntu-latest"\]/);
  assert.equal(output.split('\n').filter(x=>/^screen_.*=/.test(x)).length,26);
  assert.doesNotMatch(output,/시험용-가짜값/);
  const summary = githubSummary(result);
  assert.doesNotMatch(summary,/시험용-가짜값/);
  assert.match(summary,/CGI 몫 \/ 이번 실행 CGI 배정 수 \/ GitHub 배정 수: 2 \/ \d+ \/ \d+/, '요약에 몫·CGI 배정·GitHub 배정 수가 있다');
});

// ---- check 잡(ci.yml)의 실행기 고르기 ----
const checkEnv = { USE_CGI_RUNNER: '1', GITHUB_EVENT_NAME: 'pull_request', GITHUB_REPOSITORY: 'padiem-ai/lovetree-4.0',
  HEAD_REPO: 'padiem-ai/lovetree-4.0', RUNNER_PICKER_TOKEN: '시험용-가짜값' };
const HOSTED = ['ubuntu-latest'], CGI = ['self-hosted', 'Linux', 'X64', 'cgi'];
const noCall = async () => { throw new Error('API를 불러서는 안 됩니다'); };

test('check 실행기: 변수가 1 이 아니면 조회 없이 GitHub 실행기다', async () => {
  for (const USE_CGI_RUNNER of ['0', '', undefined, 'true', '2']) {
    const plan = await pickCheckRunner({ ...checkEnv, USE_CGI_RUNNER }, noCall);
    assert.deepEqual(plan.labels, HOSTED, String(USE_CGI_RUNNER));
    assert.match(plan.reason, /꺼짐/);
  }
});
test('check 실행기: 토큰이 없으면 조회 없이 GitHub 실행기다', async () => {
  for (const RUNNER_PICKER_TOKEN of ['', undefined]) {
    const plan = await pickCheckRunner({ ...checkEnv, RUNNER_PICKER_TOKEN }, noCall);
    assert.deepEqual(plan.labels, HOSTED);
    assert.match(plan.reason, /토큰/);
  }
});
test('check 실행기: 포크 PR 과 고르지 않은 사건은 조회 없이 GitHub 실행기다', async () => {
  for (const changes of [{ HEAD_REPO: 'another/fork' }, { HEAD_REPO: '' }, { GITHUB_EVENT_NAME: 'schedule' }, { GITHUB_EVENT_NAME: 'pull_request_target' }, { GITHUB_EVENT_NAME: 'workflow_run' }, { GITHUB_REPOSITORY: 'not a repository' }]) {
    const plan = await pickCheckRunner({ ...checkEnv, ...changes }, noCall);
    assert.deepEqual(plan.labels, HOSTED, JSON.stringify(changes));
    assert.match(plan.reason, /같은 저장소 PR 아님/);
  }
});
test('check 실행기: CGI 몫에 자리가 있으면 화면 잡과 같은 몫으로 CGI를 쓴다', async () => {
  for (const changes of [{}, { GITHUB_EVENT_NAME: 'push', HEAD_REPO: '' }, { GITHUB_EVENT_NAME: 'workflow_dispatch', HEAD_REPO: '' }]) {
    const plan = await pickCheckRunner({ ...checkEnv, ...changes }, screenApi({ online: 6, backlog: 0 }));
    assert.deepEqual(plan.labels, CGI, JSON.stringify(changes));
    assert.equal(plan.available, 6);
    assert.equal(plan.capacity, 6);
    assert.equal(plan.allowance, 6);
    assert.equal(plan.reason, 'CGI 몫 배정');
  }
});
test('check 실행기: 온라인 6대에 걸린 잡 5이면 남은 몫 1개로 CGI, 6이면 GitHub다', async () => {
  const room = await pickCheckRunner(checkEnv, screenApi({ online: 6, backlog: 5 }));
  assert.deepEqual(room.labels, CGI);
  assert.equal(room.allowance, 1);
  const full = await pickCheckRunner(checkEnv, screenApi({ online: 6, backlog: 6 }));
  assert.deepEqual(full.labels, HOSTED);
  assert.equal(full.allowance, 0);
  assert.equal(full.reason, 'CGI 몫 꽉 참');
});
test('check 실행기: 오프라인이면 GitHub, 바쁜 대수는 온라인으로 세고 걸린 잡으로 몫을 뺀다', async () => {
  const offline = await pickCheckRunner(checkEnv, screenApi({ online: 0, offline: 4 }));
  assert.deepEqual(offline.labels, HOSTED);
  assert.equal(offline.available, 0);
  const busy = await pickCheckRunner(checkEnv, screenApi({ online: 4, busy: 4, backlog: 3 }));
  assert.deepEqual(busy.labels, CGI, '바쁜 대수도 온라인이고, 걸린 잡 3개를 뺀 몫 1이 남았다');
  assert.equal(busy.available, 4);
  assert.equal(busy.allowance, 1);
});
test('check 실행기: 조회가 실패하면 GitHub 실행기다', async () => {
  const pages = Array.from({ length: 100 }, (_, i) => ({ name: 'CGI-LOVETREE-CI' + i, status: 'online', busy: false }));
  const neverEnds = async () => ({ ok: true, json: async () => ({ total_count: 100000, runners: pages }) });
  for (const [label, fetcher] of [['응답 오류', async () => ({ ok: false, json: async () => ({}) })], ['예외', async () => { throw Error('API 오류'); }],
    ['본문 이상', async () => ({ ok: true, json: async () => ({ other: [] }) })], ['본문 없음', async () => ({ ok: true, json: async () => null })],
    ['끝나지 않는 쪽 매기기', neverEnds]]) {
    const plan = await pickCheckRunner(checkEnv, fetcher);
    assert.deepEqual(plan.labels, HOSTED, label);
    assert.equal(plan.available, 0, label);
    assert.match(plan.reason, /조회 실패/, label);
  }
});
test('check 실행기: 화면 잡 배정과 같은 조회·같은 계산을 쓴다(두 벌 아님)', async () => {
  const fetcher = screenApi({ online: 6, backlog: 2 });
  const screen = await pickRunners(env, fetcher);
  const check = await pickCheckRunner(checkEnv, fetcher);
  assert.equal(screen.capacity, 6);
  assert.equal(check.capacity, 6, '같은 용량 계산');
  assert.equal(screen.backlog, 2);
  assert.equal(check.backlog, 2, '같은 걸린 잡 수');
  assert.equal(screen.allowance, 4);
  assert.equal(check.allowance, 4, '같은 몫 계산');
  const source = readFileSync(new URL('../tools/ci/pick-runners.mjs', import.meta.url), 'utf8');
  assert.equal((source.match(/async function fetchBacklogs/g) || []).length, 1);
  assert.equal((source.match(/async function fetchRunnerCounts/g) || []).length, 1);
  assert.equal((source.match(/function cgiBlocked/g) || []).length, 1);
  assert.equal((source.match(/function cgiAllowance/g) || []).length, 1);
});
test('check 실행기: 출력은 한 줄짜리 실행기 이름 목록이고 비밀 문자열을 담지 않는다', async () => {
  for (const [backlog, expected] of [[0, CGI], [12, HOSTED]]) {
    const plan = await pickCheckRunner(checkEnv, screenApi({ online: 6, backlog }));
    const output = checkOutputs(plan);
    const labels = output.split('\n').find(line => line.startsWith('labels='));
    assert.deepEqual(JSON.parse(labels.slice('labels='.length)), expected);
    assert.equal(output.split('\n').filter(line => line.startsWith('labels=')).length, 1);
    assert.doesNotMatch(output + checkSummary(plan), /시험용-가짜값/);
    assert.match(checkSummary(plan), /CGI 몫 \/ 이번 실행 CGI 배정 수 \/ GitHub 배정 수:/);
  }
});

// ---- #2192: 두 줄의 기다림으로 CGI 몫을 늘릴지 정한다(대기 수는 가짜로 준다) ----
test('#2192 GitHub가 한가하면 CGI 몫을 늘리지 않는다(가짜 대기 수)', () => {
  const githubAvg = meanSeconds(MEASURED_SECONDS), cgiAvg = meanSeconds(AVG_SECONDS);
  // 동시 실행 수는 고정값이 아니라 온라인 대수다 — 지금 대수 10대로 잰 값으로 본다.
  const plan = compareQueues({ cgiBacklog: 10, githubBacklog: 1, cgiAvgSeconds: cgiAvg, githubAvgSeconds: githubAvg, cgiConcurrency: 10 });
  assert.ok(plan.cgiWait > plan.githubWait, 'CGI 대기 387초 > GitHub 대기 18초');
  assert.equal(plan.extra, 0, 'CGI가 더 바쁘면 몫을 늘리지 않는다');
  assert.equal(plan.cgiConcurrency, 10);
  // 대수를 안 넘기면 늘린 몫은 없다(읽지 못한 실행은 GitHub에 남긴다).
  assert.equal(compareQueues({ cgiBacklog: 0, githubBacklog: 400, cgiAvgSeconds: cgiAvg, githubAvgSeconds: githubAvg }).extra, 0, '동시 실행 수가 없으면 늘리지 않는다');
});

test('#2192 GitHub가 붐비면 CGI 대기 시간이 닿을 때까지 몫을 늘린다(가짜 대기 수)', () => {
  const githubAvg = meanSeconds(MEASURED_SECONDS), cgiAvg = meanSeconds(AVG_SECONDS);
  const plan = compareQueues({ cgiBacklog: 0, githubBacklog: 200, cgiAvgSeconds: cgiAvg, githubAvgSeconds: githubAvg, cgiConcurrency: 10 });
  const githubWait = 200 / 20 * githubAvg;
  assert.ok(plan.githubWait > 0 && plan.cgiWait < plan.githubWait);
  assert.equal(Math.round(plan.githubWait), Math.round(githubWait), '기다림은 대기 수 ÷ 동시 × 평균이다');
  assert.equal(plan.extra, Math.floor(githubWait * 10 / cgiAvg), 'CGI 대기 시간이 GitHub 대기 시간에 닿을 때까지의 잡 수');
});

test('#2192 둘 다 붐비면 짧은 쪽 기준으로 정하고 요약에 계산을 남긴다(가짜 대기 수)', async () => {
  const githubAvg = meanSeconds(MEASURED_SECONDS), cgiAvg = meanSeconds(AVG_SECONDS);
  // 아래 통합 실행은 온라인 6대라 동시 실행 수도 6이다.
  const plan = compareQueues({ cgiBacklog: 60, githubBacklog: 400, cgiAvgSeconds: cgiAvg, githubAvgSeconds: githubAvg, cgiConcurrency: 6 });
  assert.ok(plan.githubWait > plan.cgiWait, '둘 다 붐비어도 이 경우는 CGI 대기가 짧다');
  assert.equal(plan.extra, Math.floor(plan.githubWait * 6 / cgiAvg) - 60);
  const result = await pickRunners(env, screenApi({ online: 6, backlog: 60, githubBacklog: 400 }));
  const summary = githubSummary(result);
  assert.match(summary, /기다림 비교: GitHub 대기 잡 400개 ÷ 동시 약 20 × 최근 잡 평균 345초 = 약 6897초/, '판정 값과 계산 결과를 요약에 남긴다');
  assert.match(summary, /CGI 대기 잡 60개 ÷ 6 × CGI 평균 371초 = 약 3709초/);
  // #2193: 늘린 몫 54가 실제로 붙는다(기존 몫 0 + 늘린 몫 54). 다만 그 몫은 시간 민감 잡에 주지 않으므로
  // 이번 실행 CGI는 시간 민감 잡 5개를 뺀 21개다(#2794: 화면 잡 21개 → #2817: 25개 → 지도 도구 줄 잡을 나눠 26개).
  assert.equal(result.extra, 51, '기존 몫 0 + 늘린 몫 51');
  assert.equal(result.allowance, 51);
  assert.equal(result.chosen.length, 21, '시간 민감 잡 5개는 늘린 몫에서 빠진다');
  assert.ok(!result.chosen.includes('screen-moments'));
  assert.match(summary, /CGI 몫을 51개 늘린다/);
});

// ---- #2193: 늘린 CGI 몫은 시간 민감 잡에 주지 않고, 한 실행이 CGI에 보내는 화면 잡은 온라인 실행기 수까지만 ----
test('#2193 늘린 몫은 시간 민감 잡에 주지 않는다', () => {
  // 기본 몫 2는 긴 잡 순서(common-c 479초 → common-a 478초)를 채운다 — 둘 다 시간 민감이 아니다.
  const plan = assignRunners('screen-common-c,screen-common-a,screen-shell-extra,screen-moments', 6, [], 4);
  assert.deepEqual(plan.ordered, ['screen-common-c', 'screen-common-a', 'screen-shell-extra', 'screen-moments']);
  assert.deepEqual(plan.chosen, ['screen-common-c', 'screen-common-a', 'screen-shell-extra'], '늘린 몫은 시간 민감 잡(순간 보기)을 건너뛰고 셸 나머지를 채운다');
  assert.deepEqual(plan.timingKept, ['screen-moments']);
});
test('#2193 GitHub 대기가 길면 늘린 몫이 실제로 붙고 그 몫에 시간 민감 잡이 없다', async () => {
  const result = await pickRunners(env, screenApi({ online: 6, backlog: 0, githubBacklog: 400 }));
  assert.ok(result.extra > 0, 'GitHub 대기가 길어 늘릴 계산이 섰다');
  assert.equal(result.allowance, 6 + result.extra, '기본 몫 6(온라인 6대) + 늘린 몫이 실제로 붙는다');
  // 기본 몫 6(가장 긴 잡 순서: 첫 화면 자세히·common-c·common-a·첫 화면·보드 둘째·첫 화면 후속) 다음(늘린 몫)에는 시간 민감 잡을 넣지 않는다.
  // 기본 몫에 이미 든 시간 민감 잡(첫 화면)은 그대로 두고, 남은 시간 민감 넷은 GitHub에 남는다.
  // #2817: 화면 잡 25개 — 시간 민감이 아닌 20개 + 기본 몫의 시간 민감 1개. 지도 도구 줄 잡을 나눠 26개 — 21개 + 1개.
  assert.equal(result.chosen.length, 22, '시간 민감이 아닌 21개 + 기본 몫의 시간 민감 1개');
  assert.deepEqual(result.labels['screen-moments'], ['ubuntu-latest'], '화면 몫 밖 시간 민감 잡은 GitHub');
  assert.match(githubSummary(result), /시간 민감이라 GitHub에 남긴 잡: screen-reload-b, screen-common-e, screen-book, screen-moments/);
});
test('#2193 온라인 수를 못 읽으면 늘린 몫은 0이고 요약에 그 이유를 적는다', async () => {
  const unavailable = async () => ({ ok: false, json: async () => ({}) });
  const plan = await pickRunners(env, unavailable);
  assert.equal(plan.reason, '실행기 조회 실패');
  assert.equal(plan.available, 0);
  assert.equal(plan.extra, 0, '늘린 몫 0');
  assert.equal(plan.allowance, 0, '안전하게 모두 GitHub');
  assert.deepEqual(plan.chosen, []);
  assert.match(githubSummary(plan), /온라인 CGI 실행기 수를 읽지 못해 CGI 몫을 늘리지 않는다/);
});
test('#2193 시간 민감 잡 목록은 화면 잡 이름이고 CGI 제외 목록과 다른 규칙이다', () => {
  assert.equal(TIME_SENSITIVE_JOBS.length > 0, true);
  assert.equal(new Set(TIME_SENSITIVE_JOBS).size, TIME_SENSITIVE_JOBS.length, '겹치지 않는다');
  for (const job of TIME_SENSITIVE_JOBS) assert.ok(JOBS.includes(job), job + ' — 화면 잡 목록에 있다');
  for (const job of TIME_SENSITIVE_JOBS) assert.equal(CGI_EXCLUDED_JOBS.includes(job), false, job + ' — 제외 목록이 아니라 늘린 몫에서만 뺀다');
});
