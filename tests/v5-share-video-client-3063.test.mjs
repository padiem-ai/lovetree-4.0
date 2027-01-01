// #3063 5.1 공유창의 영상만. 연결층이 mode 'video' 로 미리보기와 만들기를 보내고,
// 받은 사람의 응답에는 메모·쪽지·소개 글이 없다. 속마음도 함께는 방식 없이 지금 주소를 그대로 쓴다.
// 서버가 503 이면 메모 링크로 대신 만들지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { register } from 'node:module';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startV5Server } from './helpers/v5-server-2840.mjs';
import { editTreeBlurbs } from '../public/v41/domain.mjs';
import { SHARE_LIST_PAGE_SIZE } from '../server/share-list-pagination.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC = pathToFileURL(ROOT + 'public').href;
const PRODUCT = 'lovetree';
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s,c,n){if(s.startsWith('/v41/'))return {url:${JSON.stringify(PUBLIC)}+s,shortCircuit:true};return n(s,c)}`));

const NOTE = '쪽지비밀';
const MEMO = '순간 메모 비밀';
const INTRO = '소개글비밀';
const OPENING = '책머리비밀';
const LINE = '한줄비밀';
const UNAVAILABLE = '공유 주소를 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.';
const moment = (key) => ({ momentKey: key, id: 'dQw4w9WgXcQ', start: 3, hit: 4.5, end: 9, whole: false, out: false, note: NOTE, memo: '', shape: '하트', vertical: false, videoTitle: '영상 제목' });

function jsonRes(status, payload) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => String(name).toLowerCase() === 'content-type' ? 'application/json' : null },
    json: async () => payload
  };
}

async function boot(origin, pathname = '/v51/tree') {
  const jar = new Map();
  const sent = [];
  let gate = null;
  const store = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
  const context = vm.createContext({
    console, crypto: globalThis.crypto, btoa, atob, URL, Error, TypeError, RangeError, JSON, Promise, Date, Math, Array, Object, Set, Map, Number, String,
    setTimeout, clearTimeout, encodeURIComponent,
    localStorage: store(), sessionStorage: store(),
    location: { pathname, search: '', origin, assign() {} },
    fetch: async (url, init = {}) => {
      const method = String(init.method || 'GET').toUpperCase();
      const target = new URL(url, origin);
      let body;
      if (typeof init.body === 'string' && init.body) { try { body = JSON.parse(init.body); } catch { body = init.body; } }
      sent.push({ path: target.pathname, method, body });
      const send = async () => {
        const headers = { ...(init.headers || {}) };
        if (!['GET', 'HEAD'].includes(method) && !headers.origin && !headers.Origin) headers.origin = origin;
        const res = await fetch(target, { ...init, redirect: 'manual', headers: { ...headers, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } });
        for (const line of res.headers.getSetCookie()) { const [pair] = line.split(';'); const [k, v] = pair.split('='); if (v) jar.set(k, v); else jar.delete(k); }
        return res;
      };
      return gate?.({ path: target.pathname, search: target.search, method, body }, send) || send();
    }
  });
  for (const file of ['sample-api.js', 'server-api.js', 'account.js']) {
    vm.runInContext(await readFile(ROOT + 'public/v5/' + file, 'utf8'), context, { filename: file, importModuleDynamically: vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER });
  }
  const api = vm.runInContext('ServerApi', context);
  const login = async () => { const res = await context.fetch('/auth/login?next=%2Fv51%2F'); assert.equal(res.status, 302); };
  return {
    api, sent, login, context, account: vm.runInContext('account', context),
    gate(fn) { gate = fn; },
    raw: (url, init) => context.fetch(url, init),
    call: async (m, d) => { const v = await api.call(m, d); return v === undefined ? v : JSON.parse(JSON.stringify(v)); }
  };
}

async function plant(server, a) {
  await a.login();
  await a.call('current');
  const { key } = await a.call('save', { tree: { name: '영상 트리', skin: 'mind', moments: [moment('aaaaaaaaaaa')] } });
  await a.api.saveExtras(key, {
    memoOpen: true,
    moments: { aaaaaaaaaaa: { memo: MEMO } },
    looks: { board: { words: ['보드 비밀'], ties: [{ id: 't1', why: '실 까닭' }] } }
  });
  const row = await server.workspace('subject-a');
  const doc = structuredClone(row.doc);
  doc.trees = doc.trees.map((tree) => tree.id === key ? editTreeBlurbs(tree, { intro: INTRO, bookOpening: OPENING, shareLine: LINE }) : tree);
  const saved = await server.repo.commit({ productId: PRODUCT, subjectId: 'subject-a', doc, expectedRevision: row.revision, clientKey: 'video-intro', requestHash: 'video-intro' });
  assert.equal(saved.status, 'saved');
  return key;
}

function posts(sent, from, path) {
  return sent.slice(from).filter((row) => row.method === 'POST' && row.path === path);
}

test('#3063 5.1 영상만: 연결층이 mode video 로 만들고, 받은 응답에 메모·쪽지·소개 글이 없다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const a = await boot(server.origin);
  const key = await plant(server, a);
  const memoFrom = a.sent.length;
  const memoId = await a.api.shareTree(key);
  assert.match(memoId, /^[\w-]{20,64}$/);
  for (const row of [...posts(a.sent, memoFrom, '/api/shares/preview'), ...posts(a.sent, memoFrom, '/api/shares')]) {
    assert.equal(Object.hasOwn(row.body, 'mode'), false, '속마음도 함께는 방식을 보내지 않는다');
  }
  const againFrom = a.sent.length;
  assert.equal(await a.api.shareTree(key), memoId, '이미 있는 메모 링크를 그대로 쓴다');
  assert.equal(posts(a.sent, againFrom, '/api/shares').length, 0);

  const videoFrom = a.sent.length;
  const videoId = await a.api.shareTree(key, 'video');
  assert.notEqual(videoId, memoId, '영상만은 메모 링크를 돌려주지 않는다');
  const previews = posts(a.sent, videoFrom, '/api/shares/preview');
  const creates = posts(a.sent, videoFrom, '/api/shares');
  assert.equal(previews.length, 1);
  assert.equal(creates.length, 1);
  assert.equal(previews[0].body.mode, 'video');
  assert.equal(creates[0].body.mode, 'video');
  assert.equal(await a.api.shareTree(key, 'video'), videoId, '살아 있는 영상만 링크를 다시 준다');

  // 이 시험 서버의 공개 주소 지름길은 저장 트리를 그대로 준다. 받은 사람 응답은 운영과 같은 공유 읽기다.
  const guest = { subjectId: 'guest', clientIp: '127.0.0.1' };
  const memoRead = await server.shareService.read(memoId, guest);
  const videoRead = await server.shareService.read(videoId, guest);
  const memoExtras = await server.extrasService.readPublic({ shareId: memoId, viewerSubjectId: 'guest' });
  const videoExtras = await server.extrasService.readPublic({ shareId: videoId, viewerSubjectId: 'guest' });
  assert.equal(memoRead.tree.moments[0].note, NOTE, '이미 나눈 메모 링크의 쪽지는 그대로다');
  assert.equal(memoExtras.extras.moments.aaaaaaaaaaa.memo, MEMO);
  assert.equal(videoRead.share.mode, 'video');
  assert.equal(videoRead.tree.moments[0].note, '');
  assert.equal(videoExtras.extras.moments.aaaaaaaaaaa.memo, undefined);
  assert.deepEqual(videoExtras.extras.looks.board.words, []);
  const videoJson = JSON.stringify({ share: videoRead, extras: videoExtras });
  for (const secret of [NOTE, MEMO, INTRO, OPENING, LINE, '보드 비밀', '실 까닭']) {
    assert.equal(videoJson.includes(secret), false, secret);
  }
  const memoAgain = await (await fetch(server.origin + '/api/public/shares/' + memoId)).json();
  assert.equal(memoAgain.tree.moments[0].note, NOTE, '영상만 링크를 만들어도 메모 링크 내용은 바뀌지 않는다');
});

async function listedTrees(a) {
  const res = await a.raw('/api/community/me/public-trees');
  assert.equal(res.status, 200);
  const body = await res.json();
  return Array.isArray(body?.trees) ? body.trees : [];
}

function commentPaths(sent, from) {
  return sent.slice(from).filter((row) => row.path.includes('/comments')).map((row) => row.path);
}

test('#3063 영상만 링크만 있을 때 속마음도 함께는 그 링크를 다시 쓰지 않고, 둘 다 있으면 각 방식을 다시 연다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const a = await boot(server.origin);
  const key = await plant(server, a);
  const guest = { subjectId: 'guest', clientIp: '127.0.0.1' };

  const videoId = await a.api.shareTree(key, 'video');
  const listedVideo = await listedTrees(a);
  assert.equal(listedVideo.length, 1);
  assert.equal(listedVideo[0].shareId, videoId);
  assert.equal(listedVideo[0].mode, 'video', '목록이 영상만 주소를 방식과 함께 알려 준다');
  assert.equal(await a.api.shareOf(key), videoId, '댓글·마음이 쓰는 주소 고르기는 영상만 주소를 그대로 준다');
  const commentFrom = a.sent.length;
  try { await a.call('comments', { treeKey: key, momentKey: 'aaaaaaaaaaa' }); } catch { /* 주소만 본다 */ }
  assert.ok(commentPaths(a.sent, commentFrom).some((path) => path.includes(videoId)), '댓글은 목록이 고른 영상만 주소를 쓴다');

  const memoFrom = a.sent.length;
  const memoId = await a.api.shareTree(key);
  assert.notEqual(memoId, videoId, '속마음도 함께는 영상만 링크를 돌려주지 않는다');
  const memoPosts = [...posts(a.sent, memoFrom, '/api/shares/preview'), ...posts(a.sent, memoFrom, '/api/shares')];
  assert.equal(memoPosts.length >= 1, true);
  assert.equal(memoPosts.every((row) => !Object.hasOwn(row.body, 'mode')), true, '메모 링크는 방식을 보내지 않는다');
  const memoRead = await server.shareService.read(memoId, guest);
  const videoRead = await server.shareService.read(videoId, guest);
  assert.equal(memoRead.tree.moments[0].note, NOTE);
  assert.equal(videoRead.tree.moments[0].note, '');
  assert.equal(videoRead.share.mode, 'video');

  const againFrom = a.sent.length;
  assert.equal(await a.api.shareTree(key), memoId, '살아 있는 메모 링크를 그대로 쓴다');
  assert.equal(posts(a.sent, againFrom, '/api/shares').length, 0);
  assert.equal(await a.api.shareTree(key, 'video'), videoId, '살아 있는 영상만 링크를 그대로 준다');
  assert.equal(await a.api.shareTree(key), memoId, '둘 다 있을 때 속마음도 함께를 다시 열면 메모 링크다');

  const listedBoth = await listedTrees(a);
  assert.equal(listedBoth.length, 1);
  assert.equal(listedBoth[0].shareId, memoId, '목록은 메모 링크를 먼저 고른다');
  assert.notEqual(listedBoth[0].mode, 'video');
  const bothFrom = a.sent.length;
  try { await a.call('comments', { treeKey: key, momentKey: 'aaaaaaaaaaa' }); } catch { /* 주소만 본다 */ }
  const bothPaths = commentPaths(a.sent, bothFrom);
  assert.ok(bothPaths.some((path) => path.includes(memoId)), '댓글은 메모 링크가 있으면 그 주소를 쓴다');
  assert.equal(bothPaths.some((path) => path.includes(videoId)), false);

  assert.equal(await a.api.revokeShare(memoId), true);
  await assert.rejects(() => server.shareService.read(memoId, guest), (error) => error.status === 410 && error.code === 'share_revoked');
  const videoLeft = await server.shareService.read(videoId, guest);
  assert.equal(videoLeft.share.mode, 'video');
  assert.equal(videoLeft.tree.moments[0].note, '', '메모 링크만 취소하고 영상만 링크는 남긴다');
});

test('#3063 5.1 영상만: 서버가 503 이면 메모 링크를 대신 만들지 않는다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const a = await boot(server.origin);
  const key = await plant(server, a);
  a.gate(({ path, method, body }) => method === 'POST' && path === '/api/shares/preview' && body?.mode === 'video'
    ? jsonRes(503, { error: { code: 'share_unavailable', message: UNAVAILABLE } })
    : null);
  const from = a.sent.length;
  await assert.rejects(() => a.api.shareTree(key, 'video'), (error) => error.status === 503 && error.detail?.message === UNAVAILABLE);
  assert.equal(posts(a.sent, from, '/api/shares').length, 0, '미리보기가 거절되면 만들기를 보내지 않는다');
  assert.equal(posts(a.sent, from, '/api/shares/preview').every((row) => row.body.mode === 'video'), true);

  a.gate(({ path, method, body }) => method === 'POST' && path === '/api/shares' && body?.mode === 'video'
    ? jsonRes(503, { error: { code: 'share_unavailable', message: UNAVAILABLE } })
    : null);
  const createFrom = a.sent.length;
  await assert.rejects(() => a.api.shareTree(key, 'video'), (error) => error.status === 503 && error.detail?.message === UNAVAILABLE);
  const creates = posts(a.sent, createFrom, '/api/shares');
  assert.equal(creates.length, 1);
  assert.equal(creates[0].body.mode, 'video', '거절 뒤 방식 없는 만들기로 넘어가지 않는다');
});

function element() {
  const el = {
    hidden: false, open: false, textContent: '', src: '', value: '', dataset: {}, children: [], _attr: {},
    classList: { add() {}, remove() {} },
    setAttribute(name, value) { this._attr[name] = value; },
    getAttribute(name) { return this._attr[name]; },
    removeAttribute() {},
    querySelector(sel) { return sel === '[data-share=revoke]' ? this.children.find((child) => child.dataset.share === 'revoke') || null : null; },
    querySelectorAll(sel) {
      if (sel === 'button') return this.children.filter((child) => child.tag === 'button');
      if (sel === '[data-share]') return this.children.filter((child) => child.dataset.share);
      return [];
    },
    addEventListener() {}, showModal() { this.open = true; }, close() { this.open = false; }, replaceChildren(...args) { this.textContent = args.filter((a) => typeof a === 'string').join(' '); }, focus() {}
  };
  return el;
}

async function loadShare(account) {
  const revoked = [], asked = [], shares = new Map();
  const nodes = new Map();
  const $ = (id) => { if (!nodes.has(id)) nodes.set(id, element()); return nodes.get(id); };
  const toasts = [];
  const calls = [];
  const copies = [];
  const box = $('share');
  for (const kind of ['link', 'kakao', 'x', 'telegram', 'facebook', 'threads', 'line', 'email', 'revoke', 'image']) {
    const b = element(); b.tag = 'button'; b.dataset.share = kind; box.children.push(b);
  }
  const context = vm.createContext({
    console, setTimeout, clearTimeout, encodeURIComponent, URL, JSON, Promise, Error, Object, Array, String, Math,
    matchMedia: () => ({ matches: false }), navigator: { clipboard: { writeText: async (text) => { copies.push(text); } } }, location: { origin: 'http://localhost' },
    window: new EventTarget(), $ , T: (key) => key,
    LT: { toast: (message) => { toasts.push(message); }, ask: async (text) => { asked.push(text); return account.sure === true; }, el: element, copy() {} },
    account: {
      shareStamp: () => '',
      treeAccess: account.treeAccess ?? (async (treeId) => ({ visibility: calls.length && !account.fail ? 'public' : 'private', discover: false,
        activeShares: [...shares.values()].filter(row => row.treeId === treeId && !revoked.includes(row.id)) })),
      listMyShares: async () => [...shares.values()].filter((row) => !revoked.includes(row.id)),
      shareTree: async (...args) => {
        calls.push(args);
        if (account.fail) throw account.fail;
        const [treeId, mode] = args;
        const id = (mode === 'video' ? account.videoId : account.memoId) || 'sharevideovideovideovideo1';
        shares.set(id, { id, treeId, ...(mode === 'video' ? { mode } : {}), status: 'active', revokedAt: null });
        return id;
      },
      saveShareState: async () => ({}), saveTreeExtras: async () => ({}), shareState: async () => null,
      revokeShare: async (id) => { revoked.push(id); return true; }
    },
    LEMONS: ['wave'],
    ServerApi: { notifySanction() {} },
    Cheer: { sends: () => false, marks: () => [], picture: async () => ({ toDataURL: () => 'data:image/jpeg,x' }) },
    ShareArt: { draw: async () => ({ toDataURL: () => 'data:image/jpeg,x' }) },
    Invite: { fill() {}, said: () => '', watch() {}, link: () => '' },
    Arcade: { idOf: () => '', displayName: () => '' }
  });
  vm.runInContext(await readFile(ROOT + 'public/v51/share.js', 'utf8'), context, { filename: 'share.js' });
  const click = async (kind) => {
    const b = box.children.find((child) => child.dataset.share === kind);
    b.onclick();
    for (let i = 0; i < 12; i += 1) await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  return { Share: vm.runInContext('Share', context), toasts, calls, copies, revoked, box, click, nodes };
}

const treeOf = (extra) => ({ key: 'tree-1', mine: true, name: '영상 트리', moments: [{ momentKey: 'aaaaaaaaaaa', out: false, memo: MEMO, note: NOTE }], looks: {}, ...extra });

for (const oldFirst of [true, false]) {
  test(`#3213 5.1 같은 트리 공유창 재열기: ${oldFirst ? '이전 창 성공 뒤 새 창 실패' : '새 창 성공 뒤 이전 창 실패'}`, async () => {
    const tree = treeOf(), reads = [];
    const ui = await loadShare({
      treeAccess: treeId => new Promise((resolve, reject) => reads.push({ treeId, resolve, reject }))
    });
    await ui.Share.open(tree);
    assert.equal(ui.box.open, true);
    ui.box.close();
    assert.equal(ui.box.open, false);
    await ui.Share.open(tree);
    assert.equal(ui.box.open, true);
    assert.deepEqual(reads.map(r => r.treeId), [tree.key, tree.key]);

    const range = ui.nodes.get('shareRange');
    const [success, failure] = oldFirst ? reads : [reads[1], reads[0]];
    success.resolve({ visibility: 'public', discover: true, activeShares: [
      { id: 'sharevideovideovideovideo1', treeId: tree.key, status: 'active', mode: 'video' }
    ] });
    await new Promise(setImmediate);
    const afterSuccess = [range.hidden, range.textContent];
    failure.reject(new Error('offline'));
    await new Promise(setImmediate);
    assert.deepEqual([range.hidden, range.textContent], [false, oldFirst ? 'visUnknown' : 'public']);
    assert.deepEqual(afterSuccess, oldFirst ? [true, ''] : [false, 'public']);
  });
}

test('#3063 5.1 공유창: 여는 것만으로는 링크를 만들지 않고, [링크 복사]를 누른 때에만 영상만 mode video 로 만든다', async () => {
  const ui = await loadShare({});
  await ui.Share.open(treeOf());
  assert.deepEqual(ui.calls, [], '창을 여는 것만으로는 shareTree 를 부르지 않는다');
  assert.equal(ui.Share.shareId, '');
  assert.equal(ui.Share.url, '');
  assert.equal(ui.box.open, true, '창은 열린다');
  await ui.click('link');
  assert.deepEqual(ui.calls.at(-1), ['tree-1', 'video']);
  assert.equal(ui.Share.shareId, 'sharevideovideovideovideo1');
  assert.ok(ui.copies.some(text => text.includes(ui.Share.shareId)), '활성 주소를 확인하고 실제로 복사한다');

  const memo = await loadShare({});
  await memo.Share.open(treeOf({ memoOpen: true }));
  assert.deepEqual(memo.calls, [], '속마음도 함께도 여는 것만으로는 만들지 않는다');
  await memo.click('link');
  assert.deepEqual(memo.calls.at(-1), ['tree-1'], '속마음도 함께는 지금처럼 방식 없이 만든다');

  const plain = await loadShare({});
  await plain.Share.open({ key: 'tree-1', mine: true, name: '글 없는 트리', moments: [{ momentKey: 'aaaaaaaaaaa', out: false, memo: '' }] });
  assert.deepEqual(plain.calls, []);
  await plain.click('link');
  assert.deepEqual(plain.calls.at(-1), ['tree-1'], '고르는 칸이 없으면 지금 길을 쓴다');

  const fail = Object.assign(new Error('503'), { status: 503, detail: { message: UNAVAILABLE } });
  const denied = await loadShare({ fail });
  await denied.Share.open(treeOf());
  await denied.click('link');
  assert.deepEqual(denied.calls, [['tree-1', 'video']], '503 뒤에 방식 없는 만들기를 다시 부르지 않는다');
  assert.equal(denied.Share.shareId, '', '실패하면 링크가 없는 그대로다');
  assert.equal(denied.box.open, true, '실패를 창 안에 알리고 다시 누를 수 있게 창을 닫지 않는다');
  assert.equal(denied.nodes.get('shareFail').hidden, false);
  assert.equal(denied.nodes.get('shareFail').textContent, UNAVAILABLE);
  assert.deepEqual(denied.copies, [], '실패했는데 복사한 것처럼 하지 않는다');
  assert.deepEqual(denied.toasts, [], '실패했는데 성공 알림을 띄우지 않는다');

  const videoId = 'videovideovideovideovideo1';
  const memoId = 'memomemomemomemomemomemo1';
  const stay = await loadShare({ videoId, memoId });
  await stay.Share.open(treeOf());
  await stay.click('link');
  await stay.click('revoke');
  assert.deepEqual([stay.revoked, stay.Share.shareId], [[], videoId], '확인을 그만두면 거두지 않는다(#3209)');

  const videoUi = await loadShare({ videoId, memoId, sure: true });
  await videoUi.Share.open(treeOf());
  await videoUi.click('link');
  assert.equal(videoUi.Share.shareId, videoId);
  await videoUi.click('revoke');
  assert.deepEqual(videoUi.revoked, [videoId], '영상만을 보고 있으면 그 링크만 취소한다');

  const memoUi = await loadShare({ videoId, memoId, sure: true });
  await memoUi.Share.open(treeOf({ memoOpen: true }));
  await memoUi.click('link');
  assert.equal(memoUi.Share.shareId, memoId);
  await memoUi.click('revoke');
  assert.deepEqual(memoUi.revoked, [memoId], '속마음도 함께를 보고 있으면 그 링크만 취소한다');
});

test('#3213 나만 보기는 일반·영상 주소를 동시에 닫고 다시 공유하면 다른 주소를 준다', async (t) => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const a = await boot(server.origin);
  const key = await plant(server, a);
  const ids = [await a.api.shareTree(key), await a.api.shareTree(key, 'video')];
  assert.equal(new Set(ids).size, 2);
  const visibility = '/api/trees/' + key + '/visibility';
  const read = (id) => fetch(server.origin + '/api/public/shares/' + id);
  // 예전 요청은 링크 자체로 읽는 권한을 바꾸지 않는다.
  const result = await a.raw(visibility, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ visibility: 'private' }) });
  assert.equal(result.status, 200);
  for (const id of ids) assert.equal((await read(id)).status, 200);
  const mark = a.sent.length;
  await a.call('open', { treeKey: key, on: false });
  assert.deepEqual(a.sent.slice(mark).filter(r => r.method !== 'GET'), [
    { path: visibility, method: 'PUT', body: { visibility: 'private', closeLinks: true } }
  ]);
  const active = await a.api.getTreeVisibility(key);
  assert.deepEqual([active.visibility, active.discover, active.activeShares.length], ['private', false, 0]);
  const fresh = await a.api.shareTree(key, 'video');
  assert.ok(fresh && !ids.includes(fresh));
  assert.equal((await read(fresh)).status, 200);
  for (const id of ids) assert.equal((await read(id)).status, 410);
});

for (const version of ['v5', 'v51']) {
  test(`#3213 ${version} treeAccess는 매번 해당 트리의 활성 주소를 확인하고 기존 공개 조회는 그대로 둔다`, async t => {
    const server = await startV5Server({ root: ROOT + 'public' });
    t.after(() => server.close());
    const a = await boot(server.origin, `/${version}/tree`);
    const key = await plant(server, a);
    const path = `/api/trees/${key}/visibility`;
    const id = await a.account.shareTree(key);
    const queries = [];
    a.gate(r => { if (r.path === path) queries.push(r.search); });
    const old = await a.account.treeVisibility(key);
    assert.equal('activeShares' in old, version === 'v51');
    const access = await a.account.treeAccess(key);
    assert.deepEqual([access.visibility, access.discover, ...access.activeShares.map(r => r.id)], ['public', false, id]);
    await server.shareService.revoke('subject-a', id);
    assert.equal((await a.account.treeAccess(key)).activeShares.length, 0);
    assert.deepEqual(queries, [version === 'v51' ? '?active=1' : '', '?active=1', '?active=1']);
    const [row] = access.activeShares;
    for (const activeShares of [undefined, [{ ...row, treeId: 'other' }], [{ ...row, status: 'revoked' }], [{ ...row, id: 'bad' }]]) {
      a.gate(r => r.path === path && jsonRes(200, { treeId: key, ...access, activeShares }));
      await assert.rejects(a.account.treeAccess(key), { status: 503 });
    }
    const local = await boot(server.origin, `/${version}/tree`);
    local.gate(() => jsonRes(404, {}));
    assert.equal(await local.account.treeAccess(key), null);
  });
}

async function publishPlanted(a, key) {
  // 심기 완료 후 공개를 요청하는 처리만 실행한다. 그림과 이동은 만들지 않는다.
  let publish;
  const node = () => ({ ...element(), style: {}, append() {}, prepend() {} });
  Object.assign(a.context, {
    Store: { nick: 'owner', trees: [] }, readJson: () => ({}), storeLocal() {}, isSanctionError: () => false,
    innerHeight: 800, innerWidth: 390, reduced: () => true, cancelAnimationFrame() {}, addEventListener() {},
    document: { createElementNS: node }, $: node, T: k => k,
    LT: { el: node, lemon() {}, quiet() {}, toast() {}, swap() {}, button(_cls, label, action) {
      if (label === 'plantPublicly') publish = action;
      return node();
    } }
  });
  vm.runInContext(await readFile(ROOT + 'public/v51/plant.js', 'utf8'), a.context, { filename: 'plant.js' });
  vm.runInContext('Planting', a.context).start({ name: '영상 트리', moments: [] }, async () => key);
  await publish();
}

test('#3213 심기 공개 요청이 실패하면 다시 읽고 다른 창의 주소를 닫지 않는다', async t => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const a = await boot(server.origin), b = await boot(server.origin);
  const key = await plant(server, a);
  await b.login(); await b.call('current');
  let other, reads = 0;
  a.gate(({ method, path, search }) => {
    if (method === 'GET' && path === `/api/trees/${key}/visibility` && search === '?active=1' && ++reads === 1) {
      return b.account.shareTree(key).then(id => {
        other = id;
        return jsonRes(503, { error: { code: 'share_unavailable' } });
      });
    }
  });
  await publishPlanted(a, key);
  assert.ok(other);
  assert.equal(a.sent.some(r => r.body?.closeLinks), false);
  assert.ok(reads >= 2);
  assert.equal((await b.account.treeAccess(key)).activeShares[0].id, other);
  assert.equal((await a.raw('/api/public/shares/' + other)).status, 200);
});

for (const version of ['v5', 'v51']) {
  test(`#3213 ${version} shareStamp는 주소 닫기 직전과 응답 직후에만 바뀐다(실패 포함)`, async t => {
    const server = await startV5Server({ root: ROOT + 'public' });
    t.after(() => server.close());
    const a = await boot(server.origin, `/${version}/tree`), other = await boot(server.origin);
    const key = await plant(server, a), storage = a.context.localStorage;
    other.context.localStorage = storage;
    const stamp = () => other.account.shareStamp(key);
    const marks = [], write = storage.setItem;
    storage.setItem = (k, v) => {
      if (k.startsWith('lt:share-close:')) marks.push([k, v]);
      write(k, v);
    };
    const id = await a.account.shareTree(key);
    await a.account.setTreeVisibility(key, 'private');
    assert.equal(stamp(), '');
    assert.deepEqual(marks, []);
    for (const failed of [true, false]) {
      const before = stamp();
      let during;
      a.gate(({ body }) => {
        if (!body?.closeLinks) return;
        during = stamp();
        if (failed) return Promise.reject(new Error('offline'));
      });
      const close = a.account.open(key, false);
      if (failed) await assert.rejects(close, { status: 503 });
      else assert.equal(await close, true);
      assert.notEqual(during, before);
      assert.notEqual(stamp(), during);
      assert.deepEqual(marks.splice(0), [[`lt:share-close:${key}`, during], [`lt:share-close:${key}`, stamp()]]);
      for (const mark of [during, stamp()]) {
        assert.equal(typeof mark, 'string');
        assert.ok(mark && !mark.includes(id) && !mark.includes(key) && !mark.includes('/'));
      }
      assert.equal(a.account.shareStamp(key), stamp());
      assert.equal(a.account.shareStamp('another-tree'), '');
      assert.equal((await a.account.treeAccess(key)).activeShares.length, failed ? 1 : 0);
    }
    Object.defineProperty(a.context, 'localStorage', { get() { throw new Error('storage denied'); } });
    assert.equal(a.account.shareStamp(key), '');
    assert.equal(await a.account.open(key, false), true);
  });
}

const owner = { productId: PRODUCT, subjectId: 'subject-a' };
async function longHistory(server, a, key) {
  const limit = SHARE_LIST_PAGE_SIZE * 10;
  for (let i = 0; i < limit + 1; i++) {
    const shareId = String(i).padStart(24, 'h');
    await server.shareRepo.create({ ...owner, treeId: key, shareId, entryMomentId: 'aaaaaaaaaaa', view: 'book' });
    assert.equal((await server.shareRepo.revoke({ ...owner, shareId })).status, 'revoked');
  }
  const history = await a.account.listMyShares();
  assert.equal(history.partial, true);
  assert.equal(history.length, limit);
  assert.ok(history.every(r => r.status === 'revoked'));
}

for (const call of ['shareTree', 'open']) {
  test(`#3213 v5 ${call}: 취소 이력 열 쪽 뒤에 숨은 주소도 같은 번호로 쓴다`, async t => {
    const server = await startV5Server({ root: ROOT + 'public' });
    t.after(() => server.close());
    const a = await boot(server.origin, '/v5/tree');
    const key = await plant(server, a);
    const id = await a.account.shareTree(key);
    await a.account.setTreeVisibility(key, 'private'); // #2729: 비공개여도 옛 주소가 남아 있다.
    await longHistory(server, a, key);
    const mark = a.sent.length;
    const result = await a.account[call](key, ...(call === 'open' ? [true] : []));
    assert.equal(posts(a.sent, mark, '/api/shares').length, 0);
    assert.equal(result, call === 'open' ? true : id);
    const access = await a.account.treeAccess(key);
    assert.deepEqual(access.activeShares.map(r => r.id), [id]);
    assert.deepEqual([access.visibility, access.discover], call === 'open' ? ['public', true] : ['private', false]);
    const writes = a.sent.slice(mark).filter(r => r.method !== 'GET');
    assert.deepEqual(writes.map(r => r.body.shareId), call === 'open' ? [id, id] : []);
    assert.equal((await a.api.treeTies(key)).shares, 1);
    assert.equal((await a.raw('/api/public/shares/' + id)).status, 200);
    assert.equal(a.sent.slice(mark).some(r => r.path === '/api/shares'), false);
  });
}

test('#3213 v5 treeShare: 다른 창에서 닫은 주소는 캐시에서 꺼내지 않는다', async t => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const a = await boot(server.origin, '/v5/tree'), b = await boot(server.origin);
  const key = await plant(server, a);
  const id = await a.account.shareTree(key);
  assert.equal(await a.account.treeShare(key), id);
  await b.login(); await b.call('current');
  await b.account.open(key, false);
  assert.equal(await a.account.treeShare(key), '');
  const fresh = await b.account.shareTree(key);
  assert.notEqual(fresh, id);
  assert.equal(await a.account.treeShare(key), fresh);
  await b.account.setTreeVisibility(key, 'private');
  assert.equal(await a.account.treeShare(key), fresh, '#2729');
  assert.equal((await a.raw('/api/public/shares/' + id)).status, 410);
  assert.equal((await a.raw('/api/public/shares/' + fresh)).status, 200);
});

test('#3213 v5 활성 조회 실패는 빈 목록이 아니다. 취소 이력만 있으면 최초 발급은 가능하다', async t => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const a = await boot(server.origin, '/v5/tree');
  const key = await plant(server, a);
  await longHistory(server, a, key);
  const mark = a.sent.length;
  a.gate(r => r.search === '?active=1' && jsonRes(503, { error: { code: 'share_unavailable' } }));
  await assert.rejects(a.account.shareTree(key), { status: 503 });
  await assert.rejects(a.account.open(key, true), { status: 503 });
  await assert.rejects(a.account.treeShare(key), { status: 503 });
  assert.ok(a.sent.slice(mark).every(r => r.method === 'GET'));
  a.gate(null);
  const id = await a.account.shareTree(key);
  assert.equal(await a.account.shareTree(key), id);
  assert.equal(posts(a.sent, mark, '/api/shares').length, 1);
  assert.deepEqual(a.sent.slice(mark).filter(r => r.method === 'PUT').map(r => r.body), [{ visibility: 'public', shareId: id }]);
});

async function twoTabs(t, version) {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const a = await boot(server.origin, `/${version}/tree`);
  const key = await plant(server, a);
  const b = await boot(server.origin, version === 'v5' ? '/v51/tree' : '/v5/tree');
  b.context.localStorage = a.context.localStorage;
  await b.login(); await b.call('current');
  return { server, a, b, key };
}

for (const version of ['v5', 'v51']) {
  for (const call of ['shareTree', 'open']) {
    test(`#3213 ${version} ${call}: 첫 미리보기 처리가 늦어 다른 창이 먼저 닫았으면 발급하지 않는다`, async t => {
      const { a, b, key } = await twoTabs(t, version);
      let closed = false;
      a.gate(({ path }, send) => {
        if (path === '/api/shares/preview') return b.account.open(key, false).then(ok => {
          closed = ok;
          return send(); // 서버에도 닫기 뒤에 도착했으므로 유효한 미리보기다.
        });
      });
      const from = a.sent.length;
      await assert.rejects(call === 'open' ? a.account.open(key, true) : a.account.shareTree(key), { status: 409 });
      assert.ok(closed);
      assert.equal(posts(a.sent, from, '/api/shares').length, 0);
      assert.ok(a.sent.slice(from).every(r => r.method !== 'PUT'));
      const state = await b.account.treeAccess(key);
      assert.deepEqual([state.visibility, state.discover, state.activeShares.length], ['private', false, 0]);
    });
  }

  test(`#3213 ${version} 첫 발급 뒤 공개 전송을 기다리는 사이 닫으면 뒤늦은 쓰기를 보내지 않는다`, async t => {
    const { a, b, key } = await twoTabs(t, version);
    let closed = false;
    a.context.Agree = { async gate(_path, { body }) {
      if (body?.visibility === 'public') closed = await b.account.open(key, false);
      return true;
    } };
    await assert.rejects(a.account.open(key, true), { status: 409 });
    assert.ok(closed);
    assert.equal(a.sent.some(r => r.body?.visibility === 'public' || r.body?.discover), false);
    assert.equal((await b.account.treeAccess(key)).activeShares.length, 0);
  });

  test(`#3213 ${version} 마지막 활성 조회 응답이 늦으면 이미 닫힌 주소를 돌려주지 않는다`, async t => {
    const { a, b, key } = await twoTabs(t, version);
    let reads = 0;
    a.gate(({ search }, send) => {
      if (search === '?active=1' && ++reads === 2) return send().then(async response => {
        assert.equal((await response.clone().json()).activeShares.length, 1);
        await b.account.open(key, false);
        return response;
      });
    });
    await assert.rejects(a.account.shareTree(key), { status: 409 });
    assert.equal(reads, 2);
    assert.equal((await b.account.treeAccess(key)).activeShares.length, 0);
  });
}

test('#3213 5.1 두 쓰기 뒤 조회만 실패해도 다른 창에서 받은 주소를 거두지 않는다', async t => {
  const { a, b, key } = await twoTabs(t, 'v51');
  let listed = false, delivered;
  a.gate(({ search, body }) => {
    if (body?.discover === true) listed = true;
    if (listed && search === '?active=1') return (async () => {
      delivered ||= await b.account.shareTree(key);
      return jsonRes(503, { error: { code: 'share_unavailable' } });
    })();
  });
  await assert.rejects(a.account.open(key, true), { status: 503 });
  assert.ok(delivered);
  assert.equal(a.sent.some(r => r.method === 'DELETE' || r.body?.visibility === 'private'), false);
  const state = await b.account.treeAccess(key);
  assert.deepEqual([state.visibility, state.discover, ...state.activeShares.map(r => r.id)], ['public', true, delivered]);
  assert.equal((await b.raw('/api/public/shares/' + delivered)).status, 200);
});

test('#3213 5.1 심기 공개 응답만 잃은 사이 다른 창에서 공유했다면 그 공개 상태도 유지한다', async t => {
  const { a, b, key } = await twoTabs(t, 'v51');
  let other;
  a.gate(({ body }, send) => {
    if (body?.visibility === 'public') return send().then(async res => {
      assert.equal(res.status, 200);
      other = await b.account.shareTree(key, 'video');
      throw new Error('lost acknowledgement');
    });
  });
  await publishPlanted(a, key);
  assert.ok(other);
  assert.equal(a.sent.some(r => r.body?.visibility === 'private'), false);
  const state = await b.account.treeAccess(key);
  assert.equal(state.visibility, 'public');
  assert.ok(state.activeShares.some(r => r.id === other));
  assert.equal((await b.raw('/api/public/shares/' + other)).status, 200);
});

for (const phase of ['visibility', 'discover']) {
  test(`#3135 5.1 첫 ${phase} 쓰기 거절: 이번에 만든 주소 하나만 정리한다`, async t => {
    const { a, b, key } = await twoTabs(t, 'v51');
    a.gate(({ method, path, body }) => method === 'PUT' && path.endsWith('/' + phase) && body?.shareId
      && jsonRes(503, { error: { code: 'share_unavailable' } }));
    await assert.rejects(a.account.open(key, true), { status: 503 });
    assert.equal(a.sent.filter(r => r.method === 'DELETE').length, 1);
    assert.equal(a.sent.some(r => r.body?.closeLinks), false);
    const state = await b.account.treeAccess(key);
    assert.deepEqual([state.visibility, state.discover, state.activeShares.length], ['private', false, 0]);
  });
}

test('#3213 v5 활성 재조회는 다른 창에서 거둔 주소를 댓글 캐시에도 남기지 않는다', async t => {
  const { a, b, key } = await twoTabs(t, 'v5');
  const id = await a.account.shareTree(key);
  const comments = () => a.call('comments', { treeKey: key, momentKey: 'aaaaaaaaaaa' }).catch(() => null);
  const start = a.sent.length;
  await comments();
  assert.ok(commentPaths(a.sent, start).some(path => path.includes(id)));
  await b.account.open(key, false);
  assert.equal((await a.account.treeAccess(key)).activeShares.length, 0);
  const mark = a.sent.length;
  await comments();
  assert.deepEqual(commentPaths(a.sent, mark), []);
});

for (const phase of ['visibility', 'discover']) {
  test(`#3213 v5 이미 보낸 ${phase} 쓰기가 늦게 도착해도 나만 보기 뒤에 주소를 되살리지 않는다`, async t => {
    const { a, b, key } = await twoTabs(t, 'v5');
    let closed = false, result, id;
    a.gate(({ path, method, body }, send) => {
      if (method === 'PUT' && path.endsWith('/' + phase)) return (async () => {
        id = body.shareId;
        closed = await b.account.open(key, false);
        const res = await send(); // 전송 전 검사 이후에 닫혔다. 서버가 이 주소로만 허용해야 한다.
        result = res.status;
        return res;
      })();
    });
    await assert.rejects(a.account.open(key, true), { status: 409 });
    assert.ok(closed && id);
    assert.equal(result, 409);
    const state = await b.account.treeAccess(key);
    assert.deepEqual([state.visibility, state.discover, state.activeShares.length], ['private', false, 0]);
    assert.equal((await b.raw('/api/public/shares/' + id)).status, 410);
  });
}
