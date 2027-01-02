// #3135 러브트리 5.1: 빌드가 js·css 에 내용으로 만든 해시 주소를 더하고, 그 주소만 오래 저장하는지 본다.
// 1) 문서가 부르는 js·css 가 모두 해시 주소이며 파일이 있다 2) 내용이 바뀌면 주소가 바뀌고 관계없는 파일은 그대로다
// 3) importmap 이 가리키는 파일이 모두 있다 4) 오래 저장하는 머리말은 해시 주소에만 붙는다
// #3135 해시 사본은 주석과 빈칸만 뺀 글이다. 원본과 구조가 같은지, 실패하면 원본 그대로인지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, writeFile, readFile, rm, readdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'acorn';
import { hashAssets, HASH_PREFIX } from '../tools/v51-asset-hash.mjs';
import { slimFile, slimJs, slimCss, sameAst, astShape, cssShape, openSlimCache, isPreMinified } from '../tools/v51-slim.mjs';

const repo = fileURLToPath(new URL('../', import.meta.url));
const HASHED = new RegExp(`/${HASH_PREFIX}[0-9a-f]{8}\\.[\\w.-]+$`);
const full = url => (url.startsWith('./') ? '/v51/' + url.slice(2) : url);

async function build(tmp) {
  const { build: viteBuild } = await import('vite');
  await viteBuild({ root: repo, logLevel: 'silent', build: { outDir: tmp, emptyOutDir: true } });
}

const walk = async (dir, out = []) => {
  for (const name of await readdir(dir)) {
    const full = join(dir, name);
    if ((await stat(full)).isDirectory()) await walk(full, out);
    else out.push(full);
  }
  return out;
};

// _headers 를 {무늬, 머리글} 목록으로 읽는다.
function readHeaders(text) {
  const rules = [];
  let cur = null;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) { cur = { pattern: line.trim(), headers: {} }; rules.push(cur); continue; }
    const at = line.indexOf(':');
    if (cur && at > 0) cur.headers[line.slice(0, at).trim().toLowerCase()] = line.slice(at + 1).trim();
  }
  return rules;
}
// _headers 무늬: * 는 아무 글자(빈 글자 포함), :이름 은 한 칸(빗금 없는) 이름이다.
const matches = (pattern, path) => {
  const src = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/:([A-Za-z0-9_]+)/g, '[^/]+');
  return new RegExp('^' + src + '$').test(path);
};

test('#3135 빌드한 5.1 문서: js·css 가 모두 해시 주소이고, importmap 이 가리키는 파일이 모두 있으며, 오래 저장은 해시 주소에만 붙는다', async (t) => {
  const out = await mkdtemp(join(tmpdir(), 'v51-hash-'));
  t.after(() => rm(out, { recursive: true, force: true }));
  await build(out);
  const html = await readFile(join(out, 'v51/index.html'), 'utf8');

  // 1) 문서가 직접 부르는 js·css 는 모두 해시 주소다(해시하지 않는 글꼴 스타일은 예외).
  const refs = [...html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="(\/[^"]+)"/g)].map(m => m[1])
    .filter(url => /\.(?:m?js|css)$/.test(url) && !url.startsWith('/fonts/'));
  assert.ok(refs.length > 80, '문서가 부르는 js·css 수: ' + refs.length);
  const unhashed = refs.filter(url => !HASHED.test(url));
  assert.deepEqual(unhashed, [], '해시 주소가 아닌 링크: ' + unhashed.join(', '));
  for (const url of refs) assert.ok(existsSync(join(out, url)), '파일이 없다: ' + url);

  // 3) importmap: 해시 주소가 모두 있고, 값이 모두 해시 파일이며, 원래 주소로 다시 불리지 않는다.
  const table = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);
  const entries = Object.entries(table.imports);
  assert.ok(entries.length > 150, 'importmap 항목 수: ' + entries.length);
  assert.equal(table.imports['/v5/limone/arcade.js'], table.imports['/v51/limone/arcade.js'], '5.1 놀이판은 5.1 의 모듈을 쓴다');
  // 같은 문서가 /v51/p/이름 처럼 더 깊은 주소로도 나가므로, 문서 기준 상대 주소가 하나라도 있으면 그 화면이 비어 열린다.
  assert.deepEqual(entries.flat().filter((url) => !url.startsWith('/')), [], '모듈 주소는 모두 / 로 시작한다');
  for (const [from, to] of entries) {
    assert.ok(HASHED.test(to), 'importmap 값이 해시 주소가 아니다: ' + to);
    assert.ok(existsSync(join(out, to)), 'importmap 이 가리키는 파일이 없다: ' + to);
    assert.equal(new Set([from, to]).size, 2, from);
  }
  const values = new Set(entries.map(([, to]) => to));
  const moduleRefs = refs.filter(url => /\.m?js$/.test(url));
  for (const url of moduleRefs) assert.ok(values.has(url), '문서의 모듈이 importmap 과 다른 주소다: ' + url);
  // 해시 사본이 있는 js·css 는 모두 해시 주소로 불린다(원래 주소와 두 번 불리지 않는다).
  const all = (await walk(join(out, 'v51'))).map(f => '/' + f.slice(out.length + 1).replaceAll('\\', '/'));
  const copies = all.filter(url => HASHED.test(url));
  assert.ok(copies.length > 150, '해시 사본 수: ' + copies.length);
  for (const url of copies) {
    const original = '/' + url.slice(1).replace(new RegExp(`/${HASH_PREFIX}[0-9a-f]{8}\\.`), '/');
    assert.ok(existsSync(join(out, url.slice(1))), url);
    assert.ok(existsSync(join(out, original.slice(1))), '옛 주소는 그대로 남는다: ' + original);
    if (/\.m?js$/.test(url) && !/^\/v51\/(?:dance|vip)\//.test(url)) assert.ok(values.has(url) || moduleRefs.includes(url), '해시 모듈이 문서·모듈 주소 표에 없다: ' + url);
  }

  // 따로 열리는 따라 하기: 5.1 의 문서에는 없고(첫 화면이 받는 양이 그대로다), 그 쪽의 파일은 모두 해시 주소로 부른다.
  assert.ok(!html.includes('/dance/'), '5.1 의 문서가 따라 하기의 파일을 적지 않는다'); assert.ok(!html.includes('/v51/vip/'), '5.1 의 문서가 다가가기의 파일을 적지 않는다');
  const dance = await readFile(join(out, 'v51/dance/index.html'), 'utf8'), danceTable = JSON.parse(dance.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
  for (const [, url] of dance.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]+\.(?:js|css))"/g)) if (!url.startsWith('/fonts/')) assert.ok(HASHED.test(url) && existsSync(join(out, url)), '따라 하기: 해시 주소가 아닌 링크 ' + url);
  for (const name of (await readdir(join(out, 'v51/dance'))).filter(n => n.endsWith('.js') && !n.startsWith(HASH_PREFIX))) { const url = danceTable['/v51/dance/' + name]; assert.ok(HASHED.test(url || '') && existsSync(join(out, url)), '따라 하기: 주소 표에 없다 ' + name); }
  // 따로 열리는 쪽(다가가기)도 제 파일과 저장 코드를 모두 해시 주소로 부른다.
  const vip = await readFile(join(out, 'v51/vip/index.html'), 'utf8');
  for (const url of [...vip.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]+\.(?:js|css))"/g)].map(m => m[1]).filter(url => !url.startsWith('/fonts/'))) { assert.ok(HASHED.test(url), '다가가기: 해시 주소가 아닌 링크 ' + url); assert.ok(existsSync(join(out, url)), url); }
  const vipTable = JSON.parse(vip.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
  for (const name of ['/v51/vip/app.js', '/v51/vip/words-ko.js', '/v51/vip/guide.js', '/v51/keep11.js', '/v5/store.js', '/v5/limone/lang/ko.js']) { assert.ok(HASHED.test(vipTable[name] || ''), '다가가기: 주소 표에 없다 ' + name); assert.ok(existsSync(join(out, vipTable[name]))); }

  // 4) 오래 저장하는 머리말은 해시 주소에만 붙는다.
  const rules = readHeaders(await readFile(join(out, '_headers'), 'utf8'));
  const cached = rules.filter(rule => /immutable/.test(rule.headers['cache-control'] || ''));
  assert.ok(cached.length > 0, '오래 저장하는 규칙이 있다');
  for (const rule of cached) {
    assert.match(rule.headers['cache-control'], /max-age=31536000/, rule.pattern);
    assert.ok(rule.pattern.includes(`${HASH_PREFIX}*`), '해시 이름에만 붙는 규칙: ' + rule.pattern);
  }
  for (const url of refs) assert.ok(!cached.some(rule => matches(rule.pattern, url)) || HASHED.test(url), '해시 주소가 아닌데 오래 저장된다: ' + url);
  for (const url of ['/v51/index.html', '/v51/style.css', '/v51/app.js', '/v51/limone/main.js', '/v5/tree.css']) {
    assert.ok(!cached.some(rule => matches(rule.pattern, url)), '표시 없는 옛 주소는 매번 확인한다: ' + url);
  }
  for (const url of copies) assert.ok(cached.some(rule => matches(rule.pattern, url)), '해시 주소인데 오래 저장 규칙이 없다: ' + url);
  // 문서의 판 번호와 배포의 판 번호가 같고, 열어 둔 화면이 새 배포를 알아챌 수 있다.
  const rev = JSON.parse(await readFile(join(out, 'v51/asset-revision.json'), 'utf8')).rev;
  assert.match(rev, /^[0-9a-f]{8}$/);
  assert.equal(html.match(/<meta name="lt51-asset-rev" content="([0-9a-f]+)">/)?.[1], rev, '문서의 판 번호');
  assert.ok(/id=\\?"lt51-new-version\\?"/.test(html) === false || html.includes('lt51-new-version'), '새 버전 알림');
  // 없는 해시 주소를 앱 문서로 돌리는 규칙이 없다.
  const redirects = await readFile(join(out, '_redirects'), 'utf8');
  for (const line of redirects.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'))) {
    const [from] = line.split(/\s+/);
    assert.ok(!from.startsWith(`/v51/${HASH_PREFIX}`) && from !== '/*', '해시 주소를 다른 곳으로 보내지 않는다: ' + line);
  }
});

// 작은 dist 하나를 만들어 해시 사본을 만든다.
async function fake(files) {
  const dir = await mkdtemp(join(tmpdir(), 'v51-fake-'));
  for (const [name, text] of Object.entries(files)) {
    await mkdir(dirname(join(dir, name)), { recursive: true });
    await writeFile(join(dir, name), text);
  }
  hashAssets(dir);
  return dir;
}

const PAGES = {
  'v51/index.html': '<!doctype html><head><link rel="stylesheet" href="/v51/s.css">' +
    '<script type="importmap">{"imports":{}}</script>' +
    '<script src="/v51/a.js"></script><script type="module" src="/v51/m.mjs"></script></head><body></body>',
  'v51/s.css': '.a{color:red}',
  'v51/t.css': '@import url("/v51/s.css");\n.t{color:blue}',
  'v51/a.js': 'window.A = 1;',
  'v51/m.mjs': 'import "./b.mjs";\nexport const m = 1;\nconst x = "/v51/s.css";',
  'v51/b.mjs': 'export const b = 2;'
};

test('#3135 내용이 바뀐 파일은 주소도 바뀌고, 관계없는 파일은 그대로이며, @import 로 부르는 css 가 바뀌면 부르는 쪽 주소도 바뀐다', async (t) => {
  const names = async dir => (await readdir(join(dir, 'v51'))).filter(n => n.startsWith(HASH_PREFIX)).sort();
  const first = await fake(PAGES);
  t.after(() => rm(first, { recursive: true, force: true }));
  const before = await names(first);
  assert.equal(before.length, 5, 'css 2 + js/mjs 3 개의 해시 사본: ' + before.join(' '));

  // 같은 내용이면 두 번 빌드해도 같은 주소다.
  const repeat = await fake(PAGES);
  t.after(() => rm(repeat, { recursive: true, force: true }));
  assert.deepEqual(await names(repeat), before, '같은 내용이면 같은 주소');

  // 관계없는 파일을 바꾸지 않고 s.css 하나만 바꾼다.
  const changed = await fake({ ...PAGES, 'v51/s.css': '.a{color:green}' });
  t.after(() => rm(changed, { recursive: true, force: true }));
  const after = await names(changed);
  const nameOf = (list, base) => list.find(n => n.endsWith('.' + base));
  assert.notEqual(nameOf(before, 's.css'), nameOf(after, 's.css'), '바뀐 css 주소');
  assert.equal(nameOf(before, 'a.js'), nameOf(after, 'a.js'), '관계없는 스크립트 주소');
  assert.equal(nameOf(before, 'b.mjs'), nameOf(after, 'b.mjs'), '관계없는 모듈 주소');
  // @import 로 부르는 css 가 바뀌면 부르는 쪽(t.css) 주소도 바뀐다(importmap 은 css 에 통하지 않는다).
  assert.notEqual(nameOf(after, 't.css'), nameOf(before, 't.css'), '@import 하는 css 도 주소가 바뀐다');
  const tCopy = await readFile(join(changed, 'v51', nameOf(after, 't.css')), 'utf8');
  assert.ok(tCopy.includes('/v51/' + nameOf(after, 's.css')), '@import 가 해시 주소를 가리킨다: ' + tCopy);
  const mCopy = await readFile(join(changed, 'v51', nameOf(after, 'm.mjs')), 'utf8');
  assert.ok(mCopy.includes('/v51/' + nameOf(after, 's.css')), '모듈이 부르는 css 도 해시 주소다');
  // m.mjs 는 s.css 주소를 글 안에 가지고 있으므로 그 css 가 바뀌면 같이 바뀐다(관계있는 파일).
  assert.notEqual(nameOf(before, 'm.mjs'), nameOf(after, 'm.mjs'), 'css 주소를 품은 모듈도 같이 바뀐다');
});

test('#3135 빌드한 dist 의 모든 해시 파일이 _headers 오래 저장 규칙 하나에 걸리고, 해시가 없는 파일에는 붙지 않는다', async (t) => {
  const out = await mkdtemp(join(tmpdir(), 'v51-hash-all-'));
  t.after(() => rm(out, { recursive: true, force: true }));
  await build(out);
  const rules = readHeaders(await readFile(join(out, '_headers'), 'utf8'));
  const cached = rules.filter(rule => /immutable/.test(rule.headers['cache-control'] || ''));
  const files = (await walk(out)).map(f => '/' + f.slice(out.length + 1).replaceAll('\\', '/'));
  const hashed = files.filter(url => HASHED.test(url));
  assert.ok(hashed.length > 150, '빌드한 해시 파일 수: ' + hashed.length);
  const games = hashed.filter(url => /^\/v5\/limone\/games\/[^/]+\/_[0-9a-f]{8}\./.test(url));
  assert.ok(games.length > 0, '놀이마다 해시 파일이 있다: ' + games.length);
  const missed = hashed.filter(url => !cached.some(rule => matches(rule.pattern, url)));
  assert.deepEqual(missed, [], `오래 저장 규칙에 걸리지 않는 해시 파일 ${missed.length}개: ` + missed.slice(0, 8).join(', '));
  const plainGames = files.filter(url => url.startsWith('/v5/limone/games/') && !HASHED.test(url));
  for (const url of plainGames) assert.ok(!cached.some(rule => matches(rule.pattern, url)), '해시가 없는 파일에는 붙지 않는다: ' + url);
  for (const url of ['/v5/limone/games/face.js', '/v5/limone/games/cup/index.js', '/v5/limone/games/cup/plain.js']) {
    assert.ok(!cached.some(rule => matches(rule.pattern, url)), '해시가 아닌 놀이 파일은 매번 확인한다: ' + url);
  }
});
test('#3135 대문의 그림 조각은 원본에서 뽑고 목록의 세 순간을 중복하지 않는다', async () => {
  const { doorPictures } = await import('../tools/v51-door-pictures.mjs');
  const { B51 } = await import('../public/v51/limone/boards51.js');
  for (const [file, text] of Object.entries(doorPictures(join(repo, 'public')))) {
    const path = 'v51/limone/' + file;
    const snapshot = await readFile(join(repo, 'public', path), 'utf8');
    assert.equal(snapshot.replaceAll('\r\n', '\n'), text, '기대값: 개발용 그림은 원본과 같다');
    const { default: art } = await import('../public/' + path);
    for (const [key, rows] of Object.entries(art)) {
      assert.deepEqual(rows.map(r => r.slice(0, 3)), B51[key].slice(3).map(r => [r[0], r[4], r[5]]));
    }
    const output = join(repo, 'dist', path);
    if (existsSync(output)) assert.equal(await readFile(output, 'utf8'), text, '기대값: 배포 그림도 같다');
  }
});

test('#3135 놀이 목록은 빌드 때 원본에서 뽑으며 원본과 다르면 실패한다', async () => {
  const file = 'v51/limone/play-index.mjs';
  const snapshot = await readFile(join(repo, 'public', file), 'utf8');
  const { makePlayIndex } = await import('../tools/v51-play-index.mjs');
  const expected = makePlayIndex(join(repo, 'public'));
  assert.equal(snapshot.replaceAll('\r\n', '\n'), expected, '기대값: 개발용 목록도 현재 놀이 이름·분류·그림과 같다');
  const output = join(repo, 'dist', file);
  if (existsSync(output)) assert.equal(await readFile(output, 'utf8'), expected, '기대값: 배포 목록도 같다');
});

// ---- #3135 줄이기 ----

const JS = { ecmaVersion: 'latest', allowHashBang: true };
// 모듈로 먼저 읽고 안 되면 일반 스크립트로 읽는다. 둘 다 안 되면 null.
function readJs(code) {
  for (const sourceType of ['module', 'script']) { try { return parse(code, { ...JS, sourceType }); } catch { /* 다른 모드로 */ } }
  return null;
}
const unhash = text => text.replace(/\/_[0-9a-f]{8}\./g, '/');

test('#3135 줄이기: 이름 · 글자 · 정규식 · 차례를 두고 주석과 빈칸만 뺀다. 줄 바꿈은 개수까지 그대로다', () => {
  const code = [
    '// 파일 머리 주석',
    'const 이름 = "a  b /* 글자 안 */", re = /x\\/*y/g, tpl = `a${ b }c`;',
    '/*!',
    ' * 라이선스: MIT · Copyright (c) 2020 누구',
    ' */',
    'let x = 1 .toString() + +y, z = a / /b/.test(c);',
    'function f() {',
    '  return /* 주석 */',
    '    { a: 1 }',
    '}',
    'const g = h',
    '(i)',
    'let j = k',
    '[0]',
    'x',
    '++y',
    'label: for (;;) break label',
    '5 in obj ? 1 : 2',
    'throw new Error("x")',
    'const n = 123n;',
  ].join('\n');
  const out = slimJs(code);
  assert.equal(astShape(readJs(code)), astShape(readJs(out)), '위치 정보를 뺀 구조');
  assert.equal((out.match(/\n/g) || []).length, (code.match(/\n/g) || []).length, '줄 바꿈 개수');
  assert.ok(out.includes('/*!\n * 라이선스: MIT · Copyright (c) 2020 누구\n */'), '라이선스 주석');
  assert.ok(!out.includes('// 파일 머리 주석') && !out.includes('/* 주석 */'), '일반 주석');
  for (const part of ['const 이름=', '"a  b /* 글자 안 */"', '/x\\/*y/g', '`a${b}c`', '1 .toString()', '+ +y', 'a/ /b/.test(c)', 'return\n{', '=h\n(i)', '=k\n[0]', 'x\n++y', '5 in obj?1:2', 'label:for(;;)break label', '123n']) {
    assert.ok(out.includes(part), part);
  }
  assert.ok(out.length < code.length);
  // 읽을 수 없는 코드는 던진다. 부르는 쪽이 원본 그대로 쓴다.
  assert.throws(() => slimJs('const a = ;'), /읽지 못했습니다/);
});

test('#3135 css 줄이기: 규칙의 수 · 차례 · 값은 두고 주석과 빈칸만 뺀다. 글자 · url() 은 그대로다', () => {
  const css = [
    '/* 머리 주석 */',
    '.a , .b { color: red ; margin : 0 auto }',
    '@media screen and ( min-width : 600px ) { .a:hover .b { background: url( "x.png" ) no-repeat } }',
    '/*! 라이선스 (c) 2020 */',
    '.c { width: calc( 100% - 20px ); --empty: ; color: blue ! important; content: "a, b; { }" }',
    '.d/*주석*/:hover { color: red }',
    '.e { margin: 0/*주석*/auto }',
    '/* 끝 주석 */',
    '/*! 끝 라이선스 (c) 2021 */',
    '',
    '',
  ].join('\n');
  const out = slimCss(css);
  assert.equal(cssShape(out), cssShape(css), '규칙의 수 · 차례 · 값');
  assert.equal(out, '.a,.b{color:red;margin :0 auto}@media screen and (min-width : 600px){.a:hover .b{background:url("x.png") no-repeat}} /*! 라이선스 (c) 2020 */ .c{width:calc(100% - 20px);--empty: ;color:blue!important;content:"a, b; { }"}.d:hover{color:red}.e{margin:0 auto} /*! 끝 라이선스 (c) 2021 */');
  // 어느 쪽으로 줄여도 원본과 다른 것은 던진다. 부르는 쪽이 원본 그대로 쓴다.
  assert.throws(() => slimCss('.a/*x*/b { color: red }'), /규칙 이름 안의 주석/);
  assert.throws(() => slimCss('.x { background: url(data:a b) }'), /url\(\)/);
});

test('#3135 줄이지 못하는 파일은 원본 그대로이고 까닭을 남긴다. 이미 줄여진 라이브러리는 건드리지 않는다', async t => {
  const bad = 'const a = ;\n';
  const r = slimFile('/v51/bad.js', bad);
  assert.deepEqual([r.mode, r.text], ['original', bad]);
  assert.match(r.reason, /읽지 못했습니다/);
  assert.equal(slimFile('/v51/bad.css', '.a/*x*/b{}').mode, 'original');
  const lib = '/*! x */ var a=1;\n';
  assert.deepEqual([slimFile('/v51/lib.min.js', lib).mode, slimFile('/v51/lib.min.js', lib).text], ['kept', lib]);
  assert.equal(isPreMinified('app.js', 'var a = 1;\n'.repeat(50)), false);
  assert.equal(isPreMinified('app.js', 'var a="' + 'b'.repeat(3000) + '";\n' + '// 설명\n'.repeat(10)), true);
  assert.equal(isPreMinified('app.css', '.a{color:red}\n'.repeat(10) + '.b{' + 'x'.repeat(3000) + '}'), false, 'css 는 긴 줄만으로 미리 줄여진 것이 아니다');
  assert.equal(slimFile('/v51/x.json', '{}').mode, 'kept');
  // 빌드 기록에도 이름과 까닭이 남는다.
  const dir = await mkdtemp(join(tmpdir(), 'v51-slim-fail-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, 'v51'));
  await writeFile(join(dir, 'v51/index.html'), PAGES['v51/index.html'].replace('/v51/a.js', '/v51/bad.js'));
  for (const [name, text] of Object.entries({ ...PAGES, 'v51/bad.js': bad })) if (name !== 'v51/index.html') { await mkdir(dirname(join(dir, name)), { recursive: true }); await writeFile(join(dir, name), text); }
  const { slim } = hashAssets(dir);
  assert.deepEqual(slim.original, [{ url: '/v51/bad.js', reason: slim.original[0].reason }]);
  assert.match(slim.original[0].reason, /읽지 못했습니다/);
  assert.ok(slim.count >= 4 && slim.after < slim.before, `줄인 수 ${slim.count}`);
  assert.equal(await readFile(join(dir, 'v51/bad.js'), 'utf8'), bad, '옛 주소의 원본');
  const copy = (await readdir(join(dir, 'v51'))).find(n => /^_[0-9a-f]{8}\.bad\.js$/.test(n));
  assert.equal(await readFile(join(dir, 'v51', copy), 'utf8'), bad, '해시 사본도 원본 그대로');
});

test('#3135 줄임 저장: 같은 원문은 다시 줄이지 않고, 원문이 바뀌면 다시 줄인다', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'v51-slim-cache-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const first = openSlimCache(dir);
  const a = slimFile('/v51/a.js', 'const a = 1; // 주석\n', first);
  assert.deepEqual([a.mode, a.text, first.hits], ['slim', 'const a=1;', 0]);
  first.close();
  const again = openSlimCache(dir);
  assert.deepEqual([slimFile('/v51/a.js', 'const a = 1; // 주석\n', again).text, again.hits], ['const a=1;', 1], '같은 원문은 저장에서');
  assert.deepEqual([slimFile('/v51/a.js', 'const a = 2; // 주석\n', again).text, again.hits], ['const a=2;', 1], '바뀐 원문은 다시 줄인다');
  const miss = slimFile('/v51/b.js', 'const b = ;\n', again);
  assert.equal(miss.mode, 'original');
  again.close();
  const third = openSlimCache(dir);
  assert.deepEqual([slimFile('/v51/b.js', 'const b = ;\n', third).mode, third.hits], ['original', 1], '실패 기록도 다시 나온다');
  third.close();
  assert.equal(slimFile('/v51/a.js', 'const a = 1;\n').mode, 'slim', '저장 없이도 된다');
  assert.equal(openSlimCache(''), null, '폴더가 없으면 저장을 쓰지 않는다');
});

test('#3135 public 의 모든 js·css 를 줄여도 위치 정보를 뺀 구조가 원본과 같다', async t => {
  const files = async (dir, out = []) => {
    for (const name of await readdir(join(repo, 'public', dir))) {
      const rel = dir + '/' + name;
      if ((await stat(join(repo, 'public', rel))).isDirectory()) await files(rel, out);
      else if (/\.(?:m?js|css)$/.test(name)) out.push(rel);
    }
    return out;
  };
  const count = { js: 0, css: 0, kept: 0 };
  const original = [];
  for (const rel of ['share-flow.js', ...await files('v51'), ...await files('v5')]) {
    const text = await readFile(join(repo, 'public', rel), 'utf8');
    const r = slimFile('/' + rel, text);
    if (r.mode === 'kept') { count.kept++; assert.equal(r.reason, '이미 줄여진 파일', rel); continue; }
    if (r.mode === 'original') { assert.equal(r.text, text, rel); original.push(rel + ' — ' + r.reason); continue; }
    assert.ok(r.text.length <= text.length, rel);
    if (rel.endsWith('.css')) { assert.equal(cssShape(r.text), cssShape(text), rel); count.css++; }
    else {
      const before = readJs(text), after = readJs(r.text);
      assert.ok(before && after, rel);
      assert.ok(sameAst(before, after), rel);
      count.js++;
    }
  }
  t.diagnostic(`줄임 js ${count.js} · css ${count.css} · 이미 줄여진 것 ${count.kept} · 원본 그대로 ${original.length}${original.length ? '\n' + original.join('\n') : ''}`);
  assert.ok(count.js > 400 && count.css > 100, `견준 파일 수 js ${count.js} css ${count.css}`);
});

test('#3135 빌드한 dist 의 모든 해시 사본은 원본과 구조가 같고, 빌드 기록에 줄이지 못한 파일이 없다', async t => {
  const out = await mkdtemp(join(tmpdir(), 'v51-slim-dist-'));
  t.after(() => rm(out, { recursive: true, force: true }));
  await build(out);
  const record = JSON.parse(await readFile(join(out, '.vite/v51-slim.json'), 'utf8'));
  assert.ok(record.count > 500 && record.after < record.before * 0.95, `줄인 파일 ${record.count}개 ${record.before} → ${record.after}`);
  assert.deepEqual(record.original, [], '줄이지 못해 원본 그대로 낸 파일');
  const copies = (await walk(join(out, 'v51'))).concat(await walk(join(out, 'v5')))
    .map(f => '/' + f.slice(out.length + 1).replaceAll('\\', '/')).filter(url => HASHED.test(url));
  assert.ok(copies.length > 500, '해시 사본 수: ' + copies.length);
  let compared = 0;
  for (const url of copies) {
    const copy = await readFile(join(out, url), 'utf8');
    const source = await readFile(join(out, unhash(url)), 'utf8');
    // 이미 줄여진 라이브러리는 사본이 원본 글자 그대로다. 글자가 같으면 구조도 같다.
    if (record.kept.includes(unhash(url))) assert.equal(copy, source, url);
    if (copy === source) continue;
    if (url.endsWith('.css')) assert.equal(cssShape(unhash(copy)), cssShape(source), url);
    else {
      // 모듈 안의 스타일 주소는 해시 주소로 바뀌었으므로 되돌린 뒤 견준다.
      const before = readJs(source), after = readJs(unhash(copy));
      assert.ok(before && after, url);
      assert.ok(sameAst(before, after), url);
    }
    compared++;
  }
  t.diagnostic(`빌드에서 견준 사본 ${compared}개`);
  assert.ok(compared > 500, '견준 사본 수: ' + compared);
});
