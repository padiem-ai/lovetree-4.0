// 바깥에서 틀 수 없어 공연 자료에서 뺀 영상을 회원이 이미 가지고 있을 때(#3376): 화면이 깨지지 않고, 회원의 것은 하나도 삭제되지 않는다
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { opts, start, visitor, until, wallet, list } from './helpers/v51-vip.mjs';

const DATA = JSON.parse(readFileSync(new URL('../public/v51/vip/data.json', import.meta.url), 'utf8')).무대, ids = new Set(DATA.flatMap((m) => m.자리들.map((x) => x.id)));
// 장면째 빠진 것(F1 · 미식축구)과, 장면은 남고 그 자리만 빠진 것(축구)
const WHOLE = 'xsFzblmGQOM', WHOLE2 = 'oQM5oRk4xqQ', SEAT = 'MCWJNOfJoSM', GAME = 'brBLaSVxd38', HALL = DATA.find((m) => !m.종류 && !m.팀), KEY = HALL.이름 + '|' + HALL.곳 + '|' + HALL.날;
const moment = (at, id, seat) => ({ at, id, seat, start: 10, hit: 12, end: 18, feel: '설렘', memo: '', line: '빠진 영상의 한 줄 ' + at, songAt: 12 });
const MOMENTS = [moment(1001, WHOLE, '중계석'), moment(1002, WHOLE2, '중계석'), moment(1003, SEAT, '중계석'), moment(1004, HALL.자리들[0].id, HALL.자리들[0].자리)];
const STUBS = { [KEY]: { at: 1000, n: 2, last: 1005, m: 1 }, '없어진 공연|없어진 곳|2020-01-01': { at: 900, n: 1, last: 901, m: 2 } };
const STAYS = { [HALL.누구]: { n: { [HALL.자리들[0].자리]: 4 }, t: { [HALL.자리들[0].자리]: 30 }, k: [KEY, '없어진 공연|없어진 곳|2020-01-01'] } };
const SEEN = [['페르스타펜 · 해밀턴', '중계석', WHOLE, 1001], ['리오넬 메시', '중계석', SEAT, 1003]];

test('#3376 빠진 영상: 티켓 · 순간 · 본 기록이 빠진 영상을 가리켜도 화면이 열리고, 이 기기와 계정에 그대로 남는다', opts(180000), async (t) => {
  for (const v of [WHOLE, WHOLE2, SEAT, GAME]) assert.ok(!ids.has(v), v + ': 틀 수 없는 영상은 자료에 없다');
  const { browser, origin } = await start(t), A = await visitor(browser, origin, { as: 'subject-a' }), { p, errors } = A;
  // 공연 화면은 닫힐 때 제가 들고 있던 본 기록을 적으므로, 다른 화면에서 넣는다
  await until(p, () => !!localStorage.getItem('lt72.keep11.owner')); await p.goto(origin + '/v51/space', { waitUntil: 'load' }); await until(p, () => typeof Store === 'object' && Store.nick === 'tester_a');
  await p.evaluate(async ([m, s, w, l]) => { const put = (k, v) => localStorage.setItem(k, JSON.stringify(v)); put('vip1633.moments', m); put('vip1633.stubs', s); put('vip1633.stays', w); put('lt72.seenVip', l); sessionStorage.setItem('vip1633.visited', JSON.stringify({ '마지막 바퀴 역전 챔피언|2021 아부다비 그랑프리|2021': ['f1', 'c1'] })); await (await import('/v51/keep11.js')).sync(); }, [MOMENTS, STUBS, STAYS, SEEN]);
  const kept = async (q, where, own = true) => {
    const got = await q.evaluate(() => ['vip1633.moments', 'vip1633.stubs', 'vip1633.stays', 'lt72.seenVip'].map((k) => JSON.parse(localStorage.getItem(k))));
    assert.deepEqual(got[0].map((m) => [m.at, m.id, m.line]), MOMENTS.map((m) => [m.at, m.id, m.line]), where + ': 순간 넷'); assert.deepEqual(Object.keys(got[1]).sort(), Object.keys(STUBS).sort(), where + ': 티켓 둘');
    if (own) { assert.deepEqual(got[2], STAYS, where + ': 본 기록'); assert.deepEqual(got[3], SEEN, where + ': 최근 본 것'); }
  };
  // 공연 목록과 이해하기 목록. 자료에 있는 것만 보이고 나머지는 열리지 않는 칸으로 남지 않는다
  await p.goto(origin + '/v51/vip/?list=1', { waitUntil: 'load' }); await list(p); assert.equal(await wallet(p), 1); await kept(p, '공연 목록');
  await p.locator('.walGo').click(); await p.locator('.walGo').waitFor(); await p.keyboard.press('Escape');
  await p.goto(origin + '/v51/vip/?list=sport', { waitUntil: 'load' }); await list(p); await kept(p, '이해하기 목록');
  // 빠진 영상을 가리키는 옛 주소는 목록을 연다. 재생기를 만들지 않는다
  for (const q of ['?v=' + WHOLE, '?v=' + SEAT + '&t=351', '?v=' + WHOLE2 + '&hall=1', '?v=' + GAME]) { await p.goto(origin + '/v51/vip/' + q, { waitUntil: 'load' }); await list(p); await until(p, () => !!window.vip); assert.equal(await p.evaluate(() => vip.s.n), 0, q); await kept(p, q); }
  // 자리 하나가 빠진 장면은 남은 눈으로 열린다
  const left = DATA.find((m) => m.이름 === '메시와 아르헨티나의 월드컵 우승').자리들; await p.goto(origin + '/v51/vip/?v=' + left[0].id, { waitUntil: 'load' }); await until(p, () => window.vip?.s.state === 'seat' && vip.s.ready); assert.equal(await p.evaluate((v) => vip.seats().some((s) => s.v === v), SEAT), false); await kept(p, '남은 눈', false);
  // 나의 공간의 [체험]
  await p.goto(origin + '/v51/space', { waitUntil: 'load' }); await until(p, () => typeof Space51 === 'object' && typeof Store === 'object' && Store.nick === 'tester_a'); await p.evaluate(() => Space51.near()); await p.locator('.my11Tk').first().waitFor(); assert.equal(await p.locator('.my11Tk').count(), 1); await kept(p, '나의 공간', false);
  // 다른 기기에도 넷이 다 온다
  const B = await visitor(browser, origin, { as: 'subject-a', width: 390, height: 844 }); await until(B.p, () => JSON.parse(localStorage.getItem('vip1633.moments') || '[]').length === 4); await kept(B.p, '다른 기기', false);
  assert.deepEqual([...errors, ...B.errors], []);
});
