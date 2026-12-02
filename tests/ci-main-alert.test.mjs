// #1925: main 화면 시험 실패 알림 — 이슈 열기·같은 제목이면 댓글·다시 통과 댓글(닫지 않음)·수동 연습.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  TITLE_PREFIX, AGGREGATE_JOB_NAME, alertTitle, marker, latestState, issueSha, prNumbers,
  failedJobs, failureText, passText, runAlert, summary
} from '../tools/ci/main-alert.mjs';

const workflow = readFileSync(new URL('../.github/workflows/preview-check.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const jobBody = name => {
  const head = new RegExp('^  ' + name + ':\\n', 'm').exec(workflow);
  assert.ok(head, '잡이 있어야 한다: ' + name);
  const tail = workflow.slice(head.index + head[0].length);
  const next = /^  [\w-]+:\n/m.exec(tail);
  return tail.slice(0, next?.index ?? tail.length);
};

const A = 'a'.repeat(40), B = 'b'.repeat(40), C = 'c'.repeat(40);
const TOKEN = 'token-must-never-be-printed';
const env = (extra = {}) => ({
  GITHUB_REPOSITORY: 'test/repo', GITHUB_SHA: B, GITHUB_RUN_ID: '777', GITHUB_RUN_ATTEMPT: '1',
  GITHUB_TOKEN: TOKEN, GITHUB_API_URL: 'https://api.example.test', GITHUB_SERVER_URL: 'https://github.example.test',
  ALERT_KIND: 'main', ALERT_RESULT: 'failure', ...extra
});
const job = (name, conclusion, status = 'completed') => ({ name, conclusion, status, html_url: 'https://github.example.test/job/' + encodeURIComponent(name) });
const failIssue = (number, sha, kind = 'main', extra = {}) => ({
  number, title: alertTitle(kind, sha), body: '본문\n' + marker('fail', sha), ...extra
});

// GitHub REST API 대역: 읽기는 준비한 자료로 답하고, 쓰기는 기록만 한다.
function fakeGitHub({ issues = [], comments = {}, jobs = [], commits = {}, pulls = {}, compare = {}, failing = [] } = {}) {
  const calls = [];
  let nextIssue = 9000;
  const fetcher = async (url, init = {}) => {
    const u = new URL(url);
    assert.ok(u.pathname.startsWith('/repos/test/repo/'), '저장소 밖 주소를 부르지 않는다: ' + u.pathname);
    const path = u.pathname.slice('/repos/test/repo'.length);
    const method = init.method || 'GET';
    calls.push({ method, path, body: init.body ? JSON.parse(init.body) : null, auth: init.headers?.Authorization });
    const json = data => ({ ok: true, status: 200, json: async () => data });
    if (failing.some(re => re.test(method + ' ' + path))) return { ok: false, status: 403, json: async () => ({ message: TOKEN }) };
    const page = Number(u.searchParams.get('page') || '1');
    const slice = list => list.slice((page - 1) * 100, page * 100);
    if (method === 'GET' && path === '/issues') {
      assert.equal(u.searchParams.get('state'), 'open', '열린 이슈만 본다');
      return json(slice(issues));
    }
    if (method === 'GET' && /^\/issues\/\d+\/comments$/.test(path)) return json(slice(comments[path.split('/')[2]] || []));
    if (method === 'GET' && /^\/actions\/runs\/\d+\/attempts\/\d+\/jobs$/.test(path)) return json({ jobs: slice(jobs) });
    if (method === 'GET' && /^\/commits\/[0-9a-f]+\/pulls$/.test(path)) return json(pulls[path.split('/')[2]] || []);
    if (method === 'GET' && /^\/commits\/[0-9a-f]+$/.test(path)) {
      const found = commits[path.split('/')[2]];
      return found ? json(found) : { ok: false, status: 404 };
    }
    if (method === 'GET' && path.startsWith('/compare/')) {
      const status = compare[path.slice('/compare/'.length)];
      return status ? json({ status }) : { ok: false, status: 404 };
    }
    if (method === 'POST' && path === '/issues') return json({ number: nextIssue++ });
    if (method === 'POST' && /^\/issues\/\d+\/comments$/.test(path)) return json({ id: 1 });
    return { ok: false, status: 500 };
  };
  return { fetcher, calls, writes: () => calls.filter(c => c.method !== 'GET') };
}
const mergedInto = {
  commits: {
    [B]: { commit: { message: '휴대폰 계정 메뉴 이동 (#1894)\n\n본문' }, parents: [{ sha: A }] },
    [A]: { commit: { message: '화면 시험 보탬 (#1892)' }, parents: [{ sha: C }] }
  },
  pulls: { [B]: [{ number: 1894, merged_at: '2026-12-01T00:00:00Z' }], [A]: [{ number: 1892, merged_at: '2026-11-30T00:00:00Z' }] }
};

test('실패하면 이슈를 하나 연다 — 제목에 커밋 7자리, 본문에 실패한 잡·실행 주소·두 커밋의 PR 번호', async () => {
  const hub = fakeGitHub({
    ...mergedInto,
    jobs: [job('화면 바뀜 검사', 'success'), job('화면 시험 — 보드', 'failure'), job('화면 시험 — 첫 화면', 'cancelled'),
      job('미리보기 배포 검사(postdeploy)', 'skipped'), job(AGGREGATE_JOB_NAME, 'failure'), job('main 화면 시험 실패 알림', null, 'in_progress')]
  });
  const outcome = await runAlert(env(), hub.fetcher);
  assert.equal(outcome.action, 'opened');
  const writes = hub.writes();
  assert.equal(writes.length, 1, '쓰기는 이슈 열기 한 번뿐이다');
  assert.equal(writes[0].path, '/issues');
  assert.equal(writes[0].body.title, '[당장] main 화면 시험 실패 — bbbbbbb');
  const body = writes[0].body.body;
  assert.match(body, /- 화면 시험 — 보드 \(failure\)/);
  assert.match(body, /- 화면 시험 — 첫 화면 \(cancelled\)/);
  assert.ok(!body.includes('화면 바뀜 검사'), '성공한 잡은 적지 않는다');
  assert.ok(!body.includes('미리보기 배포 검사'), '건너뛴 잡은 적지 않는다');
  assert.ok(!body.includes('- ' + AGGREGATE_JOB_NAME), '다른 실패가 있으면 모음 잡은 뺀다');
  assert.ok(!body.includes('실패 알림 ('), '아직 도는 알림 잡은 적지 않는다');
  assert.ok(body.includes('실행 주소: https://github.example.test/test/repo/actions/runs/777\n'));
  assert.match(body, /이 커밋: .bbbbbbb. — PR #1894/);
  assert.match(body, /바로 앞 커밋: .aaaaaaa. — PR #1892/);
  assert.ok(body.includes(marker('fail', B)));
  assert.deepEqual(Object.keys(writes[0].body).sort(), ['body', 'title'], '담당자·꼬리표를 붙이지 않는다');
});

test('같은 제목의 열린 이슈가 있으면 새로 열지 않고 댓글을 단다', async () => {
  const hub = fakeGitHub({ ...mergedInto, issues: [failIssue(41, A), failIssue(42, B)], jobs: [job('화면 시험 — 보드', 'failure')] });
  const outcome = await runAlert(env({ GITHUB_RUN_ATTEMPT: '2' }), hub.fetcher);
  assert.equal(outcome.action, 'commented');
  assert.equal(outcome.issue, 42);
  const writes = hub.writes();
  assert.deepEqual(writes.map(w => w.path), ['/issues/42/comments']);
  assert.match(writes[0].body.body, /다시 실패했다/);
  assert.ok(writes[0].body.body.includes('/actions/runs/777/attempts/2'), '다시 돌린 실행은 그 회차 주소를 적는다');
  assert.ok(writes[0].body.body.includes(marker('fail', B)));
});

test('다른 커밋의 실패 이슈만 열려 있으면 이 커밋의 이슈를 새로 연다(제목이 다르다)', async () => {
  const hub = fakeGitHub({ ...mergedInto, issues: [failIssue(41, A)], jobs: [job('화면 시험 — 보드', 'failure')] });
  const outcome = await runAlert(env(), hub.fetcher);
  assert.equal(outcome.action, 'opened');
  assert.deepEqual(hub.writes().map(w => w.path), ['/issues']);
});

test('제목이 같아도 PR은 이슈로 치지 않고, 열린 이슈가 100개를 넘어도 다음 쪽에서 찾는다', async () => {
  const filler = Array.from({ length: 100 }, (_, i) => ({ number: 100 + i, title: '다른 이슈 ' + i, body: '' }));
  const pull = { ...failIssue(7, B), pull_request: { url: 'x' } };
  const hub = fakeGitHub({ ...mergedInto, issues: [pull, ...filler.slice(1), failIssue(42, B)], jobs: [job('화면 시험 — 보드', 'failure')] });
  const outcome = await runAlert(env(), hub.fetcher);
  assert.equal(outcome.action, 'commented');
  assert.equal(outcome.issue, 42);
  assert.equal(hub.calls.filter(c => c.method === 'GET' && c.path === '/issues').length, 2, '둘째 쪽까지 읽는다');
});

test('모음 잡만 실패했으면 그 이름을 적고, 잡 목록을 못 읽어도 이슈는 연다', async () => {
  const onlyAggregate = fakeGitHub({ ...mergedInto, jobs: [job(AGGREGATE_JOB_NAME, 'failure')] });
  await runAlert(env(), onlyAggregate.fetcher);
  assert.ok(onlyAggregate.writes()[0].body.body.includes('- ' + AGGREGATE_JOB_NAME + ' (failure)'));
  const noJobs = fakeGitHub({ ...mergedInto, failing: [/^GET \/actions\/runs\//] });
  const outcome = await runAlert(env(), noJobs.fetcher);
  assert.equal(outcome.action, 'opened');
  assert.match(noJobs.writes()[0].body.body, /실패한 잡 목록을 읽지 못했다/);
});

test('PR 번호는 API가 비면 squash 제목 끝의 번호로 대신하고, 없으면 없다고 적는다', async () => {
  assert.deepEqual(prNumbers([{ number: 5, merged_at: null }, { number: 6, merged_at: 'x' }]), [6], '병합된 PR이 먼저다');
  assert.deepEqual(prNumbers([{ number: 5, merged_at: null }]), [5]);
  assert.deepEqual(prNumbers([], '제목 (#1906)\n\n본문 (#1)'), [1906]);
  assert.deepEqual(prNumbers([], '번호 없는 제목'), []);
  const hub = fakeGitHub({ commits: { [B]: { commit: { message: '직접 올린 커밋' }, parents: [] } }, jobs: [job('화면 시험 — 보드', 'failure')] });
  await runAlert(env(), hub.fetcher);
  const body = hub.writes()[0].body.body;
  assert.match(body, /이 커밋: .bbbbbbb. — PR 없음/);
  assert.match(body, /바로 앞 커밋: 찾지 못함/);
});

test('통과하면 앞선 커밋의 열린 실패 이슈에 다시 통과 댓글만 달고 닫지 않는다', async () => {
  const hub = fakeGitHub({
    ...mergedInto,
    issues: [failIssue(41, A), failIssue(42, B), failIssue(43, C), { number: 44, title: '상관없는 이슈', body: '' }],
    compare: { [A + '...' + B]: 'ahead', [B + '...' + B]: 'identical', [C + '...' + B]: 'behind' }
  });
  const outcome = await runAlert(env({ ALERT_RESULT: 'success' }), hub.fetcher);
  assert.equal(outcome.action, 'pass-commented');
  assert.deepEqual(outcome.issues, [41, 42], '앞선 커밋과 같은 커밋의 이슈에만 단다');
  assert.deepEqual(outcome.skipped.map(s => s.issue), [43], '더 뒤 커밋의 실패 이슈에는 앞 커밋의 통과를 달지 않는다');
  const writes = hub.writes();
  assert.deepEqual(writes.map(w => w.method + ' ' + w.path), ['POST /issues/41/comments', 'POST /issues/42/comments']);
  for (const w of writes) {
    assert.match(w.body.body, /^다시 통과 — 커밋 .bbbbbbb. \(PR #1894\)/);
    assert.ok(w.body.body.includes(marker('pass', B)));
    assert.deepEqual(Object.keys(w.body), ['body'], '상태를 바꾸는 값(닫기)을 보내지 않는다');
  }
  assert.ok(!hub.calls.some(c => ['PATCH', 'PUT', 'DELETE'].includes(c.method)), '이슈를 닫거나 고치지 않는다');
});

test('다시 통과는 한 번만 단다 — 그 뒤 또 실패하면 다음 통과 때 다시 단다', async () => {
  const issues = [failIssue(41, A)];
  const compare = { [A + '...' + B]: 'ahead' };
  const passed = fakeGitHub({ ...mergedInto, issues, compare, comments: { 41: [{ body: '사람 댓글' }, { body: 'x\n' + marker('pass', C) }] } });
  const quiet = await runAlert(env({ ALERT_RESULT: 'success' }), passed.fetcher);
  assert.equal(quiet.action, 'none');
  assert.equal(passed.writes().length, 0, '이미 다시 통과를 적은 이슈에 되풀이하지 않는다');
  const failedAgain = fakeGitHub({ ...mergedInto, issues, compare,
    comments: { 41: [{ body: marker('pass', C) }, { body: marker('fail', A) }, { body: '사람 댓글' }] } });
  const again = await runAlert(env({ ALERT_RESULT: 'success' }), failedAgain.fetcher);
  assert.deepEqual(again.issues, [41]);
  assert.deepEqual(latestState('본문 ' + marker('fail', A), []), { state: 'fail', sha: A });
  assert.deepEqual(latestState('표시 없는 본문', []), { state: 'fail', sha: '' });
});

test('통과: 열린 실패 이슈가 없거나 커밋을 비교하지 못하면 아무것도 쓰지 않는다', async () => {
  const none = fakeGitHub({ ...mergedInto, issues: [{ number: 44, title: '상관없는 이슈', body: '' }] });
  assert.equal((await runAlert(env({ ALERT_RESULT: 'success' }), none.fetcher)).action, 'none');
  assert.equal(none.writes().length, 0);
  const unknown = fakeGitHub({ ...mergedInto, issues: [failIssue(41, A), { number: 45, title: TITLE_PREFIX.main + '사람이 고친 제목', body: '' }] });
  const outcome = await runAlert(env({ ALERT_RESULT: 'success' }), unknown.fetcher);
  assert.equal(outcome.action, 'none');
  assert.deepEqual(outcome.skipped.map(s => s.issue).sort(), [41, 45]);
  assert.equal(unknown.writes().length, 0);
  assert.equal(issueSha({ title: TITLE_PREFIX.main + 'abc1234', body: '표시 없음' }, TITLE_PREFIX.main), 'abc1234', '표시가 없으면 제목의 7자리');
});

test('수동 연습은 [연습] 제목만 쓰고 실제 [당장] 이슈와 섞이지 않는다', async () => {
  assert.equal(alertTitle('rehearsal', B), '[연습] main 화면 시험 실패 — bbbbbbb');
  assert.throws(() => alertTitle('other', B));
  const fail = fakeGitHub({ ...mergedInto, issues: [failIssue(42, B, 'main')], jobs: [job('화면 바뀜 검사', 'failure'), job(AGGREGATE_JOB_NAME, 'failure')] });
  const opened = await runAlert(env({ ALERT_KIND: 'rehearsal' }), fail.fetcher);
  assert.equal(opened.action, 'opened', '실제 이슈가 같은 커밋으로 열려 있어도 연습은 따로 연다');
  assert.equal(fail.writes()[0].body.title, '[연습] main 화면 시험 실패 — bbbbbbb');
  assert.match(fail.writes()[0].body.body, /^\*\*알림 연습\(수동 실행\)이다\. main이 깨진 것이 아니다\.\*\*/);
  assert.match(fail.writes()[0].body.body, /- 화면 바뀜 검사 \(failure\)/);
  const pass = fakeGitHub({ ...mergedInto, issues: [failIssue(42, B, 'main'), failIssue(43, B, 'rehearsal')], compare: { [B + '...' + B]: 'identical' } });
  const commented = await runAlert(env({ ALERT_KIND: 'rehearsal', ALERT_RESULT: 'success' }), pass.fetcher);
  assert.deepEqual(commented.issues, [43], '연습 통과는 연습 이슈에만 적는다');
  const real = fakeGitHub({ ...mergedInto, issues: [failIssue(42, B, 'main'), failIssue(43, B, 'rehearsal')], compare: { [B + '...' + B]: 'identical' } });
  assert.deepEqual((await runAlert(env({ ALERT_RESULT: 'success' }), real.fetcher)).issues, [42], '실제 통과는 연습 이슈를 건드리지 않는다');
});

test('모음 잡이 성공·실패가 아니면(취소·건너뜀) API를 부르지 않는다', async () => {
  for (const result of ['cancelled', 'skipped', '']) {
    const hub = fakeGitHub();
    const outcome = await runAlert(env({ ALERT_RESULT: result }), hub.fetcher);
    assert.equal(outcome.action, 'none');
    assert.equal(hub.calls.length, 0);
    assert.match(summary(outcome), /^알림 없음/);
  }
});

test('실행 정보가 모자라면 멈추고, 실패 메시지와 글에는 토큰이 없다', async () => {
  const unexpected = async () => { throw new Error('API를 불러서는 안 된다'); };
  for (const broken of [{ ALERT_KIND: '' }, { ALERT_KIND: 'toString' }, { GITHUB_SHA: 'bbbbbbb' }, { GITHUB_REPOSITORY: 'no-slash' }, { GITHUB_RUN_ID: '' }, { GITHUB_TOKEN: '' }])
    await assert.rejects(runAlert(env(broken), unexpected), JSON.stringify(broken));
  const denied = fakeGitHub({ ...mergedInto, failing: [/^GET \/issues$/] });
  await assert.rejects(runAlert(env(), denied.fetcher), error => {
    assert.match(error.message, /GitHub API 실패 GET \/issues \(403\)/);
    assert.ok(!error.message.includes(TOKEN), '응답 본문을 메시지에 싣지 않는다');
    return true;
  });
  const hub = fakeGitHub({ ...mergedInto, jobs: [job('화면 시험 — 보드', 'failure')] });
  await runAlert(env(), hub.fetcher);
  assert.ok(hub.calls.every(c => c.auth === 'Bearer ' + TOKEN), '토큰은 인증 머리말로만 보낸다');
  assert.ok(!JSON.stringify(hub.writes().map(w => w.body)).includes(TOKEN));
});

test('이슈·댓글 글은 한글로만 쓴다(한자 없음)', () => {
  const failed = failedJobs([job('화면 시험 — 보드', 'failure')]);
  const texts = [
    failureText({ kind: 'main', sha: B, runUrl: 'https://x/runs/1', failed, here: [1894], before: { sha: A, prs: [1892] } }),
    failureText({ kind: 'rehearsal', sha: B, runUrl: 'https://x/runs/1', failed: [], here: [], before: { sha: '', prs: [] }, repeat: true }),
    passText({ kind: 'main', sha: B, runUrl: 'https://x/runs/1', here: [1894] }),
    passText({ kind: 'rehearsal', sha: B, runUrl: 'https://x/runs/1', here: [] }),
    ...Object.values(TITLE_PREFIX)
  ];
  for (const text of texts) assert.doesNotMatch(text, /\p{Script=Han}/u);
});

test('명령줄 실행: 알릴 일이 없으면 통신 없이 0으로 끝나고, 정보가 모자라면 1로 끝난다', () => {
  const entry = fileURLToPath(new URL('../tools/ci/main-alert.mjs', import.meta.url));
  const run = extra => spawnSync(process.execPath, [entry], {
    encoding: 'utf8', timeout: 20_000,
    env: { ...process.env, ...env({ GITHUB_API_URL: 'http://127.0.0.1:9', GITHUB_STEP_SUMMARY: '', ...extra }) }
  });
  const idle = run({ ALERT_RESULT: 'cancelled' });
  assert.equal(idle.status, 0, idle.stderr);
  assert.match(idle.stdout, /알림 없음/);
  const broken = run({ ALERT_KIND: '' });
  assert.equal(broken.status, 1);
  assert.match(broken.stderr, /main 실패 알림을 보내지 못했다/);
  assert.ok(!(idle.stdout + idle.stderr + broken.stdout + broken.stderr).includes(TOKEN));
});

test('알림 잡은 main push와 수동 연습에서만 돌고, 이슈 쓰기 권한은 그 잡에만 있다', () => {
  const alert = jobBody('main-alert');
  assert.match(alert, /\n    needs: \[preview\]\n/);
  assert.ok(alert.includes("    if: ${{ !cancelled() && ((github.event_name == 'push' && github.ref_name == 'main') || (github.event_name == 'workflow_dispatch' && (inputs.main_alert == 'run' || inputs.main_alert == 'fail'))) }}\n"),
    'PR·예약 실행과 알림을 고르지 않은 수동 실행에서는 돌지 않고, 손으로 취소한 실행도 알리지 않는다');
  assert.match(alert, /\n    permissions:\n      contents: read\n      actions: read\n      pull-requests: read\n      issues: write\n/);
  assert.equal((workflow.match(/^\s*[a-z-]+: write\s*$/gm) || []).length, 1, '쓰기 권한은 알림 잡의 issues 하나뿐이다');
  const top = workflow.slice(workflow.indexOf('\npermissions:\n'), workflow.indexOf('\njobs:\n'));
  assert.doesNotMatch(top, /write/, '워크플로 기본 권한은 읽기 그대로다');
  const secrets = [...new Set([...workflow.matchAll(/secrets\.([A-Za-z0-9_]+)/g)].map(m => m[1]))].sort();
  assert.deepEqual(secrets, ['GITHUB_TOKEN', 'RUNNER_PICKER_TOKEN'], '새 비밀값을 요구하지 않는다');
  assert.ok(alert.includes('GITHUB_TOKEN: ${{ github.token }}'));
  assert.ok(alert.includes("ALERT_KIND: ${{ github.event_name == 'push' && 'main' || 'rehearsal' }}"));
  assert.ok(alert.includes('ALERT_RESULT: ${{ needs.preview.result }}'));
  assert.match(alert, /run: node tools\/ci\/main-alert\.mjs/);
  assert.match(alert, /sparse-checkout: tools\/ci/);
  const aggregateNeeds = jobBody('preview').match(/\n    needs: \[([^\]]+)\]/)[1];
  assert.ok(!aggregateNeeds.includes('main-alert'), '필수 검사(모음 잡)는 알림 잡을 기다리지 않는다');
});

test('일부러 실패하는 연습 단계는 수동 실행에서 fail을 골랐을 때만 돌고, 기본값은 알림 없음이다', () => {
  const changes = jobBody('screen-changes');
  assert.match(changes, /        if: \$\{\{ github\.event_name == 'workflow_dispatch' && inputs\.main_alert == 'fail' \}\}\n        run: \|\n[^\n]+\n          exit 1\n/);
  assert.equal((changes.match(/exit 1/g) || []).length, 1);
  const inputs = workflow.slice(workflow.indexOf('  workflow_dispatch:\n'), workflow.indexOf('\npermissions:\n'));
  assert.match(inputs, /      main_alert:\n(?:.*\n)*?        type: choice\n        default: none\n        options:\n          - none\n          - run\n          - fail\n/);
});
