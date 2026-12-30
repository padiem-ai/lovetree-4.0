// 티켓북 따라 하기: 화면에 붙은 창 안에서 짚는 단추와 목록도 화면 안으로 끌어온다(디자인 11판 learn.js 의 bring).
import test from 'node:test';
import assert from 'node:assert/strict';
import { opts, start, visitor } from './helpers/v51-vip.mjs';
import { A, B, guided, learn, shut, walk, watch } from './helpers/v51-learn-ticket.mjs';

const STEPS = [[4, '.tkWal .wTry .syFew .sayB', '모두 읽기'], [5, '#says9 .syL9', '감상 목록'], [6, '#says9 .syX', '닫기']];
// 짚는 것이 화면 안에 있고, 안내의 조작 줄이 그 가운데를 덮지 않는다. 화면보다 긴 목록은 머리만 본다
const look = (p, sel) => p.evaluate((sel) => {
  const n = document.querySelector(sel), r = n.getBoundingClientRect(), bar = document.querySelector('#learn .lnBar').getBoundingClientRect(), y = Math.min(r.top + r.height / 2, r.top + 40), x = r.left + r.width / 2;
  return { top: Math.round(r.top), bottom: Math.round(r.bottom), seen: r.top >= 0 && (r.bottom <= innerHeight || r.height > innerHeight * 0.6), covered: x >= bar.left && x <= bar.right && y >= bar.top && y <= bar.bottom };
}, sel);

test('티켓북 따라 하기에서 짚는 모두 읽기 · 감상 목록 · 닫기가 화면 안에 있고 조작 줄에 덮이지 않는다', opts(200000), async (t) => {
  const { browser, origin } = await start(t), key = await guided(browser, origin);
  const b = await visitor(browser, origin, B);
  await b.p.evaluate(([show]) => VipPost.call('PUT', '/api/v5/show-says', { show, text: '다른 회원의 말', feel: '웃음' }), [key]);
  await shut(b);
  for (const [width, height] of [[390, 844], [390, 640], [1366, 900]]) {
    const v = await visitor(browser, origin, { ...A, width, height }), { p } = v, log = await watch(v);
    await learn(p, origin, log);
    for (const [at, sel, name] of STEPS) {
      await walk(p, at);
      await p.waitForTimeout(900);
      const got = await look(p, sel);
      assert.deepEqual([got.seen, got.covered], [true, false], width + 'x' + height + ' ' + name + ' ' + JSON.stringify(got));
    }
    await shut(v);
  }
});