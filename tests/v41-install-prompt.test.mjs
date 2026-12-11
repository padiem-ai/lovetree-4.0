import test from 'node:test';
import assert from 'node:assert/strict';
// #2553: 앱 설치 단추 흐름 — 신호(beforeinstallprompt)·닫기 기억·설치 뒤 한 번 안내·아이폰 그림 안내를
// 가짜 DOM과 가짜 창으로 확인한다. 판정 자체는 tests/v41-quick-add.test.mjs가 순수 함수로 본다.
import { fakeEl } from './helpers/fake-dom.mjs';
import { createInstallPrompt } from '../public/v41/shell/install-prompt.mjs';
import {
  INSTALL_PROMPT_DISMISSED_KEY, INSTALL_JUST_INSTALLED_KEY, INSTALL_WELCOMED_KEY,
  INSTALL_ROW_TEXT, INSTALL_WELCOME_TEXT,
} from '../public/v41/quick-add.mjs';

const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36';
const IOS_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1';

function harness({ userAgent = ANDROID, standalone = false, momentCount = 0, storageFile = new Map() } = {}) {
  const ids = [
    'quick-install-row', 'quick-install-text', 'quick-install-button', 'quick-install-close', 'quick-install-hint',
    'account-settings-install', 'settings-install-row', 'settings-install-button',
    'settings-install-note', 'ios-install-note', 'ios-install-guide',
  ];
  const els = {};
  for (const id of ids) els[id] = fakeEl({ hidden: true });
  const listeners = {};
  const fakeWindow = {
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    dispatch(type, event) { for (const fn of listeners[type] || []) fn(event); },
  };
  const storage = {
    getItem: (key) => (storageFile.has(key) ? storageFile.get(key) : null),
    setItem: (key, value) => { storageFile.set(key, String(value)); },
    removeItem: (key) => { storageFile.delete(key); },
  };
  const calls = { notify: [] };
  let moments = momentCount;
  const api = createInstallPrompt({
    $: (id) => els[id] || null,
    window: fakeWindow,
    storage,
    userAgent,
    standalone,
    momentCount: () => moments,
    notify: (text) => { calls.notify.push(text); },
  });
  const promptEvent = () => ({
    prevented: false,
    prompted: false,
    preventDefault() { this.prevented = true; },
    prompt() { this.prompted = true; },
    userChoice: Promise.resolve({ outcome: 'accepted' }),
  });
  return {
    els, api, calls, storageFile, promptEvent, fakeWindow,
    setMoments(n) { moments = n; },
  };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test('#2553 신호 전에는 담기 창·설정 어디에도 설치 단추가 보이지 않는다', () => {
  const h = harness();
  assert.equal(h.els['quick-install-row'].hidden, true);
  assert.equal(h.els['account-settings-install'].hidden, true);
  assert.equal(h.els['ios-install-guide'].hidden, true);
});

test('#2553 신호가 오면 설정에는 바로, 담기 창에는 첫 순간을 담은 뒤부터 보인다', () => {
  const h = harness({ momentCount: 0 });
  const event = h.promptEvent();
  h.fakeWindow.dispatch('beforeinstallprompt', event);
  assert.equal(event.prevented, true, '브라우저 기본 설치 안내를 막고 우리 단추로 미룬다');
  assert.equal(h.els['account-settings-install'].hidden, false, '설정 묶음이 보인다');
  assert.equal(h.els['settings-install-row'].hidden, false, '설정 단추가 보인다');
  assert.equal(h.els['settings-install-note'].hidden, false, '설정 안내 글이 보인다');
  assert.equal(h.els['quick-install-row'].hidden, true, '순간이 하나도 없으면 담기 창 줄은 아직 숨는다');
  h.setMoments(1);
  h.api.render();
  assert.equal(h.els['quick-install-row'].hidden, false, '첫 순간을 담은 뒤 단추 줄이 보인다');
  assert.equal(h.els['quick-install-text'].textContent, INSTALL_ROW_TEXT);
  assert.equal(h.els['quick-install-hint'].hidden, true, '글 한 줄 안내는 단추 줄과 겹쳐 보이지 않는다');
});

test('#2553 단추를 누르면 브라우저 설치 확인이 뜨고 신호는 한 번만 쓴다', async () => {
  const h = harness({ momentCount: 2 });
  const event = h.promptEvent();
  h.fakeWindow.dispatch('beforeinstallprompt', event);
  h.els['quick-install-button'].onclick();
  await tick(); await tick();
  assert.equal(event.prompted, true, 'prompt()를 불렀다');
  assert.equal(h.els['quick-install-row'].hidden, true, '쓴 신호로는 다시 보이지 않는다');
});

test('#2553 닫으면 기기에 기억해 다음에도 보이지 않는다', () => {
  const file = new Map();
  const h = harness({ momentCount: 1, storageFile: file });
  h.fakeWindow.dispatch('beforeinstallprompt', h.promptEvent());
  h.els['quick-install-close'].onclick();
  assert.equal(file.get(INSTALL_PROMPT_DISMISSED_KEY), '1', '닫은 사실을 기기에 기억한다');
  assert.equal(h.els['quick-install-row'].hidden, true);
  assert.equal(h.els['account-settings-install'].hidden, true, '설정 단추도 함께 숨는다');
  const next = harness({ momentCount: 1, storageFile: file });
  next.fakeWindow.dispatch('beforeinstallprompt', next.promptEvent());
  assert.equal(next.els['quick-install-row'].hidden, true, '새로 열어도 다시 보이지 않는다');
  assert.equal(next.els['account-settings-install'].hidden, true);
});

test('#2553 설치가 끝난 뒤 처음 열 때 한 번만 공유 안내를 띄운다', () => {
  const file = new Map();
  const h = harness({ standalone: false, storageFile: file });
  h.fakeWindow.dispatch('appinstalled', {});
  assert.equal(file.get(INSTALL_JUST_INSTALLED_KEY), '1', '설치 사실을 기억한다');
  assert.deepEqual(h.calls.notify, [], '설치한 창이 아닌 동안에는 띄우지 않는다');
  const opened = harness({ standalone: true, storageFile: file });
  assert.deepEqual(opened.calls.notify, [INSTALL_WELCOME_TEXT], '설치한 창으로 처음 열면 한 번 안내한다');
  assert.equal(file.get(INSTALL_WELCOMED_KEY), '1');
  assert.equal(file.has(INSTALL_JUST_INSTALLED_KEY), false, '설치 표시는 지운다');
  opened.api.render();
  assert.deepEqual(opened.calls.notify, [INSTALL_WELCOME_TEXT], '두 번 띄우지 않는다');
});

test('#2553 아이폰 사파리에서는 단추 대신 홈 화면에 추가 그림 안내를 보인다', () => {
  const h = harness({ userAgent: IOS_SAFARI, standalone: false });
  assert.equal(h.els['account-settings-install'].hidden, false, '설정 묶음이 보인다');
  assert.equal(h.els['ios-install-guide'].hidden, false, '그림 안내가 보인다');
  assert.equal(h.els['ios-install-note'].hidden, false);
  assert.equal(h.els['settings-install-row'].hidden, true, '설치 단추는 보이지 않는다');
  assert.equal(h.els['settings-install-note'].hidden, true);
  const installed = harness({ userAgent: IOS_SAFARI, standalone: true });
  assert.equal(installed.els['account-settings-install'].hidden, true, '이미 설치했으면 그림도 보이지 않는다');
});
