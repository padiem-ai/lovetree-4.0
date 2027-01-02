// #3376 12판: 캐릭터는 늘 움직입니다. 방(그림자 뿌리) 안의 그림도, 움직임 줄이기를 켜면 멈추고, 따로 정한 움직임은 그대로입니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, device, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
const SKIP = (timeout) => ({ skip: REQUIRE ? false : skip, timeout });
const up = async (dev) => { await dev.go('/v51/'); await dev.p.waitForFunction(() => document.documentElement.classList.contains('up'), null, { timeout: 20000 }); };

test('#3376 캐릭터 그림이 저절로 움직이고, 방 안에서도 움직이며, 움직임 줄이기면 멈추고, 따로 정한 움직임은 그대로다', SKIP(120000), async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await up(dev);
  // 그림자 뿌리 안까지 찾아 '보이는' 그림의 움직임 이름을 돌려준다. 못 찾으면 '없음'으로 알린다
  const anim = (kind) => p.evaluate((kind) => {
    const out = [];
    const walk = (r) => { for (const e of r.querySelectorAll('*')) { if (e.tagName === 'IMG' && (e.getAttribute('src') || '').includes('/lemon/' + kind) && e.getClientRects().length) out.push(e); if (e.shadowRoot) walk(e.shadowRoot); } };
    walk(document);
    return out.length ? getComputedStyle(out[0]).animationName : '없음';
  }, kind);
  // 이 기기의 기본은 '움직임 줄이기'라 먼저 켜 둔다
  await p.waitForFunction(() => !!window.ALIVE, null, { timeout: 20000 });      // alive.js 는 화면이 뜨고 1.2초 뒤에 받는다
  await p.evaluate(() => window.Motion.set(false)); await p.waitForTimeout(200);
  // 1) 화면의 캐릭터 그림
  if (await anim('wave') === '없음') await p.evaluate(() => document.getElementById('aiGo')?.click());
  await p.waitForTimeout(400);
  const a1 = await anim('wave');
  assert.notEqual(a1, '없음', '화면에 보이는 캐릭터 그림이 있어야 한다');
  assert.notEqual(a1, 'none', '캐릭터 그림이 움직인다');
  assert.match(a1, /alv/, '움직임 이름: ' + a1);
  // 2) 방(그림자 뿌리) 안의 그림
  const a2 = await p.evaluate(() => {
    const host = document.createElement('div'); document.body.append(host);
    const r = host.attachShadow({ mode: 'open' });
    r.innerHTML = '<img src="/v5/lemon/heart.png" alt="">';
    return new Promise((ok) => setTimeout(() => { const i = r.querySelector('img'); ok(getComputedStyle(i).animationName); }, 60));
  });
  assert.match(String(a2), /alv/, '방 안의 그림도 움직인다: ' + a2);
  // 3) 움직임 줄이기를 켜면 멈춘다
  await p.evaluate(() => window.Motion.set(true));
  await p.waitForTimeout(300);
  const a3 = await anim('wave');
  assert.equal(a3, 'none', '움직임 줄이기를 켜면 멈춘다: ' + a3);
  await p.evaluate(() => window.Motion.set(false));
  await p.waitForTimeout(200);
  assert.match(String(await anim('wave')), /alv/, '다시 켜면 움직인다');
  // 4) 따로 정한 움직임은 그대로다: 캐릭터가 자기 움직임을 가진 그림 하나를 만들어 확인한다
  const a4 = await p.evaluate(() => {
    const st = document.createElement('style');
    st.textContent = '.c4own img{animation:wtHop 2.6s ease-in-out infinite}@keyframes wtHop{0%,100%{translate:0 0}50%{translate:0 -4px}}';
    document.head.append(st);
    const w = document.createElement('span'); w.className = 'c4own';
    w.innerHTML = '<img src="/v5/lemon/wave.png" alt="">';
    document.body.append(w);
    const i = w.querySelector('img');
    return new Promise((ok) => setTimeout(() => ok(getComputedStyle(i).animationName), 60));
  });
  assert.equal(a4, 'wtHop', '따로 정한 움직임이 먼저다: ' + a4);
  assert.deepEqual(dev.errors, []);
});
