// #2709 AI 도우미 JSON 모드 네 가지(find·intro·tree_tidy·tree_review)의 일반 창구(POST /v1/tasks/generic) 경로.
// 시험은 모두 가짜 창구 응답으로 돈다(진짜 창구는 부르지 않는다).
//   · 스위치 꺼짐이면 지금 B14 전용 모드 경로 그대로(주소·본문·응답이 바뀌지 않는다).
//   · 켜지면 네 모드 각각의 요청 모양(system·response_schema·reasoning_effort·first_content_ms·user_hash·user_tier).
//   · 지금 서버가 응답을 거르는 검사(id 범위·한도·길이)가 일반 창구 답에도 그대로 도는지(통과·버림).
//   · 시간 초과·400·422·429(limited)·502 처리와 한 번만 보내는지.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAssistJsonHandler, buildTidyRequest, buildIntroRequest, buildReviewRequest, buildFindRequest,
  TIDY_PATH, INTRO_PATH, FIND_PATH, REVIEW_PATH, IMPORT_PATH,
  TIDY_TAGS_PER_MOMENT, TIDY_TAG_MAX_CHARS
} from '../server/ai-assist-json.js';
import {
  ASSIST_GENERIC_TASK_PATH, ASSIST_GENERIC_DEFAULT_FIRST_CONTENT_MS, ASSIST_GENERIC_DEFAULT_REASONING_EFFORT,
  ASSIST_GENERIC_MAX_BYTES, ASSIST_GENERIC_SCHEMA, buildGenericAssistBody, genericAssistEndpoint,
  normalizeFirstContentMs, normalizeReasoningEffort, parseGenericAssistAnswer, requestGenericAssistJson
} from '../server/ai-assist-json-generic.js';
import { ApiError } from '../server/errors.js';

const PRODUCT = 'lovetree-test';
const SUBJECT = 'sub_generic2709';
const B14_URL = 'https://assist.example/api/pilot/v1/tasks/lovetree_assistant';
const GENERIC_URL = 'https://generic.example';
const GENERIC_KEY = '시험키-generic';
const SECRET = '비밀';
const noAuth = async () => { throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.'); };
const auth = async () => ({ productId: PRODUCT, subjectId: SUBJECT });

const m = (id, parentId, title, keywords) => ({
  id, parentId, title, note: '비밀 메모 ' + id, keywords, date: '2026-01-01',
  createdAt: '2026-01-01T00:00:00.000Z', createdOrder: 1,
  url: 'https://www.youtube.com/watch?v=abcdefghijk', mediaMetadata: { title: '영상 제목', channel: '채널' }
});
// 태그 없는 순간 하나(m1, 트리 정리 대상) + 가지가 있는 순간들(분류 점검·소개글 대상).
const ownTree = () => ({
  id: 'tree-own', title: '봄날 모음 트리', subject: '가수',
  moments: [
    m('m1', null, '태그 없는 첫 순간', []),
    m('root', null, '봄날 모음 트리', ['가수:에이']),
    m('brA', 'root', '봄날 가지', ['노래:봄날']),
    m('a1', 'brA', '봄날 무대', ['노래:봄날', '무대:가요제']),
    m('brB', 'root', '달빛 가지', ['노래:달빛']),
    m('b1', 'brB', '달빛 라이브', ['노래:달빛'])
  ]
});
const otherTree = () => ({ id: 'tree-other', title: '남의 트리', moments: [m('o1', null, '남의 순간', [])] });

const envelope = (value) => ({ status: 'ok', text: JSON.stringify(value), attempt_id: 41 });

function world({ genericEnabled = true, legacy = true, answer, mode = 'ok', trees = [ownTree(), otherTree()], findEnabled = true, reviewEnabled = true, unlimited = null, userTierSupport = null } = {}) {
  const calls = [];
  const usage = [];
  const logs = [];
  const fetchImpl = async (url, init) => {
    const payload = JSON.parse(init.body);
    calls.push({ url: String(url), method: init.method, headers: init.headers, payload, body: init.body });
    if (mode === 'timeout') return new Promise((_resolve, reject) => { init.signal.addEventListener('abort', () => reject(new Error('aborted'))); });
    if (typeof mode === 'number') return new Response('upstream error', { status: mode });
    const value = typeof answer === 'function' ? answer(payload, calls.length) : answer;
    return new Response(typeof value === 'string' ? value : JSON.stringify(value), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const handler = createAssistJsonHandler({
    authenticate: auth,
    productId: PRODUCT,
    assistUrl: legacy ? B14_URL : '',
    assistKey: legacy ? '시험키-b14' : '',
    enabled: legacy,
    findEnabled,
    reviewEnabled,
    genericEnabled,
    genericUrl: GENERIC_URL,
    genericKey: GENERIC_KEY,
    genericTimeoutMs: 50,
    userHashSecret: SECRET,
    fetchImpl,
    timeoutMs: 5000,
    loadTrees: async () => trees,
    onUsage: (metric) => usage.push(metric),
    log: (record) => logs.push(record),
    ...(unlimited ? { unlimited } : {}),
    ...(userTierSupport ? { tierSupport: userTierSupport } : {})
  });
  const call = (path, body) => handler({ path, method: 'POST', body: JSON.stringify(body) });
  return { call, calls, usage, logs };
}

const tidyAnswer = { status: 'ok', tag_proposals: [{ moment_id: 'm1', tags: ['노래:봄날', '가수:에이'] }] };

// ── 1. 스위치 꺼짐: 지금 경로 그대로 ─────────────────────────────────────────
test('#2709 스위치가 꺼져 있으면 네 모드 모두 지금 B14 전용 창구로 가고 본문이 바뀌지 않는다', async () => {
  const w = world({ genericEnabled: false, answer: JSON.stringify(tidyAnswer) });
  const res = await w.call(TIDY_PATH, { tree_id: 'tree-own' });
  assert.equal(w.calls.length, 1);
  assert.equal(w.calls[0].url, B14_URL, '일반 창구로 가지 않는다');
  assert.equal(w.calls[0].payload.mode, 'tree_tidy', '지금 B14 본문(mode·user_hash) 그대로');
  assert.ok(w.calls[0].payload.tidy);
  assert.match(w.calls[0].payload.user_hash, /^[0-9a-f]{64}$/);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body.proposals, [{ moment_id: 'm1', tags: ['노래:봄날', '가수:에이'] }]);
});

test('#2709 스위치가 켜져 있어도 find·tree_review 스위치가 꺼져 있으면 지금처럼 막는다', async () => {
  const off = world({ findEnabled: false, reviewEnabled: false, answer: envelope({ status: 'ok', tag_proposals: [] }) });
  const findRes = await off.call(FIND_PATH, { query: '봄날' });
  assert.equal(findRes.status, 503);
  assert.equal(findRes.body.error.code, 'find_unavailable');
  const reviewRes = await off.call(REVIEW_PATH, { tree_id: 'tree-own' });
  assert.equal(reviewRes.status, 503);
  assert.equal(reviewRes.body.error.code, 'review_off');
  assert.equal(off.calls.length, 0, '창구도 부르지 않는다');
});

test('#2709 스위치가 켜져 있어도 import_sort 는 이 경로를 타지 않는다', async () => {
  const w = world({ answer: envelope({ status: 'ok', trees: [], tag_suggestions: [] }) });
  await w.call(IMPORT_PATH, { items: [{ key: 'v0', title: '영상 하나' }] });
  assert.equal(w.calls[0].url, B14_URL, 'import_sort 는 지금 그대로');
  assert.equal(w.calls[0].payload.mode, 'import_sort');
});

// ── 2. 켜짐: 네 모드 요청 모양 ────────────────────────────────────────────────
test('#2709 켜지면 tree_tidy 요청이 일반 창구 모양(주소·머리글·system·response_schema·low·10초)이다', async () => {
  const w = world({ answer: envelope(tidyAnswer) });
  const res = await w.call(TIDY_PATH, { tree_id: 'tree-own' });
  assert.equal(w.calls.length, 1);
  const sent = w.calls[0];
  assert.equal(sent.url, GENERIC_URL + ASSIST_GENERIC_TASK_PATH);
  assert.equal(sent.method, 'POST');
  assert.equal(sent.headers['x-padiem-app-id'], 'lovetree');
  assert.equal(sent.headers['x-padiem-app-key'], GENERIC_KEY);
  assert.deepEqual(Object.keys(sent.payload).sort(), ['first_content_ms', 'messages', 'reasoning_effort', 'response_schema', 'system', 'user_hash']);
  assert.equal(sent.payload.reasoning_effort, ASSIST_GENERIC_DEFAULT_REASONING_EFFORT);
  assert.equal(sent.payload.first_content_ms, ASSIST_GENERIC_DEFAULT_FIRST_CONTENT_MS);
  assert.equal(sent.payload.first_content_ms, 10_000, '기본 첫 내용 10초');
  assert.match(sent.payload.user_hash, /^[0-9a-f]{64}$/, '서버가 만든 user_hash');
  assert.ok(sent.payload.system.includes('tag_proposals'));
  assert.deepEqual(sent.payload.response_schema.required, ['status', 'tag_proposals']);
  assert.deepEqual(sent.payload.messages.map((x) => x.role), ['user']);
  const content = JSON.parse(sent.payload.messages[0].content);
  assert.deepEqual(Object.keys(content), ['tidy'], 'B14 본문에서 mode·user_hash 를 뺀 자료만 싣는다');
  assert.deepEqual(content.tidy.moments.map((x) => x.id), ['m1'], '태그 없는 순간만');
  assert.equal(content.tidy.limits.max_tags_per_moment, TIDY_TAGS_PER_MOMENT);
  assert.equal(content.tidy.limits.tag_max_chars, TIDY_TAG_MAX_CHARS);
  assert.ok(!sent.payload.messages[0].content.includes('남의'), '다른 사람 자료는 싣지 않는다');
  assert.ok(Buffer.byteLength(sent.body, 'utf8') <= 64 * 1024, '요청은 64KB 안');
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body.proposals, tidyAnswer.tag_proposals);
});

test('#2709 켜지면 intro 요청이 소개글 모양(kinds·blurb_proposals)이다', async () => {
  const w = world({ answer: envelope({ status: 'ok', blurb_proposals: [{ kind: 'tree_intro', text: '봄날의 노래를 모은 트리예요.' }] }) });
  const res = await w.call(INTRO_PATH, { tree_id: 'tree-own' });
  const sent = w.calls[0];
  assert.equal(sent.url, GENERIC_URL + ASSIST_GENERIC_TASK_PATH);
  assert.deepEqual(sent.payload.response_schema.required, ['status', 'blurb_proposals']);
  assert.deepEqual(sent.payload.response_schema.properties.blurb_proposals.items.properties.kind.enum, ['tree_intro', 'book_opening', 'share_line']);
  const content = JSON.parse(sent.payload.messages[0].content);
  assert.deepEqual(Object.keys(content), ['intro']);
  assert.deepEqual(content.intro.kinds, ['tree_intro', 'book_opening', 'share_line']);
  assert.ok(content.intro.moments.length > 0);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body.proposals, [{ kind: 'tree_intro', text: '봄날의 노래를 모은 트리예요.' }]);
  assert.deepEqual(res.body.kinds, ['tree_intro', 'book_opening', 'share_line']);
});

test('#2709 켜지면 tree_review 요청이 분류 점검 모양(findings·proposals)이다', async () => {
  const answer = { status: 'ok', findings: [{ kind: 'tag_mismatch', moment_ids: ['a1'], branch_id: null, reason: '태그가 가지와 달라요.' }], proposals: [{ type: 'branch_move', moment_id: 'b1', branch_id: 'brA' }] };
  const w = world({ answer: envelope(answer) });
  const res = await w.call(REVIEW_PATH, { tree_id: 'tree-own' });
  const sent = w.calls[0];
  assert.equal(sent.url, GENERIC_URL + ASSIST_GENERIC_TASK_PATH);
  assert.deepEqual(sent.payload.response_schema.required, ['status', 'findings', 'proposals']);
  assert.deepEqual(sent.payload.response_schema.properties.findings.items.properties.kind.enum, ['mixed_branch', 'scattered_moments', 'tag_mismatch']);
  const content = JSON.parse(sent.payload.messages[0].content);
  assert.deepEqual(Object.keys(content).sort(), ['locale', 'review'], 'mode·user_hash 는 봉투로 뺀다');
  assert.equal(content.locale, 'ko');
  assert.match(sent.payload.system, /reason 은 요청의 locale 이 en 이면 영어, ko 면 한국어/, '점검 이유도 화면 언어로 쓰라고 알린다');
  assert.deepEqual(content.review.branches.map((b) => b.id), ['brA', 'brB']);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body.findings, answer.findings);
  assert.deepEqual(res.body.proposals, answer.proposals);
});

test('#2709 켜지면 find 요청이 찾기 모양(results)이고 지금 그대로 oEmbed로 실제 영상만 남긴다', async () => {
  const answer = { ok: true, results: [{ url: 'https://www.youtube.com/watch?v=zyxwvutsrqp', why: '봄날 노래' }], partial: false };
  const w = world({ answer: envelope(answer) });
  const oembed = { metadata: async (videoId) => ({ title: '영상 제목 ' + videoId, authorName: '채널 이름', thumbnailUrl: 'https://i.example/t.jpg' }) };
  const handler = createAssistJsonHandler({
    authenticate: auth, productId: PRODUCT, assistUrl: B14_URL, assistKey: 'b14', enabled: true,
    findEnabled: true, genericEnabled: true, genericUrl: GENERIC_URL, genericKey: GENERIC_KEY,
    userHashSecret: SECRET, oembedClient: oembed, timeoutMs: 5000,
    loadTrees: async () => [ownTree()],
    fetchImpl: async (url, init) => { w.calls.push({ url: String(url), headers: init.headers, payload: JSON.parse(init.body) }); return new Response(JSON.stringify(envelope(answer)), { status: 200 }); },
    log: () => {}
  });
  const res = await handler({ path: FIND_PATH, method: 'POST', body: JSON.stringify({ query: '봄날 노래' }) });
  const sent = w.calls[0];
  assert.equal(sent.url, GENERIC_URL + ASSIST_GENERIC_TASK_PATH);
  assert.deepEqual(sent.payload.response_schema.required, ['ok', 'results', 'partial']);
  const content = JSON.parse(sent.payload.messages[0].content);
  assert.deepEqual(Object.keys(content), ['find']);
  assert.equal(content.find.query, '봄날 노래');
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body.items.map((item) => item.videoId), ['zyxwvutsrqp']);
  assert.equal(res.body.items[0].title, '영상 제목 zyxwvutsrqp');
  assert.equal(res.body.partial, false);
});

// ── 3. reasoning_effort·first_content_ms 는 러브트리가 정한다 ─────────────────
test('#2709 reasoning_effort·first_content_ms 는 환경값으로 바꾸고, 모르는 값은 기본(low·10초)으로 돌린다', async () => {
  assert.equal(normalizeReasoningEffort('high'), 'high');
  assert.equal(normalizeReasoningEffort(' MIDIUM '), 'low');
  assert.equal(normalizeReasoningEffort(''), 'low');
  assert.equal(normalizeFirstContentMs('4500'), 4500);
  assert.equal(normalizeFirstContentMs('10'), 1_000, '1초 아래로는 내리지 않는다');
  assert.equal(normalizeFirstContentMs('90000'), 30_000, '30초 위로는 올리지 않는다');
  assert.equal(normalizeFirstContentMs('곧'), 10_000);
  const w = world({ answer: envelope(tidyAnswer) });
  const handler = createAssistJsonHandler({
    authenticate: auth, productId: PRODUCT, assistUrl: B14_URL, assistKey: 'b14', enabled: true,
    genericEnabled: true, genericUrl: GENERIC_URL, genericKey: GENERIC_KEY,
    genericReasoningEffort: 'medium', genericFirstContentMs: '15000',
    userHashSecret: SECRET, fetchImpl: async (url, init) => { w.calls.push({ url: String(url), payload: JSON.parse(init.body) }); return new Response(JSON.stringify(envelope(tidyAnswer)), { status: 200 }); },
    loadTrees: async () => [ownTree()], log: () => {}
  });
  await handler({ path: TIDY_PATH, method: 'POST', body: JSON.stringify({ tree_id: 'tree-own' }) });
  assert.equal(w.calls[0].payload.reasoning_effort, 'medium');
  assert.equal(w.calls[0].payload.first_content_ms, 15_000);
});

test('#2709 user_tier·user_hash 는 서버가 정한 값만 보낸다(브라우저가 보낸 값은 쓰지 않는다)', async () => {
  const w = world({ answer: envelope(tidyAnswer), unlimited: { userTier: async () => 'max' } });
  await w.call(TIDY_PATH, { tree_id: 'tree-own', user_tier: 'unlimited', user_hash: 'f'.repeat(64) });
  const sent = w.calls[0].payload;
  assert.equal(sent.user_tier, 'max', '서버가 정한 등급만');
  assert.match(sent.user_hash, /^[0-9a-f]{64}$/);
  assert.notEqual(sent.user_hash, 'f'.repeat(64), '브라우저가 보낸 해시는 쓰지 않는다');
});

test('#2709 일반 창구가 user_tier 를 모르는 필드라며 400 하면 필드 없이 한 번만 다시 보낸다', async () => {
  const calls = [];
  const support = { shouldSend: () => true, markUnsupported: () => { support.unsupported = true; }, markSupported: () => {} };
  const handler = createAssistJsonHandler({
    authenticate: auth, productId: PRODUCT, assistUrl: B14_URL, assistKey: 'b14', enabled: true,
    genericEnabled: true, genericUrl: GENERIC_URL, genericKey: GENERIC_KEY, userHashSecret: SECRET,
    unlimited: { userTier: async () => 'max' }, tierSupport: support, loadTrees: async () => [ownTree()], log: () => {},
    fetchImpl: async (url, init) => {
      const payload = JSON.parse(init.body);
      calls.push(payload);
      if (payload.user_tier) {
        return new Response(JSON.stringify({ error: { details: [{ field: 'user_tier', reason: 'unknown_field' }] } }), { status: 400 });
      }
      return new Response(JSON.stringify(envelope(tidyAnswer)), { status: 200 });
    }
  });
  const res = await handler({ path: TIDY_PATH, method: 'POST', body: JSON.stringify({ tree_id: 'tree-own' }) });
  assert.equal(calls.length, 2);
  assert.equal('user_tier' in calls[0], true);
  assert.equal('user_tier' in calls[1], false);
  assert.equal(support.unsupported, true);
  assert.equal(res.status, 200, JSON.stringify(res.body));
});

// ── 4. 지금 서버의 응답 검사가 그대로 돈다 ────────────────────────────────────
test('#2709 일반 창구 답도 지금 검사를 그대로 탄다 — 없는 id·한도 초과·긴 태그는 버리고 partial', async () => {
  const answer = {
    status: 'ok',
    tag_proposals: [
      { moment_id: 'ghost', tags: ['노래:봄날'] },
      { moment_id: 'm1', tags: ['노래:봄날', '가수:에이', '무대:가요제', '네번째태그', '가'.repeat(25)] },
      { moment_id: 'm1', tags: ['노래:다른'] }
    ]
  };
  const w = world({ answer: envelope(answer) });
  const res = await w.call(TIDY_PATH, { tree_id: 'tree-own' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.status, 'partial', '버린 것이 있으면 partial');
  assert.deepEqual(res.body.proposals, [{ moment_id: 'm1', tags: ['노래:봄날', '가수:에이', '무대:가요제'] }], '없는 id·중복 순간·네번째 태그·25자 태그는 버린다');
  assert.deepEqual(w.usage, ['assist_tree_tidy']);
});

test('#2709 일반 창구 답이 모양을 어기면 지금처럼 unavailable로 알린다(재시도 없음)', async () => {
  for (const bad of [{ status: 'ok', tag_proposals: 'nope' }, { status: 'ok' }, { status: 'unavailable', tag_proposals: [] }]) {
    const w = world({ answer: envelope(bad) });
    const res = await w.call(TIDY_PATH, { tree_id: 'tree-own' });
    assert.equal(w.calls.length, 1, '한 번만 보낸다');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { status: 'unavailable', proposals: [] });
    assert.deepEqual(w.usage, ['assist_tree_tidy_unavailable']);
  }
});

// #2983: 정상 배열인데 검사 뒤 붙일 태그가 0개면 unavailable 이 아니라 nothing(정리할 곳 없음)이고, 창구 실패·모양 깨짐은 그대로 unavailable.
test('#2983 도우미 정리: 검사 뒤 제안 0개는 nothing, 창구 unavailable·모양 깨짐은 unavailable 그대로', async () => {
  const empty = world({ answer: envelope({ status: 'ok', tag_proposals: [] }) });
  const res = await empty.call(TIDY_PATH, { tree_id: 'tree-own' });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { status: 'nothing', proposals: [], considered: 1, remaining: 0 }, '정리할 순간은 있었고 검사 뒤 0개');
  assert.deepEqual(empty.usage, ['assist_tree_tidy_unavailable']);
  assert.deepEqual([empty.logs[0].result, empty.logs[0].reason, empty.logs[0].dropped], ['unavailable', 'empty', {}]);
  const dropped = world({ answer: envelope({ status: 'ok', tag_proposals: [{ moment_id: 'ghost', tags: ['노래:봄날'] }] }) });
  const gone = await dropped.call(TIDY_PATH, { tree_id: 'tree-own' });
  assert.deepEqual(gone.body, { status: 'nothing', proposals: [], considered: 1, remaining: 0 });
  assert.deepEqual(dropped.logs[0].dropped, { unknown_id: 1 }, '버린 이유별 개수는 그대로 남는다');
  for (const bad of [{ status: 'unavailable', tag_proposals: [] }, { status: 'ok', tag_proposals: 'nope' }, { status: 'ok' }]) {
    const w = world({ answer: envelope(bad) });
    const out = await w.call(TIDY_PATH, { tree_id: 'tree-own' });
    assert.deepEqual(out.body, { status: 'unavailable', proposals: [] }, JSON.stringify(bad));
    assert.deepEqual(w.usage, ['assist_tree_tidy_unavailable']);
  }
});

test('#2983 assist_json 시험 스크립트: 실제 같은 순간 6개와 가짜 일반 창구로 ok, nothing·버린 이유는 실패로 표시', async () => {
  const { createServer } = await import('node:http');
  const { spawn } = await import('node:child_process');
  const { join } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const ROOT = fileURLToPath(new URL('..', import.meta.url));
  let mode = 'ok';
  let sent = [];
    const event = (name, data) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
  const server = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(raw || '{}'); } catch { body = {}; }
      let content = {};
      try { content = JSON.parse(body?.messages?.[0]?.content || '{}'); } catch { content = {}; }
      sent = Array.isArray(content?.tidy?.moments) ? content.tidy.moments : [];
      const ids = sent.map((moment) => moment.id);
      const inside = mode === 'ok'
        ? { status: 'ok', tag_proposals: ids.slice(0, 3).map((id) => ({ moment_id: id, tags: ['가수:시험', '노래:시험'] })) }
        : mode === 'nothing'
          ? { status: 'ok', tag_proposals: [] }
          : { status: 'ok', tag_proposals: [{ moment_id: 'not-sent', tags: ['가수:시험'] }] };
      const text = JSON.stringify(inside);
      const half = Math.floor(text.length / 2);
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' });
      res.end([
                ': ping\n\n',
        event('start', { rank: 1 }), event('first_content', { rank: 1, elapsed_ms: 5 }), event('tool_call', { tool_call: { name: 'lookup' } }),
        event('delta', { delta: text.slice(0, half) }), event('delta', { delta: text.slice(half) }),
        event('complete', { status: 'ok', rank: 1, elapsed_ms: 9, attempt_id: 'fixture' })
      ].join(''));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const run = () => new Promise((resolve) => {
    const out = spawn(process.execPath, [join(ROOT, 'scripts', 'generic-smoke.mjs')], {
      env: {
        ...process.env, LOVETREE_PRODUCT_ID: 'lovetree-smoke', LOVETREE_PROXY_SECRET: 'smoke-secret',
        LT_ASSIST_JSON_GENERIC_ENABLED: '1', LT_ASSIST_JSON_GENERIC_URL: base, LT_ASSIST_JSON_GENERIC_KEY: 'smoke-generic-key'
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let stdout = '';
    let stderr = '';
    out.stdout.on('data', (chunk) => { stdout += chunk; });
    out.stderr.on('data', (chunk) => { stderr += chunk; });
    out.on('close', (code) => {
      const rows = String(stdout || '').split(String.fromCharCode(10)).map((line) => line.trimEnd()).filter(Boolean).map((line) => { try { return JSON.parse(line); } catch { return null; } }).filter(Boolean);
      resolve({ status: code, stderr, row: rows.find((row) => row.feature === 'assist_json') });
    });
  });
  try {
    const good = await run();
    assert.equal(good.row?.ok, true, JSON.stringify(good));
    assert.equal(good.row?.reason, undefined);
    assert.equal(good.row?.dropped, undefined, '성공 줄에는 dropped 를 붙이지 않는다');
    assert.ok(sent.length >= 5 && sent.length <= 7, '시험 트리 순간 5~7개: ' + sent.length);
    assert.ok(sent.every((moment) => Array.isArray(moment.tags) && moment.tags.length === 0), '태그 없는 순간들');
    assert.ok(sent.some((moment) => /aespa - Supernova|ILLIT - Magnetic/.test(moment.title)), '가수·곡 이름이 든 제목');
    mode = 'nothing';
    const nothing = await run();
    assert.deepEqual([nothing.row?.ok, nothing.row?.reason], [false, 'nothing'], JSON.stringify(nothing.row));
    assert.deepEqual(nothing.row?.dropped, {}, '버린 제안이 없으면 빈 객체');
    mode = 'invalid';
    const bad = await run();
    assert.deepEqual([bad.row?.ok, bad.row?.reason], [false, 'nothing'], JSON.stringify(bad.row));
    assert.deepEqual(bad.row?.dropped, { unknown_id: 1 }, '한 줄에 버린 이유별 개수');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('#2709 일반 창구 봉투의 text 가 JSON 이 아니거나 없으면 502 assist_invalid_response', async () => {
  for (const body of [
    { status: 'ok', text: 'not json' },
    { status: 'ok' },
    { status: 'ok', text: '[]' },
    '{'
  ]) {
    const w = world({ answer: body });
    const res = await w.call(TIDY_PATH, { tree_id: 'tree-own' });
    assert.equal(w.calls.length, 1);
    assert.equal(res.status, 502, JSON.stringify(res.body));
    assert.equal(res.body.error.code, 'assist_invalid_response');
  }
  // 창구가 스스로 실패를 알린 봉투는 모양 문제가 아니라 창구 실패(502 assist_unreachable)다.
  const w = world({ answer: { status: 'error' } });
  const res = await w.call(TIDY_PATH, { tree_id: 'tree-own' });
  assert.equal(res.status, 502);
  assert.equal(res.body.error.code, 'assist_unreachable');
});

test('#2709 일반 창구의 400·422·500 은 502로, 시간 초과는 504로 알리고 다시 보내지 않는다', async () => {
  for (const [mode, code, status] of [[400, 'assist_request_invalid', 502], [422, 'assist_invalid_response', 502], [500, 'assist_unreachable', 502], [502, 'assist_unreachable', 502], ['timeout', 'assist_timeout', 504]]) {
    // 옛 길 설정이 없을 때는 일반 창구 실패가 그대로 온다(5xx/timeout 되돌림은 아래 별도 시험).
    const w = world({ mode, answer: envelope(tidyAnswer), legacy: false });
    const res = await w.call(TIDY_PATH, { tree_id: 'tree-own' });
    assert.equal(w.calls.length, 1, `${String(mode)}: 한 번만 보낸다`);
    assert.equal(res.status, status, `${String(mode)}: ${JSON.stringify(res.body)}`);
    assert.equal(res.body.error.code, code);
    assert.deepEqual(w.usage, ['assist_tree_tidy_failed']);
  }
});

test('#2709 한도(429 또는 봉투 status limited)는 지금처럼 200 status limited 이고 제안은 비운다', async () => {
  for (const mode of [429, 'limited-envelope']) {
    const w = world({ mode: mode === 429 ? 429 : 'ok', answer: mode === 429 ? null : { status: 'limited' } });
    const res = await w.call(TIDY_PATH, { tree_id: 'tree-own' });
    assert.equal(w.calls.length, 1);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body, { status: 'limited', proposals: [] });
    assert.deepEqual(w.usage, ['assist_tree_tidy_limit']);
  }
});

test('#2709 find 가 일반 창구에서 실패하면 지금처럼 503 find_unavailable, 400 이면 400 find_invalid_request', async () => {
  const timeoutWorld = world({ mode: 'timeout', answer: null, legacy: false });
  const timeoutRes = await timeoutWorld.call(FIND_PATH, { query: '봄날' });
  assert.equal(timeoutWorld.calls.length, 1);
  assert.equal(timeoutRes.status, 503);
  assert.equal(timeoutRes.body.error.code, 'find_unavailable');
  const badWorld = world({ mode: 400, answer: null, legacy: false });
  const badRes = await badWorld.call(FIND_PATH, { query: '봄날' });
  assert.equal(badRes.status, 400);
  assert.equal(badRes.body.error.code, 'find_invalid_request');
  const limitedWorld = world({ mode: 429, answer: null, legacy: false });
  const limitedRes = await limitedWorld.call(FIND_PATH, { query: '봄날' });
  assert.equal(limitedRes.status, 503);
  assert.equal(limitedRes.body.error.code, 'find_unavailable');
});

test('#2709 로그인하지 않으면 두 경로 모두 401 이고 창구를 부르지 않는다', async () => {
  const w = world({ answer: envelope(tidyAnswer) });
  const handler = createAssistJsonHandler({
    authenticate: noAuth, productId: PRODUCT, assistUrl: B14_URL, assistKey: 'b14', enabled: true,
    genericEnabled: true, genericUrl: GENERIC_URL, genericKey: GENERIC_KEY, userHashSecret: SECRET,
    fetchImpl: async () => { w.calls.push({}); return new Response('{}', { status: 200 }); },
    loadTrees: async () => [ownTree()], log: () => {}
  });
  const res = await handler({ path: TIDY_PATH, method: 'POST', body: JSON.stringify({ tree_id: 'tree-own' }) });
  assert.equal(res.status, 401);
  assert.equal(w.calls.length, 0);
});

// ── 5. 단위: 요청 만들기·응답 풀기 ────────────────────────────────────────────
test('#2709 일반 창구 요청 만들기는 네 모드 모두 schema 를 갖고, user_hash 가 없으면 만들지 않는다', () => {
  for (const lane of ['find', 'intro', 'tree_tidy', 'tree_review']) {
    const body = buildGenericAssistBody({ lane, payload: { mode: lane, user_hash: 'a'.repeat(64), [`${lane}`]: { ok: 1 } } });
    assert.equal(body.response_schema, ASSIST_GENERIC_SCHEMA[lane]);
    assert.equal(body.reasoning_effort, ASSIST_GENERIC_DEFAULT_REASONING_EFFORT);
    assert.equal(body.first_content_ms, ASSIST_GENERIC_DEFAULT_FIRST_CONTENT_MS);
    assert.deepEqual(JSON.parse(body.messages[0].content), { [lane]: { ok: 1 } });
  }
  assert.equal(buildGenericAssistBody({ lane: 'tree_tidy', payload: { mode: 'tree_tidy' } }), null);
  assert.equal(buildGenericAssistBody({ lane: 'unknown', payload: { user_hash: 'a'.repeat(64) } }), null);
});

test('#2709 일반 창구 주소는 https 와 루프백 http 를 받고 /v1/tasks/generic 을 한 번만 붙인다', () => {
  assert.equal(genericAssistEndpoint('https://generic.example'), 'https://generic.example' + ASSIST_GENERIC_TASK_PATH);
  assert.equal(genericAssistEndpoint('https://generic.example/'), 'https://generic.example' + ASSIST_GENERIC_TASK_PATH);
  assert.equal(genericAssistEndpoint('https://generic.example/v1/tasks/generic'), 'https://generic.example' + ASSIST_GENERIC_TASK_PATH);
  assert.equal(genericAssistEndpoint('http://127.0.0.1:9123'), 'http://127.0.0.1:9123' + ASSIST_GENERIC_TASK_PATH);
  assert.equal(genericAssistEndpoint('http://localhost:9123/'), 'http://localhost:9123' + ASSIST_GENERIC_TASK_PATH);
  assert.equal(genericAssistEndpoint('http://[::1]:9123'), 'http://[::1]:9123' + ASSIST_GENERIC_TASK_PATH);
  assert.equal(genericAssistEndpoint('http://generic.example'), null);
  assert.equal(genericAssistEndpoint('http://user:pass@127.0.0.1:9123'), null);
  assert.equal(genericAssistEndpoint('https://user:pass@generic.example'), null);
  assert.equal(genericAssistEndpoint('http://127.0.0.1:9123/?q=1'), null);
  assert.equal(genericAssistEndpoint('https://generic.example/#hash'), null);
  assert.equal(genericAssistEndpoint(''), null);
});

test('#2709 일반 창구 호출은 루프백 http 를 허용하고 그 밖의 평문·사용자 정보 주소는 부르지 않는다', async () => {
  const ok = () => new Response(JSON.stringify({ status: 'ok', text: JSON.stringify({ status: 'ok', tag_proposals: [] }) }), { status: 200 });
  const params = { lane: 'tree_tidy', key: 'test-key', payload: { mode: 'tree_tidy', user_hash: 'a'.repeat(64) } };
  let seen = '';
  await requestGenericAssistJson({ ...params, url: 'http://127.0.0.1:9123', fetchImpl: async (url) => { seen = String(url); return ok(); } });
  assert.equal(seen, 'http://127.0.0.1:9123' + ASSIST_GENERIC_TASK_PATH);
  for (const url of ['http://example.com', 'http://user:pass@127.0.0.1:9123', 'https://user:pass@example.com', 'http://127.0.0.1:9123/?q=1']) {
    let called = false;
    const result = await requestGenericAssistJson({ ...params, url, fetchImpl: async () => { called = true; return ok(); } });
    assert.equal(result.kind, 'unavailable', url);
    assert.equal(called, false, url);
  }
  let httpsSeen = '';
  await requestGenericAssistJson({ ...params, url: 'https://generic.example', fetchImpl: async (url) => { httpsSeen = String(url); return ok(); } });
  assert.equal(httpsSeen, 'https://generic.example' + ASSIST_GENERIC_TASK_PATH);
});

test('#2709 응답 풀기는 답 객체만 통과시키고 칸 검사는 부르는 쪽에 맡긴다', () => {
  assert.deepEqual(parseGenericAssistAnswer('find', { ok: true, results: [], partial: true }), { results: [], partial: true });
  assert.equal(parseGenericAssistAnswer('find', { ok: false, results: [] }), null);
  assert.equal(parseGenericAssistAnswer('find', { ok: true }), null);
  assert.deepEqual(parseGenericAssistAnswer('tree_tidy', { tag_proposals: [] }), { status: 'ok', tag_proposals: [] });
  assert.deepEqual(parseGenericAssistAnswer('tree_tidy', { status: 'partial', tag_proposals: [] }), { status: 'partial', tag_proposals: [] });
  assert.deepEqual(parseGenericAssistAnswer('intro', { blurb_proposals: {} }), { status: 'ok', blurb_proposals: {} }, '칸 모양은 지금 서버 검사가 unavailable 로 바꾼다');
  assert.equal(parseGenericAssistAnswer('tree_review', 'nope'), null);
  assert.equal(parseGenericAssistAnswer('tree_review', []), null);
  assert.equal(parseGenericAssistAnswer('unknown', { ok: true }), null);
});

test('#2709 주소·키가 없으면 일반 창구를 부르지 않고 unavailable 로 돌려준다', async () => {
  let calls = 0;
  const result = await requestGenericAssistJson({
    lane: 'tree_tidy', url: '', key: '', payload: { mode: 'tree_tidy', user_hash: 'a'.repeat(64) },
    fetchImpl: async () => { calls += 1; return new Response('{}', { status: 200 }); }
  });
  assert.equal(result.kind, 'unavailable');
  assert.equal(calls, 0);
  const noHash = await requestGenericAssistJson({
    lane: 'tree_tidy', url: GENERIC_URL, key: GENERIC_KEY, payload: { mode: 'tree_tidy' },
    fetchImpl: async () => { calls += 1; return new Response('{}', { status: 200 }); }
  });
  assert.equal(noHash.kind, 'invalid_request');
  assert.equal(calls, 0);
});


// ── 6. #2887: 일반 창구가 받는 response_schema 제한 부분집합과 64KB 본문 상한 ─────────────
// B14 일반 창구(generic_task.py)의 _schema_is_bounded 와 같은 규칙을 시험 쪽에 옮겨 둔다.
//   · type 은 문자열 하나만(허용: object·string·integer·number·boolean·array·null). type 배열은 일반 창구가 500 을 낸다.
//   · 허용 키 밖(anyOf·oneOf·$ref 등)은 400 이다. additionalProperties 는 bool 만, items 는 객체 schema 만 받는다.
const GENERIC_SCHEMA_KEYS = new Set([
  'type', 'properties', 'required', 'additionalProperties', 'minimum', 'maximum',
  'minLength', 'maxLength', 'pattern', 'enum', 'items', 'minItems', 'maxItems', 'uniqueItems',
  'description', 'title', 'default', 'examples'
]);
const GENERIC_SCHEMA_TYPES = new Set(['object', 'string', 'integer', 'number', 'boolean', 'array', 'null']);
function genericSchemaProblems(schema, path = 'schema') {
  const problems = [];
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return [path + ':not_object'];
  for (const key of Object.keys(schema)) if (!GENERIC_SCHEMA_KEYS.has(key)) problems.push(path + ':unsupported_' + key);
  if (Object.hasOwn(schema, 'type') && (typeof schema.type !== 'string' || !GENERIC_SCHEMA_TYPES.has(schema.type))) {
    problems.push(path + '.type:' + (Array.isArray(schema.type) ? 'array' : 'unsupported'));
  }
  if (Object.hasOwn(schema, 'properties')) {
    if (!schema.properties || typeof schema.properties !== 'object' || Array.isArray(schema.properties)) {
      problems.push(path + '.properties:not_object');
    } else {
      for (const [name, child] of Object.entries(schema.properties)) problems.push(...genericSchemaProblems(child, path + '.properties.' + name));
    }
  }
  if (Object.hasOwn(schema, 'required')) {
    const props = schema.properties && typeof schema.properties === 'object' ? schema.properties : {};
    if (!Array.isArray(schema.required) || schema.required.some((item) => typeof item !== 'string' || !Object.hasOwn(props, item))) {
      problems.push(path + '.required:invalid');
    }
  }
  if (Object.hasOwn(schema, 'additionalProperties') && typeof schema.additionalProperties !== 'boolean') {
    problems.push(path + '.additionalProperties:not_bool');
  }
  if (Object.hasOwn(schema, 'enum') && (!Array.isArray(schema.enum) || !schema.enum.length)) problems.push(path + '.enum:invalid');
  if (Object.hasOwn(schema, 'items')) problems.push(...genericSchemaProblems(schema.items, path + '.items'));
  return problems;
}

test('#2887 네 모드 response_schema 모두 일반 창구가 받는 부분집합이다(type 배열 없음·branch_id null 허용)', () => {
  for (const lane of ['find', 'intro', 'tree_tidy', 'tree_review']) {
    assert.deepEqual(genericSchemaProblems(ASSIST_GENERIC_SCHEMA[lane]), [], lane + ' schema');
  }
  const findingsItem = ASSIST_GENERIC_SCHEMA.tree_review.properties.findings.items;
  assert.equal(Array.isArray(findingsItem.properties.branch_id.type), false, 'type 배열(["string","null"])을 보내지 않는다');
  assert.equal(Object.hasOwn(findingsItem.properties.branch_id, 'type'), false, 'branch_id 는 type 없는 선택 칸(null·문자열 모두 통과)');
  assert.equal(findingsItem.additionalProperties, false, '다른 모르는 칸은 그래도 막는다');
  assert.deepEqual(findingsItem.required, ['kind', 'moment_ids', 'reason']);
});

test('#2887 네 모드 요청 본문은 긴 한국어 자료가 가득해도 64KB 안으로 줄여 보낸다', () => {
  const ko = (n) => '가'.repeat(n);
  const tags = (n) => Array.from({ length: n }, (_, i) => ('태그' + String(i).padStart(2, '0') + ko(21)).slice(0, 24));
  const bigMoment = (id, parentId, keywords) => ({
    id, parentId, title: ko(80), note: ko(500), keywords, emotion: ko(20), date: '2026-12-18',
    createdAt: '2026-12-18T00:00:00.000Z', createdOrder: 1, url: 'https://www.youtube.com/watch?v=abcdefghijk',
    mediaMetadata: { title: ko(200), channel: ko(200) }
  });
  const moments = [bigMoment('root', null, tags(20))];
  for (let i = 1; i < 41; i += 1) moments.push(bigMoment('m' + i, 'root', i < 10 ? tags(20) : []));
  const tree = { id: 'tree-own', title: ko(100), subject: ko(60), moments };
  const subjectId = 'sub_check';
  const userHashSecret = 'secret';
  const payloads = {
    tree_tidy: buildTidyRequest({ subjectId, tree, trees: [tree], userHashSecret }).body,
    intro: buildIntroRequest({ subjectId, tree, userHashSecret }).body,
    tree_review: buildReviewRequest({ subjectId, tree, userHashSecret }).body,
    find: buildFindRequest({ subjectId, query: ko(300), tree, userHashSecret })
  };
  assert.ok(Buffer.byteLength(JSON.stringify(payloads.tree_tidy), 'utf8') > ASSIST_GENERIC_MAX_BYTES, '시험 자료는 원래 64KB 를 넘는다');
  for (const lane of ['find', 'intro', 'tree_tidy', 'tree_review']) {
    const body = buildGenericAssistBody({ lane, payload: payloads[lane] });
    assert.ok(body, lane + ' 본문을 만든다');
    const bytes = Buffer.byteLength(JSON.stringify(body), 'utf8');
    assert.ok(bytes <= ASSIST_GENERIC_MAX_BYTES, lane + ' 본문 ' + bytes + 'B ≤ 64KB');
    assert.deepEqual(genericSchemaProblems(body.response_schema), [], lane + ' schema');
    const content = JSON.parse(body.messages[0].content);
    assert.equal(Object.hasOwn(content, 'mode'), false, lane + ' mode 는 봉투로 뺀다');
    assert.equal(Object.hasOwn(content, 'user_hash'), false, lane + ' user_hash 는 봉투로 뺀다');
    if (lane === 'tree_tidy') {
      assert.ok(content.tidy.moments.length > 0 && content.tidy.moments.length < 40, '순간 목록을 뒤에서 덜어 64KB 안에 맞춘다');
      assert.equal(content.tidy.moments[0].id, payloads.tree_tidy.tidy.moments[0].id, '오래된 순서는 그대로');
    }
  }
});

// #2895: 일반 창구 5xx·시간 초과는 옛 길 설정이 있을 때만 그 요청을 옛 길로 한 번 되돌린다.
test('#2895 도우미 JSON: 5xx·시간 초과는 옛 길로 한 번, 4xx·옛 길 없음은 되돌리지 않는다', async () => {
  const genericUrl = GENERIC_URL + ASSIST_GENERIC_TASK_PATH;
  const run = async (mode, { legacy = true } = {}) => {
    const calls = [];
    const fetchImpl = async (url, init) => {
      calls.push(String(url));
      if (String(url) === genericUrl) {
        if (mode === 'timeout') return new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
        return new Response('upstream error', { status: Number(mode) });
      }
      return new Response(JSON.stringify(tidyAnswer), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    const handler = createAssistJsonHandler({
      authenticate: auth, productId: PRODUCT,
      assistUrl: legacy ? B14_URL : '', assistKey: legacy ? 'b14-key' : '', enabled: legacy,
      genericEnabled: true, genericUrl: GENERIC_URL, genericKey: GENERIC_KEY, genericTimeoutMs: 20,
      userHashSecret: SECRET, fetchImpl, timeoutMs: 1000, loadTrees: async () => [ownTree()], log: () => {}
    });
    return { res: await handler({ path: TIDY_PATH, method: 'POST', body: JSON.stringify({ tree_id: 'tree-own' }) }), calls };
  };
  for (const [mode, fallsBack] of [['500', true], ['502', true], ['timeout', true], ['400', false], ['422', false]]) {
    const { res, calls } = await run(mode);
    assert.equal(calls.filter((url) => url === genericUrl).length, 1, mode + ': 일반 창구 한 번');
    assert.equal(calls.filter((url) => url === B14_URL).length, fallsBack ? 1 : 0, mode + ': 되돌림 여부');
    if (fallsBack) {
      assert.equal(res.status, 200, mode);
      assert.deepEqual(res.body.proposals, tidyAnswer.tag_proposals, mode);
    } else {
      assert.equal(res.status, 502, mode);
      assert.equal(res.body.error.code, mode === '400' ? 'assist_request_invalid' : 'assist_invalid_response', mode);
    }
  }
  const noOld = await run('502', { legacy: false });
  assert.equal(noOld.calls.length, 1, '옛 길 설정이 없으면 일반 창구만 부른다');
  assert.equal(noOld.res.status, 502);
  assert.equal(noOld.res.body.error.code, 'assist_unreachable');
});

// #2983: 일반 창구가 JSON 모드에도 진행 이벤트(start·first_content·tool_call…)를 첫 내용 전에 흘리고
// 내용은 delta 조각으로 보내는 스트림(SSE)으로 답해도, 진행 이벤트는 버리고 내용만 모아 파싱한다.
const sse = (name, data) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;

function streamWindow(laneAnswer, { extra = '', steps = [], contentType = 'text/event-stream; charset=utf-8', withContent = true } = {}) {
  const encoder = new TextEncoder();
  const calls = [];
  const text = typeof laneAnswer === 'string' ? laneAnswer : JSON.stringify(laneAnswer);
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), headers: init.headers, body: init.body });
    const body = new ReadableStream({
      start(controller) {
        const push = (chunk) => controller.enqueue(encoder.encode(chunk));
        push(': ping\n\n');
        push(sse('start', { rank: 1 }));
        push(sse('first_content', { rank: 1, elapsed_ms: 5 }));
        push(sse('tool_call', { tool_call: { name: 'lookup' } }));
        for (const step of steps) push(step);
        if (withContent) {
          const half = Math.floor(text.length / 2);
          push(sse('delta', { delta: text.slice(0, half) }));
          push(sse('delta', { delta: text.slice(half) }));
        }
        push(extra || sse('complete', { status: 'ok', rank: 1, elapsed_ms: 9, attempt_id: 'fixture' }));
        controller.close();
      }
    });
    return new Response(body, { status: 200, headers: { 'content-type': contentType } });
  };
  return { calls, fetchImpl };
}

test('#2983 도우미 정리: 창구가 진행 이벤트 뒤에 내용을 스트림으로 흘려도 진행 이벤트를 버리고 내용만 모아 ok', async () => {
  const windowLike = streamWindow(tidyAnswer);
  const handler = createAssistJsonHandler({
    authenticate: auth, productId: PRODUCT,
    genericEnabled: true, genericUrl: GENERIC_URL, genericKey: GENERIC_KEY,
    genericTimeoutMs: 500, userHashSecret: SECRET, fetchImpl: windowLike.fetchImpl,
    timeoutMs: 2000, loadTrees: async () => [ownTree()], log: () => {}
  });
  const res = await handler({ path: TIDY_PATH, method: 'POST', body: JSON.stringify({ tree_id: 'tree-own' }) });
  assert.equal(windowLike.calls.length, 1, '한 번만 부른다');
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.status, 'ok');
  assert.deepEqual(res.body.proposals, tidyAnswer.tag_proposals, '진행 이벤트는 버리고 내용만 파싱한다');
});

test('#2983 도우미 JSON: 본문이 스트림인데 내용이 없거나 한도·오류로 끝나면 각각 제대로 처리한다', async () => {
  const run = async (windowLike, lanePath = TIDY_PATH, laneBody = { tree_id: 'tree-own' }) => {
    const handler = createAssistJsonHandler({
      authenticate: auth, productId: PRODUCT,
      genericEnabled: true, genericUrl: GENERIC_URL, genericKey: GENERIC_KEY,
      genericTimeoutMs: 500, userHashSecret: SECRET, fetchImpl: windowLike.fetchImpl,
      timeoutMs: 2000, loadTrees: async () => [ownTree()], log: () => {}
    });
    return handler({ path: lanePath, method: 'POST', body: JSON.stringify(laneBody) });
  };
  const empty = await run(streamWindow(tidyAnswer, { withContent: false }));
  assert.equal(empty.status, 502);
  assert.equal(empty.body.error.code, 'assist_invalid_response', '진행 이벤트만 있고 내용이 없으면 모양 오류');
  const limited = await run(streamWindow(tidyAnswer, { extra: sse('complete', { status: 'limited' }) }));
  assert.equal(limited.status, 200);
  assert.equal(limited.body.status, 'limited');
  const broken = await run(streamWindow(tidyAnswer, { extra: sse('error', { message: 'upstream' }) }));
  assert.equal(broken.status, 502);
  assert.equal(broken.body.error.code, 'assist_unreachable');
  const introWindow = streamWindow({ status: 'ok', blurb_proposals: [{ kind: 'tree_intro', text: '봄날의 노래를 모은 트리예요.' }] });
  const intro = await run(introWindow, INTRO_PATH, { tree_id: 'tree-own', kinds: ['tree_intro'] });
  assert.equal(intro.status, 200, JSON.stringify(intro.body));
  assert.equal(intro.body.proposals.length, 1, '다른 JSON 모드도 같은 스트림 읽기를 쓴다');
});

