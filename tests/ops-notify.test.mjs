import { listenOnSafePort } from './helpers/safe-port.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createOpsNotifier, shapeOpsEvent, audienceForRole, OPS_NOTIFY_KEY_HEADER, OPS_NOTIFY_USER_AGENT, OPS_SITE } from '../server/ops-notify.js';
import { createFeedbackService } from '../server/feedback-service.js';
import { createCommunityService } from '../server/community-service.js';
import { createV5StoryBookService } from '../server/v5-story-book-service.js';
import { createMemoryV5StoryBooksRepo } from '../server/testing/memory-v5-story-books-repo.js';
import { createMemoryCommunityRepo } from '../server/testing/memory-community-repo.js';
import { createMemoryFeedbackRepo } from '../server/testing/memory-feedback-repo.js';
import { ROLE_ADMIN, ROLE_AI_CUSTOMER, ROLE_TESTER } from '../server/admin-roles.js';

// 모든 주소·키는 가짜다. 실제 수신 주소로는 나가지 않는다(fetch 를 가짜로 바꾼다).
const PRODUCT = 'lovetree-test';
const KEY = 'fake-key-for-test';
const FAKE_URL = 'https://ops.example.test/api/ops/notify-event';
const ENV = { LOVETREE_OPS_NOTIFY_URL: FAKE_URL, LOVETREE_OPS_NOTIFY_KEY: KEY };
const BODY_KEYS = ['audience', 'kind', 'site', 'source_id', 'title'];

// 시계를 가짜로 바꾼다: 등록된 타이머는 시험이 원하는 때 직접 돌린다.
function fakeClock() {
  const timers = [];
  return {
    setTimer(fn, ms) {
      const timer = { fn, ms, done: false, unref() { return this; } };
      timers.push(timer);
      return timer;
    },
    clearTimer(timer) { if (timer) timer.done = true; },
    waiting() { return timers.filter((timer) => !timer.done).map((timer) => timer.ms); },
    // 아직 안 돈 타이머 가운데 ms 가 같은 것 하나를 돌린다. 돌린 콜백의 결과(promise)를 돌려준다.
    fire(ms) {
      const timer = timers.find((item) => !item.done && item.ms === ms);
      assert.ok(timer, `대기 중인 ${ms}ms 타이머가 없습니다`);
      timer.done = true;
      const result = timer.fn();
      return flush().then(() => result);
    }
  };
}
async function flush() {
  for (let i = 0; i < 6; i += 1) await new Promise((resolve) => setImmediate(resolve));
}
const quiet = { setTimer: () => ({ unref() {} }), clearTimer: () => {} };

// 가짜 fetch: 받은 요청을 calls 에 쌓고, respond 가 정한 응답을 돌려준다.
function recordingFetch(respond = () => ({ status: 202 })) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return respond(calls.length, init);
  };
  return { calls, fetchImpl };
}
// 응답하지 않는 가짜 fetch: 신호(abort)를 받아야 끝난다. 시간 초과 흉내.
const hangingFetch = (counter = { n: 0 }) => (_url, init) => {
  counter.n += 1;
  return new Promise((_resolve, reject) => {
    init.signal.addEventListener('abort', () => reject(new Error('aborted')));
  });
};

function serviceWith(notifier, roles = {}) {
  const feedbackRepo = createMemoryFeedbackRepo();
  const admin = { roleFor: async (principal) => roles[principal.subjectId] ?? null };
  const service = createFeedbackService({ feedbackRepo, productId: PRODUCT, admin, opsNotify: notifier });
  return { feedbackRepo, service };
}
const opinion = (subjectId) => ({ principal: { productId: PRODUCT, subjectId }, category: 'bug', body: '저장 확인 본문' });

async function receiver(status = 202) {
  const seen = [];
  const server = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      seen.push({ url: req.url, headers: req.headers, body: raw });
      res.writeHead(status);
      res.end();
    });
  });
  await listenOnSafePort(server, '127.0.0.1');
  return {
    url: `http://127.0.0.1:${server.address().port}/api/ops/notify-event`,
    seen,
    close: () => new Promise((resolve) => server.close(resolve))
  };
}

// 시험 1: 새 의견 → 본문 다섯 칸, 헤더 둘뿐, POST, 주소 그대로.
test('시험 1: 새 의견은 POST 로 다섯 칸 본문과 헤더 두 개만 보낸다', async () => {
  const { calls, fetchImpl } = recordingFetch();
  const notify = createOpsNotifier({ env: ENV, fetchImpl, ...quiet });
  const result = await notify.notify({ kind: 'feedback_new', audience: 'real', sourceId: 'fb-12' });

  assert.equal(result.sent, true);
  assert.equal(calls.length, 1);
  const { url, init } = calls[0];
  assert.equal(url, FAKE_URL, '쿼리 문자열을 붙이지 않는다');
  assert.equal(init.method, 'POST');
  assert.deepEqual(Object.keys(init.headers).map((name) => name.toLowerCase()).sort(), ['content-type', 'user-agent', OPS_NOTIFY_KEY_HEADER.toLowerCase()].sort());
  assert.equal(init.headers['user-agent'], 'padiem-lovetree-ops/1.0');
  assert.equal(OPS_NOTIFY_USER_AGENT, 'padiem-lovetree-ops/1.0');
  assert.equal(init.headers['content-type'], 'application/json');
  assert.equal(init.headers[OPS_NOTIFY_KEY_HEADER], KEY);
  assert.deepEqual(JSON.parse(init.body), { site: OPS_SITE, kind: 'feedback_new', audience: 'real', title: '새 의견 1건', source_id: 'fb-12' });
  assert.ok(Buffer.byteLength(init.body) <= 4096);
});

test('시험 1(실제 수신 경로): 받는 쪽 요청에 우리가 붙인 헤더만 있고 쿠키·인증·출처는 없다', async (t) => {
  const rx = await receiver(202);
  t.after(() => rx.close());
  const notify = createOpsNotifier({ env: { LOVETREE_OPS_NOTIFY_URL: rx.url, LOVETREE_OPS_NOTIFY_KEY: KEY }, ...quiet });
  assert.equal((await notify.notify({ kind: 'feedback_append', audience: 'ai', sourceId: 'fb-30' })).sent, true);
  assert.equal(rx.seen.length, 1);
  const got = rx.seen[0];
  assert.equal(got.url, '/api/ops/notify-event');
  assert.equal(got.headers[OPS_NOTIFY_KEY_HEADER.toLowerCase()], KEY);
  assert.equal(got.headers['content-type'], 'application/json');
  assert.equal(got.headers['user-agent'], 'padiem-lovetree-ops/1.0');
  for (const name of ['cookie', 'authorization', 'origin']) assert.equal(got.headers[name], undefined, name);
  assert.deepEqual(Object.keys(JSON.parse(got.body)).sort(), BODY_KEYS);
  assert.equal(JSON.parse(got.body).title, '의견에 덧붙임 1건');
});

// 시험 2: 글쓴이가 AI 명예회원이면 audience 가 ai.
test('시험 2: AI 명예회원이 쓴 글은 audience 가 ai, 실제 회원은 real', async () => {
  const sent = [];
  const notifier = { notify: async (event) => { sent.push(event); return { sent: true }; } };
  const { service } = serviceWith(notifier, { ai: ROLE_AI_CUSTOMER, real: null });
  await service.submit(opinion('ai'));
  await service.submit(opinion('real'));
  await service.createJournal({ principal: { productId: PRODUCT, subjectId: 'ai' }, title: '오늘 일지', body: '내용', score: 4 });
  assert.deepEqual(sent.map((event) => [event.kind, event.audience]), [['feedback_new', 'ai'], ['feedback_new', 'real'], ['feedback_new', 'ai']]);
  for (const event of sent) {
    assert.match(event.sourceId, /^fb-\d+$/, '내부 번호는 fb- 접두사로 보낸다');
    assert.equal('title' in event, false, '제목은 호출하는 쪽이 정하지 않는다');
  }
  assert.equal(audienceForRole(ROLE_AI_CUSTOMER), 'ai');
  assert.equal(audienceForRole(ROLE_ADMIN), 'real');
  assert.equal(audienceForRole(null), 'real');
  assert.equal(audienceForRole(ROLE_TESTER), null, '시험 계정은 알리지 않는다');
});

// 시험 3: 신고 → 기본은 feedback_new 와 "[신고] 새 신고 1건", 설정이 report_new 면 그 종류.
test('시험 3: 신고는 기본으로 feedback_new 와 "[신고] 새 신고 1건" 으로 간다', async () => {
  const { calls, fetchImpl } = recordingFetch();
  const notify = createOpsNotifier({ env: ENV, fetchImpl, ...quiet });
  assert.equal((await notify.notify({ kind: 'report', audience: 'real', sourceId: 'rp-abc_1' })).sent, true);
  assert.deepEqual(JSON.parse(calls[0].init.body), { site: OPS_SITE, kind: 'feedback_new', audience: 'real', title: '[신고] 새 신고 1건', source_id: 'rp-abc_1' });
});

test('시험 3: LOVETREE_OPS_NOTIFY_REPORT_KIND=report_new 면 report_new 와 "새 신고 1건"(다른 값은 기본)', async () => {
  const on = recordingFetch();
  const notifyOn = createOpsNotifier({ env: { ...ENV, LOVETREE_OPS_NOTIFY_REPORT_KIND: 'report_new' }, fetchImpl: on.fetchImpl, ...quiet });
  await notifyOn.notify({ kind: 'report', audience: 'ai', sourceId: 'rp-9' });
  assert.deepEqual(JSON.parse(on.calls[0].init.body), { site: OPS_SITE, kind: 'report_new', audience: 'ai', title: '새 신고 1건', source_id: 'rp-9' });

  const other = recordingFetch();
  const notifyOther = createOpsNotifier({ env: { ...ENV, LOVETREE_OPS_NOTIFY_REPORT_KIND: 'whatever' }, fetchImpl: other.fetchImpl, ...quiet });
  await notifyOther.notify({ kind: 'report', audience: 'real', sourceId: 'rp-10' });
  assert.equal(JSON.parse(other.calls[0].init.body).kind, 'feedback_new');
});

// 시험 4: 받는 문이 죽어 있어도 저장은 바로 끝나고, 응답이 기다리지 않는다.
test('시험 4: 받는 문이 응답하지 않아도 의견 저장은 바로 성공한다', async () => {
  const clock = fakeClock();
  const notify = createOpsNotifier({ env: ENV, fetchImpl: hangingFetch(), setTimer: clock.setTimer, clearTimer: clock.clearTimer });
  const { service, feedbackRepo } = serviceWith(notify, { real: null });
  let guard;
  const started = performance.now(); // 경과 시간은 단조 시계로 잰다(벽시계는 실행기에서 뛴다)
  const saved = await Promise.race([
    service.submit(opinion('real')),
    new Promise((_resolve, reject) => { guard = setTimeout(() => reject(new Error('저장이 받는 문을 기다렸습니다')), 1000); })
  ]);
  clearTimeout(guard);
  assert.equal(saved.status, 'received');
  assert.equal(feedbackRepo.rows.length, 1);
  assert.ok(performance.now() - started < 1000);
  // 3초 시간 초과가 나도 저장 결과는 그대로이고, 30초 뒤 다시 보내기만 남는다.
  await clock.fire(3000);
  assert.deepEqual(clock.waiting(), [30000]);
  assert.equal(feedbackRepo.rows.length, 1);
});

// 시험 5: 주소나 키가 없으면 아무것도 보내지 않는다.
test('시험 5: 주소나 키가 없으면 아무것도 보내지 않는다(옛 LT_ 이름도 읽지 않는다)', async () => {
  const { calls, fetchImpl } = recordingFetch();
  const missing = [
    {},
    { LOVETREE_OPS_NOTIFY_URL: FAKE_URL },
    { LOVETREE_OPS_NOTIFY_KEY: KEY },
    { LOVETREE_OPS_NOTIFY_URL: '', LOVETREE_OPS_NOTIFY_KEY: KEY },
    { LT_OPS_NOTIFY_URL: FAKE_URL, LT_OPS_NOTIFY_KEY: KEY }
  ];
  for (const env of missing) {
    const notify = createOpsNotifier({ env, fetchImpl, ...quiet });
    assert.equal(notify.enabled, false);
    assert.equal((await notify.notify({ kind: 'feedback_new', audience: 'real', sourceId: 'fb-1' })).reason, 'disabled');
  }
  const { service } = serviceWith(createOpsNotifier({ env: {}, fetchImpl, ...quiet }), { real: null });
  await service.submit(opinion('real'));
  await flush();
  assert.equal(calls.length, 0);
  assert.equal(createOpsNotifier({ env: ENV, fetchImpl, ...quiet }).enabled, true);
});

// 시험 6: 본문에 의견 내용·이름·이메일·아이디가 없다.
test('시험 6: 받는 문 본문에는 의견 내용·이름·이메일·아이디가 없다', async () => {
  const { calls, fetchImpl } = recordingFetch();
  const notify = createOpsNotifier({ env: ENV, fetchImpl, ...quiet });
  const admin = { roleFor: async () => null };
  const feedbackRepo = createMemoryFeedbackRepo();
  const service = createFeedbackService({ feedbackRepo, productId: PRODUCT, admin, opsNotify: notify, nameOf: async () => '홍길동' });
  await service.submit({
    principal: { productId: PRODUCT, subjectId: 'subject-secret-777' },
    category: 'bug',
    body: '비밀내용XYZ 이고 메일은 someone@example.test 입니다'
  });
  await flush();
  assert.equal(calls.length, 1);
  const raw = calls[0].init.body;
  for (const secret of ['비밀내용XYZ', '홍길동', 'someone@example.test', 'subject-secret-777']) {
    assert.equal(raw.includes(secret), false, `본문에 ${secret} 가 있습니다`);
  }
  assert.deepEqual(Object.keys(JSON.parse(raw)).sort(), BODY_KEYS);
});

// 시험 7: 503·시간 초과는 30초·5분 뒤에 다시(모두 세 번), 400·401 은 다시 보내지 않는다.
test('시험 7: 503 은 30초·5분 뒤 다시 보내 모두 세 번까지만 보낸다', async () => {
  const clock = fakeClock();
  const { calls, fetchImpl } = recordingFetch(() => ({ status: 503 }));
  const notify = createOpsNotifier({ env: ENV, fetchImpl, setTimer: clock.setTimer, clearTimer: clock.clearTimer });
  const first = await notify.notify({ kind: 'feedback_new', audience: 'real', sourceId: 'fb-7' });
  assert.equal(first.sent, false);
  assert.equal(calls.length, 1);
  assert.deepEqual(clock.waiting(), [30000]);
  await clock.fire(30000);
  assert.equal(calls.length, 2);
  assert.deepEqual(clock.waiting(), [300000]);
  await clock.fire(300000);
  assert.equal(calls.length, 3);
  assert.deepEqual(clock.waiting(), [], '네 번째는 없다');
});

test('시험 7: 시간 초과도 같은 순서로 다시 보내고 세 번에서 멈춘다', async () => {
  const clock = fakeClock();
  const counter = { n: 0 };
  const notify = createOpsNotifier({ env: ENV, fetchImpl: hangingFetch(counter), setTimer: clock.setTimer, clearTimer: clock.clearTimer });
  const p1 = notify.notify({ kind: 'feedback_new', audience: 'real', sourceId: 'fb-8' });
  await clock.fire(3000);
  assert.equal((await p1).sent, false);
  assert.deepEqual(clock.waiting(), [30000]);
  const p2 = clock.fire(30000);
  await clock.fire(3000);
  await p2;
  assert.deepEqual(clock.waiting(), [300000]);
  const p3 = clock.fire(300000);
  await clock.fire(3000);
  await p3;
  assert.equal(counter.n, 3);
  assert.deepEqual(clock.waiting(), []);
});

test('시험 7: 400·401 은 한 번만 보내고 다시 보내지 않는다', async () => {
  for (const status of [400, 401]) {
    const clock = fakeClock();
    const { calls, fetchImpl } = recordingFetch(() => ({ status }));
    const notify = createOpsNotifier({ env: ENV, fetchImpl, setTimer: clock.setTimer, clearTimer: clock.clearTimer });
    const result = await notify.notify({ kind: 'feedback_new', audience: 'real', sourceId: 'fb-9' });
    assert.equal(result.sent, false, String(status));
    assert.equal(calls.length, 1, String(status));
    assert.deepEqual(clock.waiting(), [], String(status));
  }
});

test('202 가 오면 한 번에 끝나고 예약할 것이 없다', async () => {
  const clock = fakeClock();
  const { calls, fetchImpl } = recordingFetch(() => ({ status: 202 }));
  const notify = createOpsNotifier({ env: ENV, fetchImpl, setTimer: clock.setTimer, clearTimer: clock.clearTimer });
  assert.equal((await notify.notify({ kind: 'feedback_new', audience: 'real', sourceId: 'fb-10' })).sent, true);
  assert.equal(calls.length, 1);
  assert.deepEqual(clock.waiting(), []);
});

test('잘못된 알림 값은 보내지 않는다(종류·대상층·내부 번호 모양)', async () => {
  const { calls, fetchImpl } = recordingFetch();
  const notify = createOpsNotifier({ url: FAKE_URL, key: KEY, fetchImpl, ...quiet });
  const bad = [
    { kind: 'report_new', audience: 'real', sourceId: 'rp-1' },
    { kind: 'feedback_new', audience: 'guest', sourceId: 'fb-1' },
    { kind: 'feedback_new', audience: 'real', sourceId: 'fb 1' },
    { kind: 'feedback_new', audience: 'real', sourceId: '' },
    { kind: 'feedback_new', audience: 'real', sourceId: 'x'.repeat(129) }
  ];
  for (const event of bad) assert.equal((await notify.notify(event)).sent, false);
  assert.equal(calls.length, 0);
});

// #1917 47번 시험을 새 모양으로 옮긴다: 같은 번호라도 종류가 다르면 따로, 같은 종류·대상·번호면 한 번만.
test('#1917 47번: 같은 번호라도 알림 종류가 다르면 따로 보내고, 종류·대상·번호가 같을 때만 중복으로 본다', async () => {
  const { calls, fetchImpl } = recordingFetch();
  const notify = createOpsNotifier({ env: ENV, fetchImpl, ...quiet });
  assert.equal((await notify.notify({ kind: 'feedback_new', audience: 'real', sourceId: 'fb-5' })).sent, true);
  assert.equal((await notify.notify({ kind: 'feedback_append', audience: 'real', sourceId: 'fb-5' })).sent, true);
  assert.equal((await notify.notify({ kind: 'feedback_append', audience: 'real', sourceId: 'fb-6' })).sent, true);
  assert.equal((await notify.notify({ kind: 'feedback_append', audience: 'real', sourceId: 'fb-6' })).reason, 'duplicate');
  assert.deepEqual(calls.map((call) => JSON.parse(call.init.body).kind), ['feedback_new', 'feedback_append', 'feedback_append']);
});

// 신고 저장 뒤 알림: 나무 공유 신고는 rp- 번호로 가고, 시험 계정이 한 신고는 보내지 않는다.
test('신고 저장 뒤 운영 알림: 나무 공유 신고는 rp- 번호로 보내고 시험 계정 신고는 보내지 않는다', async () => {
  const { calls, fetchImpl } = recordingFetch();
  const notify = createOpsNotifier({ env: ENV, fetchImpl, ...quiet });
  const shareId = 'share_0123456789abcdefghij';
  let n = 0;
  const communityRepo = {
    async isHiddenShare() { return false; },
    async isBlocked() { return false; },
    async createReport(input) { return { id: input.reportId, status: 'open', createdAt: '2026-12-03T00:00:00.000Z' }; }
  };
  const shareRepo = { async load() { return { shareId, status: 'active', subjectId: 'owner', treeId: 't1' }; } };
  const roles = { ai: ROLE_AI_CUSTOMER, tester: ROLE_TESTER };
  const admin = { roleFor: async ({ subjectId }) => roles[subjectId] ?? null };
  const service = createCommunityService({
    communityRepo, shareRepo, workspaceRepo: {}, productId: PRODUCT, admin,
    makeId: () => `report-${++n}`, opsNotify: notify
  });
  await service.report('real', shareId, '신고 사유 본문', 'key-1');
  await service.report('ai', shareId, '다른 사유', 'key-2');
  await service.report('tester', shareId, '시험 신고', 'key-3');
  await flush();
  const sent = calls.map((call) => JSON.parse(call.init.body));
  assert.deepEqual(sent.map((body) => [body.kind, body.audience, body.source_id, body.title]), [
    ['feedback_new', 'real', 'rp-report-1', '[신고] 새 신고 1건'],
    ['feedback_new', 'ai', 'rp-report-2', '[신고] 새 신고 1건']
  ]);
  assert.equal(JSON.stringify(sent).includes('신고 사유 본문'), false, '신고 사유는 보내지 않는다');
});

test('#3135 이야기책 신고도 저장한 번호와 신고한 사람의 종류로 한 번만 알린다', async () => {
  const { calls, fetchImpl } = recordingFetch();
  const opsNotify = createOpsNotifier({ env: ENV, fetchImpl, ...quiet });
  const repo = createMemoryV5StoryBooksRepo();
  const communityRepo = createMemoryCommunityRepo();
  const bookId = 'sb.' + 'b'.repeat(43);
  await repo.insert({ productId: PRODUCT, bookId, treeId: 'tree', subjectId: 'owner', book: { title: '책 제목', moments: [] } });
  const admin = { roleFor: async ({ subjectId }) => ({ tester: ROLE_TESTER, ai: ROLE_AI_CUSTOMER })[subjectId] ?? null };
  const service = createV5StoryBookService({ repo, communityRepo, productId: PRODUCT, opsNotify, admin });
  const report = subjectId => service.report({ subjectId, bookId, reason: '확인할 내용', clientKey: 'request-' + subjectId });
  const first = await report('reader');
  assert.equal((await report('reader')).id, first.id);
  const other = await report('ai');
  await report('tester');
  await flush();
  assert.equal(communityRepo.inspect().reports.length, 3);
  const sent = calls.map(call => JSON.parse(call.init.body));
  assert.deepEqual(sent, [first, other].map(({ id }, index) => ({
    site: OPS_SITE, kind: 'feedback_new', audience: index ? 'ai' : 'real',
    title: '[신고] 새 신고 1건', source_id: 'rp-' + id.replace(/^sb\./, 'sb-')
  })));
  assert.notEqual(sent[0].source_id, sent[1].source_id);
  assert.ok(sent.every(item => !item.source_id.includes(bookId.slice(3))));
});

// #2845: DB 백업·되살리기 시험 실패 알림 — 받는 쪽 종류는 기존 feedback_new 그대로, 제목만 새로 둔다.
test('#2845 백업·되살리기 실패는 기존 알림 종류(feedback_new)와 고정 제목으로 보낸다', () => {
  assert.deepEqual(shapeOpsEvent('backup_failed'), { kind: 'feedback_new', title: '[운영] DB 일일 백업 실패' });
  assert.deepEqual(shapeOpsEvent('restore_check_failed'), { kind: 'feedback_new', title: '[운영] DB 되살리기 시험 실패' });
  const notify = createOpsNotifier({ env: ENV, fetchImpl: recordingFetch().fetchImpl, ...quiet });
  assert.equal(notify.enabled, true);
});

test('AI 일반 창구 시험 실패는 운영 알림 종류(feedback_new)와 고정 제목으로 보낸다', async () => {
  assert.deepEqual(shapeOpsEvent('ai_generic_smoke_failed'), { kind: 'feedback_new', title: '[운영] AI 일반 창구 시험 실패' });
  const { calls, fetchImpl } = recordingFetch();
  const notify = createOpsNotifier({ env: ENV, fetchImpl, ...quiet });
  assert.equal((await notify.notify({ kind: 'ai_generic_smoke_failed', audience: 'real', sourceId: 'ai-generic-smoke-20261219T000000Z' })).sent, true);
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    site: OPS_SITE, kind: 'feedback_new', audience: 'real', title: '[운영] AI 일반 창구 시험 실패', source_id: 'ai-generic-smoke-20261219T000000Z'
  });
});

test('#2845 tools/ops-notify.mjs: .env 의 같은 이름표로 기존 알림 문에 한 줄 보내고 키를 찍지 않는다', async () => {
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const tool = fileURLToPath(new URL('../tools/ops-notify.mjs', import.meta.url));
  const recv = await receiver(202);
  const dir = mkdtempSync(join(tmpdir(), 'lt-ops-notify-'));
  const envPath = join(dir, '.env');
  const CLI_KEY = 'fake-cli-key-do-not-print';
  // 시험기의 로컬 수신 서버가 응답하려면 부모 이벤트 루프가 살아 있어야 한다 — 비동기로 띄운다.
  const run = (args) => promisify(execFile)(process.execPath, [tool, ...args], { encoding: 'utf8' })
    .then((out) => ({ status: 0, stdout: out.stdout, stderr: out.stderr }), (error) => ({ status: error.code ?? 1, stdout: error.stdout ?? '', stderr: error.stderr ?? '' }));
  try {
    writeFileSync(envPath, `LOVETREE_OPS_NOTIFY_URL=${recv.url}\nLOVETREE_OPS_NOTIFY_KEY=${CLI_KEY}\nLOVETREE_OPS_NOTIFY_REPORT_KIND=\n`);
    const ok = await run(['--kind', 'backup_failed', '--source-id', 'daily-backup-20261218T190000Z', '--env', envPath]);
    assert.equal(ok.status, 0);
    assert.match(ok.stdout, /LOVETREE_OPS_NOTIFY=sent/);
    assert.equal(`${ok.stdout}${ok.stderr}`.includes(CLI_KEY), false, '키 값을 출력하지 않는다');
    assert.equal(recv.seen.length, 1);
    assert.equal(recv.seen[0].headers[OPS_NOTIFY_KEY_HEADER.toLowerCase()], CLI_KEY);
    assert.equal(recv.seen[0].headers['user-agent'], OPS_NOTIFY_USER_AGENT);
    assert.deepEqual(JSON.parse(recv.seen[0].body), {
      site: OPS_SITE, kind: 'feedback_new', audience: 'real', title: '[운영] DB 일일 백업 실패', source_id: 'daily-backup-20261218T190000Z'
    });

    // 키가 비면 보내지 않고 조용히 끝난다(같은 .env 이름표를 쓴다).
    writeFileSync(envPath, `LOVETREE_OPS_NOTIFY_URL=${recv.url}\nLOVETREE_OPS_NOTIFY_KEY=\n`);
    const skipped = await run(['--kind', 'restore_check_failed', '--source-id', 'restore-check-20261201T194000Z', '--env', envPath]);
    assert.equal(skipped.status, 0);
    assert.match(skipped.stdout, /LOVETREE_OPS_NOTIFY=skipped/);
    assert.equal(recv.seen.length, 1);

    // .env 가 없어도 스크립트를 막지 않는다(보내지 못함만 남긴다).
    const missing = await run(['--kind', 'restore_check_failed', '--source-id', 'restore-check-20261201T194000Z', '--env', join(dir, 'nope.env')]);
    assert.equal(missing.status, 0);
    assert.match(missing.stdout, /LOVETREE_OPS_NOTIFY=skipped reason=env_unreadable/);

    // 잘못된 인자는 2.
    const bad = await run(['--kind', 'backup_failed', '--source-id', 'bad id', '--env', envPath]);
    assert.equal(bad.status, 2);
  } finally {
    await recv.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
