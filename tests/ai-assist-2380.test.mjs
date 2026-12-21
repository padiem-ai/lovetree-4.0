import test from 'node:test';
import assert from 'node:assert/strict';
import { createAiAssistHandler, assistUserHash, ASSIST_ASK_PATH } from '../server/ai-assist.js';
import { createFakeAiAssistFetch } from '../server/testing/fake-ai-assist.js';
import { subjectHash } from '../server/account-service.js';
import { ApiError } from '../server/errors.js';
import { fetchAiAssistStatus, streamAiAssist } from '../public/v41/ai-assist.mjs';
import { createTree, addMoment } from '../src/domain.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryShareRepo } from '../server/testing/memory-share-repo.js';
import { createMemoryCommunityRepo } from '../server/testing/memory-community-repo.js';
import { createMemoryTreeVisibilityRepo } from '../server/testing/memory-tree-visibility-repo.js';
import { createMemoryTranslationRepo } from '../server/testing/memory-translation-repo.js';
import { createRateLimiter } from '../server/rate-limit.js';
import { TRANSLATION_TIER_LIMITS, createUnlimitedResolver } from '../server/member-tier.js';
import { createUserTierSupport } from '../server/b14-user-tier.js';
import { createTextTranslationHandler, createTextTranslationService, genericTranslateEndpoint, kstDay, normalizeTargetLangInput, requestGenericTranslation, secondsUntilKstMidnight, sourceHashOf, TRANSLATE_SYSTEM_INSTRUCTION, TRANSLATOR_VERSION, TRANSLATE_GENERIC_FIRST_CONTENT_MS } from '../server/text-translation.js';

const PRODUCT = 'lovetree-4-0';
const SUBJECT = 'sub_assist2380aa11';
const principal = { productId: PRODUCT, subjectId: SUBJECT };
const authenticate = async () => principal;
const unauthenticated = async () => { throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.'); };

const TREES = [{
  id: 'tree-assist-1',
  title: '시험 트리',
  moments: [
    { id: 'm1', keywords: ['가수:시험가수', '노래:시험곡'] },
    { id: 'm2', keywords: ['가수:시험가수', '무대:시험무대'] },
    { id: 'm3', keywords: ['가수:시험가수'] }
  ]
}];

function buildHandler(overrides = {}) {
  const fake = overrides.fake || createFakeAiAssistFetch({ mode: overrides.mode || 'ok', gate: overrides.gate || null });
  const handler = createAiAssistHandler({
    authenticate: overrides.authenticate || authenticate,
    productId: PRODUCT,
    assistUrl: 'https://assist.example/api/pilot/v1/tasks/lovetree_assistant',
    assistKey: '시험키',
    enabled: true,
    localeEnabled: overrides.localeEnabled === true,
    timeoutMs: overrides.timeoutMs ?? ASSIST_TIMEOUT_MS,
    rateLimiter: overrides.rateLimiter,
    fetchImpl: overrides.fetchImpl || fake,
    youtubeClient: overrides.youtubeClient || null,
    onUsage: overrides.onUsage || null,
    userHashSecret: overrides.userHashSecret || '',
    ...(overrides.unlimited ? { unlimited: overrides.unlimited } : {}),
    ...(overrides.userTierSupport ? { userTierSupport: overrides.userTierSupport } : {}),
    loadCountry: overrides.loadCountry || null,
    loadTrees: async ({ subjectId }) => {
      assert.equal(subjectId, SUBJECT, '트리 요약은 로그인한 본인 것만 읽는다');
      return TREES;
    }
  });
  return { handler, fake };
}

const postReq = (body) => ({ path: '/api/ai-assist', method: 'POST', body: JSON.stringify(body) });
const askReq = (body) => ({ ...postReq(body), path: ASSIST_ASK_PATH });
const postBody = {
  messages: [{ role: 'user', text: '이 영상 어느 트리가 좋아요?' }],
  video: { url: 'https://www.youtube.com/watch?v=abc12345678&t=76', id: 'abc12345678', title: '시험 영상', channel: '시험 채널', startSeconds: '1:16', endSeconds: '1:25' },
  draft: { title: '초안 제목', tags: ['가수:시험가수'], memo: '메모', emotion: '설렘', tree_id: 'tree-assist-1' },
  locale: 'ko'
};

async function readChunkText(reader) {
  const { done, value } = await reader.read();
  assert.equal(done, false);
  return new TextDecoder().decode(value);
}

test('#2501 판 질문 SSE가 완료 전에 끊기면 받은 조각을 성공으로 처리하지 않는다', async () => {
  const outcome = await streamAiAssist({ ask: true, timeoutMs: null, payload: { question: '안녕?' } }, async (path) => {
    assert.equal(path, ASSIST_ASK_PATH);
    return new Response('event: delta\ndata: {"delta":"아직 쓰는 중"}\n\n');
  });
  assert.equal(outcome.status, 'unavailable');
});

// #2407 3단계: 도우미 성공·실패·꺼짐이 이름만으로 오른다. 대화 본문·user_hash는 넘기지 않고,
// 세기가 던져도 응답은 그대로다.
test('#2380 화면 모듈은 조각을 오는 대로 전하고 ping을 무시하며 제안을 돌려준다', async () => {
  const encoder = new TextEncoder();
  let controllerRef;
  const body = new ReadableStream({ start(c) { controllerRef = c; } });
  const fragments = [];
  let firstSeen;
  const firstPromise = new Promise((resolve) => { firstSeen = resolve; });
  const fetchImpl = async () => ({ ok: true, status: 200, body });
  const pending = streamAiAssist({ payload: { messages: [] }, onText: (fragment) => { fragments.push(fragment); firstSeen(); } }, fetchImpl);
  controllerRef.enqueue(encoder.encode(': ping\n\ndata: {"choices":[{"delta":{"content":"첫 "}}]}\n\n'));
  await firstPromise;
  assert.deepEqual(fragments, ['첫 '], '스트림이 끝나기 전에 첫 조각을 받았다');
  controllerRef.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"둘째"}}]}\n\n'));
  controllerRef.enqueue(encoder.encode('event: done\ndata: {"status":"ok","proposals":{"title":"제안 제목","tree_id":"tree-assist-1"}}\n\n'));
  controllerRef.close();
  const answer = await pending;
  assert.equal(answer.status, 'ok');
  assert.equal(answer.text, '첫 둘째');
  assert.deepEqual(answer.proposals, { title: '제안 제목', tree_id: 'tree-assist-1' });
});

test('#2380 화면 모듈은 Chat delta 문자열 조각과 complete도 읽는다', async () => {
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode('event: delta\ndata: {"delta":"첫 "}\n\n'));
      controller.enqueue(encoder.encode('event: delta\ndata: {"delta":"둘째"}\n\n'));
      controller.enqueue(encoder.encode('event: complete\ndata: {"status":"ok","rank":1,"elapsed_ms":12,"proposals":{"title":"제안 제목","tree_id":"tree-assist-1"}}\n\n'));
      controller.close();
    }
  });
  const fragments = [];
  const fetchImpl = async () => ({ ok: true, status: 200, body });
  const answer = await streamAiAssist({ payload: { messages: [] }, onText: (fragment) => { fragments.push(fragment); } }, fetchImpl);
  assert.deepEqual(fragments, ['첫 ', '둘째']);
  assert.equal(answer.status, 'ok');
  assert.equal(answer.text, '첫 둘째');
  assert.deepEqual(answer.proposals, { title: '제안 제목', tree_id: 'tree-assist-1' });
});

test('#2380 화면 모듈은 limited와 assist_off를 구분한다', async () => {
  const limitedFetch = createFakeAiAssistFetch({ mode: 'limited' });
  const limited = await streamAiAssist({ payload: postBody }, limitedFetch);
  assert.equal(limited.status, 'limited');
  const offFetch = async () => ({ ok: false, status: 503, async json() { return { error: { code: 'assist_off' } }; } });
  assert.equal((await streamAiAssist({ payload: postBody }, offFetch)).status, 'off');
  assert.deepEqual(await fetchAiAssistStatus(async () => ({ ok: false, json: async () => ({}) })), { enabled: false, findEnabled: false, reviewEnabled: false });
});

test('#2380 화면 모듈 취소하면 cancelled로 끝난다', async () => {
  const fetchImpl = async (url, init) => ({
    ok: true,
    status: 200,
    body: new ReadableStream({
      start(c) {
        init?.signal?.addEventListener?.('abort', () => { try { c.error(new Error('aborted')); } catch { /* 무시 */ } });
      }
    })
  });
  const caller = new AbortController();
  const pending = streamAiAssist({ payload: postBody, signal: caller.signal }, fetchImpl);
  caller.abort();
  assert.equal((await pending).status, 'cancelled');
});

// ---- Chat 계약(#2380 후속): 맨 위 4칸·금지 칸·길이 자르기·빈 채널 ----

const FORBIDDEN_KEYS = new Set(['email', 'phone', 'address', 'birth', 'password', 'secret', 'contact', 'profile', 'friend', 'family', 'real_name']);
function collectKeys(value, out = []) {
  if (Array.isArray(value)) { for (const item of value) collectKeys(item, out); }
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) { out.push(k); collectKeys(v, out); }
  }
  return out;
}

// ---- 답 언어 결정(LT_AI_ASSIST_LOCALE, 기본 꺼짐): 마지막 질문 글자 → 나라 설정 → 한국어, 브라우저 locale은 쓰지 않는다 ----

async function sentPayload(overrides, bodyPatch = {}) {
  const { handler, fake } = buildHandler(overrides);
  const result = await handler(postReq({ ...postBody, ...bodyPatch }));
  assert.equal(result.status, 200);
  const reader = result.stream.getReader();
  for (;;) { const { done } = await reader.read(); if (done) break; }
  return fake.state.payloads[0];
}


// ───────── #2441 사용자 글 AI 번역 1단계(서버) — 공개 글만, 캐시 적중은 횟수 0, 등급별 하루 한도, 꺼짐 503 ─────────
const T_PRODUCT = 'lovetree-translate-test';
const T_NOW = Date.UTC(2026, 11, 10, 3, 0, 0); // KST 12월 10일 낮 12시
const T_SHARE = 's'.repeat(24);
const T_CLOCK = '2026-12-10T00:00:00.000Z';
const T_PHOTO = 'https://front.test/api/media/123e4567-e89b-42d3-a456-426614174000.jpg';

function fakeB14({ mode = 'ok', gate = null, language = 'en', translate = (text, target) => '[' + target + '] ' + text } = {}) {
  const state = { calls: 0, payloads: [], headers: [], urls: [] };
  async function fetchImpl(url, init) {
    state.calls += 1;
    state.urls.push(String(url));
    const payload = JSON.parse(init.body);
    state.payloads.push(payload);
    state.headers.push(init.headers);
    if (gate) await gate;
    // #2528: 아직 user_tier 를 모르는 창구는 그 필드를 모르는 필드로 400 거절한다(Chat 의 unknown_field).
    if (mode === 'tier-unknown' && 'user_tier' in payload) return Response.json({ error: { code: 'translate_request_invalid', details: [{ field: 'user_tier', reason: 'unknown_field' }] } }, { status: 400 });
    if (mode === 'http500') return new Response('boom', { status: 500 });
    if (mode === 'html') return new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } });
    if (mode === 'limited') return Response.json({ status: 'limited' });
    if (mode === 'unavailable') return Response.json({ status: 'unavailable' });
    // #2614: 첫 호출만 실패하고 다시 부르면 되는 창구 흉내.
    if (mode === 'unavailable-once' && state.calls === 1) return Response.json({ status: 'unavailable' });
    if (mode === 'unreachable-once' && state.calls === 1) throw new TypeError('fetch failed');
    if (mode === 'bad-request') return Response.json({ error: { code: 'translate_request_invalid', details: [{ field: 'source_text', reason: 'too_long' }] } }, { status: 400 });
    if (mode === 'drop-url') return Response.json({ status: 'ok', translated_text: 'link removed', detected_lang: language });
    if (mode === 'no-lang') return Response.json({ status: 'ok', translated_text: 'x' });
    // 원문 언어가 target 과 같으면 Chat 이 원문을 ok 로 돌려준다.
    if (mode === 'same-language') return Response.json({ status: 'ok', translated_text: payload.source_text, detected_lang: payload.target_lang });
    // #2530: 이름을 코드로 바꾸는 새 B14 흉내 — 표에 없는 이름은 400 unknown_language.
    if (mode === 'resolve') {
      const resolved = { '스페인어': ['es', 'Español'], '일본어로': ['ja', '日本語'] }[payload.target_lang]
        || (/^[a-z]{2,3}$/.test(payload.target_lang) ? [payload.target_lang, payload.target_lang] : null);
      if (!resolved) return Response.json({ error: { code: 'translate_request_invalid', details: [{ field: 'target_lang', reason: 'unknown_language' }] } }, { status: 400 });
      return Response.json({ status: 'ok', translated_text: translate(payload.source_text, resolved[0]), detected_lang: language, target_lang: resolved[0], target_lang_name: resolved[1] });
    }
    return Response.json({ status: 'ok', translated_text: translate(payload.source_text, payload.target_lang), detected_lang: language });
  }
  return { fetchImpl, state };
}

function fakeGenericB14({ mode = 'ok', language = 'en', translate = (text, target) => '[' + target + '] ' + text } = {}) {
  const state = { calls: 0, payloads: [], headers: [], urls: [] };
  async function fetchImpl(url, init) {
    state.calls += 1;
    state.urls.push(String(url));
    const payload = JSON.parse(init.body);
    state.payloads.push(payload);
    state.headers.push(init.headers);
    const inner = JSON.parse(payload.messages[0].content);
    if (mode === 'slow') {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, 5000);
        init.signal?.addEventListener('abort', () => { clearTimeout(timer); reject(Object.assign(new Error('aborted'), { name: 'AbortError' })); }, { once: true });
      });
    }
    if (mode === 'bad-request') return Response.json({ error: { code: 'generic_request_invalid', message: 'bad', details: [{ field: 'messages', reason: 'invalid_value' }] } }, { status: 400 });
    if (mode === 'format-failure') return Response.json({ error: { code: 'generic_response_format_failed', message: 'bad' }, attempt_id: 103 }, { status: 422 });
    if (mode === 'unavailable') return Response.json({ error: { code: 'generic_model_unavailable', message: 'bad' }, attempt_id: 104 }, { status: 502 });
    if (mode === 'limited') return Response.json({ status: 'limited', attempt_id: 102 });
    if (mode === 'bad-shape') return Response.json({ status: 'ok', text: 'not json', rank: 1, elapsed_ms: 1, attempt_id: 105 });
    if (mode === 'resolve') {
      const resolved = { '스페인어': 'es', '일본어로': 'ja' }[inner.target_lang]
        || (/^[a-z]{2,3}$/.test(inner.target_lang) ? inner.target_lang : null);
      if (!resolved) return Response.json({ error: { code: 'generic_request_invalid', message: 'bad', details: [{ field: 'target_lang', reason: 'unknown_language' }] } }, { status: 400 });
      return Response.json({ status: 'ok', text: JSON.stringify({ translated_text: translate(inner.source_text, resolved), detected_lang: language, target_lang: resolved }), rank: 1, elapsed_ms: 1, attempt_id: 101 });
    }
    return Response.json({ status: 'ok', text: JSON.stringify({ translated_text: translate(inner.source_text, inner.target_lang), detected_lang: language }), rank: 1, elapsed_ms: 1, attempt_id: 101 });
  }
  return { fetchImpl, state };
}

async function translateWorld({ roles = {}, enabled = true, b14 = fakeB14(), rateLimiter = null, comments = 1, gatewayKey = 'test-key', timeoutMs = undefined, gatewayUrl = 'https://translate.example/api/pilot', userHashSecret = 'proxy-secret-for-test', onUsage = null, genericEnabled = false, genericB14 = fakeGenericB14(), genericKey = 'generic-test-key', genericTimeoutMs = undefined, genericUrl = 'https://generic.example' } = {}) {
  const clock = { at: T_NOW };
  const workspaceRepo = createMemoryWorkspaceRepo();
  // 저장 직후 훅(index.js 의 onCommit 과 같은 모양) — 서비스가 만들어진 뒤부터 번역 정리를 부른다.
  const hook = { service: null };
  const workspace = createWorkspaceService({ repo: workspaceRepo, productId: T_PRODUCT, onCommit: async ({ subjectId }) => { if (hook.service) await hook.service.purgeDeletedWorkspaceSources({ subjectId }); } });
  let tree = createTree({ subject: 'Moonlit garden', title: 'First light', note: 'a quiet evening', emotion: '설렘', date: '2026-12-01', url: T_PHOTO }, T_CLOCK);
  tree = addMoment(tree, { type: 'note', title: 'Second moment', note: 'follow-up' }, tree.moments[0].id, T_CLOCK);
  await workspace.write({ productId: T_PRODUCT, subjectId: 'alice' }, { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed' });
  const shareRepo = createMemoryShareRepo();
  let share = await shareRepo.create({ productId: T_PRODUCT, shareId: T_SHARE, subjectId: 'alice', treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', momentCount: 3 });
  share = await shareRepo.setDiscoverable({ productId: T_PRODUCT, subjectId: 'alice', shareId: share.shareId, discoverable: true });
  const visibilityRepo = createMemoryTreeVisibilityRepo();
  await visibilityRepo.set({ productId: T_PRODUCT, subjectId: 'alice', treeId: tree.id, visibility: 'public' });
  const roleFor = async ({ subjectId }) => roles[subjectId] ?? null;
  const communityRepo = createMemoryCommunityRepo({ now: () => T_CLOCK, roleFor });
  communityRepo.seedShares([share]);
  for (let i = 1; i <= comments; i += 1) {
    await communityRepo.createComment({ productId: T_PRODUCT, commentId: 'cmt' + i, shareId: T_SHARE, subjectId: 'carol', body: 'Comment number ' + i + ' says hello', clientKey: 'ck' + i });
  }
  const repo = createMemoryTranslationRepo({ now: () => clock.at });
  const logs = [];
  const service = createTextTranslationService({
    repo, shareRepo, communityRepo, workspaceRepo, visibilityRepo, productId: T_PRODUCT, admin: { roleFor }, rateLimiter,
    gateway: { enabled, url: gatewayUrl, key: gatewayKey, fetchImpl: b14.fetchImpl, timeoutMs, userHashSecret, genericEnabled, genericUrl, genericKey, genericFetchImpl: genericB14.fetchImpl, genericTimeoutMs },
    now: () => clock.at, makeId: (() => { let n = 0; return () => 'req-' + (n += 1); })(), log: (record) => logs.push(record)
  });
  hook.service = service;
  const authenticate = async (request) => {
    const subjectId = request.headers?.account;
    if (!subjectId) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.');
    return { productId: T_PRODUCT, subjectId };
  };
  const handler = createTextTranslationHandler({ authenticate, productId: T_PRODUCT, service, onUsage });
  const post = (account, body, { type = 'application/json' } = {}) => handler({
    method: 'POST', path: '/api/text-translations', headers: { ...(account ? { account } : {}), 'content-type': type }, body: typeof body === 'string' ? body : JSON.stringify(body)
  });
  const ask = (account, kind, sourceId, extra = {}) => post(account, { source_kind: kind, source_id: sourceId, share_id: T_SHARE, target_lang: 'ko', ...extra });
  return { clock, tree, repo, service, handler, post, ask, b14, genericB14, logs, communityRepo, visibilityRepo, workspace };
}
const usedBy = (world, subjectId) => world.repo.usageOf({ productId: T_PRODUCT, usageDay: kstDay(world.clock.at), subjectHash: subjectHash(subjectId) });

// #2407 3단계: 번역 호출 지점에서 결과 나누기가 이름만으로 1씩 오른다. 원문·번역 결과는 넘기지 않고,
// 세기가 던져도 번역은 된다. 검증 오류(400)는 세지 않는다.
test('#2441 공개가 아닌 글은 거절한다 — 비공개 트리·숨긴 댓글·없는 글·남의 트리 번호', async () => {
  const w = await translateWorld({ comments: 2 });
  const momentId = w.tree.moments[1].id;
  assert.equal((await w.ask('bob', 'moment_title', momentId)).status, 200);
  assert.equal((await w.ask('bob', 'tree_title', w.tree.id)).body.translated_text, '[ko] Moonlit garden');
  assert.equal((await w.ask('bob', 'tree_title', 'other-tree')).status, 404, '다른 트리 번호는 거절');
  assert.equal((await w.ask('bob', 'moment_title', 'no-such-moment')).status, 404);
  assert.equal((await w.ask('bob', 'comment', 'no-such-comment')).status, 404);
  // 댓글을 숨기면(운영 숨김) 번역도 돌려주지 않는다 — 이미 저장된 번역이 있어도.
  await w.ask('bob', 'comment', 'cmt1');
  await w.communityRepo.deleteComment({ productId: T_PRODUCT, subjectId: 'root', commentId: 'cmt1', admin: true });
  assert.equal((await w.ask('bob', 'comment', 'cmt1')).status, 404, '숨긴 댓글은 저장된 번역도 읽을 수 없다');
  // 다른 공유 번호의 글로는 읽을 수 없다
  assert.equal((await w.ask('bob', 'comment', 'cmt2', { share_id: 'x'.repeat(24) })).status, 404);
  const calls = w.b14.state.calls;
  // 트리를 나만 보기로 바꾸면 403 — 저장된 번역이 있어도 읽을 수 없다
  await w.visibilityRepo.set({ productId: T_PRODUCT, subjectId: 'alice', treeId: w.tree.id, visibility: 'private' });
  for (const [kind, id] of [['tree_title', w.tree.id], ['moment_title', momentId], ['comment', 'cmt2']]) {
    const closed = await w.ask('bob', kind, id);
    assert.equal(closed.status, 403, kind);
    assert.equal(closed.body.error.code, 'share_private', kind);
  }
  assert.equal(w.b14.state.calls, calls, '거절된 요청은 B14를 부르지 않는다');
});

test('#2441 트리·순간을 지우면 저장 직후 그 번역 행이 바로 지워진다 — 남은 글·남의 번역·댓글 번역은 그대로', async () => {
  const w = await translateWorld({ comments: 1 });
  const [first, second] = w.tree.moments;
  for (const [kind, id] of [['tree_title', w.tree.id], ['moment_title', first.id], ['moment_title', second.id], ['comment', 'cmt1']]) assert.equal((await w.ask('bob', kind, id)).status, 200, kind);
  assert.equal(w.repo.rows.size, 4);
  const stored = await w.workspace.read({ productId: T_PRODUCT, subjectId: 'alice' });
  const kept = { ...stored.state, trees: [{ ...w.tree, moments: w.tree.moments.filter((moment) => moment.id !== second.id) }] };
  // 순간 하나를 지운 저장 → 그 순간 번역만 사라진다
  await w.workspace.write({ productId: T_PRODUCT, subjectId: 'alice' }, { state: kept, expectedRevision: stored.revision, clientKey: 'delete-moment' });
  const left = [...w.repo.rows.values()].map((row) => row.sourceKind + ':' + row.sourceId).sort();
  assert.deepEqual(left, ['comment:cmt1', 'moment_title:' + first.id, 'tree_title:' + w.tree.id].sort());
  // 트리를 통째로 지운 저장 → 트리 제목·순간 번역이 사라지고, 댓글 번역(글쓴이가 따로 있다)은 그대로다
  const after = await w.workspace.read({ productId: T_PRODUCT, subjectId: 'alice' });
  await w.workspace.write({ productId: T_PRODUCT, subjectId: 'alice' }, { state: { ...after.state, trees: [] }, expectedRevision: after.revision, clientKey: 'delete-tree' });
  assert.deepEqual([...w.repo.rows.values()].map((row) => row.sourceKind), ['comment']);
  // 번역 행이 없는 글쓴이의 저장은 문서를 읽지 않고 끝난다
  assert.equal(await w.service.purgeDeletedWorkspaceSources({ subjectId: 'nobody' }), 0);
});

test('#2441 임대(60초)가 지난 대기 줄은 다시 얻을 수 있다', async () => {
  const w = await translateWorld();
  const key = { productId: T_PRODUCT, authorSubjectId: 'carol', sourceKind: 'comment', sourceId: 'cmt1', sourceHash: sourceHashOf('x'), targetLang: 'ko', translatorVersion: TRANSLATOR_VERSION };
  assert.deepEqual(await w.repo.claim(key), { claimed: true });
  assert.deepEqual(await w.repo.claim(key), { claimed: false, state: 'pending' });
  w.clock.at += 61_000;
  assert.deepEqual(await w.repo.claim(key), { claimed: true });
});

test('#2441 요청 확인: 알 수 없는 종류·언어·공유 번호, JSON이 아닌 요청, 이미 한국어인 글, 분당 횟수', async () => {
  const w = await translateWorld({ comments: 0, rateLimiter: createRateLimiter({ now: () => T_NOW }) });
  await w.communityRepo.createComment({ productId: T_PRODUCT, commentId: 'ko1', shareId: T_SHARE, subjectId: 'carol', body: '안녕하세요 반갑습니다 좋은 하루', clientKey: 'ko1' });
  await w.communityRepo.createComment({ productId: T_PRODUCT, commentId: 'en1', shareId: T_SHARE, subjectId: 'carol', body: 'English words here', clientKey: 'en1' });
  assert.equal((await w.ask('bob', 'moment_note', 'x')).status, 400, '1단계는 트리 제목·순간 제목·댓글만');
  assert.equal((await w.ask('bob', 'comment', 'en1', { target_lang: '' })).status, 400, '빈 대상 언어는 B14를 부르기 전에 거절한다');
  assert.equal((await w.ask('bob', 'comment', 'en1', { share_id: 'short' })).status, 400);
  assert.equal((await w.post('bob', '{}', { type: 'text/plain' })).status, 415);
  assert.equal((await w.post('bob', '{broken')).status, 400);
  const same = await w.ask('bob', 'comment', 'ko1');
  assert.deepEqual([same.status, same.body.error.code], [422, 'translation_same_language']);
  assert.equal(w.b14.state.calls, 0, '요청 확인에서 걸린 것은 B14를 부르지 않는다');
  assert.equal((await w.ask('bob', 'comment', 'ko1', { target_lang: 'en' })).status, 200, '한국어 글을 영어로는 번역한다');
  assert.equal((await w.ask('bob', 'comment', 'en1')).status, 200);
  let limited = 0;
  for (let i = 0; i < 40; i += 1) if ((await w.ask('bob', 'comment', 'en1')).status === 429) limited += 1;
  assert.ok(limited > 0, '저장된 번역을 읽는 요청도 분당 횟수를 센다(DB 보호)');
});

test('일반 창구 번역: 성공하면 저장되고 지시문·형식·시도 번호가 계약대로 간다', async () => {
  const w = await translateWorld({ genericEnabled: true });
  const res = await w.ask('bob', 'comment', 'cmt1');
  assert.equal(res.status, 200);
  assert.equal(res.body.translated_text, '[ko] Comment number 1 says hello');
  assert.equal(w.genericB14.state.calls, 1);
  assert.equal(w.b14.state.calls, 0, '옛 경로는 부르지 않는다');
  assert.ok(w.genericB14.state.urls[0].endsWith('/v1/tasks/generic'));
  assert.equal(genericTranslateEndpoint('https://generic.example/'), 'https://generic.example/v1/tasks/generic');
  const payload = w.genericB14.state.payloads[0];
  assert.equal(payload.system, TRANSLATE_SYSTEM_INSTRUCTION);
  assert.deepEqual(Object.keys(payload.messages[0]).sort(), ['content', 'role']);
  assert.equal(payload.messages[0].role, 'user');
  const inner = JSON.parse(payload.messages[0].content);
  assert.deepEqual(Object.keys(inner).sort(), ['content_type', 'source_text', 'target_lang']);
  assert.deepEqual(payload.response_schema.required, ['translated_text', 'detected_lang']);
  assert.equal(payload.first_content_ms, TRANSLATE_GENERIC_FIRST_CONTENT_MS);
  assert.equal(payload.first_content_ms, 12_000, '첫 글자 대기 12초(#3057)');
  assert.match(payload.user_hash, /^[0-9a-f]{32,128}$/);
  assert.equal(w.genericB14.state.headers[0]['x-padiem-app-id'], 'lovetree');
  assert.equal(w.genericB14.state.headers[0]['x-padiem-app-key'], 'generic-test-key');
  assert.equal(w.logs.find((row) => row.result === 'ok')?.attemptId, 101);
  assert.deepEqual(await usedBy(w, 'bob'), { pending: 0, used: 1 });
});

test('일반 창구 오류는 종류별로 안내하고 저장·횟수 없이 한 번으로 끝낸다(422는 다시 보내지 않는다)', async () => {
  const cases = [
    ['bad-request', 400, 'translate_generic_invalid_request', '번역할 글을 확인해 주세요.'],
    ['format-failure', 502, 'translate_generic_format_failure', '번역 결과가 올바르지 않아요. 잠시 뒤 다시 시도해 주세요.'],
    ['bad-shape', 502, 'translate_generic_format_failure', '번역 결과가 올바르지 않아요. 잠시 뒤 다시 시도해 주세요.'],
    ['unavailable', 502, 'translate_generic_unavailable', '지금은 번역할 수 없어요.'],
    ['limited', 503, 'translate_limited', '지금은 번역할 수 없어요.']
  ];
  for (const [mode, status, code, message] of cases) {
    // 옛 길 설정이 없을 때 일반 창구 실패가 그대로 화면에 온다(5xx/timeout 되돌림은 아래 별도 시험).
    const w = await translateWorld({ genericEnabled: true, enabled: false, genericB14: fakeGenericB14({ mode }) });
    const res = await w.ask('bob', 'comment', 'cmt1');
    assert.deepEqual([res.status, res.body.error.code, res.body.error.message], [status, code, message], mode);
    assert.equal(w.genericB14.state.calls, 1, `${mode}: 한 번만 보내고 다시 보내지 않는다`);
    assert.equal(w.b14.state.calls, 0, mode);
    assert.deepEqual(await usedBy(w, 'bob'), { pending: 0, used: 0 }, mode);
    const ready = await w.repo.findReady({
      productId: T_PRODUCT, authorSubjectId: 'carol', sourceKind: 'comment', sourceId: 'cmt1',
      sourceHash: sourceHashOf('Comment number 1 says hello'), targetLang: 'ko', translatorVersion: TRANSLATOR_VERSION
    });
    assert.equal(ready, null, `${mode}: 실패는 저장하지 않는다`);
  }
});

test('일반 창구 시간이 초과하면 504로 안내한다', async () => {
  const w = await translateWorld({ genericEnabled: true, enabled: false, genericB14: fakeGenericB14({ mode: 'slow' }), genericTimeoutMs: 30 });
  const res = await w.ask('bob', 'comment', 'cmt1');
  assert.deepEqual([res.status, res.body.error.code, res.body.error.message], [504, 'translate_generic_timeout', '번역이 오래 걸려요. 잠시 뒤 다시 시도해 주세요.']);
  assert.equal(w.genericB14.state.calls, 1);
  assert.deepEqual(await usedBy(w, 'bob'), { pending: 0, used: 0 });
});

test('#2895 일반 창구 번역: 4xx는 되돌리지 않고 옛 길이 없으면 그냥 실패한다', async () => {
  const bad = await translateWorld({ genericEnabled: true, genericB14: fakeGenericB14({ mode: 'bad-request' }) });
  const badRes = await bad.ask('bob', 'comment', 'cmt1');
  assert.equal(badRes.status, 400);
  assert.equal(badRes.body.error.code, 'translate_generic_invalid_request');
  assert.equal(bad.b14.state.calls, 0, '4xx는 옛 길로 되돌리지 않는다');

  const noOld = await translateWorld({ genericEnabled: true, enabled: false, genericB14: fakeGenericB14({ mode: 'unavailable' }) });
  const failed = await noOld.ask('bob', 'comment', 'cmt1');
  assert.equal(failed.status, 502);
  assert.equal(failed.body.error.code, 'translate_generic_unavailable');
  assert.equal(noOld.b14.state.calls, 0, '옛 길 설정이 없으면 옛 길을 부르지 않는다');
});

test('일반 창구: 글자 판별 언어가 대상과 같으면 모델을 부르지 않고 원문을 돌려준다', async () => {
  let calls = 0;
  const out = await requestGenericTranslation({
    url: 'https://generic.example', key: 'k', userHash: 'a'.repeat(64), contentType: 'comment',
    text: '今日はよい天気です', targetLanguage: 'ja',
    fetchImpl: async () => { calls += 1; throw new Error('호출하면 안 된다'); }
  });
  assert.equal(calls, 0);
  assert.deepEqual([out.sourceLanguage, out.translatedText, out.targetLanguage], ['ja', '今日はよい天気です', 'ja']);
});

test('일반 창구: 이름으로 쓴 대상 언어도 코드로 저장된다', async () => {
  const w = await translateWorld({ genericEnabled: true, genericB14: fakeGenericB14({ mode: 'resolve' }) });
  const res = await w.ask('bob', 'comment', 'cmt1', { target_lang: '스페인어' });
  assert.equal(res.status, 200);
  assert.deepEqual([res.body.target_lang, res.body.target_lang_name, res.body.translated_text], ['es', '스페인어', '[es] Comment number 1 says hello']);
});

test('#3000 번역 대상 언어 pt: 포르투갈어 코드를 받고, 같은 코드는 저장본을 다시 쓴다', async () => {
  const w = await translateWorld({ genericEnabled: true, genericB14: fakeGenericB14({ mode: 'resolve' }) });
  const first = await w.ask('bob', 'comment', 'cmt1', { target_lang: 'pt' });
  assert.equal(first.status, 200);
  assert.deepEqual([first.body.target_lang, first.body.cached], ['pt', false], 'pt 는 서버가 받는 대상 언어다');
  const again = await w.ask('bob', 'comment', 'cmt1', { target_lang: 'pt' });
  assert.equal(again.body.cached, true, '같은 pt 번역은 저장본을 읽는다');
  assert.equal(w.genericB14.state.calls, 1, '일반 창구를 다시 부르지 않는다');
  const korean = await w.ask('bob', 'comment', 'cmt1', { target_lang: 'ko' });
  assert.deepEqual([korean.status, korean.body.target_lang], [200, 'ko'], '다른 언어는 그대로 받는다');
});

// ───────────────────────── #2501 AI 도우미 2단계: 트리 정리·소개글(JSON 모드) ─────────────────────────
import { createAssistJsonHandler, buildTidyRequest, buildReviewRequest, buildIntroRequest, pickIntroMoments, topVocabulary, normalizeTidyAnswer, TIDY_PATH, INTRO_PATH, IMPORT_PATH, REVIEW_PATH, TIDY_MOMENT_LIMIT, INTRO_MOMENT_LIMIT, BLURB_LIMITS } from '../server/ai-assist-json.js';

test('#2521 locale 위치: tree_tidy는 locale을 보내지 않고 tree_review는 최상위 자리(mode·user_hash 옆)에 둔다', () => {
  const tree = { id: 'rt-own', title: '봄날 트리', moments: [
    { id: 'm1', title: '봄날 무대', keywords: [], date: '2026-01-01', createdOrder: 1 },
    { id: 'm2', title: '두 번째 무대', keywords: ['노래:봄날'], date: '2026-01-02', createdOrder: 2 },
  ] };
  const tidy = buildTidyRequest({ subjectId: J_SUBJECT, tree, userHashSecret: '비밀' });
  assert.ok(tidy, '태그 없는 순간이 있어 본문을 만든다');
  assert.deepEqual(Object.keys(tidy.body).sort(), ['mode', 'tidy', 'user_hash'], 'tree_tidy 최상위 키');
  assert.equal(JSON.stringify(tidy.body).includes('"locale"'), false, 'tree_tidy는 locale을 어디에도 보내지 않는다');
  const review = buildReviewRequest({ subjectId: J_SUBJECT, tree, locale: 'en', userHashSecret: '비밀' });
  assert.ok(review);
  assert.equal(review.body.locale, 'en', 'tree_review locale은 mode·user_hash와 같은 최상위 자리');
  assert.equal('locale' in review.body.review, false, 'review 안에는 locale이 없다(Chat이 400으로 거절하던 자리)');
  assert.deepEqual(Object.keys(review.body).sort(), ['locale', 'mode', 'review', 'user_hash']);
  assert.equal(buildReviewRequest({ subjectId: J_SUBJECT, tree, locale: 'fr', userHashSecret: '비밀' }).body.locale, 'ko', '지원하지 않는 언어는 ko로');
});

import { createUsageCounter, USAGE_METRICS } from '../server/usage-daily.js';

const J_SUBJECT = 'sub_assistjson01';
const J_OTHER = 'sub_assistjson02';
const NOTE_LONG = '가'.repeat(450);
const momentsFor = (count, tagged = 0) => Array.from({ length: count }, (_, i) => ({
  id: 'jm' + String(i + 1).padStart(3, '0'), parentId: i ? 'jm001' : null, title: i === 3 ? '제'.repeat(140) : '순간 ' + (i + 1),
  note: i === 3 ? NOTE_LONG : '메모 ' + (i + 1), keywords: i < tagged ? ['가수:에이', '노래:비'] : [], date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
  createdAt: '2026-01-01T00:00:' + String(i % 60).padStart(2, '0') + '.000Z', createdOrder: i + 1, emotion: '설렘', url: 'https://www.youtube.com/watch?v=abcdefghijk',
  mediaMetadata: { title: '영상 ' + (i + 1), channel: '채널 ' + (i % 3) }
}));
const jTrees = (overrides = {}) => [
  { id: 'jt-own', title: '내 트리', subject: '가수', moments: overrides.own || momentsFor(60, 5) },
  { id: 'jt-second', title: '둘째 트리', subject: '가수', moments: [{ id: 'js1', parentId: null, title: '다른 트리 순간', note: '', keywords: ['멤버:씨', '멤버:씨'] }] }
];
const JSON_URL = 'https://assist.example/api/pilot/v1/tasks/lovetree_assistant';
function fakeLane(answer = null) {
  const state = { calls: [], bodies: [], aborted: false };
  const fetchImpl = async (url, init) => {
    state.calls.push({ url: String(url), headers: init.headers });
    const body = JSON.parse(init.body);
    state.bodies.push(body);
    init.signal?.addEventListener?.('abort', () => { state.aborted = true; }, { once: true });
    const result = typeof answer === 'function' ? await answer(body, init) : answer;
    if (result instanceof Error) throw result;
    if (result?.__hang) await new Promise((resolve) => init.signal.addEventListener('abort', resolve, { once: true })).then(() => { throw new Error('aborted'); });
    return new Response(result?.raw ?? JSON.stringify(result?.json ?? { status: 'unavailable', tag_proposals: [], blurb_proposals: [] }), { status: result?.status ?? 200, headers: { 'content-type': 'application/json' } });
  };
  return { state, fetchImpl };
}
function jsonWorld({ trees = jTrees(), answer, enabled = true, authenticateAs = J_SUBJECT, timeoutMs = 5000, rateLimiter = null, unlimited = null, reviewEnabled = false, tierSupport = undefined } = {}) {
  const lane = fakeLane(answer);
  const usage = [];
  const logs = [];
  const loads = [];
  const writes = [];
  const handler = createAssistJsonHandler({
    authenticate: async () => { if (!authenticateAs) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.'); return { productId: PRODUCT, subjectId: authenticateAs }; },
    productId: PRODUCT, assistUrl: JSON_URL, assistKey: '시험키', enabled, userHashSecret: '비밀', fetchImpl: lane.fetchImpl, timeoutMs, rateLimiter, unlimited, reviewEnabled, tierSupport,
    // 저장 쪽 함수는 아예 받지 않는다 — 읽기 함수가 불린 횟수와 쓰기 흔적(writes)이 비어 있는지로 '제안만 한다'를 지킨다.
    loadTrees: async ({ subjectId }) => { loads.push(subjectId); return subjectId === J_SUBJECT ? trees : []; },
    onUsage: (metric) => usage.push(metric), log: (record) => logs.push(record)
  });
  const ask = (path, body, method = 'POST') => handler({ path, method, body: typeof body === 'string' ? body : JSON.stringify(body) });
  return { ask, lane, usage, logs, loads, writes };
}
const tidyAnswer = (ids, extra = {}) => ({ json: { status: 'ok', tag_proposals: ids.map((id) => ({ moment_id: id, tags: ['노래:에이', '무대:가요제'] })), ...extra } });

// #2528 후속(12-14 창5에서 페르소나 지은이 하루 20번 한도에 걸림): import_sort·캡처 상담과 달리
// tree_tidy·intro·tree_review 길은 user_tier를 싣지 않아 페르소나·Max도 창구에서 free로 읽혔다(upstream_limited).
test('#2646 정리 제안 버림 이유: 길마다 개수·id 형식 차이 통과·요청 밖 id 유지', () => {
  const req = { sentIds: ['jm006', 'jm007', '12345', 'Ab1', 'aB1'] };
  const mixed = normalizeTidyAnswer({ tag_proposals: [
    { moment_id: 12345, tags: ['가'] },
    { moment_id: ' jm006 ', tags: ['나'] },
    { moment_id: 'JM007', tags: ['다'] },
    { moment_id: 'not-sent', tags: ['라'] },
    { moment_id: 99999, tags: ['마'] },
    { moment_id: null, tags: ['바'] },
    { moment_id: 'moment:jm006', tags: ['사'] }
  ] }, req);
  assert.deepEqual(mixed.proposals, [
    { moment_id: '12345', tags: ['가'] },
    { moment_id: 'jm006', tags: ['나'] },
    { moment_id: 'jm007', tags: ['다'] }
  ], '숫자·앞뒤 공백·대소문자만 다른 id는 보낸 id로 맞춘다');
  assert.deepEqual(mixed.droppedByReason, { unknown_id: 4 }, '요청 밖 id·형식 깨짐·접두사는 여전히 버린다');
  assert.deepEqual([mixed.dropped, mixed.trimmed], [4, true]);

  const ambiguous = normalizeTidyAnswer({ tag_proposals: [
    { moment_id: 'AB1', tags: ['가'] },
    { moment_id: 'Ab1', tags: ['나'] }
  ] }, req);
  assert.deepEqual(ambiguous.proposals, [{ moment_id: 'Ab1', tags: ['나'] }], '대소문자가 겹치면 정확히 맞는 것만 통과');
  assert.deepEqual(ambiguous.droppedByReason, { unknown_id: 1 });

  const tags = normalizeTidyAnswer({ tag_proposals: [
    { moment_id: 'jm006', tags: ['가', '가', '  ', 42, 'x'.repeat(25), '나', '다', '라', '마'] }
  ] }, req);
  assert.deepEqual(tags.proposals, [{ moment_id: 'jm006', tags: ['가', '나', '다'] }]);
  assert.deepEqual(tags.droppedByReason, { duplicate_tag: 1, empty_tag: 2, tag_too_long: 1, tag_over_limit: 2 });
  assert.equal(tags.dropped, 6);
  assert.equal(tags.trimmed, false, '태그만 버려 제안이 남으면 trimmed는 종전대로 켜지 않는다');

  const tooLongOnly = normalizeTidyAnswer({ tag_proposals: [{ moment_id: 'jm006', tags: ['x'.repeat(30)] }] }, req);
  assert.deepEqual(tooLongOnly.proposals, []);
  assert.deepEqual(tooLongOnly.droppedByReason, { tag_too_long: 1, no_valid_tags: 1 }, '24자 넘는 태그는 자르지 않고 버리고 이유로 남긴다');

  const emptyTags = normalizeTidyAnswer({ tag_proposals: [{ moment_id: 'jm006', tags: [] }] }, req);
  assert.deepEqual(emptyTags.droppedByReason, { no_valid_tags: 1 });

  const duplicate = normalizeTidyAnswer({ tag_proposals: [
    { moment_id: 'jm006', tags: [] },
    { moment_id: 'jm006', tags: ['가'] },
    { moment_id: ' JM006 ', tags: ['나'] }
  ] }, req);
  assert.deepEqual(duplicate.proposals, [{ moment_id: 'jm006', tags: ['가'] }], '쓸 태그가 없던 첫 제안은 뒤 제안을 막지 않는다');
  assert.deepEqual(duplicate.droppedByReason, { no_valid_tags: 1, duplicate_moment: 1 });

  const clean = normalizeTidyAnswer({ tag_proposals: [{ moment_id: 'jm006', tags: ['가'] }] }, req);
  assert.deepEqual([clean.trimmed, clean.dropped, clean.droppedByReason], [false, 0, {}]);
});

test('#2530 대상 언어 입력 다듬기: 코드·이름·빈 값·긴 값', () => {
  assert.deepEqual(normalizeTargetLangInput('JA'), { text: 'ja', code: 'ja' });
  assert.deepEqual(normalizeTargetLangInput(' 한국어 '), { text: '한국어', code: null });
  assert.deepEqual(normalizeTargetLangInput('스페인어'), { text: '스페인어', code: null });
  assert.equal(normalizeTargetLangInput(''), null);
  assert.equal(normalizeTargetLangInput('   '), null);
  assert.equal(normalizeTargetLangInput('x'.repeat(61)), null);
  assert.equal(normalizeTargetLangInput(123), null);
  assert.equal(normalizeTargetLangInput(null), null);
});

// ---- #2528 B14 창구에 실는 user_tier (대표 결정 12-11 04:54: free·plus·pro·max·admin) ----

// ───────────────────────── #2502 AI 도우미 3단계: 말로 찾기(find) ─────────────────────────
import { FIND_PATH, collectExcludeVideoIds, findVideoIdFromUrl } from '../server/ai-assist-json.js';
import { createFakeFindOembedClient, FAKE_FIND_GOOD_IDS } from '../server/testing/fake-ai-assist.js';

const findTrees = () => ([
  { id: 'jt-own', title: '내 트리', moments: [
    { id: 'fm1', title: '봄날 무대', keywords: ['노래:봄날'], date: '2019-06-01', createdOrder: 1, url: 'https://www.youtube.com/watch?v=ownedvideo1', mediaMetadata: { title: '봄날 직캠', channel: '직캠 채널' } },
    { id: 'fm2', title: '두 번째', keywords: [], date: '2020-01-01', createdOrder: 2, url: 'https://youtu.be/ownedvideo2', mediaMetadata: { title: '두 번째 영상', channel: '채널2' } }
  ] },
  { id: 'jt-second', title: '둘째 트리', moments: [
    { id: 'fm3', title: '셋째', keywords: [], date: '', createdOrder: 3, url: 'https://www.youtube.com/shorts/ownedvideo3', mediaMetadata: {} }
  ] }
]);
function findWorld({ findMode = 'ok', findEnabled = true, trees = findTrees(), logs = [], rateLimiter = null, unlimited = null } = {}) {
  const fake = createFakeAiAssistFetch({ findMode });
  const handler = createAssistJsonHandler({
    authenticate: async () => ({ productId: PRODUCT, subjectId: J_SUBJECT }), productId: PRODUCT,
    assistUrl: JSON_URL, assistKey: '시험키', enabled: true, findEnabled, userHashSecret: '비밀', unlimited,
    fetchImpl: fake, oembedClient: createFakeFindOembedClient(),
    loadTrees: async () => trees, log: (record) => logs.push(record), ...(rateLimiter ? { rateLimiter } : {})
  });
  return { fake, logs, ask: (body) => handler({ path: FIND_PATH, method: 'POST', body: JSON.stringify(body) }) };
}

test('#2502 말로 찾기 단위: watch·youtu.be·shorts만 받고 제외 목록은 최근 순 50개까지', async () => {
  assert.equal(findVideoIdFromUrl('https://www.youtube.com/watch?v=findvideo01&t=9s'), 'findvideo01');
  assert.equal(findVideoIdFromUrl('https://youtu.be/findvideo02'), 'findvideo02');
  assert.equal(findVideoIdFromUrl('https://www.youtube.com/shorts/findvideo03'), 'findvideo03');
  assert.equal(findVideoIdFromUrl('https://www.youtube.com/playlist?list=PL123'), null, '재생목록 주소는 버린다');
  assert.equal(findVideoIdFromUrl('https://www.youtube.com/live/findvideo01'), null);
  assert.equal(findVideoIdFromUrl('findvideo01'), null, '맨 id는 주소가 아니다');
  assert.equal(findVideoIdFromUrl('https://youtube.com.evil.example/watch?v=findvideo01'), null);
  const many = [{ id: 't', moments: Array.from({ length: 60 }, (_, i) => ({
    id: 'm' + i, date: `2026-01-${String(i + 1).padStart(2, '0')}`, createdOrder: i + 1,
    url: `https://www.youtube.com/watch?v=vid${String(i).padStart(8, '0')}`
  })) }];
  const excluded = collectExcludeVideoIds(many);
  assert.equal(excluded.length, 50);
  assert.equal(excluded[0], 'vid00000059', '가장 최근 것이 먼저');
});

// 일반 창구 번역도 다른 일반 창구 셋과 같은 주소 규칙을 쓴다(https 또는 루프백 http).
test('일반 창구 번역: https 와 루프백 http 만 허용하고 나머지 주소는 창구를 부르지 않는다', async () => {
  const okBody = () => ({ ok: true, status: 200, text: async () => JSON.stringify({ status: 'ok', attempt_id: 7, text: JSON.stringify({ translated_text: 'hello', detected_lang: 'ko' }) }) });
  const params = { key: 'generic-test-key', userHash: 'a'.repeat(64), contentType: 'comment', text: '안녕하세요', targetLanguage: 'en' };
  let loopbackUrl = '';
  const translated = await requestGenericTranslation({ ...params, url: 'http://127.0.0.1:9123', fetchImpl: async (url) => { loopbackUrl = String(url); return okBody(); } });
  assert.equal(loopbackUrl, 'http://127.0.0.1:9123/v1/tasks/generic');
  assert.equal(translated.translatedText, 'hello');
  for (const url of ['http://example.com', 'http://user:pass@127.0.0.1:9123', 'https://user:pass@example.com', 'http://127.0.0.1:9123/?q=1', 'https://example.com/#hash']) {
    let called = false;
    await assert.rejects(() => requestGenericTranslation({ ...params, url, fetchImpl: async () => { called = true; return okBody(); } }), (error) => error.code === 'translate_generic_unavailable');
    assert.equal(called, false, url);
  }
  let httpsUrl = '';
  await requestGenericTranslation({ ...params, url: 'https://example.com/base/', fetchImpl: async (url) => { httpsUrl = String(url); return okBody(); } });
  assert.equal(httpsUrl, 'https://example.com/base/v1/tasks/generic');
  assert.equal(genericTranslateEndpoint('http://127.0.0.1:9123/'), 'http://127.0.0.1:9123/v1/tasks/generic');
  assert.equal(genericTranslateEndpoint('http://localhost:9123'), 'http://localhost:9123/v1/tasks/generic');
  assert.equal(genericTranslateEndpoint('http://example.com'), '');
  assert.equal(genericTranslateEndpoint('http://user:pass@127.0.0.1:9123'), '');
});

// #2880: 옛 B14 번역 길·스위치가 없어졌다 — 일반 창구 설정이 없으면 번역은 꺼지고, 창구 실패는 되돌림 없이 실패 안내와 한 줄 기록으로 끝난다.
test('#2880 번역: 옛 길 없이 일반 창구 하나뿐이고, 창구 실패는 화면 실패 안내·[lovetree-ai-generic-failure] 한 줄로 끝난다', async () => {
  const { createTranslationRequester } = await import('../server/text-translation.js');
  const off = createTranslationRequester({ genericUrl: '', genericKey: '' });
  assert.equal(off.enabled(), false, '일반 창구 설정이 없으면 번역이 꺼진다');
  const lines = [];
  const originalWarn = console.warn;
  console.warn = (...args) => { lines.push(args); };
  try {
    for (const [mode, code, reason] of [['500', 'translate_generic_unavailable', 'http_500'], ['timeout', 'translate_generic_timeout', 'timeout']]) {
      let calls = 0;
      const requester = createTranslationRequester({
        genericUrl: 'https://generic.test', genericKey: 'fixture',
        genericFetchImpl: async (_url, init) => {
          calls += 1;
          if (mode === 'timeout') return new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
          return new Response('upstream error', { status: 500 });
        },
        genericTimeoutMs: 20, userHashSecret: 'x'.repeat(32)
      });
      assert.equal(requester.enabled(), true);
      await assert.rejects(
        () => requester.request({ userHash: 'a'.repeat(64), contentType: 'comment', text: '안녕하세요', targetLanguage: 'en' }),
        (error) => error.code === code
      );
      assert.equal(calls, 1, mode + ': 일반 창구 한 번뿐(옛 길 없음)');
    }
  } finally {
    console.warn = originalWarn;
  }
  const failure = lines.filter((args) => String(args[0]).includes('[lovetree-ai-generic-failure]')).map((args) => JSON.parse(String(args[1])));
  for (const reason of ['http_500', 'timeout']) {
    const mine = failure.filter((record) => record.feature === 'translate' && record.reason === reason);
    assert.equal(mine.length, 1, reason + ': 창구 실패 한 줄');
  }
  assert.equal(lines.some((args) => String(args[0]).includes('[lovetree-ai-fallback]')), false, '옛 되돌림 기록 없음');
});

// #2880: 옛 B14 전용 창구 함수·환경 이름이 코드(주석 제외)에 남지 않았는지 저장소를 훑는다.
test('#2880 옛 B14 창구 함수·환경 이름이 코드에 남지 않는다', async () => {
  const { readdirSync, readFileSync, statSync } = await import('node:fs');
  const { join, relative } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const root = fileURLToPath(new URL('..', import.meta.url));
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      const st = statSync(full);
      if (st.isDirectory()) walk(full);
      else if (/\.(?:m?js|cjs|html)$/.test(name)) files.push(full);
    }
  };
  for (const dir of ['server', 'public/v41', 'functions', 'scripts']) walk(join(root, dir));
  const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  const banned = [
    'requestB14Translation', 'translateEndpoint', 'TRANSLATE_TASK_PATH', 'TRANSLATE_TIMEOUT_MS', 'TRANSLATE_MAX_RESPONSE_BYTES',
    'requestScoutDraftWithFallback', 'describeScoutFailure', 'logScoutFailure', 'SCOUT_TIMEOUT_MS',
    'createHttpModerationJudge', 'createModerationJudgeWithFallback', 'callJsonLane', 'callFindLane', 'b14Usable', 'genericFallbackDecision',
    'askLegacy', 'capturePayload', 'progressiveAskSource', 'prefetchAskFirstText', 'replayStream', 'inspectGenericSseBlock',
    'buildAssistPayload', 'assistTreeSummaries', 'assistReplyLocale', 'rejectsScreenName', 'assistStreamThrough', 'ASSIST_PATH', 'ASSIST_TIMEOUT_MS',
    'runWithGenericFallback', 'logGenericFallback', 'shouldFallbackGeneric', 'httpGenericFallback', 'lovetree-ai-fallback', 'askGenericEnabled',
    'LT_AI_TRANSLATE_ENABLED', 'LT_AI_TRANSLATE_URL', 'LT_AI_TRANSLATE_KEY', 'LT_AI_DRAFT_URL', 'LT_AI_DRAFT_KEY',
    'LT_AI_MODERATION_URL', 'LT_AI_MODERATION_KEY', 'LT_AI_ASSIST_URL', 'LT_AI_ASSIST_KEY', 'LT_AI_ASSIST_LOCALE',
    'LT_TRANSLATE_GENERIC_ENABLED', 'LT_SCOUT_DRAFT_GENERIC_ENABLED', 'LT_MODERATION_GENERIC_ENABLED',
    'LT_ASSIST_JSON_GENERIC_ENABLED', 'LT_ASSIST_ASK_GENERIC_ENABLED'
  ];
  const hits = [];
  for (const file of files) {
    const code = strip(readFileSync(file, 'utf8'));
    for (const word of banned) if (new RegExp('\\b' + word + '\\b').test(code)) hits.push(relative(root, file).replace(/\\/g, '/') + ':' + word);
  }
  assert.deepEqual(hits, [], '옛 B14 전용 함수·환경 이름이 남아 있다');
});
