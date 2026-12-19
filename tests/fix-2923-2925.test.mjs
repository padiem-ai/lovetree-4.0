// #2923 말로 찾기 실패 화면(다시 해 보기·주소 안내), #2925 순간 공감 낙관적 반영·실패 되돌림.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createYoutubeSearch } from '../public/v41/shell/youtube-search.mjs';
import { mountMomentList } from '../public/v41/community-moment-list.mjs';
import { t } from '../public/v41/i18n/index.mjs';
import { fakeDocument } from './helpers/fake-dom.mjs';

const flush = async () => { for (let i = 0; i < 8; i += 1) await new Promise((resolve) => setImmediate(resolve)); };
const okJson = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

test('#2923 말로 찾기 503 실패: 다시 해 보기 단추가 입력 그대로 다시 보내고, 주소 붙여 넣기 안내는 그 아래', async () => {
  const doc = fakeDocument();
  doc.documentElement = { lang: 'ko' };
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    if (String(url).includes('/api/ai-assist/status')) return okJson({ ok: true, enabled: true, findEnabled: true });
    if (String(url).includes('/api/ai-assist/find')) {
      const body = JSON.parse(init.body || '{}');
      calls.push(body);
      if (calls.length === 1) return okJson({ error: { code: 'find_unavailable', message: '지금은 찾을 수 없어요.' } }, 503);
      return okJson({ items: [{ videoId: 'abc12345678', url: 'https://www.youtube.com/watch?v=abc12345678', title: '하츠투하츠 직캠', channel: '시험 채널', thumbnail: '', why: '' }], partial: false, dropped: 0 });
    }
    return okJson({ ok: true });
  };
  const search = createYoutubeSearch({ document: doc, fetchImpl, ensureWritable: () => true, onPick: () => {}, findContext: () => ({ tree_id: 't1' }), findStatusReady: () => true });
  const host = doc.createElement('div');
  search.mount(host);
  await flush();
  const input = doc.getElementById('quick-find-input');
  const button = doc.getElementById('quick-find-button');
  const status = doc.getElementById('quick-find-status');
  const retry = doc.getElementById('quick-find-retry');
  const guide = doc.getElementById('quick-find-paste-guide');
  const results = doc.getElementById('quick-find-results');
  assert.ok(input && button && status && retry && guide && results, '말로 찾기 칸과 재시도·안내 자리가 있다');
  assert.equal(retry.hidden, true, '처음에는 다시 해 보기 단추가 숨는다');
  input.value = '하츠투하츠 직캠';
  button.dispatch('click', {});
  await flush();
  assert.equal(status.textContent, t('assist.find.failed'));
  assert.ok(status.textContent.includes('지금은 말로 찾을 수 없어요'));
  assert.equal(retry.hidden, false, '실패하면 다시 해 보기 단추가 보인다');
  assert.equal(retry.textContent, '다시 해 보기');
  assert.equal(guide.hidden, false, '주소 붙여 넣기 안내가 보인다');
  assert.ok(guide.textContent.includes('주소를 붙여 넣어 주세요'));
  const order = status.parentNode.children.map((node) => node.id);
  assert.ok(order.indexOf('quick-find-status') < order.indexOf('quick-find-retry'), '안내 글 아래에 다시 해 보기');
  assert.ok(order.indexOf('quick-find-retry') < order.indexOf('quick-find-paste-guide'), '주소 붙여 넣기 안내는 다시 해 보기 아래');
  assert.deepEqual(calls.map((body) => body.query), ['하츠투하츠 직캠']);
  assert.equal(results.hidden, true, '실패 때는 결과가 비어 있다');
  retry.dispatch('click', {});
  await flush();
  assert.deepEqual(calls.map((body) => body.query), ['하츠투하츠 직캠', '하츠투하츠 직캠'], '같은 입력을 그대로 다시 보낸다');
  assert.equal(retry.hidden, true, '성공하면 다시 해 보기 단추를 거둔다');
  assert.equal(guide.hidden, true, '성공하면 주소 안내도 거둔다');
  assert.equal(results.hidden, false);
  assert.equal(results.children.length, 1, '두 번째 시도 결과 카드가 보인다');
});

test('#2936 말로 찾기 모호한 요청: 더 자세히 알려 달라는 안내·예시와 다시 해 보기, 주소 안내는 숨긴다', async () => {
  const doc = fakeDocument();
  doc.documentElement = { lang: 'ko' };
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    if (String(url).includes('/api/ai-assist/status')) return okJson({ ok: true, enabled: true, findEnabled: true });
    if (String(url).includes('/api/ai-assist/find')) {
      const body = JSON.parse(init.body || '{}');
      calls.push(body);
      if (calls.length === 1) return okJson({ status: 'clarify', clarify: true, items: [], partial: false, dropped: 0, example: '에이 콘서트 직캠' });
      return okJson({ items: [{ videoId: 'abc12345678', url: 'https://www.youtube.com/watch?v=abc12345678', title: '에이 콘서트 직캠', channel: '시험 채널', thumbnail: '', why: '' }], partial: false, dropped: 0 });
    }
    return okJson({ ok: true });
  };
  const search = createYoutubeSearch({ document: doc, fetchImpl, ensureWritable: () => true, onPick: () => {}, findContext: () => ({ tree_id: 't1' }), findStatusReady: () => true });
  const host = doc.createElement('div');
  search.mount(host);
  await flush();
  const input = doc.getElementById('quick-find-input');
  const button = doc.getElementById('quick-find-button');
  const status = doc.getElementById('quick-find-status');
  const retry = doc.getElementById('quick-find-retry');
  const guide = doc.getElementById('quick-find-paste-guide');
  const results = doc.getElementById('quick-find-results');
  input.value = '그때 그 무대';
  button.dispatch('click', {});
  await flush();
  assert.equal(status.textContent, t('assist.find.clarify') + ' ' + t('assist.find.clarifyExample', { example: '에이 콘서트 직캠' }));
  assert.ok(status.textContent.includes('누구의 어떤 무대인지 조금 더 알려 주세요'));
  assert.ok(status.textContent.includes('예: 에이 콘서트 직캠'));
  assert.equal(retry.hidden, false, '다시 해 보기 단추가 보인다');
  assert.equal(retry.textContent, '다시 해 보기');
  assert.equal(guide.hidden, true, '모호한 요청에는 주소 붙여 넣기 안내를 보이지 않는다');
  assert.equal(results.hidden, true, '결과 자리는 비어 있다');
  assert.equal(results.children.length, 0);
  retry.dispatch('click', {});
  await flush();
  assert.deepEqual(calls.map((body) => body.query), ['그때 그 무대', '그때 그 무대'], '다시 해 보기는 같은 입력을 다시 보낸다');
  assert.equal(results.hidden, false);
  assert.equal(retry.hidden, true);
});

test('#2925 사람 회원 트리 방문 순간 공감: 누르자마자 수·눌림이 바뀌고 서버 실패면 되돌린다', async () => {
  const makeNode = (tag) => {
    let text = '';
    const node = {
      tagName: String(tag || '').toUpperCase(), dataset: {}, attrs: {}, children: [], hidden: false,
      get textContent() { return text; },
      set textContent(value) { text = value == null ? '' : String(value); if (text === '') node.children = []; },
      setAttribute(name, value) { node.attrs[name] = String(value); },
      getAttribute(name) { return node.attrs[name] ?? null; },
      append(...kids) { for (const kid of kids) node.children.push(kid); },
      replaceChildren(...kids) { node.children = kids; },
      addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; },
      classList: { add() {}, remove() {}, toggle() {} }
    };
    return node;
  };
  const hadDocument = 'document' in globalThis;
  const before = globalThis.document;
  globalThis.document = { createElement: makeNode };
  try {
    let resolveReact;
    const api = {
      publicShare: async () => ({ ok: true, tree: { moments: [{ id: 'm1', title: '첫 순간' }] } }),
      momentStatsList: async () => ({ ok: true, stats: [{ momentId: 'm1', hearts: 7, aiHearts: 1, comments: 4, hearted: false }] }),
      momentReact: () => new Promise((resolve) => { resolveReact = resolve; })
    };
    const host = makeNode('div'); host.isConnected = true;
    const section = makeNode('section');
    mountMomentList({ section, host, api, shareId: 's'.repeat(24), when: (value) => value, countLabel: (label, n) => label + ' ' + n });
    await flush();
    const article = host.children[0];
    const heart = article.children[1].children[0];
    const count = () => heart.children.find((node) => node.tagName === 'SPAN' && /^\d+$/.test(node.textContent))?.textContent || '';
    const glyph = () => heart.children[0]?.textContent || '';
    assert.equal(heart.getAttribute('aria-pressed'), 'false');
    assert.equal(glyph(), '♡');
    assert.equal(count(), '7');
    // 누르자마자(서버 응답 전) 눌림·수·하트가 바뀐다.
    const first = heart.onclick();
    assert.equal(heart.getAttribute('aria-pressed'), 'true', '누르자마자 눌림');
    assert.equal(glyph(), '♥', '누르자마자 채운 하트');
    assert.equal(count(), '8', '누르자마자 수가 1 늘어난다');
    resolveReact({ ok: true, hearts: 8, aiHearts: 0, comments: 4, hearted: true });
    await first;
    assert.equal(count(), '8');
    // 서버 실패면 누르기 전으로 되돌린다.
    const second = heart.onclick();
    assert.equal(heart.getAttribute('aria-pressed'), 'false', '끄는 것도 바로');
    assert.equal(glyph(), '♡');
    assert.equal(count(), '7');
    resolveReact({ ok: false, status: 429, code: 'rate_limited', message: '조금 쉬었다가 다시 시도해 주세요.' });
    await second;
    assert.equal(heart.getAttribute('aria-pressed'), 'true', '실패하면 눌림을 되돌린다');
    assert.equal(glyph(), '♥', '실패하면 하트를 되돌린다');
    assert.equal(count(), '8', '실패하면 수를 되돌린다');
    const note = article.children[2];
    assert.equal(note.hidden, false);
    assert.match(note.textContent, /조금 쉬었다가/);
  } finally {
    if (hadDocument) globalThis.document = before; else delete globalThis.document;
  }
});
