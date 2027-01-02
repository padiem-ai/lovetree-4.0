// #3376 남의 트리는 처음엔 멈춘 그림. 눌렀을 때 정한 초부터 소리와 함께 시작한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { device, page, VIDEO, startV5Server, SITE } from './helpers/v5-server-2840.mjs';
import { opts, pocketSave, until, one, films } from './helpers/v51-pocket.mjs';
import { launchBrowser } from './helpers/v5-server-2840-browser.mjs';
import { press51 } from './helpers/v5-server-2840-tree.mjs';

const start = async t => { const server = await startV5Server({root:SITE,realFeed:true}), browser = await launchBrowser(); t.after(async()=>{await browser.close();await server.close()}); return {server,browser}; };
const moments = tag => [0, 1, 2].map(i => ({ momentKey: tag + '-moment-' + i, id: VIDEO, start: 5 + 10 * i, hit: 7 + 10 * i, end: 11 + 10 * i, whole: false, out: false, note: '시험 순간 ' + i, memo: '', shape: '하트', vertical: false }));
const arrived = (p, id) => until(p, id => TreePage.tree?.key === id && !document.getElementById('treePage').hidden && document.documentElement.classList.contains('up'), id);
const active = p => p.evaluate(() => (window.__yt?.players || []).filter(x => !x.destroyed && x.state === 1).map(x => ({ mute: x.opts.playerVars.mute, time: x.getCurrentTime() })));
const fresh = async (d, url) => { await d.p.emulateMedia({ reducedMotion: 'no-preference' }); await d.go(url); };
const stopped = async (p, id, at) => { await arrived(p, id); await p.waitForTimeout(3200); assert.deepEqual(await p.evaluate(() => [TreePage.at, TreePage.playing, Motion.calm, !!navigator.connection?.saveData]), [at, false, false, false]); assert.deepEqual(await active(p), [], '누르기 전에는 도는 재생기가 없다'); assert.deepEqual(await films(p), [], '누르기 전에는 영상 칸이 없다'); };
const visibleFilm = p => until(p, () => (window.__yt?.players || []).some(x => { if (x.destroyed || x.state !== 1) return false; const r = x.iframe.getBoundingClientRect(); return r.width >= 199.5 && r.height >= 199.5 && x.iframe.checkVisibility({visibilityProperty:true}) && document.elementFromPoint(r.left + r.width/2, r.top + r.height/2) === x.iframe; }));
const play = async (p, i, why) => { await press51(p, '#seeStill'); await until(p, () => TreePage.playing); await until(p, () => TreePage.playing && document.querySelector('#treePage').getClientRects().length); const a = await active(p); assert.equal(a.length, 1); assert.equal(a[0].mute, 0, why + ': 눌렀을 때 소리와 함께'); assert.equal(await p.evaluate(() => TreePage.quiet), false); assert.ok(a[0].time >= 5 + 10 * i && a[0].time < 9 + 10 * i, why + ': 정한 초에서 시작 ' + JSON.stringify(a)); await visibleFilm(p); await one(p, why); };

for (const width of [390, 1366]) test('#3376 남의 트리 처음 열기: 손님 공유 주소와 지정 순간, 회원 목록 ' + width, opts(150000), async t => {
  const { server, browser } = await start(t), owner = await device(browser, server.origin, { width }); await owner.go('/v51/');
  const ms = moments('quiet' + width), title = '남의 트리 시작 시험 ' + width, key = await pocketSave(owner.p, ms, 'love', title), { shareId } = await server.publish({ subjectId: 'subject-a', treeId: key });
  const guest = await page(browser, server.origin, { width }), member = await device(browser, server.origin, { width, as: 'subject-b' });
  await fresh(guest, '/v51/tree?t=' + shareId + '&m=' + ms[1].momentKey); await stopped(guest.p, shareId, 1); await play(guest.p, 1, '받은 주소의 지정 순간');
  await guest.p.evaluate(() => TreePage.seek(20.8)); await until(guest.p, () => TreePage.at === 2 && TreePage.playing); assert.equal(await guest.p.evaluate(() => TreePage.quiet), false, '첫 누름 뒤 다음 순간에도 소리가 이어진다'); await visibleFilm(guest.p); await one(guest.p, '이어 보기');
  await fresh(member, '/v51/trees'); await member.p.locator('.cover button').filter({ hasText: title }).first().click(); await stopped(member.p, shareId, 0); await play(member.p, 0, '목록에서 연 트리');
  await fresh(guest, '/v51/tree?t=' + shareId); await stopped(guest.p, shareId, 0); await play(guest.p, 0, '받은 주소');
  await fresh(owner, '/v51/tree?t=' + key); await stopped(owner.p, key, 0); await play(owner.p, 0, '내 트리');
  assert.deepEqual([...owner.errors, ...guest.errors, ...member.errors], []);
});

test('#3376 조각상과 영상 벽은 남의 트리에서도 처음부터 소리 없이 돌아간다', opts(150000), async t => {
  const { server, browser } = await start(t), owner = await device(browser, server.origin); await owner.go('/v51/');
  for (const kind of ['statue', 'wall']) {
    const key = await pocketSave(owner.p, moments('quiet-' + kind), kind, kind), { shareId } = await server.publish({ subjectId: 'subject-a', treeId: key });
    for (const width of [390, 1366]) {
      const guest = await page(browser, server.origin, { width }); await fresh(guest, '/v51/tree?t=' + shareId); await arrived(guest.p, shareId); await until(guest.p, () => TreePage.playing);
      const a = await active(guest.p); assert.equal(a.length, 1); assert.equal(a[0].mute, 1); assert.equal(await guest.p.evaluate(() => TreePage.quiet), true); await visibleFilm(guest.p); await one(guest.p, kind + ' ' + width);
      await guest.p.emulateMedia({ reducedMotion: 'reduce' }); await guest.go('/v51/tree?t=' + shareId); await arrived(guest.p, shareId); await guest.p.waitForTimeout(3200); assert.equal(await guest.p.evaluate(() => TreePage.playing), false, '움직임 줄이기에서는 누르기를 기다린다'); assert.deepEqual(guest.errors, []); await guest.ctx.close();
    }
  }
});
