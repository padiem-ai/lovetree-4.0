// #3115: 앞으로 5.1 을 기본 판으로 바꿔도 이미 나눈 공유 링크와 즐겨찾기 주소가 열려야 한다.
// 주소 꼴마다 지금 어디로 가는지 브라우저 없이 되는 만큼만 본다. 표는 docs/LINKS_41_TO_51.md.
// 이미 다른 시험이 보는 것은 다시 만들지 않는다(표에 시험 이름을 적었다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import vm from 'node:vm';
import { onRequest, rootVersionScript, DEFAULT_EDITION } from '../functions/index.js';

const root = new URL('../public/', import.meta.url);

async function redirectRules() {
  const lines = (await readFile(new URL('_redirects', root), 'utf8')).split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('#'));
  const rules = new Map();
  for (const line of lines) {
    const [from, to, code] = line.split(/\s+/);
    rules.set(from, { to, code });
  }
  return rules;
}

// 화면 주소 하나가 배포에서 어디로 가는지: 다시 쓰기 규칙이 있으면 그 자리, 없으면 있는 파일.
function targetOf(rules, path) {
  const rule = rules.get(path) || rules.get(path.replace(/\/[^/]+$/, '/*'));
  if (rule) return { to: rule.to, code: rule.code };
  if (existsSync(new URL('.' + path, root))) return { to: path, code: 'file' };
  return null;
}

test('5 와 5.1 의 화면 주소는 모두 그 판의 앱 문서 하나로 간다', async () => {
  const rules = await redirectRules();
  const shapes = [
    '/v5/door', '/v5/space', '/v5/tree', '/v5/new', '/v5/result', '/v5/room', '/v5/mix', '/v5/moments', '/v5/trees', '/v5/lovees', '/v5/p/tree_keeper',
    '/v51/door', '/v51/space', '/v51/tree', '/v51/new', '/v51/result', '/v51/room', '/v51/mix', '/v51/moments', '/v51/reel', '/v51/trees', '/v51/lovees',
    '/v51/rank', '/v51/find', '/v51/play', '/v51/lovee', '/v51/story', '/v51/p/tree_keeper'
  ];
  for (const path of shapes) {
    const target = targetOf(rules, path);
    assert.ok(target, path + ' 가 어디로도 가지 않는다');
    const page = path.startsWith('/v51/') ? '/v51/' : '/v5/';
    assert.equal(target.to, page, path + ' 는 한 쪽으로 가야 한다');
    assert.equal(target.code, '200', path + ' 는 주소를 바꾸지 않고 그 쪽을 그린다');
  }
  for (const page of ['/v5/', '/v51/']) assert.ok(existsSync(new URL('.' + page + 'index.html', root)), page + 'index.html');
});

test('옛 화면 사본 주소 /v41/design/views/* 는 한 벌 화면 /v41/views/ 로 301 넘긴다', async () => {
  const rules = await redirectRules();
  const rule = rules.get('/v41/design/views/*');
  assert.deepEqual(rule, { to: '/v41/views/:splat', code: '301' });
  assert.ok(existsSync(new URL('./v41/views/', root)), '/v41/views/ 가 있어야 받는다');
});

async function rootDocument() {
  const asset = '<!doctype html><html><head><link rel="canonical" href="https://lovetree.padiem.net/"><script src="shell.mjs"></script></head><body></body></html>';
  const env = { ASSETS: { fetch: async () => new Response(asset, { headers: { 'content-type': 'text/html' } }) } };
  const response = await onRequest({ request: new Request('https://lovetree.padiem.net/'), next: () => new Response('legacy'), env });
  return response.text();
}

// 루트 문서에 심긴 판 고르기 스크립트를 그대로 돌린다. 어디로 보냈는지(보내지 않았으면 빈 배열)를 돌려준다.
async function rootSwitchOf({ hash = '', search = '', ver = '', login41 = '', lang = 'ko-KR', saved = '', edition = DEFAULT_EDITION, blocked = false } = {}) {
  const html = await rootDocument();
  assert.ok(html.includes(rootVersionScript()), '루트 문서에 지금 기본 판의 판 고르기 스크립트가 있다');
  const script = /<script>(\(function\(\)\{try\{[\s\S]*?)<\/script>/.exec(html.replace(rootVersionScript(), () => rootVersionScript(edition)))?.[1];
  assert.ok(script, '판 고르기 스크립트를 꺼낸다');
  const moved = [];
  const local = new Map([...(ver ? [['lt72.ver', ver]] : []), ...(saved ? [['lt72.lang', saved]] : [])]);
  const session = new Map(login41 ? [['lt72.login41', login41]] : []);
  vm.runInNewContext(script, {
    location: { hash, search, replace: (to) => moved.push(to) },
    URLSearchParams,
    navigator: { language: lang },
    localStorage: { getItem: (key) => { if (blocked) throw new Error('막힘'); return local.has(key) ? local.get(key) : null; } },
    sessionStorage: {
      getItem: (key) => (session.has(key) ? session.get(key) : null),
      removeItem: (key) => session.delete(key)
    }
  });
  return moved;
}

test('루트(/)는 4.1 문서를 열고, 판을 고른 기억이 있고 해시 없는 주소만 그 판으로 보낸다', async () => {
  for (const edition of ['41', '51']) {
    const rootSwitch = (given) => rootSwitchOf({ ...given, edition });
  assert.deepEqual(await rootSwitch({ ver: '51' }), ['/v51/'], '고른 판이 5.1 이면 5.1 로 간다');
  assert.deepEqual(await rootSwitch({ ver: '5' }), ['/v5/'], '고른 판이 5 이면 5 로 간다');
  assert.deepEqual(await rootSwitch({ ver: '41' }), [], '4.1 을 고르면 그대로 둔다');
  assert.deepEqual(await rootSwitch({ ver: '51', search: '?lang=en' }), ['/v51/?lang=en'], 'lang 만 있으면 판을 고른다');
  assert.deepEqual(await rootSwitch({ ver: '51', search: '?p=pack1' }), [], 'lang 말고 다른 값이 있으면 옮기지 않는다');
  assert.deepEqual(await rootSwitch({ ver: '51', login41: '1' }), [], '4.1 에서 로그인하고 돌아온 길은 이어 간다');
  }
});

test('기본 판이 51 이면 고른 판이 없는 첫 주소는 5.1 을 연다. 한국어가 아니면 4.1 에 두고, 옛 주소와 4.1 을 고른 사람은 그대로다', async () => {
  assert.ok(['41', '51'].includes(DEFAULT_EDITION), '기본 판은 41 이나 51 이다');
  const rootSwitch = (given) => rootSwitchOf({ ...given, edition: '51' });
  assert.deepEqual(await rootSwitch(), ['/v51/'], '고른 적 없는 한국어 브라우저는 5.1');
  assert.deepEqual(await rootSwitch({ search: '?lang=ko', lang: 'en-US' }), ['/v51/?lang=ko'], '주소의 언어가 먼저다');
  assert.deepEqual(await rootSwitch({ saved: 'ko', lang: 'en-US' }), ['/v51/'], '저장한 언어가 브라우저 언어보다 먼저다');
  assert.deepEqual(await rootSwitch({ lang: 'en-US' }), [], '영어 브라우저는 4.1');
  assert.deepEqual(await rootSwitch({ saved: 'ja' }), [], '일본어를 고른 사람은 4.1');
  assert.deepEqual(await rootSwitch({ search: '?lang=th' }), [], '태국어 주소는 4.1');
  assert.deepEqual(await rootSwitch({ ver: '51', lang: 'en-US' }), ['/v51/'], '직접 5.1 을 고른 사람은 언어와 상관없이 5.1');
  assert.deepEqual(await rootSwitch({ ver: '41' }), [], '4.1 을 고른 사람은 4.1');
  assert.deepEqual(await rootSwitch({ login41: '1' }), [], '4.1 에서 로그인하고 돌아온 길은 4.1');
  assert.deepEqual(await rootSwitch({ search: '?p=pack1' }), [], 'lang 말고 다른 값이 있으면 옮기지 않는다');
  for (const hash of ['#share/LtShareId1234567890ab/book', '#visit/LtShareId1234567890ab/tree', '#u/tree_keeper', '#my/tree?tree=t1&moment=m1'])
    assert.deepEqual(await rootSwitch({ hash }), [], hash + ' 는 4.1 에서 열린다');
});

test('기본 판이 41 이거나 모르는 값이면 고른 판이 없는 첫 주소는 4.1 이다(되돌리기). 저장이 막힌 브라우저는 두 값 모두 4.1 이다', async () => {
  for (const edition of ['41', '5', '', 'x']) for (const given of [{}, { search: '?lang=ko' }, { lang: 'en-US' }, { saved: 'ko' }, { hash: '#home' }])
    assert.deepEqual(await rootSwitchOf({ ...given, edition }), [], edition + ' ' + JSON.stringify(given));
  for (const edition of ['41', '51']) assert.deepEqual(await rootSwitchOf({ blocked: true, edition }), [], edition + ' 저장 막힘');
});

test('이미 나눈 4.1 공유·방문·사람 주소는 루트에 판 기억이 있어도 4.1 에서 열린다', async () => {
  const rootSwitch = rootSwitchOf;
  // 4.1 주소는 해시에 있다. 해시가 있으면 루트 문서의 판 고르기 스크립트가 옮기지 않는다.
  for (const hash of ['#share/LtShareId1234567890ab/book', '#visit/LtShareId1234567890ab/tree', '#u/tree_keeper', '#my/tree?tree=t1&moment=m1']) {
    assert.deepEqual(await rootSwitch({ ver: '51', hash }), [], hash + ' 는 4.1 에 남는다');
    assert.deepEqual(await rootSwitch({ ver: '5', hash }), [], hash + ' 는 판 고르기와 상관없이 4.1 에 남는다');
  }
  // 해시 안의 주소 꼴은 4.1 의 경로 읽기가 그대로 받는다(다른 시험이 본다: tests/v41-selection-location.test.mjs, tests/v41-community.test.mjs).
  const { parseSelectionRoute } = await import('../public/v41/selection-location.mjs');
  assert.equal(parseSelectionRoute('#share/LtShareId1234567890ab/book').scope, 'public');
  assert.equal(parseSelectionRoute('#visit/LtShareId1234567890ab/tree').kind, 'visit');
});
