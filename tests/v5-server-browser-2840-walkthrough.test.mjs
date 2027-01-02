// 내 메뉴에서 여는 도움말과 사용법, 덕질친구의 첫 안내. 메뉴 시험과 나눠 같은 검사를 따로 돌린다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ROOT, startV5Server, SITE, REQUIRE, page, device, saveTree, auditHitOwners, LANGS5, noThaiFont, Down } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';
import { press51 } from './helpers/v5-server-2840-tree.mjs';
import { turnTo, setAt } from './helpers/v51-mine.mjs';
Down.show = true;      // 이 파일은 화면에서 내린 단추의 기능을 본다(코드는 그대로 있다)

const OPT = { skip: REQUIRE ? false : skip, timeout: 120000 };
async function start(t) {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
}
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 15000 });
const up = (p) => until(p, () => typeof Store === 'object' && document.documentElement.classList.contains('up'));
const go = async (dev, path = '/v51/') => { await dev.go(path); await up(dev.p); };
const IN = { '구석에 덕질친구 두기': 'pal' };
// 공지 목록(29개)과 연결 대상은 제품 코드의 LIST 에서 읽는다(문구·제품 코드는 바꾸지 않는다)
const NOTICE_ROWS = (() => {
  const src = readFileSync(ROOT + 'public/v51/mymenu.js', 'utf8').split('LIST=[')[1].split('].map(')[0];
  return [...src.matchAll(/\['(\d{8}[a-z])','[^']+','[^']+','([^']*)'\]/g)].map((m) => ({ id: m[1], page: m[2] }));
})();
const NOTICE_IDS = NOTICE_ROWS.map((r) => r.id);
// 고정 대기 대신 실제로 선택된 장이 바뀌기를 기다린다(이동 실패·반복·건너뛰기를 그대로 잡는다)
const waitPage = (p, i) => p.waitForFunction((n) => {
  const b = document.querySelector('#mine .mnDots [aria-pressed=true]');
  return !!b && [...b.parentNode.children].indexOf(b) === n;
}, i, { timeout: 15000 });
const sw = async (p, name) => { await setAt(p, IN[name]); return turnTo(p, p.locator('#mine .mnSw', { hasText: name })); };
const isOn = async (p, name) => (await (await sw(p, name)).getAttribute('aria-pressed')) === 'true';
const DOTS = '.mnDots button';      // 장을 나타내는 점은 디자인 크기 그대로 둔다. 같은 일을 하는 44px 단추(‹ 앞으로 · 다음 ›)가 양옆에 있다

test('#3213 21 · 23 손님도 도움말 · 공지사항 · 사용법 · 약관과 정책을 보고, 문의는 있는 의견 창을 연다. 초안 글은 없다', OPT, async (t) => {
  const { server, browser } = await start(t), g = await page(browser, server.origin, { width: 390 }), { p } = g;
  await go(g); await p.evaluate(() => Mine.open('help'));
  assert.deepEqual(await p.locator('#mine .mnLi span').allTextContents(), ['눌러서 배우기', '사용법', '사용 설명서 한곳에서 보기', '공지사항', '문의', '약관과 정책']);
  await p.locator('#mine [data-to=notice]').click(); assert.equal(await p.locator('#mine h2').textContent(), '공지사항');
  // 공지사항은 장으로 나뉜다. 보이는 장의 글만 읽으면 순서를 알 수 없으므로, 실제 [다음]으로 끝까지 넘기며 모든 장의 줄을 모은다
  const rows = []; let turned = 0, ytPage = -1;
  for (;;) {
    const rowsHere = await p.locator('#mine .mnPg:not([hidden]) .mnRow').evaluateAll((l) => l.map((r) => [r.dataset.notice, r.querySelector('b').textContent.trim()]));
    rows.push(...rowsHere); if (ytPage < 0 && rowsHere.some(([, t]) => t.includes('유튜브 재생목록이'))) ytPage = turned;
    const next = p.locator('#mine .mnFoot .mnNext');
    if (!await next.count() || !await next.isVisible() || await next.evaluate((b) => b.style.visibility === 'hidden')) break;
    await next.click(); turned += 1; await waitPage(p, turned); assert.ok(turned < 40, '장 넘김이 끝난다');
  }
  assert.ok(turned > 0, '공지사항은 여러 장이고 실제로 넘긴다');
  assert.equal(rows.length, 29, '공지 29개가 모든 장에 있다'); assert.equal(new Set(rows.map(([id]) => id)).size, 29, '같은 공지가 두 장에 나오지 않는다');
  assert.deepEqual(rows.map(([id]) => id).sort(), [...NOTICE_IDS].sort(), '공지 29개가 누락·중복 없이 모두 있다');
  const told = rows.map(([, t]) => t).join('\n');
  assert.ok(told.indexOf('내 순간이 뮤비가 돼요') > 0 && told.indexOf('내 통계를 그림 한 장으로 자랑해요') > told.indexOf('내 순간이 뮤비가 돼요'), '뮤비와 통계 자랑의 소식이 디자인의 차례로 있다');
  assert.doesNotMatch(told, /초안|4\.1\.\d/, '초안 글과 4.1 의 소식은 없다');
  // [유튜브 재생목록이] 소식이 있는 장으로 되돌아가 그 줄을 실제로 누른다
  assert.ok(ytPage >= 0, '유튜브 재생목록이 소식을 찾았다');
  while (turned > ytPage) { await p.locator('#mine .mnFoot .mnPrev').click(); turned -= 1; await waitPage(p, turned); }
  const yt = p.locator('#mine button.mnRow', { hasText: '유튜브 재생목록이' }); await yt.waitFor({ state: 'visible' }); await yt.click(); assert.equal(await p.locator('#mine h2').textContent(), '사용법', '소식을 누르면 그 사용법으로');
  await p.locator('#mine .mnBack').click(); await p.locator('#mine [data-to=policy]').click();
  assert.deepEqual(await p.locator('#mine .mnLi span').allTextContents(), ['이용약관', '개인정보 처리방침', '문의']); assert.doesNotMatch(await p.locator('#mine').innerText(), /초안|14세|저작권/);
  await p.locator('#mine [data-ask]').click(); await p.locator('#myFeedback[open]').waitFor(); assert.equal(await p.evaluate(() => Mine.on), false);
  assert.deepEqual(g.errors, []);
});

// 아래 둘은 limo · view 파일에 있던 것을 그대로 옮겼다(파일마다 240초 한도).
test('#3213 친구 숨기고 다시 부르기: 전에 숨긴 사람은 그대로 숨겨져 있고, 설정의 스위치로 끄고 켜며, 처음의 말풍선은 한 번만 나온다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev, seen = () => p.evaluate(() => !!document.getElementById('limoBall').getClientRects().length), pal = '구석에 덕질친구 두기';
  await go(dev, '/v51/'); await p.evaluate(()=>{window.tipSaved=[...document.body.children].filter(e=>e.id!=='limo'&&!['SCRIPT','STYLE','LINK'].includes(e.tagName)).map(e=>[e,e.style.display]); for(const [e] of tipSaved)e.style.display='none'; const f=document.createElement('div');f.id='tipFree';f.style.cssText='position:fixed;inset:0;z-index:44;background:white';document.body.append(f);Limo51.settle()}); await p.locator('.tipOnce').waitFor({ timeout: 9000 }); assert.equal(await p.locator('.tipOnce').innerText(), '꾹 잡고 끌면 자리를 옮길 수 있어요.');
  await p.mouse.click(4, 400); assert.equal(await p.locator('.tipOnce').count(), 0, '누르면 사라진다'); await p.evaluate(()=>{document.getElementById('tipFree').remove();for(const [e,v] of tipSaved)e.style.display=v;Limo51.settle()});
  // 설정의 [AI 와 친구] 갈래에 있는 스위치
  assert.equal(await isOn(p, pal), true); assert.equal(await (await sw(p, pal)).evaluate((e) => e.previousElementSibling.textContent), '안내 리모네가 돌아다니게'); await (await sw(p, pal)).click(); await p.evaluate(() => Mine.shut()); await p.waitForTimeout(500); assert.equal(await seen(), false, '끄면 바로 숨는다');
  await go(dev, '/v51/space'); await p.waitForTimeout(5600); assert.equal(await seen(), false, '새로 열어도 꺼져 있다'); assert.equal(await p.locator('.tipOnce').count(), 0, '말풍선은 한 번만');
  assert.equal(await isOn(p, pal), false); await (await sw(p, pal)).click(); await p.evaluate(() => Mine.shut()); await p.waitForFunction(() => !!document.getElementById('limoBall').getClientRects().length, null, { timeout: 3000 });
  // 이 스위치가 생기기 전에 숨겨 둔 사람
  await p.evaluate(() => { localStorage.setItem('lt72.limoOut', '0'); localStorage.setItem('lt72.limoSpot', JSON.stringify({ left: true, y: 0.5 })); }); for (const path of ['/v51/', '/v51/moments']) { await go(dev, path); await p.waitForTimeout(700); assert.equal(await seen(), false, path); }
  assert.deepEqual(dev.errors, []);
});

test('#3063 v6.27 사용법: 모든 줄·놀이 열둘·모양 열다섯, 적힌 단추가 화면에 있다, 손님은 로그인 창, 자판, 여섯 말 × 360·390·1366 넘침 0·누름 44', { skip: REQUIRE ? false : skip, timeout: 300000 }, async (t) => {
  const server = await startV5Server({ root: SITE, people: [{ owner: { handle: 'karina' }, card: { shareId: 'abc', title: 'K' } }] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const me = await device(browser, server.origin, { width: 390 }), { p } = me, mine = p.locator('#mine'), shot = (n) => (process.env.LT_SHOT ? p.screenshot({ path: process.env.LT_SHOT + '/' + n + '.png' }) : null);
  p.on('console', (m) => { if (m.type() === 'error') me.errors.push(m.text() + ' ' + m.location().url); });
  const up = () => p.waitForFunction(() => typeof Store === 'object' && !!Store.nick && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  const open = async (...to) => { await p.locator('#meGo').click(); await mine.waitFor(); await p.evaluate(() => Promise.all(document.getElementById('mine').getAnimations().map((a) => a.finished))); for (const k of to) await (await turnTo(p, '[data-to=' + k + ']')).click(); }, press = async (row) => (await turnTo(p, row)).click();
  const audit = async (tag) => {
    const a = await p.evaluate(auditHitOwners, { within: '#mine', skip: DOTS });
    const over = await p.evaluate(() => { const d = document.getElementById('mine'), r = d.getBoundingClientRect(); return [document.documentElement.scrollWidth > innerWidth && 'doc', d.scrollWidth > d.clientWidth && 'box', (r.left < -0.5 || r.right > innerWidth + 0.5) && 'out', ...[...d.querySelectorAll('button,summary,li,p,b,small,span')].filter((e) => e.getClientRects().length && e.clientWidth && (e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > r.right + 0.5)).map((e) => 'cut ' + e.textContent.slice(0, 20)), /undefined|\bnull\b|NaN|\{[a-z]\}|pal_|use[A-Z]/.test(d.innerText) && 'text'].filter(Boolean); });
    assert.deepEqual([a.misses, a.small, a.overlaps, over], [[], [], [], []], tag);
  };
  // 화면에 보이는 단추 이름(그림자 뿌리 안까지)
  const labels = () => p.evaluate(() => { const out = []; const walk = (r) => { for (const e of r.querySelectorAll('*')) { if (e.shadowRoot) walk(e.shadowRoot); if (e.matches('button,a,h2,label') && e.getClientRects().length) out.push((e.textContent + ' ' + (e.ariaLabel || '') + ' ' + (e.title || '')).replace(/\s+/g, ' ')); } }; walk(document); return out; });
  const marks = (text) => [...text.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]);

  // 1) 글에 적은 단추가 실제 화면에 있다
  await me.go('/v51/?lab=1'); await up(); let seen = await labels();
  await open(); seen.push(...await labels()); await press('[data-to=set]'); seen.push(...await labels()); for (const k of ['open', 'play', 'pal', 'memo', 'news', 'safe', 'lang']) { await setAt(p, k); seen.push(...await p.locator('#mine :is(button,a)').allTextContents()); } await mine.locator('.mnX').click();
  await me.go('/v51/moments'); await up(); await p.locator('#mmChips .chips11 button').first().waitFor(); seen.push(...await labels());
  await me.go('/v51/lovees'); await up(); await p.locator('#loveesPage button', { hasText: '팔로우' }).first().waitFor(); seen.push(...await labels());
  const key = await saveTree(me, { memo: '첫 메모' }); await me.go('/v51/tree?t=' + key); await up(); await p.locator('#pkBar [data-k=shape]').waitFor(); seen.push(...await labels()); await press51(p, '#seeMenu'); await p.locator('#momentMenu').waitFor(); seen.push(...await labels()); await p.keyboard.press('Escape');      // 휴대폰은 보는 순서와 트리의 일이 ⋯ 안에 있다
  await p.locator('#treePage button', { hasText: /^공유$/ }).first().click(); await p.locator('#share[open]').waitFor(); seen.push(...await labels()); await p.keyboard.press('Escape');
  await me.go('/v51/?lab=1'); await up(); await p.locator('#menu [data-do=add]').click(); await p.locator('#bringAdd').waitFor(); seen.push(...await labels());
  await me.go('/v51/?lab=1'); await up(); await p.locator('#aiGo').click(); await p.locator('#askLog .hub').waitFor(); seen.push(...await labels()); seen.push(await p.evaluate(() => T('mk_make', { n: 3 }))); await p.locator('.hbCards button').first().click(); await p.locator('#askBox.deep').waitFor(); seen.push(...await labels()); await p.locator('#askClose').click();
  await open('help', 'use');
  const rows = await mine.evaluate((d) => [...d.querySelectorAll('details')].map((x) => ({ name: x.querySelector('b').textContent, open: x.open, lines: [...x.querySelectorAll('li')].map((l) => l.textContent) })));
  assert.deepEqual(rows.map((r) => r.name), ['순간 담기', '북마크 옮기기', '느낌과 속마음', '보는 순서와 전체 보기', '공유하기', '이야기책', 'AI에게 묻기', '신고와 차단', '말로 부탁해서 트리 만들기', '유튜브 재생목록 가져오기'], '디자인의 줄에서 아직 없는 둘을 뺀 열 줄'); assert.ok(rows.every((r) => !r.open), '처음에는 모두 접혀 있다');
  for (const r of rows) { assert.ok(r.lines.length > 0, r.name); for (const m of marks(r.lines.join())) if (m !== '북마크 내보내기') assert.ok(seen.some((s) => s.includes(m.replace('+ ', ''))), r.name + ': [' + m + '] 단추가 화면에 있다'); }
  assert.doesNotMatch(rows.map((r) => r.lines.join()).join(), /포인트|블로그|\[보내기\]|크게 보기/, '5.1 에 없는 것은 적지 않는다');
  for (let i = 0; i < rows.length; i++) { await press(mine.locator('summary').nth(i)); assert.deepEqual(await mine.evaluate((d) => [...d.querySelectorAll('details')].flatMap((x, n) => (x.open ? [n] : []))), [i], rows[i].name + ' 하나만 열린다'); await audit('사용법 ' + rows[i].name); }
  await press(mine.locator('summary').last()); assert.equal(await mine.locator('details[open]').count(), 0, '다시 누르면 접힌다'); await mine.evaluate((d) => { d.scrollTop = 0; }); await shot('390-use');

  // 2) 놀이: 열두 가지 이름과 한 줄, 누르면 창이 닫히고 그 놀이가 열린다
  await press('[data-to=usePlay]'); await audit('놀이 390'); await shot('390-plays');
  const plays = await mine.evaluate((d) => [...d.querySelectorAll('[data-play]')].map((b) => ({ id: b.dataset.play, name: b.querySelector('b').textContent, said: b.querySelector('small')?.textContent || '' })));
  assert.equal(plays.length, 12); for (const x of plays) assert.equal(!!x.name && !!x.said, x.id !== 'whothis', x.id);
  assert.deepEqual(await mine.locator('.mnG').allTextContents(), ['입덕 순간', '명장면', '웃참', '덕력 테스트', '다시 피어난 순간', '같이 하기'], '분류는 놀이 메뉴의 이름');
  await mine.locator('.mnBack').click(); assert.equal(await p.evaluate(() => document.activeElement.dataset.to), 'usePlay', '뒤로 가면 누른 줄로');
  for (const x of plays) {
    await me.go('/v51/?lab=1'); await up(); await open('help', 'use', 'usePlay'); await (await turnTo(p, '[data-play=' + x.id + ']')).focus(); await p.keyboard.press('Enter');
    await p.waitForFunction(() => !document.getElementById('mine').open && !!Arcade.on, null, { timeout: 10000 });
  }

  // 3) 모양: 디자인의 열다섯 가지가 한 번씩(재생목록 · 서른 칸은 모양 메뉴에만 있다), 하나만 열리고, 적힌 단추가 그 모양 화면에 있다
  await me.go('/v51/?lab=1'); await up(); await open('help', 'use', 'useShape');
  const shapes = await mine.evaluate((d) => [...d.querySelectorAll('[data-shape]')].map((b) => b.dataset.shape)), said = {};
  assert.deepEqual([...shapes].sort(), (await p.evaluate(() => Object.keys(SHAPES).filter((k) => k !== 'list' && k !== 'cells'))).sort(), '열다섯 모양이 한 번씩'); assert.equal(shapes.length, 15);
  for (const id of shapes) {
    await press('[data-shape=' + id + ']');
    const on = await mine.evaluate((d) => ({ on: [...d.querySelectorAll('[aria-expanded=true]')].map((b) => b.dataset.shape), text: [...d.querySelectorAll('.mnHows ol')].filter((o) => o.getClientRects().length).map((o) => o.innerText) }));
    assert.deepEqual(on.on, [id]); assert.equal(on.text.length, 1, id); said[id] = on.text[0]; await audit('모양 ' + id);
  }
  await (await turnTo(p, '[data-shape=' + shapes.at(-1) + ']')).focus(); await p.keyboard.press('Enter'); assert.equal(await mine.locator('[aria-expanded=true]').count(), 0, '다시 누르면 닫힌다');
  await p.keyboard.press('Escape'); assert.equal(await p.evaluate(() => document.getElementById('mine').open), false, 'Esc 로 닫힌다');
  await me.go('/v51/tree?t=' + key); await up();
  for (const id of shapes.filter((id) => marks(said[id]).length)) {
    await press51(p, '#seeShape'); await p.locator('#shapeMenu button', { hasText: await p.evaluate((id) => SHAPES[id].name, id) }).first().click(); await p.waitForFunction((id) => document.getElementById('treeShape').dataset.shape === id, id); await p.waitForTimeout(400);
    let on = await labels(); if (id === 'calendar') { await p.locator('#treeShape').getByRole('button', { name: /한 장 뜯기/ }).click(); await p.waitForTimeout(700); on.push(...await labels()); const month = p.locator('#treeShape').getByRole('button', { name: '날짜 달력' }); if (await month.isVisible()) { await month.click(); await p.waitForTimeout(500); on.push(...await labels()); } } if (id === 'book' && await p.locator('#treeShape button[aria-label="책 펼치기"]').count()) { await p.locator('#treeShape button[aria-label="책 펼치기"]').click(); await p.waitForTimeout(700); on.push(...await labels()); }
    for (const m of marks(said[id])) assert.ok(on.some((s) => s.includes(m)), id + ': [' + m + '] 단추가 화면에 있다');
  }

  // 4) 여섯 말 × 360·390·1366, 태국어는 글꼴이 없는 기기도
  const all = async (lang, tag) => {
    await me.go('/v51/?lang=' + lang); await up(); await open('help', 'use');
    for (const [width, height] of [[360, 640], [390, 844], [1366, 768]]) {
      await p.setViewportSize({ width, height }); await audit(tag + width + ' 사용법');
      await press('[data-to=usePlay]'); await audit(tag + width + ' 놀이'); await mine.locator('.mnBack').click();
      await press('[data-to=useShape]'); await press('[data-shape=board]'); await audit(tag + width + ' 모양');
      if (lang === 'ko' && width === 1366) await shot('1366-shapes');
      await mine.locator('.mnBack').click();
    }
  };
  for (const lang of LANGS5) await all(lang, lang + ' ');
  await noThaiFont(p); await all('th', '글꼴 없는 th ');
  assert.deepEqual(me.errors, [], '콘솔 오류 0'); await me.ctx.close();

  // 5) 손님이 얼굴 자리를 누르면 로그인 창
  for (const width of [390, 1366]) {
    const g = await page(browser, server.origin, { width }); await g.go('/v51/'); await g.p.waitForFunction(() => document.documentElement.classList.contains('up'));
    await g.p.evaluate(() => Mine.open()); await g.p.locator('#join[open]').waitFor(); assert.equal(await g.p.evaluate(() => document.getElementById('mine').open), false, width + ': 손님에게는 내 메뉴가 열리지 않는다');
    assert.deepEqual(g.errors, [], width + ': 손님 오류 0'); await g.ctx.close();
  }
});

for (const [label, to, file, leave] of [
  ['놀이', 'usePlay', /\/v51\/limone\/(?:_\w+\.)?door\.js$/, '뒤로 가기'],
  ['모양', 'useShape', /\/v5\/limone\/(?:_\w+\.)?shapes\.js$/, '닫기'],
]) {
  test(`#3135 회원 대문 사용법 · ${label}: 등록을 기다렸다가 채우고 ${leave} 뒤에는 돌아오지 않는다`, OPT, async t => {
    const { browser, server } = await start(t);
    for (const action of ['기다리기', leave]) {
      const { p, ctx, errors } = await device(browser, server.origin, { width: 390 });
      const gate = Promise.withResolvers(), mine = p.locator('#mine');
      const counts = () => mine.locator('[data-to=usePlay] em, [data-to=useShape] em').allTextContents();
      try {
        await p.route(file, async route => {
          await gate.promise;
          await route.continue();
        });
        await Promise.all([p.waitForRequest(file), p.goto(server.origin + '/v51/?lab=1', { waitUntil: 'commit' })]);
        await up(p);
        await p.locator('#meGo').click();
        await (await turnTo(p, '[data-to=help]')).click();
        await (await turnTo(p, '[data-to=use]')).click();
        const row = await turnTo(p, `[data-to=${to}]`);
        const before = await counts();
        await row.click();
        const waiting = await mine.locator('.mnNone:visible').allTextContents();
        if (action === '뒤로 가기') await mine.locator('.mnBack').click();
        if (action === '닫기') await mine.locator('.mnX').click();
        gate.resolve();
        await until(p, () => !!document.getElementById('door').shadowRoot.querySelector('#shapeGrid')?.shadowRoot);
        assert.deepEqual(errors, [], '등록 전에도 사용법을 누를 수 있다');
        const items = mine.locator(to === 'usePlay' ? '[data-play]' : '[data-shape]');
        if (action === '기다리기') {
          assert.deepEqual([before, waiting, await items.count()], [['불러오는 중…', '불러오는 중…'], ['불러오는 중…'], to === 'usePlay' ? 12 : 15], '등록 전에는 수와 목록 대신 준비 표시, 등록 뒤에는 전체 목록');
          assert.equal(await mine.locator('h2').innerText(), label);
          assert.equal(await mine.locator('.mnNone').count(), 0);
          if (to === 'usePlay') {
            assert.equal(await (await turnTo(p, '[data-play=laugh] b')).innerText(), '어디까지 버텨?');
          } else {
            const blossom = await turnTo(p, '[data-shape=blossom]');
            assert.equal(await blossom.innerText(), '벚꽃 나무');
            await blossom.click();
            assert.equal(await mine.locator('.mnHows ol:visible li').first().innerText(), '꽃 칸을 누르면 그 순간이 재생돼요');
          }
          await mine.locator('.mnBack').click();
        } else {
          assert.deepEqual(waiting, ['불러오는 중…']);
          assert.equal(await items.count(), 0, '떠난 목록은 뒤늦게 채우지 않는다');
        }
        if (action === '닫기') {
          assert.equal(await mine.isVisible(), false, '닫은 창을 다시 열지 않는다');
        } else {
          assert.equal(await mine.locator('h2').innerText(), '사용법');
          assert.equal(await p.evaluate(() => document.activeElement.dataset.to), to, '돌아온 줄에 초점을 둔다');
          assert.deepEqual(await counts(), ['12가지', '15가지']);
        }
        assert.deepEqual(errors, []);
      } finally {
        gate.resolve();
        await ctx.close();
      }
    }
  });
}
