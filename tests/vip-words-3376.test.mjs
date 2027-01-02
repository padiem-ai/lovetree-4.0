// 다가가기의 글과 주소(#3376): 코드에 박힌 한국어가 없고, 열쇠가 모두 있으며, 이 기기에 적는 이름이 나가기와 개인정보 목록에 맞는다
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { parse } from 'acorn';
import KO from '../public/v51/vip/words-ko.js';

const root = new URL('../public/v51/vip/', import.meta.url), text = (name) => readFile(new URL(name, root), 'utf8');
const KOREAN = /[가-힣]/, CODE = (await readdir(root)).filter((n) => n.endsWith('.js') && n !== 'words-ko.js');
// 화면의 글이 아니라 공연 자료(data.json)와 견주는 말: 자료의 칸 · 묶음 · 응원봉 모양 · 느낌 · 가수와 노래의 다른 이름
const DATA = new Set(['전체', '올린 곳', '|가림', '연습', '무대', '옷', '맞음', '어림', '하트', '꽃', '별', '잎', '물방울', '반짝', '레몬', '공연장', '카리나', '에스파', '한 곡', '멤버', '카메라', '해외', '안무', '챌린지', '세대', '경연', '트로트', '발굴', '일본', '신인', '해외 팝', '이어 부르기', '90년대', '2000년대', '2010년대', '@한 곡', '@무대', '@연습', '에이티즈', '방탄소년단', '농구', '느낌 색', '각도', '방송 화면', '산', '로', '설렘', '웃음', '뭉클', '멋짐', '귀여움', '@해외', '손님', '|', '가림', '알바', '게임', '진짜 1인칭']);
const NAMES = /var (?:EN9|WHO|SONG|SOLO) = /;

test('다가가기의 코드에 박힌 한국어 글이 없고, 쓰는 열쇠는 모두 표에 있으며, 표에 안 쓰는 열쇠가 없다', async () => {
  const used = new Set(), stray = [];
  for (const name of CODE) {
    const code = await text(name), lines = code.split('\n'), names = lines.flatMap((l, i) => (NAMES.test(l) ? [i] : [])), ast = parse(code, { ecmaVersion: 'latest', sourceType: /^(im|ex)port |\nimport /m.test(code) ? 'module' : 'script', locations: true });
    const walk = (n, up) => {
      if (!n || typeof n.type !== 'string') return;
      const said = n.type === 'Literal' && typeof n.value === 'string' ? n.value : n.type === 'TemplateElement' ? n.value.raw : '';
      if (KOREAN.test(said) && !DATA.has(said) && !names.some((i) => n.loc.start.line - 1 >= i && n.loc.start.line - 1 <= i + (name === 'check.js' ? 2 : 0))) stray.push(name + ':' + n.loc.start.line + ' ' + said);
      if (typeof n.value === 'string' && n.type === 'Literal' && n.value in KO && (up?.type === 'CallExpression' || up?.type === 'ConditionalExpression')) used.add(n.value);
      for (const k of Object.keys(n)) { const v = n[k]; if (Array.isArray(v)) v.forEach((x) => walk(x, n)); else if (v && typeof v === 'object' && v.type) walk(v, n); }
    };
    walk(ast, null);
    for (const [, key] of code.matchAll(/\bVW\('([^']+)'/g)) assert.ok(key in KO, name + ': 표에 없는 열쇠 ' + key);
  }
  assert.deepEqual(stray, []);
  const html = (await Promise.all(['index.html', 'split/index.html', 'hit/index.html', 'onair/index.html', 'edit/index.html'].map(text))).join(''); for (const [, key] of html.matchAll(/data-w[lp]?="([^"]+)"/g)) { assert.ok(key in KO, 'index.html: ' + key); used.add(key); }
  assert.deepEqual(Object.keys(KO).filter((k) => !used.has(k) && !k.startsWith('g_')), [], '안 쓰는 열쇠');
  for (const [key, value] of Object.entries(KO)) assert.equal((value.match(/[{}]/g) || []).length % 2, 0, key);
});

test('다가가기의 index.html 에 적힌 글은 표와 같다', async () => {
  const html = (await Promise.all(['index.html', 'hit/index.html', 'onair/index.html', 'edit/index.html'].map(text))).join('');
  for (const [, key, said] of html.matchAll(/ data-w="([^"]+)">([^<]*)</g)) assert.equal(said, KO[key], key);
  for (const [tag] of html.matchAll(/<[a-z][^>]*data-w[lp]="[^>]*>/g)) for (const [at, attr] of [['aria-label', 'data-wl'], ['placeholder', 'data-wp']]) { const key = tag.match(new RegExp(' ' + attr + '="([^"]+)"'))?.[1]; if (key) assert.equal(tag.match(new RegExp(' ' + at + '="([^"]*)"'))?.[1], KO[key], key); }
});

test('받침에 맞는 조사와 자리 값을 넣는다', async () => {
  globalThis.location ??= { search: '' }; const { VW } = await import('../public/v51/vip/words.js');
  assert.equal(VW('app28', { n: '여상' }), '여상이'); assert.equal(VW('app28', { n: '지수' }), '지수가'); assert.equal(VW('app216', { name: '산' }), '산으로 가기'); assert.equal(VW('app216', { name: '정국 앞자리' }), '정국 앞자리로 가기'); assert.equal(VW('app216', { name: '1층 왼쪽 길' }), '1층 왼쪽 길로 가기');
  assert.equal(VW('ticket11', { n: 0 }), '티켓북 0'); assert.equal(VW('없는 열쇠'), '없는 열쇠');
});

test('다가가기가 이 기기에 적는 이름은 모두 개인정보 목록에 있고, 나가면 보기 설정만 남는다', async () => {
  const doc = await readFile(new URL('../docs/PRIVACY_DATA_LIST.md', import.meta.url), 'utf8'), keys = new Set();
  for (const name of CODE) { const code = await text(name); for (const [, k] of code.matchAll(/(?:keep|store)\((?:st|localStorage|sessionStorage), '(\w+)'/g)) keys.add(k); for (const [, k] of code.matchAll(/vip1633\.(\w+)/g)) keys.add(k); if (name === 'bridge.js') for (const [, k] of code.matchAll(/\bset\('(\w+)'/g)) keys.add(k); }
  for (const k of ['entered', 'enteredT', 'walked']) keys.delete(k);      // 이 탭에서 한 번만 보여 주는 표시
  assert.ok(keys.size > 20); for (const k of keys) assert.ok(doc.includes('vip1633.' + k), '개인정보 목록에 없다: vip1633.' + k);
  const box = (o) => { const b = Object.create({ getItem(k) { return k in this ? this[k] : null; }, setItem(k, v) { this[k] = String(v); }, removeItem(k) { delete this[k]; } }); return Object.assign(b, o); };
  const all = Object.fromEntries([...keys].filter((k) => k !== 'away').map((k) => ['vip1633.' + k, '1'])); globalThis.localStorage = box({ ...all, 'lt72.seenVip': '1', 'vip1633.away.me': '1', 'vip1633.away.other': '1', 'lt72.lang': 'ko' }); globalThis.sessionStorage = box({ ...all, 'lt72.vipFrom': '/v51/play' });
  const { dropVip } = await import('../public/v51/keep.js'); dropVip('me');
  assert.deepEqual(Object.keys(localStorage).sort(), ['lt72.lang', 'vip1633.ahead', 'vip1633.autoTold', 'vip1633.away.other', 'vip1633.eyeTap', 'vip1633.hitVol', 'vip1633.loop', 'vip1633.sort', 'vip1633.stickTold', 'vip1633.ticketMat', 'vip1633.turned']); assert.equal(sessionStorage.getItem('lt72.vipFrom'), null);
});

test('보내는 주소는 5.1 의 다가가기이고, 5.1 에 없는 주소로 가지 않는다', async () => {
  const app = await text('app.js'); assert.ok(app.includes("location.origin + '/v51/vip/?'")); assert.ok(!/'\/vip\/|'\/find\?|'\/trees'|'\/lemon\//.test(app + await text('scene.js')));
});
