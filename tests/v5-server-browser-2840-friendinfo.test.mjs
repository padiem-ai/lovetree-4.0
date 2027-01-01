// #3376 친구 소개 창: 분야 화면의 첫 칩을 누르면 열리고, 분야 칩으로 그 분야에 가며, 닫으면 초점이 칩으로 돌아온다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { until, opts, start } from './helpers/v51-pocket.mjs';
import { device } from './helpers/v5-server-2840.mjs';

const CATS = ['crush', 'scene', 'laugh', 'quiz', 'back', 'together'];      // 우리 분야 화면의 여섯 칸
const SIZES = [1366, 390];

test('#3376 친구 소개 창: 분야 화면 첫 칩으로 열리고, 분야 칩으로 옮겨 가고, 닫으면 초점이 돌아온다', opts(180000), async (t) => {
  const { server, browser } = await start(t);
  for (const width of SIZES) {
    const dev = await device(browser, server.origin, { width }), { p } = dev;
    for (const cat of CATS) {
      await dev.go('/v51/play?c=' + cat);
      const chip = p.locator('#plBody .catHi').first();
      await chip.waitFor({ timeout: 20000 });
      const name = (await chip.innerText()).trim();
      assert.ok(name.length > 0, width + ' ' + cat + ': 칩에 친구 이름');
      assert.ok(await chip.evaluate((e) => e.getBoundingClientRect().height >= 44), width + ' ' + cat + ': 칩 누름 칸');
      await chip.click();
      const dlg = p.locator('dialog#friendInfo[open]');
      await dlg.waitFor({ timeout: 10000 });
      assert.equal((await dlg.locator('.fiTop b').innerText()).trim(), name, width + ' ' + cat + ': 창 제목이 그 친구');
      assert.ok((await dlg.locator('.fiPortrait img').getAttribute('src')).includes('_64.png'), width + ' ' + cat + ': 왼쪽 친구 카드 그림');
      assert.ok((await dlg.locator('.fiPortrait b').innerText()).trim().length > 0, width + ' ' + cat + ': 분야 이름');
      assert.ok((await dlg.locator('.fiStory h2').innerText()).startsWith('“'), width + ' ' + cat + ': 입버릇 큰 글씨');
      assert.ok((await dlg.locator('.fiGames button').count()) > 0, width + ' ' + cat + ': 분야 칩');
      // 닫기: Esc → 초점이 눌렀던 칩으로 돌아온다
      await p.keyboard.press('Escape');
      await until(p, () => !document.querySelector('dialog#friendInfo[open]'));
      assert.equal(await chip.evaluate((e) => document.activeElement === e), true, width + ' ' + cat + ': 닫으면 초점이 칩으로');
      // 바깥 누르기로도 닫힌다
      await chip.click(); await dlg.waitFor();
      await p.mouse.click(5, 5);
      await until(p, () => !document.querySelector('dialog#friendInfo[open]'));
    }
    // 놀이 칩: 일곱 친구의 모든 칩을 하나씩 눌러 그 놀이가 실제로 열리는지 본다
    {
      await dev.go('/v51/play?c=crush');
      await p.waitForFunction(() => !!globalThis.Plays51 && !!document.querySelector('#plBody .catHi'), null, { timeout: 20000 });
      await p.evaluate(() => { window.__opened = []; const orig = globalThis.Plays51.play.bind(globalThis.Plays51); globalThis.Plays51.play = async (id, kind) => { const r = await orig(id, kind); window.__opened.push([id, r]); return r; }; });
      await p.locator('#plBody .catHi').first().click();
      const dlg = p.locator('dialog#friendInfo[open]'); await dlg.waitFor();
      await p.evaluate(() => { window.__opened = []; });
      const labels = [];
      for (let k = 0; k < 7; k++) {
        const n = await dlg.locator('.fiGames button').count();
        for (let i = 0; i < n; i++) {
          const b = dlg.locator('.fiGames button').nth(i); labels.push((await b.innerText()).trim());
          await b.click();
          await until(p, () => !document.querySelector('dialog#friendInfo[open]'));
          await p.waitForTimeout(400);
          await p.keyboard.press('Escape'); await p.waitForTimeout(400);
          if (!await p.locator('dialog#friendInfo[open]').count()) { await p.locator('#plBody .catHi').first().click({ timeout: 15000 }); await dlg.waitFor(); }
        }
        await dlg.locator('.fiNav[data-d="1"]').click();
      }
      const opened = await p.evaluate(() => window.__opened);
      assert.ok(opened.length > 0 && opened.length === labels.length, width + ': 누른 칩 수와 연 놀이 수가 같다 ' + opened.length + '/' + labels.length);
      assert.deepEqual(opened.filter(([, r]) => r !== 'opened'), [], width + ': 모든 칩이 그 놀이를 연다');
      assert.equal(labels.some((x) => !x), false, width + ': 빈 칩은 없다');
      await p.keyboard.press('Escape'); await until(p, () => !document.querySelector('dialog#friendInfo[open]'));
    }
    // › 로 이웃 친구를 넘겨 일곱 친구를 다 본다
    {
      await dev.go('/v51/play?c=crush');
      await p.locator('#plBody .catHi').first().click();
      const dlg = p.locator('dialog#friendInfo[open]'); await dlg.waitFor();
      const seen = new Set([(await dlg.locator('.fiTop b').innerText()).trim()]);
      for (let i = 0; i < 8; i++) { await dlg.locator('.fiNav[data-d="1"]').click(); seen.add((await dlg.locator('.fiTop b').innerText()).trim()); }
      assert.equal(seen.size, 7, width + ': 친구 일곱이 다 나온다');
      await p.keyboard.press('Escape'); await until(p, () => !document.querySelector('dialog#friendInfo[open]'));
    }
    // [공유 카드 →]: 한 번 누르면 그림이 나오고, 다시 누르거나 그림을 누르면 사라지며, 다른 친구로 넘기면 접힌다
    await dev.go('/v51/play?c=crush');
    await p.locator('#plBody .catHi').first().click();
    const dlg = p.locator('dialog#friendInfo[open]'); await dlg.waitFor();
    await dlg.locator('.fiCardGo').click();
    await p.waitForFunction(() => { const i = document.querySelector('#friendInfo .fiCard'); return i && !i.hidden && /^data:image\/png/.test(i.src); }, null, { timeout: 20000 });
    assert.equal(await dlg.locator('.fiTop b').innerText(), '로지');
    await dlg.locator('.fiCard').click();
    await until(p, () => document.querySelector('#friendInfo .fiCard').hidden);
    await dlg.locator('.fiCardGo').click();
    await p.waitForFunction(() => { const i = document.querySelector('#friendInfo .fiCard'); return i && !i.hidden; }, null, { timeout: 20000 });
    await dlg.locator('.fiNav[data-d="1"]').click();
    await until(p, () => document.querySelector('#friendInfo .fiCard').hidden);
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
});
