// #2521 AI와 트리 점검 대화 2단계 A: 분류 점검(tree_review).
// 서버는 가짜 창구 응답으로 — 스위치 꺼짐/켜짐, 응답 검사(없는 id·요청 밖 가지·한도 초과 태그 버림),
// unavailable·500 때 안내와 reason 기록. 화면은 카드 payload와 체크한 안만 저장하는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAssistJsonHandler, buildReviewRequest, normalizeReviewAnswer, REVIEW_PATH, REVIEW_MOMENT_LIMIT, REVIEW_FINDINGS_LIMIT, REVIEW_PROPOSALS_LIMIT } from '../server/ai-assist-json.js';
import { createAiAssistHandler, ASSIST_STATUS_PATH } from '../server/ai-assist.js';
import { ApiError } from '../server/errors.js';
import ko from '../public/v41/i18n/ko.mjs';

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
    return new Response(result?.raw ?? JSON.stringify(result?.json ?? { status: 'unavailable' }), { status: result?.status ?? 200, headers: { 'content-type': 'application/json' } });
  };
  return { state, fetchImpl };
}

function reviewWorld({ answer, reviewEnabled = true, enabled = true, trees = [reviewTree(), otherTree()], authenticateAs = SUBJECT } = {}) {
  const upstream = fakeUpstream(answer);
  const usage = [], logs = [], loads = [];
  const handler = createAssistJsonHandler({
    authenticate: async () => { if (!authenticateAs) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.'); return { productId: PRODUCT, subjectId: authenticateAs }; },
    productId: PRODUCT, assistUrl: URL, assistKey: '시험키', enabled, reviewEnabled, userHashSecret: '비밀',
    fetchImpl: upstream.fetchImpl, timeoutMs: 5000,
    loadTrees: async ({ subjectId }) => { loads.push(subjectId); return subjectId === SUBJECT ? trees : []; },
    onUsage: (metric) => usage.push(metric), log: (record) => logs.push(record)
  });
  const ask = (body) => handler({ path: REVIEW_PATH, method: 'POST', body: JSON.stringify(body) });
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
  const sent = w.upstream.state.bodies[0];
  assert.deepEqual(Object.keys(sent).sort(), ['locale', 'mode', 'review', 'user_hash']);
  assert.equal(sent.mode, 'tree_review');
  assert.equal(sent.locale, 'ko', 'locale은 mode·user_hash와 같은 최상위 자리(Chat 계약)');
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
    assert.equal(w.upstream.state.bodies[0].locale, 'en');
    assert.equal(out.data.findings[0].reason, reason);
    assert.ok(JSON.stringify(feature.card(out, ctx, 1).messages).includes(reason));
    setLang('ko');
    await feature.request(ctx, { fetchImpl: send });
    assert.equal(w.upstream.state.bodies[1].locale, 'ko');
    await w.ask({ tree_id: 'rt-own', locale: 'fr' });
    assert.equal(w.upstream.state.bodies[2].locale, 'ko');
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
    assistUrl: URL, assistKey: '시험키', enabled: true, reviewEnabled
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
