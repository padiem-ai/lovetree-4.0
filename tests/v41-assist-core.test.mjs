// #2501 AI 도우미 핵심(브라우저 없이): A2UI 데이터 계산·표면 저장소, 도우미 기록, 기능 카드, 엔진 흐름.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pointerTokens, tokensToPointer, readTokens, writeTokens, evaluate, formatString, failedChecks, childEntries, resolveAction, createSurfaceStore, isComponentId, BASIC_CATALOG_ID } from '../public/v41/assist/a2ui-model.mjs';
import { createAssistStore, ASSIST_STORAGE_KEY } from '../public/v41/assist/assist-store.mjs';
import { createFeatureRegistry, createTidyFeature, createIntroFeature, createFindFeature, createMoreVideosFeature, postLane, postFindLane, screenOf } from '../public/v41/assist/assist-features.mjs';
import { findVideosBySpeech, sanitizeNextAction, findResultSubText, findResultKindLabel, findResultDuration } from '../public/v41/ai-assist.mjs';
import en from '../public/v41/i18n/en.mjs';
import { createAssistEngine } from '../public/v41/assist/assist-engine.mjs';
import { matchSuggestSentence, normalizeSuggestSentence, matchShortAffirmative, matchFindIntent } from '../public/v41/assist/assist-ui.mjs';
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
  for (const [status, pattern] of [['limited', /오늘은 여기까지/], ['unavailable', /AI가 잠시 응답하지 않아요/], ['off', /쉬고 있어요/], ['invalid', /이 트리로는/], ['timeout', /AI가 잠시 응답하지 않아요/], ['failed', /AI가 잠시 응답하지 않아요/], ['nothing', /태그 없는 순간이 없어요/], ['login', /로그인/]]) {
    const store = createAssistStore({});
    const registry = createFeatureRegistry([{ ...createTidyFeature({ t }), request: async () => ({ status }) }]);
    const engine = createAssistEngine({ store, registry, a2ui: { process() {}, has: () => false }, getContext: () => ctx, t });
    await engine.run('tree_tidy');
    const last = store.list().at(-1);
    assert.deepEqual([last.kind, last.state], ['text', 'notice'], status);
    assert.match(last.text, pattern, status);
    assert.equal(last.retryFeature, ['unavailable', 'timeout', 'failed'].includes(status) ? 'tree_tidy' : undefined, status + ': 실패 안내에 다시 하기 단추');
    assert.equal(engine.isRunning(), false, status + ' 뒤에 바로 다시 할 수 있다');
  }
  // 요청이 던져도 한 줄 안내. partial은 카드(정상 제안).
  const store = createAssistStore({});
  const registry = createFeatureRegistry([{ ...createTidyFeature({ t }), request: async () => { throw new Error('boom'); } }]);
  const engine = createAssistEngine({ store, registry, a2ui: { process() {}, has: () => false }, getContext: () => ctx, t });
  await engine.run('tree_tidy');
  assert.match(store.list().at(-1).text, /AI가 잠시 응답하지 않아요/);
  assert.equal(store.list().at(-1).retryFeature, 'tree_tidy');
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
    return { ok: true, status: 200, body, headers: { get: (name) => name === 'x-lt-assist-tools' ? '1' : null } };
  };
  const push = (text) => controller.enqueue(encoder.encode(text));
  return {
    fetchImpl,
    progress: (stage, extra = {}) => push('event: progress\ndata: ' + JSON.stringify({ stage, ...extra }) + '\n\n'),
    delta: (text) => push('event: delta\ndata: ' + JSON.stringify({ delta: text }) + '\n\n'),
    complete: (extra = {}) => push('event: complete\ndata: ' + JSON.stringify({ status: 'ok', ...extra }) + '\n\n'),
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

test('#2936 엔진: 카드형 기능이 5초를 넘으면 진행 단계가 reviewing(트리를 살펴보는 중…)으로 바뀐다', async () => {
  const { ctx } = fakeContext();
  const store = createAssistStore({});
  let now = 300_000;
  let tickFn = null;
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
    setTimer: () => 1,
    clearTimer: () => {},
    setTick: (fn) => { tickFn = fn; return 9; },
    clearTick: () => {}
  });
  const run = engine.run('tree_tidy');
  const pending = store.list().find((m) => m.kind === 'pending');
  assert.equal(pending.stage, 'proposal', '처음에는 제안을 만드는 중');
  now += 4000;
  tickFn();
  assert.equal(store.get(pending.id).stage, 'proposal', '4초까지는 그대로');
  assert.equal(store.get(pending.id).elapsedSec, 4);
  now += 1000;
  tickFn();
  assert.equal(store.get(pending.id).stage, 'reviewing', '5초가 지나면 트리를 살펴보는 중…');
  assert.equal(store.get(pending.id).elapsedSec, 5);
  release();
  assert.equal(await run, true);
  const card = store.list().find((m) => m.kind === 'card');
  assert.equal(card.doneSec, 5, '완료 초는 그대로 남는다');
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

// #2961: 질문 진행은 실제 중간 이벤트(화면→고르기→도구 확인→답 쓰기)를 짧은 줄로 쌓고 완료 글에 남긴다.
// 저장 기록에는 내부 도구 이름을 남기지 않는다.
test('#2961 엔진: 진행 단계를 이벤트 순서대로 쌓고 완료 글에 남기며, 생각 원문·내부 도구 이름은 기록하지 않는다', async () => {
  const { ctx } = fakeContext({ screenContextEnabled: false });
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
  const asked = engine.ask('트리 만들고 싶어');
  await tick(); await tick();
  const pendingNow = () => store.list().find((m) => m.kind === 'pending');
  assert.deepEqual(pendingNow().steps, [{ key: 'screen' }], '처음에는 화면을 살펴보는 단계');
  fake.progress('accepted');
  await tick(); await tick();
  assert.deepEqual(store.get(pendingNow().id).steps, [{ key: 'screen' }], '같은 단계는 두 번 넣지 않는다');
  fake.progress('model_started');
  await tick(); await tick();
  assert.deepEqual(store.get(pendingNow().id).steps.map((s) => s.key), ['screen', 'choose']);
  fake.progress('tool_selected', { tool: 'create_tree' });
  await tick(); await tick();
  assert.deepEqual(store.get(pendingNow().id).steps.at(-1), { key: 'tool', tool: 'createTree' }, '도구 줄은 화면에 보일 공개 단계 이름만 남긴다');
  fake.delta('답 ');
  await tick(); await tick();
  assert.deepEqual(store.get(pendingNow().id).steps.map((s) => s.key), ['screen', 'choose', 'tool', 'write']);
  assert.equal(pendingNow().stage, 'writing');
  fake.complete({ tool_call: { name: 'create_tree', arguments: {} } });
  fake.close();
  assert.equal((await asked).status, 'ok');
  const answer = store.list().filter((m) => m.role === 'assistant' && m.kind === 'text').at(-1);
  assert.equal(answer.text, '답 ');
  assert.deepEqual(answer.steps.map((s) => s.key), ['screen', 'choose', 'tool', 'write'], '도구 단계가 중복되지 않는다');
  assert.equal(/create_tree/.test(JSON.stringify(answer)), false, '내부 도구 이름은 대화 기록에 남지 않는다');
  assert.equal('reasoning' in answer, false, '생각 원문은 기록하지 않는다');
});

test('#2895 엔진: 글자 없이 실패하면 빈 대화로 지우지 않고 짧은 안내와 다시 하기를 남긴다', async () => {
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
  const notice = store.list().at(-1);
  assert.deepEqual([notice.kind, notice.state, notice.text, notice.retryQuestion, notice.retryLabel], ['text', 'notice', ko['assist.error.aiUnavailable'], '타임아웃 질문', 'assist.error.retry']);
  assert.equal(ko['assist.error.aiUnavailable'], 'AI가 잠시 응답하지 않아요. 잠시 뒤 다시 해 주세요');
  assert.equal(ko['assist.error.retry'], '다시 하기');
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
  assert.equal(ko['assist.progress.reviewing'], '트리를 살펴보는 중…');
  assert.equal(en['assist.progress.reviewing'], 'Looking through the tree…');
  assert.equal(ko['assist.find.clarify'], '누구의 어떤 무대인지 조금 더 알려 주세요.');
  assert.match(ko['assist.find.clarifyExample'], /\{example\}/);
  assert.match(en['assist.find.clarifyExample'], /\{example\}/);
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
        { url: 'https://www.youtube.com/watch?v=findvideo01', videoId: 'findvideo01', title: '같은 영상 중복', channel: '채널', thumbnail: 'https://i.ytimg.com/vi/findvideo01/hqdefault.jpg', why: '직캠이에요' },
        { url: 'https://www.youtube.com/watch?v=bad', videoId: 'bad', title: 'x', channel: '', thumbnail: '', why: '' }
      ], partial: true, dropped: 1
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const answer = await findVideosBySpeech({ query: '2019 콘서트에서 부른 봄날 직캠', locale: 'ko', tree_id: 't1' }, { fetchImpl: okFetch });
  assert.equal(answer.ok, true);
  assert.equal(answer.items.length, 1, '영상 id가 아닌 후보와 같은 videoId 중복은 버린다');
  assert.equal(answer.items[0].title, '실제 제목', '#2878: 같은 영상은 처음 결과 하나만');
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

test('#2731 찾기 부탁만 말로 찾기 제안으로 가르고 사용법·과거 질문은 일반 질문으로 남긴다', () => {
  for (const text of ['스트레이 키즈 무대 영상 찾아줘', '2019 콘서트 직캠 찾아 주세요', 'Find a spring stage video for me', 'Can you find this performance?', 'Search for the 2019 concert']) {
    assert.equal(matchFindIntent(text), true, text);
  }
  for (const text of ['영상 찾는 법 알려줘', '이 영상은 언제 찾았어?', '찾기 버튼은 어디 있어?', '', '트리 소개를 써 줘']) {
    assert.equal(matchFindIntent(text), false, text);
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

// #2709: 화면 대신 고정된 표시 후보만 넣는다. 실제 배치·스크롤은 판 시험에서 확인한다.
const screenModule = () => import('../public/v41/assist/screen-context.mjs');
const share = (i) => `public-test-${String(i).padStart(12, '0')}`;
const treeCard = (title, i = 1, extra = {}) => ({ type: 'tree', shareId: share(i), title, ...extra });
const momentCard = (title, i = 1, extra = {}) => ({ ...treeCard(title), type: 'moment', momentId: `moment-${i}`, ...extra });
const explore = (cards, view = 'trees.tree') => ({ screen: 'explore', view, cards });

test('#2709 첫 화면·설정 Q20: 단추·선택 탭의 고정 이름만', async () => {
  const { buildScreen } = await screenModule();
  const home = buildScreen({ screen: 'home', cards: [{ code: 'community', type: 'entry', title: '둘러보기' }] });
  assert.deepEqual(home.screen_context.items, [{ type: 'entry', id: 'e1', title: '둘러보기', tags: [] }]);
  const settings = buildScreen({ screen: 'settings', cards: [
    { type: 'section', code: 'account', title: '계정·개인정보', selected: true, account: '회원값', tags: ['회원값'] }
  ] });
  assert.deepEqual(settings.screen_context.items, [{ type: 'section', id: 's1', title: '계정·개인정보', tags: [] }]);
  assert.doesNotMatch(JSON.stringify(settings), /회원값/);
});

test('#2912 첫 화면 문맥: 메뉴 입구와 내 트리 목록(이름·순간 수·공개 여부)을 싣고 비공개 내용은 싣지 않는다', async () => {
  const { buildScreen } = await screenModule();
  const cards = [
    { code: 'trees', type: 'entry', title: '서재' },
    { type: 'tree', treeId: 'open-tree', title: '달빛', count: 3 },
    { type: 'tree', treeId: 'secret-tree', title: '숨은별', count: 1 }
  ];
  const wire = buildScreen({ screen: 'home', cards }, new Map([['open-tree', share(1)]]));
  assert.deepEqual(wire.screen_context.items, [
    { type: 'entry', id: 'e1', title: '서재', tags: [] },
    { type: 'tree', id: 't1', title: '달빛', tags: [], count: 3, public: true },
    { type: 'tree', id: 't2', title: '숨은별', tags: [], count: 1, public: false }
  ]);
  assert.equal(wire.screen_context.total, 3);
  assert.deepEqual(wire.screen_refs, [
    { id: 'e1', type: 'entry', code: 'trees' },
    { id: 't1', type: 'tree', treeId: 'open-tree', shareId: share(1) },
    { id: 't2', type: 'tree', treeId: 'secret-tree' }
  ], '공개 트리만 공개 목록의 shareId를 붙이고 비공개 트리는 원본 id만 서버 확인용으로 둔다');
  assert.doesNotMatch(JSON.stringify(wire.screen_context), /open-tree|secret-tree|공개 무대|숨긴 순간|keywords/);
});

test('#2709 Q03·Q05: 둘러보기 서재 모양, 필터 뒤 공개 트리 수와 그 안의 순간 수', async () => {
  const { buildScreen } = await screenModule();
  const cards = [treeCard('봄 공연', 1, { tags: ['설렘'] }), treeCard('여름 연습', 2, { tags: ['뿌듯함'] })];
  assert.deepEqual(buildScreen(explore(cards, 'trees.shelf')).screen_context, {
    screen: 'explore', view: 'trees.shelf', filters: [], total: 2, truncated: false, items: [
      { type: 'tree', id: 't1', title: '봄 공연', tags: ['설렘'] },
      { type: 'tree', id: 't2', title: '여름 연습', tags: ['뿌듯함'] }
    ]
  });
  const one = buildScreen({ ...explore([treeCard('파도', 1, { count: 7 }), treeCard('밖', 2, { visible: false })]), filters: ['popular', '검색 원문'] });
  assert.equal(one.screen_context.total, 1);
  assert.deepEqual(one.screen_context.filters, ['popular']);
  assert.deepEqual(one.screen_context.items, [{ type: 'tree', id: 't1', title: '파도', tags: [], count: 7 }]);
});

test('#2709 Q06: 31개·81자·태그 한도와 마지막 선택 보존', async () => {
  const { buildScreen } = await screenModule();
  const cards = Array.from({ length: 31 }, (_, i) => treeCard(i ? String(i) : '🌸'.repeat(81), i));
  const first = buildScreen(explore(cards)).screen_context;
  assert.deepEqual([first.total, first.truncated, first.items.length, first.items[0].title, first.items.at(-1).title], [31, true, 30, '🌸'.repeat(80), '29']);
  cards.at(-1).selected = true;
  const next = buildScreen(explore(cards)).screen_context;
  assert.equal(next.items.at(-1).title, '30');
  assert.equal(next.selected_id, next.items.at(-1).id);
  const tags = ['빛'.repeat(25), ...Array.from({ length: 20 }, (_, i) => String(i))];
  const tagged = buildScreen(explore([treeCard('봄', 1, { tags })])).screen_context;
  assert.deepEqual([tagged.truncated, tagged.items[0].tags.length, tagged.items[0].tags[0]], [true, 20, '빛'.repeat(24)]);
});

test('#2709 Q08·Q22: 현재 순간과 대기 영상 구분, 실패·로딩·빈 목록 구분', async () => {
  const { buildScreen } = await screenModule();
  const shot = explore([momentCard('앵콜', 1, { tags: ['환희'], selected: true, url: '영상 주소' }), momentCard('퇴장', 2, { visible: false })], 'moments');
  const wire = buildScreen(shot);
  assert.deepEqual(wire.screen_context.items, [{ type: 'moment', id: 'm1', title: '앵콜', tags: ['환희'] }]);
  assert.doesNotMatch(JSON.stringify(wire), /퇴장|영상 주소/);
  for (const state of [{ loading: true }, { failed: true }, null]) {
    assert.equal(buildScreen(state && { ...shot, ...state }).screen_context, undefined);
  }
  assert.deepEqual(buildScreen(explore([])).screen_context.items, []);
});

test('#2709 Q09: 내 서재 비공개·타인 비공개·제목과 태그 속 주소·메모·계정 제외', async () => {
  const { buildScreen } = await screenModule();
  const cards = [
    { type: 'tree', treeId: 'my-open', title: '달빛', tags: ['봄', 'a.invalid/path', '@user', '봄'], note: '메모', comments: ['댓글'] },
    { type: 'tree', treeId: 'my-private', title: '숨은별', count: 999, tags: ['비밀'], selected: true },
    treeCard('타인', 2, { visibility: 'private' }), treeCard('제목 https://a.invalid/길', 3), treeCard('이름 user@example.invalid', 4),
    treeCard('', 5, { memo: '메모' }), treeCard('공유 /t/' + share(2), 6)
  ];
  const wire = buildScreen({ screen: 'shelf', cards }, new Map([['my-open', share(1)]]));
  assert.deepEqual(wire.screen_context, { screen: 'shelf', filters: [], total: 1, truncated: false, items: [{ type: 'tree', id: 't1', title: '달빛', tags: ['봄'] }] });
  assert.doesNotMatch(JSON.stringify(wire), /숨은별|비밀|999|타인|메모|댓글|invalid|my-private|@user/);
});

test('#2709 트리·Q15 보드·책·Q17 지도·순간 자세히: 펼친 항목, 선택, 좌표 제외', async () => {
  const { buildScreen } = await screenModule();
  const a = momentCard('노을'), b = momentCard('새벽', 2, { selected: true });
  const hidden = momentCard('중간', 3, { visible: false });
  for (const [screen, cards, expected] of [
    ['tree', [treeCard('하늘'), a, hidden], ['하늘', '노을']], ['board', [a, b], ['노을', '새벽']],
    ['book', [a, hidden], ['노을']], ['map', [momentCard('출발', 1, { lat: 33 }), hidden, momentCard('도착', 2)], ['출발', '도착']],
    ['moment', [b], ['새벽']]
  ]) {
    const { screen_context: context } = buildScreen({ screen, cards });
    assert.equal(context.screen, screen);
    assert.deepEqual(context.items.map((c) => c.title), expected);
    assert.doesNotMatch(JSON.stringify(context), /lat|중간|public-test|moment-/);
    if (cards.includes(b)) assert.equal(context.items.find((c) => c.id === context.selected_id).title, '새벽');
  }
});

async function relay(screenContextEnabled, readPublicTree, body, loadTrees = null) {
  const { createAiAssistHandler, ASSIST_ASK_PATH, ASSIST_STATUS_PATH } = await import('../server/ai-assist.js');
  const productId = 'lovetree-4-0', subjectId = 'trial-visitor';
  const requests = [];
  const handler = createAiAssistHandler({
    enabled: true, productId, screenContextEnabled, readPublicTree, loadTrees,
    askGenericUrl: 'https://generic.test', askGenericKey: 'fixture',
    authenticate: async () => ({ productId, subjectId }), unlimited: { userTier: async () => 'plus' },
    fetchImpl: async (_, init) => {
      requests.push(JSON.parse(init.body));
      return new Response('event: complete\ndata: {"status":"ok"}\n\n', { headers: { 'content-type': 'text/event-stream' } });
    }
  });
  const status = await handler({ method: 'GET', path: ASSIST_STATUS_PATH });
  assert.equal(status.body.screenContextEnabled === true, screenContextEnabled === true);
  const result = await handler({ method: 'POST', path: ASSIST_ASK_PATH, body: JSON.stringify(body) });
  assert.equal(result.status, 200);
  await new Response(result.stream).text();
  assert.equal(requests.length, 1);
  // #2880: 일반 창구 대화 요청은 system·messages 로 나뉜다 — 모델 문맥(messages[0].content)을 펴서 돌려준다.
  return { ...JSON.parse(requests[0].messages[0].content), _body: requests[0] };
}

test('#2709 기본 꺼짐: 상태와 옛 요청 동일, 새 칸·임의 profile 무시', async () => {
  const body = { question: '알려 줘', item: { type: 'selection', id: 'x', title: '범위', text: '선택한 글' }, history: [{ role: 'user', content: '안녕' }] };
  const old = await relay(undefined, null, body);
  const disabled = await relay(false, assert.fail, { ...body, screen_context: { screen: 'home' }, profile: '위조' });
  assert.deepEqual(disabled, old);
  assert.deepEqual(disabled.item, body.item);
  assert.deepEqual(disabled.history, body.history);
  assert.deepEqual(Object.keys(old).filter(k => k !== '_body').sort(), ['history', 'item', 'mode', 'question']);
  assert.deepEqual(Object.keys(old._body).sort(), ['first_content_ms', 'messages', 'reasoning_effort', 'stream', 'system', 'user_hash', 'user_tier']);
});

test('#2709 서버: 철회·차단·조작된 공개 주장, 옛 item·history, 표지 개수와 별칭 재검증', async () => {
  const seen = [];
  const read = async (shareId, viewer) => {
    seen.push([shareId, viewer]);
    if (shareId !== share(1)) return null;
    return { tree: { title: '달빛', moments: [{ id: 'one', emotion: '설렘', note: '메모' }] } };
  };
  const body = {
    question: '무엇이 보여?', profile: '조작', item: { type: 'board', title: '숨은별', text: '메모' },
    history: [{ role: 'user', content: '비밀' }, { role: 'assistant', content: '숨은별' }],
    screen_context: { screen: 'explore', view: 'trees.tree', total: 567, truncated: false, selected_id: 't2', filters: ['검색 원문'], items: [
      { type: 'tree', id: 't1', title: '달빛', tags: ['설렘', '메모'], count: 777, note: '메모' },
      { type: 'tree', id: 't2', title: '숨은별', public: true, tags: ['비밀'] }
    ] }, screen_refs: [1, 2].map(i => ({ type: 'tree', id: `t${i}`, shareId: share(i), public: true }))
  };
  const result = await relay(true, read, body);
  assert.match(result._body.system, /화면 자료\(screen_context\)/, '화면 문맥 지시문');
  assert.equal(result.mode, 'ask');
  assert.deepEqual(seen, [1, 2].map(i => [share(i), 'trial-visitor']));
  assert.deepEqual(result.screen_context, { screen: 'explore', view: 'trees.tree', total: 1, filters: [], truncated: false, items: [
    { type: 'tree', id: 't1', title: '달빛', tags: ['설렘'], count: 1 }
  ] });
  const modelContext = { ...result };
  delete modelContext._body;
  assert.doesNotMatch(JSON.stringify(modelContext), /public-test|trial-visitor|메모|숨은별|비밀|screen_refs|selected_id|조작|검색 원문/);
  const failed = await relay(true, async () => { throw new Error('조회 실패'); }, body);
  assert.equal(failed.screen_context, undefined);
  assert.deepEqual(failed.history, []);
});

test('#2709 UTF-8: 두 구간에서 선택 카드·자르기 전 수 보존, 기본 요청부터 넘치면 보내지 않음', async () => {
  const { buildScreen, fitAsk } = await screenModule();
  const tags = Array.from({ length: 20 }, (_, i) => String(i) + '빛'.repeat(22));
  const cards = Array.from({ length: 40 }, (_, i) => momentCard('🌸'.repeat(80), i, { tags, selected: i === 39 }));
  const wire = buildScreen({ screen: 'board', cards });
  const question = '보이는 카드는?';
  const history = Array.from({ length: 10 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: '가'.repeat(1000) }));
  const body = fitAsk({ question, history, ...wire });
  const tree = { moments: cards.map(c => ({ id: c.momentId, title: c.title, keywords: tags })) };
  const result = await relay(true, async () => ({ tree }), body);
  for (const request of [body, result]) {
    assert.ok(Buffer.byteLength(JSON.stringify(request)) <= 65536);
    const context = request.screen_context;
    assert.equal(context.total, 40);
    assert.ok(context.truncated && context.items.length < 30);
    assert.equal(context.selected_id, context.items.at(-1).id);
  }
  assert.equal(fitAsk({ question: '가'.repeat(23000) }), null);
  assert.ok(!('screen_refs' in result));
});

test('#2709 값이 같으면 대화 유지, 계정·방문·화면·탭·선택·필터가 바뀌면 기록과 늦은 답·제안 폐기', async () => {
  const scope = { subject: 'one', shareId: share(1), current: 'track58-pinboard.html', treeId: 'a', screenContextEnabled: true };
  const snapshot = { screen: 'board', cards: [momentCard('새벽')], selection: 'one', tab: 'a', filters: [] };
  const requests = [];
  let release;
  const store = createAssistStore({});
  const engine = createAssistEngine({ store, t, getContext: () => ({ ...scope, readScreen: () => structuredClone(snapshot) }),
    fetchImpl: async (_, init) => {
      requests.push(JSON.parse(init.body));
      const late = requests.at(-1).question === '지연';
      if (late) await new Promise(resolve => { release = resolve; });
      return new Response(`event: delta\ndata: {"delta":"${late ? '늦은 답' : '확인'}"}\n\nevent: complete\ndata: {"status":"ok"${late ? ',"next_action":{"mode":"find","scope":"tree"}' : ''}}\n\n`);
    } });
  const ask = (q) => engine.ask(q, { type: 'board', id: 'board', title: '숨은별', text: '메모' });
  await ask('하나');
  await ask('둘');
  assert.equal(requests.at(-1).history.length, 2);
  assert.doesNotMatch(JSON.stringify(requests), /숨은별|메모/);
  for (const [target, field, value] of [[scope, 'subject', 'two'], [scope, 'shareId', share(2)], [scope, 'current', 'track59-sketchbook.html'],
    [snapshot, 'tab', 'b'], [snapshot, 'selection', 'two'], [snapshot, 'filters', ['popular']]]) {
    const pending = ask('지연');
    await tick();
    target[field] = value;
    release();
    assert.equal((await pending).status, 'cancelled', field);
    await ask('다시');
    assert.deepEqual(requests.at(-1).history, [], field);
    assert.ok(!store.list().some(m => m.kind === 'next-action' || m.text === '늦은 답'));
  }
});

test('#2709 서명한 문답만 이어지고 기록 변조·공개 철회·다른 사용자·옛 첨부는 넘어가지 않는다', async () => {
  const { createAiAssistHandler, ASSIST_ASK_PATH } = await import('../server/ai-assist.js');
  const { streamAiAssist } = await import('../public/v41/ai-assist.mjs');
  const { buildScreen } = await screenModule();
  const sent = [];
  let subjectId = 'viewer1', open = true;
  const productId = 'lovetree-4-0';
  const handler = createAiAssistHandler({ productId, authenticate: async () => ({ productId, subjectId }),
    enabled: true, screenContextEnabled: true, askGenericUrl: 'https://generic.test', askGenericKey: 'fixture',
    readPublicTree: async () => open ? { tree: { title: '달빛', moments: [{ id: 'moment-1', title: '새벽' }] } } : null,
    fetchImpl: async (_, init) => {
      sent.push(JSON.parse(init.body));
      const bytes = new TextEncoder().encode('event: delta\ndata: {"delta":"달빛"}\n\nevent: complete\ndata: {"status":"ok"}\n\n');
      return new Response(new ReadableStream({ start(c) {
        c.enqueue(bytes.slice(0, 31));
        c.enqueue(bytes.slice(31));
        c.close();
      } }), { headers: { 'content-type': 'text/event-stream' } });
    } });
  const inner = () => JSON.parse(sent.at(-1).messages[0].content);
  const post = async (_, init) => {
    const result = await handler({ method: 'POST', path: ASSIST_ASK_PATH, body: init.body });
    return new Response(result.stream, { status: result.status });
  };
  const wire = buildScreen({ screen: 'board', cards: [momentCard('새벽', 1, { selected: true })] });
  const ask = payload => streamAiAssist({ ask: true, payload: { ...wire, item: { type: 'moment', id: 'moment-1', title: '댓글' }, ...payload } }, post);
  const question = '제목은?';
  const result = await ask({ question });
  assert.equal(result.text, '달빛');
  const history = [{ role: 'user', content: question }, { role: 'assistant', content: '달빛' }];
  const next = { question: '다시', history, history_proof: result.historyProof };
  await ask(next);
  assert.deepEqual(inner().history, history);
  assert.deepEqual(inner().item, { type: 'moment', id: 'm1', title: '새벽', text: '' });
  await ask({ ...next, history: [history[0], { role: 'assistant', content: '댓글' }] });
  assert.deepEqual(inner().history, []);
  subjectId = 'viewer2';
  await ask(next);
  assert.deepEqual(inner().history, []);
  subjectId = 'viewer1';
  open = false;
  await ask(next);
  assert.deepEqual(inner().history, []);
  assert.doesNotMatch(JSON.stringify(sent), /history_proof|public-test|moment-1|댓글/);
  assert.doesNotMatch(JSON.stringify(sent.at(-1)), /달빛|새벽/);
});

test('#2709 둘러보기 내 순간도 공개 목록에 없는 공유 주소는 무시한다', async () => {
  const { buildScreen } = await screenModule();
  const wire = buildScreen({ ...explore([momentCard('비공개', 1)], 'moments'), needsShares: true }, new Map());
  assert.deepEqual(wire.screen_context.items, []);
  assert.equal(wire.screen_context.total, 0);
});

test('#2709 빈 참조나 제목 위조로 임의 자료를 만들 수 없다. Q06의 원본 수는 서버도 다시 센다', async () => {
  const { buildScreen } = await screenModule();
  const cards = Array.from({ length: 31 }, (_, i) => treeCard(i ? '나무' : '🌸'.repeat(81), i));
  const wire = buildScreen(explore(cards));
  const read = async id => ({ tree: { title: cards.find(c => c.shareId === id).title, moments: [{ id: 'one' }] } });
  const { screen_context: ctx } = await relay(true, read, { ...wire, question: '전부야?' });
  assert.deepEqual([ctx.items.length, ctx.total, ctx.truncated, Array.from(ctx.items[0].title).length], [30, 31, true, 80]);
  const bad = buildScreen(explore([treeCard('임의 제목')]));
  const { screen_context: empty } = await relay(true, read, { ...bad, question: '공개야?' });
  assert.equal(empty.total, 0);
  assert.deepEqual(empty.items, []);
  assert.equal((await relay(true, read, { ...bad, screen_refs: [], question: '공개야?' })).screen_context, undefined);
});

test('#2709 B14 400: 등급 호환 전후로 원인 칸만 남기며 값·본문은 기록하거나 돌려주지 않는다', async () => {
  const { createAiAssistHandler, ASSIST_ASK_PATH } = await import('../server/ai-assist.js');
  const productId = 'lovetree-4-0';
  for (const mode of ['plain', 'tier', 'retry']) {
    const logs = [], sent = [];
    const handler = createAiAssistHandler({ enabled: true, productId, askGenericUrl: 'https://generic.test', askGenericKey: 'fixture',
      authenticate: async () => ({ productId, subjectId: 'new-member' }), log: row => logs.push(row),
      unlimited: mode === 'plain' ? null : { userTier: async () => 'free' },
      fetchImpl: async (_, { body }) => {
        sent.push(JSON.parse(body));
        const details = mode === 'retry' && sent.length === 1 ? [{ field: 'user_tier', reason: 'unknown_field' }] : [
          { field: 'item.title', reason: 'invalid_value', value: '제목 원문', message: '사적인 글' },
          { field: 'history[1].content', reason: 'too_long', value: '질문 원문' },
          { field: '위험한 값', reason: '본문' }
        ];
        return Response.json({ error: { code: 'lovetree_request_invalid', message: '사적인 글', details } }, { status: 400 });
      } });
    const result = await handler({ path: ASSIST_ASK_PATH, method: 'POST', body: JSON.stringify({
      question: '질문 원문', item: { type: 'tree', id: 'tree', title: '제목 원문' }
    }) });
    assert.equal(result.status, 400);
    assert.equal(result.body.error.code, 'assist_bad_request');
    assert.deepEqual(logs, [{ field: 'item.title', reason: 'invalid_value' }, { field: 'history[1].content', reason: 'too_long' }]);
    assert.doesNotMatch(JSON.stringify(result.body), /item.title|원문|사적인 글|details|invalid_value/);
    assert.equal(sent.length, mode === 'retry' ? 2 : 1);
    if (mode === 'retry') assert.equal('user_tier' in sent[1], false);
  }
});

test('#2731 순간 0개: 화면 문맥 스위치와 무관하게 item 없이 질문 전송', async () => {
  const sent = [], ctx = { subject: 'viewer', hasMoments: false, owned: true, screenContextEnabled: false,
    readScreen: () => ({ screen: 'settings', cards: [{ code: 'account', type: 'section', title: '계정·개인정보', selected: true }] }) };
  const engine = createAssistEngine({ store: createAssistStore({}), t, getContext: () => ctx,
    fetchImpl: async (_, init) => {
      sent.push(JSON.parse(init.body));
      return new Response('event: delta\ndata: {"delta":"확인"}\n\nevent: complete\ndata: {"status":"ok"}\n\n');
    } });
  assert.equal((await engine.ask('질문')).status, 'ok');
  assert.equal(sent.length, 1);
  assert.equal('item' in sent[0], false);
  assert.equal('item' in await relay(false, null, sent[0], async () => [{ moments: [] }]), false);
  ctx.screenContextEnabled = true;
  assert.equal((await engine.ask('질문')).status, 'ok');
  assert.equal(sent.length, 2);
  assert.equal('item' in sent[1], false);
  const result = await relay(true, null, sent[1]);
  assert.equal('item' in result, false);
  assert.equal(result.screen_context.items[0].title, '계정·개인정보');
  assert.match(result._body.system, /화면 자료\(screen_context\)/, '화면 문맥 지시문');
  assert.equal('item' in await relay(true, null, { question: '질문', item: { title: '   ' } }), false);
});

test('#2709 기존 공개 조회를 거쳐 내 비공개·다른 사람 비공개·숨김·차단·취소·삭제된 공유를 걸러 낸다', async () => {
  const { createSocialAccess } = await import('../server/social-access.js');
  const { buildScreen } = await screenModule();
  const owners = ['trial-visitor', 'other', 'hidden', 'blocked', 'revoked', 'deleted'];
  const access = createSocialAccess({ productId: 'lovetree-4-0',
    shareRepo: { load: async ({ shareId }) => {
      const subjectId = owners[Number(shareId.slice(-1))];
      return { shareId, subjectId, treeId: 'tree', status: subjectId === 'revoked' ? 'revoked' : 'active' };
    } },
    visibilityRepo: { get: async ({ subjectId }) => ({ visibility: owners.indexOf(subjectId) < 2 ? 'private' : 'public' }) },
    communityRepo: {
      isHiddenShare: async ({ subjectId }) => subjectId === 'hidden',
      isBlocked: async ({ blockerSubjectId, blockedSubjectId }) => blockerSubjectId === 'trial-visitor' && blockedSubjectId === 'blocked'
    },
    workspaceRepo: { load: async () => null }
  });
  const reads = [];
  const wire = buildScreen(explore(owners.map((_, i) => treeCard('드러나면 안 되는 제목', i, { count: 888, public: true }))));
  const result = await relay(true, async (id, viewer) => {
    try { return await access.publicTree(id, viewer); }
    catch (error) { reads.push(error.status); throw error; }
  }, { question: '여기에는?', ...wire });
  // #3135: 차단한 사이의 공유 읽기는 404 share_unviewable 하나로 막는다(옛 403 community_blocked).
  assert.deepEqual(reads.sort(), [403, 403, 404, 404, 404, 410]);
  assert.deepEqual(result.screen_context.items, []);
  assert.equal(result.screen_context.total, 0);
  assert.equal(result.screen_context.truncated, false);
  assert.doesNotMatch(JSON.stringify(result.screen_context), /드러나면|888/);
});

test('#2709 옛 요청: 공백인 필수 칸은 빈 제목으로 전송하지 않는다', async () => {
  const body = { question: '도와줘', item: { type: '', id: ' ', title: '\n  ' } };
  assert.deepEqual((await relay(false, null, body)).item, { type: 'screen', id: 'assistant', title: 'LoveTree', text: '' });
  assert.equal('item' in await relay(true, null, body), false);
});

test('#2709 명시적 대상: 구형 요청에 이미 담긴 유효한 도움말은 순간 없이도 유지한다', async () => {
  const sent = [];
  const engine = createAssistEngine({ store: createAssistStore({}), t,
    getContext: () => ({ subject: 'viewer', hasMoments: false, screenContextEnabled: false }),
    fetchImpl: async (_, init) => {
      sent.push(JSON.parse(init.body));
      return new Response('event: delta\ndata: {"delta":"확인"}\n\nevent: complete\ndata: {"status":"ok"}\n\n');
    } });
  const item = { type: 'help', id: 'settings', title: '설정', text: '사용법' };
  assert.equal((await engine.ask('알려주세요', { ...item, title: '  ' })).status, 'ok');
  assert.equal(sent.length, 1);
  assert.equal((await engine.ask('알려주세요', item)).status, 'ok');
  assert.deepEqual(sent, [
    { question: '알려주세요', item: { ...item, title: '  ' }, history: [] },
    { question: '알려주세요', item, history: [{ role: 'user', content: '알려주세요' }, { role: 'assistant', content: '확인' }] }
  ]);
});

test('#2709 잘못된 화면 이름을 문자열로 간주하지 않는다', async () => {
  const body = { question: '목록', screen_context: { screen: ['shelf'], items: [] }, screen_refs: [] };
  const sent = await relay(true, assert.fail, body);
  assert.equal('screen_context' in sent, false);
});

test('#2709 전송 시점: 공개 확인 중 스크롤해도 다른 표지로 바꾸지 않는다', async () => {
  const { askConversation } = await import('../public/v41/assist/ask-conversation.mjs');
  let index = 0;
  const ctx = { screenContextEnabled: true,
    readScreen: () => ({ screen: 'shelf', needsShares: true, cards: [
      { type: 'tree', treeId: String(index), title: ['첫 표지', '나중 표지'][index] }
    ] }),
    publicShares: async () => {
      index = 1;
      return new Map([['0', share(1)], ['1', share(2)]]);
    } };
  const turn = askConversation(() => ctx).start(ctx, null, '어떤 책이 보여요?');
  const wire = await turn.request();
  assert.deepEqual(wire.screen_context.items.map(item => item.title), ['첫 표지']);
  assert.deepEqual(wire.screen_refs.map(ref => ref.shareId), [share(1)]);
});

// #2957: 말로 찾기 카드 이름표는 i18n 한 곳의 이름을 쓰고, [이름] · 길이 · 채널로 잇는다(ko·en).
test('#2957 말로 찾기 카드 이름표: i18n ko·en 이름과 길이·채널', () => {
  const tEn = (key, vars = {}) => String(en[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => vars[name]);
  assert.equal(findResultSubText({ kind: 'stage', durationSeconds: 212, channel: '무대 채널' }, t), ko['assist.find.kindStage'] + ' · 3:32 · 무대 채널');
  assert.equal(findResultSubText({ kind: 'fancam', durationSeconds: 185, channel: 'FAN CAM' }, tEn), 'Fancam · 3:05 · FAN CAM');
  assert.equal(findResultSubText({ kind: 'shorts', durationSeconds: 42, channel: '쇼츠 채널' }, t), '쇼츠 · 0:42 · 쇼츠 채널');
  assert.equal(findResultSubText({ kind: 'clip', durationSeconds: 95, channel: '공식' }, tEn), 'Clip · 1:35 · 공식');
  assert.equal(findResultKindLabel({ kind: 'other' }, t), '', '모르는 종류는 이름 없음');
  assert.equal(findResultDuration(null), '', '길이를 모르면 비움');
  assert.equal(findResultSubText({ channel: '채널' }, t), '채널', '표시와 길이가 없으면 채널만');
});
