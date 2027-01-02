// #2840 러브트리 5 (1 이식): /v5/ 주소가 배포에서 한 쪽으로 모이고, 쪽이 부르는 파일이 모두 있으며,
// /api/ 대신 답하는 샘플 층이 실행본 서버와 같은 약속(성공은 JSON, 실패는 Error(상태 번호))을 지킨다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access, readdir, stat, mkdtemp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';

const root = new URL('../public/', import.meta.url);
const PAGES = ['door', 'space', 'tree', 'new', 'result', 'room', 'mix', 'moments'];

test('5.1 첫 문서의 요청 수와 압축 크기, 스타일 차례와 원본 주소를 지킨다', async t => {
  const { build } = await import('vite');
  const out = await mkdtemp(join(tmpdir(), 'first-load-'));
  t.after(() => rm(out, { recursive: true, force: true }));
  await build({ root: fileURLToPath(new URL('../', import.meta.url)), logLevel: 'silent', build: { outDir: out, emptyOutDir: true } });
  const html = await readFile(join(out, 'v51/index.html'), 'utf8');
  const original = await readFile(new URL('v51/index.html', root), 'utf8');
  // #3135 빌드한 문서는 js·css 를 내용 해시 주소로 부른다. 해시 표시를 되돌려 원래 주소로 견준다(차례와 속성은 그대로 본다).
  const unhashed = text => text.replace(/\/_[0-9a-f]{8}\./g, '/');
  const built = unhashed(html);
  const styles = text => [...text.matchAll(/<link rel="stylesheet" href="([^"]+)"([^>]*)>/g)].map(m => [m[1], m[2]]);
  const scripts = text => [...text.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>/g)].map(m => m[0]);
  assert.deepEqual(scripts(built), scripts(original), '각 스크립트의 주소·속성·실행 차례');
  // 첫 문서와 직접 부르는 스크립트·스타일만 센다. 화면을 연 뒤 쓰는 파일은 중복해서 세지 않는다.
  const refs = [...html.matchAll(/<(?:script\b[^>]*\bsrc|link rel="stylesheet" href)="([^"]+)"/g)].map(m => m[1]);
  const initial = [Buffer.from(html), ...await Promise.all(refs.map(f => readFile(join(out, f))))];
  const bytes = initial.reduce((sum, file) => sum + brotliCompressSync(file, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }).length, 0);
  assert.ok(initial.length <= 99, `첫 문서와 직접 부르는 파일 ${initial.length}개`);
  // #3213 80-3: 세계 첫눈 반한 초를 보내는 코드와 놀이 답 글이 첫 문서 묶음에 더해졌다.
  // #3281: 다른 탭 회원 바뀜 때 앞 회원의 것을 가리는 코드와 회원 확인 세 갈래(readWho)가 store.js 에 들어가 약 2000 바이트 늘었다.
  // #3281: 자료를 받는 동안 회원 확인 보호 · 모양 파일을 받기 전 메모 먼저 보이기 · 떠나며 남긴 메모 저장 · 모양 알림에 메뉴가 닫히지 않게 하며 약 1300 바이트 늘었다.
  // #3376: 댓글의 초 규칙과 초 칩을 트리 화면과 함께 쓰는 commentsec.js 와 넓은 화면 초 칩 CSS 가 첫 문서 묶음에 더해졌다(약 2600 바이트).
  // #3135: 해시 사본에서 주석과 빈칸을 빼어 761,000 에서 570,023 바이트로 줄었다. 한도는 재 값에 여유 5% 를 둔 것이다.
  assert.ok(bytes <= 598500, `첫 문서와 직접 부르는 파일 ${bytes}바이트`);
  const before = styles(original), after = styles(built);
  const packed = after.filter(([url]) => !before.some(([old]) => old === url));
  assert.equal(packed.length, 1);
  // 묶음은 연속한 일반 스타일을 한 파일로 모은 것이다. 원본 차례에서 그 묶음이 어디인지 정한다.
  const members = before.filter(([url]) => !after.some(([url2]) => url2 === url));
  const start = before.findIndex(([url]) => url === members[0][0]);
  assert.ok(members.length >= 5 && JSON.stringify(before.slice(start, start + members.length)) === JSON.stringify(members), '묶인 스타일은 원본에서 연속한다');
  // 배포 직후 묶음이 없거나 빈 응답이면 같은 위치에 원본을 복원한다.
  const packedHref = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m => m[1]).find(url => unhashed(url) === packed[0][0]);
  const at = html.indexOf(`<link rel="stylesheet" href="${packedHref}">`);
  const fallback = html.slice(at).match(/<script>([\s\S]*?)<\/script>/)[1];
  for (const sheet of [null, { cssRules: [] }, { cssRules: [{}] }]) {
    let written = '';
    const document = { currentScript: { previousElementSibling: { sheet } }, write: s => { written += s; } };
    vm.runInNewContext(fallback, { document }, { timeout: 1000 });
    if (sheet?.cssRules.length) assert.equal(written, '');
    else assert.deepEqual(styles(built.replace(/<link rel="stylesheet" href="\/v51\/first-[a-f0-9]+\.css">/, written)), before);
  }
  // #3135 묶음은 주석과 빈칸을 뺀 글이다. 글자 그대로가 아니라 규칙의 수 · 차례 · 값이 원본과 같은지 견준다.
  // 묶이지 않은 스타일(글꼴 등)은 원본 글자 그대로다.
  const { cssShape } = await import('../tools/v51-slim.mjs');
  const rules = body => JSON.parse(cssShape(body));
  const source = await Promise.all(before.map(([url]) => readFile(new URL(url.slice(1), root), 'utf8')));
  const stitched = await Promise.all(after.map(([url]) => readFile(join(out, url), 'utf8')));
  const expected = [
    ...before.slice(0, start).map(([url, media], i) => [rules(source[i]), media]),
    [members.flatMap((_, i) => rules(source[start + i])), ''],
    ...before.slice(start + members.length).map(([url, media], i) => [rules(source[start + members.length + i]), media])
  ];
  assert.deepEqual(after.map(([, media], i) => [rules(stitched[i]), media]), expected, '원본과 같은 규칙, 조건, 차례');
  for (const [i, [url]] of before.entries()) if (i < start || i >= start + members.length) assert.equal(await readFile(join(out, url), 'utf8'), source[i], url);
});

test('배포 규칙: /v5/ 안의 화면 주소는 모두 /v5/ 한 쪽으로 다시 쓰고 검색에서 뺀다', async () => {
  const rules = (await readFile(new URL('_redirects', root), 'utf8')).split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => l.split(/\s+/));
  for (const page of PAGES) {
    assert.ok(rules.some(([from, to, code]) => from === '/v5/' + page && to === '/v5/' && code === '200'), page + ' 다시 쓰기');
  }
  const headers = await readFile(new URL('_headers', root), 'utf8');
  assert.match(headers, /^\/v5\/\*\n\s+X-Robots-Tag: noindex$/m, '/v5/ 는 검색에 올리지 않는다');
  const routes = JSON.parse(await readFile(new URL('_routes.json', root), 'utf8'));
  assert.equal(routes.include.some((p) => p === '/v5' || p.startsWith('/v5/')), false, '/v5/ 는 함수 없이 정적 파일로만 간다');
});

test('/v5/index.html 이 부르는 파일은 모두 public 안에 있다', async () => {
  const html = await readFile(new URL('v5/index.html', root), 'utf8');
  const refs = [...html.matchAll(/(?:src|href)="(\/[^"#?]+)"/g)].map((m) => m[1]).filter((p) => p.includes('.'));
  assert.ok(refs.length >= 20, '쪽이 부르는 파일 수: ' + refs.length);
  for (const ref of refs) await access(new URL('.' + ref, root));
});

test('#3063 M0 배포 규칙: /v51/ 미리 보기도 /v5/ 와 같은 방식으로 한 쪽에 모으고 검색에서 뺀다', async () => {
  const rules = (await readFile(new URL('_redirects', root), 'utf8')).split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => l.split(/\s+/));
  for (const page of [...PAGES, 'reel', 'trees', 'lovees', 'play']) {
    assert.ok(rules.some(([from, to, code]) => from === '/v51/' + page && to === '/v51/' && code === '200'), '/v51/' + page + ' 다시 쓰기');
  }
  assert.ok(rules.some(([from, to, code]) => from === '/v51/p/*' && to === '/v51/' && code === '200'), '/v51/p/* 다시 쓰기');
  const headers = await readFile(new URL('_headers', root), 'utf8');
  assert.match(headers, /^\/v51\/\*\n\s+X-Robots-Tag: noindex$/m, '/v51/ 도 검색에 올리지 않는다');
  const routes = JSON.parse(await readFile(new URL('_routes.json', root), 'utf8'));
  assert.deepEqual(routes.include.filter((p) => p.startsWith('/v51')), ['/v51/door', '/v51/story', '/v51/guess/', '/v51/pal/'], '/v51/ 은 놀이 미리보기 카드 /v51/door, 이야기책 미리보기 카드 /v51/story, 뮤비 맞히기 도전장 /v51/guess/ 만 함수로 가고 나머지는 정적 파일이다');
});

test('#3063 껍데기: 공용 파일은 /v51/ 에 복사하지 않고 /v5/ 것을 부르며, /v51/ 쪽이 부르는 파일·화면 칸·import 가 모두 있다', async () => {
  // 1) 금지 목록: 서버 연결·로그인·재생기·사전·그림·글꼴·그림 조각은 /v5/ 한 벌만 둔다(갈라진 파일은 레인마다 늘어 허락 목록으로 적지 않는다).
  const BANNED = ['server-api.js', 'account.js', 'sample-api.js', 'player.js', 'lang.js', 'limone/lang', 'lemon', 'limone/assets', 'fonts', 'limone/views/kit.js'];
  const v51Files = (await readdir(new URL('v51/', root), { recursive: true })).map((p) => String(p).replace(/\\/g, '/'));
  for (const name of BANNED) {
    assert.equal(v51Files.some((p) => p === name || p.startsWith(name + '/')), false, name + ' 는 /v51/ 에 두지 않는다(/v5/ 것을 부른다)');
  }
  // 2) 쪽이 부르는 파일: /v5/ 또는 /v51/ 에 실제로 있고, 공용 파일은 /v5/ 것이다.
  const v51 = await readFile(new URL('v51/index.html', root), 'utf8');
  const v5 = await readFile(new URL('v5/index.html', root), 'utf8');
  assert.ok(v51.startsWith('<!doctype html>'));
  assert.notEqual(v51.trim(), v5.trim(), 'M1 껍데기는 M0 복사본과 달리 5.1 홈 구조를 가진다');
  for (const part of ['id="startCard"', 'id="likesBar"', 'id="laneKeep"', 'id="laneHot"', 'id="laneForYou"', 'data-t="forYou"']) {
    assert.ok(v51.includes(part), '5.1 껍데기에 ' + part);
  }
  assert.ok(v5.includes('href="/v5/style.css"') && !v5.includes('/v51/'), '/v5/ 껍데기는 /v51/ 을 부르지 않는다');
  const refs = [...v51.matchAll(/(?:src|href)="(\/[^"#?]+)"/g)].map((m) => m[1]).filter((p) => p.includes('.'));
  assert.ok(refs.length >= 20, '쪽이 부르는 파일 수: ' + refs.length);
  // /share-flow.js 는 4.1·5·5.1 이 한 벌로 쓴다. /v51/ 에 복사하지 않고 그 파일을 부른다.
  for (const ref of refs) {
    assert.ok(ref.startsWith('/v5/') || ref.startsWith('/v51/') || ref.startsWith('/fonts/') || ref === '/favicon.ico' || ref === '/share-flow.js', '/v5/ · /v51/ · 글꼴 · 공유 흐름만 부른다: ' + ref);
    await access(new URL('.' + ref, root));
  }
  for (const name of ['server-api.js', 'account.js', 'sample-api.js', 'player.js', 'lang.js']) {
    assert.ok(refs.includes('/v5/' + name), '/v5/' + name + ' 를 /v5/ 절대 경로로 부른다');
  }
  for (const name of ['app.js', 'home.js', 'hero.js', 'hero.css', 'style.css', 'tree.js', 'tree51.css', 'people.js', 'people51.css', 'limone/main.js', 'card.js', 'reel.js', 'search.js']) {
    assert.ok(refs.includes('/v51/' + name), '/v51/' + name + ' 를 /v51/ 절대 경로로 부른다');
  }
  // #3376 11판: [순간]과 [트리]의 본문은 처음 열 때 받는다. 앞 판의 두 파일은 코드만 남기고 부르지 않는다
  const homeCode = await readFile(new URL('v51/home.js', root), 'utf8');
  for (const name of ['moments11.js', 'trees11.js']) { assert.ok(homeCode.includes("import('/v51/" + name + "')"), name + ' 를 처음 열 때 받는다'); assert.equal(refs.includes('/v51/' + name), false, name + ' 는 첫 문서에 없다'); }
  for (const name of ['browse.js', 'moments.js']) assert.equal(refs.includes('/v51/' + name), false, '앞 판의 ' + name + ' 는 부르지 않는다');
  for (const name of ['app.js', 'home.js', 'hero.js', 'hero.css', 'style.css', 'tree.js', 'people.js', 'limone/main.js', 'reel.js']) {
    assert.equal(refs.includes('/v5/' + name), false, '/v5/' + name + ' 대신 /v51/ 갈라진 파일을 부른다');
  }
  assert.ok(v51.includes('/v5/limone/lang/'), 'limone/lang/* 사전도 /v5/ 절대 경로로 부른다');
  assert.equal(v51.includes('/v51/limone/lang/'), false, '사전 복사본을 부르지 않는다');
  // 3) /v5/index.html 의 화면 칸(id)이 빠지지 않았다. 일부러 뺀 칸이 생기면 이유와 함께 OMITTED 에 적는다.
  // rlTrees: 5.1 릴은 트리/순간 전환 대신 목록 단추로 보던 카드 목록에 돌아간다.
  const OMITTED = { leave: '나가기는 내 메뉴에 있다', quickOut: '두 칸은 내 메뉴 안에 있다', quickMe: '두 칸은 내 메뉴 안에 있다', quickOutGo: '두 칸은 내 메뉴 안에 있다', rlTrees: '목록으로 돌아가기', pnActs: '사람 화면의 [빠졌어]는 뺐다(디자인 물음의 답 46)', pnFall: '사람 화면의 [빠졌어]는 뺐다(디자인 물음의 답 46)', pnFalls: '[빠졌어] 옆의 오늘 빠진 수도 함께 뺐다(디자인에 없다)', laneRecent: '나의 공간의 [담은 순간]으로 옮김', lanePlay: '놀이는 놀이 메뉴에 있다', pick: '느낌 다섯은 #capFeel 에서 고른다', sentence: '적는 칸은 메모 하나다(확정 디자인 v7.12)', memoLeft: '적는 칸은 메모 하나다' };
  const ids = (html) => new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const v51Ids = ids(v51);
  assert.deepEqual([...ids(v5)].filter((id) => !v51Ids.has(id) && !(id in OMITTED)), [], '/v5/ 화면 칸이 /v51/ 에도 있다');
  // 4) /v51/ 의 모듈이 쓰는 상대 경로 import 가 /v51/ 에서 404 나지 않는다(없는 파일을 상대 경로로 부르지 않는다).
  const misses = [];
  for (const rel of v51Files.filter((p) => /\.m?js$/.test(p))) {
    const code = await readFile(new URL('v51/' + rel, root), 'utf8');
    for (const m of code.matchAll(/(?:^|[;\n])\s*import\s+(?:[^'"\n;]*?\s+from\s+)?['"]([^'"]+)['"]/g)) {
      const spec = m[1];
      if (!spec.startsWith('.') && !spec.startsWith('/')) continue;
      const target = new URL(spec, 'http://x/v51/' + rel).pathname;
      try { await access(new URL('.' + target, root)); } catch { misses.push(rel + ' → ' + spec); }
    }
  }
  assert.deepEqual(misses, [], '/v51/ 상대·절대 경로 import 가 모두 있다');
  const door = await readFile(new URL('v51/limone/door.js', root), 'utf8');
  assert.ok(door.includes("sheet('/v51/limone/door.css')"), '5.1 대문은 /v51/ 대문 CSS 를 입는다');
  assert.equal(door.includes("sheet('/v5/limone/door.css')"), false, '대문 CSS 도 /v51/ 갈라진 것을 쓴다');
  assert.ok(door.includes("from '/v5/limone/shapes.js'") && door.includes("from '/v5/limone/arcade.js'"), '대문 모듈은 /v5/ 공용 모양·놀이판을 부른다');
  const app = await readFile(new URL('v51/app.js', root), 'utf8');
  assert.equal(/\bBASE\b/.test(app.replace(/\/\/.*$/gm, '')), false, '5.1 app.js 는 /v5 BASE 대신 base() 를 쓴다');
  assert.equal((await readFile(new URL('v51/hero.js', root), 'utf8')).includes('heroDoor'), false, '확정 디자인의 배너에는 대문 링크가 없다');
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
  assert.ok(v51.includes('src="/v51/people.js"'), '러비·사람 모듈은 /v51/people.js 를 쓴다');
  assert.ok(v5.includes('src="/v5/reel.js"') && v5.includes('id="rlTrees"'), '/v5/ 화면은 바꾸지 않는다');
  const redirects = await readFile(new URL('_redirects', root), 'utf8');
  assert.match(redirects, /^\/v51\/reel \/v51\/ 200$/m, '/v51/reel 다시 쓰기');
  // #3213 11판: 첫 문서의 reel.js 는 겉만이고, 본문은 순간 화면을 처음 열 때 받는다
  assert.ok((await readFile(new URL('v51/reel.js', root), 'utf8')).includes("import('/v51/reel-view.js')") && !v51.includes('reel-view.js') && !v51.includes('reel12.css'), '순간 화면의 본문과 모양은 첫 문서에 없다');
  // #3213 11판: 휴대폰의 트리 화면도 트리를 처음 열 때 받는다
  assert.ok((await readFile(new URL('v51/tree.js', root), 'utf8')).includes("import('/v51/pocket51.js')") && !/pocket51|pocket-words/.test(v51), '휴대폰 트리 화면의 본문과 모양은 첫 문서에 없다');
  const reel = await readFile(new URL('v51/reel-view.js', root), 'utf8');
  assert.ok(reel.includes("$('rlGrid')") && reel.includes('kind===\'cat\'') && reel.includes("'/v51/tree?"), '갈라진 릴은 목록 복귀·카드 차례·/v51/ 공유 주소를 쓴다');
  const moments = await readFile(new URL('v51/moments.js', root), 'utf8');
  assert.ok(moments.includes("LT.go('/reel'") && !/account\.rank/.test(moments.replace(/\/\/.*$/gm, '')), '목록은 /reel 로 이어 보고 서버에 없는 기간별 순위를 부르지 않는다');
  const [moments11, trees11] = await Promise.all(['moments11.js', 'trees11.js'].map((n) => readFile(new URL('v51/' + n, root), 'utf8')));
  assert.ok(moments11.includes("LT.go('/reel'") && trees11.includes("LT.go('/reel'") && moments11.includes('Safe.spot'), '새 두 화면도 /reel 로 이어 보고, 카드의 신고는 남는다');
  const browse = await readFile(new URL('v51/browse.js', root), 'utf8');
  assert.ok(browse.includes('firstSavedAt') && browse.includes('Topic.query'), '트리 목록은 담은 날과 검색 규칙을 쓴다');
});

// #3063: /v51/ 은 /v5/ 를 복사해 갈라진 판이다 — 갈라진 뒤 /v5/ 에만 들어간 고침이 /v51/ 에 빠지지 않게,
// 사본마다 '마지막으로 맞춘 /v5/ 내용의 해시'를 작은 표(public/v51/v5-sync.json, 파일마다 한 줄)로 두고 여기서 지킨다.
// 사본인지는 폴더로 안다: public/v5/ 에 같은 이름의 파일이 있으면 사본이고(표에 해시 한 줄), 없으면 5.1 전용이다(표에 적지 않는다).
// /v5/ 쪽 파일이 바뀌었는데 표가 그대로면 실패하고, 고치는 법을 알려 준다. 줄 끝(CRLF) 차이는 무시한다.
test('#3063 v51 사본이 마지막으로 맞춘 v5 해시와 같은지 — v5 가 바뀌면 사본도 맞추거나 이유를 적고 표를 고친다', async () => {
  const table = JSON.parse(await readFile(new URL('v51/v5-sync.json', root), 'utf8'));
  const norm = (text) => text.replace(/\r\n/g, '\n');
  const sha = async (rel) => createHash('sha256').update(norm(await readFile(new URL(rel, root), 'utf8'))).digest('hex').slice(0, 16);
  const listed = Object.keys(table).filter((key) => key !== '_note').sort();
  // 표는 이름순이다(설명 줄 _note 는 맨 위). 새 줄을 끝에 덧붙이면 여러 PR 이 같은 자리를 고쳐 겹친다 — 이름순 자리에 넣는다.
  const written = Object.keys(table);
  assert.equal(written[0], '_note', 'public/v51/v5-sync.json 의 설명 줄(_note)은 맨 위에 둡니다');
  const outOfOrder = written.slice(1).find((key, i) => i > 0 && written[i] > key);
  assert.equal(outOfOrder, undefined, 'public/v51/v5-sync.json 은 이름순입니다 — "' + outOfOrder + '" 줄을 끝이 아니라 이름순 자리로 옮기세요');
  // 파일마다 한 줄이다(여러 줄을 한 줄에 적거나 한 줄을 나눠 적지 않는다).
  const rows = norm(await readFile(new URL('v51/v5-sync.json', root), 'utf8')).split('\n').filter((line) => line.trim() && !/^[{}]$/.test(line.trim()));
  assert.equal(rows.length, written.length, 'public/v51/v5-sync.json 은 파일마다 한 줄입니다');
  const all = (await readdir(new URL('v51/', root), { recursive: true })).map((p) => String(p).replace(/\\/g, '/'));
  const isFile = await Promise.all(all.map((p) => stat(new URL('v51/' + p, root)).then((s) => s.isFile(), () => false)));
  const v51Files = all.filter((p, i) => isFile[i] && p !== 'v5-sync.json').sort();
  assert.deepEqual(listed.filter((p) => !v51Files.includes(p)), [], '표에만 있고 public/v51/ 에 없는 파일 — public/v51/v5-sync.json 에서 그 줄을 삭제하거나 파일을 되살리세요');
  const inV5 = (rel) => existsSync(new URL('v5/' + rel, root));
  const errors = [];
  // 새 5.1 전용 파일은 여기에 걸리지 않는다. 같은 이름의 파일이 양쪽에 있는데 표에 없을 때만 알린다(어느 쪽이 나중에 생겼든).
  for (const rel of v51Files) if (!listed.includes(rel) && inV5(rel))
    errors.push('public/v51/' + rel + ' 과 같은 이름의 public/v5/' + rel + ' 가 있는데 표에 없습니다 — 사본으로 맞추고 public/v51/v5-sync.json 의 이름순 자리에 "' + rel + '": "' + await sha('v5/' + rel) + '" 를 더하세요');
  for (const rel of listed) {
    const want = table[rel];
    if (!inV5(rel)) { errors.push('public/v5/' + rel + ' 이 없습니다 — 5.1 전용 파일은 표에 적지 않습니다. public/v51/v5-sync.json 에서 "' + rel + '" 줄을 삭제하세요'); continue; }
    const got = await sha('v5/' + rel);
    if (got !== want) errors.push('public/v51/' + rel + ' 이 마지막으로 맞춘 뒤 public/v5/' + rel + ' 가 바뀌었습니다 — public/v51/' + rel + ' 에도 맞추거나 필요 없으면 이유를 적고 public/v51/v5-sync.json 의 "' + rel + '" 해시를 ' + got + ' 로 고치세요');
  }
  assert.deepEqual(errors, [], 'v51 사본이 v5 와 어긋났습니다:\n' + errors.join('\n'));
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
// #3213 화면과 함께 늦게 받는 글: 순간 화면(reel-words.js) · 휴대폰의 트리 화면(pocket-words.js). 여섯 언어가 다 있어야 한다.
const lateWordsOf = new Map();
const reelWords = (code) => lateWords(code, 'reel-words');
async function lateWords(code, name) {
  const mark = name + code; if (lateWordsOf.has(mark)) return lateWordsOf.get(mark);
  const had = [globalThis.Lang, globalThis.LANG]; globalThis.Lang = { now: code }; globalThis.LANG = {};
  try { await import(new URL('v51/' + name + '.js', root) + '?' + code); lateWordsOf.set(mark, globalThis.LANG); return globalThis.LANG; } finally { [globalThis.Lang, globalThis.LANG] = had; }
}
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
  for (const code of LANGS5) dicts[code] = { ...(await reelWords(code)), ...(await lateWords(code, 'pocket-words')), ...(code === 'ko' ? { ...(await lateWords(code, 'movie-words')), ...(await lateWords(code, 'journey-words')), ...(await lateWords(code, 'compose-words')), ...(await lateWords(code, 'feelword-words')) } : {}), ...(await langDict(code)) };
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
  const own = Object.keys(await reelWords('ko')); assert.ok(own.length > 60);
  for (const code of LANGS5) { const words = await reelWords(code); assert.deepEqual(own.filter((key) => typeof words[key] !== 'string' || !words[key].trim() || code !== 'ko' && /[가-힣]/.test(words[key])), [], code + ': 순간 화면의 글'); }
  const pocket = Object.keys(await lateWords('ko', 'pocket-words')); assert.ok(pocket.length > 60);
  for (const code of LANGS5) { const words = await lateWords(code, 'pocket-words'); assert.deepEqual(pocket.filter((key) => typeof words[key] !== 'string' || !words[key].trim() || code !== 'ko' && /[가-힣]/.test(words[key]) || (/\{\w+/.exec(words[key])?.[0] || '') !== (/\{\w+/.exec(dicts.ko[key])?.[0] || '')), [], code + ': 휴대폰 트리 화면의 글'); }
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

test('#3135 속도 표는 주소마다 조건을 나누고 빠지거나 겹친 회차를 거부한다', async () => {
  const { routes, summarize } = await import('../tools/v51-speed.mjs');
  const paths = routes(fileURLToPath(root));
  assert.equal(new Set(paths).size, paths.length);
  for (const path of ['/v51/', '/v51/door', '/v51/tree', '/v51/p/*', '/v51/reel', '/v51/vip/onair/', '/v51/agent/tree/']) {
    assert.ok(paths.includes(path), path);
  }
  const rows = [90, 20, 10, 40, 30].map((fcp, i) => ({
    build: 'sample', path: '/v51/', role: 'guest', width: 390, net: 'fast', round: i + 1,
    fcp, load: 150 - fcp, ready: 200 - fcp, bytes: fcp * 100, requests: 2, status: 200, errors: 0
  }));
  const both = rows.concat(rows.map(row => ({ ...row, role: 'member', load: 600 })));
  const table = summarize(both);
  assert.equal(table.length, 2);
  assert.deepEqual(table.map(t => [t.fcp, t.load, t.ready, t.bytes, t.requests]), [[30, 120, 170, 3000, 2], [30, 600, 170, 3000, 2]]);
  assert.throws(() => summarize(rows.slice(1)));
  assert.throws(() => summarize([...rows.slice(1), rows[1]]));
  assert.throws(() => summarize([{ ...rows[0], ready: null }, ...rows.slice(1)]));
  assert.throws(() => summarize([{ ...rows[0], status: 404 }, ...rows.slice(1)]));
});

test('#3115 5.1 앱 설치 자료: 매니페스트는 /v51/을 열고 서비스 워커는 /v51/ 범위이며 4.1 설치 자료는 그대로다', async () => {
  const root = new URL('../public/', import.meta.url);
  const read = (rel) => readFile(new URL(rel, root), 'utf8');
  const m51 = JSON.parse(await read('v51/manifest.webmanifest'));
  assert.equal(m51.name, 'LoveTree');
  assert.equal(m51.short_name, '러브트리');
  assert.equal(m51.start_url, '/v51/');
  assert.equal(m51.scope, '/v51/');
  assert.equal(m51.display, 'standalone');
  assert.equal(m51.theme_color, '#0d0e10', '첫 화면(어두운 기본) 배경색과 같다');
  assert.equal(m51.background_color, '#0d0e10', '첫 화면(어두운 기본) 배경색과 같다');
  assert.equal(m51.lang, 'ko');
  assert.equal(m51.dir, 'ltr');
  assert.ok(m51.icons.some((icon) => icon.sizes === '192x192'), '192 아이콘');
  assert.ok(m51.icons.some((icon) => icon.sizes === '512x512'), '512 아이콘');
  // #789 ②: 안드로이드 둥근 아이콘(maskable)은 있는 그림에 여백만 더한 것이다. 192·512 둘 다 있다.
  for (const size of ['192x192', '512x512']) {
    const maskable = m51.icons.find((icon) => icon.sizes === size && String(icon.purpose || '').trim().split(/[ 	]+/).includes('maskable'));
    assert.ok(maskable, size + ' maskable 아이콘');
    assert.ok(maskable.src.startsWith('/v51/icons/'), 'maskable 아이콘은 /v51/icons/ 에 있다');
    const bytes = await readFile(new URL('.' + maskable.src, root));
    assert.deepEqual([...bytes.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], maskable.src + ' PNG');
    const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
    assert.deepEqual([width, height], size.split('x').map(Number), maskable.src + ' 그림 크기');
  }
  const sw51 = await read('v51/sw.js');
  assert.match(sw51, /addEventListener\('install'/);
  assert.match(sw51, /addEventListener\('activate'/);
  assert.equal(/addEventListener\(\s*['"]fetch|self\.caches|caches\.open/.test(sw51), false, '5.1 서비스 워커는 예전 화면이나 로그인 /api/ 응답을 기기에 캐시하지 않는다');
  assert.equal(sw51.includes('/api/'), false, '5.1 서비스 워커는 /api/ 를 붙잡지 않는다');
  const html51 = await read('v51/index.html');
  assert.ok(html51.includes('<link rel="manifest" href="/v51/manifest.webmanifest">'));
  assert.ok(html51.includes("serviceWorker.register('/v51/sw.js',{scope:'/v51/'}"));
  // #789 ②: 아이폰 홈 화면 아이콘(180)과 이름.
  const apple = html51.match(/<link rel="apple-touch-icon" sizes="180x180" href="([^"]+)">/);
  assert.ok(apple, '아이폰 홈 화면 아이콘 링크');
  const appleBytes = await readFile(new URL('.' + apple[1], root));
  assert.deepEqual([appleBytes.readUInt32BE(16), appleBytes.readUInt32BE(20)], [180, 180], '아이폰 아이콘 180x180');
  assert.ok(html51.includes('<meta name="apple-mobile-web-app-title" content="러브트리">'), '아이폰 홈 화면 이름');
  assert.ok(html51.includes('<meta name="theme-color" content="#0d0e10">'), '첫 화면 색');
  const m41 = JSON.parse(await read('v41/manifest.webmanifest'));
  assert.equal(m41.start_url, '/v41/', '4.1 매니페스트는 그대로 /v41/ 을 연다');
  const sw41 = await read('v41/sw.js');
  assert.match(sw41, /skipWaiting/);
  const html41 = await read('v41/index.html');
  assert.ok(html41.includes("serviceWorker.register('/v41/sw.js',{scope:'/v41/'}"), '4.1 서비스 워커 등록도 그대로다');
  assert.ok(html41.includes('<link rel="manifest" href="manifest.webmanifest">'));
});

// #789 ①: 유튜브 [공유]로 설치한 5.1 에서 영상을 받는다.
test('#789 ① 5.1 공유 받기: share_target 이 /v51/share/ 로 제목·글·주소를 싣고, 작은 쪽이 5.1 로 넘긴다', async () => {
  const m = JSON.parse(await readFile(new URL('v51/manifest.webmanifest', root), 'utf8'));
  const st = m.share_target;
  assert.ok(st, 'share_target 이 있다');
  assert.equal(st.method, 'GET');
  assert.equal(st.action, '/v51/share/');
  assert.ok(st.action.startsWith('/v51/'), '공유 착지 경로는 /v51/ 안이다');
  assert.deepEqual(st.params, { title: 'title', text: 'text', url: 'url' });
  const html = await readFile(new URL('v51/share/index.html', root), 'utf8');
  assert.ok(html.includes("from '/v51/share-in.mjs'"), '판정은 share-in.mjs 한 벌을 쓴다');
  assert.ok(html.includes("location.replace('/v51/?do=share')"), '5.1 의 ?do= 길로 넘긴다');
  assert.equal(/\.innerHTML\b|outerHTML|document\.write/.test(html), false, '받은 글을 HTML 로 넣지 않는다');
  await access(new URL('v51/share-in.mjs', root));
});

test('#789 ① 공유 글에서 주소 찾기: 제목·글은 길이만 보고, 꺼낸 주소에만 글자 검사를 하며, 담을 수 있는 영상이 나올 때까지 차례로 본다', async () => {
  const m = await import('../public/v51/share-in.mjs');
  assert.deepEqual(m.readShareParams('?title=%EC%A0%9C%EB%AA%A9&text=t+https%3A%2F%2Fa.test%2F1&url='), { title: '제목', text: 't https://a.test/1', url: '' });
  // 제목·글에 꺾쇠나 줄바꿈이 있어도 길이만 넘지 않으면 막지 않는다.
  assert.equal(m.shareValueProblem('aespa <Drama>', '제목\n둘째 줄 https://youtu.be/dQw4w9WgXcQ', 'url'), '');
  assert.equal(m.shareValueProblem('x'.repeat(m.SHARE_MAX_VALUE_LENGTH + 1)), 'long');
  const got = m.findShareVideo({ title: 'aespa <Drama>', text: '이거 봐\nhttps://youtu.be/dQw4w9WgXcQ' });
  assert.equal(got && got.url, 'https://youtu.be/dQw4w9WgXcQ', '제목의 꺾쇠·글의 줄바꿈이 공유를 막지 않는다');
  assert.equal(m.candidateShareUrls({ url: '', text: '제목입니다! https://youtu.be/dQw4w9WgXcQ.', title: '제목' })[0], 'https://youtu.be/dQw4w9WgXcQ', '끝 문장부호 제거');
  assert.equal(m.findShareVideo({ url: 'ftp://a.test/x', text: 'https://youtu.be/dQw4w9WgXcQ', title: '' }).url, 'https://youtu.be/dQw4w9WgXcQ');
  assert.equal(m.findShareVideo({ url: '주소없음', text: '', title: '' }), null);
  // 주소가 여럿이면 담을 수 있는 영상이 나올 때까지 차례로 본다.
  const multi = m.findShareVideo({ text: 'https://example.com/a https://www.youtube.com/playlist?list=PL1 https://youtu.be/dQw4w9WgXcQ https://youtu.be/aaaaaaaaaaa' });
  assert.equal(multi && multi.url, 'https://youtu.be/dQw4w9WgXcQ', '앞의 비영상 주소는 건너뛰고 첫 영상 주소');
  const multi2 = m.findShareVideo({ url: 'https://example.com/none', text: 'https://youtu.be/aaaaaaaaaaa and https://youtu.be/dQw4w9WgXcQ' });
  assert.equal(multi2 && multi2.url, 'https://youtu.be/aaaaaaaaaaa', 'url 칸 → 글 차례');
  // 글자 검사는 꺼낸 주소에만: 꺾쇠·제어 문자가 섞인 주소는 거르고 다음 주소를 본다.
  assert.equal(m.shareUrlProblem('https://a.test/<script>'), 'script');
  assert.equal(m.shareUrlProblem('https://a.test/\u0007'), 'script');
  assert.equal(m.shareUrlProblem('https://a.test/' + 'a'.repeat(m.SHARE_MAX_URL_LENGTH)), 'long');
  const mixed = m.findShareVideo({ text: 'https://youtu.be/dQw4w9WgXcQ\u0007 그다음 https://youtu.be/aaaaaaaaaaa' });
  assert.equal(mixed && mixed.url, 'https://youtu.be/aaaaaaaaaaa', '글자 검사에 걸린 주소는 건너뛴다');
  // 긴 값(4,096자 넘음)은 주소가 있어도 받지 않는다.
  assert.equal(m.shareValueProblem('https://youtu.be/dQw4w9WgXcQ', 'x'.repeat(m.SHARE_MAX_VALUE_LENGTH + 1), ''), 'long');
});

test('#789 ① 담을 수 있는 영상 주소: 유튜브 보통·쇼츠·짧은 주소·시작 초, 틱톡, 다른 사이트는 거른다', async () => {
  const m = await import('../public/v51/share-in.mjs');
  const rows = [
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', { kind: 'youtube', id: 'dQw4w9WgXcQ', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }],
    ['https://youtu.be/dQw4w9WgXcQ?si=abc123', { kind: 'youtube', id: 'dQw4w9WgXcQ', url: 'https://youtu.be/dQw4w9WgXcQ' }],
    ['https://www.youtube.com/shorts/dQw4w9WgXcQ', { kind: 'youtube', id: 'dQw4w9WgXcQ', vertical: true, url: 'https://www.youtube.com/shorts/dQw4w9WgXcQ' }],
    ['https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=90', { kind: 'youtube', id: 'dQw4w9WgXcQ', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=90' }],
    ['https://youtu.be/dQw4w9WgXcQ?t=1m30s', { kind: 'youtube', id: 'dQw4w9WgXcQ', url: 'https://youtu.be/dQw4w9WgXcQ?t=1m30s' }],
    ['https://www.youtube.com/live/dQw4w9WgXcQ?start=30', { kind: 'youtube', id: 'dQw4w9WgXcQ', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30' }],
    ['https://www.tiktok.com/@creator/video/7371234567890123456?is_from_webapp=1', { kind: 'tiktok', videoId: '7371234567890123456', url: 'https://www.tiktok.com/@creator/video/7371234567890123456' }],
    ['https://vm.tiktok.com/ZMabc123/', { kind: 'tiktok', videoId: '', url: 'https://vm.tiktok.com/ZMabc123' }]
  ];
  for (const [input, want] of rows) {
    const got = m.videoOf(input);
    assert.ok(got, input);
    assert.equal(got.kind, want.kind, input);
    assert.equal(got.url, want.url, input);
    if (want.id) assert.equal(got.id, want.id, input);
    if (want.videoId) assert.equal(got.videoId, want.videoId, input);
    if (want.vertical) assert.equal(got.vertical, true, input);
  }
  const bad = [
    'https://www.youtube.com/playlist?list=PL123', 'https://www.youtube.com/@channel', 'https://www.youtube.com/watch?v=short',
    'https://www.youtube.com.evil.test/watch?v=dQw4w9WgXcQ', 'https://evil.test/?u=https://youtu.be/dQw4w9WgXcQ',
    'https://example.com/watch?v=dQw4w9WgXcQ', 'javascript:alert(1)', 'data:text/html,<script>1</script>',
    'https://www.tiktok.com/@creator', 'https://www.tiktok.com/@creator/video/123', 'https://vm.tiktok.com/', 'https://user:pass@youtu.be/dQw4w9WgXcQ', ''
  ];
  for (const input of bad) assert.equal(m.videoOf(input), null, input);
});

test('#789 ① 받은 주소는 이 탭에만 잠깐 둔다: 쓰고, 읽고, 지우고, 오래되면 사라진다', async () => {
  const m = await import('../public/v51/share-in.mjs');
  const store = new Map();
  const storage = { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  let now = 1000;
  const slot = m.createShareSlot(storage, () => now);
  assert.equal(slot.read(), null, '처음에는 비어 있다');
  slot.write('https://youtu.be/dQw4w9WgXcQ');
  assert.equal(slot.read(), 'https://youtu.be/dQw4w9WgXcQ', '같은 탭에서 읽는다');
  slot.clear();
  assert.equal(slot.read(), null, '지우면 사라진다');
  slot.write('');
  assert.equal(slot.read(), '', '빈 글은 담을 수 있는 영상이 아니라는 표시');
  slot.clear();
  slot.write('https://youtu.be/dQw4w9WgXcQ');
  now += m.SHARE_SLOT_TTL_MS + 1;
  assert.equal(slot.read(), null, '오래되면 사라진다');
  assert.equal(store.size, 0, '오래된 값은 지운다');
  assert.equal(m.createShareSlot(null).read(), null, '저장소가 없어도 터지지 않는다');
});
