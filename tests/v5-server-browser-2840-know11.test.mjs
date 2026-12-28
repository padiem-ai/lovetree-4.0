// 다가가기 · 이해하기의 [이거 뭐야?](#3376): 자리마다 다른 물음과 답, 자주 묻는 말, 밖에 묻지 않기. 그리고 나의 공간의 [아직 안 심은 놀이]
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { opts, start, visitor, until } from './helpers/v51-vip.mjs';
import { device } from './helpers/v5-server-2840.mjs';

const read = (p) => JSON.parse(readFileSync(new URL('../public/v51/' + p, import.meta.url), 'utf8'));
const SHOWS = read('vip/data.json').무대, SONG = read('know/song.json'), KNOW = Object.assign({}, ...Array.from({ length: 64 }, (_, i) => read('know/v' + i + '.json')));
const open = async (p, origin, id) => { await p.goto(origin + '/v51/vip/?v=' + id, { waitUntil: 'load' }); await until(p, () => window.vip?.s.state === 'seat' && vip.s.ready && !vip.s.busy); };
const panel = async (p) => { await p.locator('#more').click(); await p.locator('#tWho').click(); await turn(p, 1); };
const turn = (p, n) => until(p, (n) => { const l = document.querySelectorAll('#pWho .knSay'); return l.length === n && !l[n - 1].classList.contains('wait') && l[n - 1].textContent && l[n - 1].parentElement.querySelector('.knS') && !!document.querySelector('#pWho .knAsk, #pWho .knL'); }, n);
const last = (p, sel) => p.locator('#pWho ' + sel).last().innerText();
const ask = async (p, q, n) => { await p.locator('#pWho .knForm input').fill(q); await p.keyboard.press('Enter'); await turn(p, n); };

test('#3376 이해하기: 자리마다 제 물음과 답이 나오고, 다른 눈으로 옮기면 앞의 말을 되풀이하지 않으며, 밖에 묻지 않는다', opts(150000), async (t) => {
  const { browser, origin } = await start(t);
  for (const [width, height] of [[1366, 900], [390, 844]]) {
    const { p, errors, ctx } = await visitor(browser, origin, { as: 'subject-a', width, height }), sent = []; p.on('request', (r) => sent.push(r.url()));
    const show = SHOWS.find((m) => m.이름 === '시리즈를 끝낸 3점'), [one, two] = show.자리들; await open(p, origin, one.id); await panel(p);
    assert.equal(await last(p, '.knMe'), one.물음); assert.ok((await last(p, '.knSay')).startsWith(KNOW[one.id].a), width + ': 첫 답');
    // 같은 장면의 다른 눈: 짧은 답만
    await p.evaluate((v) => vip.go(vip.seats().find((s) => s.v === v).id), two.id); await until(p, (q) => document.querySelector('#pWho .knMe')?.textContent === q, two.물음); await turn(p, 1);
    const said = await last(p, '.knSay'); assert.ok(said.startsWith(KNOW[two.id].b), width + ': 이어서'); assert.equal(said.includes('이 한 방으로 시리즈가 끝났고'), false);
    await ask(p, '몇 분짜리야?', 2); assert.match(await last(p, '.knSay'), /짜리 영상이에요\.$/);
    await ask(p, '점수판은 왜 저 색이야?', 3); assert.equal(await last(p, '.knSay'), '이 물음의 답은 아직 없어요.');
    await ask(p, '릴라드 누구야', 4); assert.match(await last(p, '.knSay'), /농구 선수/);
    const box = await p.evaluate(() => { const f = document.querySelector('#screen .slot:not(.wait) iframe').getBoundingClientRect(), s = document.querySelector('#side').getBoundingClientRect(); return [f.width >= 200 && f.height >= 200, (f.right <= s.left + 1 || f.bottom <= s.top + 1) && (innerWidth > 760 || f.top >= document.querySelector('#seat .bar').getBoundingClientRect().bottom - 1), document.documentElement.scrollWidth <= innerWidth]; }); assert.deepEqual(box, [true, true, true], width + ': 재생기를 덮지 않는다');
    assert.deepEqual(sent.filter((u) => /wikipedia|\/api\/(know|hooks)/.test(u)), []); assert.deepEqual(errors, []); await ctx.close();
  }
});

test('#3376 다가가기: 노래의 물음에 노래 이야기로 답하고, 모아 둔 설명이 없는 영상은 없다고 말한다', opts(150000), async (t) => {
  const { browser, origin } = await start(t), { p, errors } = await visitor(browser, origin, { as: 'subject-a' });
  const show = SHOWS.find((m) => m.곡물음 && !m.팀 && m.자리들.length > 4), song = SONG[show.누구 + '|' + show.이름]; await open(p, origin, show.자리들[0].id); await panel(p);
  assert.equal(await last(p, '.knMe'), song.q); assert.ok((await last(p, '.knSay')).startsWith(song.s)); await ask(p, '언제 나온 노래야?', 2); assert.match(await last(p, '.knSay'), /한 무대예요/);
  const bare = SHOWS.find((m) => !m.종류 && !SONG[m.누구 + '|' + m.이름] && !KNOW[m.자리들[0].id]).자리들[0].id;
  await open(p, origin, bare); await panel(p); assert.match(await last(p, '.knSay'), /^이 영상의 설명은 아직 없어요\./); assert.deepEqual(errors, []);
});

test('#3376 나의 공간: 아직 안 심은 놀이가 [내 트리] 아래에 있고, 다른 기기에서도 보이며, 누르면 그 결과가 열린다', opts(150000), async (t) => {
  const { browser, server } = await start(t), a = await device(browser, server.origin, { width: 1366 }); await a.go('/v51/space'); await until(a.p, () => typeof Space51 === 'object' && !!Store.nick);
  assert.equal(await a.p.locator('#spWait').isVisible(), false, '없으면 자리도 없다');
  await a.p.evaluate(async () => {
    Store.setResult({ kind: 'play', name: '웃으면 짐', skin: 'love', characterId: 'laugh', moments: [{ momentKey: 'plMom0000001', id: 'dQw4w9WgXcQ', start: 3, hit: 4.5, end: 9, whole: false, out: false, note: '웃긴 순간', memo: '', shape: '하트', vertical: false, videoTitle: '영상' }], play: { id: 'laugh', name: '웃으면 짐', version: 1, mode: '중계', turns: [{ at: 0, choice: '참았다' }], score: 0, result: '끝까지 참았다!', big: null, custom: false }, dare: '', versus: '' });
    await Store.saveResult(); LT.go('/space');
  });
  const b = await device(browser, server.origin, { width: 390 }); await b.go('/v51/space');
  for (const d of [a, b]) {
    const card = d.p.locator('#spWait .unplantedCard'); await card.waitFor(); assert.match(await card.innerText(), /웃으면 짐[^]*끝까지 참았다!/); assert.equal(await d.p.locator('#spWait h2').innerText(), '아직 안 심은 놀이');
    assert.ok(await d.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await card.click(); await until(d.p, () => location.pathname === '/v51/result' && document.getElementById('treeOutcome').textContent === '끝까지 참았다!'); assert.deepEqual(d.errors, []);
  }
});
