// #2840 러브트리 5 (1 이식): /v5/ 주소가 배포에서 한 쪽으로 모이고, 쪽이 부르는 파일이 모두 있으며,
// /api/ 대신 답하는 샘플 층이 실행본 서버와 같은 약속(성공은 JSON, 실패는 Error(상태 번호))을 지킨다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = new URL('../public/', import.meta.url);
const PAGES = ['door', 'space', 'tree', 'new', 'result', 'room', 'mix', 'moments'];

test('배포 규칙: /v5/ 안의 화면 주소는 모두 /v5/ 한 쪽으로 다시 쓰고 검색에서 뺀다', async () => {
  const rules = (await readFile(new URL('_redirects', root), 'utf8')).split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => l.split(/\s+/));
  for (const page of PAGES) {
    assert.ok(rules.some(([from, to, code]) => from === '/v5/' + page && to === '/v5/' && code === '200'), page + ' 다시 쓰기');
  }
  const headers = await readFile(new URL('_headers', root), 'utf8');
  assert.match(headers, /^\/v5\/\*\n\s+X-Robots-Tag: noindex$/m, '/v5/ 는 검색에 올리지 않는다');
  const routes = JSON.parse(await readFile(new URL('_routes.json', root), 'utf8'));
  assert.equal(routes.include.some((p) => p.startsWith('/v5')), false, '/v5/ 는 함수 없이 정적 파일로만 간다');
});

test('/v5/index.html 이 부르는 파일은 모두 public 안에 있다', async () => {
  const html = await readFile(new URL('v5/index.html', root), 'utf8');
  const refs = [...html.matchAll(/(?:src|href)="(\/[^"#?]+)"/g)].map((m) => m[1]).filter((p) => p.includes('.'));
  assert.ok(refs.length >= 20, '쪽이 부르는 파일 수: ' + refs.length);
  for (const ref of refs) await access(new URL('.' + ref, root));
});

async function sampleApi() {
  const store = new Map();
  const context = vm.createContext({
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    crypto: globalThis.crypto, btoa: globalThis.btoa
  });
  vm.runInContext(await readFile(new URL('v5/sample-api.js', root), 'utf8') + ';globalThis.api=SampleApi;', context);
  return { call: context.api.call, store };
}

test('샘플 층: 들어오기 전에는 저장하지 못하고, 들어오면 만든 트리가 내 목록에 보인다', async () => {
  const { call, store } = await sampleApi();
  assert.equal(await call('current'), null);
  await assert.rejects(call('save', { tree: { name: '첫 트리', moments: [] } }), { message: '401' });
  assert.deepEqual({ ...(await call('enter', { name: '  러비 ' })) }, { name: '러비', characterId: 'wave' });
  const moment = { id: 'dQw4w9WgXcQ', start: 0, hit: 5, end: 10, note: '처음' };
  const { key } = await call('save', { tree: { name: '첫 트리', moments: [moment] } });
  assert.match(key, /^[\w-]{11}$/);
  const list = await call('list');
  assert.equal(list.length, 1);
  assert.equal(list[0].name, '첫 트리');
  assert.equal(list[0].moments[0].note, '처음');
  assert.ok([...store.keys()].every((k) => k.startsWith('lt5.sample.')), '이 기기 저장소의 lt5.sample.* 에만 적는다');
  await assert.rejects(call('nothing'), { message: '404' });
  await call('leave');
  assert.equal(await call('current'), null);
});

test('샘플 층: 순간 구간이 맞지 않으면 400 이고 아무것도 남기지 않는다', async () => {
  const { call } = await sampleApi();
  await call('enter', { name: '러비' });
  await assert.rejects(call('save', { tree: { name: '트리', moments: [{ id: 'dQw4w9WgXcQ', start: 9, hit: 5, end: 10 }] } }), { message: '400' });
  assert.deepEqual([...(await call('list'))], []);
});

// ---------- #3000 다섯 언어(ko·en·ja·es·pt) ----------
const LANGS5 = ['ko', 'en', 'ja', 'es', 'pt'];
async function langDict(code) {
  const src = await readFile(new URL('v5/limone/lang/' + code + '.js', root), 'utf8');
  const box = {};
  vm.runInNewContext(src, box);
  return box.LANG;
}
async function langSrc() { return readFile(new URL('v5/lang.js', root), 'utf8'); }
function langRuntime(code, dict, src) {
  const html = { lang: code === 'pt' ? 'pt-BR' : code, style: { setProperty() {} } };
  const store = new Map([['lt72.lang', code]]);
  const ctxObj = {
    LANG: dict, document: { documentElement: html, getElementById: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, setAttribute() {} }) },
    innerWidth: 1440, Intl: globalThis.Intl, URL: globalThis.URL, performance: globalThis.performance,
    location: { href: 'http://localhost/v5/', reload() {} }, history: { state: null, replaceState() {} },
    MutationObserver: class { observe() {} },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} }
  };
  const context = vm.createContext(ctxObj);
  vm.runInContext(src, context);
  return { context, store };
}

test('#3000 다섯 언어 사전: ko 와 열쇠 집합이 같고, 빠진 열쇠·빈 값이 없다', async () => {
  const dicts = {};
  for (const code of LANGS5) dicts[code] = await langDict(code);
  const koKeys = Object.keys(dicts.ko);
  assert.ok(koKeys.length >= 1000, 'ko 열쇠 수: ' + koKeys.length);
  for (const code of LANGS5) {
    const keys = Object.keys(dicts[code]);
    const missing = koKeys.filter((k) => !(k in dicts[code]));
    const extra = keys.filter((k) => !(k in dicts.ko));
    const empty = keys.filter((k) => typeof dicts[code][k] !== 'string' || !dicts[code][k].trim());
    assert.deepEqual([code, missing.length, extra.length, empty.length], [code, 0, 0, 0], code + ' 열쇠 차이: ' + [...missing.slice(0, 8), ...extra.slice(0, 8), ...empty.slice(0, 8)].join(','));
    // '{n}' 같은 자리표시자는 ko 가 쓰는 것을 모두 가져야 한다(번역어가 더 쓰는 자리(예: dateAt 의 {mon})는 괜찮다).
    const names = (s) => [...new Set(s.match(/\{\w+/g) || [])];
    const bad = koKeys.filter((k) => names(dicts.ko[k]).some((p) => !names(dicts[code][k]).includes(p)));
    assert.deepEqual(bad.slice(0, 8), [], code + ' 자리표시자 차이');
  }
});

test('#3000 T(): 값 넣기 · 하나/여러 · 조사 · 없는 열쇠', async () => {
  const dicts = {};
  for (const code of LANGS5) dicts[code] = await langDict(code);
  const src = await langSrc();
  const run = (code, expr) => vm.runInContext(expr, langRuntime(code, dicts[code], src).context);
  assert.equal(run('ko', "T('minutesAgo',3)"), '3분 전');
  assert.equal(run('en', "T('minutesAgo',3)"), '3m ago');
  assert.equal(run('ja', "T('minutesAgo',3)"), '3分前');
  assert.equal(run('es', "T('minutesAgo',3)"), 'hace 3 min');
  assert.equal(run('pt', "T('minutesAgo',3)"), 'há 3 min');
  assert.equal(run('en', "T('momentCount',1)"), '1 moment');
  assert.equal(run('en', "T('momentCount',3)"), '3 moments');
  assert.equal(run('ko', "T('friendHere',{x:'사람'})"), '사람은 여기');
  assert.equal(run('ko', "T('friendHere',{x:'친구'})"), '친구는 여기');
  assert.equal(run('en', "T('friendHere',{x:'Remi'})"), 'Remi stopped here');
  assert.equal(run('en', "T('noSuchKeyHere')"), 'noSuchKeyHere', '없는 열쇠는 열쇠를 돌려준다');
  assert.equal(run('en', "Lang.now + '/' + Lang.code"), 'en/EN');
});

test('#3000 쓰이는 열쇠: v5 코드가 T()·data-t 로 찾는 열쇠가 다섯 사전에 모두 있다', async () => {
  const { readdirSync, readFileSync } = await import('node:fs');
  const dicts = {};
  for (const code of LANGS5) dicts[code] = await langDict(code);
  const base = fileURLToPath(new URL('v5/', root));
  const files = [];
  (function walk(dir) {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) { if (!['lang', 'assets', 'games'].includes(e.name)) walk(dir + e.name + '/'); continue; }
      if (/.(js|html)$/.test(e.name)) files.push([dir + e.name, dir.slice(base.length) + e.name]);
    }
  })(base);
  assert.ok(files.length >= 20, 'v5 파일 수: ' + files.length);
  const used = new Map();
  for (const [file, rel] of files) {
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(/T\('([^']+)'/g)) if (!used.has(m[1])) used.set(m[1], rel);
    for (const m of src.matchAll(/data-(?:t|tl|tp|tt)="([^"]+)"/g)) if (!used.has(m[1])) used.set(m[1], rel);
  }
  used.delete('열쇠'); // lang.js 주석의 예시
  assert.ok(used.size >= 250, '쓰는 열쇠 수: ' + used.size);
  const missing = [];
  for (const [key, where] of used) for (const code of LANGS5) if (!dicts[code][key]) missing.push(code + ':' + key + '(' + where + ')');
  assert.deepEqual(missing.slice(0, 12), [], '사전에 없는 열쇠: ' + missing.length + '개');
});
