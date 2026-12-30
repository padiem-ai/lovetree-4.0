// #3213 19 · 20 · 05 · 06 · 21 · 23: 내 메뉴 · 설정 · 종 · 공지사항 · 사용법 · 약관과 정책은 확정 디자인(v7.12)의 차례이고, 설정은 새로 고쳐도 남으며, 있던 기능은 전처럼 된다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startV5Server, SITE, ROOT, REQUIRE, page, device, saveTree, auditHitOwners, LANGS5, noThaiFont, Down } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';
import { press51 } from './helpers/v5-server-2840-tree.mjs';
import { turnTo, setAt, mineRow } from './helpers/v51-mine.mjs';
Down.show = true;      // 이 파일은 화면에서 내린 단추의 기능을 본다(코드는 그대로 있다)


const OPT = { skip: REQUIRE ? false : skip, timeout: 120000 };
async function start(t) {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
}
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 15000 });
const up = (p) => until(p, () => typeof Store === 'object' && document.documentElement.classList.contains('up'));
const go = async (dev, path = '/v51/') => { await dev.go(path); await up(dev.p); };
const open = async (p, ...to) => { await p.evaluate(() => Mine.open()); for (const k of to) await (await turnTo(p, '[data-to=' + k + ']')).click(); };
// 스위치가 있는 갈래로 가서 그 장까지 넘긴다
const IN = { '이어 보기': 'play', '흐르는 댓글': 'play', '만지는 소리': 'play', '영상 소리': 'play', '안내 리모네가 돌아다니게': 'pal', '구석에 덕질친구 두기': 'pal', 댓글: 'news', 공감: 'news', 퍼감: 'news', 팔로우: 'news' };
const sw = async (p, name) => { await setAt(p, IN[name]); return turnTo(p, p.locator('#mine .mnSw', { hasText: name })); };
const isOn = async (p, name) => (await (await sw(p, name)).getAttribute('aria-pressed')) === 'true';
const DOTS = '.mnDots button';      // 장을 나타내는 점은 디자인 크기 그대로 둔다. 같은 일을 하는 44px 단추(‹ 앞으로 · 다음 ›)가 양옆에 있다
// 공지 목록(29개)과 연결 대상은 제품 코드의 LIST 에서 읽는다(문구·제품 코드는 바꾸지 않는다)
const NOTICE_ROWS = (() => {
  const src = readFileSync(ROOT + 'public/v51/mymenu.js', 'utf8').split('LIST=[')[1].split('].map(')[0];
  return [...src.matchAll(/\['(\d{8}[a-z])','[^']+','[^']+','([^']*)'\]/g)].map((m) => ({ id: m[1], page: m[2] }));
})();
const NOTICE_IDS = NOTICE_ROWS.map((r) => r.id);
// 기준 main 6302207f 의 17개 ID 와의 차집합으로 신규 12개를 정한다(날짜로 판단하지 않는다)
const BASE_IDS = ['20261226c', '20261226b', '20261224j', '20261224e', '20261224c', '20261224d', '20261224b', '20261223c', '20261223e', '20261223a', '20261222i', '20261222h', '20261222g', '20261222e', '20261222d', '20261222c', '20261222b'];
const ADDED_IDS = NOTICE_IDS.filter((id) => !BASE_IDS.includes(id));
// 고정 대기 대신 실제로 선택된 장이 바뀌기를 기다린다(이동 실패·반복·건너뛰기를 그대로 잡는다)
const waitPage = (p, i) => p.waitForFunction((n) => {
  const b = document.querySelector('#mine .mnDots [aria-pressed=true]');
  return !!b && [...b.parentNode.children].indexOf(b) === n;
}, i, { timeout: 15000 });
const pageAt = (p) => p.locator('#mine .mnDots [aria-pressed=true]').evaluate((b) => [...b.parentNode.children].indexOf(b));
const noticeOpen = async (p) => {
  await p.evaluate(() => Mine.open('notice'));
  await p.waitForFunction(() => {
    const d = document.getElementById('mine');
    return d.open && d.dataset.page === 'notice' && d.querySelectorAll('.mnDots button').length > 1;
  });
};
// 장 점 전부와 양옆 단추의 실제 누름 칸(::after 확장 포함)을 세고, 단추 가장자리의 눌림 주인·겹침·넘침을 본다.
// 다음 단추의 표시 여부는 DOM 에서 독립적으로 읽으며, 검사 결과(audit.rows.length)로 역산하지 않는다
const noticeFoot = async (p) => {
  const audit = await p.evaluate(auditHitOwners, { within: '#mine', only: '.mnFoot button' });
  const info = await p.evaluate((rows) => {
    const d = document.getElementById('mine'), box = d.getBoundingClientRect();
    const dots = [...d.querySelectorAll('.mnDots button')];
    const prevEl = d.querySelector('.mnPrev'), nextEl = d.querySelector('.mnNext');
    const visible = (el) => !!el && !el.closest('[hidden], [inert]') && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility === 'visible' && el.getClientRects().length > 0;
    const rectOf = (el) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; };
    const eq = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 0.2);
    const matches = (el) => rows.filter((r) => eq(r.rect, rectOf(el))).length;
    const rowOf = (el) => rows.find((r) => eq(r.rect, rectOf(el)));
    const edge = (sel, hit, x) => {
      const el = d.querySelector(sel), top = document.elementFromPoint(x, hit[1] + hit[3] / 2);
      return { ok: !!top && (top === el || el.contains(top)), top: top ? top.tagName.toLowerCase() + (typeof top.className === 'string' && top.className ? '.' + top.className.trim().split(/\s+/).join('.') : '') + ' "' + (top.getAttribute('aria-label') || top.textContent || '').trim().slice(0, 20) + '"' : '(없음)' };
    };
    const near = 1.5, prev = rowOf(prevEl), next = visible(nextEl) ? rowOf(nextEl) : null;
    const atDot = d.querySelector('.mnDots [aria-pressed=true]');
    return {
      dots: dots.length, shown: dots.filter(visible).length,
      at: atDot ? [...atDot.parentNode.children].indexOf(atDot) : -1,
      prevVisible: visible(prevEl), nextVisible: visible(nextEl),
      dotMatches: dots.map((b) => matches(b)), prevMatches: matches(prevEl), nextMatches: visible(nextEl) ? matches(nextEl) : 0,
      prevEdge: prev ? edge('.mnPrev', prev.hit, prev.hit[0] + prev.hit[2] - near) : { ok: false, top: '(없음)' },
      nextEdge: !visible(nextEl) ? { ok: true, top: '마지막 장이라 다음 단추가 숨겨짐' } : (next ? edge('.mnNext', next.hit, next.hit[0] + near) : { ok: false, top: '(없음)' }),
      overX: document.documentElement.scrollWidth - innerWidth,
      boxX: d.scrollWidth - d.clientWidth,
      boxY: d.scrollHeight - d.clientHeight,
      cut: [...d.querySelectorAll('button,summary,li,p,b,small,span')].filter((e) => e.getClientRects().length && e.clientWidth && (e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().bottom > box.bottom + 0.5 || e.getBoundingClientRect().top < box.top - 0.5)).map((e) => e.textContent.slice(0, 20))
    };
  }, audit.rows);
  return { ...info, checked: audit.rows.length, misses: audit.misses, overlaps: audit.overlaps };
};
const assertFoot = async (p, tag, at, total) => {
  const f = await noticeFoot(p), nextShouldShow = at < total - 1;
  assert.ok(f.shown > 0, tag + ': 장 점 검사 대상이 0개가 아니다');
  assert.equal(f.dots, total, tag + ': 장 점 개수가 전체 장수와 같다');
  assert.equal(f.shown, total, tag + ': 모든 장 점이 보인다');
  assert.equal(f.at, at, tag + ': 현재 장이 기대 장과 같다');
  assert.equal(f.prevVisible, true, tag + ': 이전 단추가 실제로 보인다');
  assert.equal(f.nextVisible, nextShouldShow, tag + ': 현재 장 ' + (at + 1) + '/' + total + ' 에서 다음 단추의 정상 표시 여부');
  assert.equal(f.dotMatches.length === total && f.dotMatches.every((n) => n === 1), true, tag + ': 장 점 ' + total + '개가 각각 한 번씩 검사됐다');
  assert.equal(f.prevMatches, 1, tag + ': 이전 단추가 검사 대상에 한 번 있다');
  assert.equal(f.nextMatches, nextShouldShow ? 1 : 0, tag + ': 다음 단추가 검사 대상에 정확히 있다');
  assert.equal(f.checked, f.shown + 1 + (nextShouldShow ? 1 : 0), tag + ': 표시된 장 점과 양옆 단추만 검사 대상이다(누락·중복 없음)');
  assert.deepEqual([f.misses, f.overlaps], [[], []], tag + ': 장 점과 양옆 단추의 실제 누름 칸·겹침');
  assert.deepEqual([f.prevEdge.ok, f.nextEdge.ok], [true, true], tag + ': 앞으로 오른쪽 ' + f.prevEdge.top + ' / 다음 왼쪽 ' + f.nextEdge.top);
  assert.deepEqual([f.overX, f.boxX, f.boxY, f.cut], [0, 0, 0, []], tag + ': 가로 넘침과 세로 잘림');
  return f;
};

test('#3213 19 · 20 내 메뉴와 설정: 디자인의 차례, 화면 친구는 로고와 같은 값, 고른 것은 새로 고쳐도 남고 실제로 바뀐다', OPT, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 390 }), { p } = dev;
  await go(dev); await open(p);
  assert.deepEqual(await p.locator('#mine .mnLi span').allTextContents(), ['내 성적표', '내 체험', '내 친구와 취향', '전체 화면으로 보기', '설정', '도움말', '나가기']);
  assert.deepEqual(await p.locator('#mine .mnTile span').allTextContents(), ['나를 팔로우', '내가 팔로우', '공감 누른 순간', '내가 쓴 댓글'], '네 칸');
  assert.equal(await p.locator('#mine', { hasText: /포인트|출석/ }).count(), 0, '포인트는 숨긴 채로 둔다');
  await setAt(p, 'screen'); await p.locator('#mine .mnPals [data-id=laugh]').click();
  assert.deepEqual(await p.evaluate(() => [Brand.pin, Brand.now, localStorage.getItem('lt72.brandPin'), document.querySelector('#brandChoices [data-friend=laugh]').getAttribute('aria-pressed')]), ['laugh', 'laugh', 'laugh', 'true'], '로고 옆 고르기와 같은 값');
  await p.locator('#mine .mnPals [data-id=laugh]').click(); assert.equal(await p.evaluate(() => Brand.pin), '', '다시 누르면 계속 바뀐다');
  await p.locator('#mine .mnBack').click();
  assert.deepEqual(await p.locator('#mine .mnLi span').allTextContents(), ['화면', '공개 범위', '재생', 'AI 와 친구', '속마음', '취향과 기록', '체험', '나라', '알림', '안전', '언어와 안내'], '갈래 열하나');
  const all = []; for (const k of ['play', 'pal', 'news']) { await setAt(p, k); all.push(...await p.locator('#mine .mnSw span').allTextContents()); }
  assert.deepEqual(all, ['이어 보기', '만지는 소리', '영상 소리', '안내 리모네가 돌아다니게', '구석에 덕질친구 두기', '댓글', '공감', '퍼감', '팔로우'], '기능이 없는 스위치는 두지 않는다');
  await setAt(p, 'open'); assert.equal(await p.locator('#mine .mnPick', { hasText: '새 트리' }).locator('[aria-pressed=true]').textContent(), '나만 보기', '처음 값');
  await setAt(p, 'pal'); assert.equal(await isOn(p, '안내 리모네가 돌아다니게'), false, '휴대폰에서는 안내 친구가 처음부터 쉰다');
  const flips = ['이어 보기', '영상 소리', '안내 리모네가 돌아다니게', '공감'], was = {};
  for (const n of flips) { was[n] = await isOn(p, n); await (await sw(p, n)).click(); assert.equal(await isOn(p, n), !was[n], n); }
  assert.deepEqual(await p.evaluate(() => [Volume.now, Limo51.resting(), localStorage.getItem('lt72.pal2.rest')]), [0, false, '0'], '바로 바뀐다');
  await go(dev); for (const n of flips) assert.equal(await isOn(p, n), !was[n], n + ': 새로 고쳐도 남는다');
  // 사용법 다시 보기: 본 안내의 표시만 걷고 쉬게 한 것은 그대로다
  await p.evaluate(() => { localStorage.setItem('lt72.how.tree', '1'); localStorage.setItem('lt72.tip.feel', '1'); }); await (await mineRow(p, '.mnAgain')).click(); assert.match(await p.locator('#mine .mnAgain').innerText(), /켰어요/);
  assert.deepEqual(await p.evaluate(() => ['how.tree', 'tip.feel', 'pal2.rest'].map((k) => localStorage.getItem('lt72.' + k))), [null, null, '0']);
  await (await sw(p, '영상 소리')).click(); assert.equal(await p.evaluate(() => Volume.now), 100, '끄기 전 크기로 돌아온다');
  await p.locator('#mine .mnX').click();
  // 트리를 보는 중에 바꾸면 그 화면의 이어 보기도 바로 바뀐다
  const key = await saveTree(dev); assert.equal((await p.evaluate((k) => account.treeVisibility(k), key)).visibility, 'private', '나만 보기로 시작한다');
  await go(dev, '/v51/tree?t=' + key); await until(p, () => !!TreePage.tree && !!globalThis.Pal51); assert.equal(await p.evaluate(() => Pal51.resting), false, '켜 둔 안내 친구는 트리 안에서도 돌아다닌다'); await (await sw(p, '안내 리모네가 돌아다니게')).click(); assert.deepEqual(await p.evaluate(() => [Pal51.resting, Limo51.resting()]), [true, true], '둘이 같이 쉰다'); await p.locator('#mine .mnX').click(); assert.equal(await p.evaluate(() => localStorage.getItem('lt72.auto')), '0');
  const loop = await p.locator('#seeLoop').getAttribute('aria-pressed'); await (await sw(p, '이어 보기')).click(); assert.notEqual(await p.locator('#seeLoop').getAttribute('aria-pressed'), loop); assert.equal(await p.evaluate(() => localStorage.getItem('lt72.auto')), '1');
  // 새 트리를 모두로 두면 그 뒤에 심은 트리만 공개된다. 놀이 결과와 전에 심은 트리는 그대로다.
  await setAt(p, 'open'); await p.locator('#mine .mnPick', { hasText: '새 트리' }).getByRole('button', { name: '모두' }).click(); await go(dev);
  const next = await saveTree(dev, { name: '공개로 심은 트리' }); assert.deepEqual(await p.evaluate((ks) => Promise.all(ks.map(async (k) => (await account.treeVisibility(k)).visibility)), [key, next]), ['private', 'public']);
  // 북마크 · 재생목록은 '나만 보기로 담아요'라고 알리므로 [모두]여도 공개하지 않는다
  const kept = await p.evaluate(async () => (await account.save({ name: '북마크로 담은 트리', kind: 'basic', keepMine: true, moments: Store.trees[0].moments.slice(0, 1).map((m) => ({ ...m, momentKey: 'bring-keep-1' })) })).key); assert.equal((await p.evaluate((k) => account.treeVisibility(k), kept)).visibility, 'private');
  // /v5/ 에서 심은 트리는 이 설정을 따르지 않는다
  await dev.go('/v5/'); await up(p); const five = await saveTree(dev, { name: '5 에서 심은 트리' }); assert.equal((await p.evaluate((k) => account.treeVisibility(k), five)).visibility, 'private', '/v5/ 는 전과 같다');
  assert.deepEqual(dev.errors, []);
});

test('#3376 알림: ✕·Esc·바깥 누르기로 닫고 종에 초점을 돌린다', OPT, async t => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 390 }), { p } = dev;
  await go(dev); await p.locator('#homeTop #bell').waitFor();
  const bell = p.locator('#homeTop #bell'), pop = p.locator('#bellPop');
  for (const close of ['x', 'escape', 'outside']) {
    await bell.click(); await p.waitForFunction(() => !document.getElementById('bellPop').hidden);
    if (close === 'x') await pop.locator('.bellX').click();
    else if (close === 'escape') await p.keyboard.press('Escape');
    else await p.evaluate(() => document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true })));
    await p.waitForFunction(() => document.getElementById('bellPop').hidden);
    assert.equal(await p.evaluate(() => document.activeElement?.id), 'bell', close + ': 종으로 초점 복귀');
  }
  // 11판의 값: 머리줄 44, 닫기 44, 모서리 28. 창 밖의 칸을 누르면 초점은 그 칸으로 간다
  await bell.click(); await p.waitForFunction(() => !document.getElementById('bellPop').hidden);
  assert.deepEqual(await pop.evaluate((n) => { const x = n.querySelector('.bellX').getBoundingClientRect(); return [n.querySelector('header').offsetHeight, x.width, x.height, getComputedStyle(n).borderTopLeftRadius]; }), [44, 44, 44, '28px'], '알림 창의 크기');
  assert.deepEqual(dev.errors, []);
});

test('#3213 05 · 06 종: 나에게 · 팔로우 · 공지사항, 팔로우 소식이 나오고 같은 순간의 마음은 한 줄, 새 표시는 닫을 때까지, 끈 종류는 빠진다', OPT, async (t) => {
  const { server, browser } = await start(t), a = await device(browser, server.origin, { width: 390 }), b = await device(browser, server.origin, { width: 390, as: 'subject-b' }), { p } = a;
  await go(a); const key = await saveTree(a), first = await p.evaluate(() => Store.load().then(() => Store.trees[0].moments[0].momentKey)), shareId = 'shareN' + 'N'.repeat(18);
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId });
  await go(b); const theirs = await saveTree(b, { name: '<b>친구의</b> 새 트리' }); await server.publish({ subjectId: 'subject-b', treeId: theirs, shareId: 'shareF' + 'F'.repeat(18) });
  await b.p.evaluate(async ([s, m]) => { await account.follow('tester_a', true); await account.like(s, m, true); }, [shareId, first]);
  await p.evaluate(() => account.follow('tester_b', true)); await go(a);
  await until(p, () => document.getElementById('bellCount').textContent === '2');
  const bell = p.locator('#homeTop #bell'), pop = p.locator('#bellPop'); await bell.click();
  await until(p, () => document.querySelectorAll('#bellPop .news.new').length === 2);
  assert.deepEqual(await pop.locator('.bellTabs button').allTextContents(), ['나에게', '팔로우', '공지사항']);
  assert.ok((await pop.locator('.news b').allTextContents()).includes('tester_b님이 나를 팔로우해요'), '팔로우 소식');
  assert.deepEqual([await p.locator('#bellCount').isVisible(), await pop.locator('.plain').textContent(), await pop.locator('footer button').count()], [false, '모두 읽음', 2], '수는 바로 사라지고 새 표시는 남는다');
  await p.evaluate(() => News.look()); await p.waitForTimeout(300); assert.equal(await pop.locator('.news.new').count(), 2, '열어 둔 동안 다시 읽어도 남는다');
  await pop.locator('.bellTabs button').nth(1).click(); await pop.locator('.story').waitFor();
  assert.deepEqual([await pop.locator('.story b').textContent(), await pop.locator('.story b b').count(), await pop.locator('footer').count()], ['‘<b>친구의</b> 새 트리’ 새 트리를 심었어요', 0, 0], '회원이 쓴 글은 글로만, 바로 · 하루 한 번은 나에게 칸에만');
  assert.deepEqual(await pop.evaluate((d) => { const row = d.querySelector('.story').getBoundingClientRect(), pic = d.querySelector('.storyPic').getBoundingClientRect(); return [d.scrollWidth - d.clientWidth, Math.round(pic.width), row.height < 110, d.querySelector('.story small').textContent.split(' · ')[0]]; }), [0, 76, true, 'tester_b'], '그림은 줄 안에 작게');
  await pop.locator('.bellTabs button').nth(2).click(); assert.ok(await pop.locator('.mnRow').count() > 5); await p.keyboard.press('Escape'); await bell.click(); await until(p, () => document.querySelectorAll('#bellPop .news').length === 2); assert.deepEqual([await pop.locator('.news.new').count(), await pop.locator('.plain').count(), await pop.locator('.bellTabs .dot').count()], [0, 0, 0], '닫으면 읽은 것이 되고, 본 공지의 점도 사라진다');
  // 같은 순간의 마음은 한 줄(서버는 날마다 한 줄을 준다)
  await p.keyboard.press('Escape');
  await p.route('**/api/community/my-news?v51=1', (r) => r.fulfill({ json: { lines: [['l1', '2026-12-24'], ['l2', '2026-12-23']].map(([id, d]) => ({ id, kind: 'heart', treeId: key, momentId: first, count: 2, actorHandles: ['tester_b'], lastAt: d + 'T03:00:00Z' })), lastReadAt: null } }));
  await bell.click(); await until(p, () => /4명이/.test(document.querySelector('#bellPop .news b')?.textContent)); assert.equal(await pop.locator('.news').count(), 1); await p.keyboard.press('Escape');
  await p.unroute('**/api/community/my-news?v51=1');
  await (await sw(p, '공감')).click(); await p.locator('#mine .mnX').click(); await bell.click(); await until(p, () => document.querySelectorAll('#bellPop .news').length === 1); assert.match(await pop.locator('.news b').textContent(), /팔로우해요/, '끈 종류는 나오지 않는다'); await p.keyboard.press('Escape');
  // 5 의 종은 전과 같다: 팔로우 소식이 없다
  await a.go('/v5/'); await up(p); assert.deepEqual((await p.evaluate(() => account.news())).map((n) => [n.kind, 'nth' in n, 'many' in n]), [['like', false, false]], '/v5/ 의 소식 모양은 그대로');
  assert.deepEqual([a.errors, b.errors], [[], []]);
});

test('#3213 20-5 · 20-7 · 19-4 보낸 링크는 트리와 책이 한 곳에 있고 없애면 더 못 본다, 차단과 풀기, 팔로우 두 목록', OPT, async (t) => {
  const { server, browser } = await start(t), a = await device(browser, server.origin, { width: 390 }), { p } = a;
  await go(a); const key = await saveTree(a), shareId = 'shareS' + 'S'.repeat(18); await server.publish({ subjectId: 'subject-a', treeId: key, shareId });
  const bookId = await p.evaluate(async (treeId) => { const r = await fetch('/api/v5/story-books', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ treeId }) }), x = await r.json(); return x.bookId || x.book?.bookId || JSON.stringify(x); }, key);
  await go(a); await (await mineRow(p, '[data-to=sent]')).click(); await p.locator('#mnSent .mnSentLine').nth(1).waitFor();
  assert.deepEqual((await p.locator('#mnSent small').allTextContents()).map((x) => /이야기책/.test(x)).sort(), [false, true], '트리와 이야기책');
  assert.match(await p.locator('#mine .sfHint').textContent(), /링크를 없애면.*메모를 담은 링크는/);
  for (const id of [bookId, shareId]) { const row = p.locator('#mnSent [data-share="' + id + '"]'); assert.equal(await row.locator('button.line').textContent(), '링크 없애기'); await row.locator('button.line').click(); await until(p, (id) => document.querySelector('#mnSent [data-share="' + id + '"] button.line').textContent === '없앴어요', id); }
  assert.deepEqual(await p.evaluate(async ([s, b]) => [(await fetch('/api/public/shares/' + s)).status, (await fetch('/api/v5/story-books').then((r) => r.json())).books.some((x) => x.bookId === b)], [shareId, bookId]), [410, false], '서버에서도 없다');
  await p.locator('#mine .mnBack').click(); await (await turnTo(p, '[data-to=sent]')).click(); await until(p, () => document.querySelector('#mnSent').textContent === '아직 없어요');
  await p.route('**/api/v5/story-books', (r) => r.abort()); await p.evaluate(() => Mine.go('sent')); await p.locator('#mnSent', { hasText: '목록을 불러오지 못했어요' }).waitFor(); await p.unroute('**/api/v5/story-books');
  // 차단과 풀기
  const b = await device(browser, server.origin, { width: 390, as: 'subject-b' }); await go(b); await server.publish({ subjectId: 'subject-b', treeId: await saveTree(b, { name: '친구의 트리' }), shareId: 'shareB' + 'B'.repeat(18) });
  assert.ok(await p.evaluate(() => fetch('/api/community/people/tester_b/block', { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': 'menu-block-1' }, body: '{}' }).then((r) => r.ok || r.status)) === true, '차단'); await p.evaluate(() => Mine.go('blocks'));
  const line = p.locator('#safeBlocks .sfLine'); await line.waitFor(); assert.match(await line.innerText(), /tester_b/); assert.equal(await p.locator('#mine .sfHint').textContent(), '서로의 트리와 댓글이 안 보여요. 상대에게는 알리지 않아요.');
  await line.getByRole('button', { name: '차단 풀기' }).click(); await until(p, () => /차단한 러비가 없어요/.test(document.getElementById('safeBlocks').textContent));
  // 팔로우: 내가 → 풀기, 나를 → 바로 팔로우
  await p.evaluate(() => account.follow('tester_b', true)); await p.locator('#mine .mnX').click(); await open(p); await until(p, () => document.querySelector('#mine [data-to=follow] b').textContent === '1');
  assert.equal(await p.locator('#mine [data-to=fans] b').textContent(), '·', '공개한 트리가 없으면 수를 지어내지 않는다');
  await p.locator('#mine [data-to=follow]').click(); await p.locator('#mine .mnRow', { hasText: 'tester_b' }).waitFor();
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId: 'shareR' + 'R'.repeat(18) });
  await b.p.evaluate(() => account.follow('tester_a', true));
  await go(a); await p.evaluate(() => account.follow('tester_b', false)); await open(p); await until(p, () => document.querySelector('#mine [data-to=fans] b').textContent === '1'); await p.locator('#mine [data-to=fans]').click();
  const fan = p.locator('#mine .sfLine', { hasText: 'tester_b' }).locator('button.small'); assert.equal(await fan.textContent(), '팔로우'); await fan.click(); await until(p, () => document.querySelector('#mine .sfLine button.small').textContent === '팔로우 중'); assert.deepEqual((await p.evaluate(() => account.follows())).map((f) => f.who), ['tester_b']);
  // 나머지 화면: 가장 좁은 화면과 넓은 화면, 긴 말에서도 넘치지 않고 누름 칸이 44
  for (const lang of ['ko', 'es']) for (const [width, height] of [[360, 640], [1366, 768]]) {
    await p.setViewportSize({ width, height }); await go(a, '/v51/?lang=' + lang);
    for (const at of ['blocks', 'sent', 'fans', 'follow', 'help', 'policy', 'notice']) {
      await p.evaluate((k) => Mine.open(k), at); await until(p, () => !document.querySelector('#mine .mnBody').textContent.includes('…')); await p.evaluate(() => Promise.all(document.getElementById('mine').getAnimations().map((x) => x.finished)));
      const hit = await p.evaluate(auditHitOwners, { within: '#mine', skip: DOTS }), over = await p.evaluate(() => { const d = document.getElementById('mine'); return [document.documentElement.scrollWidth - innerWidth, d.scrollWidth - d.clientWidth]; });
      assert.deepEqual([hit.misses, hit.small, hit.overlaps, over], [[], [], [], [0, 0]], lang + ' ' + width + ' ' + at);
    }
  }
  assert.deepEqual(b.errors, []); assert.deepEqual(a.errors.filter((e) => !/404|Failed to load|ERR_FAILED/.test(e)), []);
});

test('#3213 21 · 23 손님도 도움말 · 공지사항 · 사용법 · 약관과 정책을 보고, 문의는 있는 의견 창을 연다. 초안 글은 없다', OPT, async (t) => {
  const { server, browser } = await start(t), g = await page(browser, server.origin, { width: 390 }), { p } = g;
  await go(g); await p.evaluate(() => Mine.open('help'));
  assert.deepEqual(await p.locator('#mine .mnLi span').allTextContents(), ['눌러서 배우기', '사용법', '사용 설명서 한곳에서 보기', '공지사항', '문의', '약관과 정책']);
  await p.locator('#mine [data-to=notice]').click(); assert.equal(await p.locator('#mine h2').textContent(), '공지사항');
  // 공지사항은 장으로 나뉜다. 보이는 장의 글만 읽으면 순서를 알 수 없으므로, 실제 [다음]으로 끝까지 넘기며 모든 장의 줄을 모은다
  const rows = []; let turned = 0, ytPage = -1;
  for (;;) {
    const rowsHere = await p.locator('#mine .mnPg:not([hidden]) .mnRow').evaluateAll((l) => l.map((r) => [r.dataset.notice, r.querySelector('b').textContent.trim()]));
    rows.push(...rowsHere); if (ytPage < 0 && rowsHere.some(([, t]) => t.includes('유튜브 재생목록이'))) ytPage = turned;
    const next = p.locator('#mine .mnFoot .mnNext');
    if (!await next.count() || !await next.isVisible() || await next.evaluate((b) => b.style.visibility === 'hidden')) break;
    await next.click(); turned += 1; await waitPage(p, turned); assert.ok(turned < 40, '장 넘김이 끝난다');
  }
  assert.ok(turned > 0, '공지사항은 여러 장이고 실제로 넘긴다');
  assert.equal(rows.length, 29, '공지 29개가 모든 장에 있다'); assert.equal(new Set(rows.map(([id]) => id)).size, 29, '같은 공지가 두 장에 나오지 않는다');
  assert.deepEqual(rows.map(([id]) => id).sort(), [...NOTICE_IDS].sort(), '공지 29개가 누락·중복 없이 모두 있다');
  const told = rows.map(([, t]) => t).join('\n');
  assert.ok(told.indexOf('내 순간이 뮤비가 돼요') > 0 && told.indexOf('내 통계를 그림 한 장으로 자랑해요') > told.indexOf('내 순간이 뮤비가 돼요'), '뮤비와 통계 자랑의 소식이 디자인의 차례로 있다');
  assert.doesNotMatch(told, /초안|4\.1\.\d/, '초안 글과 4.1 의 소식은 없다');
  // [유튜브 재생목록이] 소식이 있는 장으로 되돌아가 그 줄을 실제로 누른다
  assert.ok(ytPage >= 0, '유튜브 재생목록이 소식을 찾았다');
  while (turned > ytPage) { await p.locator('#mine .mnFoot .mnPrev').click(); turned -= 1; await waitPage(p, turned); }
  const yt = p.locator('#mine button.mnRow', { hasText: '유튜브 재생목록이' }); await yt.waitFor({ state: 'visible' }); await yt.click(); assert.equal(await p.locator('#mine h2').textContent(), '사용법', '소식을 누르면 그 사용법으로');
  await p.locator('#mine .mnBack').click(); await p.locator('#mine [data-to=policy]').click();
  assert.deepEqual(await p.locator('#mine .mnLi span').allTextContents(), ['이용약관', '개인정보 처리방침', '문의']); assert.doesNotMatch(await p.locator('#mine').innerText(), /초안|14세|저작권/);
  await p.locator('#mine [data-ask]').click(); await p.locator('#myFeedback[open]').waitFor(); assert.equal(await p.evaluate(() => Mine.on), false);
  assert.deepEqual(g.errors, []);
});

// 아래 둘은 limo · view 파일에 있던 것을 그대로 옮겼다(파일마다 240초 한도).
test('#3213 친구 숨기고 다시 부르기: 전에 숨긴 사람은 그대로 숨겨져 있고, 설정의 스위치로 끄고 켜며, 처음의 말풍선은 한 번만 나온다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev, seen = () => p.evaluate(() => !!document.getElementById('limoBall').getClientRects().length), pal = '구석에 덕질친구 두기';
  await go(dev, '/v51/'); await p.locator('.tipOnce').waitFor({ timeout: 9000 }); assert.equal(await p.locator('.tipOnce').innerText(), '꾹 잡고 끌면 자리를 옮길 수 있어요.');
  await p.mouse.click(4, 400); assert.equal(await p.locator('.tipOnce').count(), 0, '누르면 사라진다');
  // 설정의 [AI 와 친구] 갈래에 있는 스위치
  assert.equal(await isOn(p, pal), true); assert.equal(await (await sw(p, pal)).evaluate((e) => e.previousElementSibling.textContent), '안내 리모네가 돌아다니게'); await (await sw(p, pal)).click(); await p.evaluate(() => Mine.shut()); await p.waitForTimeout(500); assert.equal(await seen(), false, '끄면 바로 숨는다');
  await go(dev, '/v51/space'); await p.waitForTimeout(5600); assert.equal(await seen(), false, '새로 열어도 꺼져 있다'); assert.equal(await p.locator('.tipOnce').count(), 0, '말풍선은 한 번만');
  assert.equal(await isOn(p, pal), false); await (await sw(p, pal)).click(); await p.evaluate(() => Mine.shut()); await p.waitForFunction(() => !!document.getElementById('limoBall').getClientRects().length, null, { timeout: 3000 });
  // 이 스위치가 생기기 전에 숨겨 둔 사람
  await p.evaluate(() => { localStorage.setItem('lt72.limoOut', '0'); localStorage.setItem('lt72.limoSpot', JSON.stringify({ left: true, y: 0.5 })); }); for (const path of ['/v51/', '/v51/moments']) { await go(dev, path); await p.waitForTimeout(700); assert.equal(await seen(), false, path); }
  assert.deepEqual(dev.errors, []);
});

test('#3063 v6.27 사용법: 모든 줄·놀이 열둘·모양 열다섯, 적힌 단추가 화면에 있다, 손님은 로그인 창, 자판, 여섯 말 × 360·390·1366 넘침 0·누름 44', { skip: REQUIRE ? false : skip, timeout: 300000 }, async (t) => {
  const server = await startV5Server({ root: SITE, people: [{ owner: { handle: 'karina' }, card: { shareId: 'abc', title: 'K' } }] });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const me = await device(browser, server.origin, { width: 390 }), { p } = me, mine = p.locator('#mine'), shot = (n) => (process.env.LT_SHOT ? p.screenshot({ path: process.env.LT_SHOT + '/' + n + '.png' }) : null);
  p.on('console', (m) => { if (m.type() === 'error') me.errors.push(m.text() + ' ' + m.location().url); });
  const up = () => p.waitForFunction(() => typeof Store === 'object' && !!Store.nick && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  const open = async (...to) => { await p.locator('#meGo').click(); await mine.waitFor(); await p.evaluate(() => Promise.all(document.getElementById('mine').getAnimations().map((a) => a.finished))); for (const k of to) await (await turnTo(p, '[data-to=' + k + ']')).click(); }, press = async (row) => (await turnTo(p, row)).click();
  const audit = async (tag) => {
    const a = await p.evaluate(auditHitOwners, { within: '#mine', skip: DOTS });
    const over = await p.evaluate(() => { const d = document.getElementById('mine'), r = d.getBoundingClientRect(); return [document.documentElement.scrollWidth > innerWidth && 'doc', d.scrollWidth > d.clientWidth && 'box', (r.left < -0.5 || r.right > innerWidth + 0.5) && 'out', ...[...d.querySelectorAll('button,summary,li,p,b,small,span')].filter((e) => e.getClientRects().length && e.clientWidth && (e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > r.right + 0.5)).map((e) => 'cut ' + e.textContent.slice(0, 20)), /undefined|\bnull\b|NaN|\{[a-z]\}|pal_|use[A-Z]/.test(d.innerText) && 'text'].filter(Boolean); });
    assert.deepEqual([a.misses, a.small, a.overlaps, over], [[], [], [], []], tag);
  };
  // 화면에 보이는 단추 이름(그림자 뿌리 안까지)
  const labels = () => p.evaluate(() => { const out = []; const walk = (r) => { for (const e of r.querySelectorAll('*')) { if (e.shadowRoot) walk(e.shadowRoot); if (e.matches('button,a,h2,label') && e.getClientRects().length) out.push((e.textContent + ' ' + (e.ariaLabel || '') + ' ' + (e.title || '')).replace(/\s+/g, ' ')); } }; walk(document); return out; });
  const marks = (text) => [...text.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]);

  // 1) 글에 적은 단추가 실제 화면에 있다
  await me.go('/v51/'); await up(); let seen = await labels();
  await open(); seen.push(...await labels()); await press('[data-to=set]'); seen.push(...await labels()); for (const k of ['open', 'play', 'pal', 'memo', 'news', 'safe', 'lang']) { await setAt(p, k); seen.push(...await p.locator('#mine :is(button,a)').allTextContents()); } await mine.locator('.mnX').click();
  await me.go('/v51/moments'); await up(); await p.locator('#mmChips .chips11 button').first().waitFor(); seen.push(...await labels());
  await me.go('/v51/lovees'); await up(); await p.locator('#loveesPage button', { hasText: '팔로우' }).first().waitFor(); seen.push(...await labels());
  const key = await saveTree(me, { memo: '첫 메모' }); await me.go('/v51/tree?t=' + key); await up(); await p.locator('#pkBar [data-k=shape]').waitFor(); seen.push(...await labels()); await press51(p, '#seeMenu'); await p.locator('#momentMenu').waitFor(); seen.push(...await labels()); await p.keyboard.press('Escape');      // 휴대폰은 보는 순서와 트리의 일이 ⋯ 안에 있다
  await p.locator('#treePage button', { hasText: /^공유$/ }).first().click(); await p.locator('#share[open]').waitFor(); seen.push(...await labels()); await p.keyboard.press('Escape');
  await me.go('/v51/'); await up(); await p.locator('#menu [data-do=add]').click(); await p.locator('#bringAdd').waitFor(); seen.push(...await labels());
  await me.go('/v51/'); await up(); await p.locator('#aiGo').click(); await p.locator('#askLog .hub').waitFor(); seen.push(...await labels()); seen.push(await p.evaluate(() => T('mk_make', { n: 3 }))); await p.locator('.hbCards button').first().click(); await p.locator('#askBox.deep').waitFor(); seen.push(...await labels()); await p.locator('#askClose').click();
  await open('help', 'use');
  const rows = await mine.evaluate((d) => [...d.querySelectorAll('details')].map((x) => ({ name: x.querySelector('b').textContent, open: x.open, lines: [...x.querySelectorAll('li')].map((l) => l.textContent) })));
  assert.deepEqual(rows.map((r) => r.name), ['순간 담기', '북마크 옮기기', '느낌과 메모', '보는 순서와 전체 보기', '공유하기', '이야기책', 'AI에게 묻기', '신고와 차단', '말로 부탁해서 트리 만들기', '유튜브 재생목록 가져오기'], '디자인의 줄에서 아직 없는 둘을 뺀 열 줄'); assert.ok(rows.every((r) => !r.open), '처음에는 모두 접혀 있다');
  for (const r of rows) { assert.ok(r.lines.length > 0, r.name); for (const m of marks(r.lines.join())) if (m !== '북마크 내보내기') assert.ok(seen.some((s) => s.includes(m.replace('+ ', ''))), r.name + ': [' + m + '] 단추가 화면에 있다'); }
  assert.doesNotMatch(rows.map((r) => r.lines.join()).join(), /포인트|블로그|\[보내기\]|크게 보기/, '5.1 에 없는 것은 적지 않는다');
  for (let i = 0; i < rows.length; i++) { await press(mine.locator('summary').nth(i)); assert.deepEqual(await mine.evaluate((d) => [...d.querySelectorAll('details')].flatMap((x, n) => (x.open ? [n] : []))), [i], rows[i].name + ' 하나만 열린다'); await audit('사용법 ' + rows[i].name); }
  await press(mine.locator('summary').last()); assert.equal(await mine.locator('details[open]').count(), 0, '다시 누르면 접힌다'); await mine.evaluate((d) => { d.scrollTop = 0; }); await shot('390-use');

  // 2) 놀이: 열두 가지 이름과 한 줄, 누르면 창이 닫히고 그 놀이가 열린다
  await press('[data-to=usePlay]'); await audit('놀이 390'); await shot('390-plays');
  const plays = await mine.evaluate((d) => [...d.querySelectorAll('[data-play]')].map((b) => ({ id: b.dataset.play, name: b.querySelector('b').textContent, said: b.querySelector('small')?.textContent || '' })));
  assert.equal(plays.length, 12); for (const x of plays) assert.equal(!!x.name && !!x.said, x.id !== 'whothis', x.id);
  assert.deepEqual(await mine.locator('.mnG').allTextContents(), ['입덕 순간', '명장면', '웃참', '덕력 테스트', '다시 피어난 순간', '같이 하기'], '분류는 놀이 메뉴의 이름');
  await mine.locator('.mnBack').click(); assert.equal(await p.evaluate(() => document.activeElement.dataset.to), 'usePlay', '뒤로 가면 누른 줄로');
  for (const x of plays) {
    await me.go('/v51/'); await up(); await open('help', 'use', 'usePlay'); await (await turnTo(p, '[data-play=' + x.id + ']')).focus(); await p.keyboard.press('Enter');
    await p.waitForFunction(() => !document.getElementById('mine').open && !!Arcade.on, null, { timeout: 10000 });
  }

  // 3) 모양: 디자인의 열다섯 가지가 한 번씩(재생목록 · 서른 칸은 모양 메뉴에만 있다), 하나만 열리고, 적힌 단추가 그 모양 화면에 있다
  await me.go('/v51/'); await up(); await open('help', 'use', 'useShape');
  const shapes = await mine.evaluate((d) => [...d.querySelectorAll('[data-shape]')].map((b) => b.dataset.shape)), said = {};
  assert.deepEqual([...shapes].sort(), (await p.evaluate(() => Object.keys(SHAPES).filter((k) => k !== 'list' && k !== 'cells'))).sort(), '열다섯 모양이 한 번씩'); assert.equal(shapes.length, 15);
  for (const id of shapes) {
    await press('[data-shape=' + id + ']');
    const on = await mine.evaluate((d) => ({ on: [...d.querySelectorAll('[aria-expanded=true]')].map((b) => b.dataset.shape), text: [...d.querySelectorAll('.mnHows ol')].filter((o) => o.getClientRects().length).map((o) => o.innerText) }));
    assert.deepEqual(on.on, [id]); assert.equal(on.text.length, 1, id); said[id] = on.text[0]; await audit('모양 ' + id);
  }
  await (await turnTo(p, '[data-shape=' + shapes.at(-1) + ']')).focus(); await p.keyboard.press('Enter'); assert.equal(await mine.locator('[aria-expanded=true]').count(), 0, '다시 누르면 닫힌다');
  await p.keyboard.press('Escape'); assert.equal(await p.evaluate(() => document.getElementById('mine').open), false, 'Esc 로 닫힌다');
  await me.go('/v51/tree?t=' + key); await up();
  for (const id of shapes.filter((id) => marks(said[id]).length)) {
    await press51(p, '#seeShape'); await p.locator('#shapeMenu button', { hasText: await p.evaluate((id) => SHAPES[id].name, id) }).first().click(); await p.waitForFunction((id) => document.getElementById('treeShape').dataset.shape === id, id); await p.waitForTimeout(400);
    let on = await labels(); if (id === 'calendar') { await p.locator('#treeShape button', { hasText: '한 장 뜯기' }).click(); await p.waitForTimeout(700); on.push(...await labels()); } if (id === 'book' && await p.locator('#treeShape button[aria-label="책 펼치기"]').count()) { await p.locator('#treeShape button[aria-label="책 펼치기"]').click(); await p.waitForTimeout(700); on.push(...await labels()); }
    for (const m of marks(said[id])) assert.ok(on.some((s) => s.includes(m)), id + ': [' + m + '] 단추가 화면에 있다');
  }

  // 4) 여섯 말 × 360·390·1366, 태국어는 글꼴이 없는 기기도
  const all = async (lang, tag) => {
    await me.go('/v51/?lang=' + lang); await up(); await open('help', 'use');
    for (const [width, height] of [[360, 640], [390, 844], [1366, 768]]) {
      await p.setViewportSize({ width, height }); await audit(tag + width + ' 사용법');
      await press('[data-to=usePlay]'); await audit(tag + width + ' 놀이'); await mine.locator('.mnBack').click();
      await press('[data-to=useShape]'); await press('[data-shape=board]'); await audit(tag + width + ' 모양');
      if (lang === 'ko' && width === 1366) await shot('1366-shapes');
      await mine.locator('.mnBack').click();
    }
  };
  for (const lang of LANGS5) await all(lang, lang + ' ');
  await noThaiFont(p); await all('th', '글꼴 없는 th ');
  assert.deepEqual(me.errors, [], '콘솔 오류 0'); await me.ctx.close();

  // 5) 손님이 얼굴 자리를 누르면 로그인 창
  for (const width of [390, 1366]) {
    const g = await page(browser, server.origin, { width }); await g.go('/v51/'); await g.p.waitForFunction(() => document.documentElement.classList.contains('up'));
    await g.p.evaluate(() => Mine.open()); await g.p.locator('#join[open]').waitFor(); assert.equal(await g.p.evaluate(() => document.getElementById('mine').open), false, width + ': 손님에게는 내 메뉴가 열리지 않는다');
    assert.deepEqual(g.errors, [], width + ': 손님 오류 0'); await g.ctx.close();
  }
});

test('#3376 설정: 새로 쓸 때의 속마음 모양을 고르고, [지금 있는 속마음도 모두]로 바꾸고 되돌린다', OPT, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await go(dev);
  const key = await p.evaluate(async () => {
    const { key } = await account.save({ name: '모양 설정 트리', skin: 'mind', moments: [
      { momentKey: 'setMoment001', id: 'setVideo001', start: 5, hit: 6, end: 20, whole: false, out: false, note: '하나', memo: '속마음 하나', shape: '하트', vertical: false, videoTitle: '영상 하나' },
      { momentKey: 'setMoment002', id: 'setVideo002', start: 5, hit: 6, end: 20, whole: false, out: false, note: '둘', memo: '속마음 둘', shape: '하트', vertical: false, videoTitle: '영상 둘' }
    ] });
    await account.looks(key, { mv: { setMoment001: ['tv', 'heart'] } }); await Store.load(); return key;
  });
  await p.evaluate(() => { try { localStorage.removeItem('lt72.memoLast'); } catch {} });
  await setAt(p, 'memo');
  const box = p.locator('#mine .mnMemo'); await box.waitFor({ timeout: 10000 });
  assert.equal(await box.locator('.mkShapes button').count(), 4);
  assert.equal(await box.locator('.mkShapes [aria-pressed=true]').getAttribute('data-pick'), 'shape:stick');
  await box.locator('[data-pick="shape:sub"]').click(); await box.locator('[data-pick="kind:ice"]').click();
  assert.deepEqual(await p.evaluate(() => [localStorage.getItem('lt72.memoLast'), document.querySelector('#mine .mkSee').dataset.view, document.querySelector('#mine .mkSee').dataset.led]), ['sub|ice', 'sub', 'ice']);
  assert.deepEqual(await box.locator('.rmSw').evaluateAll((l) => [...new Set(l.map((b) => [b.getBoundingClientRect().width, b.getBoundingClientRect().height].join('x')))]), ['42x32'], '속마음 종류는 디자인 크기');
  assert.equal(await box.locator('.rmKinds').evaluate((e) => getComputedStyle(e).gap), '12px', '속마음 종류 간격');
  const audit = await p.evaluate(auditHitOwners, { within: '#mine', skip: DOTS }); assert.deepEqual([audit.misses, audit.small, audit.overlaps], [[], [], []], '모양 줄 누름 칸과 겹침');
  const all = box.locator('button.line').first(); assert.match(await all.innerText(), /지금 있는 속마음도 모두/);
  await all.click(); assert.match(await all.innerText(), /정말 모두 바꿀까요/);
  await all.click();
  await p.waitForFunction(async (key) => { const ex = await ServerApi.extrasNow(key); return ex?.looks?.memoView === 'sub' && ex?.looks?.led9 === 'ice' && Object.keys(ex?.looks?.mv || {}).length === 0; }, key, { timeout: 10000 });
  await box.locator('button', { hasText: /^되돌리기$/ }).click();
  await p.waitForFunction(async (key) => { const ex = await ServerApi.extrasNow(key); return (ex?.looks?.memoView || '') === '' && JSON.stringify(ex?.looks?.mv || {}) === JSON.stringify({ setMoment001: ['tv', 'heart'] }); }, key, { timeout: 10000 });
  await p.locator('#mine .mnX').click();
  assert.deepEqual(dev.errors, []);
});

test('#3376 공지사항: 네 화면에서 장 점 전부와 양옆 단추 누름 칸, 첫 장·가운데 장·마지막 장 이동, 공지 29개, 설정·사용법 연결', OPT, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 390 }), { p } = dev;
  assert.equal(BASE_IDS.length, 17, '기준 브랜치의 공지는 17개');
  assert.equal(ADDED_IDS.length, 12, '기준 브랜치와의 차집합으로 찾은 신규 공지는 12개');
  assert.equal(NOTICE_IDS.length, 29, '내 메뉴의 공지 목록은 29개');
  assert.deepEqual([...BASE_IDS, ...ADDED_IDS].sort(), [...NOTICE_IDS].sort(), '기존 17개와 신규 12개가 29개를 중복·누락 없이 이룬다');
  const linked = NOTICE_ROWS.filter((r) => r.page);
  assert.equal(linked.length, 12, '전체 29개 중 연결 대상이 있는 공지는 12개');
  assert.equal(linked.filter((r) => ADDED_IDS.includes(r.id)).length, 2, '신규 12개 중 연결 대상이 있는 공지는 2개');
  assert.equal(linked.filter((r) => BASE_IDS.includes(r.id)).length, 10, '기존 17개 중 연결 대상이 있는 공지는 10개');
  for (const [lang, width, height] of [['ko', 360, 640], ['ko', 390, 844], ['es', 390, 844], ['ko', 1366, 768]]) {
    const tag = lang + ' ' + width + '×' + height;
    await p.setViewportSize({ width, height }); await go(dev, '/v51/?lang=' + lang);
    await noticeOpen(p);
    const total = await p.locator('#mine .mnDots button').count();
    assert.ok(total > 1, tag + ': 장이 여러 개다');
    assert.equal(await pageAt(p), 0, tag + ': 첫 장');
    const rows = [];
    for (let i = 0; i < total; i++) {
      if (i > 0) { await p.locator('#mine .mnFoot .mnNext').click(); await waitPage(p, i); }
      assert.equal(await pageAt(p), i, tag + ': ' + (i + 1) + ' 장으로 이동');
      rows.push(...await p.locator('#mine .mnPg:not([hidden]) .mnRow').evaluateAll((l) => l.map((r) => [r.dataset.notice, r.querySelector('b').textContent.trim()])));
      const f = await assertFoot(p, tag + ' ' + (i + 1) + ' 장', i, total);
      console.log('# ' + tag + ' ' + (i + 1) + '/' + total + ' 장: 표시 장 점 ' + f.shown + '개, 검사 대상 ' + f.checked + '개, 겹침 ' + f.overlaps.length + ', 누름 어긋남 ' + f.misses.length);
    }
    assert.equal(await p.locator('#mine .mnFoot .mnNext').evaluate((b) => b.style.visibility), 'hidden', tag + ': 마지막 장에서는 다음이 감춰진다');
    assert.equal(rows.length, 29, tag + ': 공지 29개');
    assert.equal(new Set(rows.map(([id]) => id)).size, 29, tag + ': 중복 없음');
    assert.deepEqual(rows.map(([id]) => id).sort(), [...NOTICE_IDS].sort(), tag + ': 29개 누락·중복 없음');
    // 가운데 장 → 다음 → 앞으로 → 첫 장: 장 점과 양옆 단추로 오간다
    const mid = Math.floor(total / 2);
    await p.locator('#mine .mnDots button').nth(mid).click(); await waitPage(p, mid);
    assert.equal(await pageAt(p), mid, tag + ': 가운데 장'); await assertFoot(p, tag + ' 가운데 장', mid, total);
    await p.locator('#mine .mnFoot .mnNext').click(); await waitPage(p, mid + 1);
    assert.equal(await pageAt(p), mid + 1, tag + ': 가운데에서 다음 장');
    await p.locator('#mine .mnFoot .mnPrev').click(); await waitPage(p, mid);
    assert.equal(await pageAt(p), mid, tag + ': 앞으로 단추로 복귀');
    await p.locator('#mine .mnDots button').first().click(); await waitPage(p, 0);
    assert.equal(await pageAt(p), 0, tag + ': 첫 장 복귀');
    // 설정 · 사용법 연결: 기존 공지 두 개를 유지하고 신규 공지 두 개를 더해 그 공지가 있는 장까지 넘어가 누른다
    for (const [id, to, kind] of [['20261226b', 'set', '기존'], ['20261224b', 'use', '기존'], ['20261225d', 'set', '신규'], ['20261223b', 'use', '신규']]) {
      assert.equal(BASE_IDS.includes(id), kind === '기존', tag + ': ' + id + ' 의 신규·기존 구분');
      assert.equal(NOTICE_ROWS.find((r) => r.id === id)?.page, to, tag + ': ' + id + ' 의 연결 대상');
      await noticeOpen(p);
      let found = false;
      for (let i = 0; i < total; i++) {
        const row = p.locator('#mine .mnRow[data-notice="' + id + '"]');
        if (await row.isVisible()) { await row.click(); found = true; break; }
        if (i < total - 1) { await p.locator('#mine .mnFoot .mnNext').click(); await waitPage(p, i + 1); }
      }
      assert.ok(found, tag + ': ' + kind + ' 공지 ' + id + ' 를 찾았다');
      assert.equal(await p.evaluate(() => document.getElementById('mine').dataset.page), to, tag + ': ' + kind + ' 공지 ' + id + ' → ' + to);
    }
  }
  assert.deepEqual(dev.errors, []);
});
