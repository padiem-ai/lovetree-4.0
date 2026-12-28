// 따라 하기의 내 춤(#3404): 링크를 모두 닫기, 번호로 지우기, 받은 춤의 [신고]. 서버는 진짜 처리부를 메모리 저장소 위에 올린 것이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { opts, until, visitor, ready } from './helpers/v51-dance.mjs';
import { SITE, startV5Server } from './helpers/v5-server-2840.mjs';
import { launchBrowser } from './helpers/v5-server-2840-browser.mjs';

const start = async (t, more) => { const server = await startV5Server({ root: SITE, ...more }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); }); return { server, browser, origin: server.origin }; };
// 그림 장치가 없는 컴퓨터(CI)에서는 캐릭터를 그리는 것만으로도 무겁다: 여기서 보는 것은 춤의 모양이 아니라서 1초에 다섯 번만 그리고, 다 쓴 화면은 바로 닫는다
const see = async (...args) => { const v = await visitor(...args); await v.ctx.addInitScript(() => { const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => setTimeout(() => raf(f), 200); }); return v; };
const said = (p, words) => until(p, (w) => document.getElementById('say').textContent === w, words);
const login = async (p, origin, who = 'subject-a') => { await p.goto(origin + '/auth/login?next=%2Fv51%2Fdance%2F&as=' + who, { waitUntil: 'load' }); await ready(p); await until(p, () => !!DanceMember.id); };
const press = async (p, id) => { await p.evaluate((id) => document.getElementById(id).click(), id); };
const rows = async (server) => (await server.dancesRepo.mine({ productId: 'lovetree', subjectId: 'subject-a', limit: 50 })).rows;
const posts = (p) => { const l = []; p.on('request', (r) => { if (r.method() !== 'GET' && r.url().includes('/api/v5/dances')) l.push(r); }); return l; };

test('#3404 [나만 보기]는 그 춤으로 보낸 링크를 모두 닫는다. 지우기는 번호로 짝을 맞춰 이름이 같은 다른 춤을 남긴다. 내 춤 창이 열리면 + − 는 숨는다', opts(170000), async (t) => {
  const { server, browser, origin } = await start(t), a = await see(browser, origin); await login(a.p, origin);
  const share = async () => { const before = (await rows(server)).map((r) => r.id); const answer = a.p.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/api/v5/dances') && r.status() === 201); await press(a.p, 'send'); const id = (await (await answer).json()).dance.id; await until(a.p, () => !document.getElementById('sendP').hidden); return { id, fresh: !before.includes(id) }; };
  const one = await share(); await press(a.p, 'sendX'); await a.p.evaluate(() => dance.dress(null, 'coco')); const two = await share(); assert.ok(one.fresh && two.fresh, '캐릭터를 바꾸면 새 링크');
  await press(a.p, 'sendS'); await said(a.p, '이제 이 링크로는 열리지 않아요'); assert.deepEqual((await rows(server)).map((r) => r.open), [false, false]);
  const guest = await see(browser, origin, { width: 390, height: 844 }); for (const { id } of [one, two]) { await guest.p.goto(origin + '/v51/dance/?d=' + id); await said(guest.p, '춤을 찾지 못했어요. 컴퓨터에서 다시 보내 주세요'); }
  await guest.ctx.close();
  // 이름과 영상이 같은 두 춤(이 기기의 기록)을 저마다 올리고 하나를 지운다
  for (const { id } of [one, two]) assert.equal((await a.p.evaluate((id) => Send.del(id), id)).removed, true);
  await a.p.evaluate(() => new Promise((ok) => { const m = dance.M, rec = (at) => ({ at, name: '같은 이름', fps: m.fps, T: m.T, J: m.J, h: m.h, hand: m.hand, q: Int16Array.from(m.q, (x, i) => Math.round(x * 1000) + (i === 0 ? at : 0)), t0: 0, dur: m.dur, box: m.box, yt: '', all: null }); const r = indexedDB.open('lt-dance', 1); r.onupgradeneeded = () => r.result.createObjectStore('d', { keyPath: 'at' }); r.onsuccess = () => { const x = r.result.transaction('d', 'readwrite'); x.objectStore('d').put(rec(1)); x.objectStore('d').put(rec(2)); x.oncomplete = () => { r.result.close(); localStorage.removeItem('lt72.dance.links'); ok(); }; }; })); await a.p.reload(); await ready(a.p); await until(a.p, () => !!DanceMember.id && !document.getElementById('mine').hidden);
  assert.equal(await a.p.locator('#zoom9').isVisible(), true); await press(a.p, 'mine'); await until(a.p, () => !document.getElementById('list').hidden); assert.equal(await a.p.locator('#zoom9').isVisible(), false);
  const names = () => a.p.locator('#list .row .ch:first-child'); const openRow = async (i) => { await names().nth(i).click(); await until(a.p, () => document.getElementById('list').hidden && document.getElementById('sub').textContent === '같은 이름'); };
  await openRow(0); const x = await share(); await press(a.p, 'sendX'); await press(a.p, 'mine'); await until(a.p, () => !document.getElementById('list').hidden); await openRow(1); const y = await share(); await press(a.p, 'sendX'); assert.notEqual(x.id, y.id);
  await press(a.p, 'mine'); await until(a.p, () => !document.getElementById('list').hidden); assert.deepEqual((await names().allInnerTexts()).slice(0, 2), ['같은 이름', '같은 이름']);
  const del = a.p.locator('#list .row').first().locator('button').nth(1), gone = a.p.waitForResponse((r) => r.request().method() === 'DELETE'); await del.click(); await del.click(); await gone; await until(a.p, () => [...document.querySelectorAll('#list .row .ch:first-child')].filter((b) => b.textContent === '같은 이름').length === 1);
  const left = (await rows(server)).map((r) => r.id); assert.equal(left.length, 1, '다른 하나는 서버에 남는다'); assert.ok([x.id, y.id].includes(left[0])); assert.deepEqual(a.errors, []);
});

test('#3404 남에게 받은 춤에만 [신고]가 있고, 5.1 의 신고 까닭으로 보내며, 신고한 춤은 다시 오지 않는다', opts(120000), async (t) => {
  const { server, browser, origin } = await start(t), a = await see(browser, origin); await login(a.p, origin); assert.equal(await a.p.locator('#flag').isVisible(), false, '예시 춤');
  const answer = a.p.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/api/v5/dances') && r.status() === 201); await press(a.p, 'send'); const id = (await (await answer).json()).dance.id, link = origin + '/v51/dance/?d=' + id;
  await a.p.goto(link); await ready(a.p); await said(a.p, '왔어요! 끌어서 돌려 보세요'); assert.equal(await a.p.locator('#flag').isVisible(), false, '내 춤에는 없다');
  const guest = await see(browser, origin, { width: 390, height: 844 }); await guest.p.goto(link); await ready(guest.p); await until(guest.p, () => !document.getElementById('flag').hidden); await press(guest.p, 'flag'); await guest.p.locator('#safe[open]').waitFor(); assert.equal(await guest.p.locator('#safe .sfSay').innerText(), '신고하려면 로그인해야 해요.'); assert.equal(await guest.p.locator('#safe .sfGo').innerText(), '로그인'); await guest.ctx.close();
  const b = await see(browser, origin, { width: 390, height: 844 }), sent = posts(b.p); await login(b.p, origin, 'subject-b'); await b.p.goto(link); await ready(b.p); await until(b.p, () => !document.getElementById('flag').hidden);
  await b.p.locator('#flag').click(); await b.p.locator('#safe[open]').waitFor(); assert.equal(await b.p.evaluate(() => { const d = document.querySelector('#safe').getBoundingClientRect(), h = document.querySelector('#safe h2').getBoundingClientRect(); return h.top >= d.top && h.bottom <= d.bottom; }), true, '창의 머리줄은 창 안에'); await b.p.evaluate(() => document.body.classList.add('quiet9')); assert.equal(await b.p.evaluate(() => getComputedStyle(document.querySelector('#safe header')).opacity), '1', '아래 줄이 사라진 때에도 창의 머리줄은 보인다'); assert.equal(await b.p.locator('#safe h2').innerText(), '신고하기'); assert.deepEqual(await b.p.locator('#safe .sfWhy button').allInnerTexts(), ['욕설 · 괴롭힘', '성적인 내용', '남의 개인정보', '광고 · 도배', '남의 것을 베낌', '그 밖의 이유']); assert.equal(await b.p.locator('#safe .sfGo').isDisabled(), true);
  await b.p.locator('#safe .sfWhy button').nth(3).click(); await b.p.locator('#safe .sfGo').click(); await said(b.p, '신고했어요. 이제 안 보여요. 다시 봐도 신고는 취소되지 않아요'); assert.deepEqual(JSON.parse(sent.at(-1).postData()), { why: 'spam', detail: '' }); assert.equal(sent.at(-1).url().endsWith('/api/v5/dances/' + id + '/reports'), true);
  assert.equal(await b.p.locator('#flag').isVisible(), false); await b.p.goto(link); await said(b.p, '춤을 찾지 못했어요. 컴퓨터에서 다시 보내 주세요'); assert.equal((await rows(server)).length, 1, '신고는 춤을 지우지 않는다'); assert.deepEqual(b.errors, []);
});
