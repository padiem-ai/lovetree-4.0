// #2788 후속: 쉬운·자세한·찾아서 추가가 함께 쓰는 '어디에 담을까요?' 칩 줄 부품.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeEl } from './helpers/fake-dom.mjs';
import { placeRows, renderPlaceChips, placeChipLabels, readLastPlace, rememberPlace, readLastPlaceOrigin, rememberPlaceOrigin, INBOX_PLACE, NEW_PLACE, LAST_PLACE_KEY, LAST_PLACE_ORIGIN_KEY } from '../public/v41/shell/place-chips.mjs';

const doc = { createElement: tag => fakeEl({ tagName: tag }) };
const host = () => fakeEl({ children: [], replaceChildren(...kids) { this.children = kids; } });
const tree = (id, count, inbox = false) => ({ id, name: id, count, inbox });

test('칩 줄: 모아둔 순간이 맨 앞, 나머지는 순간이 많은 순서로 4개까지, 넘으면 접는다', () => {
  const { rows, folded } = placeRows([tree('a', 1), tree('in', 9, true), tree('b', 5), tree('c', 3), tree('d', 2), tree('e', 4)]);
  assert.deepEqual(rows.map(row => row.id), ['in', 'b', 'e', 'c', 'd']);
  assert.equal(folded, true);
  assert.deepEqual(placeRows([tree('a', 1), tree('b', 5)], { withInbox: false }).rows.map(row => row.id), ['b', 'a'], '모아둔 순간이 없고 withInbox가 꺼져 있으면 넣지 않는다');
  assert.equal(placeRows([tree('a', 1)]).rows[0].id, INBOX_PLACE, '모아둔 순간이 아직 없으면 자리표 칩');
});

test('접힌 쪽에 있는 트리를 골랐으면 넷째 자리를 그 트리로 바꿔 늘 보인다', () => {
  const trees = [tree('b', 5), tree('c', 4), tree('d', 3), tree('e', 2), tree('f', 1)];
  assert.deepEqual(placeRows(trees, { chosen: 'f' }).rows.map(row => row.id), [INBOX_PLACE, 'b', 'c', 'd', 'f']);
  assert.equal(placeRows(trees, { showAll: true }).rows.length, 6, '더 보기를 펼치면 모두');
});

test('칩 그리기: 고른 칩만 aria-checked, 더 보기·+ 새 트리 만들기, 누르면 그 자리 id를 넘긴다', () => {
  const box = host();
  const picked = [];
  let more = 0;
  const { rows, folded } = placeRows([{ ...tree('in', 0, true), name: '모아둔 순간' }, ...['b', 'c', 'd', 'e', 'f'].map((id, i) => tree(id, 9 - i))]);
  renderPlaceChips(box, { doc, rows, folded, chosen: 'c', labels: { inbox: '모아둔 순간', more: '더 보기', newTree: '+ 새 트리 만들기' }, onPick: id => picked.push(id), onMore: () => { more += 1; } });
  const kids = box.children;
  assert.equal(kids[0].textContent, '모아둔 순간');
  assert.deepEqual(kids.filter(kid => kid.attrs['aria-checked'] === 'true').map(kid => kid.dataset.placeId), ['c']);
  assert.equal(kids.at(-2).className, 'lt-place-chip lt-place-more');
  assert.equal(kids.at(-1).dataset.placeId, NEW_PLACE);
  assert.equal(kids.at(-1).textContent, '+ 새 트리 만들기');
  kids[1].onclick(); kids.at(-1).onclick(); kids.at(-2).onclick();
  assert.deepEqual(picked, ['b', NEW_PLACE]);
  assert.equal(more, 1);
});

test('#2830 이름을 바꾼 inbox 트리는 사용자 이름을 쓰고, 자리표 칩만 기본 이름을 쓴다', () => {
  // 트리 하나에 칩 하나 — 이름을 바꾼 inbox 트리를 기본 이름 '모아둔 순간'으로 덮지 않는다.
  const renamed = { id: 't-bts', name: 'BTS', inbox: true, count: 8 };
  assert.deepEqual(placeChipLabels([renamed, { id: 't-skz', name: '스트레이 키즈 무대', inbox: false }], { labels: { inbox: '모아둔 순간' } }), ['BTS', '스트레이 키즈 무대']);
  const { rows } = placeRows([{ id: 't-skz', name: '스트레이 키즈 무대', inbox: false, count: 2 }], { withInbox: true });
  assert.deepEqual(placeChipLabels(rows, { labels: { inbox: '모아둔 순간' } }), ['모아둔 순간', '스트레이 키즈 무대'], '아직 없으면 자리표 칩에만 기본 이름');
  const box = host();
  renderPlaceChips(box, { doc, rows: placeRows([renamed]).rows, chosen: 't-bts', labels: { inbox: '모아둔 순간', newTree: '+ 새 트리 만들기' } });
  assert.deepEqual(box.children.map(kid => kid.textContent), ['BTS', '+ 새 트리 만들기'], '이름을 바꾼 inbox 트리 칩은 하나, 이름은 사용자 것');
});

test('#2830 임시 보관함과 이름이 같은 내 트리가 있으면 inbox 칩에 꼬리표를 붙여 둘을 구분한다', () => {
  const labels = { inbox: '모아둔 순간', inboxMarked: '모아둔 순간 (임시 보관함)', newTree: '+ 새 트리 만들기' };
  // (1) 아직 inbox 트리가 없고, 이름이 '모아둔 순간'인 일반 트리가 있을 때: 자리표(@inbox) + 일반 트리
  const noInbox = placeRows([{ id: 't-same', name: '모아둔 순간', inbox: false, count: 3 }, { id: 't-other', name: '명장면 하이라이트 후보', inbox: false, count: 1 }], { withInbox: true });
  assert.deepEqual(noInbox.rows.map(row => row.id), [INBOX_PLACE, 't-same', 't-other']);
  assert.deepEqual(placeChipLabels(noInbox.rows, { labels }), ['모아둔 순간 (임시 보관함)', '모아둔 순간', '명장면 하이라이트 후보']);
  // (2) 기본 이름 inbox 트리와 이름이 같은 일반 트리가 함께 있을 때: inbox 트리 쪽에 꼬리표
  const withInbox = placeRows([{ id: 't-in', name: '모아둔 순간', inbox: true, count: 0 }, { id: 't-same', name: '모아둔 순간', inbox: false, count: 3 }], { withInbox: true });
  assert.deepEqual(placeChipLabels(withInbox.rows, { labels }), ['모아둔 순간 (임시 보관함)', '모아둔 순간']);
  // (3) 이름이 겹치지 않으면 꼬리표를 붙이지 않는다(기본 표시 그대로)
  const plain = placeRows([{ id: 't-in', name: '모아둔 순간', inbox: true, count: 0 }, { id: 't-other', name: '명장면 하이라이트 후보', inbox: false, count: 1 }], { withInbox: true });
  assert.deepEqual(placeChipLabels(plain.rows, { labels }), ['모아둔 순간', '명장면 하이라이트 후보']);
  const box = host();
  renderPlaceChips(box, { doc, rows: noInbox.rows, chosen: INBOX_PLACE, labels });
  assert.deepEqual(box.children.map(kid => kid.textContent), ['모아둔 순간 (임시 보관함)', '모아둔 순간', '명장면 하이라이트 후보', '+ 새 트리 만들기'], '같은 이름 칩 두 개가 나란히 보이지 않는다');
});

test('지난번 담은 곳: 함께 쓰는 열쇠에 기억하고, 옛 자세한 추가 열쇠도 읽는다', () => {
  const map = new Map([['lt41.detailedAddTreeId', 'old']]);
  const store = { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) };
  assert.equal(readLastPlace(store), 'old');
  rememberPlace('t1', store);
  assert.equal(map.get(LAST_PLACE_KEY), 't1');
  assert.equal(readLastPlace(store), 't1');
  assert.equal(readLastPlace({ getItem() { throw new Error('blocked'); } }), '', '저장소를 못 읽어도 멈추지 않는다');
  // #2924: 담을 때 보던 화면 트리도 함께 기억하고, 첫 화면에서 담으면 빈 값으로 남긴다.
  rememberPlaceOrigin('t-from', store);
  assert.equal(map.get(LAST_PLACE_ORIGIN_KEY), 't-from');
  assert.equal(readLastPlaceOrigin(store), 't-from');
  rememberPlaceOrigin('', store);
  assert.equal(readLastPlaceOrigin(store), '', '첫 화면에서 담았으면 빈 값');
  assert.equal(readLastPlaceOrigin({ getItem() { throw new Error('blocked'); } }), null, '저장소를 못 읽으면 null(이번 화면 기억으로 대신한다)');
});
