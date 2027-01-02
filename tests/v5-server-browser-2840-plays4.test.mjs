// #3376 5.1 놀이의 네 가지 고침: 러비톡의 만들기 · 놀이 도중 만들기 창의 ✕ · 내 발견 올리기 · 분위기 뒤 [내 공간에 심기].
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, device } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

const opts = { skip: REQUIRE ? false : skip, timeout: 240000 };
const board = (p) => p.locator('#arcade #panel');
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 12000 });
const PACKED = ['laugh', 'cup', 'v', 'binge', 'yeo', 'past', 'stop', 'first'];
const start = async (t, width) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width });
  await dev.p.addInitScript(() => { for (const g of ['laugh', 'cup', 'v', 'binge', 'yeo', 'past', 'stop', 'first', 'relay', 'kin', 'whothis', 'talk']) localStorage.setItem('lt72.how.tpl.' + g, '1'); });
  return { server, dev, p: dev.p };
};
const play = async (dev, id) => {
  await dev.go('/v51/door'); await until(dev.p, () => typeof Packs51 === 'object' && !!Store.nick);
  await dev.p.evaluate(({ id, packed }) => (packed ? Packs51.start(id + '-bts') : Arcade.open(id, { plain: true })), { id, packed: PACKED.includes(id) });
  await board(dev.p).locator('.staged .stTools').waitFor();
};
const press = (loc) => loc.dispatchEvent('click');
// 지금 판: 장면 번호 · 단추 글 · 보이는 재생기 · 살아 있는 재생기
const now = (p) => p.evaluate(() => {
  const r = document.getElementById('arcade').shadowRoot, panel = r.querySelector('#panel');
  return { count: panel.querySelector('.bar .count')?.textContent || '', answers: [...panel.querySelectorAll('.answers button')].map((b) => b.textContent).join('|'), same: panel.querySelector('.staged')?.dataset.mark || '',
    shown: [...r.querySelectorAll('iframe')].filter((f) => f.checkVisibility({ visibilityProperty: true })).length, panels: r.querySelectorAll('#modal > div').length };
});
const live = (p) => p.evaluate(() => window.__yt.players.filter((x) => !x.destroyed).length);

for (const width of [1366, 390]) {
  test('#3376 놀이 도중 만들기 창의 ✕ 는 하던 장면으로 돌아간다 · 열 놀이 · ' + width, opts, async (t) => {
    const { dev, p } = await start(t, width);
    for (const id of [...PACKED, 'relay', 'kin']) {
      await play(dev, id);
      // 한 수를 둔 뒤에 연다
      const answer = board(p).locator('.answers button:not(:disabled)').last();
      if (['binge', 'yeo', 'relay', 'cup', 'laugh'].includes(id)) { await press(id === 'laugh' ? board(p).locator('.answers button').first() : answer); await p.waitForTimeout(900); }
      await p.evaluate(() => { document.getElementById('arcade').shadowRoot.querySelector('#panel .staged').dataset.mark = 'kept'; });
      const before = await now(p);
      await press(board(p).locator('#alter'));
      await p.locator('#arcade #panel :is(.makeTop,.rmBox)').waitFor();
      assert.deepEqual([(await now(p)).shown, await live(p)], [0, 0], id + ' 만들기 창 뒤에 재생기가 없다');
      await board(p).locator('.exit').click();
      await board(p).locator('.staged').waitFor();
      if (before.shown) await until(p, () => !!document.getElementById('arcade').shadowRoot.querySelector('#panel .staged iframe'));
      assert.deepEqual(await now(p), before, id + ' 같은 판 · 같은 차례');
      await p.keyboard.press('Escape'); await until(p, () => !Arcade.on);
      assert.equal(await live(p), 0, id + ' 놀이를 나가면 재생기가 없다');
    }
    assert.deepEqual(dev.errors, []);
  });

  test('#3376 러비톡과 뭐야, 이 사람? 에서 만들기 창이 열린다 · ' + width, opts, async (t) => {
    const { dev, p } = await start(t, width);
    await dev.go('/v51/door'); await until(p, () => typeof Packs51 === 'object' && !!Store.nick);
    await p.evaluate(() => Arcade.open('talk'));
    await press(board(p).locator('.pkMine'));
    await board(p).locator('.makeTop').waitFor();
    assert.match(await board(p).locator('.makeTitle').innerText(), /대화하기/);
    await board(p).locator('.makeWho').fill('지민'); await press(board(p).locator('[data-go="1"]'));
    await press(board(p).locator('[data-go="1"]'));
    await board(p).locator('.makeView').waitFor(); await press(board(p).locator('[data-go="1"]'));
    await until(p, () => /\/tree$/.test(location.pathname) && TreePage.tree?.play?.id === 'talk');

    await dev.go('/v51/door?play=whothis'); await until(p, () => !!Store.nick);
    await press(board(p).locator('[data-post]'));
    await board(p).locator('.makeTop').waitFor();
    await board(p).locator('.exit').click();
    await board(p).locator('[data-post]').waitFor();
    assert.equal(await board(p).locator('.makeTop').count(), 0, '찾기 화면으로 돌아왔다');
    assert.deepEqual(dev.errors, []);
  });

  test('#3376 분위기를 고르면 [내 공간에 심기]가 생긴다 · 일곱 놀이 · ' + width, opts, async (t) => {
    const { dev, p } = await start(t, width);
    for (const id of ['laugh', 'v', 'binge', 'yeo', 'past', 'stop', 'first']) {
      await play(dev, id);
      assert.equal(await board(p).locator('.keepIt').count(), 0, id + ' 고르기 전');
      if (width < 761 && await board(p).locator('.more9').count()) await press(board(p).locator('.more9'));
      await press(board(p).locator('#mood')); await press(board(p).locator('[data-mood=comedy]'));
      await press(board(p).locator('[data-mood=romance]'));
      assert.equal(await board(p).locator('.keepIt').count(), 1, id + ' 하나');
      assert.equal(await board(p).locator('.keepIt').isVisible(), true, id + ' 보인다');
      await press(board(p).locator('.keepIt'));
      await until(p, (id) => location.pathname.endsWith('/tree') && TreePage.tree?.play?.id === id && TreePage.tree.play.genre === 'romance' && !Arcade.on, id);
      assert.equal(await live(p) <= 1, true, id);
    }
    // 겹친 러비가 없는 화면에는 심을 장면이 없다
    await play(dev, 'kin');
    if (await board(p).locator('#mood').count()) { await press(board(p).locator('#mood')); await press(board(p).locator('[data-mood=romance]')); }
    assert.equal(await board(p).locator('.keepIt').count(), 0, 'kin');
    assert.deepEqual(dev.errors, []);
  });
}
