// 따라 하기의 내 춤과 공유(#3404): [공유]를 누른 춤만 올라가고, 연 것만 주소를 아는 사람이 열며, 닫거나 지우면 듣지 않는다. 서버는 진짜 처리부를 메모리 저장소 위에 올린 것이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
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

test('#3404 공유: 손님은 까닭을 듣고 보내지 않는다. 첫 저장인 회원도 되고, 움직임과 캐릭터만 가며, 연 것만 주소로 열리고, 닫으면 듣지 않는다', opts(170000), async (t) => {
  const { server, browser, origin } = await start(t, { needsRecord: true });
  const guest = await see(browser, origin, { width: 390, height: 844 }); const none = posts(guest.p); await guest.open(); await ready(guest.p); await press(guest.p, 'send'); await said(guest.p, '로그인하면 보낼 수 있어요'); assert.deepEqual(none, []); assert.equal(await guest.p.locator('#mine').isHidden(), true); assert.deepEqual(guest.errors, []); await guest.ctx.close();
  // 꾸민 캐릭터를 쓰는 회원
  const a = await see(browser, origin, { before: () => { if (!localStorage.getItem('lt72.dance.chars')) { localStorage.setItem('lt72.dance.chars', JSON.stringify([{ id: 'mytest1', name: '비밀이름', v: 2, icon: 'data:image/webp;base64,SECRETPICTURE', look: { base: 'sky', style: 'sky' } }])); localStorage.setItem('lt72.dance.friend4', JSON.stringify('mytest1')); } } });
  const sent = posts(a.p); await login(a.p, origin); await press(a.p, 'send'); await until(a.p, () => !document.getElementById('sendP').hidden);
  assert.equal(await a.p.locator('#sendT').innerText(), await a.p.evaluate(() => document.querySelector('#sendQ svg') ? '폰 카메라로 네모를 비추고 뜨는 주소를 누르세요' : '링크를 복사해서 폰에서 열어 주세요')); assert.equal(await a.p.locator('#sendQ svg path').count(), 2);
  assert.equal(sent.length, 2, '기록이 없어 한 번 막히고, 만든 뒤 한 번 더 보낸다'); const body = JSON.parse(sent[1].postData()); assert.deepEqual(Object.keys(body).sort(), ['name', 'open', 'video', 'z']); assert.equal(body.open, true); assert.equal(body.video, '');
  const raw = gunzipSync(Buffer.from(body.z, 'base64')), head = JSON.parse(raw.toString('utf8', 4, 4 + raw.readUInt32BE(0))); assert.deepEqual(head.looks, [{ id: 'mytest1', look: { base: 'sky', style: 'sky' } }]); assert.deepEqual(head.cast, { one: 'mytest1' }); assert.doesNotMatch(raw.toString('utf8'), /비밀이름|SECRETPICTURE|data:/);
  const [row] = await rows(server); assert.equal(row.open, true); assert.equal((await server.dancesRepo.pack({ productId: 'lovetree', id: row.id })).includes('SECRETPICTURE'), false);
  const link = origin + '/v51/dance/?d=' + row.id;
  // 주소를 아는 손님이 연다: 누가 보냈는지는 오지 않는다
  const b = await see(browser, origin, { width: 390, height: 844 }); const got = b.p.waitForResponse((r) => r.url().endsWith('/api/v5/dances/' + row.id)); await b.p.goto(link); const answer = await (await got).json(); assert.deepEqual(Object.keys(answer.dance).sort(), ['at', 'id', 'mine', 'name', 'people', 'video']); assert.equal(answer.dance.mine, false); await ready(b.p); await said(b.p, '왔어요! 끌어서 돌려 보세요'); assert.equal(await b.p.locator('#music').isHidden(), true); await until(b.p, () => dance.dolls[0].kind === 'mytest1'); assert.deepEqual(b.errors, []);
  await until(b.p, () => !document.getElementById('mine').hidden); assert.equal(await b.p.locator('#mine').textContent(), '내 춤 1'); await b.ctx.close();
  // [나만 보기]: 주소가 듣지 않는다. 내 것은 그대로 연다
  await press(a.p, 'sendS'); await said(a.p, '이제 이 링크로는 열리지 않아요'); assert.equal((await rows(server))[0].open, false);
  const c = await see(browser, origin); await c.p.goto(link); await said(c.p, '춤을 찾지 못했어요. 컴퓨터에서 다시 보내 주세요'); await login(c.p, origin, 'subject-b'); await c.p.goto(link); await said(c.p, '춤을 찾지 못했어요. 컴퓨터에서 다시 보내 주세요'); await c.ctx.close();
  await a.p.goto(link); await ready(a.p); await said(a.p, '왔어요! 끌어서 돌려 보세요');
  // 목록에서 지우면 이 기기와 서버에서 함께 지운다
  await until(a.p, () => !document.getElementById('mine').hidden); await press(a.p, 'mine'); await until(a.p, () => !document.getElementById('list').hidden); const del = a.p.locator('#list .row').first().locator('button').nth(1); assert.equal(await del.innerText(), '지우기'); await del.click(); assert.equal(await del.innerText(), '정말?'); const gone = a.p.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().endsWith(row.id)); await del.click(); assert.equal((await gone).status(), 200); assert.deepEqual(await rows(server), []); await until(a.p, () => document.querySelector('#list .row .ch').textContent === '첫 번째로 배운 춤' && document.querySelectorAll('#list .row button').length === 1);
  assert.deepEqual(a.errors, []); assert.deepEqual(a.out, []);
});

test('#3404 내 춤: 유튜브에서 배운 춤을 받으면 [음악 켜기]가 뜬다. 너무 큰 것과 서버가 꺼진 것은 까닭을 말한다. 나가거나 회원이 바뀌면 이 기기의 춤을 지운다', opts(170000), async (t) => {
  const { server, browser, origin } = await start(t), a = await see(browser, origin, { youtube: true }), sent = posts(a.p); await login(a.p, origin);
  // 사람 셋의 긴 춤(지어낸 숫자): 압축해도 2.5MB 를 넘어 보내기 전에 알린다
  const big = await a.p.evaluate(async () => { const one = () => { const q = new Int16Array(12000 * 81); crypto.getRandomValues(new Uint8Array(q.buffer, 0, 60000)); for (let i = 30000; i < q.length; i += 30000) q.copyWithin(i, 0, Math.min(30000, q.length - i)); for (let i = 0; i < q.length; i++) q[i] = (q[i] ^ (i * 2654435761 >>> 7)) & 32767; return { fps: 30, T: 12000, J: dance.M.J, q, h: null, who: 0 }; }; try { await Send.put({ name: 'x', yt: '', all: [one(), one(), one()], cast: {}, looks: [] }); return ''; } catch (e) { return e.say; } });
  assert.equal(big, '춤이 너무 커요. 사람 수를 줄이거나 짧게 배워 주세요'); assert.deepEqual(sent, []); assert.equal(await a.p.evaluate(() => !!dance.M), true);
  // 서버의 저장이 꺼진 동안
  await a.p.route('**/api/v5/dances', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'v5_dances_unavailable', message: '아직 춤을 저장할 수 없어요.' } }) })); await press(a.p, 'send'); await said(a.p, '아직 춤을 저장할 수 없어요.'); assert.equal(await a.p.locator('#send').innerText(), '공유'); await a.p.unroute('**/api/v5/dances');
  const id = await a.p.evaluate(async () => { const m = dance.M; return (await Send.put({ name: '받은 노래', yt: 'abcdefghijk', fps: m.fps, T: m.T, J: m.J, q: Int16Array.from(m.q, (x) => Math.round(x * 1000)), h: m.h, hand: m.hand, t0: 0, dur: m.dur, box: m.box, cast: { one: 'coco' }, looks: [] })).id; });
  assert.equal((await rows(server))[0].video, 'abcdefghijk');
  await a.p.goto(origin + '/v51/dance/?d=' + id); await ready(a.p); await said(a.p, '왔어요! 음악을 켜면 같이 나와요'); assert.equal(await a.p.locator('#music').isVisible(), true); assert.equal(await a.p.locator('#sub').textContent(), '받은 노래'); assert.equal(await a.p.locator('#ytBox iframe').count(), 0, '누르기 전에는 재생기를 열지 않는다'); await press(a.p, 'music'); await until(a.p, () => !!document.querySelector('#ytBox iframe'));
  const kept = () => a.p.evaluate(async () => { if (!(await indexedDB.databases()).some((d) => d.name === 'lt-dance')) return 0; return new Promise((ok) => { const r = indexedDB.open('lt-dance'); r.onsuccess = () => { const db = r.result; if (!db.objectStoreNames.contains('d')) { db.close(); ok(0); return; } const q = db.transaction('d').objectStore('d').count(); q.onsuccess = () => { db.close(); ok(q.result); }; }; }); });
  assert.equal(await kept(), 1);
  // 다른 탭에서 다른 회원으로 바뀌어 다시 연다
  await login(a.p, origin, 'subject-b'); await until(a.p, () => !!window.dance?.M); assert.equal(await kept(), 0, '앞 회원의 춤은 지운다'); assert.equal(await a.p.locator('#mine').isHidden(), true);
  assert.deepEqual(a.errors, []);
});
