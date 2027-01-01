// #3113 2단계: 트리와 순간 칸의 기준표가 코드와 맞고, 저장 길마다 고친 칸 말고는 그대로인지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { register } from 'node:module';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startV5Server } from './helpers/v5-server-2840.mjs';
import { validateState, editTree, editMoment, addMoment, removeMoment, moveMoment } from '../public/v41/domain.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC = pathToFileURL(ROOT + 'public').href;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s,c,n){if(s.startsWith('/v41/'))return {url:${JSON.stringify(PUBLIC)}+s,shortCircuit:true};return n(s,c)}`));

const PRODUCT = 'lovetree';
const TREE = 'treeRecord1';
const OTHER = 'treeOther11';
const ROOT_ID = 'mRoot111111';
const A = 'mChildA1111';
const B = 'mChildB1111';
const QUIET = 'mQuiet11111';
const OTHER_M = 'mOther11111';
const ADDED = 'mAdded11111';
const VIDEO = 'dQw4w9WgXcQ';
const YT = `https://www.youtube.com/watch?v=${VIDEO}`;
const CLOCK = '2026-12-01T00:00:00.000Z';
const DAY = '2026-12-01';
const ID_MAP = new Set(['spots', 'points', 'hubs', 'pins', 'kinds', 'fold', 'moments']);

const media = (vertical) => ({
  title: '영'.repeat(100), channel: '예시 채널', source: 'www.youtube.com',
  thumbnail: 'https://example.com/thumb.jpg', thumbnailUrl: 'https://example.com/thumb-url.jpg',
  poster: 'https://example.com/poster.jpg', image: 'https://example.com/image.jpg', authorName: '예시 이름',
  vertical, width: 1920, height: 1080
});

function looksOf(spotX = 10) {
  return {
    shown: [ROOT_ID, A, B], shownFrom: [ROOT_ID, A, B],
    seeOrder: 'day', fold: { [A]: 'o' }, pins: { [ROOT_ID]: 1 }, whys: ['까닭'],
    board: {
      spots: { [ROOT_ID]: [spotX, 20, 1], [A]: [30, 40, 2] },
      words: [{ text: '보드 글', x: 12, y: 14, z: 3, k: 1 }],
      pins: { [ROOT_ID]: 1, [A]: 2 }, kinds: { [ROOT_ID]: 0, [A]: 1 },
      ties: [{ a: ROOT_ID, b: A, why: '실 까닭' }], cut: [`${B}>${ROOT_ID}`],
      paper: 2, tone: 6, yarn: { c: 1, w: 1, dash: false }, lines: 1
    }
  };
}

function momentBase(id, parentId, extra) {
  return {
    id, parentId, links: [], createdAt: CLOCK, title: '순간', note: '한마디', emotion: '설렘', date: DAY,
    relation: parentId ? '이어진 이유' : '', url: YT, ...extra
  };
}

function buildState(prefs) {
  const root = momentBase(ROOT_ID, null, {
    title: '뿌리 순간', note: '가'.repeat(180), links: [A],
    startSeconds: 12, endSeconds: 34, mediaMetadata: media(false)
  });
  const childA = momentBase(A, ROOT_ID, {
    title: '가지 순간', note: '가지 한마디', links: [ROOT_ID], emotion: '그리움',
    startSeconds: 5, endSeconds: 9, mediaMetadata: media(false),
    x: 120, y: 80, rot: 12, pinStyle: 'round', cardStyle: 'note', color: 'rose',
    keywords: ['봄날'], dismissedTagSuggestions: ['지난제안'],
    scoutDraft: { editedFields: ['title'], draftStatus: 'ok' },
    memoryNotes: [{ date: DAY, text: '다시 본 마음' }],
    visitSource: { shareId: 'a'.repeat(24), momentId: ROOT_ID, label: '다녀온 순간' }
  });
  const childB = momentBase(B, ROOT_ID, {
    title: '끝 순간', note: '끝 한마디', emotion: '고마움', startSeconds: 20, endSeconds: 40, copiedFrom: ROOT_ID
  });
  const quiet = momentBase(QUIET, ROOT_ID, {
    title: '조용한 순간', note: '조용한 한마디', emotion: '즐거움',
    url: 'https://vimeo.com/123456789', platform: 'vimeo', videoId: '123456789',
    importedFrom: 'backup', visibility: 'private', public: false, private: true
  });
  delete quiet.startSeconds; delete quiet.endSeconds;
  const other = momentBase(OTHER_M, null, { title: '다른 순간', note: '다른 한마디', relation: '' });
  return {
    version: 1, prefs: { ...prefs, playlists: [{ id: 'pl-record', name: '기록 목록', moments: [ROOT_ID, A] }] },
    trees: [
      {
        id: TREE, subject: '기록나무', title: '가'.repeat(80), openView: 'book',
        coverMomentId: ROOT_ID, coverDesign: 'texture-1', coverMode: 'moment', coverScene: 1,
        inbox: false, createdAt: CLOCK, updatedAt: CLOCK,
        intro: '이 나무를 소개합니다', bookOpening: '책의 첫 장', shareLine: '함께 보는 한 줄',
        flyStyle: 'timeline',
        visitSource: { shareId: 'b'.repeat(24), handle: 'guest', title: '다녀간 나무' },
        paths: [{ id: 'pathRecord1', title: '봄길', reflection: '다시 본 길', emotion: '설렘', momentIds: [ROOT_ID, A], createdAt: CLOCK, updatedAt: CLOCK, public: false }],
        mapLayout: { views: { network: { points: { [ROOT_ID]: [0.2, 0.4] }, hubs: { h1: [0.5, 0.5] } }, tag: { points: { [A]: [0.3, 0.6] }, hubs: { h2: [0.4, 0.4] } } } },
        moments: [root, childA, childB, quiet]
      },
      {
        id: OTHER, subject: '다른나무', title: '다른 나무', openView: 'tree', coverMomentId: '', coverDesign: '',
        inbox: false, createdAt: CLOCK, updatedAt: CLOCK, moments: [other]
      }
    ]
  };
}

function buildExtras() {
  const tick = { line: 0, t: 1.5, who: '나' };
  const memo = '메모 첫째 줄\n' + '가'.repeat(170);
  return {
    skin: 'book', genre: 'music', memoOpen: true, memoTake: true, anniversaryDate: '2020-05-05', stayMomentKey: ROOT_ID,
    kind: 'basic', play: { name: '퀴즈', genre: 'music' }, looks: looksOf(),
    loose: [{ memoKey: 'looseMemo01', text: '떼어 둔 속마음', from: A }],
    moments: {
      [ROOT_ID]: { start: 12.25, hit: 12.5, end: 33.75, whole: false, out: false, memo, ticks: [tick], shape: '하트', vertical: false, people: ['친구'], year: 2024, at: 1700000000000 },
      [A]: { start: 5.2, hit: 6, end: 8.4, whole: false, out: false, memo, ticks: [{ ...tick }], shape: '별', vertical: true, people: ['친구'], year: 2024, at: 1700000000000 },
      [B]: { start: 20.5, hit: 21, end: 39.2, whole: false, out: true, memo: '끝 메모', shape: '물방울', vertical: false }
    }
  };
}

function rowsOf(md) {
  const rows = [];
  for (const line of md.split(/\n/)) {
    if (!line.startsWith('| `')) continue;
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    const name = cells[0]?.replace(/`/g, '') || '';
    const codes = [...(cells[6] || '').matchAll(/`([^`]+)`/g)].map((hit) => hit[1]);
    rows.push({
      name, key: name.split('.').pop(), places: cells[2] || '', cells: cells.length,
      file: codes.find((code) => code.includes('/')), snippet: codes.find((code) => !code.includes('/'))
    });
  }
  return rows;
}

function walk(value, parent, visit) {
  if (Array.isArray(value)) {
    value.forEach((item, index) => walk(item, parent + '[]', (key, child, path) => visit(key, child, path.replace('[]', `[${index}]`))));
    return;
  }
  if (!value || typeof value !== 'object') return;
  if (ID_MAP.has(parent)) {
    for (const [key, child] of Object.entries(value)) walk(child, 'id', (k, v, path) => visit(k, v, `${key}.${path}`));
    return;
  }
  for (const [key, child] of Object.entries(value)) visit(key, child, key);
}

function keysIn(value) {
  const found = new Set();
  const scan = (node, parent) => {
    if (Array.isArray(node)) { for (const item of node) scan(item, parent + '[]'); return; }
    if (!node || typeof node !== 'object') return;
    if (ID_MAP.has(parent)) { for (const child of Object.values(node)) scan(child, 'id'); return; }
    for (const [key, child] of Object.entries(node)) { found.add(key); scan(child, key); }
  };
  scan(value, '');
  return found;
}

function unknownKeys(value, allowed) {
  const bad = [];
  const scan = (node, parent, path) => {
    if (Array.isArray(node)) { node.forEach((item, index) => scan(item, parent + '[]', `${path}[${index}]`)); return; }
    if (!node || typeof node !== 'object') return;
    if (ID_MAP.has(parent)) { for (const [key, child] of Object.entries(node)) scan(child, 'id', `${path}.${key}`); return; }
    for (const [key, child] of Object.entries(node)) {
      if (!allowed.has(key)) bad.push(`${path}.${key}`);
      scan(child, key, `${path}.${key}`);
    }
  };
  scan(value, '', 'root');
  return bad;
}

function packTree(tree) {
  const copy = structuredClone(tree);
  delete copy.updatedAt;
  const moments = {};
  for (const moment of copy.moments) moments[moment.id] = moment;
  copy.moments = moments;
  return copy;
}
function packExtras(row) {
  if (!row) return null;
  const copy = structuredClone(row);
  delete copy.updatedAt;
  return copy;
}
function isObject(value) { return !!value && typeof value === 'object' && !Array.isArray(value); }
function changed(before, after, path, out) {
  if (Object.is(before, after)) return;
  if (Array.isArray(before) || Array.isArray(after) || !isObject(before) || !isObject(after)) {
    if (JSON.stringify(before) !== JSON.stringify(after)) out.push(path);
    return;
  }
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const child = path ? `${path}.${key}` : key;
    if (!Object.hasOwn(before, key) || !Object.hasOwn(after, key)) out.push(child);
    else changed(before[key], after[key], child, out);
  }
}
function diff(before, after) {
  const out = [];
  changed(before, after, '', out);
  return out;
}
function allowed(path, list) { return list.some((item) => path === item || path.startsWith(item + '.')); }

async function bootAt(origin, pathname) {
  const jar = new Map();
  const store = () => { const box = new Map(); return { getItem: (key) => box.has(key) ? box.get(key) : null, setItem: (key, value) => box.set(key, String(value)), removeItem: (key) => box.delete(key) }; };
  const context = vm.createContext({
    console, crypto: globalThis.crypto, btoa, atob, URL, Blob, Error, TypeError, RangeError, JSON, Promise, Date, Math, Array, Object, Set, Map, Number, String,
    localStorage: store(), sessionStorage: store(), Lang: { now: 'ko' }, location: { pathname, search: '', assign() {} },
    fetch: async (url, init = {}) => {
      const method = String(init.method || 'GET').toUpperCase();
      const headers = { ...(init.headers || {}) };
      if (!['GET', 'HEAD'].includes(method) && !headers.origin && !headers.Origin) headers.origin = origin;
      const res = await fetch(new URL(url, origin), { ...init, redirect: 'manual', headers: { ...headers, cookie: [...jar].map(([key, value]) => `${key}=${value}`).join('; ') } });
      for (const line of res.headers.getSetCookie()) { const [pair] = line.split(';'); const [key, value] = pair.split('='); if (value) jar.set(key, value); else jar.delete(key); }
      return res;
    }
  });
  for (const file of ['sample-api.js', 'server-api.js']) {
    vm.runInContext(await readFile(ROOT + 'public/v5/' + file, 'utf8'), context, { filename: file, importModuleDynamically: vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER });
  }
  const api = vm.runInContext('ServerApi', context);
  let seq = 0;
  const login = async () => { const res = await context.fetch('/auth/login?next=%2Fv5%2F'); assert.equal(res.status, 302); };
  const call = async (method, data) => { const value = await api.call(method, data); return value === undefined ? value : JSON.parse(JSON.stringify(value)); };
  const putState = async (state) => {
    const ws = await (await context.fetch('/api/workspace?features=bound-writes')).json();
    const res = await context.fetch('/api/workspace', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ state, expectedRevision: ws.revision, clientKey: 'spec-' + (++seq), expectedSubject: ws.subject }) });
    if (res.status !== 200) throw new Error('put ' + res.status + ' ' + (await res.text()).slice(0, 300));
    return ws.subject;
  };
  return { context, login, call, putState };
}

function momentInput(moment, patch = {}) {
  return {
    title: moment.title, note: moment.note, emotion: moment.emotion, date: moment.date, relation: moment.relation || '', url: moment.url,
    ...(Object.hasOwn(moment, 'startSeconds') ? { startSeconds: moment.startSeconds } : {}),
    ...(Object.hasOwn(moment, 'endSeconds') ? { endSeconds: moment.endSeconds } : {}),
    ...(moment.platform ? { platform: moment.platform, videoId: moment.videoId } : {}),
    ...(moment.mediaMetadata ? { mediaMetadata: structuredClone(moment.mediaMetadata) } : {}),
    ...(moment.importedFrom ? { importedFrom: moment.importedFrom } : {}),
    ...(moment.scoutDraft ? { scoutDraft: structuredClone(moment.scoutDraft) } : {}),
    ...patch
  };
}

async function snap(server, client, subject) {
  const doc = structuredClone((await server.workspace(subject)).doc);
  const main = doc.trees.find((tree) => tree.id === TREE);
  const other = doc.trees.find((tree) => tree.id === OTHER);
  const extras = await server.extrasRepo.get({ productId: PRODUCT, subjectId: subject, treeId: TREE });
  const otherExtras = other ? await server.extrasRepo.get({ productId: PRODUCT, subjectId: subject, treeId: OTHER }) : null;
  const visibility = await server.visibilityRepo.get({ productId: PRODUCT, subjectId: subject, treeId: TREE });
  const local = JSON.parse(client.context.localStorage.getItem('lt5.extra.' + subject) || 'null');
  const device = local?.trees?.[TREE] || {};
  return {
    prefs: doc.prefs, treeOrder: doc.trees.map((tree) => tree.id), order: main.moments.map((moment) => moment.id),
    tree: packTree(main), extras: packExtras(extras),
    other: other ? { tree: packTree(other), extras: packExtras(otherExtras) } : null,
    visibility: visibility?.visibility || 'private', liked: device.moments?.[ROOT_ID]?.liked === true, open: device.open === true,
    rawTree: main, rawExtras: extras, device
  };
}

async function seed(server, pathname) {
  const client = await bootAt(server.origin, pathname);
  await client.login();
  await client.call('current');
  const first = await (await client.context.fetch('/api/workspace?features=bound-writes')).json();
  const state = validateState(buildState(first.state?.prefs || {}));
  const subject = await client.putState(state);
  // 보통 저장은 확인되지 않은 트리 출처를 버린다. 이미 적힌 출처는 유지하므로 그 상태로 심는다.
  const row = await server.workspace(subject);
  const doc = structuredClone(row.doc);
  doc.trees.find((tree) => tree.id === TREE).visitSource = { shareId: 'b'.repeat(24), handle: 'guest', title: '다녀간 나무' };
  const kept = await server.repo.commit({ productId: PRODUCT, subjectId: subject, doc, expectedRevision: row.revision, clientKey: 'spec-visit', requestHash: 'spec-visit' });
  if (kept.status !== 'saved') throw new Error('visit ' + kept.status);
  const extras = await client.context.fetch('/api/v5/tree-extras', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ treeId: TREE, extras: buildExtras() }) });
  if (extras.status !== 200) throw new Error('extras ' + extras.status + ' ' + (await extras.text()).slice(0, 300));
  const other = await client.context.fetch('/api/v5/tree-extras', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ treeId: OTHER, extras: { skin: 'mind', kind: 'basic', memoOpen: false, moments: { [OTHER_M]: { start: 1, hit: 2, end: 3, whole: false, out: false, shape: '별', vertical: false, memo: '' } } } }) });
  if (other.status !== 200) throw new Error('other extras ' + other.status + ' ' + (await other.text()).slice(0, 300));
  await client.call('list');
  const key = 'lt5.extra.' + subject;
  const local = JSON.parse(client.context.localStorage.getItem(key));
  if (!local?.trees?.[TREE]?.moments?.[ROOT_ID]) throw new Error('기기 캐시에 순간이 없다');
  local.trees[TREE].moments[ROOT_ID].liked = true;
  local.trees[TREE].open = false;
  client.context.localStorage.setItem(key, JSON.stringify(local));
  return { client, subject, state };
}

test('기록 기준표의 칸이 코드에 남아 있다', async () => {
  const md = await readFile(ROOT + 'docs/record-spec-3113.md', 'utf8');
  assert.equal(/\p{Script=Han}/u.test(md), false, '기준표에 한자가 있다');
  const rows = rowsOf(md);
  console.log('RECORD_SPEC_ROWS', rows.length);
  assert.ok(rows.length >= 100, '칸이 너무 적다');
  const bad = [];
  for (const row of rows) {
    if (row.cells !== 7) bad.push(row.name + ' 열 ' + row.cells);
    if (!row.file || !row.snippet) bad.push(row.name + ' 근거 없음');
    else {
      const source = await readFile(ROOT + row.file.replaceAll('/', '\\'), 'utf8').catch(() => readFile(ROOT + row.file, 'utf8'));
      if (!source.includes(row.snippet)) bad.push(row.name + ' 코드에 없음 ' + row.snippet);
    }
  }
  const api = await readFile(ROOT + 'public/v5/server-api.js', 'utf8');
  if (!api.includes('cut(it.note,160)')) bad.push('둘러보기 표시 자르기 없음');
  if (!md.includes('원래 트리가 메모를 열지 않았고 받는 트리가 메모를 열었으면')) bad.push('옮기기 문단에 메모 규칙이 없다');
  assert.deepEqual(bad, []);
});

test('기록 기준표: 저장 길마다 고친 칸 말고는 그대로다', async (t) => {
  const rows = rowsOf(await readFile(ROOT + 'docs/record-spec-3113.md', 'utf8'));
  const wsAllowed = new Set(rows.filter((row) => row.places.includes('작업 기록')).map((row) => row.key));
  const exAllowed = new Set(rows.filter((row) => row.places.includes('tree-extras')).map((row) => row.key));
  const problems = [];

  async function checkFilled(server, client, subject) {
    const shot = await snap(server, client, subject);
    const wsKeys = keysIn(shot.rawTree);
    const exKeys = keysIn(shot.rawExtras);
    const deviceKeys = keysIn(shot.device);
    const missing = [];
    for (const row of rows) {
      if (row.places.includes('작업 기록') && !wsKeys.has(row.key)) missing.push(row.name);
      if (row.places.includes('tree-extras') && !exKeys.has(row.key)) missing.push(row.name);
      if (row.places.includes('기기') && !deviceKeys.has(row.key)) missing.push(row.name);
      if (row.places.includes('공개 상태') && typeof shot.visibility !== 'string') missing.push(row.name);
    }
    const unknown = [
      ...unknownKeys(shot.rawTree, wsAllowed).map((path) => '작업 기록 ' + path),
      ...unknownKeys(shot.rawExtras, exAllowed).map((path) => 'tree-extras ' + path)
    ];
    const other = (await server.workspace(subject)).doc.trees.find((tree) => tree.id === OTHER);
    const otherExtras = await server.extrasRepo.get({ productId: PRODUCT, subjectId: subject, treeId: OTHER });
    unknown.push(...unknownKeys(other, wsAllowed).map((path) => '다른 트리 ' + path));
    unknown.push(...unknownKeys(otherExtras, exAllowed).map((path) => '다른 extras ' + path));
    assert.deepEqual(missing, [], '표의 칸이 자료에 없다');
    assert.deepEqual(unknown, [], '표에 없는 칸이 자료에 있다');
    return shot;
  }

  async function runPath(label, pathname, ops) {
    const server = await startV5Server({ root: ROOT + 'public' });
    t.after(() => server.close());
    const seeded = await seed(server, pathname);
    await checkFilled(server, seeded.client, seeded.subject);
    let before = await snap(server, seeded.client, seeded.subject);
    for (const op of ops(seeded)) {
      let error = null;
      try { await op.run(seeded, before); }
      catch (caught) { error = caught; }
      const after = await snap(server, seeded.client, seeded.subject);
      const paths = diff(
        { prefs: before.prefs, treeOrder: before.treeOrder, order: before.order, tree: before.tree, extras: before.extras, other: before.other, visibility: before.visibility, liked: before.liked, open: before.open },
        { prefs: after.prefs, treeOrder: after.treeOrder, order: after.order, tree: after.tree, extras: after.extras, other: after.other, visibility: after.visibility, liked: after.liked, open: after.open }
      );
      if (op.reject) {
        if (!error || String(error.message) !== '400') problems.push(`${label} ${op.name} 거절 ${error ? error.message : '없음'}`);
        if (paths.length) problems.push(`${label} ${op.name} 거절 뒤 변함 ${paths.join(' ')}`);
      } else {
        if (error) problems.push(`${label} ${op.name} 실패 ${error.message}`);
        const allow = typeof op.allow === 'function' ? op.allow(seeded) : op.allow;
        const extra = paths.filter((path) => !allowed(path, allow));
        if (extra.length) problems.push(`${label} ${op.name} 다른 칸 ${extra.join(' ')}`);
      }
      before = after;
    }
  }

  const note = '나'.repeat(180);
  const memo = '메모 고친 줄\n' + '나'.repeat(170);
  const mPath = (id, field) => `tree.moments.${id}.${field}`;
  const ePath = (id, field) => field ? `extras.moments.${id}.${field}` : `extras.moments.${id}`;

  await runPath('4.1', '/v41/', () => [
    { name: '한마디', allow: [mPath(ROOT_ID, 'note')], run: ({ client }) => editWorkspace(client, (doc) => replace(doc, editMoment(treeOf(doc), ROOT_ID, momentInput(findMoment(doc, ROOT_ID), { note }), CLOCK))) },
    { name: '메모', allow: [], run: ({ client }) => editWorkspace(client, (doc) => doc) },
    { name: '구간', allow: [mPath(ROOT_ID, 'startSeconds'), mPath(ROOT_ID, 'endSeconds')], run: ({ client }) => editWorkspace(client, (doc) => replace(doc, editMoment(treeOf(doc), ROOT_ID, momentInput(findMoment(doc, ROOT_ID), { startSeconds: 13, endSeconds: 40 }), CLOCK))) },
    { name: '느낌', allow: [mPath(ROOT_ID, 'emotion')], run: ({ client }) => editWorkspace(client, (doc) => replace(doc, editMoment(treeOf(doc), ROOT_ID, momentInput(findMoment(doc, ROOT_ID), { emotion: '벅참' }), CLOCK))) },
    { name: '보드', allow: [mPath(A, 'x')], run: ({ client }) => editWorkspace(client, (doc) => { const tree = treeOf(doc); const moment = tree.moments.find((item) => item.id === A); moment.x = 121; return doc; }) },
    { name: '모양', allow: [], run: ({ client }) => editWorkspace(client, (doc) => doc) },
    { name: '순서', allow: ['order'], run: ({ client }) => editWorkspace(client, (doc) => { const tree = treeOf(doc); const first = tree.moments.findIndex((item) => item.id === A); const second = tree.moments.findIndex((item) => item.id === B); [tree.moments[first], tree.moments[second]] = [tree.moments[second], tree.moments[first]]; return doc; }) },
    { name: '이름', allow: ['tree.title'], run: ({ client }) => editWorkspace(client, (doc) => replace(doc, editTree(treeOf(doc), { title: '새 나무 이름', subject: treeOf(doc).subject, coverMomentId: treeOf(doc).coverMomentId, coverDesign: treeOf(doc).coverDesign, coverMode: treeOf(doc).coverMode, coverScene: treeOf(doc).coverScene, openView: treeOf(doc).openView }, CLOCK))) },
    { name: '공개', allow: ['visibility'], run: async ({ client }) => { const res = await client.context.fetch('/api/trees/' + TREE + '/visibility', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ visibility: 'public' }) }); if (res.status !== 200) throw new Error('visibility ' + res.status + ' ' + (await res.text()).slice(0, 200)); } },
    { name: '더하기', allow: ({ client }) => ['order', `tree.moments.${client._added}`], run: async ({ client }, before) => { await editWorkspace(client, (doc) => replace(doc, addMoment(treeOf(doc), { title: '더한 순간', note: '더함', emotion: '설렘', date: DAY, url: 'https://www.youtube.com/watch?v=abcdefghijk' }, ROOT_ID, CLOCK))); const after = await client.context.fetch('/api/workspace?features=bound-writes'); const ids = new Set(before.order); const added = ((await after.json()).state?.trees || []).find((tree) => tree.id === TREE).moments.map((moment) => moment.id).filter((id) => !ids.has(id)); if (added.length !== 1) throw new Error('더한 순간 ' + added.join(',')); client._added = added[0]; } },
    { name: '빼기', allow: ['order', 'extras.looks.keptOrder', `tree.moments.${B}`], run: ({ client }) => editWorkspace(client, (doc) => replace(doc, removeMoment(treeOf(doc), B, CLOCK))) }
  ]);

  const v5Ops = () => [
    { name: '한마디', allow: [mPath(ROOT_ID, 'note')], run: ({ client }) => client.call('change', { treeKey: TREE, momentKey: ROOT_ID, change: { note } }) },
    { name: '메모', allow: [ePath(A, 'memo')], run: ({ client }) => client.call('change', { treeKey: TREE, momentKey: A, change: { memo } }) },
    { name: '구간', allow: [mPath(ROOT_ID, 'startSeconds'), mPath(ROOT_ID, 'endSeconds'), ePath(ROOT_ID, 'start'), ePath(ROOT_ID, 'hit'), ePath(ROOT_ID, 'end')], run: ({ client }) => client.call('change', { treeKey: TREE, momentKey: ROOT_ID, change: { start: 13.5, hit: 14, end: 36.2 } }) },
    { name: '느낌', allow: [], reject: true, run: ({ client }) => client.call('change', { treeKey: TREE, momentKey: ROOT_ID, change: { emotion: '벅참' } }) },
    { name: '보드', allow: ['extras.looks.board.spots.' + ROOT_ID], run: ({ client }) => client.call('looks', { treeKey: TREE, looks: looksOf(11) }) },
    { name: '모양', allow: ['extras.skin'], run: ({ client }) => client.call('look', { treeKey: TREE, skin: 'blossom' }) },
    { name: '순서', allow: ['order', 'extras.looks.shown', 'extras.looks.shownFrom'], run: ({ client }) => client.call('order', { treeKey: TREE, keys: [ROOT_ID, B, A, QUIET] }) },
    { name: '이름', allow: ['tree.title'], run: ({ client }) => client.call('rename', { treeKey: TREE, name: '새 나무 이름' }) },
    { name: '공개', allow: ['visibility', 'open'], run: ({ client }) => client.call('open', { treeKey: TREE, on: true }) },
    { name: '더하기', allow: ['order', 'extras.looks.shown', 'extras.looks.shownFrom', `tree.moments.${ADDED}`, ePath(ADDED)], run: ({ client }) => client.call('add', { treeKey: TREE, moments: [{ momentKey: ADDED, id: 'abcdefghijk', start: 1, hit: 2, end: 4, note: '더함', shape: '하트' }] }) },
    { name: '빼기', allow: ['order', 'extras.looks.shown', 'extras.looks.shownFrom', 'extras.looks.keptOrder', `tree.moments.${B}`, ePath(B)], run: ({ client }) => client.call('remove', { treeKey: TREE, momentKey: B }) }
  ];
  await runPath('5', '/v5/space', v5Ops);
  await runPath('5.1', '/v51/space', v5Ops);

  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const seeded = await seed(server, '/v41/');
  const beforeDelete = await snap(server, seeded.client, seeded.subject);
  await editWorkspace(seeded.client, (doc) => replace(doc, removeMoment(treeOf(doc), A, CLOCK)));
  const afterDelete = await snap(server, seeded.client, seeded.subject);
  assert.equal(afterDelete.rawTree.moments.some((moment) => moment.id === A), false, '4.1 이 순간을 지웠다');
  assert.deepEqual(afterDelete.rawExtras.moments[A], beforeDelete.rawExtras.moments[A], '4.1 이 순간을 지워도 그 순간의 5 값은 줄에 남는다');
  await editWorkspace(seeded.client, (doc) => { const trees = doc.trees.slice().reverse(); return { ...doc, trees }; });
  const afterMove = await snap(server, seeded.client, seeded.subject);
  assert.deepEqual(afterMove.treeOrder, [OTHER, TREE]);
  assert.deepEqual(packExtras(afterMove.rawExtras), packExtras(afterDelete.rawExtras), '트리 차례를 바꿔도 5 값은 트리 번호에 남는다');
  const moved = moveMoment(structuredClone((await server.workspace(seeded.subject)).doc), TREE, B, OTHER, undefined, CLOCK);
  await seeded.client.putState(moved.state);
  const afterMomentMove = await snap(server, seeded.client, seeded.subject);
  assert.equal(afterMomentMove.rawTree.moments.some((moment) => moment.id === B), false);
  assert.ok(afterMomentMove.other.tree.moments[B], '옮긴 순간은 받는 트리 작업 기록에 있다');
  assert.equal(afterMomentMove.rawExtras.moments[B], undefined, '4.1 이 순간을 옮기면 5 값은 원래 트리에서 빠진다');
  assert.deepEqual(afterMomentMove.other.extras.moments[B], beforeDelete.rawExtras.moments[B], '받는 트리의 5 값으로 그 순간이 옮겨 간다');
  // #3115: 앞에서 삭제한 순간의 자리(keptOrder)는 서버만 보는 칸이라 빼고 견준다.
  const { keptOrder, ...movedLooks } = afterMomentMove.rawExtras.looks;
  assert.ok(keptOrder.ids.includes(A), '최근 삭제에 있는 순간의 자리를 서버가 기억한다');
  assert.deepEqual(movedLooks, beforeDelete.rawExtras.looks, '보는 방식의 순간 번호는 원래 트리에 남는다');
  assert.equal(afterMomentMove.rawExtras.stayMomentKey, beforeDelete.rawExtras.stayMomentKey, '머무는 순간은 원래 트리에 남는다');
  assert.deepEqual(afterMomentMove.rawExtras.loose, beforeDelete.rawExtras.loose, '떼어 둔 속마음의 순간 번호는 원래 트리에 남는다');
  assert.deepEqual(afterMomentMove.other.extras.looks, {}, '받는 트리는 보는 방식을 받지 않는다');
  assert.equal(afterMomentMove.other.extras.stayMomentKey, '', '받는 트리는 머무는 순간을 받지 않는다');
  assert.deepEqual(afterMomentMove.other.extras.loose, [], '받는 트리는 떼어 둔 속마음를 받지 않는다');
  assert.equal(afterMomentMove.other.extras.skin, 'mind', '받는 트리의 모양은 그대로다');
  assert.ok(afterMomentMove.other.extras.moments[OTHER_M], '받던 트리에 있던 순간 값은 그대로다');
  await editWorkspace(seeded.client, (doc) => ({ ...doc, trees: doc.trees.filter((tree) => tree.id !== OTHER) }));
  const afterTreeDelete = await snap(server, seeded.client, seeded.subject);
  const otherRow = () => server.extrasRepo.get({ productId: PRODUCT, subjectId: seeded.subject, treeId: OTHER });
  assert.ok((await otherRow()).moments[OTHER_M], '최근 삭제에 있는 동안 그 트리의 5 값 줄은 남는다');
  const ws = await seeded.client.context.fetch('/api/workspace?features=bound-writes,delta-writes').then((r) => r.json());
  const purged = await seeded.client.context.fetch('/api/workspace', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ expectedRevision: ws.revision, expectedSubject: ws.subject, clientKey: 'spec-purge-1', trashAction: { kind: 'purge', id: ws.state.trash.find((entry) => entry.kind === 'tree').id } }) });
  assert.equal(purged.status, 200);
  assert.equal(await otherRow(), null, '완전히 삭제하면 그 트리의 5 값 줄도 없어진다');
  assert.deepEqual(afterTreeDelete.rawExtras.moments[ROOT_ID], beforeDelete.rawExtras.moments[ROOT_ID], '다른 트리를 지워도 남은 트리의 5 값은 그대로다');

  assert.deepEqual(problems, []);
});

function treeOf(doc) { return doc.trees.find((tree) => tree.id === TREE); }
function findMoment(doc, id) { return treeOf(doc).moments.find((moment) => moment.id === id); }
function replace(doc, tree) { return { ...doc, trees: doc.trees.map((item) => item.id === tree.id ? tree : item) }; }
async function editWorkspace(client, change) {
  const ws = await (await client.context.fetch('/api/workspace?features=bound-writes')).json();
  const next = change(structuredClone(ws.state));
  await client.putState(next);
}
