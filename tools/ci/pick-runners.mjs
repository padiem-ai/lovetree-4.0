import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

// CGI 빈자리를 어느 잡부터 줄지 정하는 값(초). 값이 큰 잡부터 받고, 같으면 잡 ID 순이다. 워크플로 실행 중에는 API로 다시 계산하지 않는다.
// #1924: 배정 순서는 요약에 남은 잡별 실측 평균(MEASURED_SECONDS)을 쓴다 — CGI 빈자리가 둘뿐일 때 짧은 잡이 자리를 차지하지 않게 한다.
// 이 값은 실측 평균이 없는 잡의 대체값으로만 남긴다.
// #1925: 다만 CGI에서 돌려 보지 않은 잡은 보내지 않는다(CGI_EXCLUDED_JOBS) — '첫 화면' 잡은 CGI에서 초점 시험이 실패했다(실행 46830579793).
// 새로 나눈 잡 셋(공통 C·D, 순간 보기)은 맨 뒤에 두고 CGI 배정에서도 뺀다(CGI_EXCLUDED_JOBS).
export const AVG_SECONDS = Object.freeze({
  'screen-map-a': 953,
  'screen-common-a': 845,
  'screen-board': 375,
  'screen-board-c': 385,
  'screen-book': 333,
  'screen-shell-extra': 384,
  'screen-shell-extra-b': 330,
  'screen-home': 459,
  'screen-home-detail': 492,
  'screen-book-screen': 288,
  'screen-board-b': 284,
  'screen-reload': 346,
  'screen-map-b': 325,
  'screen-map-c': 290,
  'screen-common-b': 288,
  'screen-home-followup': 246,
  'screen-shell': 228,
  // #2817: 긴 잡 넷을 시험 파일 단위로 나눠 새로 만든 둘째 잡 넷(단계 실측 5회 평균 + 준비).
  'screen-book-b': 309,
  'screen-reload-b': 368,
  'screen-shell-b': 220,
  'screen-common-e': 355,
  // #2794: 셸 잡에서 옮긴 도우미 시험들(2501 판 158초·2567 입구 39초·2794 문맥 40초·2613 추천 칸 17초·2626 순간 추가 정리)의 CI 단계 실측 합에 준비 시간을 더한 값.
  'screen-assist': 305,
  'screen-shelf': 164,
  // #1961: 공통 C는 CGI에서 통과했다(실행 47024824818) — 값은 실측 평균이다.
  'screen-common-c': 479,
  // #1961: 공통 D는 CGI에서 통과했다(실행 47026314187) — 값은 실측 평균이다.
  'screen-common-d': 318,
  // #1961: 순간 보기는 CGI에서 통과했다(실행 47028231310) — 값은 실측 평균이다.
  'screen-moments': 274
});
// 2026-12-02(#1925): 긴 잡 셋을 나눈 뒤 수동 전체 실행 세 차례(46826384556·46827673573·46828901712, GitHub 실행기)에서 잰 잡별 평균(초).
// 접근성 #514 시험(58초)을 D에서 C로 옮긴 것을 반영했다. 요약 표에 적고, 가장 긴 잡이 9분(540초)을 넘지 않는지 시험이 본다.
// 2026-12-12: 보드·첫 화면 잡을 나눈 뒤 이 가지의 첫 실행(48966637154)에서 잰 잡 소요다 — 보드 6분15초(375초),
// 보드 셋째 6분25초(385초), 첫 화면 10분57초(657초). 첫 화면 자세히 잡은 이 실행에서 빌드 준비가 없어 일찍 실패해
// 다음 실행 값을 기다린다(지금은 나머지 네 단계 실측 합 221초 + 준비 ≈ 237초). 나누기 전 실행 48956801528·48957047637의 단계 합과 같은 방향이다.
// 2026-12-12: 셸·설정·나머지 잡을 나눴다 — 실행 48965066649·48969721051의 단계별 실측 평균으로 기존 잡은
// 첫 단계(셸·설정·테마, 단계 평균 368초 + 준비 ≈ 384초)만 남기고 나머지 열 단계(약 298초 + 준비·빌드 ≈ 330초)는
// screen-shell-extra-b에서 돈다. 첫 화면 459초·첫 화면 자세히 443초(+ #2520 북마크 마무리 49초 → 492초)는 실행 48980228367의 실측이다.
// #2520: 북마크 마무리 시험 47초(48960128059)를 첫 화면 자세히 잡으로 옮겨 237초에 더했다.
// 지도 도구 줄 잡을 둘로 나눴다 — 나누기 전 잡은 통과한 34회 중앙값이 598초였다(단계: 도구 줄·책 이동 310초, 판 흐름 127초, 날아가며 보기 125초, 나머지와 준비 36초).
// 첫 단계만 남긴 screen-map-b는 310초 + 준비 ≈ 325초, 뒤 네 단계를 받은 screen-map-c는 약 275초 + 준비 ≈ 290초로 둔다.
export const MEASURED_SECONDS = Object.freeze({
  'screen-common-c': 479,
  'screen-common-a': 478,
  'screen-home': 459,
  'screen-board-c': 385,
  'screen-board': 375,
  'screen-board-b': 407,
  'screen-book': 333,
  'screen-book-b': 309,
  'screen-home-followup': 391,
  'screen-home-detail': 492,
  'screen-reload': 346,
  'screen-reload-b': 368,
  'screen-shell-extra': 384,
  'screen-shell-extra-b': 330,
  'screen-common-b': 288,
  'screen-common-e': 355,
  'screen-book-screen': 350,
  'screen-common-d': 318,
  'screen-shell': 228,
  'screen-shell-b': 220,
  'screen-assist': 305,
  'screen-moments': 274,
  'screen-map-b': 325,
  'screen-map-c': 290,
  'screen-shelf': 245,
  'screen-map-a': 232
});
export const JOBS = Object.freeze(Object.keys(AVG_SECONDS));
// #1925: CGI에서 돌려 보지 않은 잡은 GitHub에서만 돈다. CGI에서 통과를 확인한 뒤에 푼다.
// #1961: 공통 C·D·순간 보기는 CGI에서 통과해 제외 목록에서 뺐다.
// 이번 작업: 네 잡을 이 PR 실행에서 CGI에 한 번씩 돌려 모두 통과했다(실행 47345726614) — 제외 목록에서 뺀다.
export const CGI_EXCLUDED_JOBS = Object.freeze([]);
// #2193: 시간을 재는 시험이 든 잡 — 늘린 CGI 몫(기다림 비교로 더 보내는 잡)에서 뺀다.
// 느린 공유 실행기에서 초 단위 상한이 흔들렸다: 순간 보기의 #1859 6초 자동 넘김이 9.149초가 되어 실패했다(실행 47469239779).
// 근거(잡 → 시험 이름·경계):
//  screen-moments  — tests/v41-1286-moments.test.mjs '#1859 사진 글 선택·6초·손대면 멈춤…': 자동 넘김 5500~9000ms
//  screen-home     — tests/v41-home-screen-952.test.mjs '#1309 첫 방문 안내…': 보임 2500~3500ms, '#1365 지도→첫 화면…': 뼈대 < 800ms
//  screen-reload-b — tests/v41-explore-moments-1025.test.mjs '#1338 인기 무대 오류·2초 지연…': 카드 < 1000/1500ms (#2817에서 이 잡으로 옮김)
//  screen-book     — tests/v41-book-play-584.test.mjs '1772 실행: 넘기는 중 단추를…': 두 넘김 < 900ms
//  screen-common-e — tests/v41-screen-audit-board.test.mjs '#1026 무대 불러오는 중 표시…': 800ms 이전 관찰 (#2817에서 이 잡으로 옮김)
export const TIME_SENSITIVE_JOBS = Object.freeze(['screen-moments', 'screen-home', 'screen-reload-b', 'screen-book', 'screen-common-e']);
const TIME_SENSITIVE = new Set(TIME_SENSITIVE_JOBS);
// #1924/이번 작업: 실행마다 정해진 동시 배정 상한은 없다. CGI 몫은 온라인 대수 × 1 에서
// 지금 CGI에 걸린 잡을 뺀 값이다. 그 몫만큼 이번 실행이 CGI에 채우고, 넘치는 잡만 GitHub로 간다.
// #2193: 그 몫에 늘린 몫을 더하되, 늘린 몫은 시간 민감 잡에 주지 않는다.

// #1924: 배정은 '지금 놀고 있는 대수'가 아니라 'CGI에 걸린 일의 양'으로 정한다.
// 놀고 있는 대수로 정하면 PR이 몰릴 때 고르는 순간만 바빠 보여 GitHub로 보내고, 조금 뒤 CGI가 논다.
// 온라인 CGI 대수 × 1 을 CGI가 맡을 수 있는 양으로 보고, 이미 걸린 화면 잡을 뺀 만큼만 이번 실행이 쓴다.
// 2026-12-12: 실행기 한 대는 한 번에 잡 하나만 돌리므로 × 2 는 실제보다 많은 자리를 셌다 — PR이 겹치면 CGI 잡이 길게 줄 섰다.
const CGI_LABEL = 'cgi';
const ACTIVE_JOB_STATUSES = Object.freeze(['queued', 'in_progress', 'waiting', 'pending', 'requested']);
const ACTIVE_RUN_STATUSES = ACTIVE_JOB_STATUSES;
// 실행 목록 조회는 이만큼에서 멈춘다. 다만 여기까지 센 CGI 잡으로 몫을 계산한다 — 무조건 GitHub로 돌리지 않는다.
const BACKLOG_MAX_RUNS = 150;
const BACKLOG_PARALLEL = 8;
const CGI_EXCLUDED = new Set(CGI_EXCLUDED_JOBS);
export const CGI_LABELS = Object.freeze(['self-hosted', 'Linux', 'X64', 'cgi']);
export const HOSTED_LABELS = Object.freeze(['ubuntu-latest']);
export const OUTPUT_KEY = job => job.replaceAll('-', '_');
const JOB_SET = new Set(JOBS);
const REPOSITORY = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export function activeJobs(selection) {
  if (selection === 'none' || selection === '') return [];
  if (selection === 'all') return [...JOBS];
  if (typeof selection !== 'string') throw new Error('화면 잡 목록을 읽지 못했습니다');
  const names = selection.split(',').map(x => x.trim()).filter(Boolean);
  if (names.some(name => !JOB_SET.has(name))) throw new Error('알 수 없는 화면 잡');
  return [...new Set(names)];
}

// allowance: 이번 실행이 CGI 에 올릴 수 있는 화면 잡 수(온라인 CGI × 1 − 이미 걸린 잡).
// extraSlots: allowance 가운데 #2192 규칙으로 늘린 몫 — 시간 민감 잡에는 쓰지 않는다(#2193).
// forceJobs: 이 브랜치의 확인 실행에서 CGI로 보내야 하는 잡(제외 목록보다 우선).
export function assignRunners(selection = 'all', allowance = 0, forceJobs = [], extraSlots = 0) {
  // #1924: 요약에 적힌 잡별 실측 평균이 긴 잡부터. 실측이 없는 잡만 AVG_SECONDS로 견준다.
  const seconds = job => MEASURED_SECONDS[job] ?? AVG_SECONDS[job] ?? 0;
  const ordered = activeJobs(selection).sort((a, b) =>
    seconds(b) - seconds(a) || a.localeCompare(b));
  const allowed = Number.isSafeInteger(allowance) && allowance > 0 ? allowance : 0;
  const extra = Math.min(Number.isSafeInteger(extraSlots) && extraSlots > 0 ? extraSlots : 0, allowed);
  const base = allowed - extra;
  const forced = new Set(forceJobs.filter(job => JOB_SET.has(job)));
  const pool = ordered.filter(job => forced.has(job) || !CGI_EXCLUDED.has(job));
  const onCGI = new Set(pool.slice(0, base));
  // #2193: 늘린 몫은 시간 민감 잡에 주지 않는다 — 그 몫은 시간 민감 잡을 건너뛴 목록에서 채운다.
  const rest = pool.filter(job => !onCGI.has(job));
  if (extra > 0) for (const job of rest.filter(job => !TIME_SENSITIVE.has(job)).slice(0, extra)) onCGI.add(job);
  for (const job of forced) if (ordered.includes(job)) onCGI.add(job);
  // 요약에 남길 '시간 민감이라 GitHub에 남긴 잡' — 이번 실행에서 CGI로 가지 않은 시간 민감 잡이다.
  const timingKept = ordered.filter(job => TIME_SENSITIVE.has(job) && !onCGI.has(job));
  return {
    ordered,
    chosen: [...onCGI],
    slots: onCGI.size,
    timingKept,
    labels: Object.fromEntries(JOBS.map(job =>
      [job, onCGI.has(job) ? [...CGI_LABELS] : [...HOSTED_LABELS]]))
  };
}

const isCGIRunner = runner =>
  typeof runner?.name === 'string' && runner.name.startsWith('CGI-LOVETREE-CI');

// 온라인 CGI 대수(바쁨 포함). CGI가 맡을 수 있는 일의 양은 이 값 × 1 다(한 대가 잡 하나씩).
export function onlineCGIRunners(response) {
  if (!response || !Array.isArray(response.runners)) throw new Error('실행기 응답 오류');
  return response.runners.filter(runner => isCGIRunner(runner) && runner.status === 'online').length;
}

export function countCGIBacklog(jobs) {
  if (!Array.isArray(jobs)) throw new Error('잡 응답 오류');
  return jobs.filter(job =>
    typeof job?.status === 'string' && ACTIVE_JOB_STATUSES.includes(job.status) &&
    Array.isArray(job?.labels) && job.labels.includes(CGI_LABEL)).length;
}

// 온라인 CGI × 1 이 맡을 수 있는 양이고, 거기서 이미 걸린 화면 잡을 뺀 나머지를 이번 실행이 쓴다.
export function cgiCapacity(online) {
  const count = Number.isSafeInteger(online) && online > 0 ? online : 0;
  return count * 1;
}

export function cgiAllowance(online, backlog) {
  if (!(online > 0)) return 0;
  const used = Number.isSafeInteger(backlog) && backlog > 0 ? backlog : 0;
  return Math.max(0, cgiCapacity(online) - used);
}

// ---- #2192: 어느 쪽이 더 오래 기다릴지 길이로 비교한다 ----
// GitHub 호스트 실행기는 동시 약 20이 돌고, CGI는 온라인 대수만큼 돈다(한 대에 잡 하나씩).
// 고정값 6은 실제 대수(10대)와 어긋나 CGI 대기를 부풀렸고, 대수가 줄면 또 어긋난다 — 그래서 고정하지 않고 읽은 대수를 쓴다.
// 대기 잡 수를 동시 수로 나누고 잡 평균 시간을 곱하면 줄이 빠는 때까지의 대략인 기다림이 나온다.
// 평균은 요약에 적힌 최근 실측을 쓴다 — GitHub 실행기 실측은 MEASURED_SECONDS, CGI 실측은 AVG_SECONDS다.
export const GITHUB_CONCURRENCY = 20;
// CGI 동시 실행 수 = 온라인 대수. 읽지 못하면 0 — 그때는 기다림 비교로 몫을 늘리지 않는다(안전하게 GitHub).
export function cgiConcurrency(online) {
  const count = Number.isSafeInteger(online) && online > 0 ? online : 0;
  return count;
}
export function meanSeconds(table) {
  const values = Object.values(table ?? {});
  if (!values.length) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}
export function estimateWaitSeconds(jobs, concurrency, avgSeconds) {
  const count = Number.isSafeInteger(jobs) && jobs > 0 ? jobs : 0;
  const conc = concurrency > 0 ? concurrency : 1;
  const avg = avgSeconds > 0 ? avgSeconds : 0;
  return count / conc * avg;
}
// CGI 대기가 더 짧으면 CGI로 더 보낸다 — CGI 대기 시간이 GitHub 대기 시간에 닿을 때까지의 잡 수만큼
// 몫을 늘린다(기존 용량 규칙 위에 더한다). CGI가 더 바쁘거나 같으면 몫을 늘리지 않는다.
export function compareQueues({ cgiBacklog, githubBacklog, cgiAvgSeconds, githubAvgSeconds, cgiConcurrency: concurrencyInput }) {
  const concurrency = Number.isSafeInteger(concurrencyInput) && concurrencyInput > 0 ? concurrencyInput : 0;
  const cgiWait = estimateWaitSeconds(cgiBacklog, concurrency, cgiAvgSeconds);
  const githubWait = estimateWaitSeconds(githubBacklog, GITHUB_CONCURRENCY, githubAvgSeconds);
  let extra = 0;
  if (concurrency > 0 && cgiAvgSeconds > 0 && cgiWait < githubWait) {
    extra = Math.max(0, Math.floor(githubWait * concurrency / cgiAvgSeconds) - Math.max(0, cgiBacklog));
  }
  return { cgiWait, githubWait, extra, cgiConcurrency: concurrency };
}

async function apiJSON(url, token, fetcher, what) {
  const response = await fetcher(url, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28'
    },
    signal: AbortSignal.timeout(8000)
  });
  if (!response?.ok) throw new Error(what + ' 호출 실패');
  const data = await response.json();
  if (!data || typeof data !== 'object') throw new Error(what + ' 응답 오류');
  return data;
}

async function fetchRunnerCounts(repo, token, fetcher) {
  let page = 1, online = 0, checked = 0;
  for (; page <= 20; page++) {
    const data = await apiJSON(`https://api.github.com/repos/${repo}/actions/runners?per_page=100&page=${page}`, token, fetcher, '실행기 API');
    if (!Array.isArray(data.runners)) throw new Error('실행기 응답 오류');
    online += onlineCGIRunners(data);
    checked += data.runners.length;
    if (data.runners.length < 100 || (Number.isInteger(data.total_count) && checked >= data.total_count)) return { online };
  }
  // 조회가 온전히 끝나지 않았다면 빈자리를 추정하지 않고 전부 GitHub로 보낸다.
  throw new Error('실행기 목록 전체 조회 실패');
}

// 자체 실행기 라벨이 아닌(호스트 실행기) 돌거나 기다리는 잡 수 — GitHub 쪽 줄이다(#2192).
export function countHostedBacklog(jobs) {
  if (!Array.isArray(jobs)) throw new Error('잡 응답 오류');
  return jobs.filter(job =>
    typeof job?.status === 'string' && ACTIVE_JOB_STATUSES.includes(job.status) &&
    Array.isArray(job?.labels) && job.labels.includes('ubuntu-latest')).length;
}

// 저장소 전체에서 돌거나 기다리는 실행의 잡을 센다 — cgi 라벨 잡과 호스트 실행기 잡을 같은 조회에서 센다(#2192: 조회를 늘리지 않는다).
async function fetchBacklogs(repo, token, fetcher) {
  const runs = new Map();
  outer:
  for (const status of ACTIVE_RUN_STATUSES) {
    for (let page = 1; page <= 10; page++) {
      const data = await apiJSON(`https://api.github.com/repos/${repo}/actions/runs?status=${status}&per_page=100&page=${page}`, token, fetcher, '실행 조회 API');
      if (!Array.isArray(data.workflow_runs)) throw new Error('실행 응답 오류');
      for (const run of data.workflow_runs) if (Number.isSafeInteger(run?.id)) runs.set(run.id, run);
      if (data.workflow_runs.length < 100) break;
      // 상한에 닿으면 조회를 멈추고, 여기까지 센 실행의 잡으로 몫을 계산한다.
      if (runs.size >= BACKLOG_MAX_RUNS) break outer;
    }
  }
  const ids = [...runs.keys()];
  let cgi = 0, github = 0;
  for (let at = 0; at < ids.length; at += BACKLOG_PARALLEL) {
    const batch = ids.slice(at, at + BACKLOG_PARALLEL);
    const counts = await Promise.all(batch.map(async id => {
      let pair = [0, 0];
      for (let page = 1; page <= 5; page++) {
        const data = await apiJSON(`https://api.github.com/repos/${repo}/actions/runs/${id}/jobs?filter=latest&per_page=100&page=${page}`, token, fetcher, '잡 조회 API');
        if (!Array.isArray(data.jobs)) throw new Error('잡 응답 오류');
        pair = [pair[0] + countCGIBacklog(data.jobs), pair[1] + countHostedBacklog(data.jobs)];
        if (data.jobs.length < 100) break;
      }
      return pair;
    }));
    cgi += counts.reduce((a, [c]) => a + c, 0);
    github += counts.reduce((a, [, g]) => a + g, 0);
  }
  return { cgi, github };
}

// 자체 실행기를 쓸 수 없는 까닭(쓸 수 있으면 빈 글자). 화면 잡 배정과 check 잡 배정이 같이 쓴다.
// 변수가 꺼졌거나, 고른 사건이 아니거나, 같은 저장소 PR 이 아니거나(포크 PR), 조회 토큰이 없으면 GitHub 실행기다.
function cgiBlocked(env, events) {
  if (env.USE_CGI_RUNNER !== '1') return 'CGI 선택 꺼짐';
  if (!events.includes(env.GITHUB_EVENT_NAME) ||
    !REPOSITORY.test(env.GITHUB_REPOSITORY || '') ||
    (env.GITHUB_EVENT_NAME === 'pull_request' && env.HEAD_REPO !== env.GITHUB_REPOSITORY)) return '같은 저장소 PR 아님';
  if (!env.RUNNER_PICKER_TOKEN) return '조회 토큰 없음';
  return '';
}
// 화면 잡은 같은 저장소 PR 에서만 자체 실행기를 쓴다(#1925: main push 전체 실행은 GitHub 실행기).
const SCREEN_EVENTS = Object.freeze(['pull_request']);

export async function pickRunners(env = process.env, fetcher = fetch) {
  const selection = env.SCREEN_JOBS || 'none';
  let online = 0, backlog = 0, githubBacklog = 0, allowance = 0, cgiWait = 0, githubWait = 0, extra = 0;
  let reason = env.SCREEN_CHANGED !== 'true' || selection === 'none' ? '화면 잡 없음' : cgiBlocked(env, SCREEN_EVENTS);
  if (!reason) {
    try {
      online = (await fetchRunnerCounts(env.GITHUB_REPOSITORY, env.RUNNER_PICKER_TOKEN, fetcher)).online;
      if (!online) reason = '온라인 CGI 없음';
      else {
        ({ cgi: backlog, github: githubBacklog } = await fetchBacklogs(env.GITHUB_REPOSITORY, env.RUNNER_PICKER_TOKEN, fetcher));
        // #2192: 두 줄의 기다림을 비교해 CGI 몫을 늘릴지 정한다 — 새 조회를 더 하지 않는다(같은 조회에서 잡을 함께 센다).
        ({ cgiWait, githubWait, extra } = compareQueues({
          cgiBacklog: backlog,
          githubBacklog,
          cgiAvgSeconds: meanSeconds(AVG_SECONDS),
          githubAvgSeconds: meanSeconds(MEASURED_SECONDS),
          cgiConcurrency: cgiConcurrency(online)
        }));
        allowance = cgiAllowance(online, backlog) + extra;
        reason = extra > 0 ? 'GitHub 대기가 길어 CGI 몫을 늘린다'
          : allowance > 0 ? 'CGI 일감 여유 배정' : 'CGI 일감 꽉 참';
      }
    } catch {
      // 조회가 실패하면 빈자리를 추정하지 않고 전부 GitHub 로 보낸다.
      online = 0; backlog = 0; githubBacklog = 0; allowance = 0; cgiWait = 0; githubWait = 0; extra = 0; reason = '실행기 조회 실패';
    }
  }
  let plan;
  try { plan = assignRunners(selection, allowance, [], extra); }
  catch {
    plan = assignRunners('all', 0);
    reason = '화면 잡 목록 오류';
  }
  return { ...plan, reason, available: online, backlog, githubBacklog, allowance, capacity: cgiCapacity(online), cgiWait, githubWait, extra, cgiConcurrency: cgiConcurrency(online) };
}

// ---- check 잡(ci.yml)의 우분투 실행기 고르기 ----
// 2026-12-03: 자체 실행기 넷이 모두 꺼졌는데 check 잡은 변수만 보고 자체 실행기로 가서 줄에서 한 시간 가까이 기다렸다.
// 이제 화면 잡 배정과 같은 조회·같은 몫(온라인 CGI × 1 − CGI에 걸린 잡)을 쓴다. 자리가 있으면 CGI로 보낸다.
// 사건은 전과 같다: 같은 저장소 PR·main push·수동 실행. 포크 PR 과 그 밖의 사건은 GitHub 실행기다.
const CHECK_EVENTS = Object.freeze(['pull_request', 'push', 'workflow_dispatch']);
// 화면 잡 몫으로 남기는 자리는 없다 — CGI 몫에 남는 자리가 있으면 check 잡도 그몫에서 바로 쓴다.
// 두 배정은 서로를 모른 채 따로 세므로 잠금은 없다 — 같은 자리를 겹쳐 잡으면 그 잡은 자체 실행기가 빌 때까지 기다린다.

export async function pickCheckRunner(env = process.env, fetcher = fetch) {
  let online = 0, backlog = 0, githubBacklog = 0, allowance = 0, cgiWait = 0, githubWait = 0, extra = 0;
  let reason = cgiBlocked(env, CHECK_EVENTS);
  if (!reason) {
    try {
      online = (await fetchRunnerCounts(env.GITHUB_REPOSITORY, env.RUNNER_PICKER_TOKEN, fetcher)).online;
      if (!online) reason = '온라인 CGI 없음';
      else {
        ({ cgi: backlog, github: githubBacklog } = await fetchBacklogs(env.GITHUB_REPOSITORY, env.RUNNER_PICKER_TOKEN, fetcher));
        ({ cgiWait, githubWait, extra } = compareQueues({
          cgiBacklog: backlog,
          githubBacklog,
          cgiAvgSeconds: meanSeconds(AVG_SECONDS),
          githubAvgSeconds: meanSeconds(MEASURED_SECONDS),
          cgiConcurrency: cgiConcurrency(online)
        }));
        allowance = cgiAllowance(online, backlog) + extra;
        reason = extra > 0 ? 'GitHub 대기가 길어 CGI 몫을 늘린다'
          : allowance > 0 ? 'CGI 몫 배정' : 'CGI 몫 꽉 참';
      }
    } catch {
      online = 0; backlog = 0; githubBacklog = 0; allowance = 0; cgiWait = 0; githubWait = 0; extra = 0; reason = '실행기 조회 실패';
    }
  }
  return { reason, available: online, backlog, githubBacklog, allowance, capacity: cgiCapacity(online), cgiWait, githubWait, extra, cgiConcurrency: cgiConcurrency(online), labels: [...(allowance > 0 ? CGI_LABELS : HOSTED_LABELS)] };
}

export function checkOutputs(plan) {
  return ['labels=' + JSON.stringify(plan.labels), 'available=' + plan.available, 'reason=' + plan.reason].join('\n') + '\n';
}

export function checkSummary(plan) {
  return [
    '## check (ubuntu-latest) 실행기 고르기',
    '',
    '- 판정: ' + plan.reason,
    '- 온라인 CGI 실행기: ' + plan.available + ' (맡을 수 있는 양 ' + (plan.capacity ?? 0) + ')',
    queueLines(plan),
    '- CGI 에 걸린 잡: ' + (plan.backlog ?? 0) + ' — CGI 몫: ' + (plan.allowance ?? 0) + ((plan.extra ?? 0) > 0 ? '(늘린 몫 +' + plan.extra + ' 포함)' : ''),
    '- CGI 몫 / 이번 실행 CGI 배정 수 / GitHub 배정 수: ' + (plan.allowance ?? 0) + ' / ' + (plan.labels.includes('cgi') ? '1 / 0' : '0 / 1'),
    '- 실행기: ' + (plan.labels.includes('cgi') ? 'CGI 자체 실행기' : 'GitHub(ubuntu-latest)')
  ].join('\n') + '\n';
}

// #2192: 두 줄의 기다림 길이와 계산 결과 — 요약에 남기는 판정 근거다.
// #2193: 온라인 수를 읽지 못한 실행이면 늘린 몫이 없는 까닭을 적는다(안전하게 GitHub에 남긴다).
export function queueLines(plan) {
  const cgi = Math.round(plan.cgiWait ?? 0), github = Math.round(plan.githubWait ?? 0);
  const judge = plan.reason === '실행기 조회 실패'
    ? '온라인 CGI 실행기 수를 읽지 못해 CGI 몫을 늘리지 않는다(모두 GitHub)'
    : (plan.extra ?? 0) > 0
      ? `CGI 대기 ${cgi}초 < GitHub 대기 ${github}초 — CGI 몫을 ${plan.extra}개 늘린다`
      : `CGI 대기 ${cgi}초 ≥ GitHub 대기 ${github}초 — CGI 몫을 유지한다`;
  return `- 기다림 비교: GitHub 대기 잡 ${plan.githubBacklog ?? 0}개 ÷ 동시 약 ${GITHUB_CONCURRENCY} × 최근 잡 평균 ${Math.round(meanSeconds(MEASURED_SECONDS))}초 = 약 ${github}초 · ` +
    `CGI 대기 잡 ${plan.backlog ?? 0}개 ÷ ${plan.cgiConcurrency ?? cgiConcurrency(plan.available)} × CGI 평균 ${Math.round(meanSeconds(AVG_SECONDS))}초 = 약 ${cgi}초 → ${judge}`;
}

export function githubOutputs(plan) {
  return [
    `available=${plan.available}`,
    `selected=${plan.chosen.join(',') || 'none'}`,
    `reason=${plan.reason}`,
    ...JOBS.map(job => `${OUTPUT_KEY(job)}=${JSON.stringify(plan.labels[job])}`)
  ].join('\n') + '\n';
}

export function githubSummary(plan) {
  const rows = [
    '## 화면 실행기 고르기',
    '',
    `- 판정: ${plan.reason}`,
    queueLines(plan),
    `- 온라인 CGI 실행기: ${plan.available} (맡을 수 있는 양 ${plan.capacity ?? cgiCapacity(plan.available)})`,
    `- CGI 에 걸린 화면 잡: ${plan.backlog ?? 0} — CGI 몫: ${plan.allowance ?? plan.slots ?? 0}${(plan.extra ?? 0) > 0 ? '(늘린 몫 +' + plan.extra + ' 포함)' : ''}`,
    `- CGI 몫 / 이번 실행 CGI 배정 수 / GitHub 배정 수: ${plan.allowance ?? plan.slots ?? 0} / ${plan.chosen.length} / ${plan.ordered.length - plan.chosen.length}`,
    `- 이번 실행의 화면 잡: ${plan.ordered.length}`,
    `- 시간 민감이라 GitHub에 남긴 잡: ${plan.timingKept?.length ? plan.timingKept.join(', ') : '없음'}`,
    '',
    '| 화면 잡 | 최근 평균(초) | 실행기 |',
    '|---|---:|---|'
  ];
  for (const job of plan.ordered) {
    rows.push(`| ${job} | ${MEASURED_SECONDS[job] ?? AVG_SECONDS[job]} | ${plan.chosen.includes(job) ? 'CGI' : 'GitHub'} |`);
  }
  return rows.join('\n') + '\n';
}

const isMain = Boolean(process.argv[1]) && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (isMain && process.argv[2] === 'check') {
  const plan = await pickCheckRunner();
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, checkOutputs(plan));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, checkSummary(plan));
  // 토큰·API 응답·Authorization 헤더는 출력하지 않는다.
  console.log('check 실행기 판정: ' + plan.reason + ', CGI ' + plan.available + '자리 → ' + plan.labels.join(','));
} else if (isMain) {
  const plan = await pickRunners();
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, githubOutputs(plan));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, githubSummary(plan));
  // 토큰·API 응답·Authorization 헤더는 출력하지 않는다.
  console.log(`실행기 판정: ${plan.reason}, CGI ${plan.available}자리, 선택 ${plan.chosen.length}개`);
}
