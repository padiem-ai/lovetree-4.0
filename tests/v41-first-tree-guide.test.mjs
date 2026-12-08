// #2372: 처음 온 팬 안내의 순수 판정 — 대상(트리 없음·순간 0~2개)·진행 줄·'나중에' 7일 숨김.
// 화면 시험(v41-home-screen-952.test.mjs)이 이 판정으로 실제로 그려지는지까지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FIRST_TREE_GUIDE_MS, FIRST_TREE_GUIDE_SNOOZE_KEY, FIRST_TREE_GUIDE_TARGET,
  totalMomentCount, firstTreeGuideState, progressText, readSnoozedUntil,
  snoozeFirstTreeGuide, clearFirstTreeGuideSnooze,
} from '../public/v41/first-tree-guide.mjs';

const treeWith = count => ({ id: 't' + count, moments: Array.from({ length: count }, (_, i) => ({ id: 'm' + i })) });
const NOW = Date.parse('2026-12-09T00:00:00.000Z');

test('#2372 순간 합 — 트리 없음과 빈 트리는 0, 여러 트리를 더한다', () => {
  assert.equal(totalMomentCount([]), 0);
  assert.equal(totalMomentCount(null), 0);
  assert.equal(totalMomentCount(undefined), 0);
  assert.equal(totalMomentCount([treeWith(0)]), 0);
  assert.equal(totalMomentCount([treeWith(1), treeWith(1)]), 2);
  assert.equal(totalMomentCount([treeWith(2), treeWith(1)]), 3);
  assert.equal(totalMomentCount([{ moments: null }, {}, treeWith(2)]), 2);
});

test('#2372 대상 판정 — 순간 0개와 2개는 보이고 3개는 보이지 않는다', () => {
  const base = { owned: true, source: 'server', now: NOW };
  assert.deepEqual(firstTreeGuideState({ ...base, trees: [] }), { wanted: true, momentCount: 0, target: 3, snoozed: false });
  assert.equal(firstTreeGuideState({ ...base, trees: [treeWith(0)] }).wanted, true);
  assert.equal(firstTreeGuideState({ ...base, trees: [treeWith(2)] }).wanted, true);
  assert.equal(firstTreeGuideState({ ...base, trees: [treeWith(1), treeWith(1)] }).wanted, true);
  const three = firstTreeGuideState({ ...base, trees: [treeWith(3)] });
  assert.equal(three.wanted, false);
  assert.equal(three.momentCount, 3);
  assert.equal(firstTreeGuideState({ ...base, trees: [treeWith(4)] }).wanted, false);
});

test('#2372 대상 판정 — 로그아웃·예시·공유는 보이지 않는다', () => {
  assert.equal(firstTreeGuideState({ owned: false, source: 'server', trees: [], now: NOW }).wanted, false);
  assert.equal(firstTreeGuideState({ owned: true, source: 'example', trees: [], now: NOW }).wanted, false);
  assert.equal(firstTreeGuideState({ owned: true, source: 'share', trees: [], now: NOW }).wanted, false);
  assert.equal(firstTreeGuideState({ owned: true, source: '', trees: [], now: NOW }).wanted, false);
});

test('#2372 진행 줄 — 순간 n/3', () => {
  assert.equal(progressText(0), '순간 0/3');
  assert.equal(progressText(1), '순간 1/3');
  assert.equal(progressText(2), '순간 2/3');
  assert.equal(progressText(3), '순간 3/3');
  assert.equal(progressText(9), '순간 3/3');
  assert.equal(progressText(-1), '순간 0/3');
  assert.equal(FIRST_TREE_GUIDE_TARGET, 3);
});

test('#2372 나중에 숨김 — 7일 동안 숨고 지난 뒤 다시 보인다', () => {
  const store = new Map();
  const storage = {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, value),
    removeItem: key => store.delete(key),
  };
  const { until, stored } = snoozeFirstTreeGuide(storage, NOW);
  assert.equal(stored, true);
  assert.equal(until, NOW + FIRST_TREE_GUIDE_MS);
  assert.equal(FIRST_TREE_GUIDE_MS, 7 * 24 * 60 * 60 * 1000);
  assert.equal(store.get(FIRST_TREE_GUIDE_SNOOZE_KEY), String(until));
  assert.equal(readSnoozedUntil(storage), until);
  const base = { owned: true, source: 'server', trees: [treeWith(1)] };
  // 숨긴 사이에는 보이지 않고, 경계(정확히 7일 뒤)에는 다시 보인다.
  assert.equal(firstTreeGuideState({ ...base, snoozedUntil: readSnoozedUntil(storage), now: NOW + 1 }).wanted, false);
  assert.equal(firstTreeGuideState({ ...base, snoozedUntil: readSnoozedUntil(storage), now: until - 1 }).wanted, false);
  assert.equal(firstTreeGuideState({ ...base, snoozedUntil: readSnoozedUntil(storage), now: until }).wanted, true);
  assert.equal(firstTreeGuideState({ ...base, snoozedUntil: readSnoozedUntil(storage), now: until + 1000 }).wanted, true);
  // 순간 3개가 되면 숨김과 무관하게 보이지 않고, 숨김을 지운다.
  assert.equal(firstTreeGuideState({ ...base, trees: [treeWith(3)], snoozedUntil: until, now: NOW + 1 }).wanted, false);
  assert.equal(clearFirstTreeGuideSnooze(storage), true);
  assert.equal(readSnoozedUntil(storage), 0);
});

test('#2372 저장소가 막히면 숨김을 주장하지 않는다', () => {
  const blocked = {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('blocked'); },
    removeItem() { throw new Error('blocked'); },
  };
  assert.equal(readSnoozedUntil(blocked), 0);
  const result = snoozeFirstTreeGuide(blocked, NOW);
  assert.equal(result.stored, false);
  assert.equal(result.until, NOW + FIRST_TREE_GUIDE_MS);
  assert.equal(clearFirstTreeGuideSnooze(blocked), false);
  assert.equal(readSnoozedUntil(null), 0);
  assert.equal(readSnoozedUntil({ getItem: () => '쓰레기' }), 0);
});
