// #3016: 지도 '날아가며 보기' 스타일 기억(tree.flyStyle)과 시간 줄 순서 계산 한 벌 시험.
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = globalThis;
await import('../public/v41/views/network/network-timeline.js');
const TL = globalThis.LT56Timeline;
const domain = await import('../public/v41/domain.mjs');

test('#3016 시간 줄 순서: 날짜 순, 같은 날짜·날짜 없음은 저장된 순서, 숨긴 순간은 뺀다', () => {
  const moments = [
    { id: 'a', date: '2026-03-02', note: '가' },
    { id: 'b', date: '', note: '나' },
    { id: 'c', date: '2024-01-01', note: '다' },
    { id: 'd', date: '2026-03-02', note: '라' },
    { id: 'e', note: '마' },
    { id: 'h', date: '2020-05-05', note: '숨김', hidden: true },
    { id: 'p', date: '2021-05-05', note: '비공개', visibility: 'hidden' }
  ];
  assert.deepEqual(TL.order(moments), ['b', 'e', 'c', 'a', 'd'], '날짜 순 + 같은 날짜(a·d)와 날짜 없음(b·e)은 저장된 순서');
  assert.deepEqual(TL.order([]), []);
  assert.deepEqual(TL.order(moments.filter(m => m.id !== 'h' && m.id !== 'p')), ['b', 'e', 'c', 'a', 'd'], '숨긴 순간이 없어도 같은 순서');
});

test('#3016 시간 줄 날짜 글자: 저장된 날짜만 쓴다(없으면 빈 글), 한 줄 설명은 마음 한마디 첫 줄이고 비공개 표식이 있으면 빈다', () => {
  assert.equal(TL.yearOf({ date: '1966-04-02' }), '1966');
  assert.equal(TL.yearOf({ date: '' }), '', '날짜가 없으면 연도를 지어내지 않는다');
  assert.equal(TL.yearOf({}), '');
  assert.equal(TL.noteOf({ note: '첫 줄\n둘째 줄' }), '첫 줄');
  assert.equal(TL.noteOf({ memo: '메모만 있을 때' }), '메모만 있을 때');
  assert.equal(TL.noteOf({ note: '' }), '');
  assert.equal(TL.noteOf({ note: '비공개 글', notePublic: false }), '', '남의 공개 트리에서 비공개 마음 한마디는 안 나온다');
  assert.equal(TL.noteOf({ note: '비공개 글', noteVisibility: 'private' }), '');
});

test('#3016 스타일 기억: 트리 문서 flyStyle 칸에 담고(새 표 없음), 검증을 지나 다시 읽힌다', () => {
  const tree = domain.createTree({ subject: '공연', title: '공연의 순간', url: 'https://www.youtube.com/watch?v=padiem00001', note: '한마디' }, '2026-12-20T00:00:00.000Z');
  assert.equal(tree.flyStyle, undefined, '고르기 전에는 칸이 없다(기본값은 지도 날기)');
  const chosen = domain.editFlyStyle(tree, { style: 'timeline' }, '2026-12-20T01:00:00.000Z');
  assert.equal(chosen.flyStyle, 'timeline');
  assert.equal(chosen.updatedAt, '2026-12-20T01:00:00.000Z');
  assert.equal(domain.editFlyStyle(chosen, { style: 'timeline' }, '2026-12-20T02:00:00.000Z'), chosen, '같은 스타일이면 다시 저장하지 않는다');
  assert.throws(() => domain.editFlyStyle(tree, { style: 'other' }), /스타일/);
  const back = domain.editFlyStyle(chosen, { style: 'map' });
  assert.equal(back.flyStyle, 'map', '지도 날기로 다시 고를 수 있다');
  assert.equal(domain.editFlyStyle(tree, { style: 'map' }), tree, '기본값(지도 날기)을 고르면 칸을 새로 심지 않는다');
  const state = domain.validateState({ version: 1, prefs: {}, trees: [{ ...chosen, moments: chosen.moments.map(m => ({ ...m, url: m.url })) }] });
  assert.equal(state.trees[0].flyStyle, 'timeline', '검증을 지나도 남는다');
  const bad = domain.validateState({ version: 1, prefs: {}, trees: [{ ...chosen, flyStyle: 'nope', moments: chosen.moments }] });
  assert.equal(bad.trees[0].flyStyle, undefined, '모르는 값은 버린다');
});
