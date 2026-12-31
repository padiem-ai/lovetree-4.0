// 에이전트 마당 안내(#3376): 직접 눌러야 하는 걸음은 [다음]으로 넘어가지 않고, 안내가 적어 준 예시 글은 쓰던 글을 덮지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { opts, start, visitor, until } from './helpers/v51-vip.mjs';

const SAMPLE = '손흥민 관중석에서 본 골', MINE = '내가 쓰던 말', PRESS = '직접 눌러야 넘어가요';
const rows = [1, 2, 3].map(i => ['fixture000' + i, '손흥민', '손흥민 골 ' + i, '관중석', 0, 6, 30, '2026-12-26', '경기', 0, 1]);
async function fixtures(ctx, slow = false) {
  await ctx.addInitScript(({ slow }) => {
    class Speech { start() {} stop() {} abort() {} }
    window.SpeechRecognition = window.webkitSpeechRecognition = Speech;
    if (!localStorage.getItem('lt72.learn.auto')) localStorage.setItem('lt72.learn.auto', JSON.stringify(['crew']));
    if (slow) localStorage.setItem('lt72.learn.speed', '0');      // 손가락 빠르기 [느리게]: 적는 도중을 잡기 쉽게
  }, { slow });
  await ctx.route('**/v51/agent/box/head.json', r => r.fulfill({ json: { v: 'test', count: [0, 3, 0] } }));
  await ctx.route('**/v51/agent/box/text.json*', r => r.fulfill({ json: { v: 'test', size: 1024, count: [0, 3, 0], title: rows.map(r => r[2]), who: rows.map(r => r[1]), seat: rows.map(r => r[3]), day: rows.map(r => r[7]), kind: rows.map(r => r[8]), tall: rows.map(r => r[9]), group: rows.map(r => r[10]) } }));
  await ctx.route('**/v51/agent/box/0.json*', r => r.fulfill({ json: rows.map(r => [r[0], r[4], r[5], r[6]]) }));
  for (const path of ['**/api/same**', '**/api/youtube/search**', '**/api/ai-assist/**']) await ctx.route(path, r => r.fulfill({ json: { items: [], answer: '정해 둔 답' } }));
}
const bar = p => p.locator('#learn .lnBar b').innerText();
const step = async (p, num) => {
  await until(p, num => document.querySelector('#learn .lnBar b')?.textContent === num + ' / 10' && !!document.querySelector('#learn .lnSpot:not(.out)') && document.querySelector('#learn .lnSay b')?.textContent, num);
  assert.equal(await bar(p), num + ' / 10');
};
const press = (p, name) => p.locator('#learn .lnBar button[aria-label="' + name + '"]').click();
const next = p => press(p, '다음'), prev = p => press(p, '앞으로');
const yard = async (p, origin) => { await p.goto(origin + '/v51/agent/?who=heart&mode=light'); await until(p, () => document.querySelector('.crate small')?.textContent.includes('개')); };
const open = async p => { await p.locator('#guide').click(); await p.locator('#learn .lnMean').waitFor(); await p.getByRole('button', { name: '눌러 보며 배우기', exact: true }).click(); await step(p, 1); };
// 4걸음까지 가서 예시 글이 다 적히기를 기다린다
const toWrite = async p => { await open(p); for (const n of [2, 3, 4]) { await next(p); await step(p, n); } };
const written = p => until(p, v => document.querySelector('#i').value === v, SAMPLE);
const value = p => p.locator('#i').inputValue();
// 닫은 직후와 조금 뒤(늦게 적히는 글이 없는지)의 글
const left = async (p, want, why) => { assert.equal(await value(p), want, why); await p.waitForTimeout(400); assert.equal(await value(p), want, why + ' — 조금 뒤에도'); };
const shut = async p => { await press(p, '닫기'); assert.equal(await p.locator('#learn').count(), 0); };

test('#3376 에이전트 마당 안내: 직접 눌러야 하는 5 · 7걸음은 [다음] · [이어서 보기] · 오른쪽 글쇠로 넘어가지 않고, 직접 눌러 달라고 알린다', opts(170000), async t => {
  const { browser, origin } = await start(t);
  for (const [width, height] of [[1366, 900], [390, 844]]) {
    const { ctx, p, errors } = await visitor(browser, origin, { as: 'subject-a', width, height }), tag = width + ': ';
    await fixtures(ctx); await yard(p, origin);
    // 그 걸음에 그대로 서서 짚던 단추를 짚고 있고, 말풍선에 직접 눌러 달라는 말이 보인다
    const stays = async (num, target, say) => {
      await until(p, text => document.querySelector('#learn .lnSay small')?.textContent === text, PRESS);
      await p.waitForTimeout(350);      // 말풍선이 커진 뒤 자리를 다시 잡는다
      const got = await p.evaluate(target => {
        const q = s => document.querySelector(s), box = s => q(s).getBoundingClientRect(), over = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2, small = box('#learn .lnSay small'), aim = box(target);
        return { bar: q('#learn .lnBar b').textContent, say: q('#learn .lnSay b').textContent, told: small.width > 0 && small.height > 0 && small.left >= 0 && small.right <= innerWidth && small.top >= 0 && small.bottom <= innerHeight, spot: !q('#learn .lnSpot').classList.contains('out') && over(box('#learn .lnSpot'), aim), hid: ['#learn .lnSay', '#learn .lnBar'].some(s => over(box(s), aim)), go: q('#learn .lnGo').getAttribute('aria-label') };
      }, target);
      assert.deepEqual(got, { bar: num + ' / 10', say, told: true, spot: true, hid: false, go: '이어서 보기' }, tag + num + '걸음');
    };
    const idle = async () => assert.deepEqual([await p.locator('#job').innerText(), await p.locator('#act .vd').count()], ['', 0], tag + '아무것도 시키지 않았다');
    await toWrite(p); await written(p); await next(p); await step(p, 5);
    // 5걸음: [다음 ›]
    await next(p); await stays(5, '#go', '시키기를 누르면 친구들이 뛰어가요'); await idle();
    // [이어서 보기]: 저절로 넘어갈 만큼 기다려도 그대로다
    await p.locator('#learn .lnGo').click(); await p.waitForTimeout(3500); await stays(5, '#go', '시키기를 누르면 친구들이 뛰어가요');
    await p.keyboard.press('ArrowRight'); await p.waitForTimeout(500); await stays(5, '#go', '시키기를 누르면 친구들이 뛰어가요'); await idle();
    // [앞으로]는 언제나 된다
    await prev(p); await step(p, 4); await written(p); await next(p); await step(p, 5);
    assert.equal(await p.locator('#learn .lnSay small').count(), 0, tag + '다시 온 걸음에는 알림이 남아 있지 않다');
    // 직접 누르면 넘어간다
    await p.locator('#go').click(); await step(p, 6); await next(p); await step(p, 7);
    // 7걸음도 같다
    await next(p); await stays(7, '#done .big', '나무로 가져가 볼게요');
    await p.locator('#learn .lnGo').click(); await p.waitForTimeout(3500); await stays(7, '#done .big', '나무로 가져가 볼게요');
    await p.keyboard.press('ArrowRight'); await p.waitForTimeout(500); await stays(7, '#done .big', '나무로 가져가 볼게요');
    assert.match(p.url(), /\/v51\/agent\/\?/, tag + '나무로 옮겨 가지 않았다');
    assert.equal(await p.evaluate(() => sessionStorage.getItem('vip1633.agentBag')), null);
    await prev(p); await step(p, 6); await next(p); await step(p, 7);
    // 닫기도 언제나 된다
    await next(p); await stays(7, '#done .big', '나무로 가져가 볼게요'); await shut(p);
    // 직접 누르면 나무로 가서 이어진다
    // 이미 시킨 것이 있으면 5걸음은 [다음]으로 넘어간다. 골라 주는 말(2걸음)은 시킨 뒤에 숨어 있어 안내가 건너뛴다
    await open(p); for (const n of [3, 4, 5, 6, 7]) { await next(p); await step(p, n); }
    await p.locator('#done .big').click(); await p.waitForURL('**/v51/agent/tree/**'); await step(p, 8);
    assert.deepEqual(errors, []); await ctx.close();
  }
});

test('#3376 에이전트 마당 안내: 예시 글은 쓰던 글을 덮지 않는다 — 닫으면 쓰던 글이 돌아오고, 토막 글은 남지 않으며, 직접 고친 글은 그대로다', opts(170000), async t => {
  const { browser, origin } = await start(t);
  for (const [width, height] of [[1366, 900], [390, 844]]) {
    const { ctx, p, errors } = await visitor(browser, origin, { as: 'subject-a', width, height }), tag = width + ': ';
    await fixtures(ctx, true); await yard(p, origin);
    // 쓰던 글이 있을 때: 안내가 예시 글을 적어 보이고, 닫으면 쓰던 글이 돌아온다
    await p.locator('#i').fill(MINE); await toWrite(p); await written(p);
    await p.keyboard.press('Escape'); assert.equal(await p.locator('#learn').count(), 0);
    await left(p, MINE, tag + '닫으면 쓰던 글이 돌아온다');
    // 적는 도중에 [다음]: 5걸음에는 토막이 아니라 예시 글이 다 있고, 닫으면 쓰던 글이다
    await toWrite(p);
    await p.waitForFunction(([all, mine]) => { const v = document.querySelector('#i').value; return v && v !== mine && v !== all && all.startsWith(v); }, [SAMPLE, MINE], { timeout: 4000 }).catch(() => {});
    await next(p); await step(p, 5);
    assert.equal(await value(p), SAMPLE, tag + '5걸음에 토막 글이 없다');
    await p.waitForTimeout(400); assert.equal(await value(p), SAMPLE);
    await shut(p); await left(p, MINE, tag + '토막에서 닫아도 쓰던 글이 돌아온다');
    // 쓰던 글이 없을 때: 닫으면 빈 칸이다
    await p.locator('#i').fill(''); await toWrite(p); await written(p);
    await shut(p); await left(p, '', tag + '예시 글이 남지 않는다');
    await toWrite(p);
    await p.waitForFunction(all => { const v = document.querySelector('#i').value; return v && v !== all && all.startsWith(v); }, SAMPLE, { timeout: 4000 }).catch(() => {});
    await p.keyboard.press('Escape'); await left(p, '', tag + '토막 글이 남지 않는다');
    // 안내 중에 직접 고친 글은 다음 걸음에서도, 닫은 뒤에도 그대로다
    await toWrite(p); await written(p); await p.waitForTimeout(400);      // 다 적힌 것을 보고 나서 고친다
    await p.locator('#i').click(); await p.keyboard.press('End'); await p.keyboard.type(' 세 개');
    assert.equal(await value(p), SAMPLE + ' 세 개');
    await next(p); await step(p, 5); assert.equal(await value(p), SAMPLE + ' 세 개', tag + '고친 글을 예시 글로 되돌리지 않는다');
    await prev(p); await step(p, 4); await p.waitForTimeout(2600); assert.equal(await value(p), SAMPLE + ' 세 개', tag + '되돌아가도 고친 글 위에 다시 적지 않는다');
    await shut(p); await left(p, SAMPLE + ' 세 개', tag + '닫아도 고친 글이 남는다');
    // 쓰던 글을 두고 예시 글로 시킨 뒤 닫으면 쓰던 글이 돌아온다
    await p.locator('#i').fill(MINE); await toWrite(p); await written(p); await p.waitForTimeout(400); await next(p); await step(p, 5);
    await p.locator('#go').click(); await step(p, 6); assert.equal(await value(p), '', tag + '시킨 뒤에는 칸이 비어 있다');
    await p.keyboard.press('Escape'); assert.equal(await p.locator('#learn').count(), 0);
    await left(p, MINE, tag + '시킨 뒤에 닫아도 쓰던 글이 돌아온다');
    assert.deepEqual(errors, []); await ctx.close();
  }
});
