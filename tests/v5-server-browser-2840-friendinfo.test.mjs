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
    // 분야 칩을 누르면 그 분야 화면으로 간다
    await dev.go('/v51/play?c=crush');
    await p.locator('#plBody .catHi').first().click();
    const dlg = p.locator('dialog#friendInfo[open]'); await dlg.waitFor();
    const first = dlg.locator('.fiGames button').first(), label = (await first.innerText()).trim();
    await first.click();
    await until(p, () => !document.querySelector('dialog#friendInfo[open]'));
    await p.waitForFunction(() => /\/v51\/play\?c=/.test(location.pathname + location.search), null, { timeout: 15000 });
    assert.notEqual(new URL(p.url()).searchParams.get('c'), 'crush', width + ': 다른 분야로 간다');
    assert.ok(label.length > 0, width + ': 칩 글 ' + label);
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
});
