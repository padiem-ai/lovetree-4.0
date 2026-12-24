// #3213 러브트리 5.1 이름 책과 고르기(/v51/folks.js · folkpick.js · welcome.js): 그룹으로 고르기 · 여섯 물음 · 직접 적은 이름은 이 기기에만 · 순위와 사람 수는 전과 같음.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { device } from './helpers/v5-server-2840.mjs';
import { opts, start, save, up, openHub, home, ask, last, settled, rows, more, spy } from './helpers/v5-aihub-3184.mjs';

const book = (on = []) => {
  const kept = {}, box = { queueMicrotask, readJson: (k, d) => kept[k] ?? d, storeLocal: (k, v) => { kept[k] = JSON.parse(v); }, Store: { nick: 'a' }, Taste: { saved: () => ({ on }) } };
  vm.createContext(box); vm.runInContext(readFileSync(new URL('../public/v51/folks.js', import.meta.url), 'utf8') + ';globalThis.F=Folks;', box); return box.F;
};
test('#3213 이름 책: 미성년 멤버가 있는 그룹은 멤버를 적지 않고, 그룹은 고른 것만 제목에서 보며, 멤버가 나와도 그룹에 맞다', () => {
  const f = book(), g = book(['p:u:세븐틴']), kids = (n) => [...f.groups.find((x) => x.name === n).kids];
  assert.equal(f.groups.length, 35); for (const n of ['코르티스', '베이비몬스터', '하츠투하츠', '키키']) assert.deepEqual(kids(n), [], n);
  assert.deepEqual([...f.match('SEVENTEEN 호시 직캠')], ['u:세븐틴 호시']); assert.deepEqual([...g.match('SEVENTEEN 무대')], ['u:세븐틴']); assert.deepEqual([...f.match('SEVENTEEN 무대')], [], '고르지 않은 그룹으로 몰지 않는다');
  assert.equal(f.hit('u:세븐틴', ['u:세븐틴 호시']), true); assert.equal(f.hit('u:에이티즈', ['yeosang']), true); assert.equal(f.hit('u:세븐틴', ['yeosang']), false);
  assert.deepEqual([...f.called('세븐틴 웃는 순간')], ['u:세븐틴']); assert.deepEqual([...f.called('에이티즈 여상 무대')], ['yeosang'], '멤버를 불렀으면 멤버만'); assert.deepEqual([...f.match('가을 하늘과 공유하기')], [], '흔한 말을 사람으로 보지 않는다');
  const id = f.add(' 홍길동 '); assert.deepEqual([id, f.only(id), f.only('u:세븐틴'), f.only('yeosang'), f.add('에이티즈 여상')], ['u:홍길동', true, false, false, 'yeosang']);
});

const FILMS = [['하나', '', 1, 0, 'SEVENTEEN 호시 직캠'], ['둘', '', 1, 1, '세븐틴 민규 무대'], ['셋', '', 0, 2, 'SEVENTEEN 에스쿱스 인터뷰'], ['넷', '', 2, 3, 'SEVENTEEN 정한 브이로그'], ['다른 하나', '', 1, 4, '에이티즈 여상 직캠']];
test('#3213 그룹을 고르면 멤버의 순간도 나온다: 골라서 모으기 · 트리 만들어 줘 · 최애 영업하기 · 찾기. 순위 · 사람 수 · 사람 화면은 전과 같다', opts(120000), async (t) => {
  const { server, browser } = await start(t); server.assist.enabled = false; const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await save(p, '모은 것', FILMS); await up(dev, '/v51/');
  const mine = ['넷', '둘', '셋', '하나'], ones = async (turn) => { await more(turn); return (await rows(turn)).map((x) => x[0]).filter((x) => [...mine, '다른 하나'].includes(x)).sort(); };
  // 순위와 사람 화면이 세는 사람은 이름 책이 생겨도 그대로다(서버의 스물한 사람).
  assert.deepEqual(await p.evaluate(() => [People.all().length, Store.trees[0].moments.map((m) => People.of(m)), People.has('u:세븐틴 호시')]), [21, [[], [], [], [], ['yeosang']], false]);
  await p.evaluate(() => Taste.put((v) => ({ ...v, on: ['p:u:세븐틴'] }))); await up(dev, '/v51/'); assert.deepEqual(await p.evaluate(() => Store.trees[0].moments.map((m) => People.of(m))), [[], [], [], [], ['yeosang']], '그룹을 골라도 세던 수는 그대로');
  await openHub(p, 'big'); await p.locator('.hbStory[data-k=gather]').click(); await p.locator('#gather[open]').waitFor(); const tile = (n) => p.locator('#gather .fpTile', { hasText: n }).first();
  assert.equal(await tile('세븐틴').innerText().then((x) => x.replace(/\s+/g, ' ')), '세븐틴 4', '고른 그룹도 사람 줄에 있다'); await tile('세븐틴').click(); assert.equal(await p.locator('#gather .gtStrip button').count(), 4); await p.locator('#gather footer .yes').click(); await p.waitForFunction(() => TreePage.tree?.moments.length === 4, null, { timeout: 15000 });
  await up(dev, '/v51/'); await openHub(p, 'big'); assert.deepEqual(await ones(await ask(p, '세븐틴 순간 보여 줘')), mine, '찾기'); assert.match(await (await ask(p, '세븐틴 순간 몇 개야?')).innerText(), /세븐틴 순간은 \d+개예요/);
  await home(p); await p.locator('.hbCards [data-k=pitch]').click(); await settled(p); await last(p).locator('.hbPick button', { hasText: /^세븐틴$/ }).click(); await p.waitForFunction(() => document.querySelectorAll('#askLog .akTurn.assistant:last-child .akCards button').length > 0); assert.deepEqual((await ones(last(p))).filter((x) => x === '다른 하나'), []);
  await home(p); await p.locator('.hbMake').click(); await settled(p); await p.locator('#askInput').fill('세븐틴 웃는 순간'); await p.locator('#askInput').press('Enter'); await p.locator('#askBox .mkGrid button').first().waitFor({ timeout: 15000 }); const got = await p.locator('#askBox .mkGrid small').allTextContents(); assert.ok(got.includes('하나') && got.includes('둘') && !got.includes('다른 하나'), got.join());
  await up(dev, '/v51/p/yeosang'); assert.equal(await p.locator('#pnName').textContent(), '에이티즈 여상'); assert.deepEqual(dev.errors, []);
});

for (const width of [390, 1366]) test('#3213 여섯 물음 ' + width + ': 건너뛰어도 되고, 고른 것은 계정에 남아 다시 묻지 않으며, 직접 적은 이름은 이 기기에만 있다', opts(120000), async (t) => {
  const { server, browser } = await start(t), open = async (as = 'subject-a') => { const dev = await device(browser, server.origin, { width, as }); await dev.p.evaluate(() => localStorage.setItem('lt72.taste51', '{}')); return dev; }, dev = await open(), { p } = dev, box = p.locator('#welcome'), sent = spy(p), next = () => box.locator('footer .yes').click(), prefs = async (id = 'subject-a') => (await server.workspace(id))?.doc?.prefs || {};
  await up(dev, '/v51/'); await box.locator('h2').waitFor(); const qs = [];
  const audit = async (tag) => assert.deepEqual(await box.evaluate(async (d) => { await Promise.all(d.getAnimations().map((a) => a.finished.catch(() => {}))); const b = d.getBoundingClientRect(), out = []; if (b.left < -0.5 || b.right > innerWidth + 0.5 || b.top < -0.5 || b.bottom > innerHeight + 0.5 || d.scrollWidth > d.clientWidth + 1) out.push('넘침 ' + [b.left, b.top, b.right, b.bottom, innerWidth, innerHeight, d.scrollWidth, d.clientWidth].join()); for (const e of d.querySelectorAll('button,input,select')) { const r = e.getBoundingClientRect(), a = getComputedStyle(e, '::after'), more = a.content !== 'none' && a.position === 'absolute'; if (Math.max(r.width, more ? parseFloat(a.width) : 0) < 43.5 || Math.max(r.height, more ? parseFloat(a.height) : 0) < 43.5) out.push('작음 ' + (e.ariaLabel || e.textContent)); } if (/wc_|fp_|taste_|undefined|\{x\}/.test(d.innerText)) out.push('글'); return out; }), [], tag);
  for (let i = 0; i < 6; i++) { qs.push(await box.locator('h2').textContent()); await audit(qs[i]); await box.locator('footer .line').click(); } assert.deepEqual(qs, ['같이 덕질할 친구를 골라 줘', '어느 나라에서 보고 있어?', '누구를 좋아해?', '어떤 영상을 자주 봐?', '어떤 순간에 자주 멈춰?', '어떻게 말해 줄까?']);
  await box.locator('.wcFace.big').waitFor(); await audit('끝'); assert.deepEqual(await box.locator('.wcMove button').allTextContents(), ['유튜브 재생목록', '북마크']); await box.locator('footer .line').click(); assert.equal((await prefs()).taste.asked, true); assert.equal((await prefs()).taste.on, undefined, '건너뛰면 고른 것은 없다');
  const again = await open(); await up(again, '/v51/'); await again.p.waitForTimeout(1200); assert.equal(await again.p.locator('#welcome[open]').count(), 0, '다른 기기에서도 다시 묻지 않는다'); await again.ctx.close();
  // 내 메뉴에서 다시 열어 고른다
  await p.evaluate(() => Mine.open()); await p.locator('#mine').getByRole('button', { name: '내 친구와 취향' }).click(); await box.locator('.wcPals [data-id=heart]').click(); assert.match(await box.locator('.wcSay').textContent(), /천천히 들어 줄게/); await next();
  await p.waitForFunction(() => !document.querySelector('#welcome select').disabled); await box.locator('select').selectOption('jp'); await next();
  assert.equal(await box.locator('.fpBox h3').first().textContent(), '일본', '고른 나라의 이름이 먼저'); await box.locator('.fpTile.door', { hasText: '세븐틴' }).click(); await box.locator('.fpTile', { hasText: '모두' }).click(); await box.locator('.fpBack').click(); assert.equal(await box.locator('.fpTile.door', { hasText: '코르티스' }).locator('i').count(), 0, '멤버를 적지 않는 그룹은 바로 고른다');
  await box.locator('.fp .wcSeek').fill('나만아는이름'); await box.locator('.fpAdd').click(); assert.deepEqual((await box.locator('.fpGot').allTextContents()).map((x) => x.replace('✕', '')), ['세븐틴', '나만아는이름']); await next();
  await box.locator('.fpTile', { hasText: '스포츠' }).click(); await box.locator('.wcOwn input').fill('나만아는분야'); await box.locator('.wcOwn button').click(); await next(); await box.locator('.wcChips button').nth(2).click(); await next(); await box.locator('.wcTones [data-k=chic]').click(); await next(); await box.locator('.wcFace.big').waitFor();
  assert.deepEqual(await box.locator('.wcTags span').allTextContents(), ['세븐틴', '나만아는이름', '스포츠', '나만아는분야', '뭉클']); await box.locator('footer .line').click(); const p1 = await prefs(); assert.deepEqual([p1.taste, p1.country], [{ friend: 'heart', tone: 'chic', on: ['p:u:세븐틴', 'f:sport', 'm:2'], asked: true }, 'jp']);
  assert.deepEqual(sent.filter((r) => /나만아는/.test(r.url + r.body)), [], '직접 적은 것은 어떤 요청에도 없다'); await up(dev, '/v51/'); assert.deepEqual((await p.evaluate(() => Taste.keys())).sort(), ['f:sport', 'f:x:나만아는분야', 'm:2', 'p:u:나만아는이름', 'p:u:세븐틴']); assert.deepEqual(dev.errors, []);
  // 다른 회원에게는 보이지 않는다
  await dev.ctx.addCookies([{ name: 'lt5test', value: 'subject-b', url: server.origin }]); await up(dev, '/v51/'); assert.deepEqual(await p.evaluate(() => [Folks.own().length, Taste.keys().length]), [0, 0]);
});

test('#3213 언제 · 누구 적기: 날짜와 사람을 고쳐 남기고, 직접 적은 이름은 이 기기에만 둔다', opts(), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 390 }), { p } = dev; const key = await save(p, '내 바다', [['하나', '', 1, 0, '무대 영상'], ['둘', '', 0, 1, '에이티즈 여상 직캠']]); await up(dev, '/v51/tree?t=' + key); const sent = spy(p), box = p.locator('#record');
  await p.locator('#seeMenu').click(); await p.locator('#momentMenu button', { hasText: '언제 · 누구' }).click(); await box.locator('h2').waitFor(); assert.equal(await box.locator('h2').textContent(), '언제, 누구였어?'); assert.equal(await box.locator('.fpTile').first().textContent(), '에이티즈 여상', '이 트리에 나온 사람이 먼저');
  await box.locator('.rcDays input').fill('2026-12-13'); await box.locator('.fpTile', { hasText: '에이티즈 여상' }).first().click(); await box.locator('.wcSeek').fill('나만아는이름'); await box.locator('.fpAdd').click(); await box.locator('footer .yes').click(); await p.locator('#toast', { hasText: '적어 뒀어요' }).waitFor({ timeout: 8000 });
  await up(dev, '/v51/tree?t=' + key); const m = await p.evaluate(() => { const t = TreePage.tree, m = t.moments[0], d = new Date(m.at); return [d.getMonth() + 1, d.getDate(), People.wide(m, t).sort(), t.moments.map((x) => x.note)]; }); assert.deepEqual(m, [12, 13, ['u:나만아는이름', 'yeosang'], ['하나', '둘']], '날짜와 사람이 남고 차례는 그대로'); assert.deepEqual(sent.filter((r) => /나만아는/.test(r.url + r.body)), []); assert.deepEqual(dev.errors, []);
});
