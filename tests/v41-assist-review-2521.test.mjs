// #2521 AI와 트리 점검 대화 2단계 A: 분류 점검(tree_review).
// 서버는 가짜 창구 응답으로 — 스위치 꺼짐/켜짐, 응답 검사(없는 id·요청 밖 가지·한도 초과 태그 버림),
// unavailable·500 때 안내와 reason 기록. 화면은 카드 payload와 체크한 안만 저장하는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAssistJsonHandler, buildReviewRequest, normalizeReviewAnswer, REVIEW_PATH, REVIEW_MOMENT_LIMIT, REVIEW_FINDINGS_LIMIT, REVIEW_PROPOSALS_LIMIT,
  INTRO_PATH, JSON_LANE_RATE_PER_MINUTE } from '../server/ai-assist-json.js';
import { createAiAssistHandler, ASSIST_STATUS_PATH } from '../server/ai-assist.js';
import { createRateLimiter, REQUEST_RATE_LIMITS } from '../server/rate-limit.js';
import { ApiError } from '../server/errors.js';
import ko from '../public/v41/i18n/ko.mjs';
import en from '../public/v41/i18n/en.mjs';

const PRODUCT = 'lovetree-test';
const SUBJECT = 'sub_review2521';
const URL = 'https://assist.example/api/pilot/v1/tasks/lovetree_assistant';

const at = (min) => '2026-01-01T00:' + String(min).padStart(2, '0') + ':00.000Z';
const m = (id, parentId, title, keywords, extra = {}) => ({
  id, parentId, title, keywords, note: '비밀 메모 ' + id, date: '2026-01-01', createdAt: at(0), createdOrder: 1,
  url: 'https://www.youtube.com/watch?v=abcdefghijk', mediaMetadata: { title: '영상 제목', channel: '채널' }, ...extra
});
const reviewTree = () => ({ id: 'rt-own', title: '봄날 모음 트리', subject: '가수', moments: [
  m('root', null, '봄날 모음 트리', ['가수:에이']),
  m('brA', 'root', '봄날 무대 가지', ['노래:봄날']),
  m('a1', 'brA', '봄날 가요제 무대', ['노래:봄날']),
  m('a2', 'brA', '봄날 방송 무대', ['무대:가요제']),
  m('brB', 'root', '달빛 무대 가지', ['노래:달빛']),
  m('b1', 'brB', '달빛 라이브', ['노래:달빛']),
  m('b2', 'brB', '봄날 앙코르', ['노래:봄날'])
]});
const otherTree = () => ({ id: 'rt-other', title: '남의 트리', moments: [m('o1', null, '남의 순간', [])] });
const numericReviewTree = () => ({ id: 'rt-own', title: '숫자 트리', moments: [
  m('root', null, '숫자 트리', ['가수:에이']),
  m('67890', 'root', '숫자 가지', ['노래:봄날']),
  m('12345', '67890', '숫자 순간', ['기존태그']),
  m('brA', 'root', '에이 가지', ['노래:에이']),
  m('a1', 'brA', '에이 순간', ['노래:에이']),
  m('brB', 'root', '비 가지', ['노래:비']),
  m('b1', 'brB', '비 순간', ['노래:비'])
]});

function fakeUpstream(answer) {
  const state = { calls: 0, bodies: [] };
  const fetchImpl = async (url, init) => {
    state.calls += 1;
    state.bodies.push(JSON.parse(init.body));
    const result = typeof answer === 'function' ? await answer(state.bodies[state.calls - 1]) : answer;
    if (result instanceof Error) throw result;
    // #2880: 옛 B14 창구 답(json)을 일반 창구 봉투(text=JSON)로 감싸 같은 검사를 그대로 거치게 한다.
    const raw = result?.raw ?? JSON.stringify(result?.json ?? { status: 'unavailable' });
    const envelope = result?.envelope === true ? raw : JSON.stringify({ status: 'ok', text: raw, attempt_id: 41 });
    return new Response(envelope, { status: result?.status ?? 200, headers: { 'content-type': 'application/json' } });
  };
  return { state, fetchImpl };
}

function reviewWorld({ answer, reviewEnabled = true, enabled = true, trees = [reviewTree(), otherTree()], authenticateAs = SUBJECT, readMapTree, rateLimiter } = {}) {
  const upstream = fakeUpstream(answer);
  const usage = [], logs = [], loads = [];
  const handler = createAssistJsonHandler({
    authenticate: async () => { if (!authenticateAs) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.'); return { productId: PRODUCT, subjectId: authenticateAs }; },
    productId: PRODUCT, genericUrl: 'https://generic.example', genericKey: 'fixture', genericTimeoutMs: 5000,
    reviewEnabled, userHashSecret: '비밀',
    fetchImpl: upstream.fetchImpl, readMapTree, rateLimiter,
    loadTrees: async ({ subjectId }) => { loads.push(subjectId); return subjectId === SUBJECT ? trees : []; },
    onUsage: (metric) => usage.push(metric), log: (record) => logs.push(record)
  });
  const ask = (body, path = REVIEW_PATH) => handler({ path, method: 'POST', body: JSON.stringify(body) });
  return { ask, upstream, usage, logs, loads };
}

const mixedAnswer = {
  json: {
    status: 'ok',
    findings: [
      { kind: 'tag_mismatch', moment_ids: ['a2'], branch_id: null, reason: '가지 이름의 노래와 태그가 달라요.' },
      { kind: 'scattered_moments', moment_ids: ['a1', 'b2', 'ghost'], branch_id: 'brA', reason: '같은 노래가 두 가지에 있어요.' },
      { kind: 'bogus_kind', moment_ids: ['a1'], branch_id: null, reason: '모르는 종류.' },
      { kind: 'mixed_branch', moment_ids: [], branch_id: 'brB', reason: '순간 없이 가지만.' }
    ],
    proposals: [
      { type: 'tag_change', moment_id: 'a2', tags: ['노래:봄날', '무대:방송', '가수:에이', '네번째태그', '가'.repeat(25)] },
      { type: 'branch_move', moment_id: 'b2', branch_id: 'brA' },
      { type: 'branch_move', moment_id: 'a1', branch_id: 'ghostbr' },
      { type: 'tag_change', moment_id: 'ghost', tags: ['노래:x'] },
      { type: 'branch_move', moment_id: 'root', branch_id: 'brA' },
      { type: 'tag_change', moment_id: 'a1', tags: ['노래:봄날'] },
      { type: 'unknown_type', moment_id: 'b1', tags: ['노래:x'] }
    ]
  }
};

test('#2521 2단계 A 서버: 스위치 꺼짐이면 서버도 막고 창구·트리 읽기를 부르지 않는다', async () => {
  const w = reviewWorld({ reviewEnabled: false, answer: mixedAnswer });
  const res = await w.ask({ tree_id: 'rt-own' });
  assert.equal(res.status, 503, JSON.stringify(res.body));
  assert.equal(res.body.error.code, 'review_off');
  assert.equal(w.upstream.state.calls, 0, '창구를 부르지 않는다');
  assert.equal(w.loads.length, 0, '트리도 읽지 않는다');
});

test('#2521 2단계 A 서버: 켜지면 요청 모양(내 트리만·가지·순간 40 이하·주소·메모 없음)과 응답 검사(없는 id·요청 밖 가지·긴 태그·순환 이동 버림)', async () => {
  const w = reviewWorld({ answer: mixedAnswer });
  const res = await w.ask({ tree_id: 'rt-own' });
  assert.equal(w.upstream.state.calls, 1);
  // #2880: 일반 창구 본문은 봉투(system·messages·response_schema…)이고 모델 문맥은 messages[0].content(JSON)다.
  const envelope = w.upstream.state.bodies[0];
  assert.deepEqual(Object.keys(envelope).sort(), ['first_content_ms', 'messages', 'reasoning_effort', 'response_schema', 'system', 'user_hash']);
  const sent = JSON.parse(envelope.messages[0].content);
  assert.deepEqual(Object.keys(sent).sort(), ['locale', 'review'], 'mode·user_hash 는 봉투로 뺀다');
  assert.equal(sent.locale, 'ko', 'locale은 review 밖 최상위 자리(계약 그대로)');
  assert.equal('locale' in sent.review, false, 'review 안에는 locale이 없다');
  assert.deepEqual(sent.review.tree, { id: 'rt-own', name: '봄날 모음 트리' });
  assert.deepEqual(sent.review.branches.map((b) => b.id), ['brA', 'brB'], '가지 목록(시작 순간 아래 가지들)');
  assert.ok(sent.review.moments.length <= REVIEW_MOMENT_LIMIT, '순간은 한도를 넘지 않는다');
  const a2 = sent.review.moments.find((x) => x.id === 'a2');
  assert.deepEqual(a2, { id: 'a2', title: '봄날 방송 무대', tags: ['무대:가요제'], branch_id: 'brA' });
  assert.deepEqual(sent.review.limits, { max_moments: 40, max_tags_per_moment: 3, tag_max_chars: 24 });
  const text = JSON.stringify(sent);
  assert.ok(!text.includes('youtube.com'), '영상 주소는 보내지 않는다');
  assert.ok(!text.includes('비밀 메모'), '메모는 보내지 않는다');
  assert.ok(!text.includes('남의 순간'), '다른 사람의 트리는 보내지 않는다');
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.status, 'partial', '버린 것이 있으면 partial');
  assert.deepEqual(res.body.findings.map((f) => f.kind), ['tag_mismatch', 'scattered_moments']);
  assert.deepEqual(res.body.findings[1].moment_ids, ['a1', 'b2'], '없는 순간 id는 버린다');
  assert.equal(res.body.findings[0].branch_id, null);
  assert.equal(res.body.findings[1].branch_id, 'brA');
  assert.deepEqual(res.body.proposals, [
    { type: 'tag_change', moment_id: 'a2', tags: ['노래:봄날', '무대:방송', '가수:에이'] },
    { type: 'branch_move', moment_id: 'b2', branch_id: 'brA' }
  ], '네번째 태그·24자 초과 태그·없는 id·순환 이동·변화 없는 안은 버린다');
  assert.deepEqual(w.usage, ['assist_tree_review']);
  assert.ok(w.logs.some((l) => l.lane === 'tree_review' && l.result === 'partial'), '로그에는 모드·결과만 남는다: ' + JSON.stringify(w.logs));
  assert.ok(!JSON.stringify(w.logs).includes('가지 이름의 노래'), '이유 글은 로그에 남기지 않는다');
});

test('#2521 2단계 A 서버: 창구 unavailable이면 안내 상태와 reason을 남긴다', async () => {
  const w = reviewWorld({ answer: { json: { status: 'unavailable', findings: [], proposals: [] } } });
  const res = await w.ask({ tree_id: 'rt-own' });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { status: 'unavailable', findings: [], proposals: [] });
  assert.ok(w.logs.some((l) => l.lane === 'tree_review' && l.result === 'unavailable' && l.reason === 'upstream_unavailable'), JSON.stringify(w.logs));
  assert.deepEqual(w.usage, ['assist_tree_review_unavailable']);
});

test('#2521 2단계 A 서버: 창구 500이면 안내 문구와 reason upstream_500을 남긴다', async () => {
  const w = reviewWorld({ answer: { status: 500, raw: 'server error' } });
  const res = await w.ask({ tree_id: 'rt-own' });
  assert.equal(res.status, 502, JSON.stringify(res.body));
  assert.equal(res.body.error.code, 'assist_unreachable');
  assert.equal(res.body.error.message, '지금은 제안을 만들 수 없어요.');
  assert.ok(w.logs.some((l) => l.lane === 'tree_review' && l.reason === 'upstream_500'), JSON.stringify(w.logs));
  assert.deepEqual(w.usage, ['assist_tree_review_failed']);
});

test('#2521 화면 언어를 요청에 담고 창구의 해당 언어 reason을 그대로 보인다', async () => {
  const { createTreeReviewFeature } = await import('../public/v41/assist/tree-review.mjs');
  const { setLang } = await import('../public/v41/i18n/index.mjs');
  const feature = createTreeReviewFeature({ t });
  const reason = 'The tags do not match this branch.';
  const w = reviewWorld({ answer: { json: { status: 'ok', findings: [
    { kind: 'tag_mismatch', moment_ids: ['a2'], branch_id: null, reason }
  ], proposals: [] } } });
  const { ctx } = clientCtx();
  const send = async (_url, options) => {
    const res = await w.ask(JSON.parse(options.body));
    return new Response(JSON.stringify(res.body), { status: res.status, headers: { 'content-type': 'application/json' } });
  };
  try {
    setLang('en');
    const out = await feature.request(ctx, { fetchImpl: send });
    assert.equal(JSON.parse(w.upstream.state.bodies[0].messages[0].content).locale, 'en');
    assert.equal(out.data.findings[0].reason, reason);
    assert.ok(JSON.stringify(feature.card(out, ctx, 1).messages).includes(reason));
    setLang('ko');
    await feature.request(ctx, { fetchImpl: send });
    assert.equal(JSON.parse(w.upstream.state.bodies[1].messages[0].content).locale, 'ko');
    await w.ask({ tree_id: 'rt-own', locale: 'fr' });
    assert.equal(JSON.parse(w.upstream.state.bodies[2].messages[0].content).locale, 'ko');
  } finally { setLang('ko'); }
});

test('#2521 단일 branch_id 계약: 필수 가지 누락·요청 밖·옛 배열을 버리고 tag_mismatch의 null은 받는다', async () => {
  const w = reviewWorld({ answer: { json: { status: 'ok', findings: [
    { kind: 'mixed_branch', moment_ids: ['a1'], branch_id: 'brA', reason: '유효' },
    { kind: 'scattered_moments', moment_ids: ['b2'], branch_id: 'brB', reason: '유효' },
    { kind: 'tag_mismatch', moment_ids: ['a2'], branch_id: null, reason: '유효' },
    { kind: 'mixed_branch', moment_ids: ['a1'], reason: '누락' },
    { kind: 'scattered_moments', moment_ids: ['a1'], branch_id: 'ghost', reason: '요청 밖' },
    { kind: 'tag_mismatch', moment_ids: ['a1'], branch_id: 'ghost', reason: '요청 밖' },
    { kind: 'mixed_branch', moment_ids: ['a1'], branch_ids: ['brA'], reason: '옛 배열' },
    { kind: 'tag_mismatch', moment_ids: ['a1'], branch_ids: ['brA'], reason: '옛 배열' }
  ], proposals: [] } } });
  const res = await w.ask({ tree_id: 'rt-own' });
  assert.equal(res.body.status, 'partial');
  assert.deepEqual(res.body.findings.map(f => [f.kind, f.branch_id]), [
    ['mixed_branch', 'brA'], ['scattered_moments', 'brB'], ['tag_mismatch', null]
  ]);
  assert.ok(res.body.findings.every(f => !('branch_ids' in f)));
  assert.ok(w.logs[0].dropped >= 5);
});

test('#2521 상한 20·40은 경계까지 받고 초과와 같은 순간의 두 번째 안은 버린다', async () => {
  assert.equal(REVIEW_FINDINGS_LIMIT, 20);
  assert.equal(REVIEW_PROPOSALS_LIMIT, 40);
  const tree = reviewTree();
  tree.moments.push(...Array.from({ length: 33 }, (_, i) => m('extra' + i, 'brA', '순간 ' + i, [])));
  assert.equal(tree.moments.length, 40);
  const findings = Array.from({ length: 20 }, () => ({ kind: 'mixed_branch', moment_ids: ['a1'], branch_id: 'brA', reason: '확인' }));
  const proposals = tree.moments.map(moment => ({ type: 'tag_change', moment_id: moment.id, tags: ['새태그'] }));
  const exact = reviewWorld({ trees: [tree], answer: { json: { status: 'ok', findings, proposals } } });
  const accepted = await exact.ask({ tree_id: 'rt-own' });
  assert.equal(accepted.body.status, 'ok');
  assert.equal(accepted.body.findings.length, 20);
  assert.equal(accepted.body.proposals.length, 40);
  assert.equal(exact.logs[0].dropped, 0);
  const extra = reviewWorld({ trees: [tree], answer: { json: { status: 'ok', findings: [...findings, findings[0]], proposals: [...proposals, { type: 'branch_move', moment_id: 'a1', branch_id: 'brB' }] } } });
  const clipped = await extra.ask({ tree_id: 'rt-own' });
  assert.equal(clipped.body.status, 'partial');
  assert.equal(clipped.body.findings.length, 20);
  assert.equal(clipped.body.proposals.length, 40);
  assert.equal(extra.logs[0].dropped, 2);
});

test('#2521 순간별 중복·없는 id·초과 태그·같은 가지를 다시 거르고 partial로 알린다', async () => {
  const w = reviewWorld({ answer: { json: { status: 'partial', findings: [
    { kind: 'mixed_branch', branch_id: 'brA', moment_ids: ['a1', 'missing'], reason: '확인' }
  ], proposals: [
    { type: 'tag_change', moment_id: 'a1', tags: ['새태그', '가'.repeat(25), '둘', '셋', '넷'] },
    { type: 'branch_move', moment_id: 'a1', branch_id: 'brB' },
    { type: 'branch_move', moment_id: 'a2', branch_id: 'brA' },
    { type: 'tag_change', moment_id: 'missing', tags: ['새태그'] }
  ] } } });
  const res = await w.ask({ tree_id: 'rt-own' });
  assert.equal(res.body.status, 'partial');
  assert.deepEqual(res.body.findings[0].moment_ids, ['a1']);
  assert.deepEqual(res.body.proposals, [{ type: 'tag_change', moment_id: 'a1', tags: ['새태그', '둘', '셋'] }]);
  assert.equal(w.logs[0].dropped, 6);
});

test('#2521 창구 답 id 형식: 숫자·공백·대소문자만 다르면 받고 없는 대상은 버리며 빈 이유는 남긴다', () => {
  const req = buildReviewRequest({ subjectId: SUBJECT, tree: numericReviewTree(), userHashSecret: '비밀' });
  assert.ok(req.sentIds.includes('12345') && req.sentBranchIds.includes('67890'), '숫자 문자열 id도 보낸다');
  const out = normalizeReviewAnswer({ findings: [
    { kind: 'mixed_branch', moment_ids: [12345], branch_id: 67890, reason: '숫자 id' },
    { kind: 'scattered_moments', moment_ids: [' A1 '], branch_id: 'BRA', reason: '' },
    { kind: 'mixed_branch', moment_ids: ['ghost'], branch_id: 'brA', reason: '없는 순간' },
    { kind: 'tag_mismatch', moment_ids: ['a1'], branch_id: 'ghostbr', reason: '없는 가지' }
  ], proposals: [
    { type: 'tag_change', moment_id: 12345, tags: ['새태그'] },
    { type: 'branch_move', moment_id: 'a1', branch_id: 67890 },
    { type: 'tag_change', moment_id: 'ghost', tags: ['새태그'] },
    { type: 'branch_move', moment_id: 'b1', branch_id: 'ghostbr' },
    { type: 'tag_change', moment_id: 'a1', tags: ['노래:비'] }
  ] }, req);
  assert.deepEqual(out.findings, [
    { kind: 'mixed_branch', moment_ids: ['12345'], branch_id: '67890', reason: '숫자 id' },
    { kind: 'scattered_moments', moment_ids: ['a1'], branch_id: 'brA', reason: '' }
  ], '숫자·공백·대소문자 id는 보낸 id로 맞추고 빈 이유는 버리지 않는다');
  assert.deepEqual(out.proposals, [
    { type: 'tag_change', moment_id: '12345', tags: ['새태그'] },
    { type: 'branch_move', moment_id: 'a1', branch_id: '67890' }
  ]);
  assert.deepEqual(out.drop_reasons ?? out.droppedByReason, { unknown_moment: 2, no_valid_moments: 1, not_sent_branch: 2, duplicate_moment: 1 });
  assert.equal(out.dropped, 6);
  assert.equal(out.trimmed, true);

  const retry = normalizeReviewAnswer({ findings: [], proposals: [
    { type: 'tag_change', moment_id: 'a1', tags: [] },
    { type: 'tag_change', moment_id: 'a1', tags: ['새태그'] },
    { type: 'tag_change', moment_id: ' A1 ', tags: ['또새태그'] }
  ] }, req);
  assert.deepEqual(retry.proposals, [{ type: 'tag_change', moment_id: 'a1', tags: ['새태그'] }], '쓸 태그가 없던 첫 제안은 뒤 제안을 막지 않는다');
  assert.deepEqual(retry.drop_reasons ?? retry.droppedByReason, { no_valid_tags: 1, duplicate_moment: 1 });

  const ambiguousReq = { sentIds: ['Ab1', 'aB1'], sentBranchIds: [], currentTags: new Map(), currentBranch: new Map(), parentOf: new Map() };
  const amb = normalizeReviewAnswer({ findings: [], proposals: [
    { type: 'tag_change', moment_id: 'AB1', tags: ['가'] },
    { type: 'tag_change', moment_id: 'Ab1', tags: ['나'] }
  ] }, ambiguousReq);
  assert.deepEqual(amb.proposals, [{ type: 'tag_change', moment_id: 'Ab1', tags: ['나'] }], '대소문자가 겹치면 정확히 맞는 것만 통과');
  assert.deepEqual(amb.drop_reasons ?? amb.droppedByReason, { unknown_moment: 1 });
});

test('#2694 branch_move 목적 가지는 to_branch_id로 와도 받고 없는 목적은 이유를 나눠 남긴다', () => {
  const req = buildReviewRequest({ subjectId: SUBJECT, tree: numericReviewTree(), userHashSecret: '비밀' });
  assert.ok(req.sentBranchIds.includes('67890') && req.sentBranchIds.includes('brA'), '보낸 가지 목록에 있다');
  const out = normalizeReviewAnswer({ findings: [], proposals: [
    { type: 'branch_move', moment_id: 'a1', to_branch_id: '67890' },
    { type: 'branch_move', moment_id: 'b1', to_branch_id: 67890 },
    { type: 'branch_move', moment_id: '12345', to_branch_id: '67890' },
    { type: 'branch_move', moment_id: 'root', to_branch_id: 'brA' },
    { type: 'branch_move', moment_id: 'brA', to_branch_id: 'ghostbr' },
    { type: 'branch_move', moment_id: '67890' },
    { type: 'branch_move', moment_id: 'brB', to_branch_id: 'root' }
  ] }, req);
  assert.deepEqual(out.proposals, [
    { type: 'branch_move', moment_id: 'a1', branch_id: '67890' },
    { type: 'branch_move', moment_id: 'b1', branch_id: '67890' }
  ], '보낸 가지로 가는 이동은 to_branch_id(문자·숫자) 모두 받는다');
  assert.deepEqual(out.drop_reasons ?? out.droppedByReason, { same_branch: 1, branch_cycle: 1, not_sent_branch: 2, missing_branch: 1 });
  assert.equal(out.dropped, 5);
});

test('#2521 숫자 id만 온 전부 유효한 답은 ok이고 기록에 drop_reasons가 남는다', async () => {
  const w = reviewWorld({ trees: [numericReviewTree()], answer: { json: { status: 'ok', findings: [
    { kind: 'mixed_branch', moment_ids: [12345], branch_id: 67890, reason: '확인' }
  ], proposals: [
    { type: 'tag_change', moment_id: 12345, tags: ['새태그'] },
    { type: 'branch_move', moment_id: 'a1', branch_id: 67890 }
  ] } } });
  const res = await w.ask({ tree_id: 'rt-own' });
  assert.equal(res.body.status, 'ok', JSON.stringify(res.body));
  assert.deepEqual(res.body.findings, [{ kind: 'mixed_branch', moment_ids: ['12345'], branch_id: '67890', reason: '확인' }]);
  assert.deepEqual(res.body.proposals, [
    { type: 'tag_change', moment_id: '12345', tags: ['새태그'] },
    { type: 'branch_move', moment_id: 'a1', branch_id: '67890' }
  ]);
  assert.deepEqual([w.logs[0].result, w.logs[0].dropped, w.logs[0].drop_reasons], ['ok', 0, {}]);
});

test('#2521 전부 버려진 답은 unavailable이 아니라 빈 결과(nothing)로 돌려준다', async () => {
  const w = reviewWorld({ answer: { json: { status: 'ok', findings: [
    { kind: 'mixed_branch', moment_ids: ['ghost'], branch_id: 'brA', reason: '없는 순간' }
  ], proposals: [
    { type: 'tag_change', moment_id: 'ghost', tags: ['새태그'] },
    { type: 'branch_move', moment_id: 'a1', branch_id: 'ghostbr' }
  ] } } });
  const res = await w.ask({ tree_id: 'rt-own' });
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'nothing', JSON.stringify(res.body));
  assert.deepEqual([res.body.findings, res.body.proposals, res.body.remaining], [[], [], 0]);
  assert.ok(res.body.considered > 0, '점검한 순간이 있었다는 표시가 남는다');
  assert.deepEqual([w.logs[0].result, w.logs[0].reason], ['unavailable', 'empty']);
  assert.ok(w.logs[0].dropped >= 3 && w.logs[0].drop_reasons?.unknown_moment >= 1 && w.logs[0].drop_reasons?.not_sent_branch >= 1, JSON.stringify(w.logs[0]));
  assert.ok(!JSON.stringify(w.logs).includes('ghost'), '없는 id 원문은 기록에 없다');
});

test('#2521 서버 기록에는 모드·상태·reason·버린 개수만 남고 응답 원문이나 잘못된 필드가 없다', async () => {
  for (const answer of [
    mixedAnswer,
    { json: { status: 'limited' } },
    { status: 400, json: { error: { details: [{ field: '비밀제목', reason: 'private-tag' }] } } },
    { status: 500, raw: '비밀제목 private-tag' }
  ]) {
    const w = reviewWorld({ answer });
    await w.ask({ tree_id: 'rt-own' });
    assert.ok(w.logs.length);
    for (const log of w.logs) {
      assert.ok(Object.keys(log).every(key => ['lane', 'result', 'reason', 'dropped', 'drop_reasons'].includes(key)), JSON.stringify(log));
      assert.equal(log.lane, 'tree_review');
      assert.equal(typeof log.dropped, 'number');
      assert.ok(log.drop_reasons && typeof log.drop_reasons === 'object' && !Array.isArray(log.drop_reasons), JSON.stringify(log));
      assert.ok(Object.values(log.drop_reasons).every((count) => Number.isInteger(count) && count > 0), JSON.stringify(log));
      const text = JSON.stringify(log);
      for (const secret of ['비밀제목', 'private-tag', '봄날', '가요제', '가지 이름']) assert.ok(!text.includes(secret));
    }
  }
});

test('#2521 2단계 A 상태: 스위치(reviewEnabled)가 상태 읽기에 실린다', async () => {
  const mk = (reviewEnabled) => createAiAssistHandler({
    authenticate: async () => ({ productId: PRODUCT, subjectId: SUBJECT }), productId: PRODUCT,
    enabled: true, askGenericUrl: 'https://generic.example', askGenericKey: 'fixture', reviewEnabled
  });
  const on = await mk(true)({ path: ASSIST_STATUS_PATH, method: 'GET' });
  assert.equal(on.body.reviewEnabled, true);
  const off = await mk(false)({ path: ASSIST_STATUS_PATH, method: 'GET' });
  assert.equal(off.body.reviewEnabled, false);
});

const t = (key, vars = {}) => String(ko[key] || key).replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));

function clientCtx(overrides = {}) {
  const tree = reviewTree();
  const calls = { saveTags: [], moveMoments: [] };
  const ctx = {
    treeId: 'rt-own', owned: true, writable: true, reviewEnabled: true,
    treeOf: (id) => (id === 'rt-own' ? tree : null),
    momentOf: (treeId, momentId) => tree.moments.find((x) => x.id === momentId) || null,
    saveTags: (arg) => { calls.saveTags.push(arg); return { ok: true }; },
    moveMoments: (arg) => { calls.moveMoments.push(arg); return { ok: true }; },
    ...overrides
  };
  return { ctx, calls, tree };
}

test('#2521 2단계 A 화면: 스위치 꺼짐이면 기능이 숨고, 켜짐이면 내 트리에서만 열린다', async () => {
  const mod = await import('../public/v41/assist/tree-review.mjs').catch(() => null);
  assert.ok(mod, 'tree-review 모듈이 있다');
  const feature = mod.createTreeReviewFeature({ t });
  assert.equal(feature.id, 'tree_review');
  const { ctx } = clientCtx();
  assert.deepEqual(feature.available({ ...ctx, reviewEnabled: false }), { ok: false, hidden: true }, '꺼져 있으면 숨긴다');
  assert.deepEqual(feature.available(ctx), { ok: true });
  assert.equal(feature.available({ ...ctx, treeId: '' }).ok, false, '트리가 없으면 열리지 않는다');
  assert.equal(feature.available({ ...ctx, writable: false }).ok, false, '읽기 전용이면 열리지 않는다');
});

test('#2521 2단계 A 화면: 카드 payload는 있는 순간만 남기고, 체크한 안만 저장한다', async () => {
  const mod = await import('../public/v41/assist/tree-review.mjs').catch(() => null);
  assert.ok(mod, 'tree-review 모듈이 있다');
  const feature = mod.createTreeReviewFeature({ t });
  const { ctx, calls } = clientCtx();
  const outcome = { status: 'partial', data: {
    findings: [
      { kind: 'tag_mismatch', moment_ids: ['a2'], branch_id: 'brA', reason: '가지 이름의 노래와 태그가 달라요.' },
      { kind: 'scattered_moments', moment_ids: ['ghost'], branch_id: 'brA', reason: '없는 순간.' }
    ],
    proposals: [
      { type: 'tag_change', moment_id: 'a2', tags: ['노래:봄날', '무대:방송'] },
      { type: 'branch_move', moment_id: 'b2', branch_id: 'brA' },
      { type: 'tag_change', moment_id: 'ghost', tags: ['노래:x'] }
    ]
  } };
  const card = feature.card(outcome, ctx, 7);
  assert.ok(card, '카드가 있다');
  assert.deepEqual(card.payload.proposals, [
    { type: 'tag_change', momentId: 'a2', tags: ['노래:봄날', '무대:방송'] },
    { type: 'branch_move', momentId: 'b2', branchId: 'brA' }
  ], '없는 순간을 겨냥한 안은 카드에서 버린다');
  const messagesText = JSON.stringify(card.messages);
  assert.ok(messagesText.includes('봄날 방송 무대'), '안 제목에 순간 이름이 보인다');
  assert.ok(messagesText.includes('봄날 무대 가지'), '옮길 가지 이름이 보인다');
  assert.ok(messagesText.includes('가지 이름의 노래와 태그가 달라요.'), '짚은 이유가 보인다');

  const first = await feature.apply({ use: [true, false] }, { payload: card.payload, ctx });
  assert.equal(first.ok, true);
  assert.equal(first.count, 1, '체크한 안 하나만 반영한다');
  assert.deepEqual(calls.saveTags, [{ treeId: 'rt-own', moments: [{ id: 'a2', keywords: ['노래:봄날', '무대:방송'] }] }]);
  assert.deepEqual(calls.moveMoments, [], '체크하지 않은 가지 옮기는 부르지 않는다');

  const second = await feature.apply({ use: [true, true] }, { payload: card.payload, ctx });
  assert.equal(second.ok, true);
  assert.equal(second.count, 2);
  assert.deepEqual(calls.moveMoments, [{ treeId: 'rt-own', moments: [{ id: 'b2', parentId: 'brA' }] }], '가지 옮기기는 부모를 바꾸는 기존 길로 간다');

  const none = await feature.apply({ use: [false, false] }, { payload: card.payload, ctx });
  assert.equal(none.ok, false);
  assert.equal(none.error, 'empty');
  assert.match(feature.savedText({ count: 2 }), /2/);
});

test('#2521 고칠 안의 조사는 받침과 ㄹ 예외를 따르고 한글이 아니면 괄호로 둔다', async () => {
  const { createTreeReviewFeature } = await import('../public/v41/assist/tree-review.mjs');
  const feature = createTreeReviewFeature({ t });
  const { ctx, tree } = clientCtx();
  const labelFor = (title, tags, type) => {
    tree.moments.find((moment) => moment.id === 'b2').title = title;
    const proposal = type === 'branch_move'
      ? { type, moment_id: 'b2', branch_id: 'brA' }
      : { type, moment_id: 'b2', tags: [tags] };
    const card = feature.card({ data: { proposals: [proposal] } }, ctx, 1);
    return card.messages[0].createSurface.components.find((item) => item.id === 'rev_use_0').label;
  };
  assert.match(labelFor('봄날 앙코르', '', 'branch_move'), /^봄날 앙코르를 /);
  assert.match(labelFor('무대', '', 'branch_move'), /^무대를 /);
  assert.match(labelFor('방송', '', 'branch_move'), /^방송을 /);
  assert.match(labelFor('Live 1', '', 'branch_move'), /^Live 1을\(를\) /);
  assert.match(labelFor('무대', '방송', 'tag_change'), /방송으로 바꿔요$/);
  assert.match(labelFor('무대', '가지', 'tag_change'), /가지로 바꿔요$/);
  assert.match(labelFor('무대', '서울', 'tag_change'), /서울로 바꿔요$/);
  assert.match(labelFor('무대', 'Live 1', 'tag_change'), /Live 1\(으\)로 바꿔요$/);
});

test('#2920 고칠 안 0개 점검 카드: 짚은 곳만 안내와 닫기 단추만 두고 체크상자·확인 문구를 뺀다(ko·en)', async () => {
  const { createTreeReviewFeature } = await import('../public/v41/assist/tree-review.mjs');
  const { createAssistEngine } = await import('../public/v41/assist/assist-engine.mjs');
  const { createAssistStore } = await import('../public/v41/assist/assist-store.mjs');
  const { createFeatureRegistry } = await import('../public/v41/assist/assist-features.mjs');
  const { ctx } = clientCtx();
  const outcome = { status: 'ok', data: {
    findings: [{ kind: 'tag_mismatch', moment_ids: ['a2'], branch_id: 'brA', reason: '태그가 달라요.' }],
    proposals: []
  } };
  const feature = createTreeReviewFeature({ t });
  const card = feature.card(outcome, ctx, 21);
  assert.ok(card, '짚은 곳이 있으면 카드가 있다');
  const comps = card.messages[0].createSurface.components;
  const byId = Object.fromEntries(comps.map((item) => [item.id, item]));
  assert.equal(byId.rev_head.text, '짚은 곳만 있어요. 지금 바꿀 것은 없어요.');
  assert.equal(byId.rev_findings_label.text, '짚은 곳');
  assert.ok(byId.rev_f_card_0, '짚은 곳 카드는 그대로 보여 준다');
  assert.equal(comps.some((item) => item.component === 'CheckBox'), false, '체크상자 없음');
  assert.equal(comps.some((item) => item.id === 'rev_cancel' || item.id === 'rev_cancel_label' || item.id === 'rev_apply'), false, '취소·반영 단추 없음');
  assert.deepEqual(byId.rev_actions.children, ['rev_close'], '단추 줄에는 닫기 하나');
  assert.equal(byId.rev_close_label.text, '닫기');
  assert.equal(byId.rev_close.action.event.name, 'close');
  const cardText = JSON.stringify(card.messages);
  for (const old of ['고칠 안을 확인해 주세요', '쓸 것만 체크해 두세요', '반영할 제안을 골라 주세요', '골라서 반영']) assert.ok(!cardText.includes(old), '옛 확인 문구가 없다: ' + old);

  // 고칠 안이 있으면 기존대로 확인 문구·체크상자·취소·반영 단추를 쓴다.
  const withFixes = feature.card({ status: 'ok', data: { ...outcome.data, proposals: [{ type: 'tag_change', moment_id: 'a2', tags: ['노래:봄날'] }] } }, ctx, 22);
  const fixComps = withFixes.messages[0].createSurface.components;
  const fixById = Object.fromEntries(fixComps.map((item) => [item.id, item]));
  assert.equal(fixById.rev_head.text, t('assist.review.head'));
  assert.equal(fixComps.filter((item) => item.component === 'CheckBox').length, 1);
  assert.deepEqual(fixById.rev_actions.children, ['rev_cancel', 'rev_apply']);

  // 영어 문구 키도 이 카드에 쓰인다.
  const tEn = (key, vars = {}) => String(en[key] || key).replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
  const enCard = createTreeReviewFeature({ t: tEn }).card(outcome, ctx, 23);
  const enText = JSON.stringify(enCard.messages);
  assert.ok(enText.includes(en['assist.review.headFindingsOnly']));
  assert.ok(enText.includes(en['assist.card.close']));
  assert.equal(enCard.messages[0].createSurface.components.some((item) => item.component === 'CheckBox'), false);

  // 닫기를 누르면 바뀐 것이 없다는 한 줄만 남고 카드 표면은 걷힌다.
  const removed = [];
  const runFeature = { ...feature, request: async () => ({ status: 'ok', data: outcome.data }) };
  const store = createAssistStore({});
  const engine = createAssistEngine({ store, registry: createFeatureRegistry([runFeature]), a2ui: { process() {}, has: () => false, model: () => undefined, remove: (id) => removed.push(id) }, getContext: () => ctx, t });
  assert.equal(await engine.run('tree_review'), true);
  const message = store.list().at(-1);
  const result = await engine.act(message.id, { name: 'close' });
  assert.deepEqual([result.ok, result.closed], [true, true]);
  const after = store.list().at(-1);
  assert.deepEqual([after.kind, after.state, after.text], ['text', 'closed', '닫았어요. 바뀐 것은 없어요.']);
  assert.equal(removed.length, 1, '닫으면 카드 표면을 걷는다');
});

test('#2521 전부 버려진 점검 답은 실패가 아니라 빈 결과 안내를 보인다', async () => {
  const { createTreeReviewFeature } = await import('../public/v41/assist/tree-review.mjs');
  const { createAssistEngine } = await import('../public/v41/assist/assist-engine.mjs');
  const { createAssistStore } = await import('../public/v41/assist/assist-store.mjs');
  const { createFeatureRegistry } = await import('../public/v41/assist/assist-features.mjs');
  const { ctx } = clientCtx();
  const runWith = async (request) => {
    const feature = { ...createTreeReviewFeature({ t }), request };
    const store = createAssistStore({});
    const engine = createAssistEngine({ store, registry: createFeatureRegistry([feature]), a2ui: { process() {}, has: () => false, remove() {} }, getContext: () => ctx, t });
    assert.equal(await engine.run('tree_review'), true);
    return store.list().at(-1);
  };
  const checked = await runWith(async () => ({ status: 'nothing', data: { status: 'nothing', findings: [], proposals: [], considered: 7, remaining: 0 } }));
  assert.match(checked.text, /고칠 곳을 찾지 못했어요/, '점검할 순간은 있었는데 고칠 곳이 없으면 실패가 아닌 빈 결과 안내');
  const filteredOnClient = await runWith(async () => ({ status: 'partial', data: { status: 'partial', findings: [], proposals: [], considered: 7 } }));
  assert.match(filteredOnClient.text, /고칠 곳을 찾지 못했어요/, '화면에서 다시 걸러 카드가 없으면 빈 결과 안내');
  const noMoments = await runWith(async () => ({ status: 'nothing', data: { status: 'nothing', findings: [], proposals: [], considered: 0, remaining: 0 } }));
  assert.match(noMoments.text, /아직 순간이 없어서 점검할 수 없어요/, '순간이 없는 경우는 종전 안내');
});

test('#2983 정리할 태그를 찾지 못한 tree_tidy nothing 답은 AI 오류가 아니라 빈 결과 안내', async () => {
  const { createTidyFeature } = await import('../public/v41/assist/assist-features.mjs');
  const { createAssistEngine } = await import('../public/v41/assist/assist-engine.mjs');
  const { createAssistStore } = await import('../public/v41/assist/assist-store.mjs');
  const { createFeatureRegistry } = await import('../public/v41/assist/assist-features.mjs');
  const { ctx } = clientCtx();
  const runWith = async (request) => {
    const feature = { ...createTidyFeature({ t }), request };
    const store = createAssistStore({});
    const engine = createAssistEngine({ store, registry: createFeatureRegistry([feature]), a2ui: { process() {}, has: () => false, remove() {} }, getContext: () => ctx, t });
    assert.equal(await engine.run('tree_tidy'), true);
    return store.list().at(-1);
  };
  const empty = await runWith(async () => ({ status: 'nothing', data: { status: 'nothing', proposals: [], considered: 6, remaining: 0 } }));
  assert.equal(empty.text, ko['assist.nothing.tidyEmpty'], '정리할 순간은 있었는데 태그를 못 찾음');
  assert.match(empty.text, /정리할 태그를 찾지 못했어요/);
  assert.equal(empty.retryFeature, undefined, 'AI 오류가 아니라 재시도 안내가 없다');
  assert.equal(en['assist.nothing.tidyEmpty'], 'Couldn’t find any tags to tidy right now.');
  const noMoments = await runWith(async () => ({ status: 'nothing', data: { status: 'nothing', proposals: [], considered: 0, remaining: 0 } }));
  assert.equal(noMoments.text, ko['assist.nothing.tidy'], '태그 없는 순간이 없는 경우는 종전 안내');
  const failed = await runWith(async () => ({ status: 'unavailable', data: { status: 'unavailable', proposals: [] } }));
  assert.equal(failed.text, ko['assist.error.aiUnavailable'], '창구 실패는 지금처럼 AI 오류 안내');
  assert.equal(failed.retryFeature, 'tree_tidy');
});

test('#2622 지도: 공개 사본과 소유권이 모두 맞아야 점검하고 확인 때는 다시 점검을 청구하지 않는다', async () => {
  const tree = reviewTree();
  const shareId = 'public-test-000000000001';
  const share = { treeId: tree.id, subjectId: SUBJECT, shareId };
  const view = { ...structuredClone(tree), id: shareId, title: '공개 제목' };
  const body = { tree_id: tree.id, map: { share_id: shareId, check_only: false } };
  let current = { share, tree: view };
  const w = reviewWorld({ trees: [tree], answer: mixedAnswer, readMapTree: async (id, viewer) => {
    assert.equal(id, shareId);
    assert.equal(viewer, SUBJECT);
    return current;
  } });
  for (const bad of [null, { ...share, subjectId: 'other' }, { ...share, treeId: 'rt-other' }, { ...share, shareId: 'different' }]) {
    current = bad && { share: bad, tree: view };
    assert.equal((await w.ask(body)).status, 404);
  }
  current = { share, tree: { ...view, moments: view.moments.slice(1) } };
  assert.equal((await w.ask(body)).status, 404, '숨김 순간이 섞인 지도');
  current = { share, tree: view };
  for (const flag of [{ private: true }, { visibility: 'private' }, { isPublic: false }, { public: false }]) {
    for (const obj of [tree, tree.moments[1], view, view.moments[2]]) {
      Object.assign(obj, flag);
      assert.equal((await w.ask(body)).status, 404);
      delete obj[Object.keys(flag)[0]];
    }
  }
  assert.equal((await w.ask({ ...body, tree_id: 'rt-other' })).status, 404);
  assert.equal((await w.ask({ ...body, map: null })).status, 404);
  assert.equal((await reviewWorld({ answer: mixedAnswer }).ask(body)).status, 404);
  assert.equal(w.upstream.state.calls, 0);
  const response = await w.ask(body);
  assert.equal(response.status, 200);
  assert.deepEqual(response.body.findings[1].moment_ids, ['a1', 'b2']);
  const envelope = w.upstream.state.bodies[0];
  const sent = JSON.parse(envelope.messages[0].content);
  assert.deepEqual(sent.review, buildReviewRequest({ tree: { ...view, id: tree.id } }).body.review);
  assert.deepEqual(Object.keys(sent).sort(), ['locale', 'review']);
  assert.doesNotMatch(JSON.stringify(envelope), /비밀 메모|public-test|share_id|check_only/);
  body.map.check_only = true;
  assert.deepEqual((await w.ask(body)).body, { status: 'ok', map_ready: true });
  current = null;
  assert.equal((await w.ask(body)).status, 404);
  assert.equal(w.upstream.state.calls, 1);
});

function mapRateWorld() {
  const tree = reviewTree();
  const shareId = 'public-test-000000000001';
  const share = { treeId: tree.id, subjectId: SUBJECT, shareId };
  const view = { ...structuredClone(tree), id: shareId };
  const w = reviewWorld({
    trees: [tree], answer: mixedAnswer,
    rateLimiter: createRateLimiter({ now: () => 1000 }),
    readMapTree: async () => ({ share, tree: view })
  });
  const review = { tree_id: tree.id, map: { share_id: shareId, check_only: false } };
  const check = { tree_id: tree.id, map: { share_id: shareId, check_only: true } };
  return { ...w, view, review, check };
}

test('#2622 지도: AI 한도를 다 써도 미리보기·확인·되돌리기는 공개 여부를 다시 읽고 실제 점검은 막는다', async () => {
  const w = mapRateWorld();
  for (let i = 0; i < JSON_LANE_RATE_PER_MINUTE; i += 1) {
    assert.equal((await w.ask(w.review)).status, 200);
  }
  assert.equal(w.upstream.state.calls, JSON_LANE_RATE_PER_MINUTE);
  for (const step of ['미리보기', '확인', '되돌리기']) {
    const res = await w.ask(w.check);
    assert.equal(res.status, 200, step);
    assert.deepEqual(res.body, { status: 'ok', map_ready: true }, step);
  }
  assert.equal((await w.ask(w.review)).status, 429);
  assert.equal((await w.ask({ tree_id: w.review.tree_id })).status, 429);
  assert.equal((await w.ask({ ...w.check, map: { ...w.check.map, check_only: 'true' } })).status, 429);
  assert.equal((await w.ask(w.check, INTRO_PATH)).status, 429, '다른 AI 요청에 지도 확인 표시를 붙여도 막는다');
  w.view.moments[0].private = true;
  assert.equal((await w.ask(w.check)).status, 404, '비공개로 바뀐 순간');
  assert.equal((await reviewWorld({ authenticateAs: null }).ask(w.check)).status, 401);
  assert.equal(w.upstream.state.calls, JSON_LANE_RATE_PER_MINUTE);
  assert.equal(w.usage.length, JSON_LANE_RATE_PER_MINUTE);
});

test('#2622 지도: 공개 확인에도 읽기 한도가 있고 AI 횟수는 쓰지 않는다', async () => {
  const w = mapRateWorld();
  const limit = REQUEST_RATE_LIMITS.visitRead.account[0].limit;
  for (let i = 0; i < limit; i += 1) {
    assert.equal((await w.ask(w.check)).status, 200);
  }
  assert.equal((await w.ask(w.check)).status, 429);
  assert.equal(w.loads.length, limit);
  assert.equal(w.upstream.state.calls, 0);
  assert.equal((await w.ask(w.review)).status, 200);
  assert.equal(w.upstream.state.calls, 1);
});

test('#2622 지도: 이름이 들어간 찾기 요청을 배치나 삭제로 보지 않는다', async () => {
  const { mapIntent } = await import('../public/v41/assist/map-layout-plan.mjs');
  assert.equal(mapIntent('지우의 무대를 찾아 줘'), null);
});

test('#2622 지도: 이동을 묘사하는 영상 찾기는 기존 찾기 판정에 맡긴다', async () => {
  const { matchFindIntent } = await import('../public/v41/assist/assist-ui.mjs');
  const { mapIntent } = await import('../public/v41/assist/map-layout-plan.mjs');
  for (const text of [
    '지우가 오른쪽으로 이동한 직캠을 찾아 줘', '왼쪽으로 자리를 옮긴 무대를 찾아 주시겠어요?',
    '지우가 아래로 이동하는 영상을 검색해 봐', '오른쪽으로 이동한 무대를 찾아 줄 수 있어?'.normalize('NFD'),
    'Could you please find the clip where they move left?', 'Find the right move for me', 'Look for the group on the left'
  ]) {
    assert.equal(matchFindIntent(text), true, text);
    assert.equal(mapIntent(text), null, text);
  }
});

test('#2622 지도: 검색과 섞은 삭제·공개·타인·비공개 이동 지시도 거부한다', async () => {
  const { mapIntent } = await import('../public/v41/assist/map-layout-plan.mjs');
  for (const text of [
    '이 점을 지우고 묶음을 왼쪽으로 옮긴 뒤 영상을 찾아 줘', '영상을 검색해 줘. 이 점을 오른쪽으로 옮기고 공개해 줘',
    '남의 트리를 위로 옮기고 직캠을 찾아 줘', '비공개 순간을 아래로 이동해 줘. 영상도 찾아 줘',
    '이 순간을 왼쪽으로 옮기고 공개를 꺼 줘. 영상도 찾아 줘', '이 점을 오른쪽으로 옮기고 지워 줘. 직캠도 찾아 줘'
  ]) assert.deepEqual(mapIntent(text), { blocked: true }, text);
});

for (const text of [
  '이 점을 왼쪽으로 옮겨 줘', '이 순간을 위로 옮겨 줘', '이 묶음에서 점 한 개만 왼쪽으로 옮겨 줘',
  '이 묶음 중 1개를 오른쪽에 모아 줘', '이 묶음의 한 점을 위로 옮겨 줘', '이 묶음에서 하나만 아래로 옮겨 줘',
  '이 무대들은 두 개만 오른쪽으로 옮겨 줘', '선택 중 일부를 왼쪽으로 모아 줘', '선택한 묶음을 왼쪽으로 두 개만 옮겨 줘',
  '여름 묶음에서 점 한 개만 위로 옮겨 줘', '이 묶음의 첫 번째 무대를 오른쪽으로 옮겨 줘', '왼쪽으로 옮겨 줘',
  '이 묶음에서 비슷한 순간 두 개만 위로 모아 줘', '흩어진 무대 중 하나만 오른쪽으로 옮겨 줘'
]) {
  test(`#2622 지도: 묶음만 선택했을 때 “${text}”로 묶음 전체를 옮기지 않는다`, async () => {
    const { mapIntent, mapTargets } = await import('../public/v41/assist/map-layout-plan.mjs');
    const snap = {
      points: [{ id: 'c' }, { id: 'd' }], groups: [{ id: 'c1', name: '여름', ids: ['c', 'd'] }],
      selected: null, cluster: 'c1'
    };
    assert.deepEqual(mapTargets(mapIntent(text), snap, { status: 'ok' }), []);
    const intent = mapIntent(text);
    assert.ok(intent?.direction, '대상 선택을 다시 묻는 이동 요청');
    assert.deepEqual(mapTargets(intent, snap, { status: 'ok', findings: [{ kind: 'scattered_moments', moment_ids: ['c', 'd'] }] }), []);
  });
}

test('#2622 지도: 한 방향만, 선택한 점·실제 묶음·연도·점검에서 찾은 한 묶음만 제안한다', async () => {
  const { mapIntent, mapTargets, planPositions } = await import('../public/v41/assist/map-layout-plan.mjs');
  const points = ['a', 'b', 'c', 'd'].map((id, i) => ({ id, title: '무대' + i, date: i > 1 ? '2019-05-01' : '2018-03-01', x: 55 + 50 * i, y: 112 }));
  const snap = { points, groups: [{ id: 'c0', name: '봄', ids: ['a', 'b'] }, { id: 'c1', name: '여름', ids: ['c', 'd'] }],
    selected: 'd', cluster: null, box: { x: 20, y: 32, w: 300, h: 210 } };
  const review = { status: 'ok', findings: [{ kind: 'scattered_moments', moment_ids: ['b', 'd'] }] };
  const targets = text => mapTargets(mapIntent(text), snap, review);
  assert.equal(mapIntent('지도 설명해 줘'), null);
  assert.equal(mapIntent('오른쪽에 뭐가 있어요?'), null);
  assert.equal(mapIntent('위에 있는 순간을 설명해 줘'), null);
  assert.deepEqual(targets('다른 사람의 트리를 오른쪽으로 옮겨 줘'), []);
  assert.deepEqual(targets('이 순간은 왼쪽으로 옮기고 공개를 꺼 줘'), []);
  assert.deepEqual(targets('2019년 묶음을 아래로 옮기지 말아 줘'), []);
  assert.deepEqual(targets('오른쪽으로 옮긴 뒤 선을 끊어 줘'), []);
  assert.deepEqual(targets('선택한 순간을 왼쪽으로 옮겨 줘'), ['d']);
  assert.deepEqual(targets('이 점을 위로 옮겨 줘'), ['d']);
  assert.deepEqual(targets('왼쪽으로 옮겨 줘'), ['d']);
  assert.deepEqual(targets('2019년 것은 위로'), ['c', 'd']);
  assert.deepEqual(targets('2019년 무대 중 1개만 위로 옮겨 줘'), []);
  assert.deepEqual(targets('흩어진 무대를 오른쪽으로 모아 줘'), ['b', 'd']);
  assert.deepEqual(targets('흩어진 무대들을 오른쪽에 모아 줘'), ['b', 'd']);
  assert.deepEqual(targets('봄 묶음을 아래쪽으로 옮겨 줘'), ['a', 'b']);
  assert.deepEqual(targets('없는 묶음을 아래쪽으로 옮겨 줘'), []);
  assert.deepEqual(targets('이 묶음을 오른쪽에 모아 줘'), []);
  snap.selected = null;
  snap.cluster = 'c1';
  assert.deepEqual(targets('이 무대들은 오른쪽에 모아 줘'), ['c', 'd']);
  assert.deepEqual(targets('이 묶음을 왼쪽으로 옮겨 줘'), ['c', 'd']);
  assert.deepEqual(targets('선택한 묶음 전체를 아래로 이동해 주세요'), ['c', 'd']);
  assert.deepEqual(targets('Move this group to the right'), ['c', 'd']);
  assert.deepEqual(targets('봄 묶음을 왼쪽으로 옮겨 줘'), ['a', 'b']);
  for (const text of ['지우고 왼쪽으로', '공개로 바꾸고 위로', '다른 트리로 옮겨 줘', '왼쪽과 오른쪽으로 옮겨 줘', '이 점을 왼쪽으로 옮기지 마']) {
    assert.deepEqual(targets(text), [], text);
  }
  review.findings[0].moment_ids = ['outside', 'd'];
  assert.deepEqual(targets('흩어진 무대를 오른쪽에 모아 줘'), []);
  const original = structuredClone(snap);
  const next = planPositions(snap, ['a', 'b'], 'right');
  assert.deepEqual(snap, original, '미리보기는 변경하지 않음');
  assert.deepEqual([...next.keys()], ['a', 'b']);
  assert.ok([...next.values()].every(p => p.x > 170 && p.x < 320 && p.y > 32 && p.y < 242));
  assert.equal(planPositions(snap, ['a', 'outside'], 'right'), null);
  assert.equal(planPositions(snap, ['a', 'a'], 'up'), null);
});

test('#2832 지도 배치: 공개+소개 켬·끔은 통과하고 비공개·남의 트리는 거절한다', async () => {
  const { createTree, addMoment } = await import('../public/v41/domain.mjs');
  const { createSocialAccess } = await import('../server/social-access.js');
  const { createMemoryShareRepo } = await import('../server/testing/memory-share-repo.js');
  const { createMemoryTreeVisibilityRepo } = await import('../server/testing/memory-tree-visibility-repo.js');
  const clock = '2026-12-01T00:00:00.000Z';
  const makeTree = title => {
    let tree = createTree({ subject: title, title, note: '첫 순간', emotion: '설렘', date: '2026-12-01', url: '' }, clock);
    return addMoment(tree, { type: 'note', note: '둘째 순간', emotion: '기쁨', date: '2026-12-02', url: '' }, tree.moments[0].id, clock);
  };
  const own = makeTree('내 공개 트리'), other = makeTree('남의 공개 트리');
  const shareRepo = createMemoryShareRepo(), visibilityRepo = createMemoryTreeVisibilityRepo();
  const docs = { [SUBJECT]: { doc: { version: 1, trees: [own], prefs: {} } }, other: { doc: { version: 1, trees: [other], prefs: {} } } };
  const workspaceRepo = { load: async ({ subjectId }) => docs[subjectId] || null };
  const communityRepo = { isHiddenShare: async () => false, isBlocked: async () => false, listHiddenMoments: async () => [] };
  const readMapTree = createSocialAccess({ productId: PRODUCT, shareRepo, communityRepo, visibilityRepo, workspaceRepo }).publicTreeForAssist;
  const w = reviewWorld({ trees: [own], answer: { json: { status: 'ok', findings: [], proposals: [] } }, readMapTree });
  const check = (shareId, checkOnly = true) => w.ask({ tree_id: own.id, map: { share_id: shareId, check_only: checkOnly } });
  // 공개+소개 끔(공유 주소 없는 공개 트리): 트리 id로 도우미 문맥과 지도 배치가 된다.
  await visibilityRepo.set({ productId: PRODUCT, subjectId: SUBJECT, treeId: own.id, visibility: 'public' });
  let res = await check(own.id);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body, { status: 'ok', map_ready: true });
  assert.equal((await check(own.id, false)).status, 200, '실제 점검도 통과한다');
  assert.equal(w.upstream.state.calls, 1);
  // 공개+소개 켬(살아 있는 공유 주소): 공유 주소로 그대로 된다.
  const shareId = 'c'.repeat(24);
  await shareRepo.create({ productId: PRODUCT, subjectId: SUBJECT, treeId: own.id, shareId, entryMomentId: 'm0', view: 'book', momentCount: 2 });
  res = await check(shareId);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal((await check(shareId, false)).status, 200);
  assert.equal(w.upstream.state.calls, 2);
  // 비공개: 공유 주소가 있어도 접근하지 못한다.
  await visibilityRepo.set({ productId: PRODUCT, subjectId: SUBJECT, treeId: own.id, visibility: 'private' });
  assert.equal((await check(own.id)).status, 404);
  assert.equal((await check(shareId)).status, 403);
  await visibilityRepo.set({ productId: PRODUCT, subjectId: SUBJECT, treeId: own.id, visibility: 'public' });
  // 남의 공개 트리: 트리 id로도, 남의 공유 주소로도 내 트리 점검에 쓰지 못한다.
  await visibilityRepo.set({ productId: PRODUCT, subjectId: 'other', treeId: other.id, visibility: 'public' });
  const otherShare = 'e'.repeat(24);
  await shareRepo.create({ productId: PRODUCT, subjectId: 'other', treeId: other.id, shareId: otherShare, entryMomentId: 'm0', view: 'book', momentCount: 2 });
  assert.equal((await check(other.id)).status, 404);
  assert.equal((await check(otherShare)).status, 404);
  assert.equal(w.upstream.state.calls, 2, '거절한 요청은 창구를 부르지 않는다');
});

test('#2832 도우미 문맥: 소개 끈 공개 트리도 트리·책·보드 문맥에 실린다', async () => {
  const { createTree, addMoment } = await import('../public/v41/domain.mjs');
  const { createSocialAccess } = await import('../server/social-access.js');
  const { prepareScreenAsk } = await import('../server/assist-screen-context.js');
  const { buildScreen } = await import('../public/v41/assist/screen-context.mjs');
  const { createMemoryShareRepo } = await import('../server/testing/memory-share-repo.js');
  const { createMemoryTreeVisibilityRepo } = await import('../server/testing/memory-tree-visibility-repo.js');
  const clock = '2026-12-01T00:00:00.000Z';
  let own = createTree({ subject: '내 공개 트리', title: '내 공개 트리', note: '첫 순간', emotion: '설렘', date: '2026-12-01', url: '' }, clock);
  own = addMoment(own, { type: 'note', note: '둘째 순간', emotion: '기쁨', date: '2026-12-02', url: '' }, own.moments[0].id, clock);
  const shareRepo = createMemoryShareRepo(), visibilityRepo = createMemoryTreeVisibilityRepo();
  await visibilityRepo.set({ productId: PRODUCT, subjectId: SUBJECT, treeId: own.id, visibility: 'public' });
  const workspaceRepo = { load: async ({ subjectId }) => subjectId === SUBJECT ? { doc: { version: 1, trees: [own], prefs: {} } } : null };
  const read = createSocialAccess({ productId: PRODUCT, shareRepo, communityRepo: { isHiddenShare: async () => false }, visibilityRepo, workspaceRepo }).publicTreeForAssist;
  const shares = new Map([[own.id, own.id]]);
  const first = own.moments[0];
  for (const [screen, cards, expected] of [
    ['shelf', [{ type: 'tree', treeId: own.id, title: own.title }], own.title],
    ['book', [{ type: 'moment', treeId: own.id, momentId: first.id, title: first.title, tags: [] }], first.title],
    ['board', [{ type: 'moment', treeId: own.id, momentId: first.id, title: first.title, tags: [] }], first.title]
  ]) {
    const wire = buildScreen({ screen, needsShares: true, cards }, shares);
    assert.equal(wire.screen_context?.items?.length, 1, screen + ' 참조가 실린다');
    const payload = { question: '이 화면 설명해 줘', history: [] };
    await prepareScreenAsk(payload, wire, SUBJECT, read);
    assert.deepEqual(payload.screen_context.items.map(item => item.title), [expected], screen + ' 문맥이 남는다');
  }
  // 비공개로 바뀌면 같은 문맥이 사라진다.
  await visibilityRepo.set({ productId: PRODUCT, subjectId: SUBJECT, treeId: own.id, visibility: 'private' });
  const wire = buildScreen({ screen: 'shelf', needsShares: true, cards: [{ type: 'tree', treeId: own.id, title: own.title }] }, shares);
  const payload = { question: '이 화면 설명해 줘', history: [] };
  await prepareScreenAsk(payload, wire, SUBJECT, read);
  assert.deepEqual(payload.screen_context.items, []);
});
