// #2682: 길 제목이 문자열 'undefined'·'null'로 저장되지 않는다.
// 저장 경로마다(길 만들기·순서 바꾸기·백업 가져오기·서버 저장 검증·공개 트리 담기 복사 뒤 쓰기 검증)
// 잘못된 문자열 제목은 빈 제목으로 받고, 화면 표시도 대소문자·공백 차이를 무시한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTree, addMoment, createPath, reorderPath, validateState, importTrees } from '../src/domain.js';
import { prepareVisitTree } from '../server/visit-tree-save.js';
import { pathDisplayTitle } from '../public/v41/views/tree/tree-path.mjs';

const STAMP = '2026-12-01T00:00:00.000Z';
const momentInput = title => ({ subject: '윤슬', title, note: '오래 기억하고 싶은 마음', emotion: '설렘', date: '2026-10-27', url: '' });
const stateOf = tree => ({ version: 1, trees: [tree] });

test('#2682 길 만들기는 undefined·null 문자열 제목을 빈 제목으로 저장한다', () => {
  const base = createTree(momentInput());
  const id = base.moments[0].id;
  for (const [name, title] of [['undefined 소문자', 'undefined'], ['앞뒤 공백+대문자', ' Undefined '], ['null 소문자', 'null'], ['NULL 대문자', 'NULL'], ['Null 섞인 대소문자', ' Null ']]) {
    const made = createPath(base, { title, momentIds: [id] }, STAMP, () => 'p-' + Math.random().toString(36).slice(2, 8));
    assert.equal(made.paths[0].title, '', name);
  }
  assert.equal(createPath(base, { momentIds: [id] }, STAMP, () => 'p-none').paths[0].title, '', '제목 없음');
  assert.equal(createPath(base, { title: null, momentIds: [id] }, STAMP, () => 'p-nullval').paths[0].title, '', 'null 값');
  assert.equal(createPath(base, { title: ' 봄날 길 ', momentIds: [id] }, STAMP, () => 'p-good').paths[0].title, '봄날 길', '있는 이름은 다듬어 그대로');
});

test('#2682 서버 저장 검증(validateState)은 잘못된 문자열 길 제목을 빈 값으로 받는다', () => {
  const base = createTree(momentInput());
  const id = base.moments[0].id;
  const made = createPath(base, { title: '봄날 길', momentIds: [id] }, STAMP, () => 'p1');
  const raw = {
    ...made,
    paths: [
      { ...made.paths[0], id: 'p1', title: ' undefined ' },
      { ...made.paths[0], id: 'p2', title: 'NULL' },
      { ...made.paths[0], id: 'p3', title: ' 봄날 길 ' }
    ]
  };
  const saved = validateState(stateOf(raw)).trees[0];
  assert.deepEqual(saved.paths.map(p => p.title), ['', '', '봄날 길']);
});

test('#2682 길 순서 바꾸기는 이미 잘못 저장된 제목을 빈 제목으로 고쳐 저장한다', () => {
  const base = createTree(momentInput());
  const grown = addMoment(base, momentInput('이어진 순간'), base.moments[0].id, STAMP);
  const made = createPath(grown, { title: '봄날 길', momentIds: [grown.moments[0].id, grown.moments[1].id] }, STAMP, () => 'p1');
  const raw = { ...made, paths: [{ ...made.paths[0], title: 'undefined' }] };
  const reordered = reorderPath(raw, 'p1', [grown.moments[1].id, grown.moments[0].id], STAMP);
  assert.equal(reordered.paths[0].title, '');
});

test('#2682 백업으로 가져온 잘못된 문자열 길 제목은 빈 제목으로 받는다', () => {
  const base = createTree(momentInput());
  const id = base.moments[0].id;
  const made = createPath(base, { title: '봄날 길', momentIds: [id] }, STAMP, () => 'p1');
  const raw = { ...made, paths: [{ ...made.paths[0], title: ' Undefined ' }] };
  const imported = importTrees({ version: 1, trees: [] }, stateOf(raw)).trees[0];
  assert.equal(validateState(stateOf(imported)).trees[0].paths[0].title, '');
});

test('#2682 공개 트리를 담아 복사된 길도 쓰기 검증에서 빈 제목으로 받는다', () => {
  const base = createTree(momentInput());
  const m = base.moments[0];
  const source = {
    title: '공개 트리', subject: '공개 주인',
    moments: [{ ...m }],
    paths: [{ id: 'src-path', title: 'undefined', reflection: '', momentIds: [m.id], createdAt: STAMP, updatedAt: STAMP, public: true }]
  };
  const result = prepareVisitTree({ state: { version: 1, trees: [] }, source, shareId: 'a'.repeat(20), handle: '', input: {}, clock: STAMP });
  assert.equal(result.copied, 1);
  const saved = validateState({ version: 1, trees: result.state.trees }).trees[0];
  assert.equal(saved.paths[0].title, '');
});

test('#2682 화면 표시는 대소문자·공백 차이로 잘못 저장된 제목도 이름 없음으로 본다', () => {
  assert.equal(pathDisplayTitle('Undefined'), '');
  assert.equal(pathDisplayTitle(' NULL '), '');
  assert.equal(pathDisplayTitle('undefined'), '');
  assert.equal(pathDisplayTitle(' 봄날 길 '), '봄날 길');
});
