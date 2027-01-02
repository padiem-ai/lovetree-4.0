// #3376 방송국 · 내 방송 · 다음 공연 투표 · 공연 요청 · 단짝의 수 · 추천 트리 즐겨찾기: 서버가 켜졌을 때와 꺼졌을 때, 손님과 회원, 차단한 사이.
//   서버는 운영과 같은 코드(메모리 저장소)이고 재생기는 가짜다. 바깥으로 나가지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { opts, until, start, visitor, list, sit, local } from './helpers/v51-vip.mjs';

const DATA = JSON.parse(readFileSync(new URL('../public/v51/vip/data.json', import.meta.url), 'utf8')).무대, NEXT = JSON.parse(readFileSync(new URL('../public/v51/vip/next.json', import.meta.url), 'utf8'));
const SHOW = DATA.find((m) => !m.종류 && m.묶음 === '멤버' && m.누구 === '에이티즈' && m.자리들.length > 5), STAGE = SHOW.자리들[0].id;
const CUT = [0, 120, 300].map((t, i) => t + '~' + SHOW.자리들[i].id).join('.') + '.600', EDIT = '/v51/vip/edit/?cut=' + STAGE + '&c=' + CUT, ONAIR = '/v51/vip/onair/';
const P = 'lovetree';
const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), shown = (p, sel) => p.locator(sel).filter({ visible: true }).count();
const cards = (p) => p.locator('#cast .card h3').allTextContents(), onair = async (p, origin) => { await p.goto(origin + ONAIR); await p.locator('#pals .card').first().waitFor(); };
const save = async (p, title, open) => { await p.locator('#title').waitFor(); await p.locator('#title').fill(title); await p.locator('#open').setChecked(open); await p.locator('#save').click(); };
const clear = (p, sel) => p.evaluate((sel) => { const e = document.querySelector(sel), see = document.getElementById('see'); if (!e) return; e.scrollIntoView({ block: 'center' }); if (!see) return; const r = e.getBoundingClientRect(), s = see.getBoundingClientRect(), cs = getComputedStyle(see); if ((cs.position === 'sticky' || cs.position === 'fixed') && r.top < s.bottom + 8) window.scrollBy(0, r.top - (s.bottom + 12)); }, sel);
const hall = async (p, origin) => { await p.goto(origin + '/v51/vip/?v=' + SHOW.자리들[1].id); await until(p, () => window.vip?.s.state === 'seat' && vip.s.ready && !vip.s.busy); await p.locator('#seat .vx').click(); await until(p, () => vip.s.state === 'hall' && !vip.s.busy); };

test('#3376 표가 아직 없으면: 단추도 자리도 보이지 않고, 주소로 와도 공연 목록으로 돌아간다', opts(150000), async (t) => {
  const { browser, origin } = await start(t, { noTables: true });
  for (const as of ['', 'subject-a']) {
    const { ctx, p, errors } = await visitor(browser, origin, { as });
    assert.equal(await p.locator('#doors button').count(), 4); for (const gone of ['#tkEdits', '#askB', '#askB2']) assert.equal(await shown(p, gone), 0, gone);
    for (const to of [ONAIR, EDIT, '/v51/vip/edit/']) { await p.goto(origin + to); await p.waitForURL('**/v51/vip/?list=1'); await list(p); }
    await sit(p); await p.locator('#more').click(); assert.equal(await shown(p, '#give'), 0);
    const units = await p.evaluate(async () => (await import('/v51/learn/learn.js'), Learn51.ORDER)); assert.ok(units.length > 20 && !units.includes('onair') && !units.includes('edit'), '배우기 목록에도 없다');
    if (as) { await p.goto(origin + '/v51/trees'); await p.locator('#trBody .vCard').first().waitFor(); assert.equal(await p.evaluate(async () => (await import('/v51/shelf-star.js')).live()), false); assert.equal(await p.locator('#trBody .cover[data-k^="s"] .trStar').count(), 0); }
    assert.deepEqual(errors, []); await ctx.close();
  }
});

test('#3376 방송국: 회원이 내보낸 방송을 다른 회원이 보고 공감하며, 손님에게는 회원의 방송이 가지 않고, 차단한 사이에서는 보이지 않는다', opts(200000), async (t) => {
  const { server, browser, origin } = await start(t), A = await visitor(browser, origin, { as: 'subject-a' }), B = await visitor(browser, origin, { as: 'subject-b', width: 390, height: 844 }), G = await visitor(browser, origin);
  await onair(G.p, origin); assert.equal(await G.p.evaluate(() => getComputedStyle(document.querySelector('.h9l span')).color), 'rgb(201, 196, 210)'); await G.p.locator('#guide').click(); await G.p.locator('#learn').waitFor(); assert.deepEqual(await G.p.evaluate(() => [Learn51.id, Learn51.ORDER.filter((k) => k === 'onair' || k === 'edit').length]), ['onair', 2]); await G.p.keyboard.press('Escape'); await until(G.p, () => !document.querySelector('#learn'));
  await A.p.goto(origin + EDIT); await save(A.p, '나만 볼 것', false); await A.p.locator('#msg', { hasText: '나만 보게 저장했어요' }).waitFor(); await A.p.goto(origin + EDIT); await save(A.p, '첫 방송', true); await A.p.waitForURL('**/onair/?id=ed.*'); await A.p.locator('#cast .card.new9').waitFor();
  assert.deepEqual(await cards(A.p), ['첫 방송'], '나만 보기로 둔 것은 방송국에 없다'); assert.equal(await A.p.locator('#cast .heart').count(), 0, '내 방송에는 공감 단추가 없다');
  await onair(B.p, origin); assert.deepEqual(await cards(B.p), ['첫 방송']); assert.equal(await B.p.locator('#cast .by').innerText(), 'tester_a PD'); const h = B.p.locator('#cast .heart'); await h.click(); await until(B.p, () => document.querySelector('#cast .heart').getAttribute('aria-pressed') === 'true'); assert.equal((await h.innerText()).trim(), '공감 1');
  assert.equal(await B.p.locator('#pals .heart').count(), 0, '캐릭터의 방송에는 공감을 붙이지 않는다'); assert.ok(await wide(B.p));
  await onair(G.p, origin); assert.deepEqual(await cards(G.p), []); assert.equal(await G.p.locator('#cast .none').count(), 1); assert.equal(await G.p.locator('#pals .card').count(), 9);
  // 방송을 열면 보던 순서로 시작할 수 있고, 돌아가는 곳은 방송국이다
  await B.p.locator('#cast .see').click(); await B.p.locator('#gift').waitFor(); await B.p.locator('#gift .gb9').click(); await B.p.waitForURL('**' + ONAIR); await B.p.locator('#pals .card').first().waitFor();
  await server.communityRepo.blockOwner({ productId: P, blockerSubjectId: 'subject-a', blockedSubjectId: 'subject-b' }); await onair(B.p, origin); assert.deepEqual(await cards(B.p), [], '차단한 사이'); await onair(A.p, origin); assert.deepEqual(await cards(A.p), ['첫 방송']);
  // 나의 공간의 [체험]에 둘 다 있다
  await A.p.goto(origin + '/v51/space'); const got = await A.p.evaluate(async () => (await (await import('/v51/nearlog.js')).data()).edits.map((x) => x.title)); assert.deepEqual(got.sort(), ['나만 볼 것', '첫 방송']);
  for (const v of [A, B, G]) { assert.deepEqual(v.errors, []); await v.ctx.close(); }
});

test('#3376 서버가 잠깐 답하지 못하면: 방송국과 내 방송은 말없이 공연 목록으로 보내지 않고 못 불러왔다고 말하며, 고치던 방송을 빈 것으로 덮지 않는다', opts(150000), async (t) => {
  const { server, browser, origin } = await start(t), A = await visitor(browser, origin, { as: 'subject-a' }), { p } = A;
  await p.goto(origin + EDIT); await save(p, '내보낸 방송', true); await p.waitForURL('**/onair/?id=ed.*'); const id = new URL(p.url()).searchParams.get('id'), was = () => server.editsRepo.mine({ productId: P, subjectId: 'subject-a', limit: 9 });
  const before = JSON.stringify(await was()), busy = { status: 429, contentType: 'application/json', body: '{"error":{"code":"rate_limited","message":"잠시 뒤에 다시 해 주세요."}}' };
  for (const how of [(r) => r.fulfill(busy), (r) => r.abort()]) {
    A.setLocalRoute((r, u) => /\/api\/v5\/(casts|fan-seats|edits)/.test(u.pathname) ? how(r) : undefined);
    await onair(p, origin); assert.equal(new URL(p.url()).pathname, ONAIR); assert.match(await p.locator('#cast .none').innerText(), /불러오지 못했어요/);
    await p.goto(origin + EDIT + '&e=' + id); await p.locator('#list .none').waitFor(); assert.match(await p.locator('#list .none').innerText(), /불러오지 못했어요/); assert.equal(await shown(p, '#save'), 0, '이름과 [방송하기]를 모르는 채로 고치게 하지 않는다');
    A.setLocalRoute(null);
  }
  await p.goto(origin + EDIT + '&e=' + id); await p.locator('#title').waitFor(); assert.deepEqual([await p.locator('#title').inputValue(), await p.locator('#open').isChecked()], ['내보낸 방송', true]); assert.equal(JSON.stringify(await was()), before);
  await A.ctx.close();
});

test('#3376 내 방송: 손님 것은 이 기기에만 있고, 들어오면 나만 보기로 계정에 옮겨지며, 고치고 거둘 수 있다', opts(150000), async (t) => {
  const { server, browser, origin } = await start(t);
  for (const width of [1366, 390]) {
    const { ctx, p, errors, login } = await visitor(browser, origin, { width, height: 844 }), title = '손님 방송 ' + width, sent = []; p.on('request', (r) => { if (r.method() !== 'GET') sent.push(r.url()); });
    await p.goto(origin + EDIT); await save(p, title, true); await until(p, () => /vip1633/.test(Object.keys(localStorage).join()) && !!localStorage.getItem('vip1633.edits')); assert.ok((await local(p, 'vip1633.edits')).includes(title)); assert.deepEqual(sent.filter((u) => u.includes('/edits')), []); assert.ok(await wide(p));
    await login('subject-a'); await list(p); await p.goto(origin + '/v51/vip/edit/'); await p.locator('.edB', { hasText: title }).waitFor(); await until(p, () => localStorage.getItem('vip1633.edits') === '[]');
    const row = (await server.editsRepo.mine({ productId: P, subjectId: 'subject-a', limit: 50 })).rows.find((x) => x.title === title); assert.equal(row.open, false, '남에게 보이는 일은 다시 누를 때만 한다');
    await p.locator('.edB', { hasText: title }).locator('.ed').click(); await p.waitForURL('**&e=ed.*'); await p.locator('#bar button').nth(1).click(); await p.locator('#one .row button').last().click(); await p.locator('#save').click(); await p.locator('#msg', { hasText: '나만 보게 저장했어요' }).waitFor();
    const now = (await server.editsRepo.mine({ productId: P, subjectId: 'subject-a', limit: 50 })).rows.filter((x) => x.title === title); assert.equal(now.length, 1, '고치면 새로 늘지 않는다'); assert.equal(now[0].cut.split('.').length, 3, '칸 하나를 뺐다');
    await p.goto(origin + '/v51/vip/edit/'); const x = p.locator('.edB', { hasText: title }).locator('.x'); await x.click(); await x.click(); await until(p, (title) => !document.getElementById('list').textContent.includes(title), title); assert.deepEqual(errors, []); await ctx.close();
  }
});

test('#3376 내 방송 누름 영역: 방송 보기·공개 설정·지우기 단추는 44px 이상이고 긴 제목 카드와 겹치지 않는다', opts(150000), async (t) => {
  const { server, browser, origin } = await start(t);
  const saveAt = async (p, title, open) => { await p.locator('#title').waitFor(); await p.locator('#title').fill(title); await clear(p, '#name label'); await p.locator('#open').setChecked(open); await clear(p, '#save'); await p.locator('#save').click(); };
  const geom = (row) => row.evaluate((wrap) => {
    const ed = wrap.querySelector('.ed'), x = wrap.querySelector('.x'), b = wrap.querySelector('b'), small = wrap.querySelector('small');
    const box = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
    const er = box(ed), xr = box(x), br = box(b), sr = box(small), ov = (a, c) => Math.max(0, Math.min(a.right, c.right) - Math.max(a.left, c.left)) * Math.max(0, Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top));
    const pts = [[xr.left + xr.width / 2, xr.top + xr.height / 2], [xr.left + 1, xr.top + xr.height / 2], [xr.right - 1, xr.top + xr.height / 2], [xr.left + xr.width / 2, xr.top + 1], [xr.left + xr.width / 2, xr.bottom - 1]];
    const card = document.elementFromPoint(er.left + 20, er.bottom - 20);
    return {
      xw: xr.width, xh: xr.height, text: x.textContent, xTitle: ov(xr, br), xSmall: ov(xr, sr), doc: document.documentElement.scrollWidth <= innerWidth,
      hits: pts.every(([px, py]) => { const hit = document.elementFromPoint(px, py); return !!hit && (hit === x || x.contains(hit)); }),
      card: !!card && (card === ed || ed.contains(card)) && !x.contains(card),
      inside: xr.left >= er.left - 1 && xr.right <= er.right + 1 && xr.top >= er.top - 1 && xr.bottom <= er.bottom + 1 && br.left >= er.left - 1 && br.right <= er.right + 1 && sr.left >= er.left - 1 && sr.right <= er.right + 1 && xr.left >= 0 && xr.right <= innerWidth,
      noClip: x.scrollWidth <= x.clientWidth + 1 && x.scrollHeight <= x.clientHeight + 1 && b.scrollWidth <= b.clientWidth + 1 && small.scrollWidth <= small.clientWidth + 1
    };
  });
  for (const [width, height] of [[1366, 900], [390, 844], [390, 640], [360, 640]]) {
    const { ctx, p, errors, login } = await visitor(browser, origin, { width, height }), title = ('손님 ' + width + ' 방송 가나다라마바사 아자차카타파하 가나다라마바사 아자차카타파').slice(0, 30), sent = []; p.on('request', (r) => { if (r.method() !== 'GET') sent.push(r.url()); });
    assert.equal(title.length, 30, '긴 제목은 최대 30자');
    await p.goto(origin + EDIT); await p.locator('#play').waitFor();
    const play = await p.evaluate(() => { const el = document.getElementById('play'), r = el.getBoundingClientRect(), s = document.getElementById('screen').getBoundingClientRect(), pts = [[r.left + r.width / 2, r.top + r.height / 2], [r.left + 1, r.top + r.height / 2], [r.right - 1, r.top + r.height / 2], [r.left + r.width / 2, r.top + 1], [r.left + r.width / 2, r.bottom - 1]]; return { w: r.width, h: r.height, inside: r.left >= s.left - 1 && r.right <= s.right + 1 && r.top >= s.top - 1 && r.bottom <= s.bottom + 1, hits: pts.every(([x, y]) => { const t = document.elementFromPoint(x, y); return !!t && (t === el || el.contains(t)); }) }; });
    assert.ok(play.w >= 44 && play.h >= 44 && play.inside && play.hits, '방송 보기는 44px 이상이고 잘리지 않는다');
    await clear(p, '#name label');
    const label = await p.evaluate(() => {
      const l = document.querySelector('#name label'), input = document.getElementById('open'), lr = l.getBoundingClientRect(), ir = input.getBoundingClientRect();
      const pts = [[lr.left + lr.width / 2, lr.top + lr.height / 2], [lr.left + 1, lr.top + lr.height / 2], [lr.right - 1, lr.top + lr.height / 2], [lr.left + lr.width / 2, lr.top + 1], [lr.left + lr.width / 2, lr.bottom - 1]];
      return { w: lr.width, h: lr.height, iw: ir.width, ih: ir.height, control: l.control === input, hits: pts.every(([x, y]) => { const t = document.elementFromPoint(x, y); return !!t && (t === l || l.contains(t)) && t.closest('label') === l; }) };
    });
    assert.ok(label.w >= 44 && label.h >= 44 && label.control && label.hits, '공개 설정 label은 44px 이상이고 같은 체크 상자를 누른다');
    assert.deepEqual([label.iw, label.ih], [21, 21], '체크 상자 그림 크기는 그대로다');
    const lb = await p.locator('#name label').boundingBox(), was = await p.locator('#open').isChecked();
    await p.mouse.click(lb.x + lb.width - 4, lb.y + lb.height / 2); await until(p, (was) => document.getElementById('open').checked !== was, was);
    await p.mouse.click(lb.x + lb.width - 4, lb.y + lb.height / 2); await until(p, (was) => document.getElementById('open').checked === was, was);
    await saveAt(p, title, true); await until(p, () => /vip1633/.test(Object.keys(localStorage).join()) && !!localStorage.getItem('vip1633.edits')); assert.ok((await local(p, 'vip1633.edits')).includes(title)); assert.deepEqual(sent.filter((u) => u.includes('/edits')), []); assert.ok(await wide(p));
    await login('subject-a'); await list(p); await p.goto(origin + '/v51/vip/edit/'); await p.locator('.edB', { hasText: title }).waitFor(); await until(p, () => localStorage.getItem('vip1633.edits') === '[]');
    const row = (await server.editsRepo.mine({ productId: P, subjectId: 'subject-a', limit: 50 })).rows.find((x) => x.title === title); assert.equal(row.open, false, '남에게 보이는 일은 다시 누를 때만 한다');
    const g = await geom(p.locator('.edB', { hasText: title })); assert.ok(g.xw >= 44 && g.xh >= 44 && g.hits && g.card && g.doc, '지우기는 44px 이상이고 카드와 누름 대상이 다르다'); assert.deepEqual([g.xTitle, g.xSmall], [0, 0], '긴 제목과 보조 문구를 가리지 않는다'); assert.ok(g.inside && g.noClip, '지우기와 긴 제목은 잘리지 않는다');
    await p.locator('.edB', { hasText: title }).locator('.ed').click(); await p.waitForURL('**&e=ed.*'); await p.locator('#bar button').nth(1).click(); await p.locator('#one .row button').last().click(); await saveAt(p, title, false); await p.locator('#msg', { hasText: '나만 보게 저장했어요' }).waitFor();
    const now = (await server.editsRepo.mine({ productId: P, subjectId: 'subject-a', limit: 50 })).rows.filter((x) => x.title === title); assert.equal(now.length, 1, '고치면 새로 늘지 않는다'); assert.equal(now[0].cut.split('.').length, 3, '칸 하나를 뺐다');
    await p.goto(origin + '/v51/vip/edit/'); const x = p.locator('.edB', { hasText: title }).locator('.x');
    const n = await geom(p.locator('.edB', { hasText: title })); assert.ok(n.xw >= 44 && n.xh >= 44 && n.hits && n.card && n.doc && n.inside && n.noClip && n.xTitle === 0 && n.xSmall === 0, '긴 제목 카드의 지우기');
    await x.click(); await p.locator('.edB', { hasText: title }).locator('.x', { hasText: '정말 지울까요?' }).waitFor();
    const c = await geom(p.locator('.edB', { hasText: title })); assert.ok(c.text === '정말 지울까요?' && c.xw >= 44 && c.xh >= 44 && c.hits && c.card && c.doc, '확인 상태에서도 44px 이상이고 카드와 구분된다'); assert.deepEqual([c.xTitle, c.xSmall], [0, 0], '확인 문구가 제목과 보조 문구를 가리지 않는다'); assert.ok(c.inside && c.noClip, '확인 상태에서도 잘리지 않는다');
    await x.click(); await until(p, (title) => !document.getElementById('list').textContent.includes(title), title); assert.deepEqual(errors, []); await ctx.close();
  }
});

test('#3376 투표와 요청: 세 개까지 뽑고, 표 수는 보이지 않으며, 요청은 내 것만 보이고, 손님에게는 들어오라고 말한다', opts(150000), async (t) => {
  const { server, browser, origin } = await start(t), A = await visitor(browser, origin, { as: 'subject-a', width: 390, height: 844 }), G = await visitor(browser, origin), { p } = A;
  await onair(p, origin); const b = (i) => p.locator('#next button').nth(i), on = () => p.locator('#next button[aria-pressed="true"]').count();
  for (let i = 0; i < 3; i++) { await b(i).click(); await until(p, (n) => document.querySelectorAll('#next button[aria-pressed="true"]').length === n, i + 1); } await b(3).click(); await p.locator('#msg.on', { hasText: '세 개까지' }).waitFor(); assert.equal(await on(), 3); await b(0).click(); await until(p, () => document.querySelectorAll('#next button[aria-pressed="true"]').length === 2);
  assert.equal(await p.locator('#next button').count(), NEXT.length); assert.ok(!/\d+표|\d+명/.test(await p.locator('#next').innerText()));
  await p.locator('#askI').fill('봄 공연을 열어 주세요'); await p.locator('#askF .yes').click(); await p.locator('#asks', { hasText: '봄 공연을 열어 주세요' }).waitFor(); assert.equal((await server.asksRepo.mine({ productId: P, subjectId: 'subject-a', limit: 9 })).rows?.length, 1);
  await onair(G.p, origin); await G.p.locator('#askI').fill('손님의 요청'); await G.p.locator('#askF .yes').click(); await G.p.locator('#msg.on', { hasText: '들어온' }).waitFor(); assert.equal(await G.p.locator('#asks .fanR').count(), 0); await G.p.locator('#next button').first().click(); assert.equal(await G.p.locator('#next button[aria-pressed="true"]').count(), 0);
  // 공연 목록에서도 같은 요청 창이 열린다
  await p.goto(origin + '/v51/vip/?list=1'); await list(p); await p.locator('#askB').click(); await p.locator('.ask9 input').fill('여름 공연'); await p.locator('.ask9 .big').click(); await p.locator('.ask9 h3', { hasText: '요청했어요' }).waitFor(); assert.equal((await server.asksRepo.mine({ productId: P, subjectId: 'subject-a', limit: 9 })).rows?.length, 2);
  for (const v of [A, G]) { assert.deepEqual(v.errors, []); await v.ctx.close(); }
});

test('#3376 추천 트리의 즐겨찾기: 다시 열어도 같은 트리에 남고, 목록의 차례를 뒤집어도 그 트리의 것이다', opts(150000), async (t) => {
  const { browser, origin } = await start(t), A = await visitor(browser, origin, { as: 'subject-a' }), { p } = A, sel = '#trBody .cover[data-k^="s"]';
  await p.goto(origin + '/v51/trees'); const card = p.locator(sel).filter({ has: p.locator('.trStar') }).first(); await card.waitFor(); const key = await card.getAttribute('data-k'), name = await card.locator('strong').innerText(); await card.locator('.trStar').click(); await until(p, (k) => document.querySelector('#trBody .cover[data-k="' + k + '"] .trStar').getAttribute('aria-pressed') === 'true', key);
  await p.reload(); await p.locator(sel).first().waitFor();
  const got = await p.evaluate(async () => { const F = await import('/v51/flow11.js'), S = await import('/v51/shelf-star.js'), a = await F.shelf(); SITE.trees.reverse(); const b = await F.shelf(); SITE.trees.reverse(); const own = (l) => Object.fromEntries(l.filter((t) => !t.crew).map((t) => [t.moments[0].momentKey, t.starKey])); return { on: a.filter((t) => S.has(t)).map((t) => t.name), keys: a.map((t) => t.starKey), a: own(a), b: own(b), moved: a.at(-1).key !== b.find((t) => t.starKey === a.at(-1).starKey).key }; });
  assert.deepEqual(got.on, [name]); assert.equal(new Set(got.keys).size, got.keys.length, '열쇠가 겹치지 않는다'); assert.ok(got.keys.every((k) => /^[A-Za-z0-9_-]{1,64}$/.test(k))); assert.deepEqual(got.a, got.b); assert.equal(got.moved, true, '번호는 바뀌었다');
  assert.deepEqual(A.errors, []); await A.ctx.close();
});

test('#3376 단짝의 수: 다섯 명이 모이기 전에는 자리가 없고, 모이면 한 줄이며, 회원의 것만 적힌다', opts(120000), async (t) => {
  const { server, browser, origin } = await start(t), A = await visitor(browser, origin, { as: 'subject-a', width: 390, height: 844 }), { p } = A;
  const play = async () => { await p.goto(origin + '/v51/pal/'); for (let i = 0; i < 60 && !await p.locator('.end h1').count(); i++) { await p.locator('#pal button:visible').first().click(); await p.waitForTimeout(60); } await p.locator('.end h1').waitFor(); await p.waitForTimeout(600); };
  await play(); assert.equal(await p.locator('.end .cnt').count(), 0); const mine = await server.picksRepo.mine({ productId: P, subjectId: 'subject-a', kind: 'pal' }); assert.equal(mine.items.length, 1);
  for (let i = 0; i < 5; i++) await server.picksRepo.add({ productId: P, subjectId: 'more-' + i, kind: 'pal', item: 'heart', most: 1, only: true });
  await play(); assert.match(await p.locator('.end .cnt').innerText(), /^6명이 했고, 지금까지 제일 많이 고른 단짝은 로지 \([56]명\)$/); assert.deepEqual(A.errors, []); await A.ctx.close();
});

test('#3376 자리에서: 소리가 안 맞는 자리는 요청으로 가고, 내가 붙인 직캠은 확인 뒤에 모두의 자리가 되며, 기록이 없던 회원의 첫 저장도 이어진다', opts(150000), async (t) => {
  const { server, browser, origin } = await start(t, { needsRecord: true }), A = await visitor(browser, origin, { as: 'subject-b' }), { p } = A;
  await p.goto(origin + EDIT); await save(p, '첫 저장', false); await p.locator('#msg', { hasText: '나만 보게 저장했어요' }).waitFor();
  await p.goto(origin + '/v51/vip/?v=' + SHOW.자리들[1].id); await until(p, () => window.vip?.s.state === 'seat' && vip.s.ready && !vip.s.busy); await p.locator('#more').click(); await p.locator('#tOff').click(); await until(p, async () => (await (await fetch('/api/v5/show-asks')).json()).asks?.length === 1);
  assert.equal((await server.asksRepo.mine({ productId: P, subjectId: 'subject-b', limit: 9 })).rows[0].kind, 'sync');
  const made = await p.evaluate(async (stage) => (await VipPost.call('POST', '/api/v5/fan-seats', { stage, video: 'fancam00001', title: '왼쪽 자리', song: '노래', gap: 1.5, own: true })), STAGE); assert.ok(made);
  const G = await visitor(browser, origin), seats = () => G.p.evaluate(async (stage) => { const l = await (await import('/v51/vip/cut9.js')).shows(); return l.find((x) => x.자리들[0].id === stage).자리들.filter((x) => x.id === 'fancam00001').map((x) => [x.자리, x.차이]); }, STAGE);
  await G.p.goto(origin + ONAIR); await G.p.locator('#pals .card').first().waitFor(); assert.deepEqual(await seats(), [], '확인 전에는 나만 안다');
  const row = (await server.seatsRepo.all({ productId: P, state: 'wait', limit: 9 })).rows[0]; await server.seatsRepo.judge({ productId: P, id: row.id, state: 'ok', at: new Date().toISOString() });
  await G.p.reload(); await G.p.locator('#pals .card').first().waitFor(); assert.deepEqual(await seats(), [['왼쪽 자리', 1.5]]);
  // 폰에서 처음 앉아 [눕혀서 보기] 안내가 나와 있거나 다른 말이 떠 있어도, 누른 것의 답이 보인다. 답이 사라지면 떠 있던 말이 돌아온다
  const F = await visitor(browser, origin, { width: 390, height: 844 }), said = F.p.locator('.tipB', { hasText: '별명으로 들어온 다음에' }), msg = () => F.p.locator('#msg').evaluate((e) => getComputedStyle(e).display);
  await F.p.goto(origin + '/v51/vip/?v=' + SHOW.자리들[1].id); await F.p.locator('#msg button').waitFor({ state: 'attached', timeout: 20000 }); await F.p.locator('.turnTip').waitFor({ state: 'attached', timeout: 20000 });
  const off = async () => { await F.p.locator('#tOff').click(); await said.waitFor(); };
  await F.p.locator('#more').click(); await off(); assert.equal(await F.p.locator('.turnTip').count(), 0); await said.waitFor({ state: 'detached' });
  await F.p.evaluate(() => { document.getElementById('msg').textContent = '떠 있던 말'; }); await off(); assert.equal(await msg(), 'none');
  await said.waitFor({ state: 'detached' }); assert.equal(await msg(), 'flex'); assert.deepEqual(F.errors, []); await F.ctx.close();
  for (const v of [A, G]) { assert.deepEqual(v.errors, []); await v.ctx.close(); }
});

test('#3376 속마음: [나만 보기]는 모두의 속마음 자리로 가지 않고, [모두에게 보이기]만 다른 회원에게 보이며, 캐릭터와 회원이 구분되고, 공감 · 신고 · 차단이 맞는다', opts(200000), async (t) => {
  const { server, browser, origin } = await start(t), A = await visitor(browser, origin, { as: 'subject-a' }), B = await visitor(browser, origin, { as: 'subject-b', width: 390, height: 844 }), G = await visitor(browser, origin, { width: 390, height: 844 }), sent = [];
  A.p.on('request', (r) => { if (r.method() !== 'GET' && !r.url().endsWith('/api/v5/keep')) sent.push(r.postData() || ''); });
  const say = async (v) => { await hall(v.p, origin); await v.p.locator('#hallSay').click(); await v.p.locator('#says9 .syOpen').waitFor(); await v.p.locator('#says9 h3').waitFor(); }, two = (p) => p.locator('#says9 .syOpen button').evaluateAll((l) => l.map((b) => b.getAttribute('aria-pressed'))), said = (p, text) => p.locator('#says9 .sySt', { hasText: text }).waitFor(), rows = (p) => p.locator('#says9 .syOne:has(.syA)');
  const { p } = A; await say(A); assert.deepEqual(await two(p), ['true', 'false'], '처음에는 나만 본다'); await p.locator('#says9 .syOpen button').last().click(); await said(p, '한 줄 적으면'); await p.locator('#says9 textarea').fill('나만 아는 말'); await said(p, '저장했어'); assert.deepEqual(sent.filter((x) => x.includes('나만 아는 말')), []);
  await p.locator('#says9 textarea').fill('모두에게 하는 말'); await p.locator('#says9 .syFs button').first().click(); await p.locator('#says9 .syOpen button').last().click(); await p.locator('#says9 .syOne', { hasText: '모두에게 하는 말' }).waitFor(); assert.equal(await p.locator('#says9 .syOne .syH b').first().innerText(), '나'); assert.equal(await rows(p).count(), 0, '내 것과 캐릭터의 것에는 공감도 신고도 없다');
  await say(B); await rows(B.p).first().waitFor(); assert.equal(await rows(B.p).count(), 1); assert.equal(await rows(B.p).locator('.syH b').innerText(), 'tester_a'); assert.equal(await rows(B.p).locator('.syH small').count(), 0); assert.equal(await rows(B.p).locator('.syF').innerText(), '설렘'); const pals = B.p.locator('#says9 .syOne:not(:has(.syA))'); assert.ok(await pals.count() > 0); assert.equal(await pals.count(), await pals.locator('.syH small', { hasText: '러브트리 캐릭터' }).count(), '캐릭터는 모두 밝힌다'); assert.ok(await wide(B.p));
  await rows(B.p).locator('.syL').click(); await until(B.p, () => document.querySelector('.syL').getAttribute('aria-pressed') === 'true'); assert.equal(await rows(B.p).locator('.syL').innerText(), '♥ 공감 1');
  await say(G); assert.equal(await rows(G.p).count(), 0, '손님에게 회원의 글은 가지 않는다'); await G.p.locator('#says9 textarea').fill('손님의 말'); await G.p.locator('#says9 .syOpen button').last().click(); await said(G.p, '별명으로 들어오면'); assert.deepEqual(await two(G.p), ['true', 'false'], '보이지 않으면 보인다고 하지 않는다');
  // 차단한 사이, 나만 보기로 되돌리기, 신고
  await server.communityRepo.blockOwner({ productId: P, blockerSubjectId: 'subject-b', blockedSubjectId: 'subject-a' }); await say(B); assert.equal(await rows(B.p).count(), 0); await server.communityRepo.unblockOwner({ productId: P, blockerSubjectId: 'subject-b', blockedSubjectId: 'subject-a' });
  await say(B); await rows(B.p).locator('.syR').click(); assert.equal(await rows(B.p).locator('.syW button').count(), 5); await rows(B.p).locator('.syW button').last().click(); await B.p.locator('#says9', { hasText: '신고했어' }).waitFor(); await say(B); assert.equal(await rows(B.p).count(), 0);
  await say(A); assert.deepEqual(await two(p), ['false', 'true'], '다시 열어도 그대로'); assert.equal(await p.locator('#says9 textarea').inputValue(), '모두에게 하는 말'); const gone = p.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().includes('show-says')); await p.locator('#says9 .syOpen button').first().click(); assert.equal((await gone).status(), 200); assert.deepEqual(await two(p), ['true', 'false']); assert.equal(await p.locator('#says9 textarea').inputValue(), '모두에게 하는 말', '내 기기의 글은 남는다');
  for (const v of [A, B, G]) { assert.deepEqual(v.errors, []); await v.ctx.close(); }
});

test('#3376 속마음을 못 보냈을 때: 보인다고 하지 않고 다음에 열 때 보내며, 표가 없으면 고르는 단추도 없다', opts(120000), async (t) => {
  const { browser, origin } = await start(t), A = await visitor(browser, origin, { as: 'subject-a' }), { p } = A, go = async (q, base) => { await hall(q, base); await q.locator('#hallSay').click(); await q.locator('#says9 h3').waitFor(); };
  await go(p, origin); await p.locator('#says9 .syOpen').waitFor(); let blocked = 0; A.setLocalRoute((r, u) => { if (u.pathname === '/api/v5/show-says' && r.request().method() === 'PUT') { blocked++; return r.abort(); } }); await p.locator('#says9 textarea').fill('늦게 가는 말'); await p.locator('#says9 .syOpen button').last().click(); await p.locator('#says9 .sySt', { hasText: '아직은 나만 보여' }).waitFor(); assert.ok(blocked > 0, '실제로 보내려던 요청을 막았다'); A.setLocalRoute(null);
  await go(p, origin); await p.locator('#says9 .syOne', { hasText: '늦게 가는 말' }).waitFor(); assert.deepEqual(A.errors, []); await A.ctx.close();
  const off = await start(t, { noTables: true }), C = await visitor(off.browser, off.origin, { as: 'subject-a' }); await go(C.p, off.origin); await C.p.waitForTimeout(500); assert.equal(await C.p.locator('.syOpen').count(), 0); assert.equal(await C.p.locator('.syA').count(), 0); await C.p.locator('#says9 textarea').fill('나만'); await C.p.locator('#says9 .sySt', { hasText: '저장했어' }).waitFor(); assert.deepEqual(C.errors, []); await C.ctx.close();
});
