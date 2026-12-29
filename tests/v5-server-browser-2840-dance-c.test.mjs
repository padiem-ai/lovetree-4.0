// 따라 하기(/v51/dance/) 화면: 꾸미기 · 속바지 · 옆 사람들 · 내 무대(#3404). 앞부분은 dance · dance-b 파일에 있다(한 파일이 CI 의 시간을 넘지 않게 나눴다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { SLOW, opts, until, start, visitor, ready, moves, still } from './helpers/v51-dance.mjs';

test('#3404 따라 하기: 꾸민 캐릭터를 저장하면 이 기기에 남아 다시 열어도 춘다. 치마 캐릭터는 속바지를 입고, 나이트클럽에서는 옆 사람들의 몸짓을 고른다', opts(180000), async (t) => {
  const { browser, origin } = await start(t), { p, errors, got, open } = await visitor(browser, origin); await open(); await ready(p);
  const worn = () => p.evaluate(() => { const l = []; dance.dolls[0].g.traverse((m) => { if (m.isMesh && /SKIN/.test(m.material.name) && !/FACE|EYE/.test(m.material.name)) { const s = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <map_fragment>' }; m.material.onBeforeCompile(s); l.push(s.uniforms.hip9?.value > .3 && /diffuseColor/.test(s.fragmentShader)); } }); return l; });
  for (const k of SLOW ? ['sky'] : ['sky', 'cloud', 'coco', 'ruby', 'cherry', 'cardi', 'neon', 'varsity']) { await p.evaluate((k) => dance.dress(1, k), k); await until(p, (k) => dance.dolls[0].kind === k && dance.dolls[0].ready !== false, k); const l = await worn(); assert.ok(l.length && l.every(Boolean), k + ': 속바지'); }
  await p.evaluate(() => dance.dress(1, 'sky')); await p.locator('#decoO').click(); assert.equal(await p.locator('#deco').isVisible(), true); assert.equal(await p.locator('#bottom').isVisible(), false);
  assert.deepEqual(await p.locator('#decoB .dp').evaluateAll((l) => l.map((e) => e.children.length)), [10, 10]); assert.equal(await p.locator('#decoB img').evaluateAll(async (l) => { await Promise.all(l.map((i) => i.decode())); return l.filter((i) => !i.naturalWidth).length; }), 0);
  await p.locator('#decoB .base').nth(1).click(); await p.locator('#decoB .style').nth(4).click(); await p.locator('#decoN').fill('봄이'); await p.locator('#decoS').click(); await until(p, () => /^my/.test(dance.kind) && document.getElementById('deco').hidden);
  assert.match(await p.locator('#say').innerText(), /^봄이 저장했어요/); const mine = await p.evaluate(() => JSON.parse(localStorage.getItem('lt72.dance.chars'))); assert.deepEqual(mine.map((c) => [c.name, c.look.base, c.look.style]), [['봄이', 'cloud', 'cherry']]); assert.match(mine[0].icon, /^data:image\//);
  await p.reload(); await ready(p); assert.equal(await p.evaluate(() => dance.kind), mine[0].id); await p.locator('#castO').click(); assert.match(await p.locator('#friends .kds').innerText(), /봄이/); await p.locator('#friends .fh button').click();
  assert.ok(!got.some((u) => u.includes('/crowd/')), '손님 그림은 그 무대에서 받는다'); if (SLOW) { assert.deepEqual(errors, []); return; } await p.evaluate(() => dance.dress(1, 'sky', 'night')); await p.locator('#stageO').click(); assert.match(await p.locator('#lampP').innerText(), /옆 사람들\s*막 춤추기\s*박수\s*손 뻗기\s*나랑 같이/);
  for (const n of ['박수', '손 뻗기', '나랑 같이']) { await p.locator('#lampP').getByText(n, { exact: true }).click(); await moves(p); assert.equal(await p.locator('#lampP').getByText(n, { exact: true }).getAttribute('aria-pressed'), 'true'); }
  assert.ok(got.some((u) => u.includes('/crowd/'))); assert.deepEqual(errors, []);
});

test('#3404 내 무대: 고른 노래만 받고, 관객을 부르고, 끝나면 앙코르를 고르며, 떠나면 소리가 모두 멈춘다. 움직임을 줄인 기기에서도 된다', opts(240000), async (t) => {
  const { browser, origin } = await start(t), songs = (got) => [...new Set(got)].filter((u) => /song/.test(u)).map((u) => u.split('/').at(-1));
  for (const [width, calm] of SLOW ? [[390, false]] : [[1366, false], [390, false], [390, true]]) {
    const phone = width === 390, { ctx, p, errors, out, got, open } = await visitor(browser, origin, { width, height: 844, before: () => { if (!localStorage.getItem('lt72.dance.room')) localStorage.setItem('lt72.dance.room', '"arena"'); } });
    if (calm) await p.emulateMedia({ reducedMotion: 'reduce' }); await open(); await ready(p); assert.ok(!got.some((u) => /song|crowd-/.test(u)), '누르기 전에는 소리를 받지 않는다');
    if (phone) { await p.touchscreen.tap(195, 200); await p.evaluate(() => document.querySelector('#tabs [data-t=lamp]').click()); } else await p.locator('#stageO').click(); await until(p, () => Cheer.on && Cheer.state === 'running');
    const tap = (n) => p.locator('#lampP').getByText(n, { exact: true }).click(); if (!await p.evaluate(() => NightBeat.on)) await tap('음악'); await until(p, () => NightBeat.on && NightBeat.tape); assert.deepEqual(songs(got), ['song2-a.data']); await tap('벅찬 곡'); await until(p, () => NightBeat.song === 2 && NightBeat.tape); assert.deepEqual(songs(got), ['song2-a.data', 'song2-c.data'], '고른 노래만 받는다');
    assert.equal(await p.locator('#lampP').getByText('조명 세기').count(), calm ? 0 : 1); const cut = await p.locator('#lampP :is(button,input)').evaluateAll((l) => l.filter((e) => { const r = e.getBoundingClientRect(), a = document.elementFromPoint(r.right - 4, r.y + r.height / 2); return r.left < 0 || r.right > innerWidth || a !== e; }).map((e) => e.textContent || e.className)); assert.deepEqual(cut, [], '잘리거나 덮인 단추');
    const at = Number(await p.locator('#lampP .mv9 input').inputValue()); await p.locator('#lampP .mv9 input').fill(String(at - 20)); assert.equal(await p.evaluate(() => localStorage.getItem('lt72.dance.beatV')), String(at - 20));
    await tap('내 무대 시작'); await until(p, () => document.getElementById('mic9')?.textContent === '소리 질러!'); await p.locator('#show9 .row9').waitFor(); assert.equal(await p.locator('#show9 .row9 button').allInnerTexts().then((l) => l.join()), '소리 질러,박수,다 같이 춰'); await moves(p);
    await p.locator('#show9').getByText('박수', { exact: true }).click(); await until(p, () => Cheer.clapping); await p.locator('#show9').getByText('다 같이 춰').click(); await until(p, () => dance.dolls.length === 7);
    if (!calm && !SLOW) { /* 무대 하나가 다 끝날 때까지 기다린다 */ await p.locator('#show9 strong').waitFor({ timeout: 80000 }); assert.equal(await p.locator('#show9 strong').innerText(), '고마워!'); assert.equal(await p.evaluate(() => NightBeat.on), false); await p.locator('#show9').getByText('앙코르', { exact: true }).click(); await p.locator('#show9').getByText('소리 질러').waitFor(); await moves(p); }
    await p.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))); await still(p); await until(p, () => !NightBeat.on && !Cheer.on && !Cheer.clapping && NightBeat.state === 'suspended' && Cheer.state === 'suspended'); assert.equal(await p.locator('#show9 button').count(), 0);
    await p.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))); await moves(p); assert.deepEqual(errors, []); assert.deepEqual(out, []); await ctx.close();
  }
});

test('#3376 따라 하기 390 과 눕힘(844×390): 펼친 메뉴 여섯을 눌러 고르고, 새로고침 뒤에도 남으며, 단추가 화면 밖이나 다른 것 아래에 있지 않다', opts(180000), async (t) => {
  const { browser, origin } = await start(t);
  for (const [width, height] of [[390, 844], [844, 390]]) {
    const { ctx, p, errors, out, open } = await visitor(browser, origin, { width, height, mobile: true });
    await open(); await ready(p);
    const press = (sel) => p.locator(sel).evaluate((e) => e.click());
    const text = (root, name) => p.locator(root).getByText(name, { exact: true });
    assert.equal(await p.evaluate(() => matchMedia('(max-width:759px),(max-height:500px) and (pointer:coarse)').matches), true, '폰 펼침 조건');
    assert.deepEqual(await p.locator('#tabs button').allInnerTexts(), ['자리', '춤', '배경', '조명', '캐릭터', '담기 · 저장']);
    // 보이는 단추가 화면 밖으로 나가거나 다른 것에 덮이지 않았는지 숫자로 센다. 스크롤 안에서 접힌 것은 스크롤할 수 있으므로 뺀다
    const cut = (roots = ['#bottom button', '#bottom input']) => p.evaluate((roots) => {
      const vis = (e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
      const name = (e) => e ? (e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.textContent ? '(' + e.textContent.trim().slice(0, 10) + ')' : '')) : '?';
      const canScroll = (e, axis) => { for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) { const s = getComputedStyle(a); if (/(auto|scroll)/.test(s['overflow' + axis]) && (axis === 'X' ? a.scrollWidth > a.clientWidth + 1 : a.scrollHeight > a.clientHeight + 1)) return true; } return false; };
      const bad = [];
      for (const e of [...new Set(roots.flatMap((r) => [...document.querySelectorAll(r)]))]) {
        if (!vis(e)) continue;
        const r = e.getBoundingClientRect();
        if (r.right <= 0 || r.left >= innerWidth || r.bottom <= 0 || r.top >= innerHeight) { if (!canScroll(e, 'X') && !canScroll(e, 'Y')) bad.push([name(e), '밖', Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]); continue; }
        let clipped = false; for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) { const s = getComputedStyle(a); if (/(auto|scroll|hidden)/.test(s.overflowX) || /(auto|scroll|hidden)/.test(s.overflowY)) { const ar = a.getBoundingClientRect(); if (r.left >= ar.right - 0.5 || r.right <= ar.left + 0.5 || r.top >= ar.bottom - 0.5 || r.bottom <= ar.top + 0.5) { clipped = true; break; } } }
        if (clipped) continue;
        if ((r.left < -0.5 || r.right > innerWidth + 0.5) && !canScroll(e, 'X')) bad.push([name(e), '가로밖', Math.round(r.left), Math.round(r.right)]);
        if ((r.top < -0.5 || r.bottom > innerHeight + 0.5) && !canScroll(e, 'Y')) bad.push([name(e), '세로밖', Math.round(r.top), Math.round(r.bottom)]);
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        if (cx >= 0 && cx <= innerWidth && cy > 0 && cy <= innerHeight) { const hit = document.elementFromPoint(cx, cy); if (!(hit === e || e.contains(hit) || hit.contains(e) || (hit && hit.closest('label') && hit.closest('label').contains(e)))) bad.push([name(e), '덮임', name(hit)]); }
      }
      return bad;
    }, roots);
    const quiet = () => p.evaluate(() => document.body.classList.contains('quiet9'));
    const tab = async (k) => { if (await quiet()) { await p.touchscreen.tap(width / 2, height / 2); await p.waitForTimeout(100); } await p.locator('#tabs [data-t=' + k + ']').evaluate((e) => e.click()); await p.waitForTimeout(60); };
    // 자리
    await tab('view'); assert.equal(await p.evaluate(() => document.body.dataset.sheet), 'view'); assert.deepEqual(await cut(), []);
    await press('#views [data-v=side]'); assert.equal(await p.evaluate(() => dance.view), 'side'); assert.equal(await p.locator('#views [data-v=side]').getAttribute('aria-pressed'), 'true');
    // 춤: 재생 막대와 사람 수 창이 한 화면에 들어온다
    await tab('dance'); assert.equal(await p.evaluate(() => document.body.dataset.sheet), 'dance'); assert.deepEqual(await cut(), []);
    await press('#slow'); await press('#flip'); assert.equal(await p.locator('#slow').getAttribute('aria-pressed'), 'true'); assert.equal(await p.locator('#flip').getAttribute('aria-pressed'), 'true');
    await press('#crew'); await p.waitForTimeout(60); assert.equal(await p.locator('#crewP').isVisible(), true); assert.deepEqual(await cut(), []); await press('#crew'); assert.equal(await p.locator('#crewP').isHidden(), true);
    // 배경: 좌우 화살표가 화면 안에 있고 배경 고르기가 가로로 넘치지 않는다
    await tab('stage'); assert.equal(await p.evaluate(() => document.body.dataset.sheet), 'stage'); assert.deepEqual(await cut(), []);
    assert.ok(await p.locator('#stageW').evaluate((e) => e.scrollWidth <= e.clientWidth + 1), '배경 칸이 가로로 넘치지 않는다');
    await p.locator('#stageP').evaluate((e) => { e.scrollLeft = 0; e.dispatchEvent(new Event('scroll')); }); await p.waitForTimeout(60);
    assert.equal(await p.locator('#stageR').isVisible(), true); assert.deepEqual(await cut(), []);
    await p.locator('#stageR').click(); await until(p, () => document.getElementById('stageP').scrollLeft > 0);
    await p.locator('#stageP').evaluate((e) => { e.scrollLeft = e.scrollWidth; e.dispatchEvent(new Event('scroll')); }); await p.waitForTimeout(60);
    assert.equal(await p.locator('#stageL').isVisible(), true); assert.deepEqual(await cut(), []);
    await p.locator('#stageP button').nth(12).evaluate((b) => b.click()); await until(p, () => dance.room === 'club'); assert.equal(await p.locator('#stageP button[aria-pressed=true]').innerText(), '클럽');
    // 조명: 클럽에서는 세기와 어둡기를 고를 수 있고 기기에 남는다
    await tab('lamp'); assert.equal(await p.evaluate(() => document.body.dataset.sheet), 'lamp'); assert.equal(await p.locator('#lampP').isVisible(), true); assert.deepEqual(await cut(), []);
    await text('#lampP', '잔잔하게').evaluate((e) => e.click()); await text('#lampP', '캄캄하게').evaluate((e) => e.click());
    assert.equal(await text('#lampP', '잔잔하게').getAttribute('aria-pressed'), 'true'); assert.equal(await text('#lampP', '캄캄하게').getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await p.evaluate(() => [localStorage.getItem('lt72.dance.lamp'), localStorage.getItem('lt72.dance.dim')]), ['0', '2']); assert.deepEqual(await cut(), []);
    // 캐릭터: 고르기 창과 꾸미기 창의 단추가 화면 안에 있다
    await tab('who'); assert.equal(await p.evaluate(() => document.body.dataset.sheet), 'who'); assert.deepEqual(await cut(), []);
    await press('#castO'); const fb = await p.locator('#friends').boundingBox(); assert.ok(fb.x >= 0 && fb.y >= 0 && fb.x + fb.width <= width + 0.5 && fb.y + fb.height <= height + 0.5, '캐릭터 고르기 창이 화면 안'); assert.deepEqual(await cut(['#friends .fh button']), []);
    await press('#friends [data-k=heart]'); await until(p, () => dance.kind === 'heart'); assert.equal(await p.evaluate(() => localStorage.getItem('lt72.dance.friend4')), '"heart"');
    await press('#friends .fh button'); assert.equal(await p.locator('#friends').isHidden(), true); assert.deepEqual(await cut(), []);
    await press('#decoO'); assert.equal(await p.locator('#deco').isVisible(), true); assert.deepEqual(await cut(['#deco button', '#deco input']), []); await press('#decoX'); assert.equal(await p.locator('#deco').isHidden(), true);
    // 담기: 춤 넣기 창의 단추가 화면 안에 있다
    await tab('more'); assert.equal(await p.evaluate(() => document.body.dataset.sheet), 'more'); assert.deepEqual(await cut(), []);
    await press('#pick'); assert.equal(await p.locator('#add').isVisible(), true); assert.deepEqual(await cut(['#add button', '#add input']), []); await press('#addX'); assert.equal(await p.locator('#add').isHidden(), true);
    // 새로고침 뒤에도 고른 배경·조명·캐릭터가 남는다
    await p.reload({ waitUntil: 'load' }); await ready(p);
    assert.deepEqual(await p.evaluate(() => [dance.kind, dance.room, localStorage.getItem('lt72.dance.lamp'), localStorage.getItem('lt72.dance.dim')]), ['heart', 'club', '0', '2']);
    await tab('stage'); assert.equal(await p.locator('#stageP button[aria-pressed=true]').innerText(), '클럽');
    await tab('lamp'); assert.equal(await text('#lampP', '잔잔하게').getAttribute('aria-pressed'), 'true'); assert.equal(await text('#lampP', '캄캄하게').getAttribute('aria-pressed'), 'true');
    await tab('who'); await press('#castO'); assert.equal(await p.locator('#friends [data-k][aria-pressed=true]').getAttribute('data-k'), 'heart'); await press('#friends .fh button');
    // 닫기: 같은 탭을 다시 누르면 닫히고, 무대를 누르면 닫힌다
    await tab('who'); assert.equal(await p.evaluate(() => document.body.dataset.sheet), ''); assert.equal(await p.locator('#tabs [aria-expanded=true]').count(), 0);
    await tab('more'); assert.equal(await p.evaluate(() => document.body.dataset.sheet), 'more'); await p.touchscreen.tap(width / 2, 100); await p.waitForTimeout(80); assert.equal(await p.evaluate(() => document.body.dataset.sheet), '');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); assert.deepEqual(errors, []); assert.deepEqual(out, []); await ctx.close();
  }
});
