// 따라 하기 메뉴의 작은 화면 배치. 큰 글꼴에서도 춤 넣기·배우기 단추가 화면 안에 남는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { opts, start, visitor, ready, until } from './helpers/v51-dance.mjs';

test('#3376 따라 하기: 1.3배 글꼴에서 춤 넣기·연습·목록 창이 360·390·844×390 안에 놓인다', opts(180000), async (t) => {
  const { browser, origin } = await start(t);
  for (const [width, height] of [[360, 780], [390, 844], [844, 390]]) {
    const { ctx, p, errors, out, open } = await visitor(browser, origin, { width, height, mobile: true });
    await open(); await ready(p);
    await p.evaluate(() => { document.documentElement.style.zoom = '1.3'; });
    const check = (id) => p.locator(id).evaluate((e) => {
      const r = e.getBoundingClientRect();
      return { text: e.textContent.trim(), left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: innerWidth, height: innerHeight, screenWidth: innerWidth };
    });
    const inside = (r, what) => assert.ok(r.left >= -0.5 && r.right <= r.screenWidth + 0.5 && r.top >= -0.5 && r.bottom <= r.height + 0.5, `${what} 화면 밖: ${JSON.stringify(r)}`);
    const openDialog = async (opener, dialog, button) => {
      await p.locator(opener).evaluate((e) => e.click());
      await p.locator(dialog).waitFor({ state: 'visible' });
      inside(await check(button), button);
      await p.locator(dialog).evaluate((e) => { e.hidden = true; });
    };
    await p.locator('#pick').evaluate((e) => e.click());
    await p.locator('#add').waitFor({ state: 'visible' });
    inside(await check('#addGo'), '#addGo');
    await p.locator('#add').evaluate((e) => { e.hidden = true; });
    for (const [dialog, button] of [['#work', '#wX'], ['#list', '#list']]) {
      await p.locator(dialog).evaluate((e) => { e.hidden = false; });
      inside(await check(button), button);
      await p.locator(dialog).evaluate((e) => { e.hidden = true; });
    }
    assert.deepEqual(errors, []); assert.deepEqual(out, []);
    await ctx.close();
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
    const waitBottomSettled = () => p.waitForFunction(async () => {
      const bottom = document.querySelector('#bottom');
      if (bottom.getAnimations({ subtree: true }).length) return false;
      const top = bottom.getBoundingClientRect().top;
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const next = bottom.getBoundingClientRect().top;
      return Math.abs(top - next) < 0.1;
    });
    const tab = async (k) => {
      const target = await p.evaluate((name) => document.body.dataset.sheet === name ? '' : name, k);
      if (await p.evaluate(() => document.body.classList.contains('quiet9'))) {
        await p.touchscreen.tap(width / 2, height / 2);
        await p.waitForFunction(() => !document.body.classList.contains('quiet9'));
      }
      await p.locator('#tabs [data-t=' + k + ']').evaluate((e) => e.click());
      await p.waitForFunction((name) => document.body.dataset.sheet === name, target);
      await waitBottomSettled();
    };
    await p.evaluate(() => document.body.classList.add('quiet9'));
    assert.equal(await p.evaluate(() => document.body.classList.contains('quiet9')), true);
    if (width === 844) {
      // 긴 전환을 시험에서 강제해 예전 고정 대기가 애니메이션 중간에 재는지 확인한다.
      const slowTransition = await p.addStyleTag({ content: '@media (max-height:500px) and (pointer:coarse) { #bottom { transition-duration: 2s !important; } }' });
      await p.touchscreen.tap(width / 2, height / 2);
      // runner의 부하에 따라 Playwright 왕복 시간이 전환 길이보다 길 수 있으므로
      // 고정 대기 후 진행 중인지 재지 말고, 전환 설정과 완료 대기를 직접 확인한다.
      const transitionDuration = await p.evaluate(() => {
        document.querySelector('#tabs [data-t=view]').click();
        const bottom = document.querySelector('#bottom');
        void bottom.getBoundingClientRect();
        return { sheet: document.body.dataset.sheet, duration: getComputedStyle(bottom).transitionDuration };
      });
      assert.equal(transitionDuration.sheet, 'view');
      assert.match(transitionDuration.duration, /2s/, '화면 17: 눕힌 화면 메뉴는 2초 전환을 설정');
      await waitBottomSettled();
      await slowTransition.evaluate((e) => e.remove());
      await waitBottomSettled();
      await p.locator('#tabs [data-t=view]').evaluate((e) => e.click());
      await p.waitForFunction(() => document.body.dataset.sheet === '');
    }
    await p.evaluate(() => document.body.classList.add('quiet9'));
    assert.equal(await p.evaluate(() => document.body.classList.contains('quiet9')), true);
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
    await tab('more'); assert.equal(await p.evaluate(() => document.body.dataset.sheet), 'more'); await p.touchscreen.tap(width / 2, 100); await p.waitForFunction(() => document.body.dataset.sheet === ''); await waitBottomSettled(); assert.equal(await p.evaluate(() => document.body.dataset.sheet), '');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); assert.deepEqual(errors, []); assert.deepEqual(out, []); await ctx.close();
  }
});
