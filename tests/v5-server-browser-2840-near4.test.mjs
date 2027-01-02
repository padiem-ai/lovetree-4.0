// #3376 다가가기 · 이해하기의 새 판: 도구 세 갈래, 제목 옆의 물음, 보면서 찾기, 멤버로 찾기, 이전 단추, 티켓북. 재생기는 가짜이고 바깥으로 나가지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { opts, until, start, visitor, list, sit, at, pick, said, local } from './helpers/v51-vip.mjs';

const DATA = JSON.parse(readFileSync(new URL('../public/v51/vip/data.json', import.meta.url), 'utf8')).무대;
const SHOW = DATA.find((m) => !m.종류 && m.묶음 === '멤버' && m.누구 === '에이티즈' && m.자리들.length > 5), MEMBER = SHOW.자리들.find((s) => s.자리 !== '전체').id, WHOLE = SHOW.자리들.find((s) => s.자리 === '전체')?.id;
const TALL = DATA.find((m) => m.이름 === '시리즈를 끝낸 3점').자리들[0].id, WIDE = DATA.find((m) => m.종류 === '알바').자리들[0].id;
const seated = (p) => until(p, () => vip.s.state === 'seat' && vip.s.ready && !vip.s.busy);
// 재생기 위에 걸친 것. 재생기는 200px 아래로 내려가지 않는다
const clash = (p, picks) => p.evaluate((picks) => { const f = document.querySelector('#screen iframe').getBoundingClientRect(), hit = (r) => Math.min(r.right, f.right) - Math.max(r.left, f.left) > 1 && Math.min(r.bottom, f.bottom) - Math.max(r.top, f.top) > 1; return [...(f.width < 199.5 || f.height < 199.5 ? ['작다 ' + f.width + 'x' + f.height] : []), ...[...document.querySelectorAll(picks)].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').filter((e) => { const g = document.createRange(); g.selectNodeContents(e); return hit(e.matches('.ttl *') ? g.getBoundingClientRect() : e.getBoundingClientRect()); }).map((e) => e.id || e.className)]; }, picks);

test('#3376 자리의 도구: 세 갈래로 묶이고, 아직 없는 것은 보이지 않으며, 제목 옆의 물음을 누르면 그 사람 이야기가 열린다', opts(120000), async (t) => {
  const { browser, origin } = await start(t);
  for (const [width, height] of [[1366, 900], [390, 844]]) {
    const { ctx, p, errors } = await visitor(browser, origin, { width, height }); await p.goto(origin + '/v51/vip/?v=' + MEMBER); await seated(p);
    await p.locator('#more').click(); assert.deepEqual(await p.locator('#tools .wg9:visible > b').allTextContents(), ['어떻게 볼까', '더 해 보기', '도움']); assert.deepEqual(await p.locator('#tools .wayA .tool:visible span').allTextContents(), ['내가', '저절로', '순서', '나란히']);
    for (const gone of ['속마음', '요청하기']) assert.equal(await p.locator('#tools').getByText(gone).filter({ visible: true }).count(), 0, '아직 없는 기능: ' + gone);
    assert.equal(await p.locator('#dance9').isVisible(), true, '따라 하기가 도구에 보인다');
    assert.equal(await p.locator('#invite9').isVisible(), true, '옆자리 초대가 도구에 보인다');
    await p.locator('#more').click(); const q = await p.locator('#seat .ttl').getAttribute('data-q'); assert.match(q, new RegExp(await p.locator('#sN').evaluate((e) => e.textContent.replace(/ 앞자리$/, ''))), '물음에 그 사람의 이름이 있다');
    await p.locator('#seat .ttl').click(); await p.locator('#pWho .knSay p').first().waitFor(); assert.equal(await p.locator('#pWho .knMe').first().innerText(), q); await p.locator('#pWho .x9').click(); assert.equal(await p.locator('#pWho').isVisible(), false); assert.deepEqual(errors, []); await ctx.close();
  }
});

test('#3376 첫눈에 반하기: 이름을 가린 동안에는 묻는 길도 이름을 말하지 않는다', opts(120000), async (t) => {
  const { browser, origin } = await start(t);
  for (const width of [1366, 390]) {
    const { ctx, p, errors } = await visitor(browser, origin, { width, height: 844 }); await p.goto(origin + '/v51/vip/?list=1&door=love'); await list(p); await p.locator('#tkList .tk:visible').first().click(); await seated(p); assert.equal(await p.locator('#sN').innerText(), '1번'); assert.equal(await p.locator('#seat .ttl').getAttribute('data-q'), null);
    await p.locator('#seat .ttl').click(); assert.equal(await p.evaluate(() => document.getElementById('seat').dataset.open), ''); await p.locator('#more').click(); assert.equal(await p.locator('#tWho').isVisible(), false);
    const names = SHOW.자리들.map((s) => s.자리).filter((n) => n !== '전체'), seen = await p.locator('#seat').innerText(); assert.deepEqual(names.filter((n) => n.length > 1 && seen.includes(n)), []); assert.deepEqual(errors, []); await ctx.close();
  }
});

test('#3376 보면서 찾기와 도구: 어느 크기에서도 재생기를 덮지 않고, 찾은 공연으로 바로 간다', opts(240000), async (t) => {
  const { browser, origin } = await start(t);
  for (const [width, height] of [[1920, 1080], [1366, 900], [1024, 768], [820, 1180], [390, 844], [844, 390]]) {
    const { ctx, p, errors } = await visitor(browser, origin, { width, height });
    for (const id of [MEMBER, WHOLE, TALL, WIDE].filter(Boolean)) {
      const say = width + 'x' + height + ' ' + id, open = async (b, pane) => { await p.locator(b).click(); await p.locator(pane).waitFor(); let bad; for (let i = 0; i < 12; i++) { bad = await clash(p, pane + ',#seat .ttl b,#seat .ttl span,#seat .bar .btn'); if (!bad.length) break; await p.waitForTimeout(150); } assert.deepEqual(bad, [], say + ' ' + pane); };
      await p.goto(origin + '/v51/vip/?v=' + id); await seated(p); await open('#more', '#side'); await p.locator('#more').click(); await open('.find9', '.pan9'); await p.locator('.px9').click(); assert.equal(await p.locator('.pan9').count(), 0); assert.deepEqual(await clash(p, '#seat .ttl b,#seat .ttl span,#seat .bar .btn'), [], say + ' 닫은 뒤');
    }
    await p.goto(origin + '/v51/vip/?v=' + MEMBER); await seated(p); await p.locator('.find9').click(); await p.locator('.pf9 input').fill('없는 공연 이름'); assert.equal(await p.locator('.fr9').count(), 0); assert.match(await p.locator('.pn9').innerText(), /아직 없어요$/);
    await p.locator('.pf9 input').fill('방탄소년단'); assert.ok((await p.locator('.fr9 b').first().innerText()).includes('방탄소년단')); await p.locator('.fr9').first().click(); await p.waitForURL((u) => /^\?v=/.test(u.search) && !u.search.includes(MEMBER)); await seated(p); assert.deepEqual(errors, []); await ctx.close();
  }
});

test('#3376 다가가기의 목록: 멤버로 찾으면 그 멤버의 공연만 남고, 차례가 정말 바뀌며, [이전]은 온 길을 되짚는다', opts(120000), async (t) => {
  const { browser, origin } = await start(t);
  for (const width of [1366, 390]) {
    const { ctx, p, errors } = await visitor(browser, origin, { width, height: 844 }), rows = () => p.locator('#tkList .tk:visible').evaluateAll((l) => l.map((e) => { const s = VIPL9.shows()[[...document.querySelectorAll('#tkList .tk')].indexOf(e)]; return [getComputedStyle(e).order | 0, s.who + ' ' + s.song]; }).sort((a, b) => a[0] - b[0]).map((x) => x[1])), all = (await rows()).length;
    await p.locator('.ddM9 .ddB').click(); await p.locator('.ddP input').fill('여상'); await p.locator('.ddL button', { hasText: /여상/ }).first().click(); await until(p, () => [...document.querySelectorAll('#tkList .tk')].some((e) => e.offsetWidth)); const some = await rows(); assert.ok(some.length > 0 && some.length < all && some.every((x) => /여상|에이티즈/.test(x)), some.slice(0, 5).join(' / '));
    await p.goto(origin + '/v51/vip/?list=1'); await list(p); const first = async (i) => { await p.locator('#tkSort button').nth(i).click(); return (await rows()).slice(0, 5).join('|'); }, seen = [await first(0), await first(1), await first(2)]; assert.equal(new Set(seen).size, 3, '차례마다 앞의 다섯이 다르다');
    for (const [b, box] of [['#tickets .vx', '#tickets']]) { const r = await p.locator(b).boundingBox(); assert.ok(r.height >= 44 && r.x < 40 && r.y < 40, box + ' 왼쪽 위'); }
    await p.locator('#tkSort button').first().click(); await sit(p); await p.locator('#seat .vx').click(); await until(p, () => vip.s.state === 'hall' && !vip.s.busy); await p.locator('#hall .vx').click(); await until(p, () => document.body.dataset.scr === 'tickets' && !vip.s.busy); await p.locator('#tickets .vx').click(); await p.waitForURL(/\/v51\/play/); assert.deepEqual(errors, []); await ctx.close();
  }
});

test('#3376 티켓북: 내 속마음은 나만 읽는 내 계정 기록으로만 가고, 티켓 그림에 넣고 뺄 수 있고, 나가면 비워진다', opts(150000), async (t) => {
  const { browser, origin } = await start(t, { noTables: true });
  for (const width of [1366, 390]) {
    const { ctx, p, errors } = await visitor(browser, origin, { as: 'subject-a', width, height: 844 }), sent = []; p.on('request', (r) => { if (r.method() !== 'GET') sent.push([new URL(r.url()).pathname, r.postData() || '']); });
    await sit(p); await at(p, 60 + (width < 700 ? 40 : 0)); await pick(p); await said(p, '내 트리에 담았어'); await p.goto(origin + '/v51/vip/?list=1'); await list(p); await until(p, () => !document.querySelector('.walGo').hidden); await p.locator('.walGo').click(); await p.locator('.tkWal').waitFor(); assert.equal(await p.locator('.tkWal h2').innerText(), '티켓북'); assert.equal(await p.locator('.wGuide span').count(), 3);
    for (const gone of ['모두에게 보이기', '공감', '신고']) assert.equal(await p.locator('button', { hasText: gone }).count(), 0, '아직 없는 기능: ' + gone);
    const box = p.locator('.wSay textarea').first(); await box.fill('심장이 멎는 줄 ' + width); await p.locator('.wSay small', { hasText: '저장했어' }).first().waitFor(); assert.ok((await local(p, 'vip1633.memos')).includes('심장이 멎는 줄 ' + width));
    await p.locator('.wSave').first().click(); await p.locator('.tkShC').waitFor(); await until(p, () => document.querySelector('.tkShC img').src.startsWith('data:image/')); const on = await p.locator('.tkShC img').getAttribute('src'); assert.equal(await p.locator('.tkSw').getAttribute('aria-pressed'), 'true'); await p.locator('.tkSw').click(); await until(p, (was) => document.querySelector('.tkShC img').src !== was, on); assert.equal(await p.locator('.tkSw').getAttribute('aria-pressed'), 'false');
    const x = await p.locator('.syX').boundingBox(); assert.ok(x.width >= 44 && x.height >= 44); await p.keyboard.press('Escape'); assert.equal(await p.locator('.tkSh').count(), 0); assert.equal(await p.locator('.tkWal').count(), 1, '공유 칸만 닫힌다'); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), width + ': 넘침 0');
    await p.goto(origin + '/v51/vip/?list=1'); await list(p); await p.locator('.walGo').click(); assert.equal(await p.locator('.wSay textarea').first().inputValue(), '심장이 멎는 줄 ' + width, '다시 열어도 있다'); await p.waitForTimeout(2500); assert.ok(sent.length > 0); { const to = [...new Set(sent.filter(([, b]) => b.includes('심장이 멎는 줄')).map(([path]) => path))]; assert.deepEqual(to, ['/api/v5/keep'], '나만 읽는 내 계정 기록으로만 간다'); }
    const q = await ctx.newPage(); await q.goto(origin + '/v51/'); await until(q, () => typeof Store !== 'undefined' && !!Store.leave); await q.evaluate(() => Store.leave()); await until(q, () => !(localStorage.getItem('vip1633.memos') || '').includes('심장이')); assert.deepEqual(errors, []); await ctx.close();
  }
});

test('#3376 티켓북의 모두의 속마음: 티켓북을 열 때 받고, 캐릭터의 말이라고 밝히며, 내 한 줄은 두 곳이 같다', opts(120000), async (t) => {
  const { browser, origin } = await start(t);
  for (const width of [1366, 390]) {
    const { ctx, p, errors } = await visitor(browser, origin, { as: 'subject-a', width, height: 844 }), got = []; p.on('request', (r) => { if (/says/.test(new URL(r.url()).pathname)) got.push(r.url()); });
    await sit(p); await at(p, 60 + (width < 700 ? 40 : 0)); await pick(p); await said(p, '내 트리에 담았어'); await p.goto(origin + '/v51/vip/?list=1'); await list(p); assert.deepEqual(got, [], '열기 전에는 받지 않는다');
    await p.locator('.walGo').click(); const few = p.locator('.syFew').first(); await few.locator('p').nth(1).waitFor(); assert.equal(await few.locator('p').count(), 2); assert.match(await few.locator('> b').innerText(), /^모두의 속마음 \d+$/);
    await p.locator('.sayB').first().click(); const box = p.locator('#says9'); await box.locator('.syOne').first().waitFor(); const n = await box.locator('.syOne').count(); assert.ok(n >= 5); assert.equal(await box.locator('.syH small', { hasText: '러브트리 캐릭터' }).count(), n);
    const small = await box.locator('button').evaluateAll((l) => l.map((b) => { const r = b.getBoundingClientRect(), more = -2 * (parseFloat(getComputedStyle(b, '::after').top) || 0); return [r.width, r.height + more]; }).filter(([w, h]) => w < 44 || h < 44).length); assert.equal(small, 0); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('.syC').scrollWidth <= document.querySelector('.syC').clientWidth));
    await box.locator('textarea').fill('창에서 쓴 한 줄'); await p.keyboard.press('Escape'); assert.equal(await box.count(), 0); assert.equal(await p.locator('.tkWal').count(), 1, '말 창만 닫힌다'); assert.equal(await p.locator('.wSay textarea').first().inputValue(), '창에서 쓴 한 줄'); assert.equal(await p.evaluate(() => document.activeElement.className), 'sayB');
    assert.deepEqual(errors, []); await ctx.close();
  }
});

test('#3376 공연장과 공연 끝의 속마음: 적은 한 줄과 느낌이 두 곳에서 같고, 나만 읽는 내 계정 기록으로만 가며, 아직 없는 단추는 없다', opts(120000), async (t) => {
  const { browser, origin } = await start(t, { noTables: true });
  for (const width of [1366, 390]) {
    const { ctx, p, errors } = await visitor(browser, origin, { as: 'subject-a', width, height: 844 }), sent = [], box = p.locator('#says9'); p.on('request', (r) => { if (r.method() !== 'GET') sent.push([new URL(r.url()).pathname, r.postData() || '']); });
    await sit(p); await p.locator('#seat .vx').click(); await until(p, () => vip.s.state === 'hall' && !vip.s.busy); await p.locator('#hallSay').click(); await box.waitFor(); await box.locator('textarea').fill('무대 한 줄 ' + width); await box.locator('.syFs button', { hasText: '멋짐' }).click(); await box.locator('.sySt', { hasText: '저장했어' }).waitFor();
    for (const gone of ['모두에게 보이기', '공감', '신고']) assert.equal(await box.locator('button', { hasText: gone }).count(), 0, '아직 없는 기능: ' + gone);
    await box.locator('.syX').click(); assert.equal(await box.count(), 0); await p.locator('#out').click(); await until(p, () => document.body.dataset.scr === 'exit' && !vip.s.busy);
    await p.locator('#exSay').click(); await box.waitFor(); assert.equal(await box.locator('textarea').inputValue(), '무대 한 줄 ' + width); assert.deepEqual(await box.locator('.syFs [aria-pressed=true]').allTextContents(), ['멋짐']);
    await box.locator('.syFs [aria-pressed=true]').click(); assert.equal(await box.locator('.syFs [aria-pressed=true]').count(), 0, '한 번 더 누르면 풀린다'); await p.waitForTimeout(1500); assert.deepEqual(sent.filter(([path, b]) => path !== '/api/v5/keep' && b.includes('무대 한 줄')), [], '나만 읽는 내 계정 기록 말고는 보내지 않는다'); assert.deepEqual(errors, []); await ctx.close();
  }
});
