// 티켓북 따라 하기를 도중에 그만둘 때: 닫기, 적자마자 닫기, 처음부터 다시, 새로고침, 늦게 온 화면 코드.
import test from 'node:test';
import assert from 'node:assert/strict';
import { opts, start, visitor, list } from './helpers/v51-vip.mjs';
import { A, EMPTY, OLD, TRY, cutOff, fresh, guided, kept, learn, noteAt, quit, settle, shut, tryBox, untouched, walk, watch } from './helpers/v51-learn-ticket.mjs';

test('티켓북 따라 하기를 도중에 닫거나, 적자마자 닫거나, 처음부터 다시 하거나, 새로고침해도 내 글은 그대로다', opts(200000), async (t) => {
  const { browser, origin } = await start(t), key = await guided(browser, origin);
  const scene = async (at, run, ready = async () => {}) => {
    const v = await visitor(browser, at, A), { p } = v, log = await watch(v);
    await noteAt(p, at, key, OLD);
    const before = await kept(p);
    await ready(p);
    await learn(p, at, log);
    await run(p, () => untouched(log, before.account));
    await settle(p);
    const after = await kept(p);
    assert.ok(after.tickets.includes(key), '안내가 내 글이 있는 공연을 골랐다');
    assert.deepEqual([after.memos, after.account], [before.memos, before.account], '글 · 느낌 · 때가 그대로다');
    await shut(v);
  };
  // 글과 느낌을 적고 모두에게 보이기까지 골라 본 뒤 닫는다
  await scene(origin, async (p, clean) => {
    assert.equal((await walk(p, 2)).typed, true);
    const box = await tryBox(p);
    assert.deepEqual([box.count, box.text, box.feel !== ''], [1, TRY, true], '글과 느낌은 연습 칸에 있다');
    await p.locator('.tkWal .syTry .syOpen button').last().evaluate((b) => b.click());
    await quit(p);
    assert.equal(await p.locator('.tkWal, #says9').count(), 0, '연습 칸이 있던 창은 함께 닫힌다');
    await settle(p);
    clean();
  });
  // 적자마자 처음부터: 앞 연습의 늦은 저장이 다음 연습에도, 보통 칸에도 가지 않는다. 이어서 적자마자 닫는다
  await scene((await fresh(t)).origin, async (p, clean) => {
    await walk(p, -1);
    // 공연장을 다녀오면 주소에서 list 가 빠져 문서가 새로 열린다. 늦은 저장이 살아 있는 같은 문서에서 다시 하게 맞춘다
    await p.evaluate(() => {
      history.replaceState(history.state, '', '/v51/vip/?list=1');
      window.sameDocument = true;
    });
    await cutOff(p, '처음부터');
    await settle(p);
    clean();
    await walk(p, -1);
    assert.equal(await p.evaluate(() => window.sameDocument), true, '준비: 같은 문서에서 다시 했다');
    assert.deepEqual(await tryBox(p), EMPTY, '다시 하면 빈 연습 칸이다');
    assert.deepEqual((await p.locator('.tkWal textarea').evaluateAll((l) => l.map((x) => x.value))).filter((x) => x.includes(TRY)), [], '앞 연습 글이 어느 칸에도 없다');
    await cutOff(p, '닫기');
    await settle(p);
    clean();
  });
  // 적어 둔 채 새로고침
  await scene((await fresh(t)).origin, async (p, clean) => {
    assert.equal((await walk(p, 2)).typed, true);
    clean();
    await p.reload();
    await p.goto(new URL('/v51/vip/?list=1', p.url()).href);
    await list(p);
  });
  // 속마음 창의 코드가 늦게 와서 안내를 닫은 뒤에 창이 열린다: 연습 칸이 아니라 내 글이 든 보통 칸이다
  let give = null;
  const held = new Promise((ok) => {
    give = ok;
  });
  await scene((await fresh(t)).origin, async (p, clean) => {
    await walk(p, -4);
    await p.locator('#hallSay').evaluate((b) => b.click());
    await quit(p);
    assert.equal(await p.locator('#says9').count(), 0, '준비: 아직 열리지 않았다');
    give();
    await p.locator('#says9 textarea').waitFor();
    assert.equal(await p.locator('#says9 .syTry').count(), 0);
    assert.equal(await p.locator('#says9 textarea').inputValue(), OLD);
    clean();
  }, (p) => p.route('**/v51/vip/says9.js', async (route) => {
    await held;
    await route.fallback();
  }));
});
