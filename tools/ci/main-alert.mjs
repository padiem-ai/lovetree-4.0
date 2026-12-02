// #1925: main에 들어간 커밋의 화면 시험(미리보기 검사 전체 실행)이 실패하면 이슈로 바로 알린다.
// - 실패: 제목 "[당장] main 화면 시험 실패 — <커밋 7자리>" 이슈를 연다. 같은 제목의 열린 이슈가 있으면 댓글만 단다.
// - 통과: 앞선 커밋의 열린 실패 이슈에 '다시 통과' 댓글을 한 번 단다. 이슈는 닫지 않는다(원인 확인은 사람이 한다).
// - 수동 실행(workflow_dispatch)은 같은 길을 타되 제목이 "[연습]"으로 시작해 실제 알림과 섞이지 않는다.
// 기본 GITHUB_TOKEN만 쓴다(새 비밀값 없음). 토큰·응답 본문은 출력하지 않는다.
import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export const TITLE_PREFIX = Object.freeze({
  main: '[당장] main 화면 시험 실패 — ',
  rehearsal: '[연습] main 화면 시험 실패 — '
});
// 모음 잡은 다른 잡이 실패하면 늘 함께 실패한다. 다른 실패가 있으면 목록에서 뺀다.
export const AGGREGATE_JOB_NAME = '미리보기 postdeploy(로그아웃)';
const MARKER = /<!-- main-screen-alert state=(fail|pass) sha=([0-9a-f]{7,40}) -->/g;
const REPOSITORY = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const SHA = /^[0-9a-f]{40}$/;
const PAGE_LIMIT = 10;

export const marker = (state, sha) => '<!-- main-screen-alert state=' + state + ' sha=' + sha + ' -->';
export const short = sha => String(sha || '').slice(0, 7);
const code = text => '\u0060' + text + '\u0060';
export function alertTitle(kind, sha) {
  if (!Object.hasOwn(TITLE_PREFIX, kind)) throw new Error('알 수 없는 알림 종류');
  return TITLE_PREFIX[kind] + short(sha);
}

// 본문·댓글에 남긴 표시 가운데 가장 나중 것이 지금 상태다. 표시가 없으면 실패로 본다(이슈가 열린 까닭이 실패다).
export function latestState(issueBody, commentBodies = []) {
  let last = null;
  for (const text of [issueBody, ...commentBodies]) {
    for (const m of String(text || '').matchAll(MARKER)) last = { state: m[1], sha: m[2] };
  }
  return last || { state: 'fail', sha: '' };
}
// 이슈가 가리키는 커밋: 본문 첫 표시의 전체 SHA, 없으면 제목 끝의 7자리.
export function issueSha(issue, prefix) {
  const first = [...String(issue?.body || '').matchAll(MARKER)][0];
  if (first) return first[2];
  const tail = String(issue?.title || '').slice(prefix.length).trim();
  return /^[0-9a-f]{7,40}$/.test(tail) ? tail : '';
}

// 병합된 PR 번호. API가 비면 squash 제목 끝의 (#번호)로 대신한다.
export function prNumbers(pulls, message = '') {
  const list = Array.isArray(pulls) ? pulls : [];
  const merged = list.filter(p => p && p.merged_at);
  const picked = (merged.length ? merged : list).map(p => p?.number).filter(Number.isInteger);
  if (picked.length) return [...new Set(picked)];
  const m = /\(#(\d+)\)\s*$/.exec(String(message).split('\n')[0]);
  return m ? [Number(m[1])] : [];
}
const prText = numbers => numbers.length ? numbers.map(n => 'PR #' + n).join(', ') : 'PR 없음(직접 push이거나 찾지 못함)';

export function failedJobs(jobs) {
  const failed = (Array.isArray(jobs) ? jobs : [])
    .filter(j => j && j.status === 'completed' && !['success', 'skipped', 'neutral'].includes(j.conclusion))
    .map(j => ({ name: String(j.name), conclusion: String(j.conclusion), url: j.html_url || '' }));
  const others = failed.filter(j => j.name !== AGGREGATE_JOB_NAME);
  return others.length ? others : failed;
}
function jobLines(failed) {
  if (!failed.length) return ['- 실패한 잡 목록을 읽지 못했다 — 실행 주소에서 확인한다.'];
  return failed.map(j => '- ' + j.name + ' (' + j.conclusion + ')' + (j.url ? ' — ' + j.url : ''));
}

export function failureText({ kind, sha, runUrl, failed, here, before, repeat = false }) {
  const lines = [];
  if (kind === 'rehearsal') lines.push('**알림 연습(수동 실행)이다. main이 깨진 것이 아니다.**', '');
  lines.push(repeat
    ? '같은 커밋 ' + code(short(sha)) + ' 에서 화면 시험이 다시 실패했다.'
    : '커밋 ' + code(short(sha)) + ' 에서 화면 시험 전체 실행(미리보기 검사)이 실패했다.');
  lines.push('', '실패한 잡:', ...jobLines(failed), '', '실행 주소: ' + runUrl, '');
  lines.push('- 이 커밋: ' + code(short(sha)) + ' — ' + prText(here));
  lines.push('- 바로 앞 커밋: ' + (before.sha ? code(short(before.sha)) + ' — ' + prText(before.prs) : '찾지 못함'));
  if (!repeat) lines.push('', '다음 main 실행이 통과하면 이 이슈에 \'다시 통과\' 댓글이 달린다. 이슈는 자동으로 닫히지 않는다 — 원인을 확인한 뒤 닫는다.');
  lines.push('', marker('fail', sha));
  return lines.join('\n');
}
export function passText({ kind, sha, runUrl, here }) {
  const lines = [];
  if (kind === 'rehearsal') lines.push('**알림 연습(수동 실행)이다.**', '');
  lines.push('다시 통과 — 커밋 ' + code(short(sha)) + ' (' + prText(here) + ')에서 화면 시험 전체 실행이 통과했다.',
    '', '실행 주소: ' + runUrl, '', '이슈는 자동으로 닫히지 않는다. 원인을 확인한 뒤 닫는다.', '', marker('pass', sha));
  return lines.join('\n');
}

function client(env, fetcher) {
  const base = String(env.GITHUB_API_URL || 'https://api.github.com').replace(/\/+$/, '');
  const repo = env.GITHUB_REPOSITORY;
  const call = async (method, path, body) => {
    const response = await fetcher(base + '/repos/' + repo + path, {
      method,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + env.GITHUB_TOKEN,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(body ? { 'Content-Type': 'application/json' } : {})
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000)
    });
    // 실패해도 응답 본문·머리말은 싣지 않는다(토큰이 섞여 나갈 길을 두지 않는다).
    if (!response?.ok) throw new Error('GitHub API 실패 ' + method + ' ' + path.split('?')[0] + ' (' + (response?.status ?? '응답 없음') + ')');
    return response.json();
  };
  const pages = async (path, pick = data => data) => {
    const all = [];
    for (let page = 1; page <= PAGE_LIMIT; page++) {
      const data = pick(await call('GET', path + (path.includes('?') ? '&' : '?') + 'per_page=100&page=' + page));
      if (!Array.isArray(data)) throw new Error('GitHub API 응답 모양 오류 ' + path.split('?')[0]);
      all.push(...data);
      if (data.length < 100) return all;
    }
    throw new Error('GitHub API 목록이 너무 길다 ' + path.split('?')[0]);
  };
  return { call, pages };
}

async function commitPrs(api, sha) {
  let message = '', parent = '';
  try {
    const commit = await api.call('GET', '/commits/' + sha);
    message = commit?.commit?.message || '';
    parent = commit?.parents?.[0]?.sha || '';
  } catch { /* 커밋 정보를 못 읽어도 알림은 보낸다 */ }
  let pulls = [];
  try { pulls = await api.call('GET', '/commits/' + sha + '/pulls?per_page=20'); } catch { pulls = []; }
  return { prs: prNumbers(pulls, message), parent };
}

async function openAlertIssues(api, prefix) {
  const issues = await api.pages('/issues?state=open&sort=created&direction=desc');
  return issues.filter(i => i && !i.pull_request && typeof i.title === 'string' && i.title.startsWith(prefix));
}

export async function runAlert(env = process.env, fetcher = fetch) {
  const kind = env.ALERT_KIND, result = env.ALERT_RESULT, sha = env.GITHUB_SHA;
  if (!Object.hasOwn(TITLE_PREFIX, kind || '')) throw new Error('알림 종류(ALERT_KIND)가 없다');
  if (!REPOSITORY.test(env.GITHUB_REPOSITORY || '') || !SHA.test(sha || '') || !/^\d+$/.test(env.GITHUB_RUN_ID || ''))
    throw new Error('실행 정보(저장소·커밋·실행 번호)가 없다');
  if (result !== 'success' && result !== 'failure')
    return { action: 'none', reason: '모음 잡 결과가 성공·실패가 아니다(' + result + ') — 알리지 않는다' };
  if (!env.GITHUB_TOKEN) throw new Error('GITHUB_TOKEN이 없다');
  const api = client(env, fetcher);
  const attempt = /^\d+$/.test(env.GITHUB_RUN_ATTEMPT || '') ? env.GITHUB_RUN_ATTEMPT : '1';
  const server = String(env.GITHUB_SERVER_URL || 'https://github.com').replace(/\/+$/, '');
  const runUrl = server + '/' + env.GITHUB_REPOSITORY + '/actions/runs/' + env.GITHUB_RUN_ID + (attempt === '1' ? '' : '/attempts/' + attempt);
  const prefix = TITLE_PREFIX[kind];
  const here = await commitPrs(api, sha);

  if (result === 'failure') {
    let failed = [];
    try {
      failed = failedJobs(await api.pages('/actions/runs/' + env.GITHUB_RUN_ID + '/attempts/' + attempt + '/jobs', d => d?.jobs));
    } catch { failed = []; }
    const before = here.parent ? { sha: here.parent, prs: (await commitPrs(api, here.parent)).prs } : { sha: '', prs: [] };
    const title = alertTitle(kind, sha);
    const same = (await openAlertIssues(api, prefix)).find(i => i.title === title);
    const text = { kind, sha, runUrl, failed, here: here.prs, before };
    if (same) {
      await api.call('POST', '/issues/' + same.number + '/comments', { body: failureText({ ...text, repeat: true }) });
      return { action: 'commented', issue: same.number, title, failed: failed.map(j => j.name) };
    }
    const created = await api.call('POST', '/issues', { title, body: failureText(text) });
    return { action: 'opened', issue: created?.number, title, failed: failed.map(j => j.name) };
  }

  // 통과: 이 커밋보다 앞선(또는 같은) 커밋의 열린 실패 이슈에만, 아직 '다시 통과'를 달지 않았을 때 한 번 단다.
  // 실행은 끝나는 순서가 뒤바뀔 수 있다 — 더 뒤 커밋의 실패 이슈에 앞 커밋의 통과를 달지 않는다.
  const commented = [], skipped = [];
  for (const issue of await openAlertIssues(api, prefix)) {
    const target = issueSha(issue, prefix);
    if (!target) { skipped.push({ issue: issue.number, why: '커밋을 읽지 못함' }); continue; }
    let status = '';
    try { status = (await api.call('GET', '/compare/' + target + '...' + sha))?.status || ''; } catch { status = ''; }
    if (status !== 'ahead' && status !== 'identical') { skipped.push({ issue: issue.number, why: '이 커밋이 뒤가 아님(' + (status || '비교 실패') + ')' }); continue; }
    const comments = await api.pages('/issues/' + issue.number + '/comments');
    if (latestState(issue.body, comments.map(c => c?.body)).state === 'pass') { skipped.push({ issue: issue.number, why: '이미 다시 통과를 적음' }); continue; }
    await api.call('POST', '/issues/' + issue.number + '/comments', { body: passText({ kind, sha, runUrl, here: here.prs }) });
    commented.push(issue.number);
  }
  return { action: commented.length ? 'pass-commented' : 'none', issues: commented, skipped,
    reason: commented.length ? '' : '다시 통과를 적을 열린 실패 이슈가 없다' };
}

export function summary(outcome) {
  if (outcome.action === 'opened') return '실패 이슈를 열었다: #' + outcome.issue + ' ' + outcome.title;
  if (outcome.action === 'commented') return '같은 제목의 열린 이슈 #' + outcome.issue + '에 댓글을 달았다: ' + outcome.title;
  if (outcome.action === 'pass-commented') return '\'다시 통과\' 댓글을 달았다: ' + outcome.issues.map(n => '#' + n).join(', ');
  return '알림 없음 — ' + (outcome.reason || '');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const outcome = await runAlert();
    const line = summary(outcome);
    console.log(line);
    for (const s of outcome.skipped || []) console.log('건너뜀 #' + s.issue + ': ' + s.why);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, line + '\n');
  } catch (error) {
    // 알림을 못 보냈으면 조용히 넘어가지 않는다. 메시지에는 토큰·응답 본문이 없다.
    console.error('main 실패 알림을 보내지 못했다: ' + (error?.message || '알 수 없는 오류'));
    process.exit(1);
  }
}
