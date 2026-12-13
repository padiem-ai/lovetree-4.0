// #2624: 첫 방문 안내는 닫기 단추를 눌렀을 때만 기기에 기록한다(새로 고침해도 다시 보이고,
// 예전 기록 이름으로는 숨지 않는다). 실제 화면 동작은 v41-shell-notice·v41-home-screen-952가 지킨다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeDocument, fakeEl, fakeFind } from './helpers/fake-dom.mjs';
import { HOME_FIRST_GUIDE_KEY, mountHomeFirstGuide } from '../v41/home-first-guide.js';

const OLD_KEY = 'lt41.homeFirstGuide.261205';

function memoryStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    map
  };
}

function shadowRootWithCenter() {
  const center = fakeEl({});
  center.appended = [];
  center.append = (...items) => { center.appended.push(...items); };
  center.querySelector = (selector) => center.appended.find((node) => `#${node.id}` === selector) || null;
  const shadowRoot = {
    querySelector: (selector) => (selector === '.center' ? center : null),
    append: (node) => { center.appended.push(node); }
  };
  return { shadowRoot, center };
}

function closeButtonOf(guide) {
  return fakeFind(guide, (node) => node.tagName === 'BUTTON')[0];
}

test('#2624 안내 띠는 보여주기만으로는 기록하지 않고 닫을 때만 새 이름으로 기록한다', () => {
  globalThis.document = fakeDocument();
  assert.equal(HOME_FIRST_GUIDE_KEY, 'lt41.homeFirstGuide.261213', '기록 이름은 새 이름이다');
  const storage = memoryStorage();

  const first = shadowRootWithCenter();
  const guide = mountHomeFirstGuide({ shadowRoot: first.shadowRoot, storage });
  assert.ok(guide, '처음에는 안내가 뜬다');
  assert.equal(storage.getItem(HOME_FIRST_GUIDE_KEY), null, '보여주기만으로는 기록하지 않는다');

  // 새로 고침한 셈 치고 다시 붙인다 — 닫지 않았으므로 다시 보여야 한다.
  const second = shadowRootWithCenter();
  const guideAgain = mountHomeFirstGuide({ shadowRoot: second.shadowRoot, storage });
  assert.ok(guideAgain, '닫지 않았으면 새로 고침 뒤에도 다시 보인다');
  assert.equal(storage.getItem(HOME_FIRST_GUIDE_KEY), null, '두 번째로 보여도 아직 기록하지 않는다');

  const close = closeButtonOf(guideAgain);
  assert.ok(close, '닫기 단추가 있다');
  close.click();
  assert.equal(guideAgain.classList.contains('is-dismissed'), true, '닫기를 누르면 숨는다');
  assert.equal(storage.getItem(HOME_FIRST_GUIDE_KEY), '1', '닫기를 눌렀을 때만 기록한다');

  const third = shadowRootWithCenter();
  assert.equal(mountHomeFirstGuide({ shadowRoot: third.shadowRoot, storage }), null, '닫은 뒤에는 다시 뜨지 않는다');
});

test('#2624 예전 기록 이름만 있으면 안내가 다시 보이고 새 이름이 있으면 숨는다', () => {
  globalThis.document = fakeDocument();
  const oldOnly = memoryStorage({ [OLD_KEY]: '1' });
  const first = shadowRootWithCenter();
  assert.ok(mountHomeFirstGuide({ shadowRoot: first.shadowRoot, storage: oldOnly }), '예전 이름의 기록은 무시한다');

  const fresh = memoryStorage({ [HOME_FIRST_GUIDE_KEY]: '1' });
  const second = shadowRootWithCenter();
  assert.equal(mountHomeFirstGuide({ shadowRoot: second.shadowRoot, storage: fresh }), null, '새 이름으로 닫은 기록이 있으면 숨는다');
});
