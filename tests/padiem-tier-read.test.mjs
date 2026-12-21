// #2592 PADIEM 등급 읽기: 가짜 Chat 서버로만 시험한다(운영 주소는 부르지 않는다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createPadiemTierReader, padiemTierReaderFromEnv, PADIEM_TIER_REASONS } from '../server/padiem-tier-read.js';
import { createUnlimitedResolver, entitlementFor, b14UserTier, TRANSLATION_TIER_LIMITS } from '../server/member-tier.js';
import { createTextTranslationService } from '../server/text-translation.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryShareRepo } from '../server/testing/memory-share-repo.js';
import { createMemoryCommunityRepo } from '../server/testing/memory-community-repo.js';
import { createMemoryTreeVisibilityRepo } from '../server/testing/memory-tree-visibility-repo.js';
import { createMemoryTranslationRepo } from '../server/testing/memory-translation-repo.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createTree, addMoment } from '../src/domain.js';
import { tierCardModel, customerDetailModel } from '../src/admin-view.js';

const KEY = 'test-tier-read-key-do-not-print';
const PRODUCT = 'lovetree-2592-test';
const SUB = 'sub_2592tierreadaa11';
const SHARE = 's'.repeat(24);
const CLOCK = '2026-12-12T00:00:00.000Z';

async function fakeChatServer(handler) {
  const calls = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString('utf8');
    let body = null;
    try { body = JSON.parse(raw); } catch { body = null; }
    calls.push({ method: req.method, url: req.url, headers: { ...req.headers }, body, raw });
    const out = handler(calls[calls.length - 1], calls.length);
    if (out?.hang) return; // 시간 초과 시험용: 응답하지 않는다
    res.writeHead(out?.status ?? 200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(out?.json ?? { ok: true, tier: 'plus', reason: 'approved', cache_seconds: 60 }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/api/ops/member-tier`;
  return { url, calls, close: () => new Promise((resolve) => server.close(resolve)) };
}

function readerFor(url, extra = {}) {
  const logs = [];
  const reader = createPadiemTierReader({ url, key: KEY, logError: (e, scope) => logs.push({ code: e.code, scope }), ...extra });
  return { reader, logs };
}

test('#2592 등급 넷과 이유 다섯을 그대로 읽는다', async () => {
  const tiers = ['free', 'plus', 'pro', 'max'];
  let i = 0;
  const fake = await fakeChatServer(() => {
    const tier = tiers[i % tiers.length];
    const reason = PADIEM_TIER_REASONS[i % PADIEM_TIER_REASONS.length];
    i += 1;
    return { json: { ok: true, tier, reason, cache_seconds: 60 } };
  });
  try {
    const { reader } = readerFor(fake.url);
    for (let n = 0; n < tiers.length; n += 1) {
      const got = await reader.tierFor(SUB + n);
      assert.equal(got.tier, tiers[n], tiers[n]);
      assert.equal(got.source, 'padiem');
    }
    assert.deepEqual([...PADIEM_TIER_REASONS], ['approved', 'not_approved', 'no_member_record', 'invalid_member_record', 'no_chat_link']);
    // 이유 다섯 개를 한 계정씩(캐시 우회 위해 계정을 바꾼다) 확인
    for (let n = 0; n < PADIEM_TIER_REASONS.length; n += 1) {
      const one = await fakeChatServer(() => ({ json: { ok: true, tier: 'free', reason: PADIEM_TIER_REASONS[n], cache_seconds: 60 } }));
      try {
        const { reader: r } = readerFor(one.url);
        assert.equal((await r.tierFor(SUB)).reason, PADIEM_TIER_REASONS[n]);
      } finally { await one.close(); }
    }
  } finally { await fake.close(); }
});

test('#2592 60초 캐시: 두 번째 호출은 서버에 가지 않는다', async () => {
  const fake = await fakeChatServer(() => ({ json: { ok: true, tier: 'pro', reason: 'approved', cache_seconds: 60 } }));
  try {
    const { reader } = readerFor(fake.url);
    assert.equal((await reader.tierFor(SUB)).tier, 'pro');
    assert.equal((await reader.tierFor(SUB)).cached, true, '캐시에서 읽는다');
    assert.equal((await reader.tierFor(SUB)).tier, 'pro');
    assert.equal(fake.calls.length, 1, '서버 호출은 한 번뿐이다');
  } finally { await fake.close(); }
});

test('#2592 보내는 헤더에 Cookie·Authorization·Origin이 없고 본문은 account_id 하나뿐이다', async () => {
  const fake = await fakeChatServer(() => ({ json: { ok: true, tier: 'free', reason: 'no_member_record', cache_seconds: 60 } }));
  try {
    const { reader } = readerFor(fake.url);
    await reader.tierFor(SUB);
    assert.equal(fake.calls.length, 1);
    const call = fake.calls[0];
    assert.equal(call.method, 'POST');
    assert.ok(!call.url.includes('?'), '쿼리 문자열이 없다');
    assert.equal(call.headers['x-padiem-tier-read-key'], KEY);
    assert.equal(call.headers['content-type'], 'application/json');
    for (const banned of ['cookie', 'authorization', 'origin']) assert.equal(call.headers[banned], undefined, banned + '가 없어야 한다');
    assert.deepEqual(Object.keys(call.body), ['account_id']);
    assert.equal(call.body.account_id, SUB);
  } finally { await fake.close(); }
});

test('#2592 400·503·시간 초과면 마지막 값을, 그것도 없으면 null(러브트리 기록)로 떨어진다', async () => {
  let mode = 'ok';
  const fake = await fakeChatServer(() => {
    if (mode === '400') return { status: 400, json: { ok: false, error: { code: 'tier_read_invalid_request' } } };
    if (mode === '503') return { status: 503, json: { ok: false, error: { code: 'tier_read_unavailable' } } };
    if (mode === 'hang') return { hang: true };
    return { json: { ok: true, tier: 'max', reason: 'approved', cache_seconds: 60 } };
  });
  try {
    let at = Date.parse('2026-12-12T00:00:00Z');
    const { reader } = readerFor(fake.url, { now: () => at, timeoutMs: 120 });
    assert.equal((await reader.tierFor(SUB)).tier, 'max');
    at += 61_000; // 캐시 만료 뒤 마지막 값으로 버틴다
    mode = '400';
    assert.equal((await reader.tierFor(SUB)).tier, 'max', '400이면 마지막 PADIEM 값');
    mode = '503';
    assert.equal((await reader.tierFor(SUB)).tier, 'max', '503이면 마지막 PADIEM 값');
    mode = 'hang';
    assert.equal((await reader.tierFor(SUB)).tier, 'max', '시간 초과면 마지막 PADIEM 값');
    // 처음부터 실패하면 null이다(호출 쪽이 러브트리 기록을 쓴다)
    reader.clearCache();
    mode = '503';
    assert.equal(await reader.tierFor(SUB), null, '받은 값이 없으면 null이다');
    mode = 'hang';
    assert.equal(await reader.tierFor(SUB), null, '시간 초과에도 받은 값이 없으면 null이다');
  } finally { await fake.close(); }
});

test('#2592 401이면 운영 오류 기록을 남기고 키·본문은 남기지 않으며 마지막 값으로 떨어진다', async () => {
  let ok = true;
  const fake = await fakeChatServer(() => ok
    ? { json: { ok: true, tier: 'plus', reason: 'approved', cache_seconds: 60 } }
    : { status: 401, json: { ok: false, error: { code: 'tier_read_unauthorized' } } });
  try {
    let at = Date.parse('2026-12-12T00:00:00Z');
    const { reader, logs } = readerFor(fake.url, { now: () => at });
    assert.equal((await reader.tierFor(SUB)).tier, 'plus');
    at += 61_000;
    ok = false;
    assert.equal((await reader.tierFor(SUB)).tier, 'plus', '401이면 마지막 PADIEM 값');
    assert.equal(logs.length, 1);
    assert.equal(logs[0].code, 'padiem_tier_read_401');
    assert.ok(!JSON.stringify(logs).includes(KEY), '키가 기록에 없다');
    assert.ok(!JSON.stringify(logs).includes('tier_read_unauthorized'), '응답 본문 코드는 남기지 않는다');
  } finally { await fake.close(); }
});

test('#2592 키가 없으면 부르지 않고, 미리보기 환경도 부르지 않는다', async () => {
  const fake = await fakeChatServer(() => ({ json: { ok: true, tier: 'max', reason: 'approved', cache_seconds: 60 } }));
  try {
    const noKey = createPadiemTierReader({ url: fake.url, key: '', fetchImpl: () => { throw new Error('불러서는 안 된다'); } });
    assert.equal(noKey.enabled, false);
    assert.equal(await noKey.tierFor(SUB), null);
    const preview = readerFor(fake.url, { preview: true }).reader;
    assert.equal(preview.enabled, false);
    assert.equal(await preview.tierFor(SUB), null);
    const fromEnv = padiemTierReaderFromEnv({ PADIEM_TIER_READ_URL: fake.url });
    assert.equal(fromEnv.enabled, false, '환경값에 키가 없으면 꺼진다');
    assert.equal(await fromEnv.tierFor(SUB), null);
    const previewEnv = padiemTierReaderFromEnv({ PADIEM_TIER_READ_URL: fake.url, PADIEM_TIER_READ_KEY: KEY, LOVETREE_PREVIEW: '1' });
    assert.equal(previewEnv.enabled, false, '미리보기 환경이면 꺼진다');
    assert.equal(fake.calls.length, 0, '한 번도 부르지 않았다');
  } finally { await fake.close(); }
});

test('#2592 판정 순서: 운영 역할이 PADIEM보다 먼저고, 그다음 PADIEM, 그다음 러브트리 기록', async () => {
  const fake = await fakeChatServer(() => ({ json: { ok: true, tier: 'free', reason: 'not_approved', cache_seconds: 60 } }));
  try {
    const { reader } = readerFor(fake.url);
    const roles = new Map([[SUB, 'admin']]);
    const admin = { roleFor: async ({ subjectId }) => roles.get(subjectId) ?? null };
    const tierRepo = { tierFor: async () => ({ tier: 'pro', expiresAt: null }) };
    const resolver = createUnlimitedResolver({ admin, tierRepo, padiemTierReader: reader, productId: PRODUCT });
    // 관리자 역할: PADIEM free보다 admin이 먼저고, PADIEM을 묻지도 않는다
    assert.equal(await resolver.userTier(SUB), 'admin');
    assert.equal((await resolver.describeTier(SUB)).tierSource, 'role');
    assert.equal(fake.calls.length, 0, '역할이 있으면 PADIEM을 묻지 않는다');
    // 역할 없음: PADIEM free가 러브트리 기록 pro보다 먼저다
    roles.delete(SUB);
    assert.equal(await resolver.userTier(SUB), 'free', 'PADIEM free가 러브트리 pro를 이긴다');
    assert.equal((await resolver.describeTier(SUB)).tierSource, 'padiem');
    assert.equal(entitlementFor({ padiemTier: 'plus', tier: 'pro', limits: TRANSLATION_TIER_LIMITS }).tier, 'plus');
    assert.equal(b14UserTier({ padiemTier: 'pro', tier: 'free' }), 'pro');
    assert.equal(b14UserTier({ role: 'ai_customer', padiemTier: 'free' }), 'max', 'AI 고객 역할이 PADIEM보다 먼저다');
    // PADIEM을 못 읽으면(null) 러브트리 기록으로 떨어진다
    const off = createUnlimitedResolver({ admin, tierRepo, productId: PRODUCT });
    assert.equal(await off.userTier(SUB), 'pro', '읽을 수 없으면 러브트리 기록이다');
    assert.equal((await off.describeTier(SUB)).tierSource, 'lovetree');
  } finally { await fake.close(); }
});

test('#2592 B14 user_tier가 PADIEM 값을 따르고 번역 한도도 같은 값을 본다', async () => {
  const fake = await fakeChatServer(() => ({ json: { ok: true, tier: 'plus', reason: 'approved', cache_seconds: 60 } }));
  try {
    const { reader } = readerFor(fake.url);
    const admin = { roleFor: async () => null };
    const tierRepo = { tierFor: async () => ({ tier: 'free', expiresAt: null }) };
    const resolver = createUnlimitedResolver({ admin, tierRepo, padiemTierReader: reader, productId: PRODUCT });
    assert.equal(await resolver.userTier(SUB), 'plus', '도우미 B14 값은 PADIEM 등급이다');

    // 번역 서비스도 같은 읽기 도구를 써서 B14에 plus를 보낸다(러브트리 기록은 free)
    const payloads = [];
    const workspaceRepo = createMemoryWorkspaceRepo();
    const workspace = createWorkspaceService({ repo: workspaceRepo, productId: PRODUCT });
    const tree0 = createTree({ subject: 'Moonlit garden', title: 'First light', note: 'a quiet evening', emotion: '설렘', date: '2026-12-01', url: 'https://front.test/api/media/123e4567-e89b-42d3-a456-426614174000.jpg' }, CLOCK);
    const tree = addMoment(tree0, { type: 'note', title: 'Second moment', note: 'follow-up' }, tree0.moments[0].id, CLOCK);
    await workspace.write({ productId: PRODUCT, subjectId: 'alice' }, { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed' });
    const shareRepo = createMemoryShareRepo();
    let share = await shareRepo.create({ productId: PRODUCT, shareId: SHARE, subjectId: 'alice', treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', momentCount: 3 });
    share = await shareRepo.setDiscoverable({ productId: PRODUCT, subjectId: 'alice', shareId: share.shareId, discoverable: true });
    const visibilityRepo = createMemoryTreeVisibilityRepo();
    await visibilityRepo.set({ productId: PRODUCT, subjectId: 'alice', treeId: tree.id, visibility: 'public' });
    const communityRepo = createMemoryCommunityRepo({ now: () => CLOCK, roleFor: async () => null });
    communityRepo.seedShares([share]);
    await communityRepo.createComment({ productId: PRODUCT, commentId: 'cmt1', shareId: SHARE, subjectId: 'carol', body: 'Comment number one says hello', clientKey: 'ck1' });
    const repo = createMemoryTranslationRepo({ now: () => Date.parse(CLOCK) });
    const service = createTextTranslationService({
      repo, shareRepo, communityRepo, workspaceRepo, visibilityRepo, productId: PRODUCT, admin, unlimited: resolver,
      gateway: {
        // #2880: 번역 창구는 일반 창구 하나뿐이다 — 봉투(text=안쪽 JSON)로 답한다.
        genericUrl: 'https://translate.example/api/pilot', genericKey: 'test-key', userHashSecret: 'proxy-secret-for-test',
        fetchImpl: async (url, init) => {
          const body = JSON.parse(init.body);
          payloads.push(body);
          const inner = JSON.parse(body.messages[0].content);
          return Response.json({ status: 'ok', text: JSON.stringify({ translated_text: '[ko] ' + inner.source_text, detected_lang: 'en', target_lang: 'ko' }) });
        }
      },
      now: () => Date.parse(CLOCK), log: () => {}
    });
    const out = await service.translate({ subjectId: SUB, kind: 'comment', sourceId: 'cmt1', shareId: SHARE, targetLang: 'ko' });
    assert.equal(out.status, 'ok');
    assert.equal(payloads.length, 1, '일반 창구를 한 번 불렀다');
    assert.equal(payloads[0].user_tier, 'plus', '번역 일반 창구 값도 PADIEM 등급이다');
  } finally { await fake.close(); }
});

test('#2592 운영센터 등급 카드에 출처(PADIEM / 러브트리 기록)를 작게 붙인다', () => {
  assert.equal(tierCardModel({ role: null, tier: 'plus', tierSource: 'padiem' }).sourceText, 'PADIEM');
  assert.equal(tierCardModel({ role: null, tier: 'plus', tierSource: 'lovetree' }).sourceText, '러브트리 기록');
  assert.equal(tierCardModel({ role: null, tier: 'plus' }).sourceText, '러브트리 기록', '출처가 없으면 러브트리 기록으로 본다');
  assert.equal(tierCardModel({ role: 'admin', tier: 'admin', tierSource: 'role' }).sourceText, '', '역할로 정해진 등급은 출처를 붙이지 않는다');
  const detail = customerDetailModel({ ok: true, payload: { ok: true, customer: { tier: 'plus', tierSource: 'padiem' } } });
  assert.equal(detail.tierSource, 'padiem', '상세 모델이 출처를 카드까지 잇는다');
  assert.equal(tierCardModel(detail).sourceText, 'PADIEM');
});

test('#3067 PADIEM 창구가 응답도 거절도 없이 멈춰도 등급 읽기는 기한 안에 null 로 끝난다', async () => {
  const reader = createPadiemTierReader({ url: 'https://tier.example/api/ops/member-tier', key: 'test-key', timeoutMs: 30, fetchImpl: () => new Promise(() => {}) });
  const started = Date.now();
  const first = await reader.tierFor('sub_hang');
  const elapsed = Date.now() - started;
  assert.equal(first, null, '멈춘 창구는 값 없음으로 닫는다');
  assert.ok(elapsed < 1500, `기한(30ms + 여유 500ms) 안에 끝난다 — ${elapsed}ms`);
  // 멈춘 약속을 붙잡고 있지 않으므로 다음 요청도 다시 시도한다(여전히 멈춰 있으면 다시 기한 안에 null).
  const second = await reader.tierFor('sub_hang');
  assert.equal(second, null);
});
