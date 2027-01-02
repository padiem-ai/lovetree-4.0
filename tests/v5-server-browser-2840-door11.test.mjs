// #3376 디자인 11판(12-28)의 대문: 출처 안내, 끌어 보이는 친구, 음악, 새 예시, 두 눈, 놀이 끝말, 템플릿 시연. 재생기는 시험 가짜이고 바깥으로 나가지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, page, auditHitOwners } from './helpers/v5-server-2840.mjs';
import { watchFirst } from './helpers/v51-door.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

const OPT = { skip: REQUIRE ? false : skip, timeout: 170000 };
const start = async (t) => { const server = await startV5Server({ root: SITE }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); }); return { server, browser }; };
const until = (p, fn, arg, timeout = 20000) => p.waitForFunction(fn, arg, { timeout });
const open = async (browser, server, opt = {}, keep = {}, watch = false) => {
  const g = await page(browser, server.origin, opt); await g.p.emulateMedia({ reducedMotion: 'no-preference' }); await g.ctx.addInitScript((keep) => { for (const k in keep) if (localStorage.getItem('lt72.' + k) === null) localStorage.setItem('lt72.' + k, keep[k]); }, keep);
  if (watch) {
    await watchFirst(g.p);
    await ears(g.ctx); // 자동화 도구의 화면 조회와 실제 누름을 구분한다.
  }
  await g.go(opt.path || '/v51/'); await until(g.p, () => document.documentElement.classList.contains('up') && !!document.getElementById('door').shadowRoot?.querySelector('#shapeGrid')?.shadowRoot); return g;
};
const calmKeep = { 'door.pull': '1', 'door.tap': '1' };
// 그 칸을 화면에 맞춘다. 위의 칸이 늦게 차도 그 자리가 될 때까지
const at = (p, id) => until(p, (id) => { const d = document.getElementById('door'), e = d.shadowRoot.getElementById(id), y = e.getBoundingClientRect().top - d.getBoundingClientRect().top; if (Math.abs(y) < 3) { window.__at = (window.__at || 0) + 1; return window.__at > 6; } window.__at = 0; d.scrollTo({ top: d.scrollTop + y, behavior: 'instant' }); return false; }, id);
const inDoor = (p, s) => p.locator('#door ' + s);
// 누를 때까지는 소리를 못 낸다. 실제로 난 소리는 듣지 않고, 무엇을 틀었는지만 적는다
// 시험 도구가 값을 읽는 것도 브라우저는 누른 것으로 친다. 정말 누른 뒤에만 눌렀다고 답하게 한다
const ears = (ctx) => ctx.addInitScript(() => { let hit = false; addEventListener('pointerdown', () => { hit = true; }, true); Object.defineProperty(navigator, 'userActivation', { configurable: true, get: () => ({ hasBeenActive: hit, isActive: hit }) }); window.__songs = []; const S = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { window.__songs.push(+this.buffer.duration.toFixed(1)); return S.apply(this, a); }; });

test('#3376 대문: 영상의 출처를 세 곳에 적고, 붙여넣기의 첫 판은 정국이며, [사용법]이 열리고, 첫 화면은 음악과 시연 자료를 받지 않는다', OPT, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [1366, 390]) {
    const g = await open(browser, server, { width }, calmKeep, true), { p } = g; await p.waitForTimeout(600);
    // evaluate 자체가 사용자 동작으로 인정될 수 있어 누르기 전의 요청을 한 번에 뜬다.
    const { first, late } = await p.evaluate(() => {
      const rows = performance.getEntriesByType('resource');
      const names = list => list.map(r => new URL(r.name).pathname);
      return { first: names(rows.filter(r => r.startTime <= window.firstDoor.time)), late: names(rows) };
    });
    assert.deepEqual(first.filter(x => /music\/|door-data|door-eyes|door-tour|door-plays|limone\/fall/.test(x)), [], '첫 화면이 받지 않는 것');
    assert.deepEqual(late.filter(x => /music\/|door-eyes|limone\/fall/.test(x)), [], '기대값: 아홉 칸을 준비해도 음악과 영상은 받지 않는다');
    const card = inDoor(p, '.credit9'); assert.match(await card.innerText(), /영상은 유튜브에 있는 그대로 틀어요\s+조회수와 광고 수익은 영상을 올린 유튜브 채널로 가요/); await card.click(); assert.equal(await card.getAttribute('aria-expanded'), 'true'); assert.match(await card.innerText(), /주인이 유튜브에서 영상을 내리면 여기서도 안 나와요/); await card.click(); assert.equal(await card.locator('p').count(), 0);
    await at(p, 'easy'); await until(p, () => document.getElementById('door').shadowRoot.querySelector('.ezCard')); assert.match(await inDoor(p, '.ezCard .frame').first().evaluate((e) => (e.style.backgroundImage || '') + (e.querySelector('img')?.src || '') + e.outerHTML), /w5XxXWJrARU/, '첫 판은 정국');
    assert.deepEqual((await inDoor(p, '.credit11 li').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ')), ['영상 유튜브에 있는 그대로. 내려받지도, 다시 올리지도 않아요', '조회수 영상을 올린 유튜브 채널에 쌓여요', '광고 수익 영상을 올린 유튜브 채널로 가요']);
    assert.match(await inDoor(p, '.credit10').innerText(), /공식 재생기로 그 자리에서 틀어요/); assert.deepEqual(await inDoor(p, '.foot9 > *').allInnerTexts(), ['사용법', '사용 설명서', '공지사항', '러브트리 4.1']);
    await until(p, () => { const d = document.getElementById('door'); d.scrollTop = d.scrollHeight; return d.shadowRoot.querySelector('[data-how]').checkVisibility(); }); await inDoor(p, '[data-how]').click(); await p.locator('#learnPick[open]').waitFor(); const [docs] = await Promise.all([g.ctx.waitForEvent('page'), p.locator('#learnPick footer button', { hasText: '글로 읽을래요' }).click()]); await docs.locator('#dMain h1').waitFor(); assert.equal(new URL(docs.url()).pathname, '/v51/docs/'); await docs.close(); assert.deepEqual(g.errors, []); await g.ctx.close();
  }
  // 글이 한국어뿐이라 다른 말에는 없다
  const en = await page(browser, server.origin, { width: 390, lang: 'en' }); await en.go('/v51/?lang=en'); await until(en.p, () => !!document.getElementById('door').shadowRoot?.querySelector('#shapeGrid')?.shadowRoot); assert.equal(await inDoor(en.p, '.credit9,.credit10,.credit11,.tip9,[data-how],.bgm9').count(), 0); assert.deepEqual(en.errors, []);
});

test('#3376 대문의 친구: 뛰어가 사진을 끌어 보이고 제자리로 돌아오며, 고른 색은 그대로이고, 끌어 본 사람은 기억한다. 움직임 줄이기에서는 나오지 않는다', OPT, async (t) => {
  const { server, browser } = await start(t), g = await open(browser, server, { width: 1366 }), { p } = g;
  // 레미가 로고 색부터 알린다: 다른 친구의 색을 입혀 보이고 돌려놓는다
  const pin = await p.evaluate(() => [Brand.now, localStorage.getItem('lt72.brandPin')]), talk = () => document.getElementById('door').shadowRoot.querySelector('.pull9 > b')?.textContent || '', away = () => inDoor(p, '#family .buddy').evaluateAll((l) => l.filter((b) => b.style.visibility === 'hidden').map((b) => b.dataset.guide));
  await until(p, (f) => /여기 눌러 봐! 색이 바뀌어/.test(new Function('return (' + f + ')()')()), talk.toString()); assert.deepEqual(await away(), ['0'], '레미의 제자리가 비어 있다'); assert.equal(await inDoor(p, '.sky figure.held').count(), 0, '사진보다 로고가 먼저다');
  await until(p, (now) => document.documentElement.dataset.brand !== now, pin[0], 25000); await until(p, (f) => /싹 바뀌지\?/.test(new Function('return (' + f + ')()')()), talk.toString()); assert.deepEqual(await p.evaluate(() => [Brand.now, localStorage.getItem('lt72.brandPin'), document.documentElement.dataset.brand]), [...pin, pin[0]]);
  // 그다음 로지가 사진을 끌어 보인다(여상 사진이 화면에 있으면 그것을)
  await until(p, (f) => /이거 끌면 움직여!/.test(new Function('return (' + f + ')()')()), talk.toString(), 25000); assert.deepEqual(await away(), ['1'], '로지의 제자리가 비어 있다'); assert.equal(await inDoor(p, '.sky figure.held').count(), 1, '사진 하나를 잡고 있다');
  await until(p, () => !!document.getElementById('door').shadowRoot.querySelector('.pull9 .fall9')); await until(p, (f) => /이제 나도 눌러 봐!/.test(new Function('return (' + f + ')()')()), talk.toString()); await until(p, () => !document.getElementById('door').shadowRoot.querySelector('.pull9'), null, 25000);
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
  const { server, browser } = await start(t), g = await open(browser, server, { width: 1366, path: '/v51/?lab=1' }, { ...calmKeep, bgm: '0' }), { p } = g;
  await at(p, 'plays'); const stage = inDoor(p, '#playGrid .psStage'); await stage.waitFor(); await inDoor(p, '#playGrid .psTabs button').nth(1).click();
  await until(p, () => document.getElementById('door').shadowRoot.querySelectorAll('.psTalk').length === 2, null, 30000); const first = await stage.innerText(); await until(p, () => /만들기 ›/.test(document.getElementById('door').shadowRoot.querySelector('.psMake')?.textContent || '')); assert.match(first, /원빈|연준|현진|성한빈|결과 인정/);
  assert.match(await inDoor(p, '.psMore').innerText(), /맛보기야\. 로그인하면 결과가 내 트리에 남아/); await inDoor(p, '.psMore button').click(); await until(p, () => location.pathname === '/v51/play'); await g.go('/v51/?lab=1'); await until(p, () => !!document.getElementById('door').shadowRoot?.querySelector('#shapeGrid')?.shadowRoot);
  const before = await p.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => !/brand|vis|seen/i.test(k)).sort()));
  await at(p, 'moment'); const tabs = inDoor(p, '#tour .tourTabs button'); await tabs.first().waitFor(); assert.deepEqual(await tabs.allInnerTexts(), ['그림책', 'LP', '달력', '밤 덩굴', '놀이', '내 점수표', '발표 자료', '회전 카드', '마인드맵', '감정길', '영상 벽', '서른 개']);
  const inner = (fn, ms = 40000) => until(p, new Function('return (' + ((src) => { const f = document.getElementById('door').shadowRoot.getElementById('tour').shadowRoot?.querySelector('iframe'); try { return new f.contentWindow.Function('return (' + src + ')()')(); } catch { return false; } }).toString() + ')(' + JSON.stringify(fn.toString()) + ')'), null, ms);
  await inner(() => document.documentElement.dataset.scene === 'book'); await tabs.nth(5).click(); await inner(() => /엔하이픈.{0,4}빠진 지/.test(document.querySelector('#journey[open]')?.innerText || '')); await inner(() => document.querySelectorAll('#tourFan canvas').length === 3);
  await tabs.nth(6).click(); await inner(() => !!document.querySelector('#pitchBox[open]') && !document.querySelector('#journey[open]')); await tabs.nth(0).click(); await inner(() => TreePage.tree?.name === '르세라핌 이야기책' && !document.querySelector('dialog[open]'));
  assert.equal(await p.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => !/brand|vis|seen/i.test(k)).sort())), before, '시연이 이 기기에 남기는 것은 없다'); assert.deepEqual(g.errors, []);
});

test('#3376 대문의 놀이 여덟: 대사 맞히기와 뮤비 맞히기가 저마다의 화면으로 가고 돌아오면 그 칸이며, 다른 말에는 여섯이다. 칸이 넘치지 않는다', OPT, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [1366, 390]) {
    const g = await open(browser, server, { width, path: '/v51/?lab=1' }, { ...calmKeep, bgm: '0' }), { p } = g; await at(p, 'plays'); const tabs = inDoor(p, '#playGrid .psTabs button'); await tabs.nth(7).waitFor();
    assert.deepEqual(await tabs.allInnerTexts(), ['뭐야, 이 사람?', '취향 월드컵', '어디까지 버텨?', '영상 퀴즈', '추억 역주행', '러비톡', '이 말, 누가 했을까?', '뮤비 맞히기']);
    assert.deepEqual(await tabs.evaluateAll((l) => l.filter((b) => { const r = b.getBoundingClientRect(); return b.scrollWidth > b.clientWidth + 1 || r.left < 0 || r.right > innerWidth || r.height < 43.5; }).map((b) => b.textContent)), [], width + ' 단추');
    for (const [i, name, said, to] of [[6, '이 말, 누가 했을까?', /의 말이야/, '/v51/pal/'], [7, '뮤비 맞히기', /Supernova|봄날/, '/v51/guess/']]) {
      await at(p, 'plays'); await tabs.nth(i).click(); assert.equal(await inDoor(p, '#playGrid .psHead b').innerText(), name); await until(p, (s) => new RegExp(s).test(document.getElementById('door').shadowRoot.querySelector('.psStage')?.innerText || ''), said.source, 20000); assert.equal(await inDoor(p, '#playGrid iframe').count(), 0);
      const go = inDoor(p, '#playGrid .psGo button'); assert.equal(await go.nth(1).isVisible(), false, '내 걸로 만들기가 없는 놀이'); await go.first().click(); await p.waitForURL('**' + to + '*'); await p.locator('#out').click(); await p.waitForURL((u) => u.pathname === '/v51/'); await until(p, () => !!document.getElementById('door').shadowRoot?.querySelector('#playGrid .psTabs button')); await until(p, () => { const d = document.getElementById('door'), r = d.shadowRoot.getElementById('plays').getBoundingClientRect(); return r.top < innerHeight / 2 && r.bottom > innerHeight / 2; });
    }
    assert.deepEqual(g.errors, []); await g.ctx.close();
  }
  const en = await page(browser, server.origin, { width: 1366, lang: 'en' }); await en.go('/v51/?lang=en&lab=1'); await until(en.p, () => !!document.getElementById('door').shadowRoot?.querySelector('#shapeGrid')?.shadowRoot); await at(en.p, 'plays'); await inDoor(en.p, '#playGrid .psTabs button').first().waitFor(); assert.equal(await inDoor(en.p, '#playGrid .psTabs button').count(), 6); assert.deepEqual(en.errors, []);
});

test('#3376 대문의 템플릿 시연: 다음 장면의 영상을 미리 걸어 두었다가 그 재생기를 그대로 쓰고, 소리는 장면이 바뀌어도 꺼지지 않으며, 다가가기 예시에 투어스가 있다', OPT, async (t) => {
  const { server, browser } = await start(t), g = await open(browser, server, { width: 1366 }, { ...calmKeep, bgm: '0' }), { p } = g; await p.mouse.click(683, 120);
  await at(p, 'moment'); await inDoor(p, '#tour .tourTabs button').first().waitFor(); const f = () => p.frames().find((x) => /tour=1/.test(x.url()) && /\/v51\/tree/.test(x.url()));
  for (let i = 0; i < 200 && !f(); i += 1) await p.waitForTimeout(100); const inner = (fn, arg) => f().waitForFunction(fn, arg, { timeout: 40000 });
  await inner(() => document.documentElement.dataset.scene === 'book' && !!makePlayer.last?.playing()); const seen = await f().evaluate(() => window.__yt.players.length);
  // 지금 것이 나온 뒤에 다음 장면(LP)의 영상을 준비한다. 준비한 것은 돌지 않는다
  await inner(() => !!makePlayer.hot.id && makePlayer.hot.ready); const next = await f().evaluate(() => makePlayer.hot.id); assert.equal(await f().evaluate(() => window.__yt.players.filter((x) => !x.destroyed).at(-1).state === 1), false, '미리 건 것은 멈춰 있다');
  await inner(() => document.documentElement.dataset.scene === 'lp' && !!makePlayer.last?.playing()); assert.equal(await f().evaluate((id) => window.__yt.players.filter((x) => x.video === id && x.opts.videoId === id).length, next), 1, '새로 만들지 않고 준비한 재생기를 쓴다'); assert.ok(seen >= 1);
  assert.deepEqual([await p.evaluate(() => localStorage.getItem('lt72.tourSound')), await inDoor(p, '#tour .tourEar').getAttribute('aria-pressed')], [null, 'true'], '사람이 끄지 않았으면 소리는 켜진 채다');
  await at(p, 'vip'); await inDoor(p, '#vipShow').getByRole('button', { name: '앞의 것 보기' }).click(); await until(p, () => /투어스\|연애의 조건/.test(decodeURIComponent(document.getElementById('door').shadowRoot.getElementById('vipShow').shadowRoot?.querySelector('iframe.ext:not(.soon)')?.src || '')), null, 30000); assert.deepEqual(g.errors, []);
});

test('#3135 대문에서 트리 댓글과 매칭 안내를 미리 받지 않고 놀이판 모양을 함께 요청한다', OPT, async t => {
  const { server, browser } = await start(t);
  const { ctx, p, go, errors } = await page(browser, server.origin, { width: 390 });
  const unexpected = new Set();
  p.on('request', request => {
    const path = new URL(request.url()).pathname.replace(/\/_[0-9a-f]{8}\./g, '/');
    if (/^\/v41\/(?:community-comment-head|text-translation|first-tree-guide)\.mjs$/.test(path)) unexpected.add(path);
  });
  try {
    await ctx.addInitScript(() => {
      const get = window.fetch;
      const state = window.__firstSheets = { first: false, pending: false, together: false };
      window.fetch = function (url, ...args) {
        const path = String(url).replace(/\/_[0-9a-f]{8}\./g, '/');
        if (path.endsWith('/arcade-land.css')) {
          state.first = state.pending = true;
          return get.call(this, url, ...args).finally(() => { state.pending = false; });
        }
        if (path.endsWith('/arcade51.css')) state.together = state.pending;
        return get.call(this, url, ...args);
      };
    });
    await go('/v51/');
    await until(p, () => document.documentElement.classList.contains('up') && document.getElementById('door').shadowRoot?.querySelector('#shapeGrid'));
    const { first, together } = await p.evaluate(() => window.__firstSheets);
    assert.deepEqual({ first, together, unexpected: [...unexpected].sort() }, { first: true, together: true, unexpected: [] });
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test('#3135 언어만 지정한 대문은 등록 전에 열되 초대·방·로그인 복귀·다른 쿼리는 등록을 기다린다', OPT, async t => {
  const { browser, server } = await start(t);
  for (const [path, early, next] of [
    ['/v51/?lang=en', true], ['/v51/door?lang=ko', true],
    ['/v51/door?lang=ko&p=laugh-bts', false], ['/v51/room?lang=ko&k=missing', false],
    ['/v51/?lang=en&other=1', false], ['/v51/?lang=en', false, '/v51/space'],
  ]) await t.test(path + (next ? ' 로그인 복귀' : ''), async () => {
    const { ctx, p, errors } = await page(browser, server.origin, { width: 1366 });
    const gate = Promise.withResolvers(), engine = /\/limone\/(?:_\w+\.)?door\.js/;
    try {
      if (next) await p.addInitScript(path => sessionStorage.setItem('lt5.next', path), next);
      await p.route(engine, async r => { await gate.promise; await r.continue(); });
      const requested = p.waitForRequest(engine);
      await p.goto(server.origin + path, { waitUntil: 'commit' });
      await requested;
      assert.equal(await p.evaluate(() => document.documentElement.classList.contains('up')), early, '등록 요청 시점의 대문');
      if (early) {
        assert.ok(await inDoor(p, '#first button').isVisible());
        await p.locator('#menu [data-do=games]').click();
        await p.locator('#plBody [data-game=talk]').waitFor();
      }
      gate.resolve();
      await until(p, () => document.documentElement.classList.contains('up') && !!globalThis.Packs51);
      assert.equal(await p.evaluate(() => Lang.now), new URL(path, server.origin).searchParams.get('lang'));
      if (path.includes('&p=')) await p.locator('#arcade .pkHello').waitFor();
      assert.deepEqual(errors, []);
    } finally {
      gate.resolve();
      await ctx.close();
    }
  });
});

test('#3135 담기는 놀이보다 먼저 눌리고 늦은 담기 창이 한 번만 열린다', OPT, async t => {
  const { browser, server } = await start(t);
  for (const width of [390, 1366]) {
    const { ctx, p, errors } = await page(browser, server.origin, { width });
    const game = Promise.withResolvers(), loading = Promise.withResolvers();
    const compose = Promise.withResolvers(), requested = Promise.withResolvers();
    const styles = [];
    p.on('request', req => {
      const path = new URL(req.url()).pathname;
      if (/\/v51\/(?:_\w+\.)?compose\.css$/.test(path)) styles.push(path);
    });
    try {
      await p.route(/\/games\/laugh\/(?:_\w+\.)?index\.js/, async route => {
        loading.resolve();
        await game.promise;
        await route.continue();
      });
      await p.route(/\/(?:_\w+\.)?compose-view\.js/, async route => {
        requested.resolve();
        await compose.promise;
        await route.continue();
      });
      await p.goto(server.origin + '/v51/', { waitUntil: 'commit' });
      await loading.promise;
      const title = inDoor(p, '#hello h1'), save = inDoor(p, '#first button');
      assert.ok(await title.isVisible() && await save.isVisible(), '기대값: 놀이 파일을 요청하기 전에 제목과 담기가 보인다 ' + width);
      await p.evaluate(() => {
        const el = document.getElementById('composer');
        window.openCount = 0;
        new MutationObserver(changes => {
          for (const change of changes) if (change.oldValue !== null) window.openCount++;
        }).observe(el, { attributeFilter: ['hidden'], attributeOldValue: true });
      });
      await inDoor(p, '#first input').fill('보관할 메모');
      if (width === 390) { await save.tap(); await save.tap(); }
      else await save.dblclick();
      await requested.promise;
      assert.equal(styles.length, 1, '기대값: 담기 본문을 기다리지 않고 누를 때 꾸밈도 한 번 요청한다');
      compose.resolve();
      await p.locator('#composer:not([hidden]) #close').waitFor();
      assert.equal(await p.locator('#composer #address').inputValue(), '보관할 메모', '기대값: 두 번째 누름이 첫 입력을 비우지 않는다');
      game.resolve();
      await until(p, () => !!document.getElementById('door').shadowRoot.querySelector('#shapeGrid')?.shadowRoot);
      assert.equal(await p.evaluate(() => window.openCount), 1, '기대값: 담기 창은 한 번만 열린다');
      assert.deepEqual(errors, []);
    } finally {
      game.resolve();
      compose.resolve();
      await ctx.close();
    }
  }
});
test('#3135 내리지 않아도 시연 아홉 칸을 준비하고, 늦은 놀이 이동은 한 번만 한다', OPT, async t => {
  const { browser, server } = await start(t);
  for (const width of [390, 1366]) {
    const { ctx, p, errors } = await page(browser, server.origin, { width });
    const gate = Promise.withResolvers(), requested = Promise.withResolvers();
    try {
      await p.route(/\/limone\/(?:_\w+\.)?door\.js/, async route => {
        requested.resolve();
        await gate.promise;
        await route.continue();
      });
      await p.goto(server.origin + '/v51/', { waitUntil: 'commit' });
      await requested.promise;
      const before = await p.evaluate(() => history.length);
      if (width === 1366) {
        await p.locator('#menu [data-do=games]').dblclick();
        assert.equal(new URL(p.url()).pathname, '/v51/play', '기대값: 등록이 끝나기 전 이미 목록 화면이다');
        await p.locator('#plBody button:visible').first().waitFor();
      }
      gate.resolve();
      if (width === 390) {
        await until(p, () => {
          const root = document.getElementById('door').shadowRoot;
          return ['easyShow', 'chanShow', 'vipShow', 'eyeShow', 'followShow', 'cardShow', 'moveShow', 'tour', 'playGrid', 'shapeGrid'].every(id => {
            const box = root.getElementById(id);
            return box && !box.classList.contains('wait') && (box.childElementCount || box.shadowRoot?.childElementCount);
          });
        });
        assert.equal(await p.locator('#door').evaluate(el => el.scrollTop), 0, '기대값: 내리지 않아도 아래 칸이 준비된다');
        assert.equal(p.frames().length, 1, '기대값: 화면 밖 시연 재생기는 켜지지 않는다');
      } else {
        await p.waitForURL('**/v51/play');
        await p.locator('#plBody button:visible').first().waitFor();
        assert.equal(new URL(p.url()).pathname, '/v51/play');
        assert.equal(await p.evaluate(() => history.length), before + 1, '기대값: 놀이로 한 번만 이동한다');
      }
      assert.deepEqual(errors, []);
    } finally {
      gate.resolve();
      await ctx.close();
    }
  }
});

test('#3135 360에서 대문 맨 아래까지 내린 뒤 모양 칸이 붙어도 아래 줄이 남는다', OPT, async t => {
  const { browser, server } = await start(t);
  const { ctx, p, errors } = await page(browser, server.origin, { width: 360 });
  const gate = Promise.withResolvers();
  try {
    await p.setViewportSize({ width: 360, height: 900 });
    await p.route(/\/limone\/(?:_\w+\.)?door\.js/, async route => { await gate.promise; await route.continue(); });
    await p.goto(server.origin + '/v51/', { waitUntil: 'commit' });
    await inDoor(p, '#piles .pile').first().waitFor();
    const bottom = () => p.locator('#myDataFoot').evaluate(f => Math.round(f.getBoundingClientRect().bottom));
    await p.locator('#door').evaluate(d => { d.scrollTop = d.scrollHeight; });
    const before = await bottom();
    assert.ok(before > 0 && before <= 900);
    // 놀이 파일이 느려도 지금 내려온 칸에서 실제 그림을 볼 수 있어야 한다.
    await until(p, () => {
      const r = document.getElementById('door').shadowRoot.getElementById('shapeGrid')?.shadowRoot;
      return [...r?.querySelectorAll('.view.ready') || []].some(el => {
        const rect = el.getBoundingClientRect();
        return rect.top < innerHeight && rect.bottom > 0 && el.checkVisibility({ opacityProperty: true });
      });
    });
    assert.ok(Math.abs(await bottom() - before) <= 1, '기대값: 놀이 등록 전에도 맨 아래 줄이 보인다');
    gate.resolve();
    await until(p, () => !document.getElementById('door').classList.contains('filling'));
    await inDoor(p, '#shapeGrid .view.ready').first().waitFor();
    const after = await bottom();
    assert.ok(Math.abs(after - before) <= 1, '기대값: 아래 줄 끝이 같은 위치에 남는다 ' + before + ' → ' + after);
    assert.deepEqual(errors, []);
  } finally { gate.resolve(); await ctx.close(); }
});

test('#3135 미뤄 둔 파일을 받지 못해도 대문을 쓰거나 다시 열 수 있다', OPT, async t => {
  const { browser, server } = await start(t);
  const { ctx, p, errors } = await page(browser, server.origin, { width: 390 });
  try {
    await p.route(/\/limone\/(?:_\w+\.)?door\.js/, route => route.abort(), { times: 1 });
    await p.goto(server.origin + '/v51/');
    const retry = p.locator('#toast button');
    await retry.waitFor();
    assert.ok(await inDoor(p, '#first button').isVisible(), '기대값: 아래에서 실패해도 담기는 보인다');
    await Promise.all([p.waitForEvent('framenavigated', frame => frame === p.mainFrame()), retry.tap()]);
    await until(p, () => !!document.getElementById('door')?.shadowRoot?.querySelector('#shapeGrid')?.shadowRoot);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});
