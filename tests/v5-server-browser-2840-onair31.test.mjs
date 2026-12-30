// #3376 방송국: 서버 답을 기다리는 중 / 공연 자료를 못 받음 / 기능 꺼짐을 '아직 없다'와 나눈다.
//   세 경우를 먼저 재현하고, 고친 뒤에는 두 화면 크기에서 팀 고르기 · 정렬 · 더 보기 · 공감을 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { opts, until, start, visitor } from './helpers/v51-vip.mjs';

const ONAIR = '/v51/vip/onair/';
const DATA = JSON.parse(readFileSync(new URL('../public/v51/vip/data.json', import.meta.url), 'utf8')).무대;
const SHOW = DATA.find((m) => !m.종류 && m.묶음 === '멤버' && m.누구 === '에이티즈' && m.자리들.length > 5);
const STAGE = SHOW.자리들[0].id, CUT = [0, 120, 300].map((t, i) => t + '~' + SHOW.자리들[i].id).join('.') + '.600';
const EDIT = '/v51/vip/edit/?cut=' + STAGE + '&c=' + CUT;
const cards = (p) => p.locator('#cast .card h3').allTextContents();
// 첫 공연의 자리를 하나 골라 방송을 하나 내보낸다(정렬·더 보기·공감 시험의 바탕).
const makeCast = async (browser, origin, title) => {
  const A = await visitor(browser, origin, { as: 'subject-a' });
  await A.p.goto(origin + EDIT); await A.p.locator('#title').waitFor();
  await A.p.locator('#title').fill(title); await A.p.locator('#open').setChecked(true); await A.p.locator('#save').click();
  await A.p.waitForURL('**/onair/?id=ed.*'); return A;
};

test('#3376 서버 답이 오기 전에 정렬을 누르면: 기다리는 중을 "아직 없다"로 보여 주지 않는다', opts(150000), async (t) => {
  const { browser, origin } = await start(t), A = await makeCast(browser, origin, '기다림 방송');
  const { ctx, p, errors } = await visitor(browser, origin, { as: 'subject-b', width: 1366, height: 900 });
  let hold; const release = new Promise((r) => { hold = r; });
  await p.route((u) => u.pathname === '/api/v5/casts' && !u.search, async (r) => { await release; await r.continue(); });
  await p.goto(origin + ONAIR, { waitUntil: 'commit' });
  await p.locator('#sort button[data-k=heart]').waitFor({ state: 'visible', timeout: 20000 });
  await p.locator('#sort button[data-k=heart]').click();
  assert.equal(await p.locator('#cast .none').count(), 0, '답을 기다리는 동안 빈 목록 안내가 없다');
  assert.equal(await p.locator('#cast .card').count(), 0, '답이 오기 전에는 카드도 없다');
  hold();
  await p.locator('#cast .card').first().waitFor({ timeout: 20000 });
  assert.deepEqual(await cards(p), ['기다림 방송'], '답이 오면 방송이 보인다');
  assert.deepEqual(errors, []);
  await ctx.close(); await A.ctx.close();
});

test('#3376 공연 자료(목록 파일)를 못 받으면: 방송이 있어도 "아직 없다"가 아니라 못 불러왔다고 한다', opts(150000), async (t) => {
  const { browser, origin } = await start(t), A = await makeCast(browser, origin, '자료 실패 방송');
  const { ctx, p, errors } = await visitor(browser, origin, { as: 'subject-b' });
  await p.route('**/v51/vip/data.json', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));
  await p.goto(origin + ONAIR, { waitUntil: 'commit' });
  await p.locator('#cast .none').waitFor({ timeout: 20000 });
  const text = await p.locator('#cast .none').innerText();
  assert.match(text, /불러오지 못했어요/, '공연 자료를 받지 못한 것을 알린다');
  assert.doesNotMatch(text, /러비들이 내보낸 방송이 여기에 모여요/, '방송이 없다고 하지 않는다');
  assert.deepEqual(errors, []);
  await ctx.close(); await A.ctx.close();
});

test('#3376 처음 확인은 켜졌지만 본 조회가 on:false: 기능 꺼짐으로 공연 목록으로 돌아간다', opts(150000), async (t) => {
  const { browser, origin } = await start(t), { ctx, p, errors } = await visitor(browser, origin, { as: 'subject-a' });
  await p.route((u) => u.pathname === '/api/v5/casts' && u.searchParams.get('stage'), (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"on":true,"casts":[]}' }));
  await p.route((u) => u.pathname === '/api/v5/casts' && !u.search, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"on":false,"casts":[]}' }));
  await p.goto(origin + ONAIR, { waitUntil: 'commit' });
  await p.waitForURL('**/v51/vip/?list=1', { timeout: 20000 });
  assert.equal(await p.locator('#cast .none').count(), 0, '빈 목록 안내 없이 나간다');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('#3376 두 화면 크기에서: 팀 고르기 · 정렬 · 더 보기 · 공감이 그대로 된다', opts(200000), async (t) => {
  const S1 = DATA.find((m) => !m.종류 && m.묶음 === '멤버' && m.누구 === '에이티즈' && m.자리들.length > 5);
  const S2 = DATA.find((m) => !m.종류 && m.묶음 === '멤버' && m.누구 === '방탄소년단' && m.자리들.length > 5);
  const cutOf = (S) => [0, 120, 300].map((s, i) => s + '~' + S.자리들[i].id).join('.') + '.600';
  for (const [width, height] of [[1366, 900], [390, 844]]) {
    const { server, browser, origin } = await start(t), A = await visitor(browser, origin, { as: 'subject-a' });
    for (let i = 0; i < 14; i += 1) {
      const S = i % 2 ? S2 : S1;
      await server.editsRepo.add({ productId: 'lovetree', id: 'ed.' + 'a'.repeat(21) + String(i).padStart(3, '0'), subjectId: 'subject-a', stage: S.자리들[0].id, song: S.이름, title: '방송 ' + String(i + 1).padStart(2, '0'), cut: cutOf(S), open: true, most: 200 });
    }
    await A.ctx.close();
    const { ctx, p, errors } = await visitor(browser, origin, { as: 'subject-b', width, height });
    await p.goto(origin + ONAIR); await p.locator('#cast .card').first().waitFor({ timeout: 20000 });
    assert.equal(await p.locator('#cast .card').count(), 12, width + ': 처음 열두 개');
    assert.equal(await p.locator('#teams button').count(), 3, width + ': 모두와 두 팀');
    await p.locator('#cast .more9').click();
    assert.equal(await p.locator('#cast .card').count(), 14, width + ': 더 보기 누르면 열네 개');
    await p.locator('#teams button').nth(1).click();
    assert.equal(await p.locator('#cast .card').count(), 7, width + ': 팀을 고르면 그 팀만');
    await p.locator('#teams button').first().click();
    await p.locator('#sort button[data-k=new]').click();
    const one = p.locator('#cast .card').first(), title = await one.locator('h3').textContent();
    const h = one.locator('.heart'); await h.click();
    await until(p, () => document.querySelectorAll('#cast .heart[aria-pressed=true]').length === 1);
    assert.match(await h.innerText(), /공감 1/, width + ': 공감이 눌린다');
    await p.locator('#sort button[data-k=heart]').click();
    assert.equal(await p.locator('#cast .card').first().locator('h3').textContent(), title, width + ': 공감 많은 순으로 맨 위에');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), width + ': 가로 넘침 0');
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});
