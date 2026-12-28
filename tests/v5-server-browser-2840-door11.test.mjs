// #3376 디자인 11판(12-28)의 대문: 출처 안내, 끌어 보이는 친구, 음악, 새 예시, 두 눈, 놀이 끝말, 템플릿 시연. 재생기는 시험 가짜이고 바깥으로 나가지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, page, auditHitOwners } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

const OPT = { skip: REQUIRE ? false : skip, timeout: 170000 };
const start = async (t) => { const server = await startV5Server({ root: SITE }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); }); return { server, browser }; };
const until = (p, fn, arg, timeout = 20000) => p.waitForFunction(fn, arg, { timeout });
const open = async (browser, server, opt = {}, keep = {}) => {
  const g = await page(browser, server.origin, opt); await g.p.emulateMedia({ reducedMotion: 'no-preference' }); await g.ctx.addInitScript((keep) => { for (const k in keep) if (localStorage.getItem('lt72.' + k) === null) localStorage.setItem('lt72.' + k, keep[k]); }, keep);
  await g.go('/v51/'); await until(g.p, () => document.documentElement.classList.contains('up') && !!document.getElementById('door').shadowRoot?.querySelector('#shapeGrid')?.shadowRoot); return g;
};
const calmKeep = { 'door.pull': '1', 'door.tap': '1', 'door.logo': '1' };
// 그 칸을 화면에 맞춘다. 위의 칸이 늦게 차도 그 자리가 될 때까지
const at = (p, id) => until(p, (id) => { const d = document.getElementById('door'), e = d.shadowRoot.getElementById(id), y = e.getBoundingClientRect().top - d.getBoundingClientRect().top; if (Math.abs(y) < 3) { window.__at = (window.__at || 0) + 1; return window.__at > 6; } window.__at = 0; d.scrollTo({ top: d.scrollTop + y, behavior: 'instant' }); return false; }, id);
const inDoor = (p, s) => p.locator('#door ' + s);
// 누를 때까지는 소리를 못 낸다. 실제로 난 소리는 듣지 않고, 무엇을 틀었는지만 적는다
// 시험 도구가 값을 읽는 것도 브라우저는 누른 것으로 친다. 정말 누른 뒤에만 눌렀다고 답하게 한다
const ears = (ctx) => ctx.addInitScript(() => { let hit = false; addEventListener('pointerdown', () => { hit = true; }, true); Object.defineProperty(navigator, 'userActivation', { configurable: true, get: () => ({ hasBeenActive: hit, isActive: hit }) }); window.__songs = []; const S = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { window.__songs.push(+this.buffer.duration.toFixed(1)); return S.apply(this, a); }; });

test('#3376 대문: 영상의 출처를 세 곳에 적고, 붙여넣기의 첫 판은 정국이며, [사용법]이 열리고, 첫 화면은 음악과 시연 자료를 받지 않는다', OPT, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [1366, 390]) {
    const g = await open(browser, server, { width }, calmKeep), { p } = g; await p.waitForTimeout(600);
    assert.deepEqual(await p.evaluate(() => performance.getEntriesByType('resource').map((r) => new URL(r.name).pathname).filter((x) => /music\/|door-data|door-eyes|door-tour|door-plays|limone\/fall/.test(x))), [], '첫 화면이 받지 않는 것');
    const card = inDoor(p, '.credit9'); assert.match(await card.innerText(), /영상은 유튜브에 있는 그대로 틀어요\s+조회수와 광고 수익은 영상을 올린 유튜브 채널로 가요/); await card.click(); assert.equal(await card.getAttribute('aria-expanded'), 'true'); assert.match(await card.innerText(), /주인이 유튜브에서 영상을 내리면 여기서도 안 나와요/); await card.click(); assert.equal(await card.locator('p').count(), 0);
    await at(p, 'easy'); await until(p, () => document.getElementById('door').shadowRoot.querySelector('.ezCard')); assert.match(await inDoor(p, '.ezCard .frame').first().evaluate((e) => (e.style.backgroundImage || '') + (e.querySelector('img')?.src || '') + e.outerHTML), /w5XxXWJrARU/, '첫 판은 정국');
    assert.deepEqual((await inDoor(p, '.credit11 li').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ')), ['영상 유튜브에 있는 그대로. 내려받지도, 다시 올리지도 않아요', '조회수 영상을 올린 유튜브 채널에 쌓여요', '광고 수익 영상을 올린 유튜브 채널로 가요']);
    assert.match(await inDoor(p, '.credit10').innerText(), /공식 재생기로 그 자리에서 틀어요/); assert.deepEqual(await inDoor(p, '.foot9 > *').allInnerTexts(), ['사용법', '공지사항', '러브트리 4.1']);
    await until(p, () => { const d = document.getElementById('door'); d.scrollTop = d.scrollHeight; return d.shadowRoot.querySelector('[data-how]').checkVisibility(); }); await inDoor(p, '[data-how]').click(); await p.locator('#tutor').waitFor(); assert.deepEqual(g.errors, []); await g.ctx.close();
  }
  // 글이 한국어뿐이라 다른 말에는 없다
  const en = await page(browser, server.origin, { width: 390, lang: 'en' }); await en.go('/v51/?lang=en'); await until(en.p, () => !!document.getElementById('door').shadowRoot?.querySelector('#shapeGrid')?.shadowRoot); assert.equal(await inDoor(en.p, '.credit9,.credit10,.credit11,.tip9,[data-how],.bgm9').count(), 0); assert.deepEqual(en.errors, []);
});

test('#3376 대문의 친구: 뛰어가 사진을 끌어 보이고 제자리로 돌아오며, 고른 색은 그대로이고, 끌어 본 사람은 기억한다. 움직임 줄이기에서는 나오지 않는다', OPT, async (t) => {
  const { server, browser } = await start(t), g = await open(browser, server, { width: 1366 }), { p } = g;
  await until(p, () => /이거 끌면 움직여!/.test(document.getElementById('door').shadowRoot.querySelector('.pull9 > b')?.textContent || '')); assert.equal(await inDoor(p, '.sky figure.held').count(), 1, '사진 하나를 잡고 있다'); assert.equal(await inDoor(p, '#family .buddy').evaluateAll((l) => l.filter((b) => b.style.visibility === 'hidden').length), 1, '제자리는 비어 있다');
  await until(p, () => !!document.getElementById('door').shadowRoot.querySelector('.pull9 .fall9')); await until(p, () => /이제 나도 눌러 봐!/.test(document.getElementById('door').shadowRoot.querySelector('.pull9 > b')?.textContent || ''));
  // 로고의 색: 다른 친구의 색을 입혀 보이고 돌려놓는다
  const pin = await p.evaluate(() => [Brand.now, localStorage.getItem('lt72.brandPin')]); await until(p, (now) => document.documentElement.dataset.brand !== now, pin[0], 25000); await until(p, () => !document.getElementById('door').shadowRoot.querySelector('.pull9'), null, 25000); assert.deepEqual(await p.evaluate(() => [Brand.now, localStorage.getItem('lt72.brandPin')]), pin); assert.equal(await p.evaluate(() => document.documentElement.dataset.brand), pin[0]);
  assert.equal(await inDoor(p, '#family .buddy').evaluateAll((l) => l.filter((b) => b.style.visibility === 'hidden').length), 0, '모두 제자리');
  // 직접 끌면 기억한다
  const spot = await p.evaluate(() => { const r = document.getElementById('door').shadowRoot; for (const f of r.querySelectorAll('.sky figure')) { const b = f.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2; if (b.left > 20 && b.right < innerWidth - 20 && r.elementFromPoint(x, y)?.closest('figure') === f) return [x, y]; } return null; });
  assert.ok(spot, '끌 사진이 있다'); await p.mouse.move(...spot); await p.mouse.down(); await p.mouse.move(spot[0] + 60, spot[1] + 20, { steps: 5 }); await p.mouse.up(); assert.equal(await p.evaluate(() => localStorage.getItem('lt72.door.pull')), '1'); assert.equal(new URL(p.url()).pathname, '/v51/', '끌면 열리지 않는다'); assert.deepEqual(g.errors, []); await g.ctx.close();
  const c = await page(browser, server.origin, { width: 1366 }); await c.p.emulateMedia({ reducedMotion: 'reduce' }); await c.go('/v51/'); await until(c.p, () => !!document.getElementById('door').shadowRoot?.querySelector('#shapeGrid')?.shadowRoot); await c.p.waitForTimeout(3500); assert.equal(await inDoor(c.p, '.pull9').count(), 0); assert.deepEqual(c.errors, []);
});

test('#3376 대문의 음악: 누르기 전에는 받지 않고, 칸마다 다른 곡이며, 체험 세 칸에서는 물러나고, 끈 것을 기억하며, 단추가 재생기에 걸치지 않는다', OPT, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [1366, 390]) {
    const g = await page(browser, server.origin, { width }), { p } = g; await p.emulateMedia({ reducedMotion: 'no-preference' }); await ears(g.ctx); const got = []; p.on('request', (r) => { const m = /\/v51\/music\/([\w-]+)\.m4a/.exec(r.url()); if (m) got.push(m[1]); });
    await g.ctx.addInitScript((k) => { for (const x in k) localStorage.setItem('lt72.' + x, k[x]); }, calmKeep); await g.go('/v51/'); await until(p, () => !!document.getElementById('door').shadowRoot?.querySelector('.bgm9')); await p.waitForTimeout(700); assert.deepEqual(got, [], '누르기 전');
    const b = inDoor(p, '.bgm9'); assert.equal(await b.getAttribute('aria-label'), '음악 끄기'); await p.mouse.click(width / 2, width === 390 ? 60 : 120); await until(p, () => window.__songs.length === 1); assert.equal(got[0], 'hello');
    await at(p, 'chan'); await until(p, () => window.__songs.length === 2); assert.ok(got.includes('chan'));
    await at(p, 'vip'); await until(p, () => document.getElementById('door').shadowRoot.querySelector('.bgm9').hidden);
    // 템플릿의 시연 칸에 걸치면 단추가 비켜 준다
    await at(p, 'moment'); const near = () => p.evaluate(() => { const r = document.getElementById('door').shadowRoot, b = r.querySelector('.bgm9').getBoundingClientRect(), s = r.getElementById('tour').shadowRoot.querySelector('.tourStage').getBoundingClientRect(); return !!b.width && b.left < s.right && b.right > s.left && b.top < s.bottom && b.bottom > s.top; });
    for (const y of [60, 160, 260, 400]) { await p.evaluate((y) => { const d = document.getElementById('door'); d.scrollBy({ top: y, behavior: 'instant' }); }, y); await p.waitForTimeout(700); assert.equal(await near(), false, width + ' ' + y + ': 재생기에 걸치지 않는다'); }
    await p.evaluate(() => document.getElementById('door').scrollTo({ top: 0, behavior: 'instant' })); await b.waitFor(); const small = await p.evaluate(auditHitOwners, { within: '#door' }).catch(() => ({ small: [] })); assert.deepEqual(small.small?.filter?.((x) => /bgm9/.test(JSON.stringify(x))) || [], []);
    await b.click(); assert.equal(await b.getAttribute('aria-label'), '음악 켜기'); const n = await p.evaluate(() => window.__songs.length); await at(p, 'easy'); await p.waitForTimeout(900); assert.equal(await p.evaluate(() => window.__songs.length), n, '끄면 나지 않는다'); assert.equal(await p.evaluate(() => localStorage.getItem('lt72.bgm')), '0'); assert.deepEqual(g.errors, []); await g.ctx.close();
  }
});

test('#3376 대문의 체험: 이해하기는 두 눈을 나란히 틀고 지나가면 멈추며, 따라 하기는 링크부터 보이고, 넘기기와 소리 크기가 있다. 재생기는 200px 아래로 줄지 않고 위에 아무것도 없다', OPT, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [1366, 390]) {
    const g = await open(browser, server, { width }, { ...calmKeep, bgm: '0' }), { p } = g; await p.mouse.click(width / 2, width === 390 ? 60 : 120);
    await at(p, 'eye'); const reel = () => p.evaluate(() => { const s = document.getElementById('door').shadowRoot.getElementById('eyeShow').shadowRoot, on = s?.querySelector('.erSet.on'); if (!on) return null; return { n: on.querySelector('.erHead span').textContent, who: [...on.querySelectorAll('.erCell:not([hidden]) p')].map((x) => x.textContent), box: [...on.querySelectorAll('.erCell:not([hidden]) .erBox')].map((x) => { const r = x.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }) }; });
    await until(p, () => !!document.getElementById('door').shadowRoot.getElementById('eyeShow').shadowRoot?.querySelector('.erSet.on'), null, 30000); const one = await reel(); assert.deepEqual(one.who, width === 390 ? ['손흥민의 눈'] : ['손흥민의 눈', '막던 수비수의 눈']); assert.ok(one.box.every(([w, h]) => w >= 200 && h >= 200), JSON.stringify(one.box));
    const ctl = inDoor(p, '#eyeShow .tourCtl'); assert.equal(await ctl.locator('.tourEar').innerText(), '♪'); await ctl.locator('.tourVol').evaluate((e) => { e.value = '25'; e.dispatchEvent(new Event('input')); }); assert.equal(await p.evaluate(() => localStorage.getItem('lt72.tourVol')), '25');
    await ctl.getByRole('button', { name: '다음 것 보기' }).click(); await until(p, (n) => { const s = document.getElementById('door').shadowRoot.getElementById('eyeShow').shadowRoot.querySelector('.erSet.on .erHead span'); return s && s.textContent !== n; }, one.n, 30000);
    await at(p, 'follow'); await until(p, () => /링크 하나로/.test(document.getElementById('door').shadowRoot.getElementById('followShow').shadowRoot?.querySelector('.dnPre')?.innerText || '')); await until(p, () => { const s = document.getElementById('door').shadowRoot.getElementById('followShow').shadowRoot; return !s.querySelector('.dnPre') && s.querySelector('.dnSrc').getBoundingClientRect().height >= 200; });
    assert.equal(await p.evaluate(() => { const s = document.getElementById('door').shadowRoot.getElementById('eyeShow').shadowRoot; return !!s.querySelector('.eyeReel'); }), true, '지나간 칸의 재생기는 없애지 않고 멈춰 둔다');
    await at(p, 'vip'); const team = () => p.evaluate(() => { const f = document.getElementById('door').shadowRoot.getElementById('vipShow').shadowRoot?.querySelector('iframe.ext:not(.soon)'); return f && [new URL(f.src).searchParams.get('show'), new URL(f.src).searchParams.get('vol')]; });
    await until(p, () => !!document.getElementById('door').shadowRoot.getElementById('vipShow').shadowRoot?.querySelector('iframe.ext')); assert.deepEqual(await team(), ['에스파|Supernova', '25']); await inDoor(p, '#vipShow').getByRole('button', { name: '다음 것 보기' }).click(); await until(p, () => /세븐틴/.test(decodeURIComponent(document.getElementById('door').shadowRoot.getElementById('vipShow').shadowRoot.querySelector('iframe.ext:not(.soon)')?.src || '')));
    assert.deepEqual(g.errors, []); await g.ctx.close();
  }
});

test('#3376 대문의 놀이와 템플릿: 월드컵은 남녀를 이어 하고 끝마다 약을 올리며, 시연은 점수표와 발표 자료까지 열리고 이 기기의 기억을 바꾸지 않는다', OPT, async (t) => {
  const { server, browser } = await start(t), g = await open(browser, server, { width: 1366 }, { ...calmKeep, bgm: '0' }), { p } = g;
  await at(p, 'plays'); const stage = inDoor(p, '#playGrid .psStage'); await stage.waitFor(); await inDoor(p, '#playGrid .psTabs button').nth(1).click();
  await until(p, () => document.getElementById('door').shadowRoot.querySelectorAll('.psTalk').length === 2, null, 30000); const first = await stage.innerText(); await until(p, () => /만들기 ›/.test(document.getElementById('door').shadowRoot.querySelector('.psMake')?.textContent || '')); assert.match(first, /원빈|연준|현진|성한빈|결과 인정/);
  assert.match(await inDoor(p, '.psMore').innerText(), /맛보기야\. 로그인하면 결과가 내 트리에 남아/); await inDoor(p, '.psMore button').click(); await until(p, () => location.pathname === '/v51/play'); await g.go('/v51/'); await until(p, () => !!document.getElementById('door').shadowRoot?.querySelector('#shapeGrid')?.shadowRoot);
  const before = await p.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => !/brand|vis|seen/i.test(k)).sort()));
  await at(p, 'moment'); const tabs = inDoor(p, '#tour .tourTabs button'); await tabs.first().waitFor(); assert.deepEqual(await tabs.allInnerTexts(), ['그림책', 'LP', '달력', '밤 덩굴', '놀이', '내 점수표', '발표 자료', '회전 카드', '마인드맵', '감정길', '영상 벽', '서른 개']);
  const inner = (fn, ms = 40000) => until(p, new Function('return (' + ((src) => { const f = document.getElementById('door').shadowRoot.getElementById('tour').shadowRoot?.querySelector('iframe'); try { return new f.contentWindow.Function('return (' + src + ')()')(); } catch { return false; } }).toString() + ')(' + JSON.stringify(fn.toString()) + ')'), null, ms);
  await inner(() => document.documentElement.dataset.scene === 'book'); await tabs.nth(5).click(); await inner(() => /엔하이픈.{0,4}빠진 지/.test(document.querySelector('#journey[open]')?.innerText || '')); await inner(() => document.querySelectorAll('#tourFan canvas').length === 3);
  await tabs.nth(6).click(); await inner(() => !!document.querySelector('#pitchBox[open]') && !document.querySelector('#journey[open]')); await tabs.nth(0).click(); await inner(() => TreePage.tree?.name === '르세라핌 이야기책' && !document.querySelector('dialog[open]'));
  assert.equal(await p.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => !/brand|vis|seen/i.test(k)).sort())), before, '시연이 이 기기에 남기는 것은 없다'); assert.deepEqual(g.errors, []);
});
