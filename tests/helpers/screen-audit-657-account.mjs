import assert from 'node:assert/strict';
import { COMMUNITY_CARDS, MINE_POSTS, THUMB, clickToolbarTreeChoice, firstTree, fiveMomentTree, graphTree, join, lowerToast, raiseToast, readyFrame, screenAuditCapture, test, thumbTree, tree } from './screen-audit-fixtures.mjs';
// #657 17 상태 화면 검사 — 화면별 단계(시험 본문에서 그대로 옮김, 단정·기다리는 값·기준값 불변).
export async function audit657Account({ page, context, take, base, width, height, theme, rows, browser, frameOf, auditSelected }) {
    if (auditSelected('home', 'board', 'book', 'map', 'shell')) {
    // #666 2번: 계정 메뉴가 열린 자리에서 첫 트리 안내가 메뉴를 덮지 않는다(한 번에 하나만).
    // 안내가 뜨고 메뉴가 열리면 안내를 잠시 접고, 메뉴를 닫으면 다시 뜨는 것까지 확인한다.
    const ctx5 = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
    await ctx5.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
    await ctx5.route('**://i.ytimg.com/**', THUMB);
    await ctx5.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    await ctx5.route('**/api/workspace**', (r) => r.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ revision: 1, state: { version: 1, trees: [firstTree], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-15T09:00:00.000Z' })
    }));
    await ctx5.route('**/api/trees/*/discover*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, discover: true }) }));
    const page5 = await ctx5.newPage();
    // ?account=1 은 '내 기록을 불러오는 자리'라는 표시다(shouldLoadMemberRecords) — 로그인 화면으로 가지 않고 기록을 읽는다.
    await page5.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
    await page5.waitForFunction(() => { const a = document.getElementById('account-avatar'); return a && !a.hidden; }, null, { timeout: 20000 });
    await page5.waitForFunction(() => !document.getElementById('tree-tips')?.hidden, null, { timeout: 8000 });
    const accountButton = width<=780?'#mobile-more':'#account-avatar';
    const accountMenuId = width<=780?'header-overflow':'account-popover';
    await page5.click(accountButton);
    await page5.waitForFunction(id => !document.getElementById(id)?.hidden, accountMenuId, { timeout: 8000 });
    await page5.waitForTimeout(300);
    const both = await page5.evaluate(id => ({ tips: !document.getElementById('tree-tips').hidden, pop: !document.getElementById(id).hidden }),accountMenuId);
    assert.equal(both.pop, true, '계정 메뉴가 열렸다');
    assert.equal(both.tips, false, '메뉴가 열려 있는 동안 첫 트리 안내는 접혀 있다(한 번에 하나만 보인다)');
    await take(page5, '계정 메뉴·첫 트리 안내');
    // 접었다고 '봤음'으로 적지 않는다 — 메뉴를 닫으면 안내가 그대로 돌아온다.
    await page5.click(accountButton);
    await page5.waitForTimeout(400);
    const after = await page5.evaluate(id => ({ tips: !document.getElementById('tree-tips').hidden, pop: !document.getElementById(id).hidden, seen: localStorage.getItem('lt41.tips.firstTree') || '' }),accountMenuId);
    assert.deepEqual({ tips: after.tips, pop: after.pop }, { tips: true, pop: false }, '메뉴를 닫으면 안내가 다시 뜬다(봤음 처리하지 않음)');
    assert.notEqual(after.seen, '1', '접었다고 봤음으로 적지 않는다');
    // #678 후속(꼬리표 걸러 보기): 트리 메뉴의 내 순간 전체 보기로 홈 보기를 열면 순간 목록이
    // 처음부터 열린다(#394 경로). 화면 점검 계정은 순간 다섯 개이며, 첫 순간의 꼬리표로 걸러 보는 것도 확인한다.
    // 셸의 보기 프레임은 src가 빈 채 내용이 채워지므로
    // 프레임을 URL이 아니라 내용(orbit 순간 목록 단추)으로 찾는다 — 매 단계 다시 찾는다.
    // 이 상태에서만 순간 다섯 개짜리 트리를 쓴다 — 앞 상태들(첫 트리 안내)은 '트리 하나·순간 하나' 조건이라 그대로 둔다.
    const fiveMomentRoute = (r) => r.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ revision: 1, state: { version: 1, trees: [fiveMomentTree], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-15T09:00:00.000Z' })
    });
    await ctx5.route('**/api/workspace**', fiveMomentRoute);
    const page5b = await ctx5.newPage();
    await page5b.addInitScript(() => localStorage.removeItem('lt41.updatesCardDay'));
    await page5b.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
    await page5b.waitForFunction(() => { const a = document.getElementById('account-avatar'); return a && !a.hidden; }, null, { timeout: 20000 });
    // #1103: 안내는 한 줄을 차례로 지나간다. 이 상태는 목록 창이 주인공이므로 먼저 뜬 판·띠를 닫아 줄을 비운다.
    await page5b.waitForFunction(() => !document.getElementById('tree-tips')?.hidden, null, { timeout: 8000 }).catch(() => {});
    if (!await page5b.evaluate(() => document.getElementById('tree-tips')?.hidden)) await page5b.click('#tree-tips-close');
    await page5b.waitForFunction(() => { const c = document.getElementById('updates-card'); return c && !c.hidden; }, null, { timeout: 10000 }).catch(() => {});
    if (!await page5b.evaluate(() => document.getElementById('updates-card')?.hidden)) await page5b.click('#updates-dismiss');
    await page5b.waitForFunction(() => { const c = document.getElementById('updates-card'); return c && c.hidden; }, null, { timeout: 8000 }).catch(() => {});
    await clickToolbarTreeChoice(page5b);
    await page5b.waitForFunction(() => !document.getElementById('tree-popover')?.hidden, null, { timeout: 8000 });
    await page5b.click('#tree-popover [data-tree-action="moments"]');
    const orbitFrameOf = async () => {
      for (const f of page5b.frames()) {
        if (f === page5b.mainFrame()) continue;
        let ok = false;
        try {
          ok = await Promise.race([
            f.evaluate(() => document.documentElement.getBoundingClientRect().width > 0 && Boolean(document.getElementById('orbit')?.shadowRoot?.querySelector('[data-do=moments],[data-do=index]'))),
            page5b.waitForTimeout(2000).then(() => false)
          ]);
        } catch { ok = false; }
        if (ok) return f;
      }
      return null;
    };
    const frameEval = async (fn) => {
      const f = await orbitFrameOf();
      if (!f) return null;
      try {
        return await Promise.race([f.evaluate(fn), page5b.waitForTimeout(2000).then(() => null)]);
      } catch { return null; }
    };
    let chips0 = null;
    for (let i = 0; i < 24; i++) {
      const list = await frameEval(() => Boolean(document.getElementById('orbit')?.shadowRoot?.querySelector('.index-list .indexTagChip')));
      if (!list) {
        const f = await orbitFrameOf();
        if (f) await f.evaluate(() => document.getElementById('orbit').shadowRoot.querySelector('[data-do=moments],[data-do=index]').click()).catch(() => {});
        await page5b.waitForTimeout(400);
      }
      chips0 = await frameEval(() => {
        const sr = document.getElementById('orbit')?.shadowRoot;
        return {
          chips: sr ? [...sr.querySelectorAll('.index-list .indexTagChip')].map((b) => b.textContent.trim()) : [],
          rows: sr ? sr.querySelectorAll('.index-list [data-lt-moment-row]').length : 0
        };
      });
      if (chips0 && chips0.chips.some((t) => t.includes('노래 · Super Shy'))) break;
      await page5b.waitForTimeout(400);
    }
    assert.ok(chips0 && chips0.chips.some((t) => t.includes('노래 · Super Shy')), '태그 칩에 노래 · Super Shy가 있다 — 실측=' + JSON.stringify(chips0));
    assert.equal(chips0.rows, 5, `순간 목록에 다섯 개의 가짜 순간이 화면에 있다 — 실측=${JSON.stringify(chips0)}`);
    const listState = await frameEval(() => {
      const dialog = document.getElementById('orbit')?.shadowRoot?.querySelector('dialog[open]');
      const list = dialog?.querySelector('.index-list'), r = list?.getBoundingClientRect();
      return { open: !!dialog, width: r?.width || 0, height: r?.height || 0, rows: list?.querySelectorAll('[data-lt-moment-row]').length || 0 };
    });
    assert.ok(listState?.open && listState.width > 0 && listState.height > 0 && listState.rows === 5, `순간 목록 창과 다섯 줄이 화면에 있다: ${JSON.stringify(listState)}`);
    const listFooter = await page5b.evaluate(() => ({
      sheet: document.body.classList.contains('lt-sheet-open'),
      links: getComputedStyle(document.querySelector('.home-links')).display,
      card: getComputedStyle(document.getElementById('updates-card')).display
    }));
    assert.deepEqual(listFooter, { sheet: true, links: 'none', card: 'none' }, `순간 목록 창이 열리면 아래 고정 항목이 숨는다: ${JSON.stringify(listFooter)}`);
    // #1103: 띠·판은 이 자리에서 우리가 닫았다. 정보 안내가 스스로 내려갈 때까지 기다린 뒤,
    // 문구 길이가 자리 검사에 끼어들지 않도록 짧은 한 줄을 셸 알림 줄 자리에 그대로 그린다.
    // #1109: 390의 순간 목록은 화면 꽉 찬 창이라 알림 줄을 접는다 — 겹칠 자체가 없다.
    const narrow = width === 390;
    if (narrow) {
      const hidden = await page5b.evaluate(() => { const t = document.getElementById('toast'); return !t || t.hidden || getComputedStyle(t).display === 'none'; });
      assert.equal(hidden, true, '390 꽉 찬 목록 창이 열리면 셸 알림 줄이 접힌다');
    } else {
      await page5b.waitForFunction(() => { const t = document.getElementById('toast'); return t && t.hidden; }, null, { timeout: 12000 }).catch(() => {});
      await page5b.evaluate(() => { const t = document.getElementById('toast'); t.textContent = '불러왔어요.'; t.hidden = false; });
    }
    const toastBox = narrow ? null : await page5b.locator('#toast').boundingBox();
    const shellFrameBox = await page5b.locator('#view').boundingBox();
    const listFrame = await orbitFrameOf();
    const listWindowBox = await listFrame.evaluate(() => {
      const r = document.getElementById('orbit')?.shadowRoot?.querySelector('dialog[open]')?.getBoundingClientRect();
      return r && { top: r.top, width: r.width, height: r.height };
    });
    const lastListRow = await listFrame.evaluate(() => {
      const rows = [...(document.getElementById('orbit')?.shadowRoot?.querySelectorAll('dialog[open] .index-list [data-lt-moment-row]') || [])];
      const r = rows.at(-1)?.getBoundingClientRect();
      return r && { x: r.x, y: r.y, width: r.width, height: r.height };
    });
    assert.ok(shellFrameBox?.width > 0 && listWindowBox?.width > 0 && listWindowBox?.height > 0 && lastListRow?.width > 0 && lastListRow?.height > 0,
      `목록 창 겹침 검사에서 창·마지막 순간·프레임이 모두 보인다: ${JSON.stringify({ shellFrameBox, listWindowBox, lastListRow })}`);
    if (!narrow) {
      assert.ok(toastBox?.width > 0 && toastBox?.height > 0,
        `목록 창 겹침 검사에서 알림 줄이 보인다: ${JSON.stringify(toastBox)}`);
      const rowInPage = { x: shellFrameBox.x + lastListRow.x, y: shellFrameBox.y + lastListRow.y, width: lastListRow.width, height: lastListRow.height };
      const toastOverlap = Math.max(0, Math.min(toastBox.x + toastBox.width, rowInPage.x + rowInPage.width) - Math.max(toastBox.x, rowInPage.x))
        * Math.max(0, Math.min(toastBox.y + toastBox.height, rowInPage.y + rowInPage.height) - Math.max(toastBox.y, rowInPage.y));
      assert.equal(toastOverlap, 0, `알림 줄과 순간 목록 마지막 줄 겹침이 0px²이다: ${JSON.stringify({ toastBox, rowInPage, toastOverlap })}`);
      assert.ok(toastBox.y + toastBox.height <= shellFrameBox.y + listWindowBox.top, `알림 줄은 목록 창 위쪽 바깥에 있다: ${JSON.stringify({ toastBox, shellFrameBox, listWindowBox })}`);
    }
    await take(page5b, '순간 목록 다섯 개');
    if (!narrow) await lowerToast(page5b);
    const listClose = await frameEval(() => {
      const b = document.getElementById('orbit')?.shadowRoot?.querySelector('dialog[open] [data-do="close"]');
      const r = b?.getBoundingClientRect();
      return r && { x: r.x, y: r.y, width: r.width, height: r.height };
    });
    const listFrameBox = await page5b.locator('#view').boundingBox();
    assert.ok(listClose && listFrameBox, `순간 목록 닫기 단추의 좌표를 읽었다: ${JSON.stringify({ listClose, listFrameBox })}`);
    await page5b.mouse.click(listFrameBox.x + listClose.x + listClose.width / 2, listFrameBox.y + listClose.y + listClose.height / 2);
    await page5b.waitForFunction(() => !document.body.classList.contains('lt-sheet-open'), null, { timeout: 8000 });
    const restoredFooter = await page5b.evaluate(() => ({
      links: getComputedStyle(document.querySelector('.home-links')).display,
      card: getComputedStyle(document.getElementById('updates-card')).display
    }));
    // 닫아 둔 새 소식 띠는 돌아오지 않는다. 바닥 링크는 넓은 화면에서만 복원된다.
    assert.deepEqual(restoredFooter,{links:narrow?'none':'flex',card:'none'},
      '순간 목록을 닫은 뒤 화면 폭에 맞는 아래 줄: '+JSON.stringify(restoredFooter));
    let picked = null;
    for (let i = 0; i < 16; i++) {
      picked = await frameEval(() => {
        const sr = document.getElementById('orbit')?.shadowRoot;
        if (!sr) return null;
        const chips = [...sr.querySelectorAll('.index-list .indexTagChip')];
        return {
          open: !!sr.querySelector('dialog[open]'),
          picked: sr.querySelectorAll('.index-list .indexTagPicked').length,
          rows: sr.querySelectorAll('.index-list [data-lt-moment-row]').length,
          minH: chips.length ? Math.min(...chips.map((b) => Math.round(b.getBoundingClientRect().height))) : null
        };
      });
      // 닫힌 dialog 안의 요소는 getBoundingClientRect가 0이다(실측: 닫힘 0 / 열림 44).
      // 창이 열려 있고 칩이 실제로 보일 때까지 기다린 뒤에만 높이를 단정한다.
      if (picked && picked.open && picked.picked >= 1 && picked.rows >= 1 && picked.rows < chips0.rows && picked.minH >= 44) break;
      const f = await orbitFrameOf();
      if (f) await f.evaluate(() => { const sr = document.getElementById('orbit')?.shadowRoot; const b = sr && [...sr.querySelectorAll('.index-list .indexTagChip')].find((b) => b.textContent.includes('노래 · Super Shy')); if (b) b.click(); }).catch(() => {});
      await page5b.waitForTimeout(400);
    }
    const pickDetail = `실측=${JSON.stringify(picked)}, 기다린 것: 열린 목록 창 + 고른 태그 1개 이상 + 줄 수 감소 + 칩 높이 44px 이상`;
    assert.ok(picked && picked.picked >= 1, '고른 태그가 위에 모여 보인다 — ' + pickDetail);
    assert.ok(picked.rows >= 1 && picked.rows < chips0.rows, '걸러 보기로 순간 수가 준다 — ' + pickDetail);
    assert.ok(picked.open, '칩을 잴 때 목록 창이 열려 있다 — ' + pickDetail);
    assert.ok(picked.minH >= 44, '칩 누름 영역 44px 이상 — ' + pickDetail);
    await take(page5b, '순간 목록 태그 걸러 보기');
    await ctx5.unroute('**/api/workspace**', fiveMomentRoute);
    await page5b.close();
    // #627 PR B: 꼬리표 줄이 열린 상세(보드) — 확정 칩·직접 입력이 보이는 자리에서 겹침·잘림·작은 글자를 잰다.
    // 같은 문맥에서 보드를 새로 연다(주소에 보기까지 넣는다 — 셸은 불러올 때의 주소로 보기를 정한다).
    await ctx5.route('**/api/workspace**', fiveMomentRoute);
    const page6 = await ctx5.newPage();
    await page6.goto(`${base}/v41/?account=1#board`, { waitUntil: 'load' });
    await frameOf(page6, /views\/track/);
    await page6.waitForTimeout(1500);
    const tagBoard = await frameOf(page6, /track58-pinboard/);
    assert.ok(tagBoard, '보드 프레임이 열린다(태그 줄 상태)');
    await tagBoard.waitForFunction(() => !!document.getElementById('dTags') && document.getElementById('dTags').childNodes.length > 0, null, { timeout: 10000 }).catch(() => {});
    await tagBoard.evaluate(() => selectMoment(LTDEMO.moments[0].id));
    await page6.waitForTimeout(600);
    await page6.waitForFunction(() => document.body.classList.contains('lt-sheet-open'), null, { timeout: 8000 });
    const detailState = await page6.evaluate(() => {
      const detail = document.querySelector('#view')?.contentDocument?.getElementById('detail');
      const r = detail?.getBoundingClientRect();
      return { open: !!detail?.classList.contains('open'), width: r?.width || 0, height: r?.height || 0, footerDisplay: getComputedStyle(document.querySelector('.home-links')).display, cardDisplay: getComputedStyle(document.getElementById('updates-card')).display, fabDisplay: getComputedStyle(document.getElementById('mobile-add')).display, trees: window.LT41?.trees?.length || 0, moments: window.LT41?.tree?.moments?.length || 0 };
    });
    assert.equal(detailState.open, true, `순간 상세 창이 실제로 열려 있다: ${JSON.stringify(detailState)}`);
    assert.ok(detailState.width > 0 && detailState.height > 0, `순간 상세 창이 화면에 있다: ${JSON.stringify(detailState)}`);
    assert.ok(detailState.trees >= 1 && detailState.moments >= 5, `보드·상세는 트리 하나·순간 다섯 개 이상인 가짜 계정이다: ${JSON.stringify(detailState)}`);
    assert.equal(detailState.footerDisplay, 'none', `상세 창이 열리면 아래 링크 줄을 숨긴다: ${JSON.stringify(detailState)}`);
    assert.equal(detailState.cardDisplay, 'none', `상세 창이 열리면 새 소식 카드를 숨긴다: ${JSON.stringify(detailState)}`);
    assert.equal(detailState.fabDisplay, 'none', `상세 창이 열리면 ＋ 단추를 숨긴다: ${JSON.stringify(detailState)}`);
    // 직접 붙이기는 접힘이 기본이다(261116 대표 지적) — [직접 붙이기]가 보이고 입력 줄은 아직 없다.
    const tagFolded = await tagBoard.evaluate(() => ({
      toggle: !!document.querySelector('#dTags .lt-tagline-toggle'),
      row: !!document.querySelector('#dTags .lt-tagline-kind')
    }));
    assert.deepStrictEqual(tagFolded, { toggle: true, row: false }, '태그 직접 붙이기는 접힘이 기본이다 — [직접 붙이기]만 보인다');
    await tagBoard.evaluate(() => document.querySelector('#dTags .lt-tagline-toggle')?.click());
    await tagBoard.waitForFunction(() => !!document.querySelector('#dTags .lt-tagline-kind'), null, { timeout: 8000 });
    // 펼친 입력 줄이 실제로 보이는지 단정한다(숨김 클래스를 쓰면 검사기 겹침만으로는 못 잡는다 — 실측에서 잡았던 결함).
    const tagInputSeen = await tagBoard.evaluate(() => ['.lt-tagline-kind', '.lt-tagline-value', '.lt-tagline-add'].map((s) => {
      const el = document.querySelector(`#dTags ${s}`);
      if (!el) return false;
      const b = el.getBoundingClientRect();
      return b.width > 0 && b.height > 0 && getComputedStyle(el).visibility === 'visible' && getComputedStyle(el).display !== 'none';
    }));
    assert.deepStrictEqual(tagInputSeen, [true, true, true], '펼친 태그 입력 줄(갈래·내용·붙이기)이 상세 판에 보여야 한다');
    // #627 2차: '보드 1440 판 폭' — 보드 iframe이 셸 내용 폭을 다 쓰는지, 보드 안 .app이 가로로 밀려
    // (숨은 가로 스크롤) 오른쪽에 검은 빈 자리가 생기지 않는지 단정한다. 스크롤을 부르는 동작을 해도
    // 판이 밀리지 않아야 한다(overflow:clip으로 스크롤 컨테이너가 아니게 만들었다).
    const boardWidth = await page6.evaluate(() => ({
      stageW: document.getElementById('stage').clientWidth,
      frameW: Math.round(document.getElementById('view').getBoundingClientRect().width),
    }));
    assert.equal(boardWidth.frameW, boardWidth.stageW, `보드 iframe 폭 = 셸 내용 폭(실제: ${JSON.stringify(boardWidth)})`);
    const appScroll = await tagBoard.evaluate(() => {
      const app = document.getElementById('app');
      return { sl: app.scrollLeft, sw: app.scrollWidth, cw: app.clientWidth };
    });
    assert.equal(appScroll.sl, 0, '보드 .app이 가로로 밀려 있지 않다(검은 빈 자리 없음)');
    await tagBoard.evaluate(() => { document.getElementById('app').scrollLeft = 400; });
    assert.equal(await tagBoard.evaluate(() => document.getElementById('app').scrollLeft), 0, '보드 .app은 가로 스크롤 컨테이너가 아니다(overflow:clip — 밀어도 안 밀린다)');
    await tagBoard.evaluate(() => document.getElementById('dTags').scrollIntoView({ block: 'center' }));
    await page6.waitForTimeout(200);
    assert.equal(await tagBoard.evaluate(() => document.getElementById('app').scrollLeft), 0, '태그 줄로 스크롤해도 보드 판이 가로로 밀리지 않는다');
    // #716: 390 두 줄 도구 줄 — 카드가 도구 줄 밑으로 들어가 꼬리표·제목이 비치지 않는다(교차 면적 0·바탕 알파 1),
    // 도구 줄이 옆으로 넘치거나 단추가 잘리지 않고, '선택한 순간' 고르기 칸도 도구 줄과 겹치지 않는다.
    if (width === 390) {
      const bar = await tagBoard.evaluate(() => {
        const box = (el) => { const r = el.getBoundingClientRect(); return { t: r.top, b: r.bottom, l: r.left, rt: r.right }; };
        const header = document.querySelector('header');
        const hb = box(header);
        const cs = getComputedStyle(header);
        const stops = cs.backgroundImage.match(/rgba?\([^)]*\)/g) || [];
        const alphas = stops.map((s) => { const m = /rgba?\(([^)]+)\)/.exec(s); if (!m) return 1; const p = m[1].split(',').map((v) => parseFloat(v)); return p.length > 3 ? p[3] : 1; });
        if (cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)') alphas.push(1);
        const items = [...header.querySelectorAll('button, .boardThemeSwitch, .boardModeSwitch, .tree-title')].filter((el) => {
          const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
          return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0;
        }).map((el) => ({ text: (el.textContent || '').trim().slice(0, 12), ...box(el) }));
        const vw = innerWidth;
        const texts = [...document.querySelectorAll('#cardLayer .card h3, #cardLayer .card .cardMeta, #cardLayer .card .keywordOnCard, #cardLayer .card .videoTitle, #cardLayer .card .domain, #cardLayer .card small, #cardLayer .card .firstTag')].filter((el) => { const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0; });
        const frame = box(document.getElementById('viewport'));
        let area = 0;
        for (const el of texts) {
          const r = box(el);
          // 판(.boardFrame)은 overflow:hidden 이라 위로 삐져나온 카드는 잘려 보이지 않는다 —
          // 도구 줄 뒤로 '보이는' 겹침만 잡는다(텍스트 ∩ 도구 줄 ∩ 판 보이는 영역).
          const w = Math.min(hb.rt, r.rt, frame.rt) - Math.max(hb.l, r.l, frame.l);
          const h = Math.min(hb.b, r.b, frame.b) - Math.max(hb.t, r.t, frame.t);
          if (w > 0 && h > 0) area += w * h;
        }
        const frameTop = Math.round(frame.t);
        const picker = document.querySelector('.lt-moment-picker');
        const pb = picker ? box(picker) : null;
        const pickerOverlap = pb ? Math.max(0, Math.min(hb.b, pb.b) - Math.max(hb.t, pb.t)) : 0;
        return {
          alphas, overlapArea: Math.round(area),
          overflowRight: Math.round(Math.max(0, ...items.map((i) => i.rt - vw))),
          cut: items.filter((i) => i.rt > vw + 0.5 || i.l < -0.5).map((i) => i.text).join(','),
          frameTop, headerBottom: Math.round(hb.b), pickerOverlap: Math.round(pickerOverlap)
        };
      });
      assert.equal(bar.alphas.some((a) => a < 1), false, `390 도구 줄 바탕은 불투명하다(정지 색 알파 ${JSON.stringify(bar.alphas)})`);
      assert.equal(bar.overlapArea, 0, `390 도구 줄 뒤로 카드 글자가 들어가지 않는다(교차 면적 ${bar.overlapArea}px²)`);
      assert.equal(bar.overflowRight, 0, `390 도구 줄이 가로로 넘치지 않는다(넘침 ${bar.overflowRight}px)`);
      assert.equal(bar.cut, '', `390 잘린 단추가 없다(잘림: ${bar.cut || '없음'})`);
      assert.ok(bar.frameTop >= bar.headerBottom, `390 판이 도구 줄 아래끝(${bar.headerBottom}px)부터 시작한다(실제 ${bar.frameTop}px)`);
      assert.equal(bar.pickerOverlap, 0, `390 '선택한 순간' 고르기 칸이 도구 줄과 겹치지 않는다(겹침 ${bar.pickerOverlap}px)`);
    }
    await take(page6, '태그 줄이 열린 상세');
    // #627 PR B: 꼬리표 정리 화면 — 목록·개수와 '제목에서 꼬리표 한 번에 제안받기'가 그려진 자리를 잰다.
    await clickToolbarTreeChoice(page6);
    await page6.waitForTimeout(400);
    await page6.evaluate(() => document.querySelector('[data-tree-action="tags"]')?.click());
    await page6.waitForFunction(() => !!document.getElementById('tag-panel')?.open, null, { timeout: 8000 });
    await page6.waitForTimeout(300);
    await page6.evaluate(() => document.getElementById('tag-suggest-open')?.click());
    await page6.waitForTimeout(400);
    await take(page6, '태그 정리 화면');
    // #627 후속: 책 쪽(카드)에도 확정 꾀리표가 그려지는지 단정한다 — 책 페이지는 book-extra.js가
    // momentContent를 덮어 써 paintTitle로 제목 줄을 다시 그리므로, 거기에 꾀리표가 없으면 책 카드에는
    // 끝내 보이지 않는다(실측에서 잡았던 결함). 첫 순간을 선택한 채 책으로 넘어가 칩을 센다.
    await page6.evaluate(() => { location.hash = '#my/book?tree=' + LT41.tree.id; });
    await frameOf(page6, /track59-sketchbook/);
    await page6.waitForTimeout(1500);
    const bookChips = await (await readyFrame(page6, /track59-sketchbook/, { why: '책 쪽 확정 꾀리표를 읽을 책 프레임' })).evaluate(() =>
      [...document.querySelectorAll('.moment-title .lt-tag-chip')].map((n) => n.textContent.trim()));
    assert.ok(bookChips.includes('Super Shy') && bookChips.includes('무대'), `책 쪽에 확정 꾀리표 칩이 그려져야 한다(실제: ${JSON.stringify(bookChips)})`);
    // 보드 첫 진입(390) — 셸 알림('내 기록을 불러왔어요.')은 그대로이고 보드 안내 말풍선은 이제 없다.
    // 두 안내가 같은 자리에 포개지던 문제를 없애는 대신, 열 때 안내가 아예 뜨지 않는다.
    // 1440은 예전에도 말풍선·알림이 다른 모서리라 기하학적으로 겹치지 않아 390에서만 잰다.
    // 새 문맥으로 띄운다(저장된 보기·선택이 없어야 첫 진입 흐름이 재현된다).
    if (width === 390) {
      const ctxNotice = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
      await ctxNotice.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
      await ctxNotice.route('**://i.ytimg.com/**', THUMB);
      await ctxNotice.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
      await ctxNotice.route('**/api/workspace**', (r) => r.fulfill({
        status: 200, contentType: 'application/json',
        body: JSON.stringify({ revision: 1, state: { version: 1, trees: [firstTree], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-15T09:00:00.000Z' })
      }));
      const pageNotice = await ctxNotice.newPage();
      await pageNotice.goto(`${base}/v41/?account=1#board`, { waitUntil: 'domcontentloaded' });
      await readyFrame(pageNotice, /track58-pinboard/, { root: '#cardLayer', why: '390 보드 첫 진입 프레임' });
      // #1103: 판이 떠 있으면 안내 줄을 비운다 — 정보 안내는 그 뒤에 차례로 온다.
      // (이 화면은 #board라 새 소식 띠는 뜨지 않는다 — 띠는 첫 화면에서만.)
      await pageNotice.waitForFunction(() => !document.getElementById('tree-tips')?.hidden, null, { timeout: 8000 }).catch(() => {});
      if (!await pageNotice.evaluate(() => document.getElementById('tree-tips')?.hidden)) await pageNotice.click('#tree-tips-close');
      const twoNotices = await pageNotice.evaluate(async () => {
        const boxOf = (el) => { const r = el.getBoundingClientRect(); return { t: r.top, b: r.bottom, l: r.left, rt: r.right }; };
        const overlapArea = (a, b) => Math.max(0, Math.min(a.rt, b.rt) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
        // 보드 문서는 #view·#view-next 가운데 지금 #cardLayer(보드)를 든 쪽이다(셸이 두 프레임을 갈아끼운다).
        const boardToast = () => {
          for (const id of ['view', 'view-next']) {
            const doc = document.getElementById(id)?.contentDocument;
            const toast = doc && doc.getElementById('toast');
            if (toast && doc.getElementById('cardLayer')) return toast;
          }
          return null;
        };
        // 셸 알림은 실제로 본 뒤, 보드 안내가 뜨지 않는지 한 번 더 지켜본다(빈손 통과 금지).
        const state = () => {
          const shell = document.getElementById('toast');
          const board = boardToast();
          return {
            shellUp: !!shell && !shell.hidden,
            boardUp: !!board && board.classList.contains('show'),
            shellText: shell ? (shell.textContent || '').trim().slice(0, 60) : null,
            boardText: board ? (board.textContent || '').trim().slice(0, 60) : null,
            frames: [...document.querySelectorAll('iframe')].map((f) => { try { return f.contentWindow?.location?.href || ''; } catch { return ''; } }).filter((url) => /track58/.test(url))
          };
        };
        let sawShell = false, sawBoard = false, maxArea = 0, bothAt = -1, last = null, samples = 0;
        const deadline = Date.now() + 15000, afterShell = Date.now() + 17000;
        while (Date.now() < deadline || (sawShell && Date.now() < afterShell)) {
          last = state();
          if (last.shellUp) sawShell = true;
          if (last.boardUp) sawBoard = true;
          if (last.shellUp && last.boardUp) {
            bothAt = samples;
            maxArea = Math.max(maxArea, overlapArea(boxOf(document.getElementById('toast')), boxOf(boardToast())));
          }
          samples += 1;
          await new Promise((r) => setTimeout(r, 200));
        }
        const detail = `${samples}회 관찰, 마지막 상태: 셸 알림=${last?.shellUp ? '보임' : '없음'}(${last?.shellText ?? '요소 없음'}), 보드 말풍선=${last?.boardUp ? '보임' : '없음'}(${last?.boardText ?? '요소 없음'}), 보드 프레임=[${(last?.frames || []).join(' | ')}]`;
        return { sawShell, sawBoard, maxArea: Math.round(maxArea), bothAt, detail };
      });
      // #1320: 기록 불러오기 안내를 없앴으므로 이 자리는 비어 있어야 한다(겹침 검사는 빈손 통과가 아니다).
      assert.equal(twoNotices.sawShell, false, `390 셸 기록 불러오기 안내가 없다 — ${twoNotices.detail}`);
      assert.equal(twoNotices.sawBoard, false, `390 보드 첫 진입 안내 토스트가 없다 — ${twoNotices.detail}`);
      assert.equal(twoNotices.maxArea, 0, `390 셸 알림과 보드 안내 말풍선이 같은 자리에 포개지지 않는다(겹침 ${twoNotices.maxArea}px², 동시 노출: ${twoNotices.bothAt < 0 ? '없음' : twoNotices.bothAt + '번째 관찰'})`);
      await pageNotice.close();
      await ctxNotice.close();
    }
    // 2026-11-16 대표 결정: 지도→그래프→동심원형→그물형 왕복 — 기존 화면 전환 메시지(lt41-navigate) 한 길로
    // 오가고, 지금 트리·순간이 유지되는지(같은 트리·같은 순간·그래프 표시의 순간 수)까지 잰다.
    // 쓰기 가능 문맥(ctx5 — 예시가 아니라 지금 트리를 부른 자리)에서만 의미가 있어 여기서 한다.
    const pageMap = await ctx5.newPage();
    await pageMap.goto(`${base}/v41/?account=1#network`, { waitUntil: 'load' });
    await readyFrame(pageMap, /track56-network/, { root: '#mapMain', why: '지도 첫 열기' });
    await pageMap.waitForTimeout(1500);
    const treeBeforeTrip = await pageMap.evaluate(() => ({ id: window.LT41?.tree?.id || '', moments: (window.LT41?.tree?.moments || []).length, momentId: window.LT41?.momentId || '' }));
    assert.ok(treeBeforeTrip.id, '지금 트리가 부른 상태에서 왕복을 본다');
    // 프레임 교체·재적재 창(보기 단추를 누른 직후 주소가 잠깐 다른 문서로 보이는 때)에 find()가 undefined를
    // 돌려 undefined.evaluate로 죽던 자리(#657 CI 2차 실측) — 준비된 frame을 기다리고, 없으면 URL 목록을
    // 담은 메시지로 실패한다(null.evaluate TypeError가 나지 않게).
    const tripMapFrame = (why) => readyFrame(pageMap, /track56-network/, { root: '#mapMain', why });
    // #1095: 시간 순은 지도 프레임 안에서 그리는 보기다(별도 그래프 화면으로 이동하지 않는다).
    await (await tripMapFrame('지도 시간 순: 지도 프레임')).evaluate(() => document.getElementById('viewGraph').click());
    await pageMap.waitForTimeout(600);
    const tripGraph = await (await tripMapFrame('시간 순 상태 확인')).evaluate(() => {
      const b = [...document.querySelectorAll('.view-switch .pill')];
      return { n: b.length, pressed: b.map((x) => x.getAttribute('aria-pressed')), view: document.body.dataset.ltView, stored: localStorage.getItem('lt41.network.view') };
    });
    assert.equal(tripGraph.n, 3, '지도 머리줄 보기 고르기 세 단추');
    assert.deepEqual(tripGraph.pressed, ['false', 'false', 'true'], '현재 보기(시간 순)만 aria-pressed=true');
    assert.equal(tripGraph.view, 'time', '하나의 캔버스 안에서 시간 순 보기로 바뀐다');
    assert.equal(tripGraph.stored, 'time', '지도 보기 저장 키(lt41.network.view)가 바뀐다');
    const navCurrent = await pageMap.evaluate(() => document.querySelector('.tree-views [data-view="track56-network.html"]')?.getAttribute('aria-current'));
    assert.equal(navCurrent, 'true', '시간 순 보기에서도 위쪽 메뉴(책·보드·지도)의 지도가 켜진 상태다');
    await (await tripMapFrame('시간 순→묶음: 지도 프레임')).evaluate(() => document.getElementById('viewConc').click());
    await pageMap.waitForFunction(() => {
      const f = [...document.querySelectorAll('iframe')].find((x) => { try { return /track56-network/.test(x.contentWindow.location.href); } catch { return false; } });
      return Boolean(f && f.contentDocument?.body && f.contentDocument.body.dataset.ltView === 'tag');
    }, null, { timeout: 10000 });
    const mapAfterConc = await (await tripMapFrame('동심원 복귀: 지도 프레임')).evaluate(() => ({ view: document.body.dataset.ltView, concPressed: document.getElementById('viewConc')?.getAttribute('aria-pressed'), stored: localStorage.getItem('lt41.network.view') }));
    assert.equal(mapAfterConc.view, 'tag', '그래프의 [묶음]으로 지도가 태그 묶음 보기로 열린다');
    assert.equal(mapAfterConc.concPressed, 'true', '묶음이 눌린 상태(aria-pressed=true)');
    assert.equal(mapAfterConc.stored, 'tag', '지도 보기 저장 키(lt41.network.view)가 바뀐다');
    await (await tripMapFrame('그물 복귀 누르기: 지도 프레임')).evaluate(() => document.getElementById('viewNet').click());
    const treeAfterTrip = await pageMap.evaluate(() => ({ id: window.LT41?.tree?.id || '', moments: (window.LT41?.tree?.moments || []).length, momentId: window.LT41?.momentId || '' }));
    const mapAfterNet = await (await readyFrame(pageMap, /track56-network/, { root: '#mapMain', view: 'network', timeout: 45000, why: '그물 복귀 확인: 지도 프레임이 다시 붙고 준비될 때까지' })).evaluate(() => ({ view: document.body.dataset.ltView, netPressed: document.getElementById('viewNet')?.getAttribute('aria-pressed') }));
    assert.equal(mapAfterNet.view, 'network', '지도의 [그물형]으로 그물 보기로 돌아온다');
    assert.equal(mapAfterNet.netPressed, 'true', '그물형이 눌린 상태(aria-pressed=true)');
    assert.deepEqual(treeAfterTrip, treeBeforeTrip, '왕복 뒤에도 지금 트리·순간이 유지된다');
    await pageMap.close();
    await ctx5.close();
    }
}
