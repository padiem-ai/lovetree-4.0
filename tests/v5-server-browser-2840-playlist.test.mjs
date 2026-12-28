// #3105 내 재생목록: 저장 자리(prefs.playlists)의 규칙과 화면. 서버 규칙은 실제 코드와 메모리 저장소가 답하고, 유튜브는 대역이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, device, serverTrees, auditHitOwners, launchV5BrowserWithYouTubeFake, Down } from './helpers/v5-server-2840.mjs';
import { normalizePrefs, MAX_UNKNOWN_PREF_BYTES } from '../src/domain.js';
import { projectPublicVisitPrefs } from '../server/public-projection.js';
import * as M from '../public/v51/playlist-model.mjs';
import { pickMore, press51, tapPlay } from './helpers/v5-server-2840-tree.mjs';
import { mineRow } from './helpers/v51-mine.mjs';
Down.show = true;      // 이 파일은 화면에서 내린 단추의 기능을 본다(코드는 그대로 있다)

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #3105 재생목록 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #3105 재생목록 시험을 건너뜀'; }
const opts = { skip: REQUIRE ? false : skip, timeout: 240000 }, SHOTS = process.env.LT_LIST_SHOTS;
const start = async (t, more = {}) => {
  const server = await startV5Server({ root: SITE, people: [], ...more });
  const browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
};
const id = (i) => 'list-moment-' + String(i).padStart(4, '0');
const moment = (i, shape = '') => ({ momentKey: id(i), id: 'plist' + String(i).padStart(6, '0'), start: 0, hit: 1, end: 30, note: '말 ' + i, memo: '', whole: false, out: false, shape, vertical: false, videoTitle: '영상 ' + i });
const A = [moment(0, '하트'), moment(1), moment(2, '별')], B = [moment(3, '하트'), moment(4), moment(5, '하트')];
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 10000 });
const go51 = async (dev) => { await dev.go('/v51/'); await until(dev.p, () => typeof Playlist === 'object' && typeof Store === 'object' && !!Store.nick); };
const plant = async (dev) => { await go51(dev); return dev.p.evaluate(async ([a, b]) => { const x = (await account.save({ name: '첫 트리', skin: 'list', moments: a })).key, y = (await account.save({ name: '둘째 트리', skin: 'list', moments: b })).key; await Store.load(); return [x, y]; }, [A, B]); };
const state = async (server, who = 'subject-a') => (await (await fetch(server.origin + '/api/workspace?features=bound-writes,delta-writes', { headers: { cookie: 'lt5test=' + who } })).json()).state;
const lists = async (server, who) => (await state(server, who)).prefs.playlists || [];
const space = async (dev) => { await dev.go('/v51/space'); await dev.p.locator('#spMore').click({ timeout: 20000 }); await dev.p.locator('#spLists').click(); await dev.p.locator('#plBox .plHead').first().waitFor(); };
const title = (p, text) => until(p, (text) => document.getElementById('plTitle')?.textContent === text, text);
const seen = (p) => p.evaluate(() => TreePage.tree.moments.map((m) => +m.momentKey.slice(-4)));

test('#3105 목록의 셈: 두 번 해도 같고 남이 더한 것을 지우지 않으며, 한도를 넘으면 거절한다', () => {
  const base = M.create({ id: 'pl-a', name: ' 밤에\n보기 ', moments: ['m1', 'm2', 'm1'] })([]);
  assert.deepEqual(base, [{ id: 'pl-a', name: '밤에 보기', moments: ['m1', 'm2'] }]);
  assert.deepEqual(M.create({ id: 'pl-a', name: '다른 이름', moments: [] })(base), base, '같은 일을 다시 해도 그대로');
  // 다른 기기가 m9 를 더한 뒤에 이 기기의 차례·빼기·이름을 얹는다
  const other = M.add('pl-a', ['m9'])(base);
  assert.deepEqual(M.revise('pl-a', { name: '새 이름', order: ['m2', 'm1'], out: ['m1'] })(other), [{ id: 'pl-a', name: '새 이름', moments: ['m2', 'm9'] }]);
  assert.deepEqual(M.reorder('pl-a', ['m2', '없는것'])(other)[0].moments, ['m2', 'm1', 'm9'], '보이지 않던 번호도 버리지 않는다');
  assert.deepEqual(M.take('pl-b', ['m1'])(base), base); assert.deepEqual(M.drop('pl-a')(base), []);
  assert.deepEqual(M.clean([null, 3, { id: 'x' }, { id: '한글', name: 'a' }, { id: 'ok', name: 'a', moments: ['m1', 5, 'm1', '<b>'] }, { id: 'ok', name: 'b' }]), [{ id: 'ok', name: 'a', moments: ['m1'] }]);
  const long = (n, p) => Array.from({ length: n }, (_, i) => p + String(i).padStart(34, '0'));
  assert.throws(() => M.create({ id: 'z', name: 'z', moments: long(201, 'm') })([]), { code: 'playlists_full', kind: 'moments' });
  assert.throws(() => M.create({ id: 'z', name: 'z', moments: [] })(Array.from({ length: 20 }, (_, i) => ({ id: 'l' + i, name: 'n', moments: [] }))), { code: 'playlists_full', kind: 'lists' });
  assert.throws(() => M.create({ id: 'z', name: 'z', moments: long(200, 'b') })(M.create({ id: 'y', name: 'y', moments: long(200, 'a') })([])), { code: 'playlists_full', kind: 'bytes' });
  // 꽉 채운 목록도 서버와 4.1 의 정리(normalizePrefs)가 그대로 보존하고, 공개 화면으로 나가는 설정에는 없다
  let full = []; for (let i = 0; i < 20; i += 1) { try { full = M.create({ id: 'l' + i, name: '가'.repeat(40), moments: long(40, 'p' + i) })(full); } catch { break; } }
  assert.ok(M.bytesOf(full) > M.LIMITS.bytes * 0.8 && M.LIMITS.bytes < MAX_UNKNOWN_PREF_BYTES);
  assert.deepEqual(normalizePrefs(normalizePrefs({ theme: 'night', playlists: full })).playlists, full);
  assert.equal(JSON.stringify(projectPublicVisitPrefs({ playlists: full }, new Map())).includes('playlists'), false);
  // 가져오기: 번호 짝을 따라가고, 지금 있는 목록은 그대로 둔다
  const got = M.adopt([{ id: 'pl-a', name: '지금 것', moments: ['m1'] }], [{ id: 'pl-a', name: '파일 것', moments: ['m2'] }, { id: 'pl-c', name: '되살릴 것', moments: ['f1', 'f2', 'gone'] }, { id: 'pl-d', name: '없는 것만', moments: ['gone'] }], [{ moments: { f1: 'n1', f2: 'n2' } }]);
  assert.deepEqual(got, { lists: [{ id: 'pl-a', name: '지금 것', moments: ['m1'] }, { id: 'pl-c', name: '되살릴 것', moments: ['n1', 'n2'] }], added: 1, left: 0 });
});

test('#3105 느낌 하나만: 만들지 않아도 있고, 고르지 않은 순간은 들어가지 않으며, 보는 화면과 재생기는 트리 화면 그대로다', opts, async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev;
  await plant(dev); await space(dev);
  assert.deepEqual(await p.locator('.plFeel').allInnerTexts().then((x) => x.map((s) => s.replace(/\s+/g, ' '))), ['설렘만 순간 3', '웃음만 순간 1']);
  await p.locator('.plFeel').first().click(); await until(p, () => TreePage.tree?.mix && TreePage.playing);
  assert.deepEqual([await seen(p), await p.locator('#treeName').innerText(), await p.evaluate(() => document.getElementById('treeShape').dataset.shape)], [[3, 5, 0], '설렘만', 'list']);
  assert.equal(await p.evaluate(() => window.__yt.players.filter((x) => !x.destroyed).length), 1, '재생기는 하나');
  assert.deepEqual([await p.locator('#plCut').isVisible(), await p.locator('#pkBar [data-k=shut]').click().then(() => press51(p, '#seeMenu')).then(() => p.locator('#momentMenu').getByRole('button', { name: '목록에 담기' }).isVisible()), await p.locator('#treeSend').isVisible(), await p.locator('#treeOpen').isVisible()], [false, true, false, false], '저절로 있는 목록은 빼지 않고, 공유와 공개가 없다');
  await p.keyboard.press('Escape'); await until(p, () => document.getElementById('momentMenu').hidden); if (!await p.evaluate(() => TreePage.playing)) await tapPlay(p); await until(p, () => TreePage.playing);
  // 이어 보기 · 끝에서 처음으로
  await p.evaluate(() => TreePage.seek(29.8)); await until(p, () => TreePage.at === 1 && TreePage.playing); 
  assert.match(await p.evaluate(() => document.getElementById('seeSub').textContent), /둘째 트리/, '어느 트리의 순간인지');
  assert.deepEqual(await lists(server), [], '저장하지 않는다');
  await dev.go('/v51/mix?feel=4'); await until(p, () => location.pathname === '/v51/'); assert.deepEqual(dev.errors, []);
});

test('#3105 목록 만들기: 여러 트리에서 골라 이름 붙이고, 차례를 바꾸고, 빼도 원래 순간은 그대로며, 옮긴 순간은 따라가고 삭제된 순간은 빠진다', opts, async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, [x, y] = await plant(dev), before = JSON.stringify(await serverTrees(server));
  await space(dev); await p.locator('#plBox .sbFoot .yes').click(); await title(p, '새 목록 만들기');
  assert.equal(await p.locator('#plBox .sbFoot .yes').isDisabled(), true);
  // 첫 트리는 펼쳐져 있고 나머지는 펼칠 때 그린다. 고른 차례대로 담긴다
  await p.locator('.plTree').first().locator('.plPick').nth(1).click(); await p.locator('.plTree').nth(1).locator('summary').click();
  await p.locator('.plTree').nth(1).locator('.plPick').nth(2).click(); await p.locator('.plTree').first().locator('.plPick').nth(0).click();
  await p.locator('#plBox .plName').fill('밤에 보기'); await p.locator('#plBox .sbFoot .yes').dblclick(); await title(p, '내 재생목록');
  const pickedOf = async () => (await lists(server)).map((l) => [l.name, l.moments.length]);
  assert.deepEqual(await pickedOf(), [['밤에 보기', 3]], '두 번 눌러도 하나'); assert.equal(JSON.stringify(await serverTrees(server)), before, '트리는 바뀌지 않는다');
  const saved = (await lists(server))[0]; assert.deepEqual(Object.keys(saved).sort(), ['id', 'moments', 'name'], '번호만 가리킨다');
  await p.locator('.plRow .yes').click(); await until(p, () => TreePage.tree?.list && TreePage.playing); const first = await seen(p); assert.equal(first.length, 3); assert.deepEqual(first.map((n) => id(n)), saved.moments);
  // 차례 바꾸기: 재생목록 모양에서 끌기, 되돌리기
  const rows = await p.evaluate(() => [...document.getElementById('treeShape').lime.el.querySelectorAll('li:has([data-pick])')].map((e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }));
  await p.mouse.move(...rows[0]); await p.mouse.down(); await p.mouse.move(rows[1][0], rows[1][1], { steps: 8 }); await p.waitForTimeout(120); await p.mouse.move(rows[1][0] + 1, rows[1][1] + 2); await p.mouse.up();
  const turned = [first[1], first[0], first[2]]; await until(p, (w) => TreePage.tree.moments.map((m) => +m.momentKey.slice(-4)).join() === w, turned.join()); assert.deepEqual((await lists(server))[0].moments, turned.map(id));
  await p.locator('#toast button').click(); await until(p, (w) => TreePage.tree.moments.map((m) => +m.momentKey.slice(-4)).join() === w, first.join());
  // 섞기 · 반복은 트리 화면의 것
  await press51(p, '#seeMenu'); assert.deepEqual(await p.locator('#momentMenu button[aria-pressed]').allInnerTexts().then((x) => x.slice(0, 2)), ['반복', '섞기']); await p.keyboard.press('Escape');
  // 이 순간 빼기 → 원래 순간은 그대로, 되돌리면 제자리
  await p.evaluate((k) => TreePage.show(k), id(first[1])); await pickMore(p, '이 순간 빼기'); await until(p, () => TreePage.tree.moments.length === 2); assert.equal(JSON.stringify(await serverTrees(server)), before, '원래 순간은 그대로');
  await p.locator('#toast button').click(); await until(p, () => TreePage.tree.moments.length === 3); assert.deepEqual(await seen(p), first);
  // 트리를 옮긴 순간은 따라가고, 삭제된 순간은 조용히 빠진다
  const from = first.find((n) => n < 3), gone = first.find((n) => n > 2); await p.evaluate(async ([x, y, k]) => { await account.move(x, k, y); await Store.load(); }, [x, y, id(from)]);
  await p.evaluate(() => TreePage.refresh()); assert.equal(await p.evaluate((k) => TreePage.tree.moments.find((m) => m.momentKey === k).home.name, id(from)), '둘째 트리'); assert.equal((await seen(p)).length, 3);
  await p.evaluate(async ([y, k]) => { await account.remove(y, k); await Store.load(); await TreePage.refresh(); }, [y, id(gone)]); assert.deepEqual(await seen(p), first.filter((n) => n !== gone)); assert.equal(await p.locator('#seeAt').innerText().then((s) => s.split('/')[1].trim()), '2');
  // 다른 순간에서 담기: 내 트리 화면의 [목록에 담기]
  await dev.go('/v51/tree?t=' + encodeURIComponent(y)); await until(p, () => !!TreePage.tree?.key); const extra = [3, 4, 5].find((n) => !first.includes(n)); await p.evaluate((k) => TreePage.show(k), id(extra)); await pickMore(p, '목록에 담기'); await title(p, '어느 목록에 담을까요?');
  assert.equal(await p.locator('.plIn').getAttribute('aria-pressed'), 'false'); await p.locator('.plIn').click(); await until(p, () => document.querySelector('.plIn').getAttribute('aria-pressed') === 'true'); assert.ok((await lists(server))[0].moments.includes(id(extra)));
  await p.keyboard.press('Escape'); await until(p, () => !document.getElementById('plBox').open && document.activeElement?.id === 'seeMenu');
  // 고치기: 이름 · 자판으로 차례 · 빼기, 저장 전에는 바뀌지 않고 나가려면 묻는다
  await space(dev); await p.locator('.plRow .line').click(); await title(p, '목록 고치기'); await p.locator('#plBox .plName').fill('아침에 보기'); await p.locator('#plBox .sbMove[aria-label^="뒤로"]').first().focus(); await p.keyboard.press('Enter'); await p.locator('.plCut').last().click();
  assert.deepEqual(await pickedOf(), [['밤에 보기', 4]], '저장 전'); await p.keyboard.press('Escape'); await p.locator('#askNo').click(); assert.equal(await p.locator('#plBox .plName').inputValue(), '아침에 보기');
  await p.locator('#plBox .sbFoot .yes').click(); await title(p, '내 재생목록'); assert.equal((await lists(server))[0].name, '아침에 보기'); assert.equal((await lists(server))[0].moments.includes(id(gone)), true, '삭제된 순간의 번호는 남겨 되돌리면 돌아온다');
  // 목록 삭제
  await p.locator('.plRow .line').click(); await title(p, '목록 고치기'); const kept = JSON.stringify(await serverTrees(server)); await p.locator('#plBox .sbDel').click(); await p.locator('#askYes').click(); await title(p, '내 재생목록'); assert.deepEqual(await lists(server), []); assert.equal(JSON.stringify(await serverTrees(server)), kept);
  assert.deepEqual(dev.errors, []);
});

test('#3105 여러 기기: 동시에 고쳐도 서로 덮지 않고, 4.1 의 설정 저장과 트리 저장을 지나도 남으며, 실패와 가득 참을 사실대로 알린다', opts, async (t) => {
  let broken = 0;
  const { server, browser } = await start(t, { fail: (path, method) => (method === 'PATCH' && path === '/api/workspace' ? broken : 0) });
  const one = await device(browser, server.origin, { width: 1366 }), [x] = await plant(one), two = await device(browser, server.origin, { width: 390 }); await go51(two);
  const make = (dev, id, name, moments) => dev.p.evaluate(async ([id, name, moments]) => { const lib = await import('/v51/playlist-model.mjs'); await account.changePlaylists(lib.create({ id, name, moments })); }, [id, name, moments]);
  const act = (dev, fn, ...args) => dev.p.evaluate(async ([fn, args]) => { const lib = await import('/v51/playlist-model.mjs'); await account.changePlaylists(lib[fn](...args)); }, [fn, args]);
  // 두 기기가 같은 옛 기록을 들고 함께 만든다
  await Promise.all([make(one, 'pl-one', '하나', [id(0)]), make(two, 'pl-two', '둘', [id(3)])]); assert.deepEqual((await lists(server)).map((l) => l.name).sort(), ['둘', '하나']);
  // 같은 목록에 함께 더하고 빼고 차례를 바꾼다
  await Promise.all([act(one, 'add', 'pl-one', [id(1)]), act(two, 'add', 'pl-one', [id(4)]), act(one, 'revise', 'pl-two', { name: '둘째', order: [], out: [] })]);
  let now = await lists(server); assert.deepEqual([...now.find((l) => l.id === 'pl-one').moments].sort(), [id(0), id(1), id(4)]); assert.equal(now.find((l) => l.id === 'pl-two').name, '둘째');
  // 한 화면에서 트리 저장과 목록 저장이 겹쳐도 둘 다 남고, 옛 기록을 든 다른 기기가 트리를 고쳐도 목록이 남는다
  await one.p.evaluate(async ([x, k]) => { const lib = await import('/v51/playlist-model.mjs'); await Promise.all([account.rename(x, '새 이름'), account.changePlaylists(lib.add('pl-one', [k]))]); }, [x, id(5)]);
  await two.p.evaluate(([x, k]) => account.change(x, k, { note: '고친 말' }), [x, id(1)]);
  now = await state(server); assert.equal(now.prefs.playlists.find((l) => l.id === 'pl-one').moments.includes(id(5)), true); assert.equal(now.trees.find((r) => r.id === x).title, '새 이름'); assert.equal(now.trees.find((r) => r.id === x).moments.find((m) => m.id === id(1)).note, '고친 말');
  // 4.1 처럼 설정 전체를 정리해 다시 보내도 목록이 그대로다
  const kept = now.prefs.playlists, was = await (await fetch(server.origin + '/api/workspace?features=bound-writes,delta-writes', { headers: { cookie: 'lt5test=subject-a' } })).json();
  const sent = await fetch(server.origin + '/api/workspace', { method: 'PATCH', headers: { cookie: 'lt5test=subject-a', origin: server.origin, 'content-type': 'application/json' }, body: JSON.stringify({ expectedRevision: was.revision, expectedSubject: was.subject, clientKey: 'v41-prefs-1', trees: { upsert: [], remove: [] }, prefs: normalizePrefs({ ...was.state.prefs, displayName: '새 별명' }) }) });
  assert.equal(sent.status, 200, await sent.text()); assert.deepEqual(await lists(server), kept); assert.equal((await state(server)).prefs.displayName, '새 별명');
  // 저장 실패: 바꾼 것은 그대로 두고 사실대로 적는다
  const { p } = one; await space(one); await p.locator('.plRow .line').first().click(); await title(p, '목록 고치기'); await p.locator('#plBox .plName').fill('못 바꿀 이름'); broken = 503;
  await p.locator('#plBox .sbFoot .yes').click(); await p.locator('#plBox .sbTrouble').waitFor(); assert.match(await p.locator('#plBox .sbTrouble').innerText(), /저장하지 못했어요/); assert.equal(await p.locator('#plBox .plName').inputValue(), '못 바꿀 이름'); assert.deepEqual(await lists(server), kept);
  broken = 0; await p.locator('#plBox .sbFoot .yes').click(); await title(p, '내 재생목록'); assert.ok((await lists(server)).some((l) => l.name === '못 바꿀 이름'));
  // 목록 스무 개: 더 만들 수 없다고 알린다
  await one.p.evaluate(async () => { const lib = await import('/v51/playlist-model.mjs'); await account.changePlaylists((v) => { let out = v; for (let i = 0; out.length < 20; i += 1) out = lib.create({ id: 'pl-n' + i, name: '목록 ' + i, moments: [] })(out); return out; }); });
  await space(one); await p.locator('#plBox .sbFoot .yes').click(); await title(p, '새 목록 만들기'); await p.locator('.plPick').first().click(); await p.locator('#plBox .plName').fill('스물한째'); await p.locator('#plBox .sbFoot .yes').click(); await p.locator('#plBox .sbTrouble').waitFor(); assert.match(await p.locator('#plBox .sbTrouble').innerText(), /20개까지/); assert.equal((await lists(server)).length, 20);
  assert.deepEqual([...one.errors, ...two.errors].filter((e) => !/503|409/.test(e)), []);
});

test('#3105 나만 본다: 공개 주소 어디에도 나오지 않고, 내보낸 파일에 담기며, 다른 계정으로 가져오면 새 번호로 되살아난다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, [x] = await plant(dev), SHARE = 'listShare_0123456789abcdef', NAME = '아무도 모르는 목록';
  await p.evaluate(async ([name, ids]) => { const lib = await import('/v51/playlist-model.mjs'); await account.changePlaylists(lib.create({ id: 'pl-secret', name, moments: ids })); }, [NAME, [id(5), id(0), id(3)]]);
  await server.publish({ subjectId: 'subject-a', treeId: x, shareId: SHARE });
  const other = await device(browser, server.origin, { width: 390, as: 'subject-b' }), got = []; other.p.on('requestfinished', (r) => { if (/\/api\//.test(r.url())) got.push(r.response().then((x) => x.text()).catch(() => '')); });      // 다 받은 답만 읽는다(화면이 버린 답은 본문이 끝나지 않는다)
  for (const path of ['/v51/tree?t=' + SHARE, '/v51/trees', '/v51/lovees', '/v51/moments', '/v51/']) {
    // 화면이 켜지고(공유 트리는 그 트리가 열리고) 받은 답을 다 읽은 뒤에 다음 주소로 간다 — 먼저 떠나면 읽던 답이 사라진다.
    await other.go(path); await until(other.p, (tree) => document.documentElement.classList.contains('up') && (!tree || TreePage.tree?.name === '첫 트리'), path.includes('/tree?')); await other.p.waitForTimeout(400); await Promise.all(got);
  }
  const all = (await Promise.all(got)).join('\n'); assert.ok(all.includes('첫 트리')); assert.equal(all.includes(NAME) || all.includes('playlists') || all.includes('pl-secret'), false, '남이 받는 답에 목록이 없다');
  await other.go('/v51/mix?list=pl-secret'); await until(other.p, () => location.pathname === '/v51/');
  // 이야기책에도 없다
  const book = await p.evaluate(async (treeId) => (await fetch('/api/v5/story-books', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ treeId }) })).text(), x); assert.match(book, /bookId/); assert.equal(book.includes(NAME), false);
  // 내보내기 → 다른 계정(이미 트리가 있다)으로 가져오기
  const file = await p.evaluate(async () => { const lib = await import('/v41/backup-file.mjs'), res = await (await fetch('/api/workspace?features=bound-writes,delta-writes')).json(); return JSON.stringify(lib.backupFileFromRead(res.state, {})); });
  assert.ok(file.includes(NAME)); await go51(other); await other.p.evaluate(async (m) => { await account.save({ name: '있던 트리', moments: [m] }); }, { ...moment(0), note: '겹치는 번호' });
  const bring = async () => { await go51(other); await other.p.locator('#meGo').click(); await other.p.locator('#mine[open]').waitFor(); await (await mineRow(other.p, '#mdImport')).click(); await other.p.locator('#myImport[open]').waitFor(); await other.p.locator('#mdImportFile').setInputFiles({ name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(file) }); await until(other.p, () => !document.getElementById('mdImportRun').disabled); await other.p.locator('#mdImportRun').click(); await until(other.p, () => /그루|이미/.test(document.getElementById('mdImportResult')?.textContent || '') && !document.getElementById('mdImportResult').hidden); return other.p.locator('#mdImportResult').innerText(); };
  assert.match(await bring(), /재생목록 1개를 되살렸어요/);
  const mine = await state(server, 'subject-b'), list = mine.prefs.playlists[0], where = new Map(mine.trees.flatMap((r) => r.moments.map((m) => [m.id, m.note]))); assert.equal(list.name, NAME); assert.deepEqual(list.moments.map((k) => where.get(k)), ['말 5', '말 0', '말 3'], '차례와 가리키는 순간');
  assert.doesNotMatch(await bring(), /되살렸어요/); assert.equal((await lists(server, 'subject-b')).length, 1, '두 번 가져와도 하나');
  assert.deepEqual([...dev.errors, ...other.errors], []);
});

test('#3105 재생목록 화면: 360·390·768·1366, 밝고 어두운 화면에서 누름 칸 44px · 넘침 0', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await plant(dev);
  await p.evaluate(async (ids) => { const lib = await import('/v51/playlist-model.mjs'); await account.changePlaylists(lib.create({ id: 'pl-look', name: '아주 길고 오래 기억하고 싶은 이름을 가진 나의 재생목록 하나 더', moments: ids })); }, [id(0), id(3), id(4)]);
  const look = async (tag, within = '#plBox') => {
    await p.mouse.move(0, 0); await p.waitForTimeout(80); if (SHOTS) await p.screenshot({ path: SHOTS + '/' + tag.replaceAll(' ', '-') + '.png' });
    const over = await p.evaluate((s) => { const d = document.querySelector(s), b = d.getBoundingClientRect(); return [...d.querySelectorAll('*')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > b.right + 1 || r.left < b.left - 1); }).map((e) => e.className || e.tagName); }, within);
    assert.deepEqual(over, [], tag + ' 넘침'); const hits = await p.evaluate(auditHitOwners, { within }); assert.deepEqual([hits.count > 0, hits.small, hits.misses], [true, [], []], tag);
  };
  for (const width of [360, 390, 768, 1366]) {
    await p.setViewportSize({ width, height: width < 768 ? 844 : 800 });
    for (const theme of ['dark', 'light']) {
      await space(dev); await p.evaluate((v) => { document.documentElement.dataset.theme = v; }, theme); const tag = width + ' ' + theme;
      await look(tag + ' home'); await p.locator('.plRow .line').click(); await title(p, '목록 고치기'); await look(tag + ' edit');
      await p.locator('#plBox .sbActs .line').first().click(); await title(p, '순간 더 고르기'); await look(tag + ' pick'); await p.keyboard.press('Escape'); await until(p, () => !document.getElementById('plBox').open);
      await look(tag + ' space', '#space header'); assert.ok(await p.evaluate(() => document.querySelector('.spName').getClientRects().length === 1 && document.querySelector('.spName').offsetHeight < 40), tag + ' 별명이 눌리지 않는다');
    }
    await dev.go('/v51/mix?list=pl-look'); await until(p, () => !!TreePage.tree?.list); await look(width + ' view', width > 760 ? '#seeFoot' : '#pkBar'); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  // Tab 은 창 안에 머문다
  await space(dev); for (let i = 0; i < 10; i += 1) { await p.keyboard.press(i % 4 === 3 ? 'Shift+Tab' : 'Tab'); assert.equal(await p.evaluate(() => document.getElementById('plBox').contains(document.activeElement)), true); }
  await p.keyboard.press('Escape'); await until(p, () => document.activeElement?.id === 'spMore'); assert.deepEqual(dev.errors, []);
});
