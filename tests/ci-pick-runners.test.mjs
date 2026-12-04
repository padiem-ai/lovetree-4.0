import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assignRunners, activeJobs, onlineCGIRunners, pickRunners, pickCheckRunner, checkOutputs, checkSummary,
  githubOutputs, githubSummary, AVG_SECONDS, MEASURED_SECONDS, JOBS, CGI_EXCLUDED_JOBS,
  cgiAllowance, cgiCapacity, countCGIBacklog } from '../tools/ci/pick-runners.mjs';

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
const screenApi = ({ online = 6, busy = 0, offline = 0, backlog = 0 } = {}) => {
  const runnerList = cgiRunners(online, { busy, offline });
  const runs = backlog ? [{ id: QUEUED_RUN, status: 'queued' }] : [];
  const jobs = backlog
    ? [...Array.from({ length: backlog }, (_, i) => ({ id: i + 1, status: 'queued', labels: CGI_JOB_LABELS })),
       { id: 900, status: 'queued', labels: ['ubuntu-latest'] }]
    : [];
  return async (url) => {
    const u = new URL(url);
    const json = body => ({ ok: true, json: async () => body });
    if (u.pathname.endsWith('/actions/runners')) return json({ total_count: runnerList.length, runners: runnerList });
    if (u.pathname.endsWith('/actions/runs')) return json({ total_count: runs.length, workflow_runs: runs });
    const match = u.pathname.match(/\/actions\/runs\/(\d+)\/jobs$/);
    if (match) return json({ total_count: jobs.length, jobs: match[1] === String(QUEUED_RUN) ? jobs : [] });
    return { ok: false, json: async () => ({}) };
  };
};
const secondsOf = job => MEASURED_SECONDS[job] ?? AVG_SECONDS[job] ?? 0;
const orderedJobs = (selection = 'all') => activeJobs(selection).sort((a, b) => secondsOf(b) - secondsOf(a) || a.localeCompare(b));
const eligible = (selection = 'all') => orderedJobs(selection).filter(job => !CGI_EXCLUDED_JOBS.includes(job));
const expectedCGI = (selection, allowance) => eligible(selection).slice(0, Math.max(0, allowance));

test('잡 목록 및 평균 정렬 기준은 17개 화면 잡이다', () => {
  assert.equal(JOBS.length, 17);
  assert.deepEqual([...activeJobs('all')].sort(), [...JOBS].sort());
  assert.deepEqual(activeJobs('none'), []);
  assert.throws(() => activeJobs('screen-unknown'), /알 수 없는/);
  assert.ok(AVG_SECONDS['screen-map-a'] > AVG_SECONDS['screen-home']);
});
test('#1925 가장 긴 화면 잡의 평균은 9분 아래다 — 넘으면 잡을 나누거나 시험을 옮긴다', () => {
  const longest = Object.entries(MEASURED_SECONDS).sort((a, b) => b[1] - a[1])[0];
  assert.ok(longest[1] < 540, longest[0] + ' 평균 ' + longest[1] + '초');
  assert.deepEqual(Object.keys(MEASURED_SECONDS).sort(), [...JOBS].sort(), '잰 평균은 화면 잡 전부에 있다');
  for (const job of ['screen-moments', 'screen-common-c', 'screen-common-d'])
    assert.ok(JOBS.includes(job), job + ' — 나눈 잡도 실행기 배정 목록에 있다');
});

test('#1924 실행마다 정해진 동시 배정 상한이 없다 — CGI 몫 전체를 채운다', async () => {
  const source = readFileSync(new URL('../tools/ci/pick-runners.mjs', import.meta.url), 'utf8');
  assert.equal(source.includes('CGI_MAX_PER_RUN'), false, '실행당 상한 상수를 없앴다');
  assert.equal(source.includes('CHECK_MIN_FREE'), false, 'check 의 남겨 둔 자리 규칙을 없앴다');
  const plan = await pickRunners(env, screenApi({ online: 6, backlog: 0 }));
  assert.equal(plan.capacity, 12);
  assert.equal(plan.allowance, 12);
  assert.equal(plan.chosen.length, Math.min(12, eligible().length), '12개까지 CGI로 간다');
  assert.deepEqual(plan.chosen, expectedCGI('all', 12), '긴 잡부터CGI 몫을 채운다');
});
test('#1924 온라인 6대·걸린 잡 10 → CGI 2개', async () => {
  const plan = await pickRunners(env, screenApi({ online: 6, backlog: 10 }));
  assert.equal(plan.capacity, 12);
  assert.equal(plan.backlog, 10);
  assert.equal(plan.allowance, 2);
  assert.deepEqual(plan.chosen, expectedCGI('all', 2));
});
test('#1924 CGI 일이 12개면 몫이 없어 0개다', async () => {
  const plan = await pickRunners(env, screenApi({ online: 6, backlog: 12 }));
  assert.equal(plan.allowance, 0);
  assert.deepEqual(plan.chosen, []);
  assert.equal(plan.reason, 'CGI 일감 꽉 참');
});
test('#1924 온라인 4대·CGI 일 7이면 남은 몫 1개만 보낸다', async () => {
  const plan = await pickRunners(env, screenApi({ online: 4, backlog: 7 }));
  assert.equal(plan.capacity, 8);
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
  assert.deepEqual(result.chosen, expectedCGI(settings.SCREEN_JOBS, 8));
  assert.deepEqual(result.labels['screen-board'], ['self-hosted','Linux','X64','cgi']);
  assert.deepEqual(result.labels['screen-common-a'], ['ubuntu-latest'], '고르지 않은 잡은 GitHub');
  for (const job of CGI_EXCLUDED_JOBS)
    assert.deepEqual(result.labels[job], ['ubuntu-latest'], job + ' 제외 잡은 GitHub');
});
test('#1924 예전 상한과 달리 map-a 도 몫이 남으면 CGI로 간다', async () => {
  const plan = await pickRunners(env, screenApi({ online: 17, backlog: 0 }));
  assert.deepEqual(expectedCGI('all', 34), plan.chosen);
  for (const job of eligible()) assert.deepEqual(plan.labels[job], ['self-hosted','Linux','X64','cgi'], job);
  for (const job of CGI_EXCLUDED_JOBS) assert.deepEqual(plan.labels[job], ['ubuntu-latest'], job + ' 제외 잡은 GitHub');
});
test('제외 목록에 든 잡은 CGI 몫이 남아도 GitHub에서 실행한다', async () => {
  const result = await pickRunners(env, screenApi({ online: 17, backlog: 0 }));
  assert.equal(result.available, 17);
  assert.equal(result.capacity, 34);
  for(const job of CGI_EXCLUDED_JOBS) {
    assert.equal(result.ordered.includes(job), true, job+' 시험은 빠지지 않는다');
    assert.equal(result.chosen.includes(job), false, job+' CGI 배정 금지');
    assert.deepEqual(result.labels[job], ['ubuntu-latest']);
  }
  for(const job of JOBS.filter(j=>!result.chosen.includes(j)))
    assert.deepEqual(result.labels[job],['ubuntu-latest']);
});

test('온라인 대수는 바쁜 대수도 세고, 일감 양은 온라인 × 2 에서 걸린 잡을 뺀다', () => {
  assert.equal(onlineCGIRunners({runners:runners(2)}), 3, '바쁜 CI9 도 온라인');
  assert.throws(()=>onlineCGIRunners({message:'error'}),/응답 오류/);
  assert.equal(cgiCapacity(6), 12);
  assert.equal(cgiCapacity(0), 0);
  assert.equal(cgiCapacity(-3), 0);
  assert.equal(cgiAllowance(6, 3), 9, '12 − 3 = 9');
  assert.equal(cgiAllowance(4, 7), 1, '8 − 7 = 1');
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
  assert.equal(plan.capacity, 12);
  assert.equal(plan.allowance, 2, '몫은 센 잡 수로 계산했다(12 − 10 = 2)');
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
test('출력은 잡별로 17개이고 비밀 문자열을 포함하지 않는다',async()=>{
  const result=await pickRunners(env,screenApi({ online: 2, backlog: 0 }));
  const output=githubOutputs(result);
  assert.match(output,/screen_common_c=\["self-hosted","Linux","X64","cgi"\]/);
  assert.match(output,/screen_map_a=\["ubuntu-latest"\]/);
  assert.equal(output.split('\n').filter(x=>/^screen_.*=/.test(x)).length,17);
  assert.doesNotMatch(output,/시험용-가짜값/);
  const summary = githubSummary(result);
  assert.doesNotMatch(summary,/시험용-가짜값/);
  assert.match(summary,/CGI 몫 \/ 이번 실행 CGI 배정 수 \/ GitHub 배정 수: 4 \/ \d+ \/ \d+/, '요약에 몫·CGI 배정·GitHub 배정 수가 있다');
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
    assert.equal(plan.capacity, 12);
    assert.equal(plan.allowance, 12);
    assert.equal(plan.reason, 'CGI 몫 배정');
  }
});
test('check 실행기: 온라인 6대에 걸린 잡 11이면 남은 몫 1개로 CGI, 12면 GitHub다', async () => {
  const room = await pickCheckRunner(checkEnv, screenApi({ online: 6, backlog: 11 }));
  assert.deepEqual(room.labels, CGI);
  assert.equal(room.allowance, 1);
  const full = await pickCheckRunner(checkEnv, screenApi({ online: 6, backlog: 12 }));
  assert.deepEqual(full.labels, HOSTED);
  assert.equal(full.allowance, 0);
  assert.equal(full.reason, 'CGI 몫 꽉 참');
});
test('check 실행기: 오프라인이면 GitHub, 바쁜 대수는 온라인으로 세고 걸린 잡으로 몫을 뺀다', async () => {
  const offline = await pickCheckRunner(checkEnv, screenApi({ online: 0, offline: 4 }));
  assert.deepEqual(offline.labels, HOSTED);
  assert.equal(offline.available, 0);
  const busy = await pickCheckRunner(checkEnv, screenApi({ online: 4, busy: 4, backlog: 4 }));
  assert.deepEqual(busy.labels, CGI, '바쁜 대수도 온라인이고, 걸린 잡 4개를 뺀 몫 4가 남았다');
  assert.equal(busy.available, 4);
  assert.equal(busy.allowance, 4);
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
  assert.equal(screen.capacity, 12);
  assert.equal(check.capacity, 12, '같은 용량 계산');
  assert.equal(screen.backlog, 2);
  assert.equal(check.backlog, 2, '같은 걸린 잡 수');
  assert.equal(screen.allowance, 10);
  assert.equal(check.allowance, 10, '같은 몫 계산');
  const source = readFileSync(new URL('../tools/ci/pick-runners.mjs', import.meta.url), 'utf8');
  assert.equal((source.match(/async function fetchCGIBacklog/g) || []).length, 1);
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
