import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createTree } from '../src/domain.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryShareRepo } from '../server/testing/memory-share-repo.js';
import { createMemoryTreeVisibilityRepo } from '../server/testing/memory-tree-visibility-repo.js';
import { createMemoryCommunityRepo } from '../server/testing/memory-community-repo.js';
import { createCommunityService } from '../server/community-service.js';
import * as moderation from '../server/ai-auto-moderation.js';
import { createGenericModerationJudge, MODERATION_FIRST_CONTENT_MS } from '../server/ai-moderation-generic.js';

const productId = 'moderation-generic-test';
const principal = subjectId => ({ productId, subjectId });
const clock = '2026-11-01T00:00:00.000Z';
const shareId = 's'.repeat(24);
const config = { genericEnabled: true, genericUrl: 'https://generic.example', genericKey: 'test-key', userHashSecret: 'test-secret', genericTimeoutMs: 30 };

function fakeGateway(mode, verdict = 'allow', category = 'none', confidence = 0.99) {
  const calls = [];
  return {
    calls,
    fetchImpl: async (url, init) => {
      const payload = JSON.parse(init.body);
      calls.push({ url: String(url), payload, headers: init.headers });
      if (String(url).includes('/v1/tasks/generic')) {
        if (mode === 'timeout') return new Promise(() => {});
        if (mode === 'slow') await new Promise(resolve => setTimeout(resolve, 150));
        if (mode === 'bad-json') return Response.json({ status: 'ok', text: 'not json' });
        if (mode === 'invalid-shape') return Response.json({ status: 'ok', text: JSON.stringify({ verdict: 'hide', category: 'none', confidence: 1 }) });
        if (typeof mode === 'number') return Response.json({ error: { code: 'failed' } }, { status: mode });
        return Response.json({ status: 'ok', text: JSON.stringify({ verdict, category, confidence }), attempt_id: 17 });
      }
      return Response.json({ status: 'ok', decision: { target_id: payload.target.target_id, verdict: 'allow', category: 'none', confidence: 0.99 } });
    }
  };
}

async function world(gateway, options = {}) {
  const workspaceRepo = createMemoryWorkspaceRepo();
  const workspace = createWorkspaceService({ repo: workspaceRepo, productId });
  const tree = createTree({ subject: '시험', title: '시험 순간', note: '가짜 내용', emotion: '설렘', date: '2026-11-01', url: '' }, clock);
  await workspace.write(principal('owner'), { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed' });
  const shareRepo = createMemoryShareRepo();
  let share = await shareRepo.create({ productId, shareId, subjectId: 'owner', treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', momentCount: 1 });
  share = await shareRepo.setDiscoverable({ productId, subjectId: 'owner', shareId, discoverable: true });
  const visibilityRepo = createMemoryTreeVisibilityRepo();
  await visibilityRepo.set({ productId, subjectId: 'owner', treeId: tree.id, visibility: 'public' });
  const communityRepo = createMemoryCommunityRepo({ now: () => clock });
  communityRepo.seedShares([share]);
  const community = createCommunityService({ communityRepo, shareRepo, workspaceRepo, productId, admin: { roleFor: async () => null }, makeId: () => 'c'.repeat(24), now: () => Date.parse(clock) });
  const comment = await community.comment('reader', shareId, '확인할 공개 글', 'comment-seed');
  const moderator = moderation.createAutoModerator({
    communityRepo, shareRepo, workspaceRepo, visibilityRepo, productId, enabled: true, autoHide: true,
    url: 'https://legacy.example/legacy', key: 'legacy-test-key', fetchImpl: gateway.fetchImpl,
    ...config, ...options
  });
  assert.equal(moderator.reviewComment({ id: comment.id, shareId }), true);
  if (options.onPending) await options.onPending({ moderator, comment, communityRepo, visibilityRepo, tree });
  await moderator.waitForIdle();
  return { moderator, comment, communityRepo };
}

test('#2880 일반 판단 설정은 일반 창구 주소·앱 키만 읽는다(옛 전용 창구 설정·스위치 없음)', () => {
  const defaults = moderation.readAiModerationSettings({});
  assert.equal(defaults.genericUrl, '');
  assert.equal(defaults.genericKey, '');
  assert.equal('url' in defaults, false, '옛 전용 창구 주소 칸 없음');
  assert.equal('genericEnabled' in defaults, false, '스위치 없음');
  const settings = moderation.readAiModerationSettings({ LT_MODERATION_GENERIC_URL: 'https://generic.example', LT_MODERATION_GENERIC_KEY: 'test-key' });
  assert.equal(settings.genericUrl, 'https://generic.example');
  assert.equal(settings.genericKey, 'test-key');
});

test('일반 판단은 공개 대상만 보내고 숨김·통과·보류를 기존 처리에 전달한다', async () => {
  for (const [verdict, category, state, hidden] of [['hide', 'spam', 'hidden', true], ['allow', 'none', 'allow', false], ['review', 'hate', 'review', false]]) {
    const gateway = fakeGateway('ok', verdict, category);
    const w = await world(gateway);
    assert.equal(gateway.calls.length, 1);
    const sent = gateway.calls[0];
    assert.ok(sent.url.endsWith('/v1/tasks/generic'));
    assert.equal(sent.headers['x-padiem-app-id'], 'lovetree');
    assert.equal(sent.headers['x-padiem-app-key'], 'test-key');
    assert.match(sent.payload.user_hash, /^[a-f0-9]{64}$/);
    assert.equal(sent.payload.first_content_ms, MODERATION_FIRST_CONTENT_MS);
    assert.equal(sent.payload.first_content_ms, 12_000, '첫 글자 대기 12초(#3057)');
    assert.deepEqual(sent.payload.response_schema.required, ['verdict', 'category', 'confidence']);
    const inner = JSON.parse(sent.payload.messages[0].content);
    assert.deepEqual(Object.keys(inner).sort(), ['tags', 'target_type', 'text', 'title', 'url', 'video_channel', 'video_title']);
    assert.equal(JSON.stringify(sent.payload).includes('owner'), false);
    assert.equal(JSON.stringify(sent.payload).includes('reader'), false);
    assert.equal(JSON.stringify(sent.payload).includes(w.comment.id), false);
    const saved = await w.communityRepo.getComment({ productId, commentId: w.comment.id });
    assert.equal(saved.status === 'hidden', hidden, verdict);
    const rows = w.communityRepo.auditRows().filter(row => row.actorSubjectId === moderation.AI_MODERATION_ACTOR);
    assert.equal(JSON.parse(rows.at(-1).reason).state, state, verdict);
  }
});

test('오류와 시간 초과는 숨김이나 통과 없이 사람 확인 대기로 남는다', async () => {
  for (const mode of [400, 422, 502, 'timeout', 'bad-json', 'invalid-shape']) {
    const gateway = fakeGateway(mode);
    // 옛 길 설정이 없을 때의 실패 처리(5xx/timeout 되돌림은 별도 시험).
    const w = await world(gateway, { url: '', key: '' });
    const comment = await w.communityRepo.getComment({ productId, commentId: w.comment.id });
    assert.equal(comment.status, 'visible', String(mode));
    assert.equal(w.communityRepo.auditRows().some(row => row.action === 'hide_comment'), false, String(mode));
    const reviews = await w.moderator.listReviews();
    assert.equal(reviews.find(row => row.targetId === w.comment.id)?.state, 'review', String(mode));
  }
});

test('#2880 옛 전용 판단기(createHttpModerationJudge)는 걷어 냈다 — 내보내지 않는다', () => {
  assert.equal('createHttpModerationJudge' in moderation, false);
  assert.equal('createModerationJudgeWithFallback' in moderation, false);
});

test('일반 창구가 켜진 상태에서 설정이 빠지면 전용 창구로도 보내지 않고 사람 확인을 기다린다', async () => {
  for (const missing of [{ genericUrl: '' }, { genericKey: '' }, { userHashSecret: '' }]) {
    const gateway = fakeGateway('ok', 'hide', 'spam');
    const w = await world(gateway, missing);
    assert.equal(gateway.calls.length, 0);
    assert.equal((await w.communityRepo.getComment({ productId, commentId: w.comment.id })).status, 'visible');
    assert.equal((await w.moderator.listReviews()).find(row => row.targetId === w.comment.id)?.state, 'review');
  }
});

test('전용 판단과 같이 확신도는 소수 셋째 자리로 정리한 뒤 숨김 기준을 적용한다', async () => {
  const gateway = fakeGateway('ok', 'hide', 'spam', 0.9799);
  const w = await world(gateway);
  const saved = await w.communityRepo.getComment({ productId, commentId: w.comment.id });
  assert.equal(saved.status, 'hidden');
});

test('로컬 가짜 창구의 HTTP 성공과 실패를 실제 요청으로 처리한다', async () => {
  let mode = 'allow';
  const requests = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    requests.push({ path: req.url, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) });
    if (mode === 'timeout') return;
    res.setHeader('content-type', 'application/json');
    if (typeof mode === 'number') {
      res.statusCode = mode;
      res.end(JSON.stringify({ error: { code: 'test_failure' } }));
      return;
    }
    const category = mode === 'hide' ? 'spam' : 'none';
    res.end(JSON.stringify({ status: 'ok', text: JSON.stringify({ verdict: mode, category, confidence: 0.99 }) }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const gateway = { fetchImpl: (...args) => fetch(...args) };
  try {
    for (const next of ['hide', 'allow', 'review', 400, 422, 502, 'timeout']) {
      mode = next;
      // #2817: 150ms는 전체 npm test가 파일들을 나란히 돌릴 때 이 컴퓨터의 루프백 왕복보다 짧을 수 있어,
      // 'hide' 판정이 시간 초과로 'review'가 되며 가끔 실패했다(따로 돌리면 통과, #2820 보고). 제한 자체는
      // 《일반 창구도 기존에 지정한 요청 시간 제한을 따른다》 시험이 따로 본다 — 여기는 'timeout' 모드가 끝날 만큼만 둔다.
      const w = await world(gateway, { url: '', key: '', genericUrl: `http://127.0.0.1:${server.address().port}`, genericTimeoutMs: 2000 });
      const saved = await w.communityRepo.getComment({ productId, commentId: w.comment.id });
      assert.equal(saved.status === 'hidden', mode === 'hide', String(mode));
      if (mode !== 'hide' && mode !== 'allow') {
        assert.equal((await w.moderator.listReviews()).find(row => row.targetId === w.comment.id)?.state, 'review', String(mode));
      }
    }
    assert.equal(requests.length, 7);
    assert.ok(requests.every(request => request.path === '/v1/tasks/generic'));
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('일반 창구는 https 와 루프백 http 만 허용하고 나머지 주소는 부르지 않는다', async () => {
  const cases = [
    ['http://127.0.0.1:3456', true],
    ['http://localhost:3456', true],
    ['http://[::1]:3456', true],
    ['https://generic.example', true],
    ['http://external.example', false],
    ['http://127.0.0.1.nope.example:3456', false],
    ['http://user:pass@127.0.0.1:3456', false],
    ['https://user:pass@generic.example', false],
    ['http://127.0.0.1:3456/?q=1', false],
    ['https://generic.example/#hash', false]
  ];
  for (const [url, allowed] of cases) {
    let called = false;
    const judge = createGenericModerationJudge({ url, key: 'test', productId, userHashSecret: 'test', fetchImpl: async () => { called = true; return Response.json({ status: 'ok', text: JSON.stringify({ verdict: 'allow', category: 'none', confidence: 0.9 }) }); } });
    const result = await judge({ target: { target_id: 'test' } });
    assert.equal(called, allowed, url);
    assert.equal(result.status === 'unavailable', !allowed, url);
  }
});

test('너무 큰 응답은 전부 받기 전에 스트림을 중단한다', async () => {
  let read = 0;
  let cancelled = false;
  const body = new ReadableStream({
    pull(controller) {
      read += 1;
      controller.enqueue(new Uint8Array(16384));
      if (read === 100) controller.close();
    },
    cancel() { cancelled = true; }
  });
  const judge = createGenericModerationJudge({ url: 'https://generic.example', key: 'test', productId, userHashSecret: 'test', fetchImpl: async () => new Response(body) });
  assert.equal((await judge({ target: { target_id: 'test' } })).status, 'unavailable');
  assert.equal(cancelled, true);
  assert.ok(read < 100);
});

test('일반 창구도 기존에 지정한 요청 시간 제한을 따른다', async () => {
  const gateway = fakeGateway('slow');
  const w = await world(gateway, { url: '', key: '', timeoutMs: 30, genericTimeoutMs: undefined });
  assert.equal((await w.moderator.listReviews()).find(row => row.targetId === w.comment.id)?.state, 'review');
});

function heldDecision() {
  const arrived = Promise.withResolvers();
  const release = Promise.withResolvers();
  return {
    arrived: arrived.promise,
    release: () => release.resolve(),
    fetchImpl: async (url, init) => {
      const request = JSON.parse(init.body);
      arrived.resolve();
      await release.promise;
      const decision = {verdict:'hide', category:'spam', confidence:0.99};
      return String(url).includes('/v1/tasks/generic')
        ? Response.json({status:'ok', text:JSON.stringify(decision)})
        : Response.json({status:'ok', decision:{target_id:request.target.target_id, ...decision}});
    }
  };
}

for (const genericEnabled of [false, true]) {
  const mode = genericEnabled ? '일반' : '전용';
  test(`${mode} 판단을 기다리는 동안 댓글이 수정되면 이전 판단을 숨김에 적용하지 않는다`, async () => {
    const gateway = heldDecision();
    const w = await world(gateway, {genericEnabled, genericTimeoutMs:2000, onPending:async ({comment, communityRepo}) => {
      try {
        await gateway.arrived;
        assert.ok(await communityRepo.updateComment({productId, commentId:comment.id, subjectId:'reader', body:'수정된 내용'}));
      } finally { gateway.release(); }
    }});
    assert.equal((await w.communityRepo.getComment({productId,commentId:w.comment.id})).status, 'visible');
    assert.equal((await w.moderator.listReviews()).find(row=>row.targetId===w.comment.id)?.state, 'review');
  });
  test(`${mode} 판단을 기다리는 동안 운영자가 통과 처리하면 이전 판단으로 숨기지 않는다`, async () => {
    const gateway = heldDecision();
    const w = await world(gateway, {genericEnabled, genericTimeoutMs:2000, onPending:async ({moderator, comment}) => {
      try {
        await gateway.arrived;
        assert.ok(await moderator.resolveReview({targetType:'comment', targetId:comment.id, actorSubjectId:'operator', action:'keep'}));
      } finally { gateway.release(); }
    }});
    assert.equal((await w.communityRepo.getComment({productId,commentId:w.comment.id})).status, 'visible');
    assert.equal(w.communityRepo.auditRows().some(row=>row.actorSubjectId===moderation.AI_MODERATION_ACTOR&&row.action==='hide_comment'), false);
    assert.equal((await w.moderator.listReviews()).find(row=>row.targetId===w.comment.id)?.state, 'review');
  });
}


test('#2880 커뮤니티 검토: 창구 5xx·시간 초과·4xx 는 옛 길 없이 사람 확인 대기로 남고 창구 실패 한 줄만 남는다', async () => {
  const judgeGateway = (mode) => {
    const calls = [];
    const fetchImpl = async (url, init) => {
      calls.push(String(url));
      if (String(url).includes('/v1/tasks/generic')) {
        if (mode === 'timeout') return new Promise(() => {});
        return Response.json({ error: { code: 'test' } }, { status: Number(mode) });
      }
      return Response.json({ status: 'ok', decision: { verdict: 'hide', category: 'spam', confidence: 0.99 } });
    };
    return { calls, fetchImpl };
  };
  const originalWarn = console.warn;
  for (const [mode, logsFailure] of [['500', true], ['502', true], ['timeout', true], ['400', false], ['422', false]]) {
    const gateway = judgeGateway(mode);
    const lines = [];
    console.warn = (...args) => { lines.push(args); };
    let w;
    try {
      w = await world(gateway, { genericTimeoutMs: 20, timeoutMs: 2000 });
    } finally { console.warn = originalWarn; }
    assert.equal(gateway.calls.length, 1, mode + ': 일반 창구 한 번뿐(옛 길 없음)');
    assert.equal(gateway.calls[0].includes('/v1/tasks/generic'), true, mode);
    assert.equal((await w.communityRepo.getComment({ productId, commentId: w.comment.id })).status, 'visible', mode);
    assert.equal((await w.moderator.listReviews()).find((row) => row.targetId === w.comment.id)?.state, 'review', mode);
    const failureLines = lines.filter((args) => String(args[0]).includes('[lovetree-ai-generic-failure]'));
    assert.equal(failureLines.length, logsFailure ? 1 : 0, mode + ': 창구 실패 한 줄');
    if (logsFailure) {
      const record = JSON.parse(String(failureLines[0][1]));
      assert.equal(record.feature, 'moderation');
      assert.equal(record.reason, mode === 'timeout' ? 'timeout' : 'http_' + mode);
    }
    assert.equal(lines.some((args) => String(args[0]).includes('[lovetree-ai-fallback]')), false, '옛 되돌림 기록 없음');
  }
});

test('판단 중 운영자가 부모 트리를 숨기면 늦은 결과로 댓글까지 숨기지 않는다', async () => {
  const gateway = heldDecision();
  const w = await world(gateway, { genericTimeoutMs: 2000, onPending: async ({ communityRepo }) => {
    try {
      await gateway.arrived;
      assert.equal((await communityRepo.setShareHidden({ productId, shareId, hidden: true, actorSubjectId: 'operator' })).changed, true);
    } finally {
      gateway.release();
    }
  } });
  assert.equal((await w.communityRepo.getComment({ productId, commentId: w.comment.id })).status, 'visible');
  const audits = w.communityRepo.auditRows().filter(row => row.actorSubjectId === moderation.AI_MODERATION_ACTOR);
  assert.equal(JSON.parse(audits.at(-1).reason).state, 'review');
});


for (const [name, changeVisibility] of [
  ['공개 범위', async ({ visibilityRepo, tree }) => {
    const scope = { productId, subjectId: 'owner', treeId: tree.id };
    await visibilityRepo.set({ ...scope, visibility: 'private' });
    await visibilityRepo.set({ ...scope, visibility: 'public' });
  }],
  ['부모 트리 숨김', async ({ communityRepo }) => {
    const scope = { productId, shareId, actorSubjectId: 'operator' };
    await communityRepo.setShareHidden({ ...scope, hidden: true });
    await communityRepo.setShareHidden({ ...scope, hidden: false });
  }]
]) {
  test(`${name} 상태가 판단 중에 바뀌었다가 돌아와도 이전 판단은 사람 검토로 넘긴다`, async () => {
    const gateway = heldDecision();
    const w = await world(gateway, { genericTimeoutMs: 2000, onPending: async ctx => {
      try {
        await gateway.arrived;
        await changeVisibility(ctx);
      } finally {
        gateway.release();
      }
    } });
    assert.equal((await w.communityRepo.getComment({ productId, commentId: w.comment.id })).status, 'visible');
    assert.equal((await w.moderator.listReviews()).find(row => row.targetId === w.comment.id)?.state, 'review');
  });
}
