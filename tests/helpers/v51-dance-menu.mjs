// 따라 하기 여섯 서랍의 같은 시험을 화면 방향마다 돌린다. 조작·기대값은 한 벌로 유지한다.
import assert from 'node:assert/strict';
import { start, visitor, ready, until } from './v51-dance.mjs';

export async function phoneMenu(t, width, height) {
  const clock = performance.now();
  let last = clock; const mark = (step) => { const n = performance.now(); console.log("DANCE_STEP", step, Math.round(n-clock), Math.round(n-last)); last=n; };
  mark("server+browser start");
  const { browser, origin } = await start(t);
  mark("server+browser ready");
  mark(width+"x"+height+" context start");
  const { ctx, p, errors, out, open } = await visitor(browser, origin, { width, height, mobile: true });
  mark("context ready/open start"); await open(); mark("opened/ready start"); await ready(p); mark("ready complete");
  const press = async (sel) => { mark("press "+sel+" start"); await p.locator(sel).evaluate((e) => e.click()); mark("press "+sel+" done"); };
  const text = (root, name) => p.locator(root).getByText(name, { exact: true });
  assert.equal(await p.evaluate(() => matchMedia('(max-width:759px),(max-height:500px) and (pointer:coarse)').matches), true, '폰 펼침 조건');
  assert.deepEqual(await p.locator('#tabs button').allInnerTexts(), ['자리', '춤', '배경', '조명', '캐릭터', '담기 · 저장']);
  // 보이는 단추가 화면 밖으로 나가거나 다른 것에 덮이지 않았는지 숫자로 센다. 스크롤 안에서 접힌 것은 스크롤할 수 있으므로 뺀다
  const cut = async (roots = ['#bottom button', '#bottom input']) => { mark("cut start"); const result = await p.evaluate((roots) => {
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
  }, roots); mark("cut done"); return result; };
  const waitBottomSettled = async () => { mark("settle start"); await p.waitForFunction(async () => {
    const bottom = document.querySelector('#bottom');
    // 느린 그리기에서 움직임 목록이 비어 있어도 투명하거나 내려간 중간 위치일 수 있다.
    const visible = () => { const s = getComputedStyle(bottom), r = bottom.getBoundingClientRect(); return !document.body.classList.contains('quiet9') && s.opacity === '1' && Math.abs(r.bottom - innerHeight) < 0.5; };
    if (bottom.getAnimations({ subtree: true }).length || !visible()) return false;
    const top = bottom.getBoundingClientRect().top;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const next = bottom.getBoundingClientRect().top;
    return visible() && !bottom.getAnimations({ subtree: true }).length && Math.abs(top - next) < 0.1;
  }); mark("settle done"); };
  const tab = async (k) => {
    mark("tab "+k+" start");
    const target = await p.evaluate((name) => document.body.dataset.sheet === name ? '' : name, k);
    if (await p.evaluate(() => document.body.classList.contains('quiet9'))) {
      await p.touchscreen.tap(width / 2, height / 2);
      await p.waitForFunction(() => !document.body.classList.contains('quiet9'));
    }
    await p.locator('#tabs [data-t=' + k + ']').evaluate((e) => e.click());
    await p.waitForFunction((name) => document.body.dataset.sheet === name, target);
    mark("tab "+k+" visible"); await waitBottomSettled(); mark("tab "+k+" done");
  };
  await p.evaluate(() => document.body.classList.add('quiet9'));
  assert.equal(await p.evaluate(() => document.body.classList.contains('quiet9')), true);
  mark("group 자리");
  // 자리
  await tab('view'); assert.equal(await p.evaluate(() => document.body.dataset.sheet), 'view'); assert.deepEqual(await cut(), []);
  await press('#views [data-v=side]'); assert.equal(await p.evaluate(() => dance.view), 'side'); assert.equal(await p.locator('#views [data-v=side]').getAttribute('aria-pressed'), 'true');
  mark("group 춤:");
  // 춤: 재생 막대와 사람 수 창이 한 화면에 들어온다
  await tab('dance'); assert.equal(await p.evaluate(() => document.body.dataset.sheet), 'dance'); assert.deepEqual(await cut(), []);
  await press('#slow'); await press('#flip'); assert.equal(await p.locator('#slow').getAttribute('aria-pressed'), 'true'); assert.equal(await p.locator('#flip').getAttribute('aria-pressed'), 'true');
  await press('#crew'); await p.waitForTimeout(60); assert.equal(await p.locator('#crewP').isVisible(), true); assert.deepEqual(await cut(), []); await press('#crew'); assert.equal(await p.locator('#crewP').isHidden(), true);
  mark("group 배경:");
  // 배경: 좌우 화살표가 화면 안에 있고 배경 고르기가 가로로 넘치지 않는다
  await tab('stage'); assert.equal(await p.evaluate(() => document.body.dataset.sheet), 'stage'); assert.deepEqual(await cut(), []);
  assert.ok(await p.locator('#stageW').evaluate((e) => e.scrollWidth <= e.clientWidth + 1), '배경 칸이 가로로 넘치지 않는다');
  await p.locator('#stageP').evaluate((e) => { e.scrollLeft = 0; e.dispatchEvent(new Event('scroll')); }); await p.waitForTimeout(60);
  assert.equal(await p.locator('#stageR').isVisible(), true); assert.deepEqual(await cut(), []);
  await p.locator('#stageR').click(); await until(p, () => document.getElementById('stageP').scrollLeft > 0);
  await p.locator('#stageP').evaluate((e) => { e.scrollLeft = e.scrollWidth; e.dispatchEvent(new Event('scroll')); }); await p.waitForTimeout(60);
  assert.equal(await p.locator('#stageL').isVisible(), true); assert.deepEqual(await cut(), []);
  await p.locator('#stageP button').nth(12).evaluate((b) => b.click()); await until(p, () => dance.room === 'club'); assert.equal(await p.locator('#stageP button[aria-pressed=true]').innerText(), '클럽');
  mark("group 조명:");
  // 조명: 클럽에서는 세기와 어둡기를 고를 수 있고 기기에 남는다
  await tab('lamp'); assert.equal(await p.evaluate(() => document.body.dataset.sheet), 'lamp'); assert.equal(await p.locator('#lampP').isVisible(), true); assert.deepEqual(await cut(), []);
  await text('#lampP', '잔잔하게').evaluate((e) => e.click()); await text('#lampP', '캄캄하게').evaluate((e) => e.click());
  assert.equal(await text('#lampP', '잔잔하게').getAttribute('aria-pressed'), 'true'); assert.equal(await text('#lampP', '캄캄하게').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(await p.evaluate(() => [localStorage.getItem('lt72.dance.lamp'), localStorage.getItem('lt72.dance.dim')]), ['0', '2']); assert.deepEqual(await cut(), []);
  mark("group 캐릭터:");
  // 캐릭터: 고르기 창과 꾸미기 창의 단추가 화면 안에 있다
  await tab('who'); assert.equal(await p.evaluate(() => document.body.dataset.sheet), 'who'); assert.deepEqual(await cut(), []);
  await press('#castO'); const fb = await p.locator('#friends').boundingBox(); assert.ok(fb.x >= 0 && fb.y >= 0 && fb.x + fb.width <= width + 0.5 && fb.y + fb.height <= height + 0.5, '캐릭터 고르기 창이 화면 안'); assert.deepEqual(await cut(['#friends .fh button']), []);
  await press('#friends [data-k=heart]'); await until(p, () => dance.kind === 'heart'); assert.equal(await p.evaluate(() => localStorage.getItem('lt72.dance.friend4')), '"heart"');
  await press('#friends .fh button'); assert.equal(await p.locator('#friends').isHidden(), true); assert.deepEqual(await cut(), []);
  await press('#decoO'); assert.equal(await p.locator('#deco').isVisible(), true); assert.deepEqual(await cut(['#deco button', '#deco input']), []); await press('#decoX'); assert.equal(await p.locator('#deco').isHidden(), true);
  mark("group 담기:");
  // 담기: 춤 넣기 창의 단추가 화면 안에 있다
  await tab('more'); assert.equal(await p.evaluate(() => document.body.dataset.sheet), 'more'); assert.deepEqual(await cut(), []);
  await press('#pick'); assert.equal(await p.locator('#add').isVisible(), true); assert.deepEqual(await cut(['#add button', '#add input']), []); await press('#addX'); assert.equal(await p.locator('#add').isHidden(), true);
  mark("group 새로고침");
  // 새로고침 뒤에도 고른 배경·조명·캐릭터가 남는다
  mark('reload start'); await p.reload({ waitUntil: 'load' }); mark('reload ready start'); await ready(p); mark('reload ready done');
  assert.deepEqual(await p.evaluate(() => [dance.kind, dance.room, localStorage.getItem('lt72.dance.lamp'), localStorage.getItem('lt72.dance.dim')]), ['heart', 'club', '0', '2']);
  await tab('stage'); assert.equal(await p.locator('#stageP button[aria-pressed=true]').innerText(), '클럽');
  await tab('lamp'); assert.equal(await text('#lampP', '잔잔하게').getAttribute('aria-pressed'), 'true'); assert.equal(await text('#lampP', '캄캄하게').getAttribute('aria-pressed'), 'true');
  await tab('who'); await press('#castO'); assert.equal(await p.locator('#friends [data-k][aria-pressed=true]').getAttribute('data-k'), 'heart'); await press('#friends .fh button');
  mark("group 닫기:");
  // 닫기: 같은 탭을 다시 누르면 닫히고, 무대를 누르면 닫힌다
  await tab('who'); assert.equal(await p.evaluate(() => document.body.dataset.sheet), ''); assert.equal(await p.locator('#tabs [aria-expanded=true]').count(), 0);
  await tab('more'); assert.equal(await p.evaluate(() => document.body.dataset.sheet), 'more'); await p.touchscreen.tap(width / 2, 100); await p.waitForFunction(() => document.body.dataset.sheet === ''); await waitBottomSettled(); assert.equal(await p.evaluate(() => document.body.dataset.sheet), '');
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); assert.deepEqual(errors, []); assert.deepEqual(out, []); mark("context close start"); await ctx.close(); mark("context close done");
}
