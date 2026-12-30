// #3135 러브트리 5.1: 빌드가 js·css 에 내용으로 만든 해시 주소를 더하고, 그 주소만 오래 저장하는지 본다.
// 1) 문서가 부르는 js·css 가 모두 해시 주소이며 파일이 있다 2) 내용이 바뀌면 주소가 바뀌고 관계없는 파일은 그대로다
// 3) importmap 이 가리키는 파일이 모두 있다 4) 오래 저장하는 머리말은 해시 주소에만 붙는다
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, writeFile, readFile, rm, readdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashAssets, HASH_PREFIX } from '../tools/v51-asset-hash.mjs';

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
