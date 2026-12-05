// #480 L13: 날짜 표기 한 벌 — 책·보드·지도·첫 화면뿐 아니라 내 트리(보관함)·둘러보기·공유 목록·
// 보관 파일도 같은 설정(dateStyle)을 따른다. 그리고 '받아서 location.reload() 하는' 새 코드는 만들지 않는다.
// 전: 공유 목록은 toLocaleDateString('ko-KR'), 둘러보기는 String(createdAt).slice(0,10),
//     보관 파일은 toLocaleString('ko-KR')이라 세 표기(점·줄표·한글) 어디에도 맞지 않았다.
// 후: 모두 formatDisplayDate(값, 설정) 한 벌을 지난다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formatDisplayDate } from '../public/v41/book-usability.mjs';
import { normalizeDateStyle } from '../public/v41/domain.mjs';
import { createMessages } from '../public/v41/shell/messages.mjs';
const ISO = '2026-11-10T09:30:00.000Z';

// 세 표기가 실제로 서로 다른 문자열을 만든다(이 시험이 문자열 고정이 아님을 보인다).
test('한 벌: 같은 값이 세 표기로 다르게 적힌다', () => {
  const dotted = formatDisplayDate(ISO, 'dot');
  const dashed = formatDisplayDate(ISO, 'dash');
  const long = formatDisplayDate(ISO, 'long');
  assert.equal(dotted, '2026. 11. 10');
  assert.equal(dashed, '2026-11-10');
  assert.equal(long, '11월 10일');
  assert.notEqual(dotted, dashed, '점과 줄표는 다른 문자열이다');
  assert.equal(normalizeDateStyle(undefined), 'dot', '설정이 없으면 점 표기(기본)');
});

function fakeElement(extra = {}) {
  return Object.assign({
    value: '', textContent: '', hidden: false, open: false, disabled: false, checked: false, classList: { items:new Set(), add(...v){v.forEach(x=>this.items.add(x))}, remove(...v){v.forEach(x=>this.items.delete(x))}, toggle(v,on){if(on===undefined)on=!this.items.has(v);on?this.items.add(v):this.items.delete(v);return on}, contains(v){return this.items.has(v)} },
    children: [], attrs: {}, dataset: {}, className: '', selectedOptions: [{ textContent: '' }],
    addEventListener() {}, setAttribute(n, v) { this.attrs[n] = v; }, getAttribute(n) { return this.attrs[n] ?? null; },
    replaceChildren(...k) { this.children = k; }, append(...k) { this.children.push(...k); },
    querySelector: () => fakeElement(), querySelectorAll: () => [], close() { this.open = false; }, showModal() { this.open = true; }
  }, extra);
}

// 공유 목록·공유 미리보기의 날짜가 설정을 따르는지: 실제 createMessages를 돌려 DOM 글자를 읽는다.
function messagesHarness({ dateStyle = 'dot', communityScreen, mountCommunity } = {}) {
  const saved = {};
  for (const key of ['window', 'document', 'location', 'addEventListener']) { saved[key] = globalThis[key]; delete globalThis[key]; }
  const els = {};
  const messageListeners = [];
  globalThis.addEventListener = (type, listener) => { if (type === 'message') messageListeners.push(listener); };
  globalThis.location = { origin: 'https://example.test', hostname: 'lovetree-4-0.pages.dev', hash: '' };
  globalThis.document = { createElement: () => fakeElement(), createElementNS: (ns, tag) => fakeElement({ tagName: String(tag), namespaceURI: String(ns) }), querySelectorAll: () => [] };
  globalThis.window = { LT41: { tree: { id: 'tree1', title: '윤슬', moments: [] }, momentId: 'm1' } };
  const get = (id) => (els[id] ||= fakeElement({ id }));
  const messages = createMessages({
    $: get,
    communityScreen, mountCommunity,
    getCurrent: () => 'track59-sketchbook.html',
    setCurrent: () => {},
    getModel: () => globalThis.window.LT41,
    getSource: () => 'server',
    getMember: () => ({ snapshot: () => ({ owned: true, writable: true, dirty: false }) }),
    getDateStyle: () => dateStyle,
    shareApi: {
      list: async () => ({ ok: true, shares: [{ id: 's1', view: 'book', treeId: 'tree1', status: 'active', createdAt: ISO }] }),
      preview: async () => ({ ok: true, preview: { previewToken: 'tok', tree: { title: '윤슬', moments: [{ id: 'm1', title: '첫 순간', emotion: '설렘', date: ISO }] } } }),
      create: async () => ({ ok: true, share: { id: 's2' } }),
      setDiscoverable: async () => ({ ok: true }), revoke: async () => ({ ok: true }),
      getTreeDiscover: async () => ({ ok: true, discover: false }), setTreeDiscover: async () => ({ ok: true }) // 261116 결정 — 질문 창·공유 판 스위치가 쓰는 discover 한 벌
    },
    notify: () => {}, panel: () => {}, show: () => {}, links: () => {}, writeLocation: () => {}, choose: () => {},
    openEditor: () => {}, openLoginStart: () => {}, openAccountMenu: () => {}, sample: () => {},
    applyTheme: () => {}, paintThemeControls: () => {}, viewForFile: () => 'book',
    exampleTree: { id: 'example', moments: [] }, journey: {}, getShareDefaults: () => ({ view: 'book', discover: false })
  });
  return { els, get, messages, utils: messages, messageListeners, restore() { for (const k of Object.keys(saved)) { if (saved[k] === undefined) delete globalThis[k]; else globalThis[k] = saved[k]; } } };
}

for (const style of ['dot', 'dash', 'long']) {
  test(`공유 목록: 만든 날짜가 설정(${style})을 따른다(전: 늘 ko-KR)`, async () => {
    const h = messagesHarness({ dateStyle: style });
    try {
      h.utils.openSharePanel();
      await new Promise((r) => setTimeout(r, 0));
      const host = h.get('share-list');
      // 행은 여러 겹(행 > 세부 > 버튼)이라 글자를 모두 모아 읽는다.
      const walk = (node) => [node.textContent || '', ...(node.children || []).flatMap(walk)].join(' ');
      const text = (host.children || []).map(walk).join(' ');
      assert.ok(text.includes(formatDisplayDate(ISO, style)), `"${formatDisplayDate(ISO, style)}"가 보여야 한다`);
      assert.ok(!/2026\.\s*11\.\s*10\./.test(text) || style === 'dot', '다른 표기가 섞이지 않는다');
      assert.ok(!text.includes('오전') && !text.includes('오후'), 'ko-KR 로케일 문자열(오전/오후)이 남지 않는다');
    } finally { h.restore(); }
  });

  test(`공유 미리보기: 순간 날짜가 설정(${style})을 따른다(전: 저장된 ISO 그대로)`, async () => {
    const h = messagesHarness({ dateStyle: style });
    try {
      h.get('share-moment').value = 'm1';
      h.get('share-view').value = 'book';
      await h.get('share-preview').onclick();
      const items = h.get('share-preview-moments').children || [];
      const text = items.map((li) => li.textContent).join(' ');
      assert.ok(text.includes(formatDisplayDate(ISO, style)), `"${formatDisplayDate(ISO, style)}"가 보여야 한다`);
      assert.ok(!text.includes('2026-11-10T'), '원본 ISO 문자열이 그대로 나오지 않는다');
    } finally { h.restore(); }
  });
}

test('둘러보기 창에 계정 날짜 설정을 넘기고 화면 메시지 수신기는 한 번만 단다', async () => {
  let openCommunity;
  let loaded = 0;
  let options;
  const h = messagesHarness({
    dateStyle: 'long',
    communityScreen: { connect(load, mount) { openCommunity = async () => mount(await load(), () => 's1'); } },
    mountCommunity: () => { loaded++; return input => { options = input; }; }
  });
  try {
    assert.equal(loaded, 0);
    assert.equal(h.messageListeners.length, 1);
    await openCommunity();
    assert.equal(loaded, 1);
    assert.equal(options.getDateStyle(), 'long');
    assert.equal(options.getShareContext(), 's1');
    assert.equal(h.messageListeners.length, 1);
  } finally { h.restore(); }
});

test('둘러보기와 파일 올리기 모듈에는 별도 화면 메시지 수신기가 없다', () => {
  for (const file of ['community-panel.mjs', 'private-upload.mjs']) {
    const source = readFileSync(new URL('../public/v41/' + file, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /addEventListener\('message'/, file);
  }
});
