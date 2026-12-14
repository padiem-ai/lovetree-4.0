// #2501 AI 도우미 핵심(브라우저 없이): A2UI 데이터 계산·표면 저장소, 도우미 기록, 기능 카드, 엔진 흐름.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pointerTokens, tokensToPointer, readTokens, writeTokens, evaluate, formatString, failedChecks, childEntries, resolveAction, createSurfaceStore, isComponentId, BASIC_CATALOG_ID } from '../public/v41/assist/a2ui-model.mjs';
import { createAssistStore, ASSIST_STORAGE_KEY } from '../public/v41/assist/assist-store.mjs';
import { createFeatureRegistry, createTidyFeature, createIntroFeature, createFindFeature, createMoreVideosFeature, postLane, postFindLane, screenOf } from '../public/v41/assist/assist-features.mjs';
import { findVideosBySpeech, sanitizeNextAction } from '../public/v41/ai-assist.mjs';
import { createAssistEngine } from '../public/v41/assist/assist-engine.mjs';
import { matchSuggestSentence, normalizeSuggestSentence, matchShortAffirmative } from '../public/v41/assist/assist-ui.mjs';
import ko from '../public/v41/i18n/ko.mjs';

const t = (key, vars = {}) => String(ko[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => vars[name]);
const memoryStorage = () => { const map = new Map(); return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k), map }; };

test('#2501 A2UI 데이터: JSON Pointer·상대 경로·두 방향 쓰기·글자 연결·함수', () => {
  assert.deepEqual(pointerTokens('/a~1b/0'), ['a/b', '0']);
  assert.deepEqual(pointerTokens('name', ['users', '1']), ['users', '1', 'name'], '상대 경로는 템플릿 범위 뒤에 붙는다');
  assert.deepEqual(pointerTokens('/'), []);
  assert.equal(tokensToPointer(['a/b', '0']), '/a~1b/0');
  const model = { user: { name: '가나' }, list: [{ n: 'x' }, { n: 'y' }], flags: [true, false] };
  assert.equal(readTokens(model, ['list', '1', 'n']), 'y');
  const next = writeTokens(model, ['picked', '1'], ['a']);
  assert.ok(Array.isArray(next.picked) && next.picked.length === 2 && JSON.stringify(next.picked[1]) === '["a"]', '없는 길도 만든다(숫자 토큰은 배열)');
  assert.deepEqual(model.picked, undefined, '원본 모델은 바꾸지 않는다');
  const ctx = { model, scope: [] };
  assert.equal(evaluate({ '@path': '/user/name' }, ctx), '가나');
  assert.equal(evaluate('그대로', ctx), '그대로');
  assert.equal(evaluate({ '@call': 'required', args: { value: { '@path': '/user/name' } } }, ctx), true);
  assert.equal(evaluate({ '@call': 'required', args: { value: { '@path': '/none' } } }, ctx), false);
  assert.equal(evaluate({ '@call': 'required', args: { value: [] } }, ctx), false, '빈 배열은 비어 있다');
  assert.equal(evaluate({ '@call': 'length', args: { value: '가나다', max: 3 } }, ctx), true);
  assert.equal(evaluate({ '@call': 'length', args: { value: '가나다라', max: 3 } }, ctx), false);
  assert.equal(evaluate({ '@call': 'length', args: { value: '😀😀😀', max: 3 } }, ctx), true, '글자 수는 코드 포인트로 센다');
  assert.equal(evaluate({ '@call': 'or', args: { values: [false, { '@path': '/flags/0' }] } }, ctx), true);
  assert.equal(evaluate({ '@call': 'and', args: { values: [true, { '@path': '/flags/1' }] } }, ctx), false);
  assert.equal(evaluate({ '@call': 'not', args: { value: { '@path': '/flags/1' } } }, ctx), true);
  assert.equal(formatString('안녕 ${/user/name} ${n}', { model, scope: ['list', '0'] }), '안녕 가나 x');
  const problems = [];
  assert.equal(evaluate({ '@call': 'regex', args: {} }, { model, scope: [], report: (p) => problems.push(p.code) }), undefined);
  assert.deepEqual(problems, ['FUNCTION_UNSUPPORTED'], '지원하지 않는 함수는 계산하지 않고 알린다');
  assert.deepEqual(failedChecks({ '@checks': [{ condition: { '@path': '/flags/1' }, message: '꺼짐' }, { condition: true, message: 'ok' }] }, ctx), ['꺼짐']);
  assert.deepEqual(childEntries({ path: '/list', componentId: 'row' }, ctx).map((e) => e.scope.join('/')), ['list/0', 'list/1']);
  assert.deepEqual(childEntries(['a', 'b'], { model, scope: ['x'] }), [{ id: 'a', scope: ['x'] }, { id: 'b', scope: ['x'] }]);
  const action = resolveAction({ event: { name: 'save', context: { picked: { '@path': '/flags' }, fixed: 'v' } } }, ctx, { surfaceId: 's1', sourceComponentId: 'save', now: () => '2026-12-11T00:00:00Z' });
  assert.deepEqual(action, { name: 'save', surfaceId: 's1', sourceComponentId: 'save', timestamp: '2026-12-11T00:00:00Z', context: { picked: [true, false], fixed: 'v' } });
});

test('#2501 A2UI 표면 저장소: 봉투 하나·버전 1.0·표면 번호 중복 금지·식별자 규칙·데이터 모델 갱신·삭제', () => {
  const problems = [];
  const store = createSurfaceStore({ onProblem: (p) => problems.push(p.code) });
  const make = (extra = {}) => ({ version: '1.0', createSurface: { surfaceId: 'card_1', catalogId: BASIC_CATALOG_ID, components: [{ id: 'root', component: 'Text', text: { '@path': '/x' } }], dataModel: { x: 1 }, ...extra } });
  assert.ok(store.apply(make()));
  assert.equal(store.apply(make()), null);
  assert.equal(store.apply({ version: '0.9', createSurface: { surfaceId: 'b' } }), null);
  assert.equal(store.apply({ version: '1.0' }), null);
  assert.equal(store.apply({ version: '1.0', createSurface: { surfaceId: 'c1' }, deleteSurface: { surfaceId: 'c1' } }), null, '봉투는 하나만');
  assert.equal(store.apply({ version: '1.0', updateComponents: { surfaceId: 'nope', components: [] } }), null);
  assert.equal(store.apply({ version: '1.0', createSurface: { surfaceId: 'bad-id' } }), null, 'user-card 같은 이름은 식별자가 아니다');
  assert.deepEqual(problems, ['INTEGRITY_ERROR', 'UNSUPPORTED_VERSION', 'INVALID_MESSAGE', 'INVALID_MESSAGE', 'UNKNOWN_SURFACE', 'INVALID_MESSAGE']);
  assert.equal(isComponentId('user_card') && !isComponentId('user-card') && !isComponentId('1st_item'), true);
  store.apply({ version: '1.0', updateComponents: { surfaceId: 'card_1', components: [{ id: 'bad-one', component: 'Text', text: 'x' }, { id: 'ok', component: 'Text', text: 'y' }] } });
  assert.deepEqual([...store.get('card_1').components.keys()], ['root', 'ok'], '잘못된 id의 컴포넌트는 받지 않는다');
  store.apply({ version: '1.0', updateDataModel: { surfaceId: 'card_1', path: '/y/z', value: 5 } });
  assert.deepEqual(store.model('card_1'), { x: 1, y: { z: 5 } });
  store.apply({ version: '1.0', updateDataModel: { surfaceId: 'card_1', path: '/x', value: null } });
  assert.deepEqual(store.model('card_1'), { y: { z: 5 } }, 'null은 그 칸을 지운다');
  store.apply({ version: '1.0', deleteSurface: { surfaceId: 'card_1' } });
  assert.equal(store.has('card_1'), false);
});

test('#2501 도우미 기록: 이번 방문 동안만·회원마다 따로·요청 중 말풍선은 남기지 않는다·칸 상태는 조용히 저장', () => {
  const storage = memoryStorage();
  const a = createAssistStore({ storage, subject: 'sub-a' });
  const u = a.add({ role: 'user', kind: 'text', text: '질문' });
  const p = a.add({ role: 'assistant', kind: 'pending' });
  a.update(p.id, { kind: 'card', surface: { id: 's', messages: [], model: { picked: [['x']] } } });
  let notified = 0;
  a.subscribe(() => { notified += 1; });
  a.update(p.id, { surface: { id: 's', messages: [], model: { picked: [[]] } } }, { silent: true });
  assert.equal(notified, 0, 'silent는 알리지 않는다');
  a.add({ role: 'assistant', kind: 'pending' });
  const saved = JSON.parse(storage.map.get(ASSIST_STORAGE_KEY));
  assert.equal(saved.subject, 'sub-a');
  assert.deepEqual(saved.messages.map((m) => m.kind), ['text', 'card'], '요청 중인 것은 저장하지 않는다');
  const again = createAssistStore({ storage, subject: 'sub-a' });
  assert.deepEqual(again.list().map((m) => m.id), [u.id, p.id]);
  assert.deepEqual(again.get(p.id).surface.model, { picked: [[]] }, '칸 상태가 남는다');
  assert.equal(again.add({ role: 'user', kind: 'text', text: 'x' }).id > '', true);
  assert.deepEqual(createAssistStore({ storage, subject: 'sub-b' }).list(), [], '다른 회원의 기록은 읽지 않는다');
  again.bindSubject('sub-b');
  assert.deepEqual(again.list(), [], '회원이 바뀌면 비운다');
  assert.equal(createAssistStore({ storage: null, subject: 'sub-a' }).add({ role: 'user', kind: 'text', text: 'k' }).text, 'k', '저장소 없이도 메모리에는 남는다');
});

const trees = [{ id: 't1', title: '내 트리', moments: [
  { id: 'm1', title: '첫 무대', keywords: ['가수:에이'] }, { id: 'm2', title: '둘째 무대', keywords: [] }, { id: 'm3', title: '셋째 무대', keywords: ['노래:비'] }
], intro: '', shareLine: '이미 있는 한 줄' }];
function fakeContext(over = {}) {
  const saved = { tags: [], blurbs: [] };
  const ctx = {
    current: 'track61-tree.html', owned: true, writable: true, treeId: 't1', treeTitle: '내 트리',
    treeOf: (id) => trees.find((tree) => tree.id === id) || null,
    momentOf: (treeId, id) => trees.find((tree) => tree.id === treeId)?.moments.find((m) => m.id === id) || null,
    saveTags: (payload) => { saved.tags.push(payload); return { ok: true }; },
    saveBlurbs: (payload) => { saved.blurbs.push(payload); return { ok: true }; },
    ...over
  };
  return { ctx, saved };
}
const checksOf = (surface, id, model) => failedChecks(surface.components.get(id), { model, scope: [] });
function surfaceFor(card) {
  const store = createSurfaceStore({ onProblem: (p) => assert.fail('A2UI 메시지 문제: ' + JSON.stringify(p)) });
  for (const message of card.messages) store.apply(message);
  return store;
}

test('#2501 트리 정리 카드: 제안 → A2UI(체크 칩·취소·한 번에 저장), 이미 있는 태그는 빼고, 체크한 것만 더해 저장', async () => {
  const feature = createTidyFeature({ t });
  const { ctx, saved } = fakeContext();
  const card = feature.card({ status: 'ok', data: { proposals: [{ moment_id: 'm2', tags: ['노래:에이', '무대:가요제'] }, { moment_id: 'm1', tags: ['가수:에이', '새 태그'] }, { moment_id: 'gone', tags: ['x'] }], remaining: 7 } }, ctx, 1);
  assert.equal(card.surfaceId, 'tidy_1');
  assert.deepEqual(card.payload.proposals.map((p) => [p.momentId, p.tags]), [['m2', ['노래:에이', '무대:가요제']], ['m1', ['새 태그']]], '없는 순간과 이미 있는 태그는 뺀다');
  const store = surfaceFor(card);
  const surface = store.get('tidy_1');
  assert.deepEqual(store.model('tidy_1'), { picked: [['노래:에이', '무대:가요제'], ['새 태그']] }, '처음에는 모두 체크');
  assert.equal(surface.components.get('root').component, 'Card');
  assert.equal(surface.components.get('pick_0').displayStyle, 'chips');
  assert.match(surface.components.get('rest').text, /7개 더/, '남은 순간 수를 알린다');
  assert.deepEqual(checksOf(surface, 'save', store.model('tidy_1')), [], '체크가 있으면 저장 단추가 켜진다');
  assert.equal(checksOf(surface, 'save', { picked: [[], []] }).length, 1, '모두 해제하면 저장 단추가 꺼진다');
  const action = resolveAction(surface.components.get('save').action, { model: store.model('tidy_1'), scope: [] }, { surfaceId: 'tidy_1', sourceComponentId: 'save' });
  assert.deepEqual(action.context, { picked: [['노래:에이', '무대:가요제'], ['새 태그']] });
  assert.equal(saved.tags.length, 0, '카드를 만드는 것만으로는 저장하지 않는다');
  const result = await feature.apply({ picked: [['무대:가요제'], []] }, { payload: card.payload, ctx });
  assert.deepEqual([result.ok, result.count], [true, 1]);
  assert.deepEqual(saved.tags, [{ treeId: 't1', moments: [{ id: 'm2', keywords: ['무대:가요제'] }] }], '체크한 태그만, 이미 있던 태그 뒤에 더한다');
  assert.equal((await feature.apply({ picked: [[], []] }, { payload: card.payload, ctx })).ok, false, '체크가 없으면 저장하지 않는다');
  assert.equal(feature.card({ status: 'ok', data: { proposals: [{ moment_id: 'm1', tags: ['가수:에이'] }] } }, ctx, 2), null, '쓸 제안이 없으면 카드가 없다');
});

test('#2501 소개글 카드: 세 종류·이미 있는 글은 기본 체크 해제·길이 상한 검사·체크한 글만 저장', async () => {
  const feature = createIntroFeature({ t });
  const { ctx, saved } = fakeContext();
  const card = feature.card({ status: 'ok', data: { proposals: [{ kind: 'share_line', text: '한 줄' }, { kind: 'tree_intro', text: '소개' }, { kind: 'book_opening', text: '첫 장' }, { kind: 'cover_line', text: '모르는 종류' }] } }, ctx, 3);
  assert.deepEqual(card.payload.proposals, [{ kind: 'tree_intro' }, { kind: 'book_opening' }, { kind: 'share_line' }], '정해진 순서, 모르는 종류는 버린다');
  const store = surfaceFor(card);
  const surface = store.get('intro_3');
  assert.deepEqual(store.model('intro_3'), { use: [true, true, false], text: ['소개', '첫 장', '한 줄'] }, '이미 저장된 공유 한 줄은 기본으로 체크하지 않는다');
  assert.match(surface.components.get('use_2').label, /저장된 글을 바꿔요/);
  assert.deepEqual(checksOf(surface, 'save', store.model('intro_3')), []);
  assert.equal(checksOf(surface, 'save', { use: [false, false, false], text: ['a', 'b', 'c'] }).length, 1, '아무것도 체크하지 않으면 꺼진다');
  assert.equal(checksOf(surface, 'save', { use: [false, false, true], text: ['a', 'b', 'x'.repeat(81)] }).length, 1, '체크한 글이 80자를 넘으면 꺼진다');
  assert.equal(checksOf(surface, 'save', { use: [true, false, false], text: ['a', 'b'.repeat(900), 'c'] }).length, 0, '체크하지 않은 글의 길이는 상관없다');
  assert.equal(checksOf(surface, 'text_0', { use: [], text: ['가'.repeat(301)] }).length, 1, '입력 칸도 상한 메시지를 보인다');
  const unselected = { ...store.model('intro_3'), use: [false, false, false] };
  assert.deepEqual(await feature.apply(unselected, { payload: card.payload, ctx }), { ok: false, error: 'empty' });
  assert.deepEqual(saved.blurbs, [], '체크가 없으면 소개글 저장을 부르지 않는다');
  const result = await feature.apply({ use: [true, false, true], text: ['고친 소개', '첫 장', '  고친 한 줄  '] }, { payload: card.payload, ctx });
  assert.deepEqual([result.ok, result.count], [true, 2]);
  assert.deepEqual(saved.blurbs, [{ treeId: 't1', input: { intro: '고친 소개', shareLine: '  고친 한 줄  ' } }], '체크한 글만, 사용자가 고친 글로');
});

test('#2521B 추가할 만한 영상 카드: 후보 → 썸네일·종류 표시·체크, 체크한 것만 골라서 담기', async () => {
  const feature = createMoreVideosFeature({ t });
  const savedVideos = [];
  const { ctx } = fakeContext({ addVideos: (payload) => { savedVideos.push(payload); return { ok: true, count: payload.items.length }; } });
  const card = feature.card({ status: 'ok', data: { findEnabled: true, candidates: [
    { kind: 'same_song', videoId: 'summ1111111', url: 'https://www.youtube.com/watch?v=summ1111111', title: '슈퍼샤이 무대 A', channel: '채널A', thumbnail: 'https://i.ytimg.com/vi/summ1111111/mqdefault.jpg' },
    { kind: 'fan_scene', videoId: 'long1111111', url: 'https://www.youtube.com/watch?v=long1111111', title: '콘서트 실황', channel: '채널L', thumbnail: '', startSeconds: 103, fanCount: 3 },
    { kind: 'same_song', videoId: '짧다', url: 'https://www.youtube.com/watch?v=짧다', title: '버릴 후보', channel: '', thumbnail: '' }
  ] } }, ctx, 7);
  assert.equal(card.surfaceId, 'more_7');
  assert.deepEqual(card.payload.candidates.map((c) => [c.kind, c.videoId]), [['same_song', 'summ1111111'], ['fan_scene', 'long1111111']], '영상 id가 온전한 후보만 남긴다');
  assert.deepEqual([card.payload.candidates[1].startSeconds, card.payload.candidates[1].fanCount], [103, 3], '장면 초와 사람 수를 함께 들고 간다');
  const store = surfaceFor(card);
  const surface = store.get('more_7');
  assert.deepEqual(store.model('more_7'), { picked: [false, false] }, '처음에는 아무것도 체크하지 않는다');
  assert.equal(surface.components.get('more_img_0').component, 'Image', '썸네일이 있는 후보는 그림을 그린다');
  assert.match(surface.components.get('more_img_0').url, /ytimg\.com/, '썸네일 주소가 실린다');
  assert.equal(surface.components.get('more_img_1'), undefined, '썸네일이 없으면 그림 칸을 만들지 않는다');
  assert.match(surface.components.get('more_sub_0').text, /같은 노래 다른 무대/, '같은 노래 종류를 표시한다');
  assert.match(surface.components.get('more_sub_1').text, /팬이 많이 담은 장면/, '팬 장면 종류를 표시한다');
  assert.match(surface.components.get('more_sub_1').text, /팬 3명/, '몇 명이 담았는지도 적는다');
  assert.match(surface.components.get('more_sub_1').text, /1:43부터/, '장면 시작 시각을 적는다');
  assert.match(surface.components.get('find_hint').text, /말로 찾기/, 'find가 켜져 있을 때만 말로 찾기 안내를 남긴다');
  assert.equal(surface.components.get('save_label').text, '골라서 담기', '저장 단추 이름은 골라서 담기');
  assert.equal(checksOf(surface, 'save', { picked: [false, false] }).length, 1, '체크가 없으면 담기 단추가 꺼진다');
  assert.deepEqual(checksOf(surface, 'save', { picked: [true, false] }), [], '하나라도 체크하면 켜진다');
  const action = resolveAction(surface.components.get('save').action, { model: { picked: [true, false] }, scope: [] }, { surfaceId: 'more_7', sourceComponentId: 'save' });
  assert.deepEqual(action.context, { picked: [true, false] });
  assert.equal(savedVideos.length, 0, '카드를 만드는 것만으로는 담지 않는다');
  const first = await feature.apply({ picked: [true, false] }, { payload: card.payload, ctx });
  assert.deepEqual([first.ok, first.count], [true, 1]);
  assert.deepEqual(savedVideos, [{ treeId: 't1', items: [{ url: 'https://www.youtube.com/watch?v=summ1111111', title: '슈퍼샤이 무대 A', channel: '채널A' }] }], '체크한 후보만 담기 길로 넘긴다');
  const second = await feature.apply({ picked: [false, true] }, { payload: card.payload, ctx });
  assert.deepEqual([second.ok, second.count], [true, 1]);
  assert.equal(savedVideos[1].items[0].startSeconds, 103, '장면 후보는 시작 초를 함께 넘긴다');
  assert.equal((await feature.apply({ picked: [false, false] }, { payload: card.payload, ctx })).ok, false, '체크가 없으면 담지 않는다');
  assert.equal(savedVideos.length, 2, '체크 없는 호출로는 새로 담지 않는다');
  assert.equal(feature.savedText({ count: 2 }), '2개를 담았어요.');
  assert.equal(feature.available({ ...ctx, treeId: '' }).ok, false, '트리가 없으면 쓸 수 없다');
  assert.equal(feature.available({ ...ctx, writable: false }).ok, false, '읽기 전용이면 쓸 수 없다');
  assert.equal(feature.card({ status: 'nothing', data: { candidates: [] } }, ctx, 8), null, '후보가 없으면 카드가 없다(안내 한 줄로 끝난다)');
  const seen = [];
  const outcome = await feature.request(ctx, { fetchImpl: async (url, init) => { seen.push([url, JSON.parse(init.body)]); return { ok: true, status: 200, json: async () => ({ status: 'nothing', candidates: [] }) }; } });
  assert.deepEqual(seen, [['/api/ai-assist/more-videos', { tree_id: 't1' }]], '서버 길로 트리 번호만 보낸다');
  assert.equal(outcome.status, 'nothing', '빈 답은 안내 문구로 이어진다');
});

test('#2501 엔진: 요청은 한 번에 하나·카드나 한 줄 안내로 끝남·저장은 save 동작에서만·취소는 아무것도 바꾸지 않음', async () => {
  const { ctx, saved } = fakeContext();
  const store = createAssistStore({});
  const a2ui = (() => { const surfaces = createSurfaceStore(); return { process: (m) => (Array.isArray(m) ? m : [m]).forEach((x) => surfaces.apply(x)), has: (id) => surfaces.has(id), model: (id) => surfaces.model(id), remove: (id) => surfaces.delete(id) }; })();
  const outcomes = [];
  const registry = createFeatureRegistry([{
    ...createTidyFeature({ t }), request: async () => outcomes.shift()
  }, createIntroFeature({ t })]);
  const engine = createAssistEngine({ store, registry, a2ui, getContext: () => ctx, t });
  assert.deepEqual(engine.suggestions().map((s) => s.feature.id), ['tree_tidy', 'intro'], '트리 화면은 트리 정리가 먼저');
  assert.deepEqual(createAssistEngine({ store, registry, a2ui, getContext: () => ({ ...ctx, current: 'track59-sketchbook.html' }), t }).suggestions().map((s) => s.feature.id), ['intro', 'tree_tidy'], '책 화면은 소개글이 먼저');
  assert.equal(createAssistEngine({ store, registry, a2ui, getContext: () => ({ ...ctx, writable: false }), t }).suggestions()[0].availability.ok, false);
  let release;
  outcomes.push(new Promise((resolve) => { release = () => resolve({ status: 'ok', data: { proposals: [{ moment_id: 'm2', tags: ['무대:가요제'] }], remaining: 0 } }); }));
  const first = engine.run('tree_tidy');
  assert.equal(engine.isRunning(), true);
  assert.equal(await engine.run('tree_tidy'), false, '요청 중에는 또 시작하지 않는다');
  assert.deepEqual(store.list().map((m) => m.kind), ['text', 'pending']);
  release();
  await first;
  const card = store.list().find((m) => m.kind === 'card');
  assert.equal(card.state, 'open');
  assert.equal(saved.tags.length, 0, '요청이 끝나도 저장하지 않는다');
  assert.equal(a2ui.has(card.surface.id), true);
  // 취소: 아무것도 바꾸지 않고 카드가 한 줄로 바뀐다.
  const cancelled = await engine.act(card.id, { name: 'cancel' });
  assert.equal(cancelled.cancelled, true);
  assert.deepEqual([store.get(card.id).kind, store.get(card.id).state, saved.tags.length, a2ui.has(card.surface.id)], ['text', 'cancelled', 0, false]);
  // 한 번에 저장
  outcomes.push({ status: 'ok', data: { proposals: [{ moment_id: 'm2', tags: ['무대:가요제'] }] } });
  await engine.run('tree_tidy');
  const second = store.list().filter((m) => m.kind === 'card').at(-1);
  const done = await engine.act(second.id, { name: 'save', context: { picked: [['무대:가요제']] } });
  assert.deepEqual([done.ok, saved.tags.length, store.get(second.id).state], [true, 1, 'saved']);
  assert.match(store.get(second.id).text, /1개 순간에 태그를 저장/);
  assert.deepEqual(await engine.act(second.id, { name: 'save', context: { picked: [['x']] } }), { ok: false }, '끝난 카드는 다시 저장하지 않는다');
  // 저장 실패: 카드는 그대로 두고 이유 한 줄.
  outcomes.push({ status: 'ok', data: { proposals: [{ moment_id: 'm2', tags: ['무대:가요제'] }] } });
  const failing = createAssistEngine({ store, registry, a2ui, getContext: () => ({ ...ctx, saveTags: () => ({ ok: false, error: 'readonly' }) }), t });
  await failing.run('tree_tidy');
  const third = store.list().filter((m) => m.kind === 'card').at(-1);
  assert.equal((await failing.act(third.id, { name: 'save', context: { picked: [['무대:가요제']] } })).ok, false);
  assert.equal(store.get(third.id).state, 'open', '저장하지 못하면 카드가 열려 있다(체크 상태 유지)');
  assert.match(store.list().at(-1).text, /내 트리에서만/);
});

test('#2501 엔진: limited·unavailable·off·invalid·timeout·failed·nothing은 안내 한 줄이고 화면을 막지 않는다(다음 요청이 바로 된다)', async () => {
  const { ctx } = fakeContext();
  for (const [status, pattern] of [['limited', /오늘은 여기까지/], ['unavailable', /지금은 제안을 만들 수 없어요/], ['off', /쉬고 있어요/], ['invalid', /이 트리로는/], ['timeout', /오래 걸려요/], ['failed', /가져오지 못했어요/], ['nothing', /태그 없는 순간이 없어요/], ['login', /로그인/]]) {
    const store = createAssistStore({});
    const registry = createFeatureRegistry([{ ...createTidyFeature({ t }), request: async () => ({ status }) }]);
    const engine = createAssistEngine({ store, registry, a2ui: { process() {}, has: () => false }, getContext: () => ctx, t });
    await engine.run('tree_tidy');
    const last = store.list().at(-1);
    assert.deepEqual([last.kind, last.state], ['text', 'notice'], status);
    assert.match(last.text, pattern, status);
    assert.equal(engine.isRunning(), false, status + ' 뒤에 바로 다시 할 수 있다');
  }
  // 요청이 던져도 한 줄 안내. partial은 카드(정상 제안).
  const store = createAssistStore({});
  const registry = createFeatureRegistry([{ ...createTidyFeature({ t }), request: async () => { throw new Error('boom'); } }]);
  const engine = createAssistEngine({ store, registry, a2ui: { process() {}, has: () => false }, getContext: () => ctx, t });
  await engine.run('tree_tidy');
  assert.match(store.list().at(-1).text, /가져오지 못했어요/);
  // 기다리는 시간: 가짜 타이머로 70초가 지나면 중단 신호가 간다.
  let fire; let aborted = false;
  const slow = createFeatureRegistry([{ ...createTidyFeature({ t }), request: (_ctx, { signal }) => new Promise((resolve) => signal.addEventListener('abort', () => { aborted = signal.reason; resolve({ status: 'timeout' }); })) }]);
  const waiting = createAssistEngine({ store: createAssistStore({}), registry: slow, a2ui: { process() {}, has: () => false }, getContext: () => ctx, t, setTimer: (fn, ms) => { fire = { fn, ms }; return 1; }, clearTimer() {} });
  const run = waiting.run('tree_tidy');
  assert.equal(fire.ms, 70_000, '창구 예산 60초 + 여유 70초까지 기다린다');
  fire.fn();
  await run;
  assert.equal(aborted, 'timeout');
  // postLane: 서버 답을 status 한 낱말로 줄인다.
  const reply = (status, body) => async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  assert.deepEqual(await postLane('/api/ai-assist/tree-tidy', 't1', { fetchImpl: reply(200, { status: 'partial', proposals: [] }) }), { status: 'partial', data: { status: 'partial', proposals: [] } });
  assert.equal((await postLane('/x', 't1', { fetchImpl: reply(503, { error: { code: 'assist_off' } }) })).status, 'off');
  assert.equal((await postLane('/x', 't1', { fetchImpl: reply(502, { error: { code: 'assist_request_invalid' } }) })).status, 'failed');
  assert.equal((await postLane('/x', 't1', { fetchImpl: reply(400, {}) })).status, 'invalid');
  assert.equal((await postLane('/x', 't1', { fetchImpl: reply(504, {}) })).status, 'timeout');
  assert.equal((await postLane('/x', 't1', { fetchImpl: async () => { throw new TypeError('network'); } })).status, 'failed');
  let body; await postLane('/x', 'tree-9', { fetchImpl: async (_u, init) => { body = init.body; return new Response('{}', { status: 500 }); } });
  assert.deepEqual(JSON.parse(body), { tree_id: 'tree-9' }, '브라우저는 tree_id만 보낸다');
  assert.equal(screenOf('track56-network.html'), 'map');
});

// #2641: 가짜 SSE를 조각마다 넣을 수 있는 ask 창구
function controlledAskFetch() {
  const encoder = new TextEncoder();
  let controller;
  const body = new ReadableStream({ start(c) { controller = c; } });
  const fetchImpl = async (url) => {
    assert.equal(url, '/api/ai-assist/ask');
    return { ok: true, status: 200, body };
  };
  const push = (text) => controller.enqueue(encoder.encode(text));
  return {
    fetchImpl,
    delta: (text) => push('event: delta\ndata: ' + JSON.stringify({ delta: text }) + '\n\n'),
    complete: () => push('event: complete\ndata: ' + JSON.stringify({ status: 'ok' }) + '\n\n'),
    errorEvent: () => push('event: error\ndata: ' + JSON.stringify({ error: { code: 'x' } }) + '\n\n'),
    close: () => controller.close()
  };
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test('#2641 엔진: delta 세 조각이 차례로 쌓이고 complete 뒤 최종 글이 된다', async () => {
  const { ctx } = fakeContext();
  const store = createAssistStore({});
  const fake = controlledAskFetch();
  let slowFire = null;
  let cleared = false;
  const engine = createAssistEngine({
    store,
    registry: createFeatureRegistry([createTidyFeature({ t })]),
    a2ui: { process() {}, has: () => false },
    getContext: () => ctx,
    t,
    fetchImpl: fake.fetchImpl,
    setTimer: (fn, ms) => { slowFire = { fn, ms }; return 1; },
    clearTimer: () => { cleared = true; }
  });
  const seen = [];
  const asked = engine.ask('무슨 노래예요?');
  await tick(); await tick();
  assert.equal(slowFire?.ms, 10_000, '10초 안내 타이머가 걸린다');
  const pendingNow = () => store.list().find((m) => m.kind === 'pending');
  assert.ok(pendingNow(), '첫 글자 전에는 보류 말풍선이 있다');
  assert.equal(pendingNow().text, undefined, '첫 글자 전에는 쌓인 글이 없다');
  const startedAt = performance.now();
  fake.delta('첫 ');
  await tick(); await tick();
  seen.push(pendingNow()?.text);
  const firstLag = performance.now() - startedAt;
  fake.delta('둘째 ');
  await tick(); await tick();
  seen.push(pendingNow()?.text);
  fake.delta('셋');
  await tick(); await tick();
  seen.push(pendingNow()?.text);
  assert.deepEqual(seen, ['첫 ', '첫 둘째 ', '첫 둘째 셋'], 'delta가 차례로 쌓인다');
  assert.ok(firstLag < 100, '첫 delta 표시 지연 ' + Math.round(firstLag) + 'ms');
  fake.complete();
  fake.close();
  assert.equal((await asked).status, 'ok');
  assert.equal(cleared, true, '완료 뒤 안내 타이머를 지운다');
  assert.equal(pendingNow(), undefined, '완료 뒤 보류 말풍선은 없다');
  const texts = store.list().filter((m) => m.kind === 'text');
  assert.deepEqual(texts.map((m) => m.text), ['무슨 노래예요?', '첫 둘째 셋'], '완료 뒤 질문과 최종 글을 한 번씩 남긴다');
});

test('#2641 엔진: 10초가 넘으면 오래 걸린다는 안내가 붙는다', async () => {
  const { ctx } = fakeContext();
  const store = createAssistStore({});
  const fake = controlledAskFetch();
  let slowFire = null;
  const engine = createAssistEngine({
    store,
    registry: createFeatureRegistry([createTidyFeature({ t })]),
    a2ui: { process() {}, has: () => false },
    getContext: () => ctx,
    t,
    fetchImpl: fake.fetchImpl,
    setTimer: (fn, ms) => { slowFire = { fn, ms }; return 1; },
    clearTimer() {}
  });
  const asked = engine.ask('느린 질문');
  await tick(); await tick();
  const pending = store.list().find((m) => m.kind === 'pending');
  assert.equal(pending.slow, undefined, '10초 전에는 안내가 없다');
  slowFire.fn();
  assert.equal(store.get(pending.id).slow, true, '10초 뒤 안내가 붙는다');
  fake.delta('늦게 온 답');
  fake.complete();
  fake.close();
  assert.equal((await asked).status, 'ok');
});

test('도우미 판 다듬기 엔진: 질문 진행은 준비→쓰는 단계와 초가 쌓이고 끝나면 완료 초를 남긴다', async () => {
  const { ctx } = fakeContext();
  const store = createAssistStore({});
  const fake = controlledAskFetch();
  let now = 100_000;
  let tickFn = null;
  let cleared = false;
  const engine = createAssistEngine({
    store,
    registry: createFeatureRegistry([createTidyFeature({ t })]),
    a2ui: { process() {}, has: () => false },
    getContext: () => ctx,
    t,
    fetchImpl: fake.fetchImpl,
    setTimer: () => 1,
    clearTimer() {},
    now: () => now,
    setTick: (fn) => { tickFn = fn; return 7; },
    clearTick: () => { cleared = true; }
  });
  const asked = engine.ask('진행 질문');
  await tick(); await tick();
  const pendingNow = () => store.list().find((m) => m.kind === 'pending');
  assert.equal(pendingNow().stage, 'waiting', '첫 글자 전에는 준비 단계');
  assert.equal(pendingNow().elapsedSec, 0);
  now += 3000;
  tickFn();
  assert.equal(pendingNow().elapsedSec, 3, '지난 초가 쌓인다');
  fake.delta('답 ');
  await tick(); await tick();
  assert.equal(pendingNow().stage, 'writing', '글자가 오면 쓰는 단계');
  assert.equal(pendingNow().text, '답 ');
  now += 2000;
  fake.complete();
  fake.close();
  assert.equal((await asked).status, 'ok');
  assert.equal(cleared, true, '끝나면 진행 틱을 멈춘다');
  assert.equal(pendingNow(), undefined, '완료 뒤 진행 말풍선은 없다');
  const answer = store.list().filter((m) => m.kind === 'text').at(-1);
  assert.equal(answer.text, '답 ');
  assert.equal(answer.doneSec, 5, '완료 · N초로 접을 초를 최종 답에 남긴다');
});

test('도우미 판 다듬기 엔진: 제안 진행도 초가 쌓이고 카드에 완료 초를 남긴다', async () => {
  const { ctx } = fakeContext();
  const store = createAssistStore({});
  let now = 200_000;
  let tickFn = null;
  let cleared = false;
  let release;
  const waiting = new Promise((resolve) => { release = resolve; });
  const feature = {
    ...createTidyFeature({ t }),
    request: async () => { await waiting; return { status: 'ok', data: { proposals: [{ moment_id: 'm2', tags: ['무대:가요제'] }] } }; }
  };
  const engine = createAssistEngine({
    store,
    registry: createFeatureRegistry([feature]),
    a2ui: { process() {}, has: () => false, model: () => ({}) },
    getContext: () => ctx,
    t,
    now: () => now,
    setTick: (fn) => { tickFn = fn; return 3; },
    clearTick: () => { cleared = true; }
  });
  const run = engine.run('tree_tidy');
  const pending = store.list().find((m) => m.kind === 'pending');
  assert.ok(pending, '제안 만드는 중 말풍선이 있다');
  assert.equal(pending.stage, 'proposal');
  assert.equal(pending.elapsedSec, 0);
  now += 4000;
  tickFn();
  assert.equal(store.get(pending.id).elapsedSec, 4);
  release();
  assert.equal(await run, true);
  assert.equal(cleared, true, '끝나면 진행 틱을 멈춘다');
  const card = store.list().find((m) => m.kind === 'card');
  assert.equal(card.doneSec, 4, '완료 초가 카드에 남는다');
});

test('#2641 엔진: 중간 오류 때 받은 글자가 남고 다시 묻기가 붙는다', async () => {
  const { ctx } = fakeContext();
  const store = createAssistStore({});
  const fake = controlledAskFetch();
  const engine = createAssistEngine({
    store,
    registry: createFeatureRegistry([createTidyFeature({ t })]),
    a2ui: { process() {}, has: () => false },
    getContext: () => ctx,
    t,
    fetchImpl: fake.fetchImpl,
    setTimer: () => 1,
    clearTimer() {}
  });
  const asked = engine.ask('끊길 질문');
  await tick(); await tick();
  fake.delta('받은 ');
  await tick(); await tick();
  fake.delta('글자');
  await tick(); await tick();
  fake.errorEvent();
  fake.close();
  const failed = await asked;
  assert.equal(failed.status, 'unavailable');
  assert.equal(failed.partial, true, '받은 글자가 있으면 partial로 알린다');
  const last = store.list().at(-1);
  assert.deepEqual([last.kind, last.state, last.text, last.retryQuestion], ['text', 'notice', '받은 글자', '끊길 질문'], '받은 글자까지 남기고 다시 묻기를 붙인다');
  assert.equal(engine.isRunning(), false, '오류 뒤에 바로 다시 할 수 있다');
  assert.equal(ko['assist.question.slow'], '조금 오래 걸리고 있어요.');
  assert.equal(ko['assist.question.stopped'], '답을 받다가 끊겼어요. 받은 데까지 남겨 두었어요.');
  assert.equal(ko['assist.question.noanswer'], '지금은 답을 받을 수 없어요. 잠시 뒤 다시 물어봐 주세요.');
});

test('#2641 엔진: 글자 없이 실패하면 예전처럼 말풍선을 지운다', async () => {
  const { ctx } = fakeContext();
  const store = createAssistStore({});
  const engine = createAssistEngine({
    store,
    registry: createFeatureRegistry([createTidyFeature({ t })]),
    a2ui: { process() {}, has: () => false },
    getContext: () => ctx,
    t,
    fetchImpl: async () => ({ ok: false, status: 504, json: async () => ({}) }),
    setTimer: () => 1,
    clearTimer() {}
  });
  const timedOut = await engine.ask('타임아웃 질문');
  assert.equal(timedOut.status, 'timeout');
  assert.equal(timedOut.partial, false, '글자를 하나도 못 받았으면 partial이 아니다');
  assert.equal(store.list().some((m) => m.kind === 'pending'), false, '보류 말풍선이 남지 않는다');
  assert.equal(store.list().some((m) => m.retryQuestion), false, '받은 글자가 없으면 다시 묻기도 없다');
});

test('#2501 사전: 도우미 문구는 ko·en 같은 키를 갖고 안내 한 줄이 들어 있다', async () => {
  const en = (await import('../public/v41/i18n/en.mjs')).default;
  const a = Object.keys(ko).filter((key) => key.startsWith('assist.')).sort();
  assert.deepEqual(Object.keys(en).filter((key) => key.startsWith('assist.')).sort(), a);
  assert.equal(ko['assist.card.nothingChecked'], '반영할 제안을 골라 주세요');
  assert.equal(en['assist.card.nothingChecked'], 'Choose a suggestion to apply.');
  assert.equal('assist.privacy' in ko, false, '맨 위 안내 줄(assist.privacy)은 뺀다');
  assert.equal('assist.privacy' in en, false, '맨 위 안내 줄(assist.privacy)은 뺀다');
  assert.equal(ko['assist.speaker'], '러브트리 AI');
  assert.equal(en['assist.speaker'], 'LoveTree AI');
  assert.equal(ko['assist.suggest.fold'], '접기');
  assert.equal(ko['assist.suggest.expand'], '추천 펼치기');
  assert.match(ko['assist.progress.done'], /완료 · \{sec\}초/);
  assert.match(en['assist.progress.done'], /Done · \{sec\}s/);
  assert.ok(a.length >= 50);
});

test('#2502 말로 찾기 기능: 스위치 꺼짐이면 숨기고, 켜지면 추천에 들어간다', () => {
  const feature = createFindFeature({ t });
  assert.deepEqual(feature.available({}), { ok: false, hidden: true }, '상태를 모르면(꺼짐 기본) 숨긴다');
  assert.deepEqual(feature.available({ findEnabled: false }), { ok: false, hidden: true });
  assert.deepEqual(feature.available({ findEnabled: true }), { ok: true });
  assert.equal(feature.label(), ko['assist.suggest.find']);
  const registry = createFeatureRegistry([createTidyFeature({ t }), createIntroFeature({ t }), feature]);
  const ctx = { treeId: 't1', owned: true, writable: true, current: 'track61-tree.html', findEnabled: true };
  const engine = createAssistEngine({ store: createAssistStore({}), registry, a2ui: { process() {}, has: () => true }, getContext: () => ctx, t });
  assert.ok(engine.suggestions().some((s) => s.feature.id === 'find' && s.availability.ok), '켜져 있으면 추천 단추가 된다');
  const offEngine = createAssistEngine({ store: createAssistStore({}), registry, a2ui: { process() {}, has: () => true }, getContext: () => ({ ...ctx, findEnabled: false }), t });
  assert.equal(offEngine.suggestions().find((s) => s.feature.id === 'find').availability.hidden, true, '꺼져 있으면 숨김으로 표시한다');
});

test('#2502 말로 찾기 클라이언트: 서버 답을 후보로 줄이고 오류를 이유 코드로 나눈다', async () => {
  const okFetch = async (url, init) => {
    assert.equal(url, '/api/ai-assist/find');
    assert.equal(typeof JSON.parse(init.body).query, 'string');
    return new Response(JSON.stringify({
      items: [
        { url: 'https://www.youtube.com/watch?v=findvideo01', videoId: 'findvideo01', title: '실제 제목', channel: '채널', thumbnail: 'https://i.ytimg.com/vi/findvideo01/hqdefault.jpg', why: '직캠이에요' },
        { url: 'https://www.youtube.com/watch?v=bad', videoId: 'bad', title: 'x', channel: '', thumbnail: '', why: '' }
      ], partial: true, dropped: 1
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const answer = await findVideosBySpeech({ query: '2019 콘서트에서 부른 봄날 직캠', locale: 'ko', tree_id: 't1' }, { fetchImpl: okFetch });
  assert.equal(answer.ok, true);
  assert.equal(answer.items.length, 1, '영상 id가 아닌 후보는 버린다');
  assert.equal(answer.items[0].why, '직캠이에요');
  assert.equal(answer.partial, true);
  assert.equal(answer.dropped, 1);
  const lane = await postFindLane({ query: '봄날' }, { fetchImpl: okFetch });
  assert.equal(lane.status, 'partial');
  assert.equal((await findVideosBySpeech({ query: 'x' }, { fetchImpl: async () => new Response(JSON.stringify({ error: { code: 'find_unavailable' } }), { status: 503 }) })).reason, 'unavailable');
  assert.equal((await findVideosBySpeech({ query: 'x' }, { fetchImpl: async () => new Response(JSON.stringify({ error: { code: 'find_invalid_request' } }), { status: 400 }) })).reason, 'invalid');
  assert.equal((await findVideosBySpeech({ query: 'x' }, { fetchImpl: async () => new Response('{}', { status: 401 }) })).reason, 'login');
});

test('#2675 추천 문장 매칭: 똑같은 문장만 기능을 부르고, 조금 다르면 맞추지 않는다', () => {
  const entries = [
    { id: 'tree_tidy', label: ko['assist.suggest.tree.tidy'], ok: true, reason: '' },
    { id: 'tree_review', label: ko['assist.suggest.tree.review'], ok: false, reason: ko['assist.reason.noTree'] },
    { id: 'find', label: ko['assist.suggest.find'], ok: true, reason: '' },
  ];
  assert.equal(normalizeSuggestSentence('  이 트리 분류 점검해 줘. '), '이 트리 분류 점검해 줘');
  assert.equal(normalizeSuggestSentence('Check this tree?'), 'check this tree');
  assert.equal(matchSuggestSentence('이 트리 분류 점검해 줘', entries)?.id, 'tree_review', '그대로 친 문장은 그 기능');
  assert.equal(matchSuggestSentence('  이 트리 분류 점검해 줘.  ', entries)?.id, 'tree_review', '앞뒤 공백·끝 마침표는 무시');
  assert.equal(matchSuggestSentence('이 트리 분류 점검해 줘?', entries)?.id, 'tree_review', '끝 물음표는 무시');
  assert.equal(matchSuggestSentence('말로 찾기', entries)?.id, 'find');
  assert.equal(matchSuggestSentence('CHECK THIS TREE', [{ id: 'tree_check', label: 'Check this tree', ok: true, reason: '' }])?.id, 'tree_check', '영어 대소문자는 무시');
  assert.equal(matchSuggestSentence('이 트리 분류 점검', entries), null, '한 글자라도 다르면 기능을 부르지 않는다');
  assert.equal(matchSuggestSentence('이 트리 분류 점검해 주세요', entries), null, '뜻이 비슷해도 문장이 다르면 일반 묻기로 간다');
  assert.equal(matchSuggestSentence('', entries), null);
  assert.equal(matchSuggestSentence('이 트리 분류 점검해 줘', []) , null);
  const hit = matchSuggestSentence('이 트리 분류 점검해 줘', entries);
  assert.equal(hit.ok, false, '꺼진 단추는 이유 안내를 넘긴다');
  assert.equal(hit.reason, ko['assist.reason.noTree']);
});

test('#2688 짧은 긍정 대답만 인사 제안에 대한 답으로 본다', () => {
  for (const text of ['응', '네.', ' 좋아 ', '그래!', '해 줘', '해줘', '부탁해요', '좋아요', 'yes', 'Please', 'ㅇㅇ', 'ㅇㅋ', 'ㅇㅇ.', 'YES', '응​', '네네']) {
    assert.equal(matchShortAffirmative(text), true, JSON.stringify(text));
  }
  for (const text of ['모아둔 순간을 정리하는 게 좋겠네', '아니요', '', '태그 없는 순간 채워 줘', '네 그래도 다른 거 묻고 싶어', '응원해 줘', '네 근데', 'ok 근데', '좋아 근데 다른 거', 'ok?', '네?', '해줘?']) {
    assert.equal(matchShortAffirmative(text), false, JSON.stringify(text));
  }
});

test('#2688 ask 응답의 next_action은 러브트리가 아는 mode·scope만 받는다', () => {
  assert.deepEqual(sanitizeNextAction({ mode: 'tree_tidy', scope: 'tree' }), { mode: 'tree_tidy', scope: 'tree' });
  assert.deepEqual(sanitizeNextAction({ mode: 'tree_review', scope: 'collected' }), { mode: 'tree_review', scope: 'collected' });
  assert.deepEqual(sanitizeNextAction({ mode: 'find', scope: 'tree' }), { mode: 'find', scope: 'tree' });
  assert.equal(sanitizeNextAction({ mode: 'hack', scope: 'tree' }), null, '모르는 mode는 버린다');
  assert.equal(sanitizeNextAction({ mode: 'tree_tidy', scope: 'everywhere' }), null, '모르는 scope는 버린다');
  assert.equal(sanitizeNextAction({ mode: 'tree_tidy' }), null, 'scope가 없으면 버린다');
  assert.equal(sanitizeNextAction(null), null);
  assert.equal(sanitizeNextAction('tree_tidy'), null);
});

test('#2685 말로 찾기 클라이언트: 응답이 늦으면 timeout으로 끝내 안내를 보이게 하고, 호출자 취소는 cancelled 그대로 둔다', async () => {
  const slowFetch = async (_url, init) => {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, 250);
      init?.signal?.addEventListener?.('abort', () => { clearTimeout(timer); reject(new Error('aborted')); }, { once: true });
    });
    return new Response(JSON.stringify({ items: [] }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const timed = await findVideosBySpeech({ query: 'x' }, { fetchImpl: slowFetch, timeoutMs: 30 });
  assert.equal(timed.ok, false);
  assert.equal(timed.reason, 'timeout', '기한을 넘기면 timeout 안내로 간다(빈칸·무한 대기 방지)');

  const controller = new AbortController();
  const abortFetch = async (_url, init) => {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, 250);
      init?.signal?.addEventListener?.('abort', () => { clearTimeout(timer); reject(new Error('aborted')); }, { once: true });
    });
    return new Response(JSON.stringify({ items: [] }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const pending = findVideosBySpeech({ query: 'x' }, { fetchImpl: abortFetch, signal: controller.signal, timeoutMs: 5000 });
  controller.abort();
  const cancelled = await pending;
  assert.equal(cancelled.reason, 'cancelled', '호출자가 취소하면 cancelled 그대로');
});
