import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assignRunners, activeJobs, freeCGIRunners, pickRunners, pickCheckRunner, checkOutputs, checkSummary, CHECK_MIN_FREE,
  githubOutputs, githubSummary, AVG_SECONDS, MEASURED_SECONDS, JOBS, CGI_EXCLUDED_JOBS, CGI_MAX_PER_RUN,
  cgiAllowance, cgiCapacity, countCGIBacklog, onlineCGIRunners } from '../tools/ci/pick-runners.mjs';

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

// #1924: 화면 잡 배정은 온라인 CGI 대수와 'CGI 에 걸린 화면 잡 수'를 함께 본다.
// 실행기 API(대수)와 실행·잡 API(걸린 일)를 모두 흉내 내는 가짜 서버다.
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
test('#1924 CGI 배정은 실측 평균이 긴 잡부터 둘까지이고, CGI에서 확인하지 않은 잡은 가지 않는다', async () => {
  // CGI 컴에는 작업 창이 함께 돌아 한 실행에 둘까지만 올린다.
  assert.equal(CGI_MAX_PER_RUN, 2, 'CGI 동시 배정 상한은 둘');
  const four = await pickRunners(env, screenApi({ online: 4 }));
  assert.deepEqual(four.chosen, ['screen-common-c', 'screen-common-a'], '실측 평균 479·478초 두 잡이 첫 두 자리를 받는다');
  const many = await pickRunners(env, screenApi({ online: 17 }));
  assert.equal(many.chosen.length, CGI_MAX_PER_RUN, '온라인 대수가 많아도 CGI로 가는 화면 잡은 둘뿐');
  for (const job of CGI_EXCLUDED_JOBS) {
    assert.equal(many.chosen.includes(job), false, job + ' CGI 배정 금지');
    assert.deepEqual(many.labels[job], ['ubuntu-latest']);
  }
});
test('#1924 온라인 6대·모두 바쁨·CGI 대기 3이면 CGI 2개를 보낸다', async () => {
  const plan = await pickRunners(env, screenApi({ online: 6, busy: 6, backlog: 3 }));
  assert.equal(plan.available, 6, '바쁜 대수도 온라인으로 센다');
  assert.equal(plan.capacity, 12, '6대 × 2');
  assert.equal(plan.backlog, 3);
  assert.deepEqual(plan.chosen, ['screen-common-c', 'screen-common-a']);
});
test('#1924 CGI 일이 12개면 남은 칸이 없어 0개다', async () => {
  const plan = await pickRunners(env, screenApi({ online: 6, backlog: 12 }));
  assert.equal(plan.allowance, 0);
  assert.deepEqual(plan.chosen, []);
  assert.equal(plan.reason, 'CGI 일감 꽉 참');
});
test('#1924 온라인 4대·CGI 일 7이면 남은 칸 1개만 보낸다', async () => {
  const plan = await pickRunners(env, screenApi({ online: 4, backlog: 7 }));
  assert.equal(plan.capacity, 8);
  assert.equal(plan.allowance, 1);
  assert.deepEqual(plan.chosen, ['screen-common-c'], '가장 긴 잡 하나만');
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
test('선택한 잡 가운데 실측 평균이 긴 순서 2개만 배정한다', async () => {
  const settings = {...env, SCREEN_JOBS:'screen-home,screen-board,screen-map-a,screen-shelf'};
  const result=await pickRunners(settings, screenApi({ online: 4, backlog: 0 }));
  // '첫 화면'은 실측 평균이 가장 길지만 CGI 제외 목록이라 다음 두 잡(454·245초)이 간다.
  assert.deepEqual(result.ordered, ['screen-home','screen-board','screen-shelf','screen-map-a']);
  assert.deepEqual(result.chosen, ['screen-board','screen-shelf']);
  assert.deepEqual(result.labels['screen-board'], ['self-hosted','Linux','X64','cgi']);
  assert.deepEqual(result.labels['screen-home'], ['ubuntu-latest'], 'CGI에서 실패했던 잡은 빈자리가 있어도 GitHub');
  assert.deepEqual(result.labels['screen-common-a'], ['ubuntu-latest']);
});
test('#1924 바뀐 배정: 예전 순서의 map-a 대신 실측이 긴 공통 C·공통 A가 간다', async () => {
  const plan = await pickRunners(env, screenApi({ online: 4, backlog: 0 }));
  assert.deepEqual(plan.chosen, ['screen-common-c','screen-common-a'], '479·478초 두 잡이 CGI 자리를 받는다');
  assert.equal(plan.chosen.includes('screen-map-a'), false, '실측 232초짜리 짧은 잡은 자리를 비켜 준다');
  assert.deepEqual(plan.labels['screen-map-a'], ['ubuntu-latest']);
});
test('온라인 대수가 넷이어도 동시 배정 상한 둘까지만 CGI로 배정한다', async () => {
  const result=await pickRunners(env, screenApi({ online: 4 }));
  assert.deepEqual(result.chosen, ['screen-common-c','screen-common-a']);
  assert.equal(result.slots, 2, '온라인 넷이어도 CGI에 올리는 잡은 둘');
  assert.equal(result.available, 4, '온라인 대수는 그대로 알린다');
  assert.equal(result.ordered.length, 17);
});
test('온라인 CGI 가 17대여도 제외 목록(책·첫 화면)은 항상 GitHub에서 실행한다', async () => {
  assert.deepEqual(CGI_EXCLUDED_JOBS.slice(0, 2), ['screen-book','screen-book-screen']);
  const result = await pickRunners(env, screenApi({ online: 17 }));
  assert.equal(result.available, 17);
  assert.equal(result.capacity, 34);
  assert.equal(result.chosen.length, CGI_MAX_PER_RUN, '빈자리가 많아도 동시 배정은 둘');
  for(const job of CGI_EXCLUDED_JOBS) {
    assert.equal(result.ordered.includes(job), true, job+' 시험은 빠지지 않는다');
    assert.equal(result.chosen.includes(job), false, job+' CGI 배정 금지');
    assert.deepEqual(result.labels[job], ['ubuntu-latest']);
  }
  for(const job of JOBS.filter(j=>!result.chosen.includes(j)))
    assert.deepEqual(result.labels[job],['ubuntu-latest']);
});

test('대기 중 또는 오프라인 실행기는 빈자리로 계산하지 않는다', () => {
  assert.equal(freeCGIRunners({runners:runners(2)}),2);
  assert.throws(()=>freeCGIRunners({message:'error'}),/응답 오류/);
});
test('#1924 온라인 대수는 바쁜 대수도 세고, 일감 양은 온라인 × 2 에서 걸린 잡을 뺀다', () => {
  assert.equal(onlineCGIRunners({runners:runners(2)}), 3, '바쁜 CI9 도 온라인');
  assert.equal(cgiCapacity(6), 12);
  assert.equal(cgiCapacity(0), 0);
  assert.equal(cgiCapacity(-3), 0);
  assert.equal(cgiAllowance(6, 3), 2, '상한 둘' );
  assert.equal(cgiAllowance(4, 7), 1, '남은 칸 하나');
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
    // #1925: main push 전체 실행도 GitHub 실행기에서 돈다.
    {GITHUB_EVENT_NAME:'push'}
  ]) {
    const result=await pickRunners({...env,...changes},unexpected);
    assert.equal(result.chosen.length,0);
  }
});
test('API 오류 및 불완전한 API 응답이면 안전하게 GitHub로 되돌린다', async () => {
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
  assert.doesNotMatch(githubSummary(result),/시험용-가짜값/);
});

// ---- 2026-12-03: check 잡(ci.yml)의 우분투 실행기 고르기 ----
// 자체 실행기가 모두 꺼졌는데 check 잡이 변수만 보고 자체 실행기로 가서 한 시간 가까이 줄을 섰다.
// check 는 push·수동 실행에서도 자체 실행기를 쓸 수 있다(전과 같다). 화면 잡은 같은 저장소 PR 에서만이다.
const checkEnv = { USE_CGI_RUNNER: '1', GITHUB_EVENT_NAME: 'pull_request', GITHUB_REPOSITORY: 'padiem-ai/lovetree-4.0',
  HEAD_REPO: 'padiem-ai/lovetree-4.0', RUNNER_PICKER_TOKEN: '시험용-가짜값' };
const HOSTED = ['ubuntu-latest'], CGI = ['self-hosted', 'Linux', 'X64', 'cgi'];
const noCall = async () => { throw new Error('API를 불러서는 안 됩니다'); };
const countingFetcher = (runnerList, urls = []) => async (url) => { urls.push(url); return { ok: true, json: async () => ({ total_count: runnerList.length, runners: runnerList }) }; };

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
test('check 실행기: 같은 저장소 PR·main push·수동 실행은 빈자리가 있으면 자체 실행기다', async () => {
  for (const changes of [{}, { GITHUB_EVENT_NAME: 'push', HEAD_REPO: '' }, { GITHUB_EVENT_NAME: 'workflow_dispatch', HEAD_REPO: '' }]) {
    const plan = await pickCheckRunner({ ...checkEnv, ...changes }, response(runners(4)));
    assert.deepEqual(plan.labels, CGI, JSON.stringify(changes));
    assert.equal(plan.available, 4);
    assert.equal(plan.reason, 'CGI 빈자리 배정');
  }
});
test('check 실행기: 빈자리가 0 이면 GitHub, 1 이면 화면 잡 몫으로 남겨 GitHub, ' + CHECK_MIN_FREE + ' 이상이면 자체 실행기다', async () => {
  assert.equal(CHECK_MIN_FREE, 2, '자리 하나는 화면 잡 몫이다');
  const zero = await pickCheckRunner(checkEnv, response(runners(0)));
  assert.deepEqual(zero.labels, HOSTED); assert.equal(zero.available, 0); assert.match(zero.reason, /빈자리 없음/);
  const one = await pickCheckRunner(checkEnv, response(runners(1)));
  assert.deepEqual(one.labels, HOSTED); assert.equal(one.available, 1); assert.match(one.reason, /화면 잡 몫/);
  const two = await pickCheckRunner(checkEnv, response(runners(2)));
  assert.deepEqual(two.labels, CGI); assert.equal(two.available, 2);
});
test('check 실행기: 자체 실행기가 모두 꺼져 있거나 바쁘면 빈자리로 세지 않고 GitHub 실행기다(2026-12-03)', async () => {
  const allOffline = ['CGI-LOVETREE-CI1', 'CGI-LOVETREE-CI2', 'CGI-LOVETREE-CI3', 'CGI-LOVETREE-CI4'].map(name => ({ name, status: 'offline', busy: false }));
  const allBusy = allOffline.map(r => ({ ...r, status: 'online', busy: true }));
  const offlineBusy = allOffline.map(r => ({ ...r, busy: true }));
  const others = [{ name: 'unrelated-runner', status: 'online', busy: false }];
  for (const [label, list] of [['모두 꺼짐', allOffline], ['모두 바쁨', allBusy], ['꺼짐이면서 바쁨', offlineBusy], ['다른 실행기만 온라인', others], ['목록이 비어 있음', []]]) {
    const plan = await pickCheckRunner(checkEnv, response(list));
    assert.deepEqual(plan.labels, HOSTED, label);
    assert.equal(plan.available, 0, label);
  }
});
test('check 실행기: 조회가 실패하거나 온전히 끝나지 않으면 GitHub 실행기다', async () => {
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
  const fixture = runners(3);
  const screenUrls = [], checkUrls = [];
  const screen = await pickRunners(env, async url => { screenUrls.push(url); return screenApi({ online: 6 })(url); });
  const check = await pickCheckRunner(checkEnv, countingFetcher(fixture, checkUrls));
  const runnerCalls = urls => urls.filter(url => url.includes('/actions/runners'));
  assert.deepEqual(runnerCalls(checkUrls), runnerCalls(screenUrls), '실행기 목록은 같은 주소를 같은 쪽 매기기로 조회한다');
  assert.equal(check.available, 3, 'check 는 놀고 있는 대수');
  assert.equal(screen.available, 6, '화면 배정은 바쁜 대수도 센 온라인 대수');
  const source = readFileSync(new URL('../tools/ci/pick-runners.mjs', import.meta.url), 'utf8');
  assert.equal((source.match(/function freeCGIRunners/g) || []).length, 1);
  assert.equal((source.match(/async function fetchFreeRunners/g) || []).length, 1);
  assert.equal((source.match(/function cgiBlocked/g) || []).length, 1);
});
test('check 실행기: 출력은 한 줄짜리 실행기 이름 목록이고 비밀 문자열을 담지 않는다', async () => {
  for (const [list, expected] of [[runners(4), CGI], [runners(0), HOSTED]]) {
    const plan = await pickCheckRunner(checkEnv, response(list));
    const output = checkOutputs(plan);
    const labels = output.split('\n').find(line => line.startsWith('labels='));
    assert.deepEqual(JSON.parse(labels.slice('labels='.length)), expected);
    assert.equal(output.split('\n').filter(line => line.startsWith('labels=')).length, 1);
    assert.doesNotMatch(output + checkSummary(plan), /시험용-가짜값/);
  }
});
