import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeMapLayout, editMapLayout, createTree, editTree, addMoment, editMoment, parentCandidates, reparentMoment, removeMoment, validateState, validateMomentInput, suggestMomentTitle, importTrees, treeLayout, pathTo, stemGroups, linkMoments, unlinkMoments, relatedMoments, MAX_LINKS, MAX_PATH_MOMENTS, MAX_TREES, MAX_MOMENTS, MOMENT_LIMIT_MESSAGE, safeUrl, newId, moveMoment, createPath, reorderPath, removePathMoment, editTreeBlurbs, TREE_BLURB_LIMITS, appendMemoryNote } from '../src/domain.js';

const input = (title = '첫 목소리') => ({ subject: '윤슬', title, note: '오래 기억하고 싶은 마음', emotion: '설렘', date: '2026-10-27', url: '' });
const stateOf = tree => ({ version: 1, trees: [tree] });
test('local HTTP preview can create records without crypto.randomUUID', () => {
  const provider = { getRandomValues: buffer => crypto.getRandomValues(buffer) };
  const ids = Array.from({ length: 20 }, () => newId(provider));
  assert.equal(new Set(ids).size, 20);
  for (const id of ids) assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
test('quick entry accepts a short note or link and derives a stable title', () => {
  const noteOnly = validateMomentInput({ title: '', note: '  오늘 표정이 오래 남았다  ', emotion: '설렘', date: '2026-11-01', url: '' });
  assert.equal(noteOnly.title, '오늘 표정이 오래 남았다');
  assert.equal(noteOnly.note, '오늘 표정이 오래 남았다');
  const photoOnly = validateMomentInput({ title: '', note: '', emotion: '설렘', date: '2026-11-01', url: 'https://example.com/photo.JPG' });
  assert.equal(photoOnly.title, '사진으로 남긴 순간');
  const linkOnly = validateMomentInput({ title: '', note: '', emotion: '설렘', date: '2026-11-01', url: 'https://www.example.com/watch?id=1' });
  assert.equal(linkOnly.title, 'example.com에서 간직한 순간');
  // #2672: 비메오·틱톡은 제목을 받지 못해도 주소가 아닌 읽을 수 있는 기본 제목을 준다.
  assert.equal(validateMomentInput({ title: '', note: '', emotion: '설렘', date: '2026-11-01', url: 'https://vimeo.com/123456789' }).title, '비메오 영상');
  assert.equal(validateMomentInput({ title: '', note: '', emotion: '설렘', date: '2026-11-01', url: 'https://vm.tiktok.com/ZM8abc/' }).title, '틱톡 영상');
  assert.equal(suggestMomentTitle({ note: '첫 줄 제목\n둘째 줄은 본문' }), '첫 줄 제목');
  assert.throws(() => validateMomentInput({ title: '', note: '', emotion: '설렘', date: '2026-11-01', url: '' }), /하나는 남겨/);
  const tree = createTree({ subject: '윤슬', title: '', note: '짧은 마음', emotion: '설렘', date: '2026-11-01', url: '' });
  assert.equal(validateState(stateOf(tree)).trees[0].moments[0].title, '짧은 마음');
});
test('validated serialization preserves the emotional path', () => {
  const first = createTree(input());
  const connected = addMoment(first, { ...input('함께 부른 노래'), relation: '직접 만나고 싶어서' }, first.moments[0].id);
  const reloaded = validateState(JSON.parse(JSON.stringify(stateOf(connected))));
  assert.equal(reloaded.trees[0].moments[1].parentId, first.moments[0].id);
  assert.equal(reloaded.trees[0].moments[1].relation, '직접 만나고 싶어서');
});
test('#2554 다시 보니 한마디는 새 순간이 아니라 순간 문서 안 덧붙임으로 남는다', () => {
  const tree = createTree(input());
  const id = tree.moments[0].id;
  const appended = appendMemoryNote(tree, id, {text: '  지금 다시 봐도 울컥해요  ', date: '2026-11-16'}, '2026-11-16T12:00:00.000Z');
  assert.equal(appended.moments.length, 1, '새 순간을 만들지 않는다');
  assert.deepEqual(appended.moments[0].memoryNotes, [{date: '2026-11-16', text: '지금 다시 봐도 울컥해요'}]);
  const saved = validateState(JSON.parse(JSON.stringify(stateOf(appended)))).trees[0].moments[0];
  assert.deepEqual(saved.memoryNotes, [{date: '2026-11-16', text: '지금 다시 봐도 울컥해요'}], '상태 저장 검사를 지나도 덧붙임이 남는다');
  const edited = validateState(stateOf(editMoment(appended, id, {...input('새 제목'), note: '새 마음 한마디'}))).trees[0].moments[0];
  assert.deepEqual(edited.memoryNotes, saved.memoryNotes, '순간을 고쳐도 덧붙임은 지워지지 않는다');
  assert.throws(() => appendMemoryNote(tree, id, {text: ' ', date: '2026-11-16'}), /다시 남긴 마음/);
  assert.throws(() => appendMemoryNote(tree, id, {text: '날짜가 틀린 글', date: '2026-02-31'}), /다시 남긴 마음/);
});
test('#638: 자세한 추가에서 적은 제목은 마음 한마디가 있어도 그대로 저장된다', () => {
  // 저장 경로 전체(입력 검사 → 순간 담기 → 상태 저장 검사)를 돌린다 — 클라이언트 apply('add')가 밟는 순서.
  const tree = createTree({ subject: '윤슬', title: '첫 순간', note: '', emotion: '설렘', date: '2026-11-01', url: '' });
  const grown = addMoment(tree, { title: '우리의 첫 콘서트', note: '설레는 마음 한마디', emotion: '설렘', date: '2026-11-15', url: '' }, tree.moments[0].id);
  const saved = validateState(stateOf(grown)).trees[0].moments.at(-1);
  assert.equal(saved.title, '우리의 첫 콘서트', '적은 제목이 저장값에 남는다');
  assert.equal(saved.note, '설레는 마음 한마디');
  // 다시 저장(수정·상태 전체 PUT)해도 제목은 마음 한마디로 바뀌지 않는다.
  const again = validateState(stateOf(editMoment(grown, saved.id, { title: '다시 적은 제목', note: '설레는 마음 한마디', emotion: '설렘', date: '2026-11-15', url: '' })));
  assert.equal(again.trees[0].moments.find(m => m.id === saved.id).title, '다시 적은 제목');
  // 제목을 비우면(사용자가 제목 칸을 쓰지 않았을 때) 마음 한마디 첫 줄이 자동 제목이 된다(기존 규칙).
  const auto = addMoment(tree, { title: '', note: '마음으로 남긴 순간', emotion: '설렘', date: '2026-11-15', url: '' }, tree.moments[0].id);
  assert.equal(validateState(stateOf(auto)).trees[0].moments.at(-1).title, '마음으로 남긴 순간');
});
test('invalid parent and non-web URLs cannot be saved', () => {
  const tree = createTree(input());
  assert.throws(() => addMoment(tree, input(), 'missing'));
  for (const url of ['javascript:alert(1)', 'data:text/html,bad', 'file:///secret/private', 'https://name:secret@example.com']) assert.throws(() => safeUrl(url));
  assert.equal(safeUrl('https://youtu.be/abc?t=32'), 'https://youtu.be/abc?t=32');
});
test('import rejects duplicate IDs, cycles and disconnected references', () => {
  const root = createTree(input());
  const branch = addMoment(root, input('두 번째'), root.moments[0].id);
  const tree = addMoment(branch, input('세 번째'), branch.moments[1].id);
  const cycle = structuredClone(tree);
  cycle.moments[1].parentId = cycle.moments[2].id;
  assert.throws(() => validateState(stateOf(cycle)), /원을/);
  const duplicate = structuredClone(tree);
  duplicate.moments[1].id = duplicate.moments[0].id;
  assert.throws(() => validateState(stateOf(duplicate)));
  const missing = structuredClone(tree);
  missing.moments[2].parentId = 'missing';
  assert.throws(() => validateState(stateOf(missing)), /없어요/);
  const invalidDate = structuredClone(tree);
  invalidDate.moments[0].date = '2026-02-31';
  assert.throws(() => validateState(stateOf(invalidDate)), /날짜/);
});
test('import rejects malformed entries in an untrusted file', () => {
  for (const broken of [null, 5, 'text']) assert.throws(() => validateState({ version: 1, trees: [broken] }), /트리 데이터/);
  const tree = createTree(input());
  assert.throws(() => validateState({ version: 1, trees: [{ ...tree, moments: [null] }] }), /순간 데이터/);
  assert.throws(() => validateState({ version: 1, trees: [{ ...tree, moments: [tree.moments[0], null] }] }), /순간 데이터/);
});
test('deleting the root promotes its first child and retains every other moment', () => {
  const first = createTree(input());
  const second = addMoment(first, input('A'), first.moments[0].id);
  const branched = addMoment(second, input('B'), first.moments[0].id);
  const result = removeMoment(branched, first.moments[0].id);
  assert.equal(result.moments.length, 2);
  assert.equal(result.moments[0].parentId, null);
  assert.equal(result.moments[1].parentId, result.moments[0].id);
  validateState(stateOf(result));
  assert.throws(() => removeMoment(first, first.moments[0].id), /마지막/);
});
test('deleting an intermediate moment preserves descendants and clears obsolete relation', () => {
  let tree = createTree(input());
  const rootId = tree.moments[0].id;
  tree = addMoment(tree, input('B'), rootId);
  const middleId = tree.moments[1].id;
  tree = addMoment(tree, { ...input('C'), relation: 'B의 다음 무대' }, middleId);
  tree = removeMoment(tree, middleId);
  assert.equal(tree.moments[1].parentId, rootId);
  assert.equal(tree.moments[1].relation, '');
  validateState(stateOf(tree));
});
test('editing content preserves identity and parent, without mutating original tree', () => {
  const tree = createTree(input());
  const changed = editMoment(tree, tree.moments[0].id, input('새 제목'));
  assert.equal(changed.moments[0].id, tree.moments[0].id);
  assert.equal(changed.moments[0].parentId, null);
  assert.equal(tree.moments[0].title, '첫 목소리');
});
test('editing a connected moment keeps its parent and reason, and ignores a non-text reason', () => {
  const tree = createTree(input());
  const connected = addMoment(tree, { ...input('이어진 순간'), relation: '그날의 이유' }, tree.moments[0].id);
  const kept = editMoment(connected, connected.moments[1].id, { ...input('고친 제목'), relation: ' 고친 이유 ' });
  assert.equal(kept.moments[1].parentId, tree.moments[0].id);
  assert.equal(kept.moments[1].relation, '고친 이유');
  validateState(stateOf(kept));
  const coerced = editMoment(connected, connected.moments[1].id, { ...input('숫자 이유'), relation: 5 });
  assert.equal(coerced.moments[1].relation, '');
});
test('editing a moment to another link address drops the stale cached media metadata', () => {
  const tree = createTree({ ...input(), url: 'https://youtu.be/dQw4w9WgXcQ', mediaMetadata: { title: '무대 영상', channel: '윤슬 채널', source: 'youtu.be' } });
  const moved = editMoment(tree, tree.moments[0].id, { ...input('다른 영상'), url: 'https://www.youtube.com/watch?v=aaaaaaaaaaa' });
  assert.equal(Object.prototype.hasOwnProperty.call(moved.moments[0], 'mediaMetadata'), false);
  validateState(stateOf(moved));
  const same = editMoment(tree, tree.moments[0].id, { ...input('같은 영상'), url: tree.moments[0].url });
  assert.deepEqual(same.moments[0].mediaMetadata, { title: '무대 영상', channel: '윤슬 채널', source: 'youtu.be' });
});
test('import creates fresh identities and never overwrites existing trees', () => {
  const first = createTree(input());
  const source = addMoment(first, input('두 번째'), first.moments[0].id);
  const merged = importTrees(stateOf(source), stateOf(source));
  assert.equal(merged.trees.length, 2);
  assert.notEqual(merged.trees[0].id, merged.trees[1].id);
  assert.notEqual(merged.trees[0].moments[0].id, merged.trees[1].moments[0].id);
  assert.equal(merged.trees[1].moments[1].parentId, merged.trees[1].moments[0].id);
  validateState(merged);
});
test('emotions outside the app list survive import and export unchanged', () => {
  const base = createTree(input());
  const imported = { version: 1, trees: [{ ...base, moments: [{ ...base.moments[0], emotion: '행복' }] }] };
  assert.equal(validateState(imported).trees[0].moments[0].emotion, '행복');
  const merged = importTrees({ version: 1, trees: [] }, imported);
  assert.equal(merged.trees[0].moments[0].emotion, '행복');
  assert.equal(JSON.parse(JSON.stringify(merged)).trees[0].moments[0].emotion, '행복');
  const withEmotion = emotion => validateState({ version: 1, trees: [{ ...base, moments: [{ ...base.moments[0], emotion }] }] }).trees[0].moments[0].emotion;
  // #3209: 고르지 않은 느낌은 빈 값으로 남긴다. 저장할 때 설렘으로 채우지 않는다.
  for (const empty of ['  ', '', undefined, '가'.repeat(30)]) assert.equal(withEmotion(empty), '');
});
test('stems split the story by the branches that leave the start, in date order', () => {
  let tree = createTree(input());
  const root = tree.moments[0].id;
  tree = addMoment(tree, { ...input('가을의 무대'), date: '2026-10-01' }, root);
  const left = tree.moments[1].id;
  tree = addMoment(tree, { ...input('가을의 인터뷰'), date: '2026-10-05' }, left);
  tree = addMoment(tree, { ...input('봄의 무대'), date: '2026-09-20' }, root);
  const groups = stemGroups(tree);
  assert.equal(groups.length, 3);
  assert.equal(groups[0].root, true);
  assert.deepEqual(groups[0].moments.map(m => m.id), [root]);
  assert.deepEqual(groups.slice(1).map(g => g.title), ['봄의 무대', '가을의 무대']);
  const autumn = groups.find(g => g.title === '가을의 무대');
  assert.deepEqual(autumn.moments.map(m => m.title), ['가을의 무대', '가을의 인터뷰']);
  assert.equal(stemGroups(createTree(input())).length, 1);
});
test('the route to a moment is the single parent chain from the start', () => {
  let tree = createTree(input());
  const root = tree.moments[0].id;
  tree = addMoment(tree, input('둘'), root);
  const second = tree.moments[1].id;
  tree = addMoment(tree, input('셋'), second);
  const third = tree.moments[2].id;
  tree = addMoment(tree, input('옆가지'), root);
  assert.deepEqual(pathTo(tree, third).map(m => m.id), [root, second, third]);
  assert.deepEqual(pathTo(tree, tree.moments[3].id).map(m => m.title), ['첫 목소리', '옆가지']);
  assert.deepEqual(pathTo(tree, root).map(m => m.id), [root]);
  assert.deepEqual(pathTo(tree, 'missing'), []);
  assert.deepEqual(pathTo(tree, tree.moments[2]).map(m => m.id), [root, second, third]);
  assert.deepEqual(pathTo(removeMoment(tree, second), third).map(m => m.id), [root, third]);
});
test('related moments link both sides without changing the parent route', () => {
  let tree = createTree(input());
  const root = tree.moments[0].id;
  tree = addMoment(tree, input('가을의 무대'), root);
  const left = tree.moments[1].id;
  tree = addMoment(tree, input('겨울의 인터뷰'), root);
  const right = tree.moments[2].id;
  const linked = linkMoments(tree, left, right);
  assert.deepEqual(linked.moments.find(m => m.id === left).links, [right]);
  assert.deepEqual(linked.moments.find(m => m.id === right).links, [left]);
  assert.equal(linked.moments.find(m => m.id === right).parentId, root);
  assert.deepEqual(pathTo(linked, right).map(m => m.id), [root, right]);
  assert.deepEqual(relatedMoments(linked, left).map(m => m.id), [right]);
  assert.deepEqual(relatedMoments(linked, right).map(m => m.id), [left]);
  assert.equal(linkMoments(linked, left, right), linked);
  assert.deepEqual(unlinkMoments(linked, left, right).moments.filter(m => m.links.length), []);
  assert.throws(() => linkMoments(tree, left, left), /같은 순간/);
  assert.throws(() => linkMoments(tree, left, 'missing'), /찾을 수 없어요/);
  let crowded = tree;
  for (let i = 0; i < MAX_LINKS; i++) {
    crowded = addMoment(crowded, input(`동료 ${i}`), root);
    crowded = linkMoments(crowded, left, crowded.moments.at(-1).id);
  }
  const extra = addMoment(crowded, input('한 명 더'), root);
  assert.throws(() => linkMoments(extra, left, extra.moments.at(-1).id), new RegExp(`${MAX_LINKS}개`));
});
test('deleting or importing a moment keeps related links consistent', () => {
  let tree = createTree(input());
  const root = tree.moments[0].id;
  tree = addMoment(tree, input('봄의 무대'), root);
  const left = tree.moments[1].id;
  tree = addMoment(tree, input('여름의 인터뷰'), root);
  const right = tree.moments[2].id;
  const linked = linkMoments(tree, left, right);
  validateState(stateOf(linked));
  const afterDelete = removeMoment(linked, right);
  assert.deepEqual(afterDelete.moments.find(m => m.id === left).links, []);
  validateState(stateOf(afterDelete));
  const merged = importTrees({ version: 1, trees: [] }, stateOf(linked));
  const copy = merged.trees[0];
  const copiedLeft = copy.moments.find(m => m.title === '봄의 무대'), copiedRight = copy.moments.find(m => m.title === '여름의 인터뷰');
  assert.deepEqual(relatedMoments(copy, copiedLeft.id).map(m => m.id), [copiedRight.id]);
  assert.throws(() => validateState(stateOf({ ...linked, moments: linked.moments.map(m => m.id === left ? { ...m, links: ['missing'] } : m) })), /파일에 없어요/);
  assert.throws(() => validateState(stateOf({ ...linked, moments: linked.moments.map(m => m.id === left ? { ...m, links: [left] } : m) })), /관련 순간/);
  assert.throws(() => validateState(stateOf({ ...linked, moments: linked.moments.map(m => m.id === left ? { ...m, links: 'nope' } : m) })), /관련 순간/);
});
test('older records without related links stay valid', () => {
  const tree = createTree(input());
  const stripped = { ...tree, moments: tree.moments.map(({ links, ...rest }) => rest) };
  const loaded = validateState(stateOf(stripped));
  assert.deepEqual(loaded.trees[0].moments[0].links, []);
  assert.deepEqual(JSON.parse(JSON.stringify(loaded)).trees[0].moments[0].links, []);
});
test('branched tree layout places every child after its parent', () => {
  let tree = createTree(input());
  tree = addMoment(tree, input('둘'), tree.moments[0].id);
  tree = addMoment(tree, input('셋'), tree.moments[0].id);
  const { positions } = treeLayout(tree);
  assert.equal(positions.size, 3);
  assert.ok(positions.get(tree.moments[1].id).x > positions.get(tree.moments[0].id).x);
  assert.notEqual(positions.get(tree.moments[1].id).y, positions.get(tree.moments[2].id).y);
});

test('tree details and cover preserve identities, normalize old records, and remap imports', () => {
  let tree = createTree(input('root'));
  const rootId = tree.moments[0].id;
  tree = addMoment(tree, input('cover'), rootId);
  const coverId = tree.moments[1].id;
  const beforeIds = tree.moments.map(moment => moment.id);
  const changed = editTree(tree, { title: '새 책 이름', subject: '새 대상', coverMomentId: coverId }, '2026-11-01T12:00:00.000Z');
  assert.equal(changed.title, '새 책 이름');
  assert.equal(changed.subject, '새 대상');
  assert.equal(changed.coverMomentId, coverId);
  assert.deepEqual(changed.moments.map(moment => moment.id), beforeIds);
  assert.equal(changed.moments[1].parentId, rootId);
  assert.equal(tree.coverMomentId, '');
  validateState(stateOf(changed));

  const legacy = structuredClone(tree);
  delete legacy.coverMomentId;
  assert.equal(validateState(stateOf(legacy)).trees[0].coverMomentId, '');
  assert.throws(() => editTree(tree, { title: tree.title, subject: tree.subject, coverMomentId: 'other-tree-moment' }), /표지 순간/);
  assert.equal(removeMoment(changed, coverId).coverMomentId, '');

  const imported = importTrees({ version: 1, trees: [] }, stateOf(changed)).trees[0];
  assert.notEqual(imported.coverMomentId, coverId);
  assert.ok(imported.moments.some(moment => moment.id === imported.coverMomentId && moment.title === 'cover'));
  validateState(stateOf(imported));
});

test('reparent moves one branch without cycles, orphans, or lost related links', () => {
  let tree = createTree(input('root'));
  const rootId = tree.moments[0].id;
  tree = addMoment(tree, input('A'), rootId);
  const aId = tree.moments.at(-1).id;
  tree = addMoment(tree, input('B'), aId);
  const bId = tree.moments.at(-1).id;
  tree = addMoment(tree, input('C'), rootId);
  const cId = tree.moments.at(-1).id;
  tree = linkMoments(tree, aId, cId);

  const candidates = parentCandidates(tree, aId).map(moment => moment.id);
  assert.deepEqual(candidates, [rootId, cId]);
  const moved = reparentMoment(tree, aId, cId, 'C에서 다시 이어져서', '2026-11-01T10:00:00.000Z');
  assert.equal(moved.moments.find(moment => moment.id === aId).parentId, cId);
  assert.equal(moved.moments.find(moment => moment.id === aId).relation, 'C에서 다시 이어져서');
  assert.equal(moved.moments.find(moment => moment.id === bId).parentId, aId);
  assert.ok(moved.moments.find(moment => moment.id === aId).links.includes(cId));
  assert.ok(moved.moments.find(moment => moment.id === cId).links.includes(aId));
  validateState(stateOf(moved));

  assert.throws(() => reparentMoment(moved, rootId, cId), /시작 순간/);
  assert.throws(() => reparentMoment(moved, aId, aId), /자기 자신/);
  assert.throws(() => reparentMoment(moved, aId, bId), /다음 순간/);
  assert.throws(() => reparentMoment(moved, aId, 'other-tree-moment'), /같은 트리/);

  const afterDelete = removeMoment(moved, cId);
  assert.equal(afterDelete.moments.find(moment => moment.id === aId).parentId, rootId);
  validateState(stateOf(afterDelete));
});

// 순간 목록에서의 옮기기(2026-11-17, 대표 결정): moveMoment로 옮겨도 꼬리표(keywords)가 유지되고,
// 이어진 순간(자식)은 원래 트리에 남아 위 순간의 위(할머니)에 다시 붙는다 — 지금 도메인 규칙을 고정한다.
test('옮겨도 태그는 유지되고 이어진 순간 연결은 원래 트리에 남는다', () => {
  const first = createTree({ subject: '시험', title: '원래 트리', note: '기록', emotion: '설렘', date: '2026-11-15', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }, '2026-11-15T00:00:00.000Z');
  const rootId = first.moments[0].id;
  const tagged = addMoment(first, { subject: '시험', title: '태그 붙은 순간', note: '기록', emotion: '설렘', date: '2026-11-16', url: '' }, rootId, '2026-11-16T00:00:00.000Z');
  const taggedId = tagged.moments.find(m => m.id !== rootId).id;
  const child = addMoment(tagged, { subject: '시험', title: '이어진 순간', note: '기록', emotion: '그리움', date: '2026-11-17', url: '' }, taggedId, '2026-11-17T00:00:00.000Z');
  const childId = child.moments.find(m => m.id !== rootId && m.id !== taggedId).id;
  // 꼬리표는 태그 흐름(tag-model)이 순간에 붙인다 — 시험에서도 만든 뒤 붙여 도메인 규칙만 단정한다.
  const withKeywords = { ...child, moments: child.moments.map(m => m.id === taggedId ? { ...m, keywords: ['Super Shy'] } : m) };
  const second = createTree({ subject: '시험', title: '옮길 트리', note: '기록', emotion: '즐거움', date: '2026-11-10', url: '' }, '2026-11-10T00:00:00.000Z');
  const state = { version: 1, trees: [withKeywords, second], prefs: {} };
  const result = moveMoment(state, tagged.id, taggedId, second.id, null, '2026-11-17T01:00:00.000Z');
  const target = result.state.trees.find(t => t.id === second.id);
  const source = result.state.trees.find(t => t.id === tagged.id);
  const movedMoment = target.moments.find(m => m.id === taggedId);
  assert.ok(movedMoment, '옮긴 순간이 대상 트리에 있다');
  assert.deepEqual(movedMoment.keywords, ['Super Shy'], '태그(keywords)가 그대로 유지된다');
  const childInSource = source.moments.find(m => m.id === childId);
  assert.ok(childInSource, '이어진 순간은 원래 트리에 남는다');
  assert.equal(childInSource.parentId, rootId, '이어진 순간은 원래 트리의 위 순간에 다시 붙는다(연결이 끊기지 않는다)');
  validateState(result.state);
});

// #1038: 세로 판정값은 선택 필드 — 없는 옛 문서는 그대로 읽히고(이전 불필요), 있는 값만 형식 검사한다.
test('#1038: 미디어 세로값은 저장·왕복되고 문자열·음수는 거부된다', () => {
  const youtube = 'https://www.youtube.com/watch?v=abc123DEF45';
  const media = { title: '무대 영상', channel: '채널', vertical: true, width: 1080, height: 1920 };
  const first = createTree(input());
  const grown = addMoment(first, { ...input('쇼츠'), url: youtube, mediaMetadata: media }, first.moments[0].id);
  const saved = validateState(JSON.parse(JSON.stringify(stateOf(grown)))).trees[0].moments.at(-1).mediaMetadata;
  assert.deepEqual(saved, { title: '무대 영상', channel: '채널', source: 'www.youtube.com', vertical: true, width: 1080, height: 1920 });
  assert.equal(saved.vertical, true, '세로값이 왕복 뒤에도 남는다');
  // 값만 있는 경우도 미디어 정보로 유지된다(제목·채널 없이 실측 결과만 저장하는 길).
  const only = validateMomentInput({ ...input('쇼츠'), url: youtube, mediaMetadata: { vertical: true } });
  assert.deepEqual(only.mediaMetadata, { title: '', channel: '', source: 'www.youtube.com', vertical: true });
  // 옛 문서(새 필드 없음)는 변하지 않는다 — 운영 데이터 이전이 필요 없다.
  const old = validateMomentInput({ ...input('옛 영상'), url: youtube, mediaMetadata: { title: '영상' } });
  assert.equal('vertical' in old.mediaMetadata, false);
  assert.throws(() => validateMomentInput({ ...input('잘못'), url: youtube, mediaMetadata: { vertical: 'true' } }), /참이나 거짓/);
  assert.throws(() => validateMomentInput({ ...input('잘못'), url: youtube, mediaMetadata: { width: -1 } }), /숫자/);
  assert.throws(() => validateMomentInput({ ...input('잘못'), url: youtube, mediaMetadata: { height: '1920' } }), /숫자/);
});

test('#1759 가져온 순간의 출처는 허용된 값만 문서에 남는다', () => {
 let tree=createTree(input(),'2026-11-30T00:00:00.000Z');
 tree=addMoment(tree,{...input('북마크 순간'),importedFrom:'bookmark'},tree.moments[0].id,'2026-11-30T00:00:01.000Z');
 tree=addMoment(tree,{...input('백업 순간'),importedFrom:'backup'},tree.moments[0].id,'2026-11-30T00:00:02.000Z');
 tree=addMoment(tree,{...input('직접 순간'),importedFrom:'other'},tree.moments[0].id,'2026-11-30T00:00:03.000Z');
 const kept=validateState(stateOf(tree)).trees[0].moments;
 assert.equal(kept[1].importedFrom,'bookmark');
 assert.equal(kept[2].importedFrom,'backup');
 assert.equal('importedFrom' in kept[3],false,'허용 목록 밖 출처는 붙지 않는다');
 assert.equal('importedFrom' in kept[0],false,'직접 만든 첫 순간에는 출처가 없다');
});

test('#1428: 길을 만들고 순서를 바꿔도 감정 연결은 변하지 않는다', () => {
  const base = createTree(input(), '2026-12-01T00:00:00.000Z');
  const grown = addMoment(base, { ...input('이어진 순간'), relation: '다시 보고 싶어서' }, base.moments[0].id, '2026-12-01T00:00:00.000Z');
  const linked = linkMoments(grown, grown.moments[0].id, grown.moments[1].id);
  const emotional = linked.moments.map(m => ({id:m.id, parentId:m.parentId, relation:m.relation, links:m.links}));
  const withPath = createPath(linked, {title:'내가 고른 순간', reflection:'그날의 마음', momentIds:[linked.moments[1].id,linked.moments[0].id]}, '2026-12-01T00:00:00.000Z', ()=>'path-one');
  assert.deepEqual(withPath.paths[0].momentIds, [linked.moments[1].id,linked.moments[0].id]);
  assert.equal(withPath.paths[0].public, false, '나만 보기 기본');
  const ordered = reorderPath(withPath, 'path-one', [linked.moments[0].id,linked.moments[1].id], '2026-12-02T00:00:00.000Z');
  assert.deepEqual(ordered.moments.map(m => ({id:m.id,parentId:m.parentId,relation:m.relation,links:m.links})), emotional);
  assert.deepEqual(linked.moments.map(m => ({id:m.id,parentId:m.parentId,relation:m.relation,links:m.links})), emotional, '원본 불변');
  assert.throws(() => reorderPath(ordered,'path-one',[linked.moments[0].id]), /순서만/);
  const trimmed = removePathMoment(ordered, 'path-one', linked.moments[0].id);
  assert.deepEqual(trimmed.paths[0].momentIds, [linked.moments[1].id]);
  assert.deepEqual(trimmed.moments.map(m => ({id:m.id,parentId:m.parentId,relation:m.relation,links:m.links})), emotional);
  assert.deepEqual(validateState(stateOf(trimmed)).trees[0].paths[0].momentIds, [linked.moments[1].id]);
});

test('#1428: 순간 삭제·옮기기는 길의 칸만 거두고 빈 길을 남긴다', () => {
  const base = createTree(input());
  const grown = addMoment(base, input('이어진 순간'), base.moments[0].id);
  const path = createPath(grown, {title:'남겨 둘 길', reflection:'삭제 후에도 남을 감상', momentIds:[grown.moments[1].id], public:true}, '2026-12-01T00:00:00.000Z', ()=>'path-delete');
  const deleted = removeMoment(path, grown.moments[1].id);
  assert.equal(deleted.paths.length, 1);
  assert.deepEqual(deleted.paths[0].momentIds, []);
  assert.equal(deleted.paths[0].title, '남겨 둘 길');
  assert.equal(deleted.paths[0].reflection, '삭제 후에도 남을 감상');
  assert.equal(deleted.paths[0].public, true);
  assert.equal(validateState(stateOf(deleted)).trees[0].paths[0].id, 'path-delete');
  const other = createTree({ ...input(), subject:'다른 트리' });
  const moved = moveMoment({version:1,trees:[path,other]}, path.id, grown.moments[1].id, other.id, other.moments[0].id).state;
  assert.deepEqual(moved.trees.find(tree=>tree.id===path.id).paths[0].momentIds,[]);
  assert.deepEqual(validateState(moved).trees.find(tree=>tree.id===path.id).paths[0].momentIds,[]);
});

test('#1428: 같은 트리 참조와 길 개수 무제한(대표 결정 12-12), 길 중복, 올바른 공개 값만 저장한다', () => {
  const base = createTree(input());
  const id = base.moments[0].id;
  const STAMP = '2026-12-01T00:00:00.000Z';
  // 길 개수에 제한이 없다(대표 결정 12-12) — 스물다섯 개를 만들어도 되고 저장 검증도 그대로 받는다.
  let tree = base;
  for (let i = 0; i < 25; i += 1) tree = createPath(tree, {momentIds:[id]}, STAMP, () => `p${i}`);
  assert.equal(tree.paths.length, 25, '길 25개 만들기·저장 통과');
  assert.throws(()=>createPath(base,{momentIds:['다른트리순간']},'2026-12-01T00:00:00.000Z',()=> 'p-other'),/같은 트리/);
  assert.throws(()=>createPath(base,{momentIds:[id,id]},'2026-12-01T00:00:00.000Z',()=> 'p-dup'),/중복/);
  assert.throws(()=>createPath(base,{momentIds:Array(MAX_PATH_MOMENTS + 1).fill(id)},'2026-12-01T00:00:00.000Z',()=> 'p-over'),/순간 수/);
  assert.throws(()=>createPath(base,{momentIds:[id],public:'true'},'2026-12-01T00:00:00.000Z',()=> 'p-flag'),/공개 상태/);
  // 저장 검증에도 길 개수 상한이 없다(대표 결정 12-12) — 스물여섯 개 문서도 그대로 받는다.
  assert.equal(validateState(stateOf({...tree, paths:[...tree.paths,{...tree.paths[0],id:'p-extra'}]})).trees[0].paths.length, 26);
  assert.throws(()=>validateState(stateOf({...tree, paths:[tree.paths[0],tree.paths[0]]})),/중복/);
  assert.equal(Object.hasOwn(validateState(stateOf(base)).trees[0],'paths'),false,'옛 기록 호환');
});

test('#1428: 백업으로 가져온 길의 ID와 순간 참조를 새 ID로 바꾼다', () => {
  const base=createTree(input());
  const tree=addMoment(base,input('다음 순간'),base.moments[0].id);
  const marked=createPath(tree,{title:'보관 길',momentIds:[tree.moments[0].id,tree.moments[1].id]},'2026-12-01T00:00:00.000Z',()=> 'p-original');
  const imported=importTrees({version:1,trees:[]},stateOf(marked)).trees[0];
  assert.notEqual(imported.paths[0].id,'p-original');
  assert.deepEqual(imported.paths[0].momentIds,imported.moments.map(m=>m.id));
  assert.deepEqual(validateState(stateOf(imported)).trees[0].paths[0].momentIds,imported.moments.map(m=>m.id));
});

test('#1960 상한 상향: 예전 한도(트리 50·길 5·연결 20·순간 3000)를 넘는 값이 통과하고 새 한도에서 막힌다', () => {
  assert.deepEqual([MAX_TREES, MAX_LINKS, MAX_MOMENTS], [10_000, 1_000, 100_000], '저장 검증 상한(길은 상한이 없다 — 대표 결정 12-12)');
  assert.equal(MAX_PATH_MOMENTS, MAX_MOMENTS);
  assert.match(MOMENT_LIMIT_MESSAGE, /100000개의 순간/);
  const stamp = '2026-12-01T00:00:00.000Z';
  let tree = createTree(input('큰 트리'));
  for (let i = 1; i <= 51; i += 1) tree = addMoment(tree, input(`순간 ${i}`), tree.moments[0].id);
  for (let i = 0; i < 10; i += 1) tree = createPath(tree, { momentIds: [tree.moments[0].id] }, stamp, () => `p-${i}`);
  let linked = tree;
  for (let i = 1; i <= 21; i += 1) linked = linkMoments(linked, linked.moments[0].id, linked.moments[i].id);
  const saved = validateState({ version: 1, trees: [linked, ...Array.from({ length: 50 }, (_, i) => createTree(input(`트리 ${i + 2}`)))] });
  assert.equal(saved.trees.length, 51, '트리 51개가 통과한다');
  assert.equal(saved.trees[0].moments.length, 52, '순간 52개가 통과한다');
  assert.equal(saved.trees[0].paths.length, 10, '길 10개가 통과한다');
  assert.equal(saved.trees[0].moments[0].links.length, 21, '연결 21개가 통과한다');
  assert.throws(() => validateState({ version: 1, trees: Array(MAX_TREES + 1).fill(saved.trees[0]) }), /지원하지 않는 러브트리 파일이에요/);
  assert.throws(() => validateState({ version: 1, trees: [{ ...saved.trees[0], moments: Array(MAX_MOMENTS + 1).fill(saved.trees[0].moments[0]) }] }), /100000개의 순간/);
  assert.equal(validateState({ version: 1, trees: [{ ...saved.trees[0], paths: Array.from({ length: 101 }, (_, i) => ({ ...saved.trees[0].paths[0], id: `p-many-${i}` })) }] }).trees[0].paths.length, 101, '길 101개 저장 검증 통과(대표 결정 12-12 무제한)');
  assert.throws(() => validateState({ version: 1, trees: [{ ...saved.trees[0], moments: saved.trees[0].moments.map((m, i) => i === 0 ? { ...m, links: Array(MAX_LINKS + 1).fill(saved.trees[0].moments[1].id) } : m) }] }), /관련 순간 데이터가 올바르지 않아요/);
});

test('#2501 소개글 세 칸: 트리 소개 300·책 첫 장 600·공유 한 줄 80자(코드 포인트), 빈 글은 지움, 한 줄은 줄바꿈 없이, 저장 검증·옛 트리 모양 그대로', () => {
  const stamp = '2026-12-11T00:00:00.000Z';
  const base = createTree(input('소개글 시험'));
  assert.deepEqual(['intro', 'bookOpening', 'shareLine'].map((key) => key in base), [false, false, false], '옛 트리에는 키 자체가 없다(migration 없음)');
  assert.deepEqual(TREE_BLURB_LIMITS, { intro: 300, bookOpening: 600, shareLine: 80 });
  const edited = editTreeBlurbs(base, { intro: '  소개  ', bookOpening: '첫 장\r\n둘째 줄', shareLine: '한 줄\n이어서' }, stamp);
  assert.deepEqual([edited.intro, edited.bookOpening, edited.shareLine, edited.updatedAt], ['소개', '첫 장\n둘째 줄', '한 줄 이어서', stamp], '앞뒤 공백을 벗기고 줄바꿈을 맞추며 한 줄은 한 줄로');
  assert.equal(editTreeBlurbs(edited, { intro: '소개' }, 'later'), edited, '바뀐 것이 없으면 같은 트리');
  const partial = editTreeBlurbs(edited, { shareLine: '새 한 줄' }, stamp);
  assert.deepEqual([partial.intro, partial.shareLine], ['소개', '새 한 줄'], '넘긴 칸만 바꾼다');
  const cleared = editTreeBlurbs(partial, { intro: '' }, stamp);
  assert.equal('intro' in cleared, false, '빈 글은 그 칸을 지운다');
  assert.equal(editTreeBlurbs(base, { intro: '가'.repeat(300), bookOpening: '나'.repeat(600), shareLine: '다'.repeat(80) }, stamp).shareLine.length, 80);
  assert.throws(() => editTreeBlurbs(base, { intro: '가'.repeat(301) }, stamp), /300자/);
  assert.throws(() => editTreeBlurbs(base, { bookOpening: '가'.repeat(601) }, stamp), /600자/);
  assert.throws(() => editTreeBlurbs(base, { shareLine: '가'.repeat(81) }, stamp), /80자/);
  assert.doesNotThrow(() => editTreeBlurbs(base, { shareLine: '😀'.repeat(80) }, stamp), '글자 수는 코드 포인트로 센다(창구와 같다)');
  assert.throws(() => editTreeBlurbs(base, { intro: 'a\u0000b' }, stamp), /쓸 수 없는 글자/);
  assert.throws(() => editTreeBlurbs(base, { intro: 7 }, stamp), /올바르지/);
  const saved = validateState({ version: 1, trees: [edited] }).trees[0];
  assert.deepEqual([saved.intro, saved.bookOpening, saved.shareLine], ['소개', '첫 장\n둘째 줄', '한 줄 이어서'], '저장 검증을 지나도 남는다');
  assert.throws(() => validateState({ version: 1, trees: [{ ...edited, shareLine: '가'.repeat(81) }] }), /80자/, '저장 검증도 상한을 지킨다');
  assert.equal(editTree(edited, { title: '이름 바꿈', subject: edited.subject }, stamp).intro, '소개', '이름·표지를 고쳐도 소개글은 그대로');
  assert.equal(validateState({ version: 1, trees: [base] }).trees[0].intro, undefined);
});

test('#2622 지도 배치: 보기별 자리(점·묶음)만 통과하고 지운 순간의 자리는 함께 정리된다', () => {
  const first = createTree(input());
  const added = addMoment(first, input('둘째 순간'), first.moments[0].id);
  const [a, b] = added.moments.map(m => m.id);
  const layout = { views: { network: { points: { [a]: [0.25, 0.5], [b]: [0.75, 0.25] }, hubs: { c0: [0.5, 0.5] } } } };
  assert.deepEqual(normalizeMapLayout(layout, new Set([a, b])), layout);
  const placed = editMapLayout(added, { layout }, '2026-12-16T00:00:00.000Z');
  assert.deepEqual(placed.mapLayout, layout);
  assert.equal(placed.updatedAt, '2026-12-16T00:00:00.000Z');
  assert.equal(editMapLayout(placed, { layout }, '2026-12-16T01:00:00.000Z'), placed, '같은 자리면 저장하지 않는다');
  assert.deepEqual(validateState({ version: 1, trees: [placed] }).trees[0].mapLayout, layout, '저장 검증을 지나도 남는다');
  const removed = validateState({ version: 1, trees: [removeMoment(placed, b)] }).trees[0];
  assert.deepEqual(Object.keys(removed.mapLayout.views.network.points), [a], '지운 순간의 자리도 정리된다');
  assert.equal(normalizeMapLayout({ views: { network: { points: { [a]: [3, 0] } } } }, new Set([a])), null, '상자 밖 좌표는 버린다');
  assert.equal(normalizeMapLayout({ views: { time: { points: { [a]: [0.1, 0.2] } } } }, new Set([a])), null, '저장하는 보기는 이어진 길·묶음뿐');
  assert.equal(normalizeMapLayout('x'), null);
  assert.equal(editMapLayout(placed, { layout: null }, '2026-12-16T02:00:00.000Z').mapLayout, undefined, '자동 배치로 되돌리기');
  assert.equal(editMapLayout(added, { layout: null }), added, '저장된 자리가 없으면 그대로');
});
