// #2840 러브트리 5 (1 이식): /v5/ 주소가 배포에서 한 쪽으로 모이고, 쪽이 부르는 파일이 모두 있으며,
// /api/ 대신 답하는 샘플 층이 실행본 서버와 같은 약속(성공은 JSON, 실패는 Error(상태 번호))을 지킨다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access, readdir } from 'node:fs/promises';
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

test('#3063 M0 배포 규칙: /v51/ 미리 보기도 /v5/ 와 같은 방식으로 한 쪽에 모으고 검색에서 뺀다', async () => {
  const rules = (await readFile(new URL('_redirects', root), 'utf8')).split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => l.split(/\s+/));
  for (const page of [...PAGES, 'reel', 'trees', 'lovees']) {
    assert.ok(rules.some(([from, to, code]) => from === '/v51/' + page && to === '/v51/' && code === '200'), '/v51/' + page + ' 다시 쓰기');
  }
  assert.ok(rules.some(([from, to, code]) => from === '/v51/p/*' && to === '/v51/' && code === '200'), '/v51/p/* 다시 쓰기');
  const headers = await readFile(new URL('_headers', root), 'utf8');
  assert.match(headers, /^\/v51\/\*\n\s+X-Robots-Tag: noindex$/m, '/v51/ 도 검색에 올리지 않는다');
  const routes = JSON.parse(await readFile(new URL('_routes.json', root), 'utf8'));
  assert.equal(routes.include.some((p) => p.startsWith('/v51')), false, '/v51/ 도 함수 없이 정적 파일로만 간다');
});

test('#3063 M1 갈라진 껍데기: public/v51/ 에 M1 갈라진 파일만 두고, 공용 파일은 모두 /v5/ 절대 경로로 부른다', async () => {
  const own = ['app.js', 'browse.js', 'card.js', 'hero.css', 'hero.js', 'home.js', 'index.html', 'library.js', 'limone', 'moments.js', 'reel.js', 'search.js', 'style.css'];
  assert.deepEqual((await readdir(new URL('v51/', root))).sort(), own.sort(), '갈라진 파일만 public/v51/ 에 둔다');
  assert.deepEqual((await readdir(new URL('v51/limone/', root))).sort(), ['door.css', 'door.js', 'main.js'], '대문 모듈만 /v51/limone/ 에 둔다');
  const v51 = await readFile(new URL('v51/index.html', root), 'utf8');
  const v5 = await readFile(new URL('v5/index.html', root), 'utf8');
  assert.ok(v51.startsWith('<!doctype html>'));
  assert.notEqual(v51.trim(), v5.trim(), 'M1 껍데기는 M0 복사본과 달리 5.1 홈 구조를 가진다');
  for (const part of ['id="homeMode"', 'id="personalVideos"', 'id="laneForYou"', 'data-t="forYou"', 'data-view="mine"']) {
    assert.ok(v51.includes(part), '5.1 껍데기에 ' + part);
  }
  assert.ok(v5.includes('href="/v5/style.css"') && !v5.includes('/v51/'), '/v5/ 껍데기는 /v51/ 을 부르지 않는다');
  const refs = [...v51.matchAll(/(?:src|href)="(\/[^"#?]+)"/g)].map((m) => m[1]).filter((p) => p.includes('.'));
  assert.ok(refs.length >= 20, '쪽이 부르는 파일 수: ' + refs.length);
  for (const ref of refs) {
    assert.ok(ref.startsWith('/v5/') || ref.startsWith('/v51/') || ref.startsWith('/fonts/') || ref === '/favicon.ico', '공용은 /v5/, 갈라진 것은 /v51/: ' + ref);
    await access(new URL('.' + ref, root));
  }
  for (const name of ['server-api.js', 'account.js', 'player.js', 'lang.js', 'site.js', 'sample-api.js', 'store.js', 'people.js', 'tree.js', 'limone76.css', 'guest-hero.css']) {
    assert.ok(refs.includes('/v5/' + name), '/v5/' + name + ' 를 /v5/ 절대 경로로 부른다');
  }
  for (const name of ['app.js', 'home.js', 'hero.js', 'library.js', 'hero.css', 'style.css', 'limone/main.js', 'browse.js', 'card.js', 'moments.js', 'reel.js', 'search.js']) {
    assert.ok(refs.includes('/v51/' + name), '/v51/' + name + ' 를 /v51/ 절대 경로로 부른다');
  }
  for (const name of ['app.js', 'home.js', 'hero.js', 'hero.css', 'style.css', 'limone/main.js', 'browse.js', 'card.js', 'moments.js', 'reel.js', 'search.js']) {
    assert.equal(refs.includes('/v5/' + name), false, '/v5/' + name + ' 대신 /v51/ 갈라진 파일을 부른다');
  }
  assert.ok(v51.includes('/v5/limone/lang/'), 'limone/lang/* 사전도 /v5/ 절대 경로로 부른다');
  assert.equal(v51.includes('/v51/limone/lang/'), false, '사전 복사본을 부르지 않는다');
  const door = await readFile(new URL('v51/limone/door.js', root), 'utf8');
  assert.ok(door.includes("sheet('/v51/limone/door.css')"), '5.1 대문은 /v51/ 대문 CSS 를 입는다');
  assert.equal(door.includes("sheet('/v5/limone/door.css')"), false, '대문 CSS 도 /v51/ 갈라진 것을 쓴다');
  assert.ok(door.includes("from '/v5/limone/shapes.js'") && door.includes("from '/v5/limone/arcade.js'"), '대문 모듈은 /v5/ 공용 모양·놀이판을 부른다');
  const app = await readFile(new URL('v51/app.js', root), 'utf8');
  assert.equal(/\bBASE\b/.test(app.replace(/\/\/.*$/gm, '')), false, '5.1 app.js 는 /v5 BASE 대신 base() 를 쓴다');
  const hero = await readFile(new URL('v51/hero.js', root), 'utf8');
  assert.ok(hero.includes("door.href='/v51/door'") && !hero.includes("'/v5/door'"), '5.1 hero 대문 링크는 /v51/door');
});

test('#3063 M2 갈라진 목록·릴: /v51/moments·/v51/reel·/v51/trees 는 자기 파일만 쓰고 /v5/ 화면 파일은 그대로 둔다', async () => {
  const own = ['browse.js', 'card.js', 'moments.js', 'reel.js', 'search.js'];
  const v51 = await readFile(new URL('v51/index.html', root), 'utf8');
  const v5 = await readFile(new URL('v5/index.html', root), 'utf8');
  for (const name of own) {
    await access(new URL('v51/' + name, root));
    if (name !== 'reel.js') await assert.rejects(access(new URL('v5/' + name, root)), '공용 /v5/ 에 ' + name + ' 를 두지 않는다');
  }
  assert.ok(v5.includes('src="/v5/reel.js"'), '/v5/ 의 릴은 그대로 남는다');
  for (const part of ['id="moments"', 'id="mmGrid"', 'id="mmChips"', 'id="mmNone"', 'id="rlGrid"', 'id="trFind"', 'id="trSearch"', 'id="trCount"', 'id="trNone"']) {
    assert.ok(v51.includes(part), '5.1 껍데기에 ' + part);
  }
  assert.ok(v51.includes('src="/v51/reel.js"') && !v51.includes('src="/v5/reel.js"'), '릴은 /v51/reel.js 갈라진 것을 쓴다');
  assert.ok(v51.includes('src="/v5/people.js"'), '러비·사람 모듈은 /v5/ 공용 people.js 를 쓴다');
  assert.ok(v5.includes('src="/v5/reel.js"') && v5.includes('id="rlTrees"'), '/v5/ 화면은 바꾸지 않는다');
  const redirects = await readFile(new URL('_redirects', root), 'utf8');
  assert.match(redirects, /^\/v51\/reel \/v51\/ 200$/m, '/v51/reel 다시 쓰기');
  const reel = await readFile(new URL('v51/reel.js', root), 'utf8');
  assert.ok(reel.includes("$('rlGrid')") && reel.includes('kind===\'cat\'') && reel.includes("'/v51/tree?"), '갈라진 릴은 목록 복귀·카드 차례·/v51/ 공유 주소를 쓴다');
  const moments = await readFile(new URL('v51/moments.js', root), 'utf8');
  assert.ok(moments.includes("LT.go('/reel'") && !/account\.rank/.test(moments.replace(/\/\/.*$/gm, '')), '목록은 /reel 로 이어 보고 서버에 없는 기간별 순위를 부르지 않는다');
  const browse = await readFile(new URL('v51/browse.js', root), 'utf8');
  assert.ok(browse.includes('firstSavedAt') && browse.includes('Topic.query'), '트리 목록은 담은 날과 검색 규칙을 쓴다');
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

// ---------- #3000 여섯 언어(ko·en·ja·es·pt·th) ----------
const LANGS5 = ['ko', 'en', 'ja', 'es', 'pt', 'th'];
async function langDict(code) {
  const src = await readFile(new URL('v5/limone/lang/' + code + '.js', root), 'utf8');
  const box = {};
  vm.runInNewContext(src, box);
  return box.LANG;
}
async function langSrc() { return readFile(new URL('v5/lang.js', root), 'utf8'); }
function langRuntime(code, dict, src, fallbacks) {
  const html = { lang: code === 'pt' ? 'pt-BR' : code, style: { setProperty() {} } };
  const store = new Map([['lt72.lang', code]]);
  const ctxObj = {
    LANG: dict, LT_LANG_FALLBACK: fallbacks || undefined,
    document: { documentElement: html, getElementById: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, setAttribute() {} }) },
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

// 대표 결정(12-20): 새 문구는 먼저 한국어(ko)에만 들어오고, en·ja·es·pt 는 번역 담당이 며칠에 한 번 채운다.
// 그래서 'ko 에는 있는데 다른 말에 없는 열쇠'는 실패가 아니라 보고만 한다.
test('#3000 다섯 언어 사전: ko 에만 있는 열쇠는 보고만, ko 에 없는 열쇠·빈 값·자리표시자 차이는 실패', async () => {
  const dicts = {};
  for (const code of LANGS5) dicts[code] = await langDict(code);
  const koKeys = Object.keys(dicts.ko);
  assert.ok(koKeys.length >= 1000, 'ko 열쇠 수: ' + koKeys.length);
  const names = (s) => [...new Set(String(s).match(/\{\w+/g) || [])];
  const waiting = {};
  for (const code of LANGS5) {
    const keys = Object.keys(dicts[code]);
    // ko 에 있는데 이 말에 없는 열쇠: 보고만 한다.
    waiting[code] = koKeys.filter((k) => !(k in dicts[code]));
    // ① ko 에 없는 열쇠가 다른 말에만 있으면 실패.
    const extra = keys.filter((k) => !(k in dicts.ko));
    assert.deepEqual([code, extra.slice(0, 8)], [code, []], code + ' 에만 있고 ko 에 없는 열쇠');
    // ② 빈 값은 실패.
    const empty = keys.filter((k) => typeof dicts[code][k] !== 'string' || !dicts[code][k].trim());
    assert.deepEqual([code, empty.slice(0, 8)], [code, []], code + ' 빈 값');
    // ③ 자리표시자({n} 등) 불일치: ko 가 쓰는 자리표시자는 그 말에도 있어야 한다(번역어가 더 쓰는 자리는 괜찮다).
    const bad = keys.filter((k) => k in dicts.ko && names(dicts.ko[k]).some((p) => !names(dicts[code][k]).includes(p)));
    assert.deepEqual([code, bad.slice(0, 8)], [code, []], code + ' 자리표시자 차이');
  }
  for (const code of LANGS5) if (code !== 'ko') {
    const list = waiting[code];
    console.log('[#3000] ' + code + ' 아직 번역 기다리는 열쇠 ' + list.length + '개' + (list.length ? ': ' + list.join(', ') : ''));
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
  assert.equal(run('th', "T('minutesAgo',3)"), '3 นาทีที่แล้ว');
  assert.equal(run('th', "T('heartsN',3)"), 'กดใจ 3', '태국어는 조사 없이 값만 넣는다');
  assert.equal(run('en', "T('momentCount',1)"), '1 moment');
  assert.equal(run('en', "T('momentCount',3)"), '3 moments');
  assert.equal(run('ko', "T('friendHere',{x:'사람'})"), '사람은 여기');
  assert.equal(run('ko', "T('friendHere',{x:'친구'})"), '친구는 여기');
  assert.equal(run('en', "T('friendHere',{x:'Remi'})"), 'Remi stopped here');
  assert.equal(run('en', "T('noSuchKeyHere')"), 'noSuchKeyHere', '없는 열쇠는 열쇠를 돌려준다');
  assert.equal(run('en', "Lang.now + '/' + Lang.code"), 'en/EN');
});

// 쓰는 열쇠: ko 에 없으면 실패. 다른 말에 없으면 보고만(아직 번역 전 — 대체 순서 en → ko 로 보인다).
test('#3000 쓰이는 열쇠: ko 사전에 없으면 실패, 다른 말에 없으면 보고만', async () => {
  const { readdirSync, readFileSync } = await import('node:fs');
  const dicts = {};
  for (const code of LANGS5) dicts[code] = await langDict(code);
  const files = [];
  for (const [label, url] of [['v5/', new URL('v5/', root)], ['v51/', new URL('v51/', root)]]) {
    const base = fileURLToPath(url);
    (function walk(dir) {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        if (e.isDirectory()) { if (!['lang', 'assets', 'games'].includes(e.name)) walk(dir + e.name + '/'); continue; }
        if (/.(js|html)$/.test(e.name)) files.push([dir + e.name, label + (dir.slice(base.length) + e.name).replace(/\\/g, '/')]);
      }
    })(base);
  }
  assert.ok(files.length >= 29, 'v5·v51 파일 수: ' + files.length);
  const used = new Map();
  for (const [file, rel] of files) {
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(/T\('([^']+)'/g)) if (!used.has(m[1])) used.set(m[1], rel);
    for (const m of src.matchAll(/data-(?:t|tl|tp|tt)="([^"]+)"/g)) if (!used.has(m[1])) used.set(m[1], rel);
  }
  used.delete('열쇠'); // lang.js 주석의 예시
  assert.ok(used.size >= 250, '쓰는 열쇠 수: ' + used.size);
  const gone = (code, key) => typeof dicts[code][key] !== 'string' || !dicts[code][key].trim();
  const missKo = [];
  const missOther = Object.fromEntries(LANGS5.filter((c) => c !== 'ko').map((c) => [c, []]));
  for (const [key, where] of used) {
    if (gone('ko', key)) missKo.push(key + '(' + where + ')');
    for (const code of Object.keys(missOther)) if (gone(code, key)) missOther[code].push(key + '(' + where + ')');
  }
  assert.deepEqual(missKo.slice(0, 12), [], 'ko 사전에 없는 열쇠: ' + missKo.length + '개 ' + missKo.slice(0, 12).join(', '));
  for (const [code, list] of Object.entries(missOther)) {
    console.log('[#3000] 화면이 쓰는데 ' + code + ' 사전에 아직 없는 열쇠 ' + list.length + '개' + (list.length ? ': ' + list.map((v) => v.replace(/\(.*\)$/, '')).join(', ') : ''));
  }
});

test('#3000 대체 순서: 고른 말에 없는 열쇠는 en → ko 순으로 보이고, 열쇠 이름이 그대로 나오지 않는다', async () => {
  const dicts = {};
  for (const code of LANGS5) dicts[code] = await langDict(code);
  const src = await langSrc();
  const run = (ctx, expr) => vm.runInContext(expr, ctx);
  // 번역 담당이 아직 채우지 않은 새 문구 — ko 에만 넣은 가짜 열쇠(실제 사전 파일은 건드리지 않는다).
  const koWithFake = { ...dicts.ko, ltFakeOnlyKo: '한국어에만 있는 새 문구 {n}' };
  const enWithFake = { ...dicts.en, ltFakeOnlyEn: 'English only {n}' };
  const pt = langRuntime('pt', { ...dicts.pt }, src, { en: enWithFake, ko: koWithFake });
  const fromKo = run(pt.context, "T('ltFakeOnlyKo', 3)");
  assert.equal(fromKo, '한국어에만 있는 새 문구 3', 'pt 에 없으면 ko 값이 보인다');
  assert.notEqual(fromKo, 'ltFakeOnlyKo', '화면에 열쇠 이름이 그대로 나오지 않는다');
  assert.ok(run(pt.context, "T('ltFakeOnlyKo')").startsWith('한국어에만 있는 새 문구'), '값 없이 불러도 ko 문구가 보인다');
  assert.equal(run(pt.context, "T('ltFakeOnlyEn', 2)"), 'English only 2', 'pt 에 없고 en 에 있으면 en 이 ko 보다 먼저다');
  assert.equal(run(pt.context, "T('minutesAgo', 3)"), 'há 3 min', '고른 말에 있으면 그것이 먼저다');
  // ko 화면도 같은 사슬이다: ko 에 없으면 en, 둘 다 없으면 열쇠 이름.
  const ko = langRuntime('ko', dicts.ko, src, { en: enWithFake, ko: dicts.ko });
  assert.ok(run(ko.context, "T('ltFakeOnlyEn')").startsWith('English only'), 'ko 에 없으면 en 값');
  assert.equal(run(ko.context, "T('noSuchKeyAnywhere')"), 'noSuchKeyAnywhere', '둘 다 없으면 열쇠 이름');
  // en 화면은 ko 만 대신 본다.
  const en = langRuntime('en', dicts.en, src, { en: dicts.en, ko: koWithFake });
  assert.ok(run(en.context, "T('ltFakeOnlyKo')").startsWith('한국어에만 있는 새 문구'), 'en 에 없으면 ko 값');
});
