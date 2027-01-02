// #2840 (2 연결) 러브트리 5 화면 시험 — 놀이·도전·방·감정의 길·공유 주제.
// 공통 준비(서버·화면 열기·공용 도움 함수)는 tests/helpers/v5-server-2840.mjs 에 있다.
// 원래 tests/v5-server-browser-2840.test.mjs 한 파일이던 시험을 CI 파일 시간 초과를 막기 위해 주제별로 옮겼다(시험 내용·기대값은 그대로).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, ROOT, SITE, VIDEO, REQUIRE, page, nick, device, LANGS5, hangulLeft, langPage, MOMENTS, saveTree, openTree, tightOn, PLAY7, arcade, playMe, skipTour, arcadeAudit, F_MOMENTS, fOpenTree, fGuest, heroGuest, heroHead, V4, shapeAudit, V15, shapeAudit15, cupAudit, launchV5BrowserWithYouTubeFake, auditHitOwners, bookmarkFile, bringId, span, bringAudit, bringPage, giveFile, bringText, serverTrees, Down } from './helpers/v5-server-2840.mjs';
import { validateState } from '../public/v41/domain.mjs';
import { createTreePreview } from '../functions/_lib/tree-preview.mjs';
import { chromium, skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';
import { press51, tapTalk } from './helpers/v5-server-2840-tree.mjs';
import { mineRow, turnTo, oldHome } from './helpers/v51-mine.mjs';
Down.show = true;      // 이 파일은 화면에서 내린 단추의 기능을 본다(코드는 그대로 있다)

// 여섯 말 × 360·390·1366 에서 북마크의 모든 단계: 파일 고르기 · 읽지 못한 파일 · 좋아한 해 · 고르기(펼침) · 담는 방법 셋 · 멈춤 · 다 담음.
// #3115: 4.1 · 5 · 5.1 이 서로 오가는 통로. 실제로 눌러서 여섯 방향을 다 지나며, 같은 트리·같은 순간·같은 말로 열리는지 본다.
const PASS_MOMENTS = (n) => [1, 2].map((i) => ({ momentKey: n + '-pass-000' + i, id: 'dQw4w9WgXcQ', start: i, hit: i + 1, end: i + 6, whole: false, out: false, note: n + ' ' + i, memo: '', shape: '하트', vertical: false, videoTitle: '영상' }));
const PASS_BASE = { 41: '/v41/', 5: '/v5/', 51: '/v51/' };
// 5.1 회원은 내 메뉴의 설정, 손님은 트리의 더 보기를 연다.
async function oldLink(p) {
  if (!await p.evaluate(() => !!Store.nick)) {
    await press51(p, '#seeMenu');
    return p.locator('#momentMenu [data-go41]');
  }
  await openSet(p);
  return mineRow(p, 'a[data-to41]');
}
async function openSet(p) {
  if (await p.locator('#pkBar').isVisible()) {      // 휴대폰의 트리 화면에서는 보는 동안 나오는 안내하는 친구에서 [설정]을 연다
    if (!await p.locator('#pkPal').isVisible()) await p.locator('#pkBar [data-k=go]').click();
    await p.locator('#pkPal').click(); await p.locator('#pkPop nav button', { hasText: '설정' }).click(); await p.locator('#mine[open]').waitFor({ timeout: 5000 });
    return;
  }
  await p.locator('#meGo').click();
  await p.locator('#mine[open]').waitFor({ timeout: 5000 });
  await p.locator('#mine [data-to=set]').click();
}
async function passTo(p, ver, tag) {
  if (new URL(p.url()).pathname.startsWith('/v51/')) {
    const go = (act) => Promise.all([p.waitForURL((u) => u.pathname.startsWith(PASS_BASE[ver]), { timeout: 20000 }), act()]);
    if (ver === '41') {
      const a = await oldLink(p);
      await a.waitFor({ timeout: 10000 });
      await a.scrollIntoViewIfNeeded();
      const r = await a.boundingBox();
      assert.ok(r.width >= 44 && r.height >= 43.5, tag + ' 누름 칸 ' + JSON.stringify(r));
      await go(() => a.click());
      return;
    }
    if (!await p.evaluate(() => !!Store.nick)) { await go(async () => p.goto(new URL(await p.evaluate((v) => Ver.href(v), ver), p.url()).href)); return; }
    await openSet(p); const a = await mineRow(p, 'a[data-ver="' + ver + '"]'); await go(() => a.click()); return;
  }
  const direct = p.locator(`#homeTop .verSwitch a[data-ver="${ver}"]`), opener = p.locator('#version-open, #homeTop .verOpen').first();
  let link = direct;
  if (!(await direct.isVisible().catch(() => false))) { await opener.click({ timeout: 15000 }); link = p.locator(`#version-panel a[data-ver="${ver}"], #verSheet a[data-ver="${ver}"]`); }
  await link.waitFor({ timeout: 10000 });
  const box = await link.evaluate((a) => {
    const r = a.getBoundingClientRect(), hit = (dy) => { const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2 + dy); return e === a || a.contains(e); };
    return { w: Math.round(r.width), h: hit(-21) && hit(21) ? 44 : Math.round(r.height), now: a.parentElement.querySelectorAll('[aria-current=page]').length };
  });
  assert.ok(box.w >= 44 && box.h >= 44 && box.now === 1, tag + ' 누름 칸·지금 판 표시 ' + JSON.stringify(box));
  await Promise.all([p.waitForURL((u) => u.pathname.startsWith(PASS_BASE[ver]), { timeout: 20000 }), link.click()]);
}
async function passSeen(p, ver, { key, moment, lang }, tag) {
  if (ver === '41') await p.waitForFunction(([key, moment]) => window.LT41?.tree?.id === key && window.LT41.momentId === moment, [key, moment], { timeout: 20000 }).catch(async () => assert.fail(tag + ' 4.1 에서 같은 트리·순간이 열린다 ' + await p.evaluate(() => location.hash + ' ' + window.LT41?.tree?.id + ' ' + window.LT41?.momentId)));
  else await p.waitForFunction(([key, moment]) => typeof TreePage === 'object' && TreePage.tree?.key === key && TreePage.now?.momentKey === moment && !document.getElementById('treePage').hidden, [key, moment], { timeout: 20000 });
  assert.equal(await p.evaluate(() => document.documentElement.lang.slice(0, 2)), lang, tag + ' 말이 이어진다');
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, tag + ' 가로 넘침 0');
}
test('#3115 통로: 4.1 · 5 · 5.1 여섯 방향(손님·회원 × 390·1440)에서 같은 트리·순간·말이 이어지고, 비공개 트리는 드러나지 않으며, 저장하지 않은 글은 먼저 묻는다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async (t) => {
  const SHARE = 'share' + 'P'.repeat(20), SECRET = '남의 비밀 트리';
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const b = await device(browser, server.origin, { as: 'subject-b' });
  const [openKey, hidden] = await b.p.evaluate(async ([m, s, secret]) => [(await account.save({ name: '남의 공개 트리', skin: 'mind', moments: m })).key, (await account.save({ name: secret, skin: 'mind', moments: s })).key], [PASS_MOMENTS('b'), PASS_MOMENTS('s'), SECRET]);
  await server.publish({ subjectId: 'subject-b', treeId: openKey, shareId: SHARE });
  await b.ctx.close();
  const quiet = (p) => p.evaluate(() => localStorage.setItem('lt72.brandHintSeen', '1'));
  const ROUND = ['5', '51', '41', '51', '5', '41'];   // 4.1→5→5.1→4.1→5.1→5→4.1
  for (const width of [390, 1440]) for (const who of ['guest', 'member']) {
    const lang = width === 390 ? 'ko' : 'ja';
    let dev;
    if (who === 'member') dev = await device(browser, server.origin, { width });
    else {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: 844 }, reducedMotion: 'reduce' }), p = await ctx.newPage(), errors = [];
      p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      await p.goto(server.origin + '/v5/?lang=' + lang); dev = { ctx, p, errors };
    }
    const { p } = dev; await quiet(p);
    if (who === 'member') p.on('console', (m) => { if (m.type() === 'error') dev.errors.push(m.text()); });
    const spots = [{ who: '남의 공개 트리', key: SHARE, moment: 'b-pass-0002', url: '/v41/?lang=' + lang + '#visit/' + SHARE + '/book?moment=b-pass-0002' }];
    if (who === 'member') {
      const key = await p.evaluate(async (m) => (await account.save({ name: '내 트리', skin: 'mind', moments: m })).key, PASS_MOMENTS('a'));
      spots.push({ who: '내 트리', key, moment: 'a-pass-0002', url: '/v41/?account=1&lang=' + lang + '#my/tree?tree=' + key + '&moment=a-pass-0002' });
    }
    for (const spot of spots) {
      const at = { ...spot, lang }, tag = [width, who, spot.who].join(' ');
      await p.goto('about:blank'); await p.goto(server.origin + spot.url);
      await passSeen(p, '41', at, tag + ' 시작');
      let from = '41';
      for (const to of ROUND) { const step = tag + ' ' + from + '→' + to; await passTo(p, to, step); await passSeen(p, to, at, step); from = to; }
      // 뒤로 가기: 방금 보던 판의 같은 트리·순간으로 돌아온다.
      await p.goBack(); await p.waitForURL((u) => u.pathname.startsWith('/v5/'), { timeout: 20000 }); await passSeen(p, '5', at, tag + ' 뒤로');
    }
    // 비공개 트리: 없는 트리와 똑같이 보이고, 판을 바꿔도 이름이 나오지 않는다.
    if (width === 390) {
      const said = async (key) => {
        await p.goto(server.origin + '/v51/tree?t=' + key + '&lang=ko');
        await p.waitForFunction(() => location.pathname === '/v51/' && document.documentElement.classList.contains('up') && document.getElementById('treePage').hidden, null, { timeout: 15000 });
        const notice=p.locator('#toast'); await notice.waitFor({state:'visible'}); assert.equal((await notice.innerText()).trim(),await p.evaluate(()=>T('cantOpenThisTree')));
        await notice.waitFor({state:'hidden'}); await p.evaluate(async()=>{await document.fonts.ready; await new Promise(requestAnimationFrame); Limo51.settle();});
        const out = [await p.evaluate(() => { document.querySelector('#laneForYou .cardGrid')?.replaceChildren(); return document.body.innerText; })];      // 나를 위한 순간은 열 때마다 차례를 섞는다
        for (const ver of ['5', '41']) { await p.goto(server.origin + await p.evaluate((v) => Ver.href(v), ver)); if(ver==='5') await p.waitForFunction(()=>typeof Ver==='object'&&document.documentElement.classList.contains('up'),null,{timeout:15000});
          else await p.waitForFunction(()=>document.querySelector('#version-open')&&document.documentElement.dataset.ltAuthPhase==='ready'&&['in','out'].includes(document.body.dataset.member),null,{timeout:15000});
          await p.evaluate(async()=>{await document.fonts.ready; await new Promise(requestAnimationFrame);});
          out.push(await p.evaluate(() => document.body.innerText)); if (ver === '5') assert.ok(await p.evaluate(() => typeof Ver === 'object')); }
        return out;
      };
      const mine = await said(hidden), none = await said('nosuchtree0');
      assert.ok(!mine.join('\n').includes(SECRET), who + ' 비공개 트리 이름 0');
      assert.deepEqual(mine.map((s) => s.replace(/\s+/g, ' ')), none.map((s) => s.replace(/\s+/g, ' ')), who + ' 비공개 트리와 없는 트리의 화면이 같다');
    }
    const own = dev.errors.filter((e) => !/Failed to load resource/.test(e));   // 없는 트리를 물은 404·403 기록만 뺀다
    assert.deepEqual(own, [], width + ' ' + who + ' 콘솔 오류 0');
    if (who === 'member' && width === 390) {
      // 저장하지 않은 댓글이 있으면 먼저 묻는다: 취소하면 글이 남고, 그래도 가기를 누르면 간다.
      await p.goto(server.origin + '/v51/tree?t=' + SHARE + '&m=b-pass-0002&lang=ko'); await passSeen(p, '51', { key: SHARE, moment: 'b-pass-0002', lang: 'ko' }, '묻기');
      await tapTalk(p); await p.locator('#sayText').fill('아직 안 보낸 글'); await p.locator('#sayText').blur(); await p.locator('#pkShut').click();
      const link = await oldLink(p);
      await link.click();
      await p.locator('#ask[open]').waitFor({ timeout: 5000 });
      assert.match(await p.locator('#askText').innerText(), /저장하지 않은 글/);
      await p.locator('#askNo').click();
      assert.deepEqual(await p.evaluate(() => [location.pathname, document.getElementById('sayText').value]), ['/v51/tree', '아직 안 보낸 글']);
      await link.click();
      await p.locator('#askYes').click();
      await p.waitForURL((u) => u.pathname === '/v41/', { timeout: 20000 });
      // 첫 방문 말풍선이 떠 있는 동안에도 내 메뉴에서 두 번 안에 다른 두 판으로 간다.
      await p.goto(server.origin + '/v51/?lang=ko'); await p.evaluate(() => localStorage.removeItem('lt72.brandHintSeen')); await p.reload(); await p.waitForFunction(() => typeof Store === 'object' && !!Store.nick && document.documentElement.classList.contains('up'), null, { timeout: 20000 }); await oldHome(p); await p.locator('#brandHint').waitFor({ timeout: 10000 });
      await p.locator('#meGo').click(); await p.locator('#mine[open]').waitFor({ timeout: 5000 }); await mineRow(p, 'a[data-to41]');
      assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#mine :is(a[data-to41],a[data-ver])')].map((a) => [a.getAttribute('href').split('?')[0], a.getBoundingClientRect().height >= 44])), [['/v41/', true], ['/v5/', true]]);
      await (await turnTo(p, 'a[data-ver="5"]')).click(); await p.waitForURL((u) => u.pathname.startsWith('/v5/'), { timeout: 20000 });
    }
    // 4.1 판 고르기: 여섯 말 · 밤과 정원에서 넘침 0 · 44px · 지금 판 하나.
    if (who === 'guest') for (const theme of ['night', 'garden']) for (const l of LANGS5) {
      await p.goto('about:blank'); await p.evaluate(() => 0); await p.goto(server.origin + '/v41/?lang=' + l + '#home'); await p.locator('#version-open').waitFor();
      await p.evaluate((v) => { document.documentElement.dataset.ltTheme = v; }, theme);
      await p.waitForFunction((v) => document.documentElement.lang.startsWith(v), l, { timeout: 15000 });
      const before = await p.locator('#version-open').boundingBox();
      await p.locator('#version-open').click(); await p.locator('#version-panel').waitFor({ timeout: 5000 });
      const got = await p.evaluate(() => {
        const d = document.getElementById('version-panel'), r = d.getBoundingClientRect(), btn = document.getElementById('version-open');
        return { inside: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, rows: [...d.querySelectorAll('a')].map((a) => [a.dataset.ver, a.scrollWidth <= a.clientWidth, a.getBoundingClientRect().height >= 44, !!a.textContent.trim() && !/shell\./.test(a.textContent), a.getAttribute('aria-current')]), page: document.documentElement.scrollWidth <= innerWidth + 1, btn: btn.scrollWidth <= btn.clientWidth + 1, solid: /^rgb\(/.test(getComputedStyle(d).backgroundColor) };
      });
      assert.deepEqual(got, { inside: true, rows: [['41', true, true, true, 'page'], ['5', true, true, true, null], ['51', true, true, true, null]], page: true, btn: true, solid: true }, [width, theme, l].join(' '));
      assert.deepEqual([Math.round(before.width), before.height], [width === 390 ? 70 : 76, 44], l + ' 단추 폭은 말과 상관없이 같다');
      await p.keyboard.press('Escape'); assert.ok(await p.locator('#version-panel').isHidden(), 'Esc 로 닫힌다');
    }
    await dev.ctx.close();
  }
});

// #3115: 5.1 회원이 4.1 에서만 쓰던 내 권리 셋 — 제재 안내와 이의 신청 · AI 회원 반응 설정 · 안 보기로 한 것 목록.
test('#3115 5.1 내 권리: 제재 다섯 종류 안내·이의 신청(성공·실패·이미 보냄·기다림/받아들임/거절 까닭)·AI 반응 설정 실패 되돌림·안 보기 목록 다시 보기·손님 0·360/390/1366 넘침 0·44px·키보드·콘솔 오류 0', { skip: REQUIRE ? false : skip, timeout: 300000 }, async (t) => {
  let failRule = null;
  const server = await startV5Server({ root: SITE, people: [], fail: (path, method) => failRule && failRule(path, method) ? 500 : 0 });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const P = 'lovetree', S = 'subject-a', repo = server.communityRepo;
  const nowIso = () => new Date().toISOString();
  const lift = () => repo.applySanction({ productId: P, subjectId: S, kind: 'lift', actorSubjectId: 'admin', at: nowIso() });
  const apply = async (kind, extra = {}) => {
    await lift();
    return repo.applySanction({ productId: P, subjectId: S, kind, reason: extra.reason || '시험 사유', endsAt: extra.endsAt ?? null, actorSubjectId: 'admin', at: nowIso() });
  };
  const up = async (dev) => {
    await dev.go('/v51/');
    await dev.p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && typeof Rights === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  };
  const waitSanction = (p) => p.waitForFunction(() => document.getElementById('rightsDialog')?.open && document.getElementById('rightsDialog').dataset.view === 'sanction' && (!!document.querySelector('#rightsDialog .rtRow') || /받은 제재가 없|불러오지 못/.test(document.getElementById('rightsDialog').innerText || '')), null, { timeout: 10000 });
  const dialogAudit = async (q) => {
    await q.evaluate(() => { const d = document.getElementById('rightsDialog'); if (d) d.scrollTop = 0; });
    await q.mouse.move(0, 0);
    const top = await q.evaluate(auditHitOwners, { within: '#rightsDialog' });
    await q.evaluate(() => { const d = document.getElementById('rightsDialog'); if (d) d.scrollTop = d.scrollHeight; });
    await q.waitForTimeout(60);
    await q.mouse.move(0, 0);
    const bot = await q.evaluate(auditHitOwners, { within: '#rightsDialog' });
    const over = await q.evaluate(() => {
      const d = document.getElementById('rightsDialog'), r = d.getBoundingClientRect(), out = [];
      for (const el of d.querySelectorAll('*')) { const b = el.getBoundingClientRect(); if (b.width && (b.left < r.left - 1 || b.right > r.right + 1)) out.push(el.tagName + '.' + el.className); }
      return { doc: document.documentElement.scrollWidth - innerWidth, box: d.scrollWidth - d.clientWidth, out: out.slice(0, 5) };
    });
    return { top, bot, over, names: [...new Set([...top.rows, ...bot.rows].map((r) => r.name))] };
  };

  const dev = await device(browser, server.origin, { width: 1366 });
  const { p } = dev;
  p.on('console', (m) => { if (m.type() === 'error') dev.errors.push('console ' + m.text()); });

  // 1) 제재 다섯 종류: 5.1 을 열면 무엇이 왜 언제까지 막혔는지 자동으로 알리고 이의 신청 칸을 둔다.
  const FUTURE = '2099-01-02T03:04:00.000Z';
  const EXPECT = {
    warn: { mode: 'warn', title: '경고를 받았어요', label: '경고', screen: false },
    restrict_write: { mode: 'restrict', title: '쓰기가 잠시 제한되어 있어요', label: '쓰기 제한', screen: false },
    suspend: { mode: 'screen', title: '계정이 정지되어 있어요', label: '정지', screen: true },
    suspend_permanent: { mode: 'screen', title: '계정이 영구 정지되었어요', label: '영구 정지', screen: true },
    force_withdraw: { mode: 'screen', title: '운영 정책에 따라 탈퇴 처리되었어요', label: '강제 탈퇴', screen: true }
  };
  for (const kind of Object.keys(EXPECT)) {
    const reason = '사유-' + kind;
    await apply(kind, { reason, endsAt: FUTURE });
    await up(dev);
    await waitSanction(p);
    const info = await p.evaluate(() => {
      const dlg = document.getElementById('rightsDialog'), rows = [...dlg.querySelectorAll('.rtRow')].map((r) => [r.dataset.row, r.querySelector('dt')?.textContent || '', r.querySelector('dd')?.textContent || '']);
      const ta = document.getElementById('rtAppealBody');
      return {
        mode: dlg.dataset.mode, kind: dlg.querySelector('.rtKind')?.textContent || '', title: document.getElementById('rtTitle')?.textContent || '', text: dlg.innerText,
        rows: Object.fromEntries(rows.map(([k, l, v]) => [k, { label: l, value: v }])),
        hasAppeal: !!ta, max: ta?.getAttribute('maxlength') || '', hasClose: !!document.getElementById('rtClose'), hasX: !!dlg.querySelector('.rtX'), hasLogout: !!document.getElementById('rtLogout'), hasSend: !!document.getElementById('rtAppealSend')
      };
    });
    const e = EXPECT[kind];
    assert.equal(info.mode, e.mode, kind + ': 창 모양');
    assert.deepEqual([info.kind, info.title], [e.label, e.title], kind + ': 종류 이름과 제목');
    assert.equal(info.rows.why?.value, reason, kind + ': 사유가 보인다');
    assert.equal(info.rows.why?.label, '사유');
    assert.ok(info.hasAppeal && info.hasSend && info.max === '1000', kind + ': 이의 신청 칸과 1000자 한도');
    if (kind === 'warn') {
      assert.ok(info.rows.what?.value.includes('막힌 것은 없어요'), '경고: 막는 것이 없다고 적는다');
      assert.equal(info.rows.until, undefined, '경고: 기간 칸 없음');
      assert.ok(info.hasClose && info.hasX && !info.hasLogout, '경고: 닫을 수 있는 창');
    } else if (kind === 'restrict_write') {
      assert.ok(info.rows.what?.value.includes('댓글·공감·담기') && info.rows.what?.value.includes('공유 만들기'), '쓰기 제한: 막는 것');
      assert.ok(info.rows.allowed?.value.includes('둘러보기·감상') && info.rows.allowed?.value.includes('나만 보는 기록 쓰기'), '쓰기 제한: 할 수 있는 것');
      assert.ok(info.rows.until?.value.includes('2099'), '쓰기 제한: 끝나는 때 ' + info.rows.until?.value);
      assert.ok(info.hasClose && info.hasX && !info.hasLogout, '쓰기 제한: 닫을 수 있는 창');
    } else {
      assert.ok(info.rows.what?.value.includes('모든 쓰기'), kind + ': 막는 것');
      assert.ok(!info.hasClose && !info.hasX && info.hasLogout, kind + ': 닫을 수 없는 안내 화면과 로그아웃');
      if (kind === 'suspend') {
        assert.ok(info.text.includes('정지 중에는 러브트리를 쓸 수 없어요') && info.rows.until?.value.includes('2099'), '정지: 안내와 끝나는 때');
      } else if (kind === 'suspend_permanent') {
        assert.ok(info.text.includes('영구 정지는 끝나는 날이 없어요') && info.rows.until?.value === '끝나는 날 없음', '영구 정지: 끝나는 날 없음');
      } else {
        assert.ok(info.text.includes('계정 자료는') && info.text.includes('지워져요'), '강제 탈퇴: 자료 삭제 안내');
        assert.ok(info.rows.until?.value.includes('보관한 뒤 지워요'), '강제 탈퇴: 보관 기간');
      }
      await p.keyboard.press('Escape');
      await p.waitForTimeout(150);
      assert.equal(await p.evaluate(() => document.getElementById('rightsDialog').open), true, kind + ': Escape 로 닫히지 않는다');
    }
    if (!e.screen) {
      await p.keyboard.press('Escape');
      await p.waitForFunction(() => !document.getElementById('rightsDialog').open, null, { timeout: 3000 });
    }
  }

  // 2) 제재가 없으면 자동 창이 없고, 내 메뉴의 설정 맨 아래에 내 권리 세 줄이 있다.
  await lift();
  await up(dev);
  await p.waitForTimeout(350);
  assert.equal(await p.evaluate(() => document.getElementById('rightsDialog').open), false, '제재가 없으면 자동 안내 없음');
  await p.locator('#meGo').click();
  await p.locator('#mine[open]').waitFor({ timeout: 5000 }); await mineRow(p, '#rtMenuSanction');
  const menu = await p.evaluate(() => ({
    headings: [document.querySelector('#mine h2').textContent.trim()],
    items: ['rtMenuSanction', 'rtMenuAi', 'rtMenuHides'].map((id) => document.getElementById(id)?.innerText.replace(/\s+/g, ' ').trim() || ''),
    hasMyData: !!document.getElementById('mdExport')
  }));
  assert.equal(menu.headings.at(-1), '안전', '디자인에 없는 기능은 설정의 [안전]에 있다');
  assert.deepEqual(menu.items, ['이의 신청', 'AI 회원의 반응', '안 보기로 한 것'], '내 권리 세 항목');
  assert.ok(menu.hasMyData, '기존 내 자료와 도움은 그대로');
  await p.locator('#rtMenuSanction').click();
  await waitSanction(p);
  assert.ok((await p.locator('#rightsDialog').innerText()).includes('지금은 받은 제재가 없어요.'), '제재 없음 안내');
  await p.locator('#rtClose').click();
  await p.waitForFunction(() => !document.getElementById('rightsDialog').open);

  // 3) 이의 신청: 1000자 한도 · 실패하면 글이 남음 · 연달아 눌러도 한 번만 · 보냄 뒤 기다림 상태
  await apply('restrict_write', { reason: '제재 사유 테스트', endsAt: FUTURE });
  await up(dev);
  await waitSanction(p);
  assert.equal(await p.locator('#rtAppealBody').getAttribute('maxlength'), '1000');
  await p.locator('#rtAppealBody').fill('가'.repeat(1000));
  assert.equal((await p.locator('#rtAppealBody').inputValue()).length, 1000);
  assert.equal((await p.locator('#rightsDialog .rtCount').innerText()).replace(/\s+/g, ''), '1000/1000자', '이의 신청 글자 수 안내');
  failRule = (path, method) => path === '/api/community/me/sanction/appeal' && method === 'POST';
  await p.locator('#rtAppealBody').fill('  제재가 억울합니다  ');
  await p.locator('#rtAppealSend').click();
  await p.waitForFunction(() => (document.getElementById('rtAppealErr')?.textContent || '').length > 0, null, { timeout: 8000 });
  assert.equal(await p.locator('#rtAppealErr').textContent(), '이의 신청을 보내지 못했어요. 잠시 뒤 다시 시도해 주세요.', '실패 까닭을 쉬운 말로');
  assert.equal(await p.locator('#rtAppealBody').inputValue(), '  제재가 억울합니다  ', '실패하면 쓴 글이 남는다');
  assert.equal(await p.locator('#rtAppealSend').isEnabled(), true, '실패하면 다시 보낼 수 있다');
  assert.equal((await repo.listAppeals({ productId: P, subjectId: S })).length, 0, '실패하면 신청이 남지 않는다');
  failRule = null;
  const apCalls = () => server.calls.filter((c) => c.path === '/api/community/me/sanction/appeal' && c.method === 'POST').length;
  const beforeSend = apCalls();
  await p.evaluate(() => { const b = document.getElementById('rtAppealSend'); b.click(); b.click(); });
  await p.waitForFunction(() => document.getElementById('rtAppealState')?.dataset.appealState === 'open', null, { timeout: 8000 });
  await p.waitForTimeout(200);
  assert.equal(apCalls(), beforeSend + 1, '두 번 눌러도 한 번만 보낸다');
  const stateOpen = await p.locator('#rtAppealState').innerText();
  assert.ok(stateOpen.includes('기다리는 중'), '보낸 뒤 기다림 상태: ' + stateOpen);
  assert.equal(await p.locator('#rtAppealBody').count(), 0, '이미 보낸 제재에는 글 칸이 없다');
  const appeals = await repo.listAppeals({ productId: P, subjectId: S });
  assert.equal(appeals.length, 1); assert.equal(appeals[0].body, '제재가 억울합니다', '앞뒤 공백을 뺀 글만 보낸다');

  // 4) 이미 보낸 제재에 다시 보내면 이미 보냄 안내와 지금 상태를 보여 준다.
  await lift();
  await apply('restrict_write', { reason: '이미 보냄 시험', endsAt: FUTURE });
  await up(dev);
  await waitSanction(p);
  const active = await repo.currentSanction({ productId: P, subjectId: S });
  const existing = await repo.createAppeal({ productId: P, subjectId: S, sanctionId: active.id, body: '먼저 보낸 이의', at: nowIso() });
  await p.locator('#rtAppealBody').fill('다시 보내 보기');
  await p.locator('#rtAppealSend').click();
  await p.waitForFunction(() => document.getElementById('rtAppealErr')?.textContent === '이 제재에는 이미 이의 신청을 보냈어요.', null, { timeout: 8000 });
  assert.equal(await p.locator('#rtAppealState').getAttribute('data-appeal-state'), 'open', '이미 보냄: 기다림 상태');
  assert.ok((await p.locator('#rtAppealState').innerText()).includes('기다리는 중'));

  // 5) 거절과 까닭 · 받아들임 상태
  await repo.decideAppeal({ productId: P, appealId: existing.id, status: 'rejected', reason: '증거가 부족해요', actorSubjectId: 'admin', at: nowIso() });
  await up(dev);
  await waitSanction(p);
  assert.equal(await p.locator('#rtAppealState').getAttribute('data-appeal-state'), 'rejected');
  assert.equal(await p.locator('#rtAppealState').innerText(), '이의 신청을 거절했어요. 까닭: 증거가 부족해요', '거절과 까닭');
  assert.equal(await p.locator('#rtAppealBody').count(), 0);
  await lift();
  await apply('restrict_write', { reason: '받아들임 시험', endsAt: FUTURE });
  await up(dev);
  await waitSanction(p);
  const active2 = await repo.currentSanction({ productId: P, subjectId: S });
  const appeal2 = await repo.createAppeal({ productId: P, subjectId: S, sanctionId: active2.id, body: '받아 주세요', at: nowIso() });
  await repo.decideAppeal({ productId: P, appealId: appeal2.id, status: 'accepted', reason: '확인 결과 잘못이 없었어요', actorSubjectId: 'admin', at: nowIso() });
  await up(dev);
  await waitSanction(p);
  assert.equal(await p.locator('#rtAppealState').getAttribute('data-appeal-state'), 'accepted');
  assert.ok((await p.locator('#rtAppealState').innerText()).includes('받아들였어요'), '받아들임 상태');
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.getElementById('rightsDialog').open);

  // 6) AI 회원의 반응: 같은 뜻의 범위(모두 받기 · 댓글은 빼기), 실패하면 스위치가 원래대로 돌아오고 까닭을 알린다.
  await lift();
  await repo.setAiReactionSettings({ productId: P, subjectId: S, receiveAi: true, scope: 'all' });
  await up(dev);
  await p.locator('#meGo').click();
  await mineRow(p, '#rtMenuAi'); await p.locator('#rtMenuAi').click();
  await p.waitForFunction(() => document.getElementById('rightsDialog')?.dataset.view === 'ai' && !!document.getElementById('rtAiSwitch'), null, { timeout: 8000 });
  const ai0 = await p.evaluate(() => ({
    checked: document.getElementById('rtAiSwitch').getAttribute('aria-checked'), label: document.getElementById('rtAiSwitch').innerText.trim(), role: document.getElementById('rtAiSwitch').getAttribute('role'),
    scopeHidden: document.getElementById('rtAiScope').hidden,
    radios: [...document.querySelectorAll('#rtAiScope [data-scope]')].map((b) => [b.dataset.scope, b.innerText.trim(), b.getAttribute('aria-checked'), b.getAttribute('role')]),
    text: document.getElementById('rightsDialog').innerText
  }));
  assert.deepEqual([ai0.checked, ai0.label, ai0.role, ai0.scopeHidden], ['true', '받음', 'switch', false], 'AI 반응 기본 받음');
  assert.deepEqual(ai0.radios, [['all', '모두 받기', 'true', 'radio'], ['no_comments', '댓글은 빼기', 'false', 'radio']], '4.1 과 같은 두 범위');
  assert.ok(ai0.text.includes('공감·댓글·담기') && ai0.text.includes('이미 받은 AI 댓글은 지우지 않고 숨겨요'), '범위 뜻을 화면에 적는다');
  await p.locator('#rtAiScope [data-scope=no_comments]').click();
  await p.waitForFunction(() => document.querySelector('#rtAiScope [data-scope=no_comments]')?.getAttribute('aria-checked') === 'true', null, { timeout: 8000 });
  assert.equal((await repo.getAiReactionSettings({ productId: P, subjectId: S })).scope, 'no_comments', '댓글은 빼기 저장');
  failRule = (path, method) => path === '/api/community/me/ai-reactions' && method === 'PUT';
  await p.locator('#rtAiSwitch').click();
  await p.waitForFunction(() => (document.getElementById('rtAiErr')?.textContent || '').length > 0, null, { timeout: 8000 });
  assert.equal(await p.locator('#rtAiErr').textContent(), 'AI 회원의 반응 설정을 바꾸지 못했어요. 잠시 뒤 다시 시도해 주세요.', '스위치 실패 까닭');
  assert.deepEqual([await p.locator('#rtAiSwitch').getAttribute('aria-checked'), (await p.locator('#rtAiSwitch').innerText()).trim()], ['true', '받음'], '실패하면 스위치가 원래대로 돌아온다');
  assert.equal(await p.locator('#rtAiScope').isHidden(), false, '실패하면 범위 칸도 원래대로 보인다');
  assert.deepEqual(await repo.getAiReactionSettings({ productId: P, subjectId: S }), { receiveAi: true, scope: 'no_comments' }, '실패하면 서버 값도 그대로');
  failRule = null;
  await p.locator('#rtAiSwitch').click();
  await p.waitForFunction(() => document.getElementById('rtAiSwitch')?.getAttribute('aria-checked') === 'false', null, { timeout: 8000 });
  assert.deepEqual([(await p.locator('#rtAiSwitch').innerText()).trim(), await p.locator('#rtAiScope').isHidden()], ['안 받음', true], '끄면 안 받음·범위 숨김');
  assert.deepEqual(await repo.getAiReactionSettings({ productId: P, subjectId: S }), { receiveAi: false, scope: 'no_comments' });
  await up(dev);
  await p.locator('#meGo').click();
  await mineRow(p, '#rtMenuAi'); await p.locator('#rtMenuAi').click();
  await p.waitForFunction(() => document.getElementById('rightsDialog')?.dataset.view === 'ai' && !!document.getElementById('rtAiSwitch'), null, { timeout: 8000 });
  assert.equal(await p.locator('#rtAiSwitch').getAttribute('aria-checked'), 'false', '다시 열어도 안 받음이 남는다');
  await p.locator('#rtAiSwitch').click();
  await p.waitForFunction(() => document.getElementById('rtAiSwitch')?.getAttribute('aria-checked') === 'true', null, { timeout: 8000 });
  await p.locator('#rtAiScope [data-scope=all]').click();
  await p.waitForFunction(() => document.querySelector('#rtAiScope [data-scope=all]')?.getAttribute('aria-checked') === 'true', null, { timeout: 8000 });
  assert.deepEqual(await repo.getAiReactionSettings({ productId: P, subjectId: S }), { receiveAi: true, scope: 'all' });
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.getElementById('rightsDialog').open);

  // 7) 안 보기로 한 것: 트리·순간·댓글·사람을 나눠 보이고 '차단한 러비'와 다르다고 적는다 · 실패하면 남고 다시 보기는 풀린다.
  await repo.upsertViewerHide({ productId: P, subjectId: S, kind: 'tree', itemId: 'hide-tree-1', title: '가린 트리', hiddenAt: nowIso() });
  await repo.upsertViewerHide({ productId: P, subjectId: S, kind: 'moment', itemId: 'hide-moment-1', title: '가린 순간', hiddenAt: nowIso() });
  await repo.upsertViewerHide({ productId: P, subjectId: S, kind: 'comment', itemId: 'hide-comment-1', title: '가린 댓글', hiddenAt: nowIso() });
  await repo.upsertViewerHide({ productId: P, subjectId: S, kind: 'owner', itemId: 'hidden_lovee', title: '', hiddenAt: nowIso() });
  await up(dev);
  await p.evaluate(() => Safe.ready());
  await p.waitForFunction(() => Safe.hidesTree('hide-tree-1') && Safe.hidesMoment('hide-moment-1') && Safe.hidesComment('hide-comment-1') && Safe.hidesWho('hidden_lovee'), null, { timeout: 8000 });
  await p.locator('#meGo').click();
  await mineRow(p, '#rtMenuHides'); await p.locator('#rtMenuHides').click();
  await p.waitForFunction(() => document.getElementById('rightsDialog')?.dataset.view === 'hides' && document.querySelectorAll('#rightsDialog .rtHideRow').length === 4, null, { timeout: 8000 });
  const hidesUi = await p.evaluate(() => {
    const dlg = document.getElementById('rightsDialog'), note = dlg.querySelector('.rtNote')?.textContent || '';
    const groups = [...dlg.querySelectorAll('.rtGroup')].map((g) => ({
      kind: g.dataset.kind, heading: g.querySelector('h3')?.innerText.replace(/\s+/g, ' ').trim() || '',
      rows: [...g.querySelectorAll('.rtHideRow')].map((r) => ({ title: r.querySelector('b')?.textContent || '', button: r.querySelector('button')?.textContent.trim() || '', aria: r.querySelector('button')?.getAttribute('aria-label') || '' }))
    }));
    return { note, groups };
  });
  assert.ok(hidesUi.note.includes('차단한 러비') && hidesUi.note.includes('달라요'), '차단한 러비와 다른 것임을 쉬운 말로');
  assert.deepEqual(hidesUi.groups.map((g) => [g.kind, g.heading]), [['tree', '트리 1'], ['moment', '순간 1'], ['comment', '댓글 1'], ['owner', '사람 1']], '트리·순간·댓글·사람으로 나눠 보인다');
  assert.deepEqual(hidesUi.groups.map((g) => g.rows[0].title), ['가린 트리', '가린 순간', '가린 댓글', '@hidden_lovee']);
  assert.ok(hidesUi.groups.every((g) => g.rows[0].button === '다시 보기' && g.rows[0].aria.includes('다시 보기')), '다시 보기 단추와 읽기 이름');
  failRule = (path, method) => path.startsWith('/api/community/me/viewer-hides/') && method === 'DELETE';
  await p.locator('#rightsDialog li[data-kind="tree"] button').click();
  await p.waitForFunction(() => (document.getElementById('rtHidesErr')?.textContent || '').length > 0, null, { timeout: 8000 });
  assert.equal(await p.locator('#rtHidesErr').textContent(), '다시 보게 하지 못했어요. 잠시 뒤 다시 시도해 주세요.', '다시 보기 실패 까닭');
  assert.equal(await p.locator('#rightsDialog li[data-kind="tree"]').count(), 1, '실패하면 줄이 남는다');
  assert.equal(await p.locator('#rightsDialog li[data-kind="tree"] button').isEnabled(), true, '실패하면 다시 누를 수 있다');
  assert.equal((await repo.listViewerHides({ productId: P, subjectId: S })).length, 4, '실패하면 서버 목록 그대로');
  failRule = null;
  await p.locator('#rightsDialog li[data-kind="tree"] button').click();
  await p.waitForFunction(() => !document.querySelector('#rightsDialog li[data-kind="tree"]'), null, { timeout: 8000 });
  assert.equal(await p.locator('#rtHidesNotice').textContent(), '다시 보게 했어요.');
  assert.equal(await p.evaluate(() => Safe.hidesTree('hide-tree-1')), false, '다시 보기를 누르면 이 화면의 가림도 풀린다(트리)');
  await p.locator('#rightsDialog li[data-kind="moment"] button').click();
  await p.waitForFunction(() => !document.querySelector('#rightsDialog li[data-kind="moment"]'), null, { timeout: 8000 });
  assert.equal(await p.evaluate(() => Safe.hidesMoment('hide-moment-1')), false, '다시 보기를 누르면 이 화면의 가림도 풀린다(순간)');
  await p.locator('#rightsDialog li[data-kind="comment"] button').click();
  await p.waitForFunction(() => !document.querySelector('#rightsDialog li[data-kind="comment"]'), null, { timeout: 8000 });
  assert.equal(await p.evaluate(() => Safe.hidesComment('hide-comment-1')), false, '다시 보기를 누르면 이 화면의 가림도 풀린다(댓글)');
  await p.locator('#rightsDialog li[data-kind="owner"] button').click();
  await p.waitForFunction(() => !document.querySelector('#rightsDialog li[data-kind="owner"]'), null, { timeout: 8000 });
  assert.equal(await p.evaluate(() => Safe.hidesWho('hidden_lovee')), false, '다시 보기를 누르면 이 화면의 가림도 풀린다(사람)');
  assert.deepEqual(await repo.listViewerHides({ productId: P, subjectId: S }), [], '서버 목록이 빈다');
  const emptyGroups = await p.evaluate(() => [...document.querySelectorAll('#rightsDialog .rtGroup')].map((g) => [g.dataset.kind, g.querySelectorAll('.rtHideRow').length, g.querySelector('.rtEmpty')?.textContent || '']));
  assert.deepEqual(emptyGroups, [['tree', 0, '없어요.'], ['moment', 0, '없어요.'], ['comment', 0, '없어요.'], ['owner', 0, '없어요.']], '빈 갈래 안내');
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.getElementById('rightsDialog').open);

  // 8) 키보드: Enter 로 내 권리를 열고 Escape 로 닫으면 연 자리로 초점이 돌아온다.
  await p.locator('#meGo').focus();
  await p.keyboard.press('Enter');
  await p.locator('#mine[open]').waitFor({ timeout: 5000 });
  await mineRow(p, '#rtMenuAi'); await p.locator('#rtMenuAi').focus();
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => document.getElementById('rightsDialog')?.open && document.getElementById('rightsDialog').dataset.view === 'ai' && !!document.getElementById('rtAiSwitch'), null, { timeout: 8000 });
  assert.equal(await p.evaluate(() => document.getElementById('rightsDialog').contains(document.activeElement)), true, '키보드로 연 창 안에 초점');
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.getElementById('rightsDialog').open);
  await p.waitForFunction(() => document.activeElement?.id === 'meGo', null, { timeout: 3000 });
  const expectedErrors = dev.errors.filter((e) => !/Failed to load resource: the server responded with a status of (409|500)/.test(e));
  assert.deepEqual(expectedErrors, [], '기능 시험: 콘솔 오류 0(일부러 만든 409·500 제외)');
  await dev.ctx.close();

  // 9) 손님: 권리 창·메뉴가 없고 권리 서버 길을 부르지 않는다.
  await repo.setAiReactionSettings({ productId: P, subjectId: S, receiveAi: true, scope: 'all' });
  await repo.upsertViewerHide({ productId: P, subjectId: S, kind: 'tree', itemId: 'hide-tree-1', title: '가린 트리', hiddenAt: nowIso() });
  await repo.upsertViewerHide({ productId: P, subjectId: S, kind: 'moment', itemId: 'hide-moment-1', title: '가린 순간', hiddenAt: nowIso() });
  await repo.upsertViewerHide({ productId: P, subjectId: S, kind: 'owner', itemId: 'hidden_lovee', title: '', hiddenAt: nowIso() });
  await apply('restrict_write', { reason: '너비 시험', endsAt: FUTURE });
  const mark = server.calls.length;
  const guest = await heroGuest(browser, server.origin, 390, '/v51/');
  guest.p.on('console', (m) => { if (m.type() === 'error') guest.errors.push('console ' + m.text()); });
  await guest.p.waitForFunction(() => typeof Rights === 'object' && typeof Store === 'object' && Store.nick === '' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
  await guest.p.waitForTimeout(350);
  const guestFacts = await guest.p.evaluate(() => ({
    open: document.getElementById('rightsDialog')?.open || false,
    hasMenu: !!document.querySelector('#mine #rtMenuSanction, #rtMenuSanction'),
    hasRows: !!document.querySelector('#rightsDialog .rtRow')
  }));
  assert.deepEqual(guestFacts, { open: false, hasMenu: false, hasRows: false }, '손님에게 권리 창·메뉴 없음');
  const guestCalls = server.calls.slice(mark).filter((c) => ['/api/community/me/sanction', '/api/community/me/ai-reactions', '/api/community/me/viewer-hides'].includes(c.path));
  assert.deepEqual(guestCalls, [], '손님은 권리 서버 길을 부르지 않는다');
  assert.deepEqual(guest.errors, [], '손님 첫 화면 콘솔 오류 0');
  await guest.ctx.close();

  // 10) 360·390·1366: 제재 안내 · AI 설정 · 안 보기 목록과 내 메뉴가 넘치지 않고 누름 칸 44px · 콘솔 오류 0
  for (const width of [360, 390, 1366]) {
    const m = await device(browser, server.origin, { width });
    const q = m.p;
    q.on('console', (msg) => { if (msg.type() === 'error') m.errors.push('console ' + msg.text()); });
    await up(m);
    await waitSanction(q);
    await q.mouse.move(0, 0);
    const sAudit = await dialogAudit(q);
    assert.ok(sAudit.over.doc <= 0 && sAudit.over.box <= 0, width + ': 제재 창 가로 넘침 0 ' + JSON.stringify(sAudit.over));
    assert.deepEqual(sAudit.over.out, [], width + ': 제재 창 밖으로 넘친 것 0');
    assert.ok(sAudit.names.length >= 4, width + ': 제재 창 누름 칸 수 ' + sAudit.names.length);
    for (const [phase, hits] of [['위', sAudit.top], ['아래', sAudit.bot]]) {
      assert.ok(hits.overflowX <= 0, width + ' 제재 창 ' + phase + ' 넘침 ' + hits.overflowX);
      assert.deepEqual(hits.small, [], width + ' 제재 창 ' + phase + ' 누름 칸 44px');
      assert.deepEqual(hits.misses, [], width + ' 제재 창 ' + phase + ' 가리는 것 0');
      assert.deepEqual(hits.overlaps, [], width + ' 제재 창 ' + phase + ' 겹침 0');
    }
    await q.keyboard.press('Escape');
    await q.waitForFunction(() => !document.getElementById('rightsDialog').open, null, { timeout: 3000 });
    await q.locator('#meGo').click();
    await q.locator('#mine[open]').waitFor({ timeout: 5000 });
    await q.mouse.move(0, 0);
    const mineOver = await q.evaluate(() => {
      const box = document.getElementById('mine'), r = box.getBoundingClientRect(), out = [];
      for (const el of box.querySelectorAll('*')) { const b = el.getBoundingClientRect(); if (b.width && (b.left < r.left - 1 || b.right > r.right + 1)) out.push(el.tagName + '.' + el.className); }
      return { doc: document.documentElement.scrollWidth - innerWidth, box: box.scrollWidth - box.clientWidth, out: out.slice(0, 5) };
    });
    assert.ok(mineOver.doc <= 0 && mineOver.box <= 0, width + ': 내 메뉴 가로 넘침 0');
    assert.deepEqual(mineOver.out, [], width + ': 내 메뉴 밖으로 넘친 것 0');
    const mineHits = await q.evaluate(auditHitOwners, { within: '#mine' });
    assert.ok(mineHits.count >= 8 && mineHits.overflowX <= 0, width + ': 내 메뉴 누름 칸 수·넘침');
    assert.deepEqual([mineHits.small, mineHits.misses, mineHits.overlaps], [[], [], []], width + ': 내 메뉴 44px·가림·겹침 0');
    await mineRow(q, '#rtMenuAi'); await q.locator('#rtMenuAi').click();
    await q.waitForFunction(() => document.getElementById('rightsDialog')?.dataset.view === 'ai' && !!document.getElementById('rtAiSwitch'), null, { timeout: 8000 });
    await q.mouse.move(0, 0);
    const aAudit = await dialogAudit(q);
    assert.ok(aAudit.over.doc <= 0 && aAudit.over.box <= 0, width + ': AI 설정 창 가로 넘침 0 ' + JSON.stringify(aAudit.over));
    assert.deepEqual(aAudit.over.out, [], width + ': AI 설정 창 밖으로 넘친 것 0');
    assert.ok(aAudit.names.length >= 4, width + ': AI 설정 창 누름 칸 수 ' + aAudit.names.length);
    for (const [phase, hits] of [['위', aAudit.top], ['아래', aAudit.bot]]) {
      assert.ok(hits.overflowX <= 0, width + ' AI 설정 창 ' + phase + ' 넘침 ' + hits.overflowX);
      assert.deepEqual(hits.small, [], width + ' AI 설정 창 ' + phase + ' 누름 칸 44px');
      assert.deepEqual(hits.misses, [], width + ' AI 설정 창 ' + phase + ' 가리는 것 0');
      assert.deepEqual(hits.overlaps, [], width + ' AI 설정 창 ' + phase + ' 겹침 0');
    }
    await q.keyboard.press('Escape');
    await q.waitForFunction(() => !document.getElementById('rightsDialog').open, null, { timeout: 3000 });
    await q.locator('#meGo').click();
    await mineRow(q, '#rtMenuHides'); await q.locator('#rtMenuHides').click();
    await q.waitForFunction(() => document.getElementById('rightsDialog')?.dataset.view === 'hides' && document.querySelectorAll('#rightsDialog .rtHideRow').length === 3, null, { timeout: 8000 });
    await q.mouse.move(0, 0);
    const hAudit = await dialogAudit(q);
    assert.ok(hAudit.over.doc <= 0 && hAudit.over.box <= 0, width + ': 안 보기 창 가로 넘침 0 ' + JSON.stringify(hAudit.over));
    assert.deepEqual(hAudit.over.out, [], width + ': 안 보기 창 밖으로 넘친 것 0');
    assert.ok(hAudit.names.length >= 4, width + ': 안 보기 창 누름 칸 수 ' + hAudit.names.length);
    for (const [phase, hits] of [['위', hAudit.top], ['아래', hAudit.bot]]) {
      assert.ok(hits.overflowX <= 0, width + ' 안 보기 창 ' + phase + ' 넘침 ' + hits.overflowX);
      assert.deepEqual(hits.small, [], width + ' 안 보기 창 ' + phase + ' 누름 칸 44px');
      assert.deepEqual(hits.misses, [], width + ' 안 보기 창 ' + phase + ' 가리는 것 0');
      assert.deepEqual(hits.overlaps, [], width + ' 안 보기 창 ' + phase + ' 겹침 0');
    }
    await q.keyboard.press('Escape');
    await q.waitForFunction(() => !document.getElementById('rightsDialog').open, null, { timeout: 3000 });
    assert.deepEqual(m.errors, [], width + ': 화면·콘솔 오류 0');
    await m.ctx.close();
  }
});

// ================= #3063 러브트리 5.1: 놀이 메뉴 · '뭐야, 이 사람?' 목록 · 공유하는 한마디 =================
const inArcade63 = (p, sel) => p.locator('#arcade').locator(sel);
const door63 = async (dev, path = '/v51/door') => {
  await dev.go(path);
  await dev.p.waitForFunction(() => typeof Arcade === 'object' && document.documentElement.classList.contains('up') && !!document.getElementById('door').shadowRoot?.querySelector('#tour'), null, { timeout: 20000 });
};
const lobby63 = async (p) => { await p.evaluate(() => { Arcade.shut(); Arcade.open('whothis'); }); await inArcade63(p, '[data-find="0"]').waitFor({ timeout: 10000 }); await p.waitForFunction(() => !/불러오는/.test(document.getElementById('arcade').shadowRoot.querySelector('.fbNote').textContent), null, { timeout: 10000 }); };
// 놀이판의 단추는 디자인의 크기 그대로 보이고 누름 칸만 44 로 넓다(#3213). 그래서 놀이판은 넓힌 누름 칸으로 잰다.
const audit63 = async (p, sel) => { const got = await audit63box(p, sel); if (['arcade', '#share'].includes(sel)) got.small = (await p.evaluate(auditHitOwners, { within: sel === 'arcade' ? '#modal' : '#share' })).small; return got; };
const audit63box = (p, sel) => p.evaluate((sel) => {
  const m = sel === '#share' ? document.getElementById('share') : document.getElementById('arcade').shadowRoot.querySelector('#modal');
  const seen = [...m.querySelectorAll('button, a, textarea')].filter((e) => e.getClientRects().length), box = m.getBoundingClientRect();
  return { wide: m.scrollWidth - m.clientWidth, page: document.documentElement.scrollWidth - innerWidth, out: box.left < -1 || box.right > innerWidth + 1 || box.top < -1 || box.bottom > innerHeight + 1,
    small: seen.map((e) => [e.id || e.className || e.textContent, e.getBoundingClientRect()]).filter(([, r]) => r.width < 43.6 || r.height < 43.6).map(([n, r]) => n + ' ' + r.width.toFixed(1) + 'x' + r.height.toFixed(1)),
    bad: /undefined|\bnull\b|NaN/.test(m.textContent) };
}, sel);
const CLEAN63 = { wide: 0, page: 0, out: false, small: [], bad: false };

test('#3063 5.1 놀이: 메뉴와 안의 이름이 같고, 규칙은 첫 장면에만, 목록에서 골라 보고, 손님도 결과까지 가서 공유한다(320·390·768·844×390·1366)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  let failList = false, failReact = false;
  const server = await startV5Server({ root: SITE, fail: (path) => (failList && path === '/api/v5/discoveries') || (failReact && path.endsWith('/reactions')) ? 500 : 0 });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const guest = await page(browser, server.origin, { width: 390 });
  const { p, errors } = guest;
  await guest.go('/v51/play?lab=1'); await p.locator('#plBody .plCards').waitFor({ timeout: 20000 });      // 11판부터 놀이 목록은 놀이 화면에만 있다
  await p.evaluate(() => document.querySelector('#plBody .plCards').scrollIntoView({ block: 'center' }));
  await p.waitForFunction(() => [...document.querySelectorAll('#plBody .plCards img')].every((i) => i.naturalWidth > 0), null, { timeout: 10000 });
  const menu = await p.evaluate(() => { const r = document.getElementById('plays'); return {
    chips: [...r.querySelectorAll('#plChips button')].map((b) => b.textContent),
    plays: [...r.querySelectorAll('.plCards .gameCard:has(small)')].map((b) => [b.dataset.game, b.querySelector('strong').textContent]) }; });
  assert.deepEqual(menu.chips, ['전체', '입덕 순간', '명장면', '웃참', '덕력 테스트', '다시 피어난 순간', '같이 하기'], '고르는 칩의 이름과 차례');
  assert.equal(menu.plays.length, 12, '메뉴의 놀이 열둘');
  // 메뉴에서 누른 이름이 놀이 안에서도 그대로이고, 규칙은 답 단추보다 위에 있다.
  for (const [id, name] of menu.plays) {
    await p.evaluate((id) => { Arcade.shut(); Arcade.open(id); }, id);
    await p.waitForFunction(() => !!document.getElementById('arcade').shadowRoot.querySelector('#modal[open] #dialogTitle'), null, { timeout: 10000 });
    // #3180: 편이 있는 놀이 여덟은 편부터 고른다. 고르는 창의 이름도 메뉴와 같고, 전부터 있던 판은 주소와 [다시 하기]로만 연다.
    const packs = inArcade63(p, '.pkGrid');
    if (await packs.count()) { assert.equal(await inArcade63(p, '#dialogTitle').textContent(), name, id + ': 편 고르는 창도 메뉴와 같은 이름'); await p.evaluate((id) => Arcade.open(id, { plain: true }), id); await inArcade63(p, '.stRule').waitFor(); }
    await skipTour(p);
    const inside = await p.evaluate(() => { const r = document.getElementById('arcade').shadowRoot, rule = r.querySelector('.stRule'), first = r.querySelector('#panel .answers button'); return { title: r.querySelector('#dialogTitle').textContent, rule: rule?.textContent || '', above: !rule || !first || rule.getBoundingClientRect().bottom <= first.getBoundingClientRect().top + 1, bad: /undefined|\bnull\b|NaN/.test(r.querySelector('#panel').textContent) }; });
    assert.equal(inside.title, name, id + ': 메뉴와 같은 이름');
    if (id !== 'whothis') assert.ok(inside.rule, id + ': 규칙 한 줄');
    assert.deepEqual([inside.above, inside.bad], [true, false], id + ': 규칙은 시작 단추 위');
  }
  await p.evaluate(() => { Arcade.shut(); Arcade.open('laugh', { plain: true }); });
  await inArcade63(p, '.stRule').waitFor();
  await inArcade63(p, '#panel .answers button').first().click();
  await p.waitForFunction(() => /2 \/ 5/.test(document.getElementById('arcade').shadowRoot.querySelector('.bar .count')?.textContent || ''), null, { timeout: 10000 });
  assert.equal(await inArcade63(p, '.stRule').count(), 0, '둘째 장면에는 규칙이 없다');

  // 올라온 발견이 없으면 추천만 보이고 지어내지 않는다(디자인은 빈 자리를 따로 말하지 않는다). 추천은 추천이라고 적는다.
  const b = await device(browser, server.origin, { width: 390, as: 'subject-b' });
  await door63(b); await lobby63(b.p);
  await b.p.waitForTimeout(600); assert.deepEqual([await inArcade63(b.p, '.fbNote').isVisible(), await inArcade63(b.p, '[data-find]').count()], [false, 8]);
  await lobby63(p);
  assert.equal(await inArcade63(p, '.fbList small').count(), 8, '얼굴에는 구간만 적는다(11판)'); assert.equal(await inArcade63(p, '.fbKinds').isVisible(), false, '모두 사람이면 거르는 칩이 없다');
  // 못 불러오면 사실대로 알리고, 다시 시도하면 러비의 발견이 맨 위에 온다. 이름은 고르기 전에 나오지 않는다.
  const a = await device(browser, server.origin, { width: 1366 });
  await a.p.evaluate(() => account.discoverCreate({ source: 'link', videoId: 'padiem00001', start: 3, end: 9, title: '카리나 첫 무대', subjectName: '카리나', subjectType: 'person', reason: '눈빛이 좋았어요', visibility: 'public' }));
  await a.p.evaluate(() => account.discoverCreate({ source: 'link', videoId: 'padiem00002', start: 3, end: 9, title: '이 소품 뭐야', subjectName: '', subjectType: 'etc', reason: '', visibility: 'public' }));
  const q = b.p;
  failList = true; await lobby63(q);
  // 추천은 바로 보이고, 못 불러왔다는 말은 요청이 실패한 뒤에 뜬다. 그 말이 뜰 때까지 기다린다
  await inArcade63(q, '.fbNote').filter({ hasText: /다시 시도/ }).waitFor({ timeout: 10000 });
  failList = false; await inArcade63(q, '#findRetry').click();
  await q.waitForFunction(() => /러비/.test(document.getElementById('arcade').shadowRoot.querySelector('[data-find="0"] small').textContent), null, { timeout: 10000 });
  assert.equal((await inArcade63(q, '.fbList').textContent()).includes('카리나'), false, '목록에는 이름이 없다');
  await inArcade63(q, '[data-kind="etc"]').click();
  assert.equal(await inArcade63(q, '[data-find]').count(), 1, '이것저것만');
  await inArcade63(q, '[data-kind="person"]').click();
  await q.waitForFunction(() => [...document.getElementById('arcade').shadowRoot.querySelectorAll('.fbList img')].slice(0, 3).every((i) => i.naturalWidth > 0), null, { timeout: 10000 });
  for (const [width, height] of [[320, 700], [768, 1024], [844, 390], [1366, 900], [390, 844]]) {
    await q.setViewportSize({ width, height }); await q.waitForTimeout(120);
    assert.deepEqual(await audit63(q, 'arcade'), CLEAN63, width + '×' + height + ' 목록');
  }
  await inArcade63(q, '[data-find="0"]').click();
  assert.equal((await inArcade63(q, '#panel').textContent()).includes('카리나'), false, '누군지 보기 전에는 이름이 없다');
  await inArcade63(q, '[data-do=who]').click();
  assert.match(await inArcade63(q, '#panel').textContent(), /카리나[\s\S]*눈빛이 좋았어요[\s\S]*@tester_a/);
  for (const [width, height] of [[320, 700], [844, 390], [390, 844]]) {
    await q.setViewportSize({ width, height }); await q.waitForTimeout(120);
    assert.deepEqual(await audit63(q, 'arcade'), CLEAN63, width + '×' + height + ' 누군지 보기');
  }
  // 반응을 못 남기면 알리고 다시 누를 수 있다. 남긴 뒤에도 화면은 그대로이고, 결과는 저장된다.
  failReact = true; await inArcade63(q, '[data-do=fell]').click();
  await q.waitForFunction(() => /남기지 못했어요/.test(document.getElementById('toast').textContent), null, { timeout: 10000 });
  failReact = false; await q.waitForTimeout(750);
  await inArcade63(q, '[data-do=fell]').click();
  await q.waitForFunction(() => Store.result()?.play?.id === 'whothis', null, { timeout: 10000 });
  assert.equal(await q.evaluate(() => Arcade.on && location.pathname !== '/v51/result'), true, '화면은 그대로');
  for (let i = 0; i < 40 && !(await server.playRepo.list({ productId: 'lovetree', subjectId: 'subject-b' })).length; i += 1) await q.waitForTimeout(100);
  assert.equal((await server.playRepo.list({ productId: 'lovetree', subjectId: 'subject-b' }))[0].game, 'whothis', '결과가 서버에 남는다');
  assert.equal(await a.p.evaluate(() => account.discoverList({}).then((l) => l.find((x) => /첫 무대/.test(x.title)).counts.fell)), 1);
  // 손님도 공유한다: 한마디와 놀이 주소가 함께 가고, 닫으면 누른 단추로 돌아온다.
  await inArcade63(p, '[data-find="0"]').click(); await inArcade63(p, '[data-do=who]').click();
  const who = await inArcade63(p, '.face9 b').textContent();
  await inArcade63(p, '[data-do=share]').click();
  await p.waitForFunction(() => !!Share.pack(), null, { timeout: 10000 });
  const sent = await p.evaluate(() => Share.pack());
  assert.equal(sent.text, sent.title + '\n' + sent.url);
  assert.ok(sent.title && who && !sent.text.includes(who), '이름을 알려 주지 않는다: ' + sent.text);
  assert.match(sent.url.replace(server.origin, ''), /^\/v51\/door\?play=whothis&v=[\w-]{11}&a=[\d.]+&b=[\d.]+$/);
  for (const [width, height] of [[320, 700], [844, 390], [1366, 900], [390, 844]]) {
    await p.setViewportSize({ width, height }); await p.waitForTimeout(120);
    assert.deepEqual(await audit63(p, '#share'), CLEAN63, width + '×' + height + ' 공유 창');
  }
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.getElementById('share').open);
  assert.equal(await p.evaluate(() => document.getElementById('arcade').shadowRoot.activeElement?.dataset.do), 'share', '닫으면 공유 단추로');
  await inArcade63(p, '[data-do=fell]').click();
  await p.waitForFunction(() => Store.result()?.play?.id === 'whothis', null, { timeout: 10000 });
  await p.evaluate(() => { Arcade.shut(); LT.swap('/result'); }); await p.waitForFunction(() => location.pathname === '/v51/result', null, { timeout: 10000 });
  await p.locator('#treeSend').click();
  await p.waitForFunction(() => !!Share.pack(), null, { timeout: 10000 });
  assert.equal(await p.evaluate(() => document.getElementById('join').open), false, '공유에는 가입 창이 없다');
  await p.keyboard.press('Escape');
  await p.locator('#treePlant').click();
  await p.waitForFunction(() => document.getElementById('join').open, null, { timeout: 5000 });
  // 받은 주소로 열면 목록 없이 그 순간이 바로 시작한다.
  const got = await page(browser, server.origin, { width: 390 });
  await door63(got, new URL(sent.url).pathname + new URL(sent.url).search);
  await got.p.waitForFunction(() => !!document.getElementById('arcade').shadowRoot.querySelector('#modal[open] #dialogTitle'), null, { timeout: 10000 });
  await skipTour(got.p); await inArcade63(got.p, '.askPlay').click();
  assert.deepEqual([await inArcade63(got.p, '.fbList').count(), await inArcade63(got.p, 'a.original').getAttribute('href')], [0, 'https://www.youtube.com/watch?v=' + new URL(sent.url).searchParams.get('v') + '&t=' + Math.floor(Number(new URL(sent.url).searchParams.get('a'))) + 's']);
  for (const x of [errors, a.errors, b.errors, got.errors]) assert.deepEqual(x, [], '화면 오류 0');
});

test('#3063 5.1 공유: 고친 한마디가 어디로든 같은 글로 가고 링크 미리보기 설명이 되며, 메모와 이름은 가지 않고, 결과가 첫마디다(390·1366)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  let failState = false;
  const server = await startV5Server({ root: SITE, fail: (path, method) => failState && method === 'PUT' && path === '/api/v5/share-state' ? 500 : 0 });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 });
  const { p } = dev;
  const key = await saveTree(dev, { name: '봄밤 트리', memo: '나만 볼 메모' });
  const openShare = async (x, t) => {
    await x.go('/v51/tree?t=' + encodeURIComponent(t));
    await x.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && !document.getElementById('treeSend').hidden, null, { timeout: 20000 });
    await x.p.locator('#treeSend').click();
    await x.p.waitForFunction(() => document.getElementById('share').open && !document.getElementById('share').classList.contains('busy') && document.getElementById('sharePic').src.startsWith('data:'), null, { timeout: 20000 });
    if (await x.p.evaluate(() => !!(TreePage.tree && TreePage.tree.mine))) {
      await x.p.locator('#share [data-share=link]').click();
      await x.p.waitForFunction(() => !!Share.shareId && !!Share.pack(), null, { timeout: 15000 });
    } else await x.p.waitForFunction(() => !!Share.pack(), null, { timeout: 15000 });
  };
  await openShare(dev, key);
  const first = await p.evaluate(() => Share.pack());
  await p.locator('#shareTurn').click();
  const turned = await p.evaluate(() => Share.pack());
  assert.ok(first.title && turned.title && first.title !== turned.title, '[다른 말]은 다른 말이다');
  for (const s of [first.text, turned.text]) assert.equal(/나만 볼 메모|첫 순간|tester/.test(s), false, '메모·순간의 말·이름이 없다: ' + s);
  const card = async (id) => (await createTreePreview({ fetcher: (url, init) => fetch(url, init) })({ request: new Request('https://lovetree-4-0.pages.dev/t/' + id + '?v=51', { headers: { 'user-agent': 'facebookexternalhit/1.1' } }), env: { LOVETREE_API_ORIGIN: server.origin } })).text();
  await p.locator('#shareText').fill('이 밤 "같이" 보자');
  const saved = async (want) => { for (let i = 0; i < 40; i += 1) { if ((await card(await p.evaluate(() => Share.shareId))).includes('og:description" content="' + want + '"')) return true; await p.waitForTimeout(150); } return false; };
  assert.equal(await saved('이 밤 &quot;같이&quot; 보자'), true, '링크 미리보기 설명이 한마디다');
  const out = await p.evaluate(async () => {
    const opened = []; let copied = ''; window.open = (u) => { opened.push(u); return null; };
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (v) => { copied = v; } } });
    for (const k of ['x', 'telegram', 'facebook', 'threads', 'line', 'link']) document.querySelector('[data-share="' + k + '"]').click();
    await new Promise((r) => setTimeout(r, 50));
    return { opened, copied, pack: Share.pack() };
  });
  assert.equal(out.copied, '이 밤 "같이" 보자\n' + out.pack.url);
  assert.equal(out.opened.length, 5);
  for (const u of out.opened) { const all = [...new URL(u).searchParams.values()].join('\n'); assert.ok(all.includes('이 밤 "같이" 보자') && all.includes(out.pack.url), u); }
  // 설명을 못 남기면 사실대로 알리고 다시 시도하면 남는다.
  failState = true; await p.locator('#shareText').fill('다시 적은 말');
  await p.locator('#shareFail button').waitFor({ timeout: 10000 });
  failState = false; await p.locator('#shareFail button').click();
  assert.equal(await saved('다시 적은 말'), true);
  const sid = await p.evaluate(() => Share.shareId);
  // 받은 사람도 다시 보낼 수 있다: 같은 주소가 가고, 적힌 한마디는 바뀌지 않는다.
  const b = await device(browser, server.origin, { width: 390, as: 'subject-b' });
  await openShare(b, sid);
  assert.equal((await b.p.evaluate(() => Share.pack())).url, server.origin + '/t/' + sid + '?v=51');
  await b.p.keyboard.press('Escape');
  assert.ok((await card(sid)).includes('다시 적은 말'));
  // 놀이를 끝낸 트리는 결과가 첫마디다. 내 순간으로 한 월드컵이면 내가 붙인 말은 싣지 않는다.
  const says = await p.evaluate(async () => {
    const seen = {}; document.getElementById('share').close(); await new Promise((r) => setTimeout(r, 30));
    const m = [{ id: 'dQw4w9WgXcQ', momentKey: 'say-000000001', start: 1, hit: 1, end: 5, note: '내 비밀 이름', memo: '' }];
    for (const [k, play] of [['laugh', { id: 'laugh', result: '3장면 버팀' }], ['mine', { id: 'cup', result: T('myType', { x: '내 비밀 이름' }), custom: true }]]) {
      await Share.open({ key: '', mine: true, made: true, name: '놀이', moments: m, play }); seen[k] = Share.pack(); document.getElementById('share').close(); await new Promise((r) => setTimeout(r, 30));
    }
    return seen;
  });
  assert.match(says.laugh.title, /3/); assert.equal(says.laugh.url, server.origin + '/v51/door?play=laugh');
  assert.equal(says.mine.text.includes('내 비밀 이름'), false, says.mine.text);
  // 놀이마다 공유 그림이 다르다.
  const pics = await p.evaluate(async () => {
    const out = []; for (const play of ['cup', 'kin', 'yeo', 'stop']) { const cv = await ShareArt.draw({ play, template: 'mind', title: '같은 이름', items: [], at: 0 }, 1200, 630); out.push([cv.width, cv.height, cv.toDataURL('image/png')]); } return out;
  });
  assert.deepEqual(pics.map((x) => x.slice(0, 2)), Array(4).fill([1200, 630])); assert.equal(new Set(pics.map((x) => x[2])).size, 4, '네 놀이의 그림이 저마다 다르다');
  assert.deepEqual([dev.errors, b.errors], [[], []], '화면 오류 0');
});
