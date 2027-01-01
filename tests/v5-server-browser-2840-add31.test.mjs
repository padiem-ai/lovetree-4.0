// 창4 담기 보충(11판 맞춤): 재생목록 창의 방법 세 줄과 비공개 안내(핑크 아님·11판 글로),
// 담기 주소 칸의 여러 주소·잘못된 글 처리(까닭을 말한다), 그리고 유튜브·틱톡 담기 → 트리 → 새로 고침 유지.
// 진짜 유튜브·틱톡은 부르지 않는다: 재생기와 영상 정보는 가짜가 답한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, VIDEO, device, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';
import { TT, installTikTokFake } from './helpers/tiktok-fake-791.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 창4 보충 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 창4 보충 화면 시험을 건너뜀'; }
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
const OPT = { skip: REQUIRE ? false : skip, timeout: 150000 };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const THUMB = 'https://p16-sign.tiktokcdn-us.com/';

const start = async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
};
const up = (p) => p.waitForFunction(() => document.documentElement.classList.contains('up') && !!Store.nick, null, { timeout: 20000 });
const openAdd = async (p) => { await p.evaluate(() => Composer.open()); await p.waitForSelector('#composer:not([hidden])', { timeout: 15000 }); };
const failList = (p) => p.route('**/api/youtube/playlist**', (r) => r.fulfill({ status: 404, json: { error: { code: 'youtube_playlist', details: { reason: 'not_found' } } } }));

const HOW11 = [
  '유튜브에서 재생목록을 틀고, 맨 위 주소를 통째로 복사해 (주소에 list= 가 들어 있어)',
  '영상 아래 [공유]의 주소는 영상 하나만 가져와',
  '한 번에 하나씩 가져와. 다 가져오면 다음 것을 붙여 줘'
];

test('add31 재생목록 창의 방법 세 줄이 11판과 같고 비공개 안내 상자가 그대로 보인다', OPT, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev;
    await dev.go('/v51/'); await up(p); await p.evaluate(() => LT.light('light'));
    await openAdd(p);
    await p.evaluate(() => document.getElementById('listGo').click());
    await p.locator('#playlistImport[open] #pliUrl').waitFor({ timeout: 15000 });
    const got = await p.evaluate(() => ({
      how: [...document.querySelectorAll('#playlistImport .mkHow li')].map((li) => li.textContent),
      lock: document.querySelector('#playlistImport .mkLock')?.innerText.replace(/\s+/g, ' ').trim() || '',
      lockBg: document.querySelector('#playlistImport .mkLock') ? getComputedStyle(document.querySelector('#playlistImport .mkLock')).backgroundColor : ''
    }));
    assert.deepEqual(got.how, HOW11, width + ': 방법 세 줄이 11판 글 그대로');
    assert.match(got.lock, /비공개 목록은 가져올 수 없어/, width + ': 비공개 안내 상자');
    assert.equal(got.lockBg, 'rgb(255, 227, 218)', width + ': 상자는 11판의 연분홍 바탕');
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
});

test('add31 비공개 재생목록을 넣으면 11판 안내가 핑크가 아닌 글자색으로 나오고 상자는 남는다', OPT, async (t) => {
  const { server, browser } = await start(t);
  for (const theme of ['light', 'dark']) {
    const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
    await dev.go('/v51/'); await up(p);
    await p.evaluate((th) => LT.light(th), theme);
    await failList(p);
    await openAdd(p);
    await p.locator('#address').fill('https://www.youtube.com/playlist?list=PL1234567890abcdef');
    await p.waitForFunction(() => PlaylistImport.state().view === 'fail', null, { timeout: 15000 });
    const got = await p.evaluate(() => {
      const d = document.getElementById('playlistImport'), line = d.querySelector('.pliSteps .crLine.no');
      const dialogColor = getComputedStyle(d).color, warn = getComputedStyle(document.getElementById('videoError')).color;
      const lock = d.querySelector('.mkLock');
      return {
        text: line ? line.textContent : '',
        color: line ? getComputedStyle(line).color : '',
        dialogColor, warn, opacity: line ? getComputedStyle(line).opacity : '',
        lockVisible: !!lock && lock.getClientRects().length > 0,
        lockTitle: lock ? lock.querySelector('b')?.textContent || '' : ''
      };
    });
    assert.match(got.text, /비공개 목록이라 못 가져왔어\. 유튜브에서 ‘일부 공개’로 바꾸고 다시 붙여 줘/, theme + ': 11판 비공개 안내 글');
    assert.equal(got.color, got.dialogColor, theme + ': 안내는 글자색(잉크)이다');
    assert.notEqual(got.color, got.warn, theme + ': 핑크(--warn)가 아니다');
    assert.equal(got.opacity, '0.62', theme + ': 11판처럼 옅은 한 줄');
    assert.equal(got.lockVisible, true, theme + ': 비공개 안내 상자는 그대로');
    assert.equal(got.lockTitle, '비공개 목록은 가져올 수 없어', theme + ': 상자 제목');
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
});

test('add31 담기 주소 칸: 여러 주소, 잘못된 글, 다른 사이트 주소는 모두 까닭을 말하고 칸에 표시한다', OPT, async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await dev.go('/v51/'); await up(p); await openAdd(p);
  const state = () => p.evaluate(() => {
    const err = document.getElementById('videoError'), a = document.getElementById('address');
    return { why: err.checkVisibility() ? document.getElementById('videoWhy').textContent : '', invalid: a.getAttribute('aria-invalid') === 'true' };
  });
  await p.locator('#address').press('Enter');
  { const s = await state(); assert.match(s.why, /유튜브와 틱톡 영상을 담을 수 있어요/, '빈 칸에서 Enter: 까닭을 말한다'); }
  // 12판과 같게: 유튜브 · 틱톡 주소가 아닌 것은 "담을 수 있어요 … 준비하고 있어요"라고 말한다
  await p.locator('#address').fill('https://youtu.be/' + VIDEO + '\nhttps://youtu.be/abcdefghijk'); await p.locator('#address').press('Enter');
  { const s = await state(); assert.match(s.why, /유튜브나 틱톡 영상 주소가 아니에요/, '여러 주소: 까닭을 말한다'); assert.equal(s.invalid, true); }
  // 주소가 아닌 글: 같다
  await p.locator('#address').fill('not a valid video URL'); await p.locator('#address').press('Enter');
  { const s = await state(); assert.match(s.why, /유튜브와 틱톡 영상을 담을 수 있어요/, '잘못된 글: 까닭을 말한다'); assert.equal(s.invalid, true); }
  // 다른 사이트 주소 하나: 같다
  await p.locator('#address').fill('https://example.com/abc'); await p.locator('#address').press('Enter');
  const s = await state();
  assert.match(s.why, /유튜브와 틱톡 영상을 담을 수 있어요/, '다른 사이트 주소는 까닭을 말한다');
  assert.equal(s.invalid, true);
  // 맞는 주소로 바꾸면 안내가 사라진다
  await p.locator('#address').fill('https://youtu.be/' + VIDEO);
  await p.waitForFunction(() => !document.getElementById('tap').disabled, null, { timeout: 15000 });
  assert.equal((await state()).why, '', '맞는 주소: 안내 사라짐');
  assert.deepEqual(dev.errors, []);
});

test('add31 유튜브·틱톡으로 담고 트리에서 보고 새로 고침해도 남는다', OPT, async (t) => {
  const { server, browser } = await start(t);
  for (const kind of ['youtube', 'tiktok']) {
    const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
    if (kind === 'tiktok') {
      await installTikTokFake(dev.ctx, PNG);
      await dev.ctx.route('**/api/tiktok/oembed?**', (r) => {
        const url = new URL(r.request().url()).searchParams.get('url');
        const id = /video\/(\d{19})/.exec(url)?.[1] || TT(1);
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ videoId: id, title: '틱톡 무대 1', authorName: 'artist', thumbnailUrl: THUMB + id + '.jpg', canonicalUrl: 'https://www.tiktok.com/@artist/video/' + id }) });
      });
    }
    await dev.go('/v51/'); await up(p); await openAdd(p);
    const url = kind === 'youtube' ? 'https://youtu.be/' + VIDEO : 'https://www.tiktok.com/@artist/video/' + TT(1);
    await p.locator('#address').fill(url);
    await p.waitForFunction(() => !document.getElementById('whole').disabled, null, { timeout: 20000 });
    await p.locator('#whole').click();
    await p.waitForFunction(() => (Store.trees || []).some((tr) => (tr.moments || []).length >= 1), null, { timeout: 20000 });
    await p.waitForTimeout(400);
    const before = await p.evaluate(() => { const tr = Store.trees.reduce((a, b) => (b.moments || []).length > (a.moments || []).length ? b : a, { moments: [] }); return { key: tr.key, n: (tr.moments || []).length }; });
    const key = before.key;
    await p.locator('#close').click();
    await dev.go('/v51/tree?t=' + encodeURIComponent(key));
    await p.waitForFunction((n) => typeof TreePage === 'object' && !!TreePage.tree && (TreePage.tree.moments || []).length >= n, before.n, { timeout: 20000 });
    const shown = await p.locator('#composer').evaluate((e) => e.hidden);
    assert.equal(shown, true, kind + ': 담기 창이 닫히고 트리가 보인다');
    const beforeReload = await p.evaluate(() => TreePage.tree.moments.map((m) => m.id));
    assert.ok(beforeReload.length >= 1, kind + ': 트리에 담은 순간이 보인다 ' + JSON.stringify(beforeReload));
    if (kind === 'youtube') assert.ok(beforeReload.includes(VIDEO), 'youtube: 담은 영상 번호 ' + JSON.stringify(beforeReload));
    await p.reload({ waitUntil: 'load' });
    await p.waitForFunction((n) => typeof TreePage === 'object' && !!TreePage.tree && (TreePage.tree.moments || []).length >= n && document.documentElement.classList.contains('up'), beforeReload.length, { timeout: 20000 });
    const after = await p.evaluate(() => TreePage.tree.moments.map((m) => m.id));
    assert.deepEqual(after, beforeReload, kind + ': 새로 고침 뒤에도 담은 순간이 그대로 남는다');
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
});
