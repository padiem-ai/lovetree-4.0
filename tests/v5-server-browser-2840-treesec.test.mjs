// #3376 11판 트리 댓글의 초: 읽기(넓은 화면 · 휴대폰 목록 · 이 트리 전체 · 흐르는 댓글)와 쓰기(휴대폰 · 넓은 화면 · 답글/전체 댓글은 초 없음).
// 서버 sec 칸이 있는 새 댓글과 글 앞 '0:42' 옛 댓글을 같은 규칙으로 읽고, 0초 · 소수 · 구간 밖 초 · 다른 순간 · 삭제된 댓글에서도 틀리지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { REQUIRE, SITE, LANGS5, device, launchV5BrowserWithYouTubeFake, startV5Server } from './helpers/v5-server-2840.mjs';
import { open51 } from './helpers/v5-server-2840-tree.mjs';
import { pocketPlay, settled, until } from './helpers/v51-pocket.mjs';

const skip = existsSync(chromium.executablePath()) ? false : 'Chromium 이 없어 건너뜁니다', SKIP = (ms) => ({ skip: REQUIRE ? false : skip, timeout: ms });
const M1 = 'sec-00001', M2 = 'sec-00002', M3 = 'sec-00003';
const MOMENTS = [
  { momentKey: M1, id: 'secvideo001', start: 10, hit: 12, end: 25, note: '첫 순간', memo: '', shape: '', whole: false, out: false, vertical: false, videoTitle: '영상 1' },
  { momentKey: M2, id: 'secvideo002', start: 10, hit: 12, end: 25, note: '둘째 순간', memo: '', shape: '', whole: false, out: false, vertical: false, videoTitle: '영상 2' },
  { momentKey: M3, id: 'secvideo003', start: 10, hit: 12, end: 25, note: '셋째 순간', memo: '', shape: '', whole: false, out: false, vertical: false, videoTitle: '영상 3' }
];
const start = async (t) => {
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' } }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true, args: ['--mute-audio'] }));
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
};
const save = (dev) => dev.p.evaluate(async (ms) => (await account.save({ name: '초 트리', skin: 'mind', moments: ms })).key, MOMENTS);
const publish = async (server, dev, key, shareId) => {
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId });
  server.communityRepo.seedShares(await server.shareRepo.list({ productId: 'lovetree', subjectId: 'subject-a', activeOnly: true }));
  await dev.p.evaluate(() => ServerApi.probe?.());
};
const momentComment = (server, share, id, momentId, body, sec = null, extra = {}) => server.communityRepo.createMomentComment({ productId: 'lovetree', shareId: share, commentId: id, subjectId: extra.subjectId || 'subject-a', clientKey: id, body, momentId, targetKind: 'moment', sec, ...extra });
const seedAll = async (server, share) => {
  await momentComment(server, share, 'c-legacy', M1, '0:12 옛 초 댓글', null);
  await momentComment(server, share, 'c-dec', M1, '소수 초 댓글', 15.5);
  await momentComment(server, share, 'c-zero', M1, '영초 댓글', 0);
  await momentComment(server, share, 'c-low', M1, '구간 앞 댓글', 1);
  await momentComment(server, share, 'c-high', M1, '구간 뒤 댓글', 99);
  await momentComment(server, share, 'c-plain', M1, '초 없는 댓글', null);
  await momentComment(server, share, 'c-reply', M1, '초 없는 답글', null, { parentId: 'c-legacy' });
  await momentComment(server, share, 'c-gone-a', M1, '삭제 초 댓글 A', 8);
  await server.communityRepo.deleteComment({ productId: 'lovetree', commentId: 'c-gone-a', subjectId: 'subject-a' });
  await momentComment(server, share, 'c-gone-b', M1, '삭제 초 댓글 B', 8, { subjectId: 'subject-b' });
  await server.communityRepo.deleteComment({ productId: 'lovetree', commentId: 'c-gone-b', subjectId: 'subject-b' });
  await momentComment(server, share, 'c-m2', M2, '둘째 순간 초 댓글', 20.5);
  await server.communityRepo.createComment({ productId: 'lovetree', shareId: share, commentId: 'c-tree', subjectId: 'subject-a', clientKey: 'c-tree', body: '이 트리 전체 댓글', targetKind: 'tree' });
};
const openPanel = async (p) => {
  await p.locator('#say [data-strip=flow]').click();
  if (!await p.locator('#sidePanel .twChips').isVisible()) await p.locator('#say [data-strip=flow]').click();
  await p.locator('#sidePanel .twChips').waitFor({ timeout: 15000 });
};
const openTalkAll = async (p) => {
  await p.locator('#pkBar [data-k=talk]').click();
  await p.locator('#pkPop [data-k=open]').click();
  await p.locator('#sidePanel .wideTalks').waitFor({ timeout: 15000 });
};
const logSeeks = (p) => p.evaluate(() => {
  window.__seeks = [];
  const P = window.YT?.Player?.prototype;
  if (P && !P.__seekLogged) { const orig = P.seekTo; P.seekTo = function (t, ...a) { window.__seeks.push(Number(t)); return orig.call(this, t, ...a); }; P.__seekLogged = true; }
});

test('#3376 11판 트리 댓글 초 ①: 목록 · 이 트리 전체 · 흐르는 댓글에서 초를 보이고 누르면 그 순간 그 초로 간다(1366 · 390)', SKIP(180000), async (t) => {
  const { server, browser } = await start(t), share = 'share' + 'S'.repeat(20), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const key = await save(dev); await publish(server, dev, key, share); await seedAll(server, share);
  await open51(dev, key); await logSeeks(p);
  // 영상 틀고 멈춰 둔 채로: 넓은 화면 목록
  await p.evaluate(() => TreePage.play(TreePage.now.momentKey)); await until(p, () => TreePage.playing); await p.evaluate(() => TreePage.rest()); await until(p, () => !TreePage.playing);
  await openPanel(p);
  const row = (text) => p.locator('#sidePanel .wideTalks > li', { hasText: text }).first();
  await until(p, () => [...document.querySelectorAll('#sidePanel .wideTalks p')].some((e) => e.textContent === '옛 초 댓글'));
  assert.equal(await row('옛 초 댓글').locator('p').first().textContent(), '옛 초 댓글', '옛 댓글은 글 앞 초를 떼어 보인다'); assert.equal(await row('옛 초 댓글').locator('.spot').textContent(), '0:12');
  assert.equal(await row('소수 초 댓글').locator('p').first().textContent(), '소수 초 댓글'); assert.equal(await row('소수 초 댓글').locator('.spot').textContent(), '0:15', '소수는 내림해서 보인다');
  assert.equal(await row('영초 댓글').locator('.spot').textContent(), '0:00', '0초도 초가 있다'); assert.equal(await row('영초 댓글').locator('p').textContent(), '영초 댓글');
  assert.equal(await row('초 없는 댓글').locator('.spot').count(), 0, '초 없는 댓글에는 초 단추가 없다');
  assert.equal(await row('구간 앞 댓글').locator('.spot').textContent(), '0:01'); assert.equal(await row('구간 뒤 댓글').locator('.spot').textContent(), '1:39');
  const gone = p.locator('#sidePanel .wideTalks > li.talkDeleted').first(); await gone.waitFor(); assert.equal(await gone.locator('.spot').count(), 0, '삭제된 댓글에는 초 단추가 없다'); assert.equal(await p.locator('#sidePanel .wideTalks p', { hasText: '삭제 초 댓글' }).count(), 0, '삭제된 댓글의 글은 보이지 않는다');
  // 답글은 접혀 있고 초 단추가 없다
  await row('옛 초 댓글').locator('.talkMoreBtn').click(); await p.locator('#sidePanel .wideTalks > li.talkReply', { hasText: '초 없는 답글' }).waitFor(); assert.equal(await p.locator('#sidePanel .wideTalks > li.talkReply', { hasText: '초 없는 답글' }).locator('.spot').count(), 0);
  // 이 순간의 초 단추: 15.5 → floor(15.5)-2=13.5, 시작 10 보다 앞이면 시작으로(0초 · 구간 앞)
  await row('소수 초 댓글').locator('.spot').click(); await until(p, () => window.__seeks.some((v) => Math.abs(v - 13.5) < 0.01));
  await p.evaluate(() => { window.__seeks = []; }); await row('영초 댓글').locator('.spot').click(); await until(p, () => window.__seeks.includes(10)); assert.equal(await p.evaluate(() => window.__seeks[0]), 10, '0초는 구간 시작으로 간다');
  await p.evaluate(() => { window.__seeks = []; }); await row('구간 앞 댓글').locator('.spot').click(); await until(p, () => window.__seeks.includes(10)); assert.equal(await p.evaluate(() => window.__seeks[0]), 10, '구간 앞 초는 구간 시작으로 간다');
  await p.evaluate(() => { window.__seeks = []; }); await row('구간 뒤 댓글').locator('.spot').click(); await until(p, () => window.__seeks.includes(97)); assert.equal(await p.evaluate(() => window.__seeks[0]), 97, '구간 뒤 초는 디자인대로 그 초-2로 간다');
  // 이 트리 전체: 다른 순간 댓글에 순간 이름+초, 누르면 그 순간으로 가 900ms 뒤 그 초로, 트리 전체 댓글은 이름만
  await p.locator('#sidePanel [data-chip=all]').click(); await until(p, () => document.querySelectorAll('#sidePanel .wideTalks > li').length >= 7);
  const m2 = p.locator('#sidePanel .wideTalks > li', { hasText: '둘째 순간 초 댓글' }).first(); await m2.waitFor();
  assert.equal(await m2.locator('.spot').textContent(), await p.evaluate(() => LT.list(T('momentNth', 2), '0:20')));
  const whole = p.locator('#sidePanel .wideTalks > li', { hasText: '이 트리 전체 댓글' }).first(); assert.equal(await whole.locator('.spot').count(), 0, '트리 전체 댓글에는 초가 없다'); assert.equal(await whole.locator('.talkWhere').textContent(), await p.evaluate(() => T('thisTree')));
  await p.evaluate(() => { window.__seeks = []; }); await m2.locator('.spot').click(); await until(p, () => TreePage.at === 1 && window.__seeks.some((v) => Math.abs(v - 18.5) < 0.01));

  // 휴대폰(390): 목록의 초 · 삭제된 댓글 · 다른 순간 댓글의 초
  const ph = await device(browser, server.origin, { width: 390, as: 'subject-b' }), q = ph.p; await ph.go('/v51/tree?t=' + encodeURIComponent(share));
  await until(q, () => typeof TreePage === 'object' && !!TreePage.tree && !!document.querySelector('#pkBar')?.getClientRects().length);
  await logSeeks(q); await pocketPlay(q); await q.evaluate(() => TreePage.rest()); await until(q, () => !TreePage.playing);
  await openTalkAll(q);
  const prow = (text) => q.locator('#sidePanel .wideTalks > li', { hasText: text }).first();
  await until(q, () => [...document.querySelectorAll('#sidePanel .wideTalks p')].some((e) => e.textContent === '옛 초 댓글'));
  assert.equal(await prow('옛 초 댓글').locator('p').first().textContent(), '옛 초 댓글'); assert.equal(await prow('옛 초 댓글').locator('.spot').textContent(), '0:12');
  assert.equal(await prow('소수 초 댓글').locator('.spot').textContent(), '0:15'); assert.equal(await prow('영초 댓글').locator('.spot').textContent(), '0:00'); assert.equal(await prow('초 없는 댓글').locator('.spot').count(), 0);
  assert.equal(await q.locator('#sidePanel .wideTalks > li.talkDeleted').count(), 1, '작성자가 지운 댓글 자리'); assert.equal(await q.locator('#sidePanel .wideTalks > li.talkDeleted .spot').count(), 0, '삭제된 댓글에는 초 단추가 없다');
  await q.evaluate(() => { window.__seeks = []; }); await prow('소수 초 댓글').locator('.spot').click(); await until(q, () => window.__seeks.some((v) => Math.abs(v - 13.5) < 0.01));
  await q.locator('#sidePanel [data-chip=all]').click(); await until(q, () => document.querySelectorAll('#sidePanel .wideTalks > li').length >= 7);
  const pm2 = q.locator('#sidePanel .wideTalks > li', { hasText: '둘째 순간 초 댓글' }).first(); await pm2.waitFor(); assert.equal(await pm2.locator('.spot').textContent(), await q.evaluate(() => LT.list(T('momentNth', 2), '0:20')));
  assert.equal(await q.locator('#sidePanel .wideTalks > li', { hasText: '이 트리 전체 댓글' }).first().locator('.spot').count(), 0, '휴대폰의 트리 전체 댓글에도 초가 없다');

  // 영상 아래 흐르는 댓글(휴대폰): 초를 보이고 누르면 그 초로 간다(서버 sec · 옛 글 초 모두)
  await q.evaluate(() => TreePage.resume()); await until(q, () => TreePage.playing); await q.locator('#pkShut').click(); await settled(q);
  const say = (text) => q.locator('#pkFeed .pcSay', { hasText: text }).first();
  await say('소수 초 댓글').waitFor({ timeout: 15000 }); const frow = q.locator('#pkFeed .pcRow', { hasText: '소수 초 댓글' }).first();
  await frow.locator('.pcSec').waitFor(); assert.equal(await frow.locator('.pcSec').textContent(), '0:15'); assert.equal(await frow.locator('.pcSay').textContent(), '소수 초 댓글');
  await q.evaluate(() => { window.__seeks = []; }); await frow.locator('.pcSec').click(); await until(q, () => window.__seeks.some((v) => Math.abs(v - 15.5) < 0.01));
  await say('옛 초 댓글').waitFor({ timeout: 15000 }); const lrow = q.locator('#pkFeed .pcRow', { hasText: '옛 초 댓글' }).first(); await lrow.locator('.pcSec').waitFor(); assert.equal(await lrow.locator('.pcSec').textContent(), '0:12'); await q.evaluate(() => { window.__seeks = []; }); await lrow.locator('.pcSec').click(); await until(q, () => window.__seeks.includes(12));
  await say('영초 댓글').waitFor({ timeout: 15000 }); const zrow = q.locator('#pkFeed .pcRow', { hasText: '영초 댓글' }).first(); await zrow.locator('.pcSec').waitFor(); assert.equal(await zrow.locator('.pcSec').textContent(), '0:00'); await q.evaluate(() => { window.__seeks = []; }); await zrow.locator('.pcSec').click(); await until(q, () => window.__seeks.includes(0));
  assert.equal(await q.locator('#pkFeed .pcSay', { hasText: '삭제 초 댓글' }).count(), 0, '삭제된 댓글은 흐르지 않는다');
  assert.deepEqual([...dev.errors, ...ph.errors], []);
});

const rowExact = (p, text) => p.locator('#sidePanel .wideTalks > li', { has: p.locator('p', { hasText: new RegExp('^' + text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') }) }).first();
const freeze = (page, t) => page.evaluate((t) => { const pl = window.__yt.players.filter((x) => !x.destroyed).at(-1); pl.pauseVideo(); pl.seekTo(t); }, t);
test('#3376 11판 트리 댓글 초 ②: 휴대폰과 넓은 화면은 초를 글에 붙이지 않고 account.comment 의 초로 보내며, 답글 · 이 트리 전체 댓글에는 초가 없다', SKIP(180000), async (t) => {
  const { server, browser } = await start(t), share = 'share' + 'T'.repeat(20), home = await device(browser, server.origin, { width: 1366 }), key = await save(home);
  await publish(server, home, key, share);
  const momentRows = () => server.communityRepo.listMomentComments({ productId: 'lovetree', shareId: share, momentId: M1, viewerSubjectId: 'subject-a' });
  const byBody = async (body) => (await momentRows()).find((r) => r.body === body);
  // ----- 휴대폰(390): 초 칩이 켜져 있으면 초만 서버 칸으로, 끄면 초 없이, 보내면 원래대로 되돌아간다 -----
  const ph = await device(browser, server.origin, { width: 390 }), q = ph.p; await ph.go('/v51/tree?t=' + encodeURIComponent(key));
  await until(q, () => typeof TreePage === 'object' && !!TreePage.tree && !!document.querySelector('#pkBar')?.getClientRects().length);
  await pocketPlay(q); await freeze(q, 15.5); await until(q, () => !TreePage.playing && Math.abs(TreePage.time - 15.5) < 0.001);
  await openTalkAll(q); await until(q, () => { const e = document.getElementById('pkSec'); return e && !e.hidden; });
  await q.locator('#sayText').fill('휴대폰 초 댓글'); await until(q, () => document.querySelector('#pkSec b')?.textContent === '0:15');
  await q.locator('#say .yes').click(); await until(q, () => !document.getElementById('sayText').value);
  const p1 = await byBody('휴대폰 초 댓글'); assert.ok(p1, '띄어 쓴 글이 그대로 저장된다'); assert.equal(p1.body, '휴대폰 초 댓글', '글 앞에 초를 붙이지 않는다'); assert.equal(p1.sec, 15.5, '서버 초 칸에 쓰기 시작한 초가 남는다'); assert.equal(p1.parentId, '');
  await rowExact(q, '휴대폰 초 댓글').locator('.spot').waitFor(); assert.equal(await rowExact(q, '휴대폰 초 댓글').locator('.spot').textContent(), '0:15'); assert.equal(await rowExact(q, '휴대폰 초 댓글').locator('p').first().textContent(), '휴대폰 초 댓글');
  // ✕ 를 누르면 초 없이 단다
  await q.locator('#sayText').fill('휴대폰 초 끈 댓글'); await until(q, () => !document.getElementById('pkSec').hidden);
  await q.locator('#pkSec button').click(); await until(q, () => document.getElementById('pkSec').hidden);
  await q.locator('#say .yes').click(); await until(q, () => !document.getElementById('sayText').value);
  const p2 = await byBody('휴대폰 초 끈 댓글'); assert.ok(p2); assert.equal(p2.body, '휴대폰 초 끈 댓글'); assert.equal(p2.sec, null, '✕ 를 누르면 초를 보내지 않는다');
  // 다시 쓰면 칩이 돌아온다(켜고 끄기 동작 그대로)
  await q.locator('#sayText').fill('휴대폰 초 다시 켠 댓글'); await until(q, () => { const e = document.getElementById('pkSec'); return e && !e.hidden; });
  await until(q, () => document.querySelector('#pkSec b')?.textContent === '0:15');
  await q.locator('#say .yes').click(); await until(q, () => !document.getElementById('sayText').value);
  const p3 = await byBody('휴대폰 초 다시 켠 댓글'); assert.ok(p3); assert.equal(p3.body, '휴대폰 초 다시 켠 댓글'); assert.equal(p3.sec, 15.5);
  // 답글: 휴대폰에서도 초가 없다
  await rowExact(q, '휴대폰 초 댓글').locator('.talkReplyOpen').click(); await q.locator('.talkReplyForm textarea').fill('휴대폰 답글'); await q.locator('.talkReplyForm .yes').click();
  await rowExact(q, '휴대폰 답글').waitFor(); assert.equal(await rowExact(q, '휴대폰 답글').locator('.spot').count(), 0, '답글에는 초 단추가 없다');
  const rep1 = await byBody('휴대폰 답글'); assert.ok(rep1); assert.equal(rep1.parentId, p1.id); assert.equal(rep1.body, '휴대폰 답글'); assert.equal(rep1.sec, null, '답글은 초를 보내지 않는다');
  // 이 트리 전체 댓글: 초가 없다
  await q.locator('#sidePanel [data-chip=all]').click(); await until(q, () => document.querySelector('#sidePanel [data-chip=all]')?.getAttribute('aria-pressed') === 'true');
  await q.locator('#sayText').fill('휴대폰 전체 댓글'); await q.locator('#say .yes').click(); await until(q, () => !document.getElementById('sayText').value);
  const whole1 = (await server.communityRepo.listComments({ productId: 'lovetree', shareId: share, viewerSubjectId: 'subject-a', limit: 100 })).find((r) => r.body === '휴대폰 전체 댓글'); assert.ok(whole1); assert.equal(whole1.body, '휴대폰 전체 댓글'); assert.equal(whole1.sec, null, '이 트리 전체 댓글은 초를 보내지 않는다');
  await rowExact(q, '휴대폰 전체 댓글').locator('.talkWhere').waitFor(); assert.equal(await rowExact(q, '휴대폰 전체 댓글').locator('.spot').count(), 0);

  // ----- 넓은 화면(1366): 쓰기 시작한 초가 칩에 붙고(디자인 11판 tree.js 729), ✕ 로 빼고 다시 켤 수 있다 -----
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await open51(dev, key);
  await p.evaluate(() => TreePage.play(TreePage.now.momentKey)); await until(p, () => TreePage.playing); await freeze(p, 15.5); await until(p, () => !TreePage.playing && Math.abs(TreePage.time - 15.5) < 0.001);
  await p.locator('#sayText').click(); await p.locator('#saySec .tcBox').waitFor({ state: 'visible' }); await p.locator('#sayText').fill('넓은 화면 초 댓글');
  await until(p, () => document.querySelector('#saySec .tcSec')?.textContent === '0:15');
  await p.locator('#say .yes').click(); await until(p, () => !document.getElementById('sayText').value);
  const w1 = await byBody('넓은 화면 초 댓글'); assert.ok(w1); assert.equal(w1.body, '넓은 화면 초 댓글', '넓은 화면도 글에 초를 붙이지 않는다'); assert.equal(w1.sec, 15.5, '넓은 화면 새 댓글에는 초가 붙는다(디자인 11판)');
  await p.locator('#saySec .tcOff').click(); await until(p, () => document.querySelector('#saySec .tcSec')?.textContent === '영상 전체');
  assert.equal(await p.locator('#sayText').getAttribute('placeholder'), '영상 전체에 댓글'); await p.locator('#sayText').fill('넓은 화면 초 끈 댓글'); await p.locator('#say .yes').click(); await until(p, () => !document.getElementById('sayText').value);
  const w2 = await byBody('넓은 화면 초 끈 댓글'); assert.ok(w2); assert.equal(w2.body, '넓은 화면 초 끈 댓글'); assert.equal(w2.sec, null, '✕ 를 누른 댓글은 초가 없다');
  await p.locator('#saySec .tcSec').click(); await until(p, () => document.querySelector('#saySec .tcSec')?.textContent === '0:15'); await p.locator('#sayText').fill('넓은 화면 초 다시 켠 댓글'); await p.locator('#say .yes').click(); await until(p, () => !document.getElementById('sayText').value);
  const w3 = await byBody('넓은 화면 초 다시 켠 댓글'); assert.ok(w3); assert.equal(w3.body, '넓은 화면 초 다시 켠 댓글'); assert.equal(w3.sec, 15.5, '다시 누르면 지금 초로 돌아온다');
  // 목록에서 넓은 화면 새 댓글의 초 단추가 보인다
  await openPanel(p); await rowExact(p, '넓은 화면 초 다시 켠 댓글').locator('.spot').waitFor(); assert.equal(await rowExact(p, '넓은 화면 초 다시 켠 댓글').locator('.spot').textContent(), '0:15');
  // 답글: 넓은 화면에서도 초가 없다
  await rowExact(p, '넓은 화면 초 댓글').locator('.talkReplyOpen').click(); await p.locator('.talkReplyForm textarea').fill('넓은 화면 답글'); await p.locator('.talkReplyForm .yes').click(); await rowExact(p, '넓은 화면 답글').waitFor();
  assert.equal(await rowExact(p, '넓은 화면 답글').locator('.spot').count(), 0); const rep2 = await byBody('넓은 화면 답글'); assert.ok(rep2); assert.equal(rep2.parentId, w1.id); assert.equal(rep2.sec, null);
  // 이 트리 전체 댓글: 칩이 숨고 초가 없다
  await p.locator('#sayText').click(); await p.locator('#sayTo [data-to=tree]').click(); await until(p, () => TalkWide.aim === 'tree'); await until(p, () => document.getElementById('saySec').querySelector('.tcBox')?.hidden === true);
  await p.locator('#sayText').fill('넓은 화면 전체 댓글'); await p.locator('#say .yes').click(); await until(p, () => !document.getElementById('sayText').value);
  const whole2 = (await server.communityRepo.listComments({ productId: 'lovetree', shareId: share, viewerSubjectId: 'subject-a', limit: 100 })).find((r) => r.body === '넓은 화면 전체 댓글'); assert.ok(whole2); assert.equal(whole2.body, '넓은 화면 전체 댓글'); assert.equal(whole2.sec, null, '넓은 화면의 이 트리 전체 댓글도 초가 없다');
  assert.deepEqual([...ph.errors, ...dev.errors], []);
});

test('#3376 11판 트리 댓글 초 ③: 여섯 언어 · 폭 1366·390 에서 초 단추와 초 칩 글자가 빠지거나 열쇠 이름으로 남지 않는다', SKIP(300000), async (t) => {
  const { server, browser } = await start(t), share = 'share' + 'U'.repeat(20), wide = await device(browser, server.origin, { width: 1366 }), { p } = wide, key = await save(wide);
  await publish(server, wide, key, share);
  await momentComment(server, share, 'c-dec', M1, '소수 초 댓글', 15.5);
  await momentComment(server, share, 'c-legacy', M1, '0:12 옛 초 댓글', null);
  await server.communityRepo.createComment({ productId: 'lovetree', shareId: share, commentId: 'c-tree', subjectId: 'subject-a', clientKey: 'c-tree', body: '이 트리 전체 댓글', targetKind: 'tree' });
  const phone = await device(browser, server.origin, { width: 390 }), q = phone.p;
  for (const lang of LANGS5) {
    // 넓은 화면: 초 단추 · 이 트리 전체 이름 · 초 칩의 글과 이름
    await wide.go('/v51/tree?t=' + encodeURIComponent(key) + '&lang=' + lang);
    await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await p.evaluate(() => TreePage.play(TreePage.now.momentKey)); await until(p, () => TreePage.playing); await p.evaluate(() => TreePage.rest()); await until(p, () => !TreePage.playing);
    await openPanel(p); await rowExact(p, '소수 초 댓글').locator('.spot').waitFor();
    assert.equal(await rowExact(p, '소수 초 댓글').locator('.spot').textContent(), '0:15', lang + ' 넓은 화면 소수 초'); assert.equal(await rowExact(p, '옛 초 댓글').locator('.spot').textContent(), '0:12', lang + ' 넓은 화면 옛 초');
    await p.locator('#sidePanel [data-chip=all]').click(); await rowExact(p, '이 트리 전체 댓글').locator('.talkWhere').waitFor();
    const wholeText = await rowExact(p, '이 트리 전체 댓글').locator('.talkWhere').textContent(), expectWhole = await p.evaluate(() => T('thisTree')); assert.equal(wholeText, expectWhole); assert.notEqual(wholeText, 'thisTree', lang + ' 이 트리 전체 이름'); assert.equal(await rowExact(p, '이 트리 전체 댓글').locator('.spot').count(), 0, lang + ' 전체 댓글 초 없음');
    await p.locator('#sayText').click(); await p.locator('#sayTo [data-to=now]').click(); await p.locator('#saySec .tcBox').waitFor({ state: 'visible' }); await until(p, () => /^0:\d\d$/.test(document.querySelector('#saySec .tcSec')?.textContent || ''));
    const chip = { text: await p.locator('#saySec .tcSec').textContent(), at: await p.locator('#saySec .tcSec').getAttribute('aria-label'), off: await p.locator('#saySec .tcOff').getAttribute('aria-label') };
    assert.ok(/^0:\d\d$/.test(chip.text) && chip.text !== 'r12_secAll', lang + ' 넓은 화면 초 칩 글 ' + JSON.stringify(chip)); assert.ok(chip.at && !/r12_/.test(chip.at) && chip.at !== 'r12_secAt', lang + ' 넓은 화면 초 칩 이름 ' + JSON.stringify(chip)); assert.ok(chip.off && !/r12_/.test(chip.off), lang + ' ✕ 이름 ' + JSON.stringify(chip));
    if (lang !== 'ko') assert.equal(/[가-힣]/.test(chip.text + chip.at + chip.off), false, lang + ': 초 칩에 한글이 없다 ' + JSON.stringify(chip));
    await p.locator('#saySec .tcOff').click(); await until(p, () => document.querySelector('#saySec .tcSec')?.textContent === T('r12_secAll'));
    const allText = await p.locator('#saySec .tcSec').textContent(), allPh = await p.locator('#sayText').getAttribute('placeholder'), expectAll = await p.evaluate(() => T('r12_secAll')), expectPh = await p.evaluate(() => T('r12_secAllPh'));
    assert.equal(allText, expectAll, lang + ' 영상 전체 글'); assert.equal(allPh, expectPh, lang + ' 영상 전체 안내'); assert.notEqual(allText, 'r12_secAll'); assert.notEqual(allPh, 'r12_secAllPh');
    if (lang !== 'ko') assert.equal(/[가-힣]/.test(allText + allPh), false, lang + ': 영상 전체 글에 한글이 없다 ' + allText + ' / ' + allPh);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), lang + ' 1366 가로 넘침');
    // 휴대폰(390): 목록의 초 단추와 초 칩 이름
    await phone.go('/v51/tree?t=' + encodeURIComponent(key) + '&lang=' + lang);
    await until(q, () => typeof TreePage === 'object' && !!TreePage.tree && !!document.querySelector('#pkBar')?.getClientRects().length);
    await pocketPlay(q); await openTalkAll(q); await rowExact(q, '소수 초 댓글').locator('.spot').waitFor();
    assert.equal(await rowExact(q, '소수 초 댓글').locator('.spot').textContent(), '0:15', lang + ' 휴대폰 소수 초'); assert.equal(await rowExact(q, '옛 초 댓글').locator('.spot').textContent(), '0:12', lang + ' 휴대폰 옛 초');
    const phoneSec = await q.locator('#pkSec button').getAttribute('aria-label'); assert.ok(phoneSec && !/pt_noSec/.test(phoneSec), lang + ' 휴대폰 초 빼기 이름');
    if (lang !== 'ko') assert.equal(/[가-힣]/.test(phoneSec), false, lang + ': 휴대폰 초 빼기 이름에 한글이 없다 ' + phoneSec);
  }
  assert.deepEqual([...wide.errors, ...phone.errors], []);
});

test('#3376 11판 트리 댓글 초 ④: 넓은 화면 영상 아래 흐르는 댓글은 적힌 초에 나오고, 구간 밖 초 · 삭제된 댓글에서도 틀리지 않는다', SKIP(120000), async (t) => {
  const { server, browser } = await start(t), share = 'share' + 'V'.repeat(20), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const key = await dev.p.evaluate(async (ms) => (await account.save({ name: '흐르는 초 트리', skin: 'mind', moments: ms })).key, MOMENTS.map((m, i) => i ? m : { ...m, end: 13 }));
  await publish(server, dev, key, share);
  await momentComment(server, share, 'b-in', M1, '초에 맞춘 흐르는 댓글', 11.5);
  await momentComment(server, share, 'b-zero', M1, '0초 흐르는 댓글', 0);
  await momentComment(server, share, 'b-high', M2, '구간뒤 흐르는 댓글', 99);
  await momentComment(server, share, 'b-gone', M1, '삭제된 흐르는 댓글', 11.8); await server.communityRepo.deleteComment({ productId: 'lovetree', commentId: 'b-gone', subjectId: 'subject-a' });
  await open51(dev, key); await p.evaluate(() => TreePage.play(TreePage.now.momentKey)); await until(p, () => TreePage.playing);
  await p.waitForTimeout(800);
  const spans = () => p.evaluate(() => [...document.querySelectorAll('#band > span')].map((e) => e.textContent));
  assert.equal((await spans()).some((s) => s.includes('초에 맞춘 흐르는 댓글')), false, '적힌 초가 되기 전에는 흐르지 않는다');
  await p.evaluate(() => { const pl = window.__yt.players.filter((x) => !x.destroyed).at(-1); pl.seekTo(11.7); });
  await until(p, () => document.getElementById('band').textContent.includes('초에 맞춘 흐르는 댓글'));
  await p.waitForTimeout(700); assert.equal((await spans()).filter((s) => s.includes('초에 맞춘 흐르는 댓글')).length, 1, '초를 적은 댓글은 그 초에 한 번만 흐른다');
  await until(p, () => document.getElementById('band').textContent.includes('0초 흐르는 댓글'));
  assert.equal(await p.evaluate(() => document.getElementById('band').textContent.includes('삭제된 흐르는 댓글')), false, '삭제된 댓글은 흐르지 않는다');
  // 구간 밖 초(위)만 있는 다음 순간: 흘러야 할 때 그대로 흐른다(사라지지 않는다)
  await p.evaluate((m) => TreePage.show(m), M2); await until(p, () => TreePage.at === 1); await p.evaluate(() => TreePage.play(TreePage.now.momentKey)); await until(p, () => TreePage.playing);
  await until(p, () => document.getElementById('band').textContent.includes('구간뒤 흐르는 댓글'));
  assert.deepEqual(dev.errors, []);
});
