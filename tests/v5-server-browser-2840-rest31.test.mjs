// 창4 작은 차이 셋(11판 맞춤): 이해하기 물음 창(입력 안내·답할 수 있는 추천 질문),
// 트리([+ 더 담기] 문구·댓글 얼굴 그림·재생바 메모 테이프 색), 담기 주소 칸의 다른 사이트 안내.
// 실제 AI·유튜브·틱톡은 부르지 않는다: 가짜 재생기와 시험 서버만 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, VIDEO, device, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';
import { opts as vipOpts, start as vipStart, visitor, until as vipUntil } from './helpers/v51-vip.mjs';
import { tapPlay } from './helpers/v5-server-2840-tree.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 창4 rest31 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 창4 rest31 화면 시험을 건너뜀'; }
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
const OPT = { skip: REQUIRE ? false : skip, timeout: 150000 };
const up = (p) => p.waitForFunction(() => document.documentElement.classList.contains('up') && !!Store.nick, null, { timeout: 20000 });

test('rest31 이해하기 물음 창: 입력 안내가 11판과 같고, 답할 수 있는 추천 질문을 누르면 밖에 묻지 않고 답한다', vipOpts(150000), async (t) => {
  const { browser, origin } = await vipStart(t);
  for (const [width, height, theme] of [[1366, 900, 'light'], [390, 844, 'light'], [1366, 900, 'dark']]) {
    const dev = await visitor(browser, origin, { as: 'subject-a', width, height }), { p, errors, ctx } = dev;
    await ctx.addInitScript((th) => { try { localStorage.setItem('lt72.theme', th); } catch {} }, theme);
    const net = []; p.on('request', (r) => net.push(r.url()));
    await p.goto(origin + '/v51/vip/?v=fSOr-Y0FS2k', { waitUntil: 'load' });
    await vipUntil(p, () => window.vip?.s.state === 'seat' && vip.s.ready && !vip.s.busy);
    await p.locator('#more').click(); await p.locator('#tWho').click();
    await vipUntil(p, () => { const l = [...document.querySelectorAll('#pWho .knSay')]; return l.length && !l.at(-1).classList.contains('wait') && l.at(-1).textContent && l.at(-1).parentElement.querySelector('.knS') && !!document.querySelector('#pWho .knAsk'); });
    const got = await p.evaluate(() => {
      const inp = document.querySelector('#pWho .knForm input');
      return { ph: inp.placeholder, aria: inp.getAttribute('aria-label'), chips: [...document.querySelectorAll('#pWho .knAsk button')].map((b) => b.textContent.trim()) };
    });
    const at = width + ' ' + theme + ': ';
    assert.equal(got.ph, '무엇이든 물어보세요', at + '입력 안내(11판)');
    assert.equal(got.aria, '무엇이든 물어보세요', at + '읽기 이름도 같은 안내');
    assert.ok(got.chips.includes('비슷한 거 더 있어?'), at + '답할 수 있는 추천 질문이 보인다 ' + JSON.stringify(got.chips));
    const before = net.length;
    await p.locator('#pWho .knAsk button', { hasText: '비슷한 거 더 있어?' }).click();
    await vipUntil(p, () => document.querySelectorAll('#pWho .knSay').length === 2 && !document.querySelectorAll('#pWho .knSay')[1].classList.contains('wait') && document.querySelectorAll('#pWho .knF a').length > 0);
    assert.match(await p.locator('#pWho .knSay').last().innerText(), /이어서 볼 만한 것이에요/, at + '우리 Know 가 답한다');
    assert.deepEqual(net.slice(before).filter((u) => /wikipedia|\/api\/(know|hooks|ai-assist)/.test(u)), [], at + 'AI·바깥으로 묻지 않는다');
    assert.deepEqual(errors, [], at + '오류 0');
    await ctx.close();
  }
});

test('rest31 트리: [+ 더 담기] 문구·댓글 얼굴 그림·재생바 메모 테이프 색이 11판과 같다', OPT, async (t) => {
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' } }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const SHARE = 'share' + 'R'.repeat(20);
  const a = await device(browser, server.origin, { width: 1366 }), p = a.p;
  await a.go('/v51/'); await up(p);
  const key = await p.evaluate(async () => {
    const got = await account.save({ name: '테이프 시험', skin: 'mind', moments: [{ momentKey: 'tstprb00001', id: 'dQw4w9WgXcQ', start: 0, hit: 2, end: 60, whole: false, out: false, note: '', memo: '첫 줄\n둘째 줄', ticks: [{ line: 0, t: 1 }, { line: 1, t: 3 }], shape: '', vertical: false, videoTitle: '시험 영상' }] });
    await Store.load(); return got.key;
  });
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId: SHARE });
  const rows = await server.shareRepo.list({ productId: 'lovetree', subjectId: 'subject-a', activeOnly: true }); server.communityRepo.seedShares(rows);
  // 댓글 얼굴 그림: 얼굴을 고른 b가 댓글을 단다
  const b = await device(browser, server.origin, { width: 1366, as: 'subject-b' }); await b.go('/v51/'); await up(b.p);
  assert.equal(await b.p.evaluate(async () => { try { await account.lemon('heart'); return 'ok'; } catch (e) { return String(e.message || e); } }), 'ok');
  await b.p.evaluate(async (s) => { await account.comment(s, 'tstprb00001', '얼굴 시험 댓글'); }, SHARE);
  await a.go('/v51/tree?t=' + encodeURIComponent(key));
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && !document.getElementById('treePage').hidden, null, { timeout: 20000 });
  await p.waitForTimeout(500);
  // 1) 문구
  assert.equal(await p.locator('#seeAdd').textContent(), '+ 더 담기', '트리 아래 단추는 11판 [+ 더 담기]');
  assert.deepEqual(await p.evaluate(() => [T('saveMore'), T('saveMore2')]), ['더 담기', '+ 더 담기'], '목록·모양의 더 담기 문구도 11판');
  // 2) 댓글 얼굴 그림
  await p.evaluate(() => document.getElementById('seeTalk')?.click()); await p.waitForTimeout(900);
  if (!(await p.locator('#sidePanel .wideTalks .face').count())) {
    await p.evaluate(() => document.querySelector('#see [data-strip=flow]')?.click()); await p.waitForTimeout(500);
    if (!(await p.locator('#sidePanel .wideTalks .face').count())) { await p.evaluate(() => document.querySelector('#see [data-strip=flow]')?.click()); await p.waitForTimeout(1200); }
  }
  const face = await p.evaluate(() => { const f = document.querySelector('#sidePanel .wideTalks .face'); return f ? { tag: f.tagName, src: f.getAttribute('src'), cls: f.className } : null; });
  assert.equal(face?.tag, 'IMG', '고른 얼굴은 그림으로 보인다 ' + JSON.stringify(face));
  assert.equal(face?.cls, 'face');
  assert.match(face?.src || '', /\/lemon\/heart\.png$/, '고른 얼굴(하트) 그림 ' + JSON.stringify(face));
  // 3) 재생바 메모 표시: 붙이기 보기에서 테이프와 같은 형광색 둘
  await p.locator('#see [data-strip=memo]').click(); await p.waitForTimeout(300);
  await p.locator('#letter [data-pick="shape:stick"]').click(); await p.waitForTimeout(300);
  await tapPlay(p); await p.waitForTimeout(700);
  await p.evaluate(() => { try { TreePage.seek(3.2); } catch {} }); await p.waitForTimeout(500);
  const dots = await p.evaluate(() => [...document.querySelectorAll('#segTrack .memoDot')].map((e) => { const c = getComputedStyle(e, '::before'); return { tc: e.style.getPropertyValue('--tc'), bg: c.backgroundColor, left: parseFloat(e.style.left) }; }));
  assert.equal(dots.length, 2, '메모 두 줄의 표시가 재생바에 있다 ' + JSON.stringify(dots));
  assert.deepEqual(dots.map((x) => x.bg), ['rgb(244, 255, 79)', 'rgb(255, 126, 182)'], '테이프 색(첫째 노랑·둘째 분홍)');
  assert.ok(dots[0].left < dots[1].left && dots[0].left > 1 && dots[0].left < 3, '메모 초 자리에 선다 ' + JSON.stringify(dots.map((x) => x.left)));
  assert.deepEqual(a.errors, [], '오류 0');
  // 390x844: 문구는 같고, 좁은 화면의 재생바는 tree.js(다른 창)라 여기서는 문구만 본다
  const m = await device(browser, server.origin, { width: 390 }); await m.go('/v51/'); await up(m.p);
  await m.p.goto(server.origin + '/v51/tree?t=' + encodeURIComponent(key), { waitUntil: 'load' });
  await m.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  assert.equal(await m.p.locator('#seeAdd').textContent(), '+ 더 담기', '390: 문구도 11판');
  await m.ctx.close();
});

test('rest31 담기 주소 칸: 다른 사이트 주소를 치면 11판의 안내가 뜨고, 여러 주소·잘못된 글 안내는 그대로다', OPT, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const [width, height, theme] of [[1366, 900, 'light'], [390, 844, 'light'], [1366, 900, 'dark'], [390, 844, 'dark']]) {
    const dev = await device(browser, server.origin, { width }); await dev.p.setViewportSize({ width, height });
    const p = dev.p, at = width + 'x' + height + ' ' + theme + ': ';
    await dev.ctx.addInitScript((th) => { try { localStorage.setItem('lt72.theme', th); } catch {} }, theme);
    await dev.go('/v51/'); await up(p);
    await p.evaluate(() => Composer.open()); await p.waitForSelector('#composer:not([hidden])');
    const state = () => p.evaluate(() => { const e = document.getElementById('videoError'), a = document.getElementById('address'); return { vis: e.checkVisibility(), why: document.getElementById('videoWhy').textContent, color: getComputedStyle(e).color, invalid: a.getAttribute('aria-invalid') }; });
    await p.locator('#address').fill('https://youtu.be/' + VIDEO); await p.locator('#address').press('Enter'); await p.waitForFunction(() => !!Composer.saving === false && !document.getElementById('videoError').checkVisibility(), null, { timeout: 12000 });
    await p.locator('#address').fill('https://www.instagram.com/p/xyz/'); await p.waitForTimeout(600);
    let s = await state();
    assert.deepEqual([s.vis, s.why], [true, '유튜브와 틱톡 영상을 담을 수 있어요. 인스타그램과 엑스는 준비하고 있어요'], at + '다른 사이트 안내(11판 site)');
    assert.equal(s.color, theme === 'dark' ? 'rgb(255, 171, 181)' : 'rgb(179, 38, 58)', at + '안내는 11판 경고색');
    assert.equal(s.invalid, 'true', at + '주소 칸 잘못된 표시');
    await p.locator('#address').press('Enter'); await p.waitForTimeout(300);
    s = await state(); assert.equal(s.why, '유튜브와 틱톡 영상을 담을 수 있어요. 인스타그램과 엑스는 준비하고 있어요', at + 'Enter 뒤에도 같은 안내');
    await p.locator('#address').fill('https://youtu.be/' + VIDEO + '\nhttps://youtu.be/abcdefghijk'); await p.locator('#address').press('Enter'); await p.waitForTimeout(300);
    s = await state(); assert.match(s.why, /유튜브나 틱톡 영상 주소가 아니에요/, at + '여러 주소 안내는 지금 그대로');
    await p.locator('#address').fill('not a valid video URL'); await p.locator('#address').press('Enter'); await p.waitForTimeout(300);
    s = await state(); assert.match(s.why, /유튜브와 틱톡 영상을 담을 수 있어요/, at + '잘못된 글도 같은 안내(12판)');
    assert.deepEqual(dev.errors, [], at + '오류 0');
    await dev.ctx.close();
  }
});
