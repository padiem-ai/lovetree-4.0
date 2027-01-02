// #3376 친구 소개 창: 칩으로 열리고, 놀이 칩이 그 놀이를 바로 열며, 공유 카드가 나타났다 접히고, 닫으면 초점이 돌아온다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { until, opts, start } from './helpers/v51-pocket.mjs';
import { device } from './helpers/v5-server-2840.mjs';

const FRIENDS = ['로지', '팡이', '또리', '루나', '라임', '모니', '레미'];
// 일곱 친구 ids 는 모두 31개이고, 목록에 없는 duo·duel 둘은 11판도 우리도 숨긴다
const HIDDEN_ALL = ['faces', 'men', 'woni', 'deny', 'jk', 'back', 'then', 'person', 'one', 'suga', 'jimin', 'six', 'yeotalk', 'meet', 'counter', 'duo', 'duel', 'gather', 'plant'];
const one = (width) => test(`#3376 친구 소개 창 ${width}: 일곱 친구의 놀이 칩이 그 놀이를 열고, 공유 카드가 접힌다`, opts(240000), async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width }), { p } = dev;
  await dev.go('/v51/play?c=crush&lab=1');
  await p.waitForFunction(() => !!globalThis.Plays51 && !!document.querySelector('#plBody .catHi'), null, { timeout: 20000 });
  await p.evaluate(() => { window.__opened = []; const orig = globalThis.Plays51.play.bind(globalThis.Plays51); globalThis.Plays51.play = async (id, kind) => { const r = await orig(id, kind); window.__opened.push([id, r]); return r; }; });
  const openAt = async (name, byChip = false) => {
    const chip = p.locator('#plBody .catHi').first();
    if (byChip) await chip.click({ timeout: 20000 });
    else await p.evaluate(async () => { const m = await import('/v51/friendinfo.js'); await m.open('heart', document.querySelector('#plBody .catHi')); });
    const dlg = p.locator('dialog#friendInfo[open]'); await dlg.waitFor();
    for (let i = 0; i < 8 && (await dlg.locator('.fiTop b').innerText()).trim() !== name; i++) await dlg.locator('.fiNav[data-d="1"]').click();
    assert.equal((await dlg.locator('.fiTop b').innerText()).trim(), name, width + ': 보던 친구로 돌아온다');
    return dlg;
  };
  const seen = [];
  // 칩으로 열고 Esc 로 닫으면 초점이 그 칩으로 돌아온다
  {
    const dlg0 = await openAt(FRIENDS[0], true);
    await p.keyboard.press('Escape'); await until(p, () => !document.querySelector('dialog#friendInfo[open]'));
    assert.equal(await p.locator('#plBody .catHi').first().evaluate((e) => document.activeElement === e), true, width + ': 닫으면 초점이 칩으로');
    await p.locator('#plBody .catHi').first().click();
  }
  for (const name of FRIENDS) {
    let dlg = await openAt(name, false);
    const n = await dlg.locator('.fiGames button').count();
    assert.ok(n > 0, width + ' ' + name + ': 놀이 칩이 있다');
    for (let i = 0; i < n; i++) {
      dlg = await openAt(name);
      const label = (await dlg.locator('.fiGames button').nth(i).innerText()).trim();
      assert.ok(label.length > 0, width + ' ' + name + ': 빈 칩은 없다');
      assert.ok(await dlg.locator('.fiGames button').nth(i).evaluate((e) => e.getBoundingClientRect().height >= 36), '칩 크기');
      await p.evaluate(() => { window.__opened = []; });
      await dlg.locator('.fiGames button').nth(i).click();
      await until(p, () => !document.querySelector('dialog#friendInfo[open]'));
      await p.waitForTimeout(250);
      const got = await p.evaluate(() => window.__opened.slice());
      assert.deepEqual(got.map(([, r]) => r), ['opened'], width + ' ' + name + ' ' + label + ': 그 놀이가 열린다');
      seen.push(got[0][0]);
      await p.evaluate(() => globalThis.Plays51?.cancel?.()); await p.waitForTimeout(300);
      assert.equal(await p.evaluate(() => !!document.querySelector('#plBody .catHi')), true, width + ': 분야 화면으로 돌아온다');
    }
  }
  const expect = await p.evaluate(async () => {
    const { boxes } = await import('/v51/limone/pals51.js');
    const { games } = await import('/v51/limone/play-index.mjs');
    const ids = boxes.flatMap((b) => b.ids);
    return { all: ids.length, visible: ids.filter((id) => !!games[id]).length, hidden: ids.filter((id) => !games[id]) };
  });
  assert.equal(expect.all, 31, width + ': 일곱 친구의 ids 는 모두 31개');
  assert.equal(seen.length, expect.visible, width + ': 우리에게 있는 놀이 칩만 보인다(' + expect.visible + ')');
  assert.equal(new Set(seen).size, seen.length, width + ': 같은 놀이를 두 번 세지 않는다');
  assert.deepEqual(expect.hidden.slice().sort(), HIDDEN_ALL.slice().sort(), width + ': 숨긴 칩은 우리에게 없는 놀이다');
  // 칩 누름 칸 44px(보이는 크기는 그대로)
  {
    const dlg = await openAt('로지');
    const box = await dlg.locator('.fiGames button').first().evaluate((e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e, '::after'); return { h: r.height, after: s.inset }; });
    assert.ok(box.after && box.after !== 'none' && box.after !== 'auto', width + ': 누름 칸을 넓히는 테두리가 있다 ' + JSON.stringify(box));
    for (const b of ['‹', '›', '×']) {
      const el = b === '×' ? dlg.locator('.fiShut') : dlg.locator('.fiNav', { hasText: b });
      const r = await el.evaluate((e) => ({ w: e.getBoundingClientRect().width, after: getComputedStyle(e, '::after').inset }));
      assert.ok(r.w >= 36 && r.after !== 'none', width + ': 닫기·넘기기 누름 칸 ' + b + ' ' + JSON.stringify(r));
    }
    // [공유 카드 →]: 그림이 창 폭을 넘지 않고, 창 안에서 밀어 볼 수 있으며, 다시 눌러 접힌다
    await dlg.locator('.fiCardGo').click();
    await p.waitForFunction(() => { const i = document.querySelector('#friendInfo .fiCard'); return i && !i.hidden && /^data:image\/png/.test(i.src); }, null, { timeout: 20000 });
    const shape = await p.evaluate(() => { const d = document.getElementById('friendInfo'), i = d.querySelector('.fiCard'), dr = d.getBoundingClientRect(), ir = i.getBoundingClientRect(); return { over: ir.right - dr.right, fit: ir.width <= dr.width, scroll: d.scrollHeight > d.clientHeight, canScroll: d.scrollHeight - d.clientHeight > 0 }; });
    assert.equal(shape.fit, true, width + ': 그림이 창 폭 안에 있다 ' + JSON.stringify(shape));
    assert.ok(shape.over <= 1, width + ': 그림이 창 밖으로 넘치지 않는다');
    const moved = await p.evaluate(() => { const d = document.getElementById('friendInfo'); d.scrollTop = 9999; return { top: d.scrollTop, can: d.scrollHeight > d.clientHeight }; });
    assert.ok(moved.can ? moved.top > 0 : true, width + ': 그림 쪽으로 아래로 밀린다 ' + JSON.stringify(moved));
    await p.evaluate(() => { document.getElementById('friendInfo').scrollTop = 0; });
    await dlg.locator('.fiCardGo').click();
    await until(p, () => document.querySelector('#friendInfo .fiCard').hidden);
    await dlg.locator('.fiCardGo').click();
    await p.waitForFunction(() => { const i = document.querySelector('#friendInfo .fiCard'); return i && !i.hidden; }, null, { timeout: 20000 });
    await dlg.locator('.fiCard').click();
    await until(p, () => document.querySelector('#friendInfo .fiCard').hidden);
    await p.keyboard.press('Escape'); await until(p, () => !document.querySelector('dialog#friendInfo[open]'));
  }
  assert.deepEqual(dev.errors, []);
  await dev.ctx.close();
});
one(1366);
one(390);
