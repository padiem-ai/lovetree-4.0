import assert from 'node:assert/strict';
import { COMMUNITY_CARDS, MINE_POSTS, THUMB, clickToolbarTreeChoice, firstTree, fiveMomentTree, graphTree, join, lowerToast, raiseToast, readyFrame, screenAuditCapture, test, thumbTree, tree } from './screen-audit-fixtures.mjs';
// #657 17 상태 화면 검사 — 시험 본문에서 그대로 옮긴 화면별 단계(단정·기다리는 값·기준값 불변).
// 부르는 쪽은 page·take·base·width·height·theme·rows·browser·frameOf·auditSelected를 넘긴다.
export async function auditSeventeenStates({ page, context, take, base, width, height, theme, rows, browser, frameOf, auditSelected }) {
    if (auditSelected('home')) {
    // 첫 화면(예시) → 어떻게 쓰나요 안내
    await page.goto(`${base}/home-host.html`, { waitUntil: 'domcontentloaded' });
    const home = await frameOf(page, /home\.html/);
    assert.ok(home, '첫 화면 프레임이 열린다');
    await home.waitForFunction(() => !!document.getElementById('orbit')?.shadowRoot?.querySelector('[data-do=guide]'), null, { timeout: 20000 });
    await page.waitForTimeout(700);
    await take(page, '첫 화면(예시)');
    await home.evaluate(() => document.getElementById('orbit').shadowRoot.querySelector('[data-do=guide]').click());
    await home.waitForFunction(() => !!document.getElementById('orbit')?.shadowRoot?.querySelector('dialog[aria-label="어떻게 쓰나요"]')?.open, null, { timeout: 5000 });
    await page.waitForTimeout(400);
    await take(page, '어떻게 쓰나요 안내');
    await context.close();
    }

    if (auditSelected('book')) {
    // 책(공유 링크) — 첫 장부터 마지막 장까지 넘기며 매 장 검사
    const ctx2 = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    await ctx2.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
    await ctx2.route('**://i.ytimg.com/**', THUMB);
    await ctx2.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    const page2 = await ctx2.newPage();
    await page2.goto(`${base}/share-host.html`, { waitUntil: 'domcontentloaded' });
    const book = await frameOf(page2, /track59-sketchbook/);
    assert.ok(book, '책 프레임이 열린다');
    await book.waitForFunction(() => !!document.querySelector('.moment'), null, { timeout: 20000 });
    // 장 넘김 애니메이션이 끝나기를 기다린다(#662 CI: 450ms 고정 대기는 넘김 중간에 검사해 img·clipping이 글자를 덮은 것으로 나왔다).
    const bookIdle = () => book.waitForFunction(() => { try { return machineState === 'IDLE'; } catch { return false; } }, null, { timeout: 5000 }).catch(() => {});
    await bookIdle();
    await page2.waitForTimeout(700);
    // #700 후속(갈림길 탭): 첫 장의 탭이 보이는 자리에서 글자 크기와 잘림을 직접 단정한다 —
    // 12px 기준(#548)에 단추 규칙(13px)을 적용하고, 무대(.stage) 밖으로 나가 잘리는 모양을 막는다.
    const branchTab = await book.evaluate(() => {
      const tab = document.getElementById('branchTab');
      if (!tab || tab.hidden) return null;
      const stage = document.querySelector('.stage');
      const tr = tab.getBoundingClientRect(), sr = stage.getBoundingClientRect();
      return { font: parseFloat(getComputedStyle(tab).fontSize), tabRight: tr.right, stageRight: sr.right, text: tab.textContent.trim(), title: tab.title || '' };
    });
    assert.ok(branchTab, '첫 장에 갈림길 탭이 보인다(시험 트리의 첫 순간이 두 갈래를 나간다)');
    assert.ok(branchTab.font >= 13, `갈림길 탭 글자는 13px 이상이다(실측 ${branchTab.font}px)`);
    assert.ok(branchTab.tabRight <= branchTab.stageRight, `갈림길 탭이 무대 안쪽에 있어야 한다 — 잘림 0(탭 오른쪽 ${Math.round(branchTab.tabRight)}px / 무대 오른쪽 ${Math.round(branchTab.stageRight)}px)`);
    assert.match(branchTab.text, /갈림길\s*\d+/, `탭은 짧은 '갈림길 N'이다(실측: ${branchTab.text})`);
    assert.ok(branchTab.title.includes('에서 갈라진 길'), `긴 제목은 툴팁에만 있다(실측: ${branchTab.title})`);
    for (let i = 0; i < 12; i++) {
      await take(page2, i === 0 ? '책·공유 첫 장' : `책·공유 ${i + 1}장`);
      const next = book.locator('#nextBtn');
      if (await next.isDisabled()) break;
      await next.click();
      await bookIdle();
      await page2.waitForTimeout(450);
    }
    await take(page2, '책·공유 마지막 장');
    await ctx2.close();
    }

    if (auditSelected('board', 'map', 'shell')) {
    // 셸 화면 — 보드 → 지도 → 둘러보기(한 번 뜬 셸에서 주소와 패널만 바꿔 본다)
    const ctx3 = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    await ctx3.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
    await ctx3.route('**://i.ytimg.com/**', THUMB);
    await ctx3.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    const page3 = await ctx3.newPage();
    await page3.goto(`${base}/v41/#board`, { waitUntil: 'load' });
    await frameOf(page3, /views\/track/); // 안쪽 화면 프레임이 뜰 때까지(검사 누락 방지)
    await page3.waitForTimeout(1200);
    await take(page3, '보드');
    // #662 후속(CTO 지시): 안내 풍선은 상세 판이 닫혀 있을 때만 뜬다 — 판은 로드 때 선택 복원으로 열려 있으므로 먼저 닫는다.
    // 닫힘 상태에서는 풍선이 캔버스 위에 뜬 상태로 겹침·대비를 풍선까지 잰다(풍선은 '도구×캔버스' 제외 대상이 아니다).
    const boardFrame = await frameOf(page3, /views\/track/);
    await boardFrame.evaluate(() => document.getElementById('detailClose').click());
    await boardFrame.waitForFunction(() => { const d = document.getElementById('detail'); if (!d || d.classList.contains('open')) return false; const r = d.getBoundingClientRect(); return r.left >= innerWidth || r.top >= innerHeight; }, null, { timeout: 5000 }).catch(() => {});
    await page3.waitForTimeout(300);
    await boardFrame.evaluate(() => toast('순간을 선택해 연결된 기록을 살펴보세요.'));
    await page3.waitForTimeout(400);
    await take(page3, '보드·안내·판 닫힘');
    // 판을 열면 안내는 치워진다(이미 순간을 선택했으므로) — 열림 상태에서도 겹침 0을 잰다.
    await boardFrame.evaluate(() => selectMoment(LTDEMO.get()));
    await page3.waitForTimeout(500);
    assert.equal(await boardFrame.evaluate(() => document.querySelector('.toast').classList.contains('show')), false, '상세 판이 열렸으면 보드 안내 풍선은 사라진다');
    await take(page3, '보드·안내·판 열림');
    await boardFrame.evaluate(() => document.getElementById('detailClose').click());
    // 판 닫힘 넘어가는 동안(0.35s transform)을 기다린다 — 중간에 검사하면 판 끝에 걸친 단추가 '가려짐'으로 잡힌다.
    await boardFrame.waitForFunction(() => { const d = document.getElementById('detail'); if (!d || d.classList.contains('open')) return false; const r = d.getBoundingClientRect(); return r.left >= innerWidth || r.top >= innerHeight; }, null, { timeout: 5000 }).catch(() => {});
    await page3.waitForTimeout(300);
    // #666: ＋ 단추(body.lt-fab-ok — 로그인해 내 기록을 쓰는 자리에서만 뜬다)를 함께 띄우고 알림 줄을 올린다.
    await page3.evaluate(() => document.body.classList.add('lt-fab-ok'));
    await raiseToast(page3);
    await take(page3, '보드·알림 줄');
    await lowerToast(page3);
    await page3.evaluate(() => document.body.classList.remove('lt-fab-ok'));
    await page3.evaluate(() => { location.hash = '#network'; });
    await page3.waitForTimeout(1800);
    await take(page3, '지도');
    // 2026-11-16 대표 결정: 보기 고르기에 [그래프]가 셋째로 붙는다 — 390에서도 세 단추가 머리줄에 들어간다(넘침·겹침 0).
    const mapHeader = await page3.evaluate(() => {
      const frame = [...document.querySelectorAll('iframe')].find((f) => { try { return /track56-network/.test(f.contentWindow.location.href); } catch { return false; } });
      if (!frame) return null;
      const doc = frame.contentDocument;
      const bar = doc.querySelector('.lt-screen-toolbar');
      const switchBtns = [...doc.querySelectorAll('.view-switch .pill')];
      const btns = [...doc.querySelectorAll('.lt-screen-toolbar .lt-toolbar-tools button, .lt-screen-toolbar .lt-toolbar-menu button, .lt-screen-toolbar .lt-toolbar-more')].filter((b) => b.getBoundingClientRect().width > 0);
      const rects = btns.map((b) => b.getBoundingClientRect());
      const pairTexts = [];
      for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i], b = rects[j];
        if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) pairTexts.push(btns[i].textContent.trim() + '×' + btns[j].textContent.trim());
      }
      return {
        switchCount: switchBtns.length,
        labels: switchBtns.map((b) => b.textContent.trim()),
        netPressed: doc.getElementById('viewNet')?.getAttribute('aria-pressed'),
        graphPressed: doc.getElementById('viewGraph')?.getAttribute('aria-pressed'),
        overflowX: Math.max(0, bar.scrollWidth - bar.clientWidth),
        outOfFrame: btns.filter((b) => b.getBoundingClientRect().right > doc.documentElement.clientWidth + 1).map((b) => b.textContent.trim()),
        pairTexts
      };
    }).catch(() => null);
    assert.ok(mapHeader, '지도 머리줄을 잰다');
    assert.deepEqual(mapHeader.labels, ['이어진 길', '묶음', '시간 순'], `보기 고르기 세 단추(실제 ${JSON.stringify(mapHeader.labels)})`);
    assert.equal(mapHeader.netPressed, 'true', '현재 보기(그물형) aria-pressed=true');
    assert.equal(mapHeader.graphPressed, 'false', '그래프 단추는 지도에서 눌리지 않은 상태');
    assert.equal(mapHeader.overflowX, 0, `지도 머리줄 가로 넘침 0(실제 ${mapHeader.overflowX})`);
    assert.deepEqual(mapHeader.outOfFrame, [], '머리줄 단추가 화면 밖으로 나가지 않는다');
    assert.deepEqual(mapHeader.pairTexts, [], `머리줄 단추 겹침 0(실제 ${JSON.stringify(mapHeader.pairTexts)})`);
    // #638: 지도 390(조작 줄) — iframe 안 조작 줄이 셸의 링크 줄·＋ 단추와 겹치지 않고, 보기 전환 단추 대비 4.5:1.
    if (width === 390) {
      const ribbonCheck = await page3.evaluate(() => {
        const rgb = (s) => { const m = /rgba?\(([^)]+)\)/.exec(s || ''); if (!m) return null; const p = m[1].split(',').map((v) => parseFloat(v)); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
        const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
        const mix = (t, b) => [t[0] * t[3] + b[0] * (1 - t[3]), t[1] * t[3] + b[1] * (1 - t[3]), t[2] * t[3] + b[2] * (1 - t[3]), 1];
        const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { t: r.top, b: r.bottom, l: r.left, r: r.right }; };
        // iframe은 src 속성이 비어 있다(셸이 contentWindow.location.replace로 화면을 바꾼다) —
        // f.url()은 DOM iframe에 없어서 이 검사가 늘 빈손이었다(#638: contentWindow 주소로 찾는다).
        const frame = [...document.querySelectorAll('iframe')].find((f) => { try { return /track56-network/.test(f.contentWindow.location.href); } catch { return false; } });
        if (!frame) return null;
        const doc = frame.contentDocument;
        const ribbonEl = doc.getElementById('mobileRibbon');
        if (!ribbonEl || frame.contentWindow.getComputedStyle(ribbonEl).display === 'none') return null;
        const off = box(frame);
        const vp = (o) => o && { t: o.t + off.t, b: o.b + off.t, l: o.l + off.l, r: o.r + off.l };
        const ribbon = vp(box(ribbonEl));
        const links = box(document.querySelector('.home-links'));
        const fab = box(document.getElementById('mobile-add'));
        const ox = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l);
        const oy = (a, b) => Math.min(a.b, b.b) - Math.max(a.t, b.t);
        const contrast = (el) => {
          if (!el || el.getBoundingClientRect().width < 2) return 0; // 좁은 화면에서 숨은 단추(왼쪽 판)는 대비를 재지 않는다
          const win = frame.contentWindow;
          const fg = rgb(win.getComputedStyle(el).color);
          const layers = [];
          for (let n = el; n; n = n.parentElement) { const bg = rgb(win.getComputedStyle(n).backgroundColor); if (bg) { layers.push(bg); if (bg[3] >= 1) break; } }
          let bgc = layers.length && layers[layers.length - 1][3] >= 1 ? layers[layers.length - 1] : [255, 255, 255, 1];
          for (let i = layers.length - 2; i >= 0; i--) bgc = mix(layers[i], bgc);
          const fge = fg[3] < 1 ? mix(fg, bgc) : fg;
          return Math.round((Math.max(lum(fge), lum(bgc)) + 0.05) / (Math.min(lum(fge), lum(bgc)) + 0.05) * 100) / 100;
        };
        return {
          cut: Math.max(0, ribbonEl.scrollWidth - ribbonEl.clientWidth),
          linksOverlap: links ? Math.max(0, ox(ribbon, links)) * Math.max(0, oy(ribbon, links)) : 0,
          fabOverlap: fab && fab.r > fab.l ? Math.max(0, ox(ribbon, fab)) * Math.max(0, oy(ribbon, fab)) : 0,
          contrastNet: contrast(doc.getElementById('viewNet')),
          contrastConc: contrast(doc.getElementById('viewConc'))
        };
      }).catch(() => null);
      if (ribbonCheck) {
        const tail = ` · ${width}·${theme}`;
        if (ribbonCheck.cut > 0) rows.push({ 항목: '잘림', 줄: `지도 390(조작 줄) 잘림 .mobile-ribbon ${Math.round(ribbonCheck.cut)}px 넘침${tail}` });
        if (ribbonCheck.linksOverlap > 0) rows.push({ 항목: '겹침', 줄: `지도 390(조작 줄) 겹침 .mobile-ribbon × .home-links ${Math.round(ribbonCheck.linksOverlap)}px²${tail}` });
        if (ribbonCheck.fabOverlap > 0) rows.push({ 항목: '겹침', 줄: `지도 390(조작 줄) 겹침 .mobile-ribbon × #mobile-add ${Math.round(ribbonCheck.fabOverlap)}px²${tail}` });
        for (const [id, v] of [['viewNet', ribbonCheck.contrastNet], ['viewConc', ribbonCheck.contrastConc]]) if (v > 0 && v < 4.5) rows.push({ 항목: '대비', 줄: `지도 390(조작 줄) 대비 #${id} ${v}:1 < 4.5:1${tail}` });
      }
    }
    await ctx3.close();
    }

    if (auditSelected('home', 'shell', 'explore/settings', 'shelf')) {
    // 둘러보기 → 의견 보내기 창 — 새로 뜬 셸에서(지도 잔상 상태에 좌우되지 않게)
    const ctx4 = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    await ctx4.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
    await ctx4.route('**://i.ytimg.com/**', THUMB);
    await ctx4.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    // #638: 내 의견 목록 — /api/board/mine만 가짜 게시물로 답한다(위의 포괄 목적 경로보다 나중에 등록한 것이 이긴다).
    await ctx4.route('**/api/board/mine*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, posts: MINE_POSTS }) }));
    await ctx4.route('**/api/community/shares*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: COMMUNITY_CARDS, totalVisible: COMMUNITY_CARDS.length }) }));
    const page4 = await ctx4.newPage();
    await page4.goto(`${base}/v41/`, { waitUntil: 'load' });
    await page4.waitForTimeout(1200);
    // #666: 셸 첫 화면(링크 줄 + 새 소식 카드 + ＋ 단추)에서 알림 줄이 이것들을 덮지 않는지 잰다.
    await page4.evaluate(() => document.body.classList.add('lt-fab-ok'));
    if (width === 390) {
      await page4.waitForFunction(() => {
        const card = document.getElementById('updates-card'), fab = document.getElementById('mobile-add');
        return card && !card.hidden && fab && getComputedStyle(fab).display !== 'none';
      }, null, { timeout: 8000 });
      const cardPair = await page4.evaluate(() => {
        const box = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
        const lines = (el) => { const range = document.createRange(); range.selectNodeContents(el); return range.getClientRects().length; };
        const card = document.getElementById('updates-card'), fab = document.getElementById('mobile-add');
        const text = document.getElementById('updates-card-text'), view = document.getElementById('updates-view');
        const c = card.getBoundingClientRect();
        // 단추가 카드 테두리 안쪽에 떠 있는지 — 위·아래·오른쪽 여백(테두리 1px 포함 3px 이상), 오른쪽 끝에 붙는다.
        const inset = [view, document.getElementById('updates-dismiss')].map((b) => { const r = b.getBoundingClientRect(); return Math.round(Math.min(r.top - c.top, c.bottom - r.bottom, c.right - r.right)); });
        // 겉모양은 38px이어도 누름 영역은 44px 이상이다(가운데 세로줄을 0.5px씩 훑어 잰다).
        const hit = [view, document.getElementById('updates-dismiss')].map((b) => { const r = b.getBoundingClientRect(); let lo = null, hi = null; for (let y = r.top - 8; y <= r.bottom + 8; y += 0.5) { if (document.elementFromPoint(r.left + r.width / 2, y) === b) { if (lo === null) lo = y; hi = y; } } return lo === null ? 0 : hi - lo + 0.5; });
        return { card: box(card), fab: box(fab), gap: Math.round(fab.getBoundingClientRect().top - card.getBoundingClientRect().bottom), text: text.textContent.trim(), textLines: lines(text), viewLines: lines(view), inset, hit };
      });
      assert.equal(cardPair.card.width, 358, `390 새 소식 카드가 원래 전체 폭이다: ${JSON.stringify(cardPair)}`);
      assert.equal(cardPair.gap, 8, `390 카드 아래와 ＋ 위 간격이 8px이다: ${JSON.stringify(cardPair)}`);
      assert.equal(cardPair.textLines, 1, `390 새 소식 카드 문구가 한 줄이다: ${JSON.stringify(cardPair)}`);
      assert.equal(cardPair.viewLines, 1, `390 보기 단추 문구가 한 줄이다: ${JSON.stringify(cardPair)}`);
      assert.ok(cardPair.inset.every((v) => v >= 3), `390 보기·× 단추가 카드 테두리에 닿지 않는다: ${JSON.stringify(cardPair)}`);
      assert.ok(cardPair.hit.every((v) => v >= 44), `390 보기·× 누름 영역이 44px 이상이다: ${JSON.stringify(cardPair)}`);
      assert.match(cardPair.text, /\d+\.\d+\.\d+/, `390 카드에 최신 버전 글자가 보인다: ${JSON.stringify(cardPair)}`);
    }
    await raiseToast(page4);
    await take(page4, '셸 첫 화면·알림 줄');
    await lowerToast(page4);
    await page4.evaluate(() => document.body.classList.remove('lt-fab-ok'));
    // (2026-11-16) '자동 공개 안내' 토스트는 질문 창(아래 '둘러보기 소개 질문' 상태)으로 대신해 남기지 않는다.
    await page4.evaluate(() => document.getElementById('community-menu')?.click());
    await page4.waitForFunction(() => !!document.getElementById('community-panel')?.open, null, { timeout: 8000 }).catch(() => {});
    await page4.waitForFunction(() => !!document.querySelector('.community-card'), null, { timeout: 8000 });
    await take(page4, '둘러보기');
    // #784: 반응 단추는 격자 카드에 없고, 카드를 열어야 미리보기에서 보인다.
    await page4.locator('.community-card').first().click();
    // #1098 1단계(2026-11-22 대표 승인): '반응 남기기' 접힘을 ♡ 하나로 바꿨다 — 기준을 느슨하게 하지 않고 두 규칙을 모두 검사한다.
    // ① 기본 줄에는 ♡([data-reaction-kind="heart"]) 하나만 보이고 다른 반응 칩은 0개다.
    await page4.waitForFunction(() => {
      const preview = document.getElementById('community-preview');
      return preview?.open && preview.querySelector('[data-reaction-kind="heart"]');
    }, null, { timeout: 8000 });
    await page4.waitForTimeout(400);
    const reactions = await page4.evaluate(() => {
      const preview = document.getElementById('community-preview');
      const kinds = [...(preview?.querySelectorAll('[data-reaction-kind]') || [])].map((b) => b.dataset.reactionKind);
      return {
        previewOpen: Boolean(preview?.open),
        hearts: kinds.filter((kind) => kind === 'heart').length,
        others: kinds.filter((kind) => kind !== 'heart').length
      };
    });
    assert.equal(reactions.previewOpen, true, '카드를 누르면 둘러보기 미리보기가 열린다');
    assert.equal(reactions.hearts, 1, '기본 줄에는 ♡(공감) 단추 하나만 보인다');
    assert.equal(reactions.others, 0, '기본 줄에 다른 반응 칩은 0개다');
    // ② 길게 누르면(0.45초 규칙) 나머지 여섯 종이 그 자리에서 펼쳐진다.
    const heartBox = await page4.locator('#community-preview [data-reaction-kind="heart"]').boundingBox();
    await page4.mouse.move(heartBox.x + heartBox.width / 2, heartBox.y + heartBox.height / 2);
    await page4.mouse.down();
    await page4.waitForFunction(() => document.querySelectorAll('#community-preview [data-reaction-kind]').length >= 7, null, { timeout: 8000 });
    await page4.mouse.up();
    const revealed = await page4.evaluate(() => [...document.querySelectorAll('#community-preview [data-reaction-kind]')].map((b) => b.dataset.reactionKind).sort());
    assert.deepEqual(revealed, ['angry', 'heart', 'laugh', 'like', 'love', 'sad', 'wow'], '길게 누르면 나머지 6종까지 일곱 종이 모두 펼쳐진다');
    // #903: 가입 7일 미만이 담기를 누르면 서버 안내가 담기 단추 바로 다음 줄에 뜬다 —
    // 단추와 안내의 세로 거리를 1440·390에서 모두 12px 이하로 잰다(눈이 아니라 수치로).
    await ctx4.route('**/api/community/shares/*/favorite', (r) => r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: { code: 'vote_too_new', message: '가입하고 7일이 지나면 투표할 수 있어요.' } }) }));
    await page4.evaluate(() => localStorage.setItem('lt41.headerAuthHint.v1', 'in'));
    await page4.evaluate(() => document.querySelector('#community-preview [data-community-action="favorite"]')?.click());
    await page4.waitForFunction(() => {
      const note = document.querySelector('#community-preview .community-vote-note');
      return Boolean(note && !note.hidden && note.textContent.trim());
    }, null, { timeout: 8000 });
    const voteGap = await page4.evaluate(() => {
      const note = document.querySelector('#community-preview .community-vote-note');
      const fav = document.querySelector('#community-preview [data-community-action="favorite"]');
      const a = note.getBoundingClientRect(), b = fav.getBoundingClientRect();
      // #903 후속: 투표 막힘 안내는 미리보기 안에서 한 번만 보인다(단추 아래 칸 하나 — 상태 줄에는 내리지 않는다).
      const texts = [...document.querySelectorAll('#community-preview p, #community-preview small, #community-preview span')]
        .filter((node) => node.textContent.includes('가입하고 7일')).length;
      return { gap: Math.round(a.top - b.bottom), text: note.textContent.trim(), noticeCount: texts };
    });
    // #1929 7번: 즐겨찾기 막힘 안내는 '투표'라는 말 없이 그 일의 이름으로 낸다.
    assert.equal(voteGap.text, '가입하고 7일이 지나면 즐겨찾기를 할 수 있어요.', '막힘 안내를 즐겨찾기 말로 담기 단추 옆에 내린다');
    assert.equal(voteGap.noticeCount, 1, '미리보기 안에 안내 문구는 하나다(상태 줄에 같은 말을 반복하지 않는다)');
    assert.ok(voteGap.gap >= -1 && voteGap.gap <= 12, `안내가 담기 단추 바로 아래 있다(거리 ${voteGap.gap}px ≤ 12px)`);
    // 하은 1회차(261116,#728 후속): 새벽(KST 0~9시, UTC 전날)에 담은 순간의 둘러보기 카드 날짜가
    // UTC 절단('2026. 11. 15')으로 나왔다 — Asia/Seoul 시간대 문맥에서 한국 날짜로 보이는지 수치로 단정한다.
    const ctxDate = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', timezoneId: 'Asia/Seoul' });
    await ctxDate.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
    await ctxDate.route('**://i.ytimg.com/**', THUMB);
    await ctxDate.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    const CROSSING = '2026-11-15T20:00:00.000Z'; // UTC로는 11-15, 한국 시간으로는 11-16 05:00(0~9시 구간)
    await ctxDate.route('**/api/community/shares*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [Object.assign({}, COMMUNITY_CARDS[0], { createdAt: CROSSING, momentCount: 3 })], totalVisible: 1 }) }));
    const pageDate = await ctxDate.newPage();
    await pageDate.goto(`${base}/v41/`, { waitUntil: 'load' });
    await pageDate.waitForTimeout(1200);
    await pageDate.evaluate(() => document.getElementById('community-menu')?.click());
    await pageDate.waitForFunction(() => !!document.getElementById('community-panel')?.open, null, { timeout: 8000 }).catch(() => {});
    await pageDate.waitForFunction(() => !!document.querySelector('.community-card-meta')?.textContent.trim(), null, { timeout: 8000 }).catch(() => {});
    await pageDate.waitForTimeout(400);
    const cardDate = await pageDate.evaluate((crossing) => {
      const meta = document.querySelector('.community-card-meta')?.textContent || '';
      const d = new Date(crossing);
      const localToday = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      return { meta, localToday };
    }, CROSSING);
    const utcCut = '2026. 11. 15';
    assert.ok(cardDate.meta.includes(cardDate.localToday.replace(/-/g, '. ')), `새벽 순간의 카드 날짜는 지역(한국) 날짜다 — 실제 "${cardDate.meta}" / 기대 ${cardDate.localToday}`);
    assert.ok(!cardDate.meta.includes(utcCut), `카드 날짜가 UTC 절단(어제)으로 나온다: "${cardDate.meta}"`);
    await pageDate.screenshot({ path: screenAuditCapture('audit-community-date-' + width + '.png'), animations: 'disabled', timeout: 10000 }).catch(() => {});
    await ctxDate.close();
    // #1495(2026-11-27 대표 결정): 둘러보기 소개 물음 창 대신 내 소식 한 줄·공유 판·서재 표시.
    // 새 계정의 쉬운 추가 3번째 저장 뒤 창은 뜨지 않고 떠 있는 공개 안내(#538)도 없다. 대신 내 소식에
    // "'<트리 이름>'에 순간이 3개 모였어요. 둘러보기에 소개할 수 있어요. [소개하기]"가 트리마다 한 줄 생긴다.
    // [소개하기] → discover true·다시 누를 수 없음. 공유 판 맨 위 '둘러보기 소개' 줄과 설명(이름·아이디·이메일 안 보임),
    // 서재 카드의 '둘러보기에 보임' → 그 트리 공유 판. 백필(이미 3개·소개 켜짐) 계정은 줄이 없다. 겹침·잘림 0은 take가 잰다.
    const oembed = (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ title: '검사기 시험 영상', author_name: '시험 채널', thumbnail_url: 'https://i.ytimg.com/vi/qaAsk001/hqdefault.jpg' }) });
    const openQuick = async (pageAsk) => {
      if (await pageAsk.evaluate(() => !!document.getElementById('write-panel')?.open)) return;
      // 저장이 끝난 뒤(메뉴 이름이 '＋ 순간 추가'로 돌아온 뒤) 연다 — dirty 가드(explainSaveState)를 피하려는 대기다.
      await pageAsk.waitForFunction(() => document.getElementById('write-menu')?.textContent === '＋ 순간 추가', null, { timeout: 10000 }).catch(() => {});
      await pageAsk.evaluate(() => document.getElementById('write-menu')?.click());
      await pageAsk.waitForFunction(() => !!document.getElementById('quick-url'), null, { timeout: 8000 });
    };
    const quickSave = async (pageAsk, url) => {
      await openQuick(pageAsk);
      await pageAsk.fill('#quick-url', url);
      await pageAsk.click('#quick-submit');
      await pageAsk.waitForTimeout(800);
    };
    const newsRoutes = async (ctxAsk) => {
      await ctxAsk.route('**/api/community/my-news/unread-count*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"unreadCount":0}' }));
      await ctxAsk.route('**/api/community/my-news', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"lines":[]}' }));
    };
    // 떠 있는 알림(토스트)으로 지나간 문장을 모두 모은다 — 공개 안내(#538)가 다시 뜨지 않는지 본다.
    const watchToasts = () => {
      window.__ltToasts = [];
      const start = () => { const t = document.getElementById('toast'); if (!t) return setTimeout(start, 50); new MutationObserver(() => { if (!t.hidden && t.textContent.trim()) window.__ltToasts.push(t.textContent.trim()); }).observe(t, { attributes: true, childList: true, subtree: true, characterData: true }); };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
    };
    const openNews = async (pageAsk) => {
      await pageAsk.evaluate(() => { const w = document.getElementById('write-panel'); if (w?.open) w.close(); });
      const desktop = await pageAsk.locator('#account-avatar').isVisible();
      await pageAsk.locator(desktop?'#account-avatar':'#mobile-more').click();
      await pageAsk.locator(desktop?'#account-popover':'#header-overflow').waitFor({state:'visible',timeout:5000});
      const count = await pageAsk.evaluate(() => { const c = document.getElementById('account-my-news-count'); return c && !c.hidden ? c.textContent.trim() : ''; });
      await pageAsk.locator(desktop?'#account-my-news':'#header-overflow .lt-my-news-entry').click();
      await pageAsk.waitForFunction(() => !!document.getElementById('my-news-panel')?.open && !document.querySelector('#my-news-list .my-news-loading'), null, { timeout: 8000 });
      return count;
    };
    const closeNews = (pageAsk) => pageAsk.evaluate(() => document.getElementById('my-news-panel')?.close());
    const newsFlow = async (answer) => {
      const ctxAsk = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
      await ctxAsk.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
      await ctxAsk.addInitScript(watchToasts);
      await ctxAsk.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
      await newsRoutes(ctxAsk);
      await ctxAsk.route('**://i.ytimg.com/**', THUMB);
      const discoverPuts = [];
      // 서버처럼 마지막으로 저장한 기록을 돌려준다 — 공유 판을 열 때 셸이 서버 기록을 다시 확인한다.
      let savedState = { version: 1, trees: [] }, savedRevision = 1;
      await ctxAsk.route('**/api/workspace*', (r) => {
        if (r.request().method() === 'PUT') {
          const body = r.request().postDataJSON() || {};
          if (body.state) savedState = body.state;
          savedRevision = Number(body.expectedRevision || 0) + 1;
          return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision: savedRevision, subject: '검사기계정' }) });
        }
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: savedRevision, state: savedState, subject: '검사기계정', writeSubjectBound: true, savedAt: '2026-11-16T09:00:00.000Z' }) });
      });
      await ctxAsk.route('**/api/youtube/oembed*', oembed);
      await ctxAsk.route('**/api/trees/*/discover', (r) => {
        if (r.request().method() === 'PUT') { const body = r.request().postDataJSON() || {}; discoverPuts.push(body.discover === true); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, treeId: 'askTree', discover: body.discover === true }) }); }
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, treeId: 'askTree', discover: discoverPuts[discoverPuts.length - 1] === true }) });
      });
      // #1813: 소개 줄은 공유되어 공개인 트리에만 남는다 — 저장한 트리를 공유 중·공개로 알려 준다.
      let askTreeId = null;
      await ctxAsk.route('**/api/shares**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: askTreeId ? [{ id: 'askShare', treeId: askTreeId, status: 'active' }] : [], shares: askTreeId ? [{ id: 'askShare', treeId: askTreeId, status: 'active' }] : [], nextCursor: null }) }));
      await ctxAsk.route('**/api/trees/*/visibility', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, treeId: askTreeId, visibility: 'public', discover: true }) }));
      const pageAsk = await ctxAsk.newPage();
      await pageAsk.goto(base + '/v41/?account=1', { waitUntil: 'load' });
      await pageAsk.waitForTimeout(1200);
      await quickSave(pageAsk, 'https://www.youtube.com/watch?v=qaAsk01');
      await quickSave(pageAsk, 'https://www.youtube.com/watch?v=qaAsk02');
      askTreeId = await pageAsk.evaluate(() => window.LT41?.trees?.[0]?.id || null);
      await quickSave(pageAsk, 'https://www.youtube.com/watch?v=qaAsk03');
      // 3번째 저장의 동기화 뒤: 창 없음·떠 있는 공개 안내 없음, 대신 내 소식에 한 줄(점 숫자 1).
      // 저장이 끝났는지는 머리줄 '저장 안 됨'이 아닌지로 본다(좁은 화면은 단추 글자가 '+'뿐이다).
      await pageAsk.waitForFunction(() => window.LT41?.trees?.[0]?.moments?.length >= 3 && !/저장/.test(document.getElementById('write-menu')?.textContent || ''), null, { timeout: 15000 });
      await pageAsk.waitForTimeout(1500);
      assert.equal(await pageAsk.evaluate(() => document.getElementById('discover-ask')), null, '소개 물음 창은 더 없다');
      // 쉬운 추가 창(write-panel)은 저장 뒤에도 이어 담도록 열려 있다 — 그 밖에 새로 뜬 창이 없어야 한다.
      const openDialogs = await pageAsk.evaluate(() => [...document.querySelectorAll('dialog[open]')].map(d => d.id).filter(id => id !== 'write-panel'));
      assert.deepEqual(openDialogs, [], '3번째 저장 뒤 화면을 막는 창이 없다');
      const toasts = await pageAsk.evaluate(() => window.__ltToasts || []);
      assert.ok(!toasts.some(t => t.includes('링크를 받은 사람만')), '떠 있는 공개 안내(#538)를 띄우지 않는다: ' + JSON.stringify(toasts));
      const treeTitle = await pageAsk.evaluate(() => window.LT41.trees[0].title);
      const count = await openNews(pageAsk);
      assert.equal(count, '1', '계정 메뉴 내 소식에 새 줄 1개가 숫자로 보인다');
      const line = pageAsk.locator('#my-news-list [data-discover-line]');
      assert.equal(await line.count(), 1, '내 소식에 소개 줄이 한 줄');
      assert.ok((await line.textContent()).includes("'" + treeTitle + "'에 순간이 3개 모였어요. 둘러보기에 소개할 수 있어요."), await line.textContent());
      const action = line.locator('[data-discover-tree]');
      assert.equal(await action.textContent(), '소개하기');
      const actionBox = await action.boundingBox();
      assert.ok(actionBox && actionBox.height >= 44, '[소개하기] 누름 높이 44px 이상: ' + JSON.stringify(actionBox));
      await take(pageAsk, '내 소식·둘러보기 소개 줄');
      await pageAsk.screenshot({ path: screenAuditCapture('audit-discover-news-' + width + '-' + theme + '.png'), animations: 'disabled', timeout: 10000 }).catch(() => {});
      if (answer === 'yes') {
        await action.click();
        await pageAsk.waitForFunction(() => !document.querySelector('#my-news-list [data-discover-tree]'), null, { timeout: 8000 });
        assert.deepEqual(discoverPuts, [true], '[소개하기]는 discover true로 저장한다(창의 소개하기와 같은 동작)');
        assert.ok((await line.textContent()).includes('둘러보기에 소개했어요'), '소개한 뒤에는 다시 누를 수 없는 표시로 바뀐다');
      } else assert.deepEqual(discoverPuts, [], '누르지 않으면 저장하지 않는다(기본은 링크를 받은 사람만)');
      await closeNews(pageAsk);
      return { ctxAsk, pageAsk, discoverPuts, treeTitle };
    };
    const addFourth = async (pageAsk) => {
      await quickSave(pageAsk, 'https://www.youtube.com/watch?v=qaAsk09');
      await pageAsk.waitForTimeout(1500);
      assert.deepEqual(await pageAsk.evaluate(() => [...document.querySelectorAll('dialog[open]')].map(d => d.id).filter(id => id !== 'write-panel')), [], '4번째 저장 뒤에도 창이 없다');
      await openNews(pageAsk);
      assert.equal(await pageAsk.locator('#my-news-list [data-discover-line]').count(), 1, '같은 트리에는 한 줄만(다시 남기지 않는다)');
      await closeNews(pageAsk);
    };
    const shelfBadge = async (pageAsk) => {
      await pageAsk.evaluate(() => document.querySelector('[data-view="track32-bookshelf.html"]')?.click());
      await pageAsk.waitForFunction(() => { const f = document.getElementById('view'); try { return !f.hidden && f.contentWindow.location.pathname.endsWith('/track32-bookshelf.html') && !!f.contentDocument.querySelector('#shelfRail .book-card'); } catch { return false; } }, null, { timeout: 15000 });
      await pageAsk.waitForTimeout(800);
      return pageAsk.frameLocator('#view').locator('#shelfRail .book-card .book-discover');
    };
    const noAsk = await newsFlow('no');
    await addFourth(noAsk.pageAsk);
    {
      const { ctxAsk, pageAsk, discoverPuts } = noAsk;
      // 서재: 소개하지 않은 트리에는 아무 표시가 없다. 공유 판은 원래처럼 첫 화면 위에서 잰다.
      assert.equal(await (await shelfBadge(pageAsk)).count(), 0, '소개 안 된 트리는 서재 카드에 표시가 없다');
      await pageAsk.evaluate(() => document.querySelector('.app-header .brand')?.click());
      await pageAsk.waitForFunction(() => { const f = document.getElementById('view'); try { return !f.hidden && /home/.test(f.contentWindow.location.pathname) && f.contentDocument.readyState === 'complete'; } catch { return false; } }, null, { timeout: 15000 });
      await pageAsk.waitForTimeout(800);
      // 공유 판: '둘러보기 소개' 줄이 공개 설정의 맨 위이고, 설명이 바로 아래(이름·아이디·이메일 안 보임).
      await pageAsk.evaluate(() => document.getElementById('share-menu')?.click());
      await pageAsk.waitForFunction(() => !!document.getElementById('share-panel')?.open, null, { timeout: 8000 }).catch(() => {});
      await pageAsk.waitForFunction(() => (document.getElementById('share-disc-off')?.getAttribute('aria-checked')||'')==='true', null, { timeout: 8000 });
      await pageAsk.waitForTimeout(400);
      const layout = await pageAsk.evaluate(() => {
        const rows = [...document.querySelectorAll('#share-panel .share-visibility .share-visibility-row-2')];
        const note = document.getElementById('share-discover-note');
        return { firstHasDiscover: !!rows[0]?.querySelector('#share-disc-on'), note: note?.textContent || '', noteAfterFirst: !!note && rows[0]?.compareDocumentPosition(note) === Node.DOCUMENT_POSITION_FOLLOWING && (!rows[1] || note.compareDocumentPosition(rows[1]) === Node.DOCUMENT_POSITION_FOLLOWING) };
      });
      assert.equal(layout.firstHasDiscover, true, "공유 판 공개 설정의 첫 줄이 '둘러보기 소개'다");
      assert.ok(layout.noteAfterFirst, '설명은 둘러보기 소개 줄 바로 아래다');
      assert.ok(layout.note.includes('이름·아이디·이메일은 어디에도 보이지 않아요'), '이름·아이디·이메일 안내는 공유 판 설명에 있다: ' + layout.note);
      const box = () => pageAsk.evaluate(() => ({ off: document.getElementById('share-disc-off')?.getAttribute('aria-checked')||'', on: document.getElementById('share-disc-on')?.getAttribute('aria-checked')||'' }));
      const before = await box();
      assert.equal(before.off, 'true', '소개하지 않은 트리는 공유 판에서 안 함이 선택'); assert.equal(before.on, 'false');
      // 261117 고객 의견: '공개되는 범위' 문구가 줄바꿈돼도 겹침 0 — 문구 자리로 스크롤한 뒤에도 잰다.
      await pageAsk.evaluate(() => document.querySelector('.share-warning')?.scrollIntoView({ block: 'center' }));
      await pageAsk.waitForTimeout(300);
      await take(pageAsk, '공유 판·소개 꺼짐');
      await pageAsk.evaluate(() => document.querySelector('#share-panel .share-visibility')?.scrollIntoView({ block: 'center' }));
      await pageAsk.screenshot({ path: screenAuditCapture('audit-discover-panel-off-' + width + '-' + theme + '.png'), animations: 'disabled', timeout: 10000 }).catch(() => {});
      await pageAsk.evaluate(() => document.getElementById('share-disc-on')?.click());
      await pageAsk.waitForFunction(() => (document.getElementById('share-disc-on')?.getAttribute('aria-checked')||'')==='true', null, { timeout: 8000 });
      assert.deepEqual(discoverPuts, [true], '공유 판 스위치(소개 켜기)도 discover PUT으로 저장한다');
      await pageAsk.waitForTimeout(400);
      const after = await box();
      assert.equal(after.on, 'true', '켜짐 뒤 소개가 선택'); assert.equal(after.off, 'false');
      await pageAsk.evaluate(() => document.querySelector('.share-warning')?.scrollIntoView({ block: 'center' }));
      await pageAsk.waitForTimeout(300);
      await take(pageAsk, '공유 판·소개 켜짐');
      await pageAsk.screenshot({ path: screenAuditCapture('audit-discover-panel-on-' + width + '-' + theme + '.png'), animations: 'disabled', timeout: 10000 }).catch(() => {});
      await pageAsk.evaluate(() => document.getElementById('share-panel')?.close());
      // 공유 판에서 켠 뒤 내 소식의 줄도 같은 상태(다시 누를 수 없음)를 말한다.
      await openNews(pageAsk);
      assert.equal(await pageAsk.locator('#my-news-list [data-discover-tree]').count(), 0, '공유 판에서 켠 트리의 소개 줄은 단추가 없다');
      await closeNews(pageAsk);
      // 서재: 소개된 트리만 '둘러보기에 보임' 표시 → 누르면 그 트리 공유 판.
      const badge = await shelfBadge(pageAsk);
      await badge.first().waitFor({ state: 'visible', timeout: 8000 });
      assert.equal(await badge.count(), 1, '소개된 트리의 서재 카드에 표시가 하나');
      const mark = pageAsk.frameLocator('#view').locator('#shelfRail .book-card .book-cover .book-discover-mark');
      assert.equal(await mark.count(), 1, '보이는 표시는 표지 안에 하나');
      // 대표 결정 B: 넓은 표지는 '둘러보기에 보임', 한 줄이 안 들어가는 좁은 표지(390)는 '공개'+눈 아이콘. 두 줄 접기는 없다.
      assert.equal((await mark.first().evaluate(e => e.innerText)).trim(), width === 390 ? '공개' : '둘러보기에 보임', '표시 글자');
      if (width === 390) assert.equal(await mark.first().locator('.mark-short svg').count(), 1, '좁은 표지의 짧은 표시는 눈 아이콘을 같이 쓴다');
      assert.equal(await badge.first().getAttribute('aria-label'), (await badge.first().evaluate(e => e.closest('.book-card').querySelector('.book-cover .cover-title, .book-cover .cover-name-band')?.textContent || '')).trim() + ' 둘러보기에 보임, 공유 판 열기', '단추 읽기 이름');
      const geo = await mark.first().evaluate(e => { const r = e.getBoundingClientRect(), c = e.closest('.book-cover').getBoundingClientRect(), b = e.closest('.book-card').querySelector('.book-discover').getBoundingClientRect(), s = getComputedStyle(e, '::after'); return { font: parseFloat(getComputedStyle(e).fontSize), lineH: parseFloat(getComputedStyle(e).lineHeight), h: e.offsetHeight, share: r.height / c.height, inL: r.left - c.left, inT: r.top - c.top, inR: c.right - r.right, inB: c.bottom - r.bottom, hitH: e.offsetHeight + Math.max(0, -parseFloat(s.top || '0')) + Math.max(0, -parseFloat(s.bottom || '0')), topHit: document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2) === e, covers: b.left <= r.left + 1 && b.right >= r.right - 1 && b.top <= r.top + 16 && b.bottom >= r.bottom - 1 }; });
      assert.ok(geo.h <= geo.lineH + 6, '표시는 한 줄이다: ' + JSON.stringify(geo));
      assert.ok(geo.share <= 0.15, '표시는 표지 높이의 15% 이하: ' + JSON.stringify(geo));
      assert.ok(geo.font >= 13, '표시 글자 13px 이상(#548 단추 기준): ' + geo.font);
      assert.ok(geo.inL >= 7 && geo.inL <= 10 && geo.inT >= 7 && geo.inT <= 10, '표시는 표지 테두리 안 왼쪽 위(안쪽 8px): ' + JSON.stringify(geo));
      assert.ok(geo.inR >= 7 && geo.inB >= 7, '표시는 표지 밖으로 걸치지 않는다(오른쪽·아래도 안쪽 8px 이상): ' + JSON.stringify(geo));
      assert.ok(geo.hitH >= 44, '누름 영역 44px 이상: ' + JSON.stringify(geo));
      assert.ok(geo.topHit, '표시 가운데를 누르면 표시가 받는다(책 열기 단추가 아니다): ' + JSON.stringify(geo));
      assert.ok(geo.covers, '키보드 단추의 자리가 보이는 표시와 같다(초점 위치): ' + JSON.stringify(geo));
      await take(pageAsk, '서재·둘러보기에 보임');
      await pageAsk.screenshot({ path: screenAuditCapture('audit-discover-shelf-' + width + '-' + theme + '.png'), animations: 'disabled', timeout: 10000 }).catch(() => {});
      // 키보드: 단추에 초점을 두고 Enter → 공유 판. 닫은 뒤 마우스로 표시를 눌러도 같은 공유 판.
      await badge.first().focus();
      await pageAsk.keyboard.press('Enter');
      await pageAsk.waitForFunction(() => !!document.getElementById('share-panel')?.open, null, { timeout: 8000 });
      await pageAsk.evaluate(() => document.getElementById('share-panel')?.close());
      await pageAsk.waitForFunction(() => !document.getElementById('share-panel')?.open, null, { timeout: 8000 });
      // 공유 판을 열 때 셸이 그 트리로 바꾸면 서재가 다른 판(#view-next)에 다시 뜬다 — 지금 보이는 판에서 표시를 찾는다.
      const markNow = pageAsk.frameLocator('#view:not([hidden]), #view-next:not([hidden])').locator('#shelfRail .book-card .book-cover .book-discover-mark').first();
      await markNow.waitFor({ state: 'visible', timeout: 15000 });
      await markNow.click();
      await pageAsk.waitForFunction(() => !!document.getElementById('share-panel')?.open, null, { timeout: 8000 });
      assert.equal(await pageAsk.evaluate(() => document.getElementById('share-disc-on')?.getAttribute('aria-checked')), 'true', '표시를 누르면 그 트리 공유 판(소개 켜짐)이 열린다');
      await ctxAsk.close();
    }
    const yesAsk = await newsFlow('yes');
    await addFourth(yesAsk.pageAsk);
    assert.equal(await (await shelfBadge(yesAsk.pageAsk)).count(), 1, '[소개하기]로 소개한 트리도 서재 카드에 표시가 생긴다');
    await yesAsk.ctxAsk.close();
    // 백필 계정(이미 3개·소개 켜짐) — 소개 줄이 생기지 않는다.
    {
      const ctxBack = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
      await ctxBack.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
      await ctxBack.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
      await newsRoutes(ctxBack);
      await ctxBack.route('**://i.ytimg.com/**', THUMB);
      const now = '2026-11-16T09:00:00.000Z';
      const moments = [1, 2, 3].map((i) => ({ id: 'bm' + i, parentId: i === 1 ? null : 'bm' + (i - 1), links: [], createdAt: now, updatedAt: now, url: 'https://www.youtube.com/watch?v=qaBack00' + i, title: '백필 순간 ' + i, note: '', emotion: '', date: '2026-11-1' + (2 + i) }));
      await ctxBack.route('**/api/workspace*', (r) => {
        if (r.request().method() === 'PUT') { const body = r.request().postDataJSON() || {}; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision: Number(body.expectedRevision || 0) + 1, subject: '검사기계정' }) }); }
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 2, state: { version: 1, trees: [{ id: 'askBackTree', subject: '검사기 트리', title: '검사기 트리 제목', createdAt: now, updatedAt: now, coverMomentId: '', moments }] }, subject: '검사기계정', writeSubjectBound: true, savedAt: now }) });
      });
      await ctxBack.route('**/api/youtube/oembed*', oembed);
      await ctxBack.route('**/api/trees/*/discover', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, treeId: 'askBackTree', discover: true }) }));
      const pageBack = await ctxBack.newPage();
      await pageBack.goto(base + '/v41/?account=1', { waitUntil: 'load' });
      await pageBack.waitForTimeout(1200);
      await quickSave(pageBack, 'https://www.youtube.com/watch?v=qaBack09');
      await pageBack.waitForTimeout(1500);
      assert.deepEqual(await pageBack.evaluate(() => [...document.querySelectorAll('dialog[open]')].map(d => d.id).filter(id => id !== 'write-panel')), [], '백필(이미 소개 켜진) 계정은 창 없이 지나간다');
      await openNews(pageBack);
      assert.equal(await pageBack.locator('#my-news-list [data-discover-line]').count(), 0, '백필(이미 소개 켜진) 계정은 소개 줄이 없다');
      await ctxBack.close();
    }
    await ctxDate.close();
    // 꼬리표 직접 붙이기(261116 대표 지적) — 제안이 없는 영상을 담은 직후의 꼬리표 줄.
    // 접힘·오류 0이 기본, [직접 붙이기]로 한 줄 펼침(44px 같은 높이·예시 placeholder·개발 용어 없음),
    // 빈 값으로 붙이면 오류 한 줄, 'ILLIT'을 붙이면 방금 담은 순간에 '가수:ILLIT' 저장(#742와 같은 순간 id).
    {
      const ctxTag = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
      await ctxTag.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
      await ctxTag.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
      await ctxTag.route('**://i.ytimg.com/**', THUMB);
      const tagSaves = []; // keywords가 담긴 순간 기록({ momentId, keywords })
      const putMoments = []; // 회차별 그림 기록 — 회차 1의 순간과 회차 2의 순간 id를 가른다
      await ctxTag.route('**/api/workspace*', (r) => {
        if (r.request().method() === 'PUT') {
          const body = r.request().postDataJSON() || {};
          const moments = [];
          for (const tree of body.state?.trees || []) for (const m of tree.moments || []) moments.push(m.id);
          putMoments.push(moments);
          for (const tree of body.state?.trees || []) for (const m of tree.moments || []) {
            if (Array.isArray(m.keywords) && m.keywords.length) tagSaves.push({ momentId: m.id, keywords: [...m.keywords] });
          }
          return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision: Number(body.expectedRevision || 0) + 1, subject: '검사기계정' }) });
        }
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [] }, subject: '검사기계정', writeSubjectBound: true, savedAt: '2026-11-16T09:00:00.000Z' }) });
      });
      await ctxTag.route('**/api/youtube/oembed*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ title: '헤어지자고? #shorts', author_name: '시험 채널' }) }));
      await ctxTag.route('**/api/trees/*/discover', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, treeId: 'tagTree', discover: false }) }));
      const pageTag = await ctxTag.newPage();
      await pageTag.goto(base + '/v41/?account=1', { waitUntil: 'load' });
      await pageTag.waitForTimeout(1200);
      const quickSaveOnce = async (n) => {
        await pageTag.evaluate(() => document.getElementById('write-menu')?.click());
        await pageTag.waitForFunction(() => !!document.getElementById('quick-url'), null, { timeout: 8000 });
        await pageTag.fill('#quick-url', 'https://www.youtube.com/watch?v=qaTag00' + n);
        await pageTag.click('#quick-submit');
        await pageTag.waitForTimeout(900);
      };
      await quickSaveOnce(1);
      await quickSaveOnce(2); // 같은 창에서 연속 담기 — 꼬리표 줄은 방금 담은(두 번째) 순간을 가리킨다
      await pageTag.waitForFunction(() => !!document.querySelector('#quick-tagline .lt-tagline'), null, { timeout: 10000 });
      // 접힘 기본: 오류 0·입력 줄 없음·안내+[직접 붙이기]. 개발 용어('종류'·'값')는 처음부터 없다.
      const folded = await pageTag.evaluate(() => {
        const err = document.querySelector('#quick-tagline .lt-tagline-error');
        return {
          errorHidden: !err || err.hidden,
          row: !!document.querySelector('#quick-tagline .lt-tagline-kind'),
          toggle: !!document.querySelector('#quick-tagline .lt-tagline-toggle'),
          text: (document.querySelector('#quick-tagline')?.textContent || '').replace(/\\s+/g, ' ').trim()
        };
      });
      assert.equal(folded.errorHidden, true, '처음 상태에 오류가 없다');
      assert.equal(folded.row, false, '직접 입력 칸은 접혀 있다');
      assert.equal(folded.toggle, true, '[직접 붙이기]만 보인다');
      assert.ok(folded.text.includes('가수·노래를 붙여 두면 나중에 저절로 묶여요'), '제안이 없을 때는 안내 한 줄이 보인다 — 실제 "' + folded.text + '"');
      assert.ok(!/종류|꼬리표 값/.test(folded.text), '접힌 말에 개발 용어가 없다 — 실제 "' + folded.text + '"');
      await take(pageTag, '꼬리표 직접 붙이기');
      await pageTag.screenshot({ path: screenAuditCapture('tagline-after-folded-' + width + '-' + theme + '.png'), animations: 'disabled', timeout: 10000 }).catch(() => {});
      await pageTag.evaluate(() => document.querySelector('#quick-tagline .lt-tagline-toggle')?.click());
      await pageTag.waitForFunction(() => !!document.querySelector('#quick-tagline .lt-tagline-kind'), null, { timeout: 8000 });
      await pageTag.waitForTimeout(300);
      // 펼침: 세 요소 높이 같음(44px)·placeholder 예시·개발 용어 0.
      const open = await pageTag.evaluate(() => {
        const els = ['.lt-tagline-kind', '.lt-tagline-value', '.lt-tagline-add'].map((sel) => document.querySelector('#quick-tagline ' + sel));
        const hs = els.map((el) => Math.round(el.getBoundingClientRect().height));
        const value = document.querySelector('#quick-tagline .lt-tagline-value');
        return { hs, placeholder: value?.placeholder || '', text: (document.querySelector('#quick-tagline')?.textContent || '').replace(/\\s+/g, ' ').trim() };
      });
      assert.ok(open.hs.every((h) => h >= 44) && (Math.max(...open.hs) - Math.min(...open.hs)) <= 1, '펼친 세 요소의 높이가 같다(44px) — 실제 ' + JSON.stringify(open.hs));
      assert.equal(open.placeholder, '예: 좋아하는 가수', '가수 갈래의 예시는 특정 실명 없이 뜻만 알린다(261117 고객 의견)');
      // 갈래 없음('그냥 단어로')은 문장 꼬리표의 예시로 — 실명이 아닌 흔한 말로. 본 뒤 갈래는 가수로 되돌린다(뒤 저장 시험이 '가수:값'을 본다).
      const wordPlaceholder = await pageTag.evaluate(() => {
        const sel = document.querySelector('#quick-tagline .lt-tagline-kind');
        if (!sel) return null;
        sel.value = '';
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        const placeholder = document.querySelector('#quick-tagline .lt-tagline-value')?.placeholder || '';
        sel.value = 'artist';
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        return placeholder;
      });
      assert.equal(wordPlaceholder, '예: 입덕 순간, 무대, 직캠', '갈래 없음의 예시는 문장 꼬리표 예시로 보인다');
      assert.ok(!/종류|꼬리표 값/.test(open.text), '펼친 말에도 개발 용어가 없다 — 실제 "' + open.text + '"');
      await pageTag.screenshot({ path: screenAuditCapture('tagline-after-open-' + width + '-' + theme + '.png'), animations: 'disabled', timeout: 10000 }).catch(() => {});
      // 빈 값으로 [붙이기] → 오류 한 줄(칸 바로 아래).
      await pageTag.evaluate(() => document.querySelector('#quick-tagline .lt-tagline-add')?.click());
      await pageTag.waitForFunction(() => { const e = document.querySelector('#quick-tagline .lt-tagline-error'); return !!e && !e.hidden; }, null, { timeout: 8000 });
      const errText = await pageTag.evaluate(() => document.querySelector('#quick-tagline .lt-tagline-error')?.textContent || '');
      assert.equal(errText, '붙일 내용을 적어 주세요.', '빈 값 오류는 눌렀을 때만 한 줄로 보인다');
      await take(pageTag, '꼬리표 직접 붙이기');
      await pageTag.screenshot({ path: screenAuditCapture('tagline-after-error-' + width + '-' + theme + '.png'), animations: 'disabled', timeout: 10000 }).catch(() => {});
      // 'ILLIT' 붙이기 → 방금 담은 순간에 '가수:ILLIT' 저장(첫 순간이 아니다 — #742와 같은 순간 id).
      await pageTag.fill('#quick-tagline .lt-tagline-value', 'ILLIT');
      await pageTag.evaluate(() => document.querySelector('#quick-tagline .lt-tagline-add')?.click());
      await pageTag.waitForFunction(() => { const c = [...document.querySelectorAll('#quick-tagline .lt-tag-chip.is-confirmed')]; return c.some((x) => x.textContent.includes('ILLIT')); }, null, { timeout: 10000 });
      await pageTag.waitForTimeout(1200); // 저장 PUT까지
      const firstRound = putMoments[0] || [], secondRound = putMoments[putMoments.length - 1] || [];
      const addedNow = secondRound.find((id) => !firstRound.includes(id));
      assert.ok(addedNow, '두 번째 담기에서 새 순간 id를 가린다 — ' + JSON.stringify({ firstRound, secondRound }));
      const save = tagSaves[tagSaves.length - 1];
      assert.ok(save && save.momentId === addedNow, '꼬리표는 방금 담은 순간에 저장된다(#742와 같은 순간 id) — 실제 ' + JSON.stringify(save));
      assert.deepEqual(save.keywords, ['가수:ILLIT'], '갈래와 값을 붙여 저장한다');
      await ctxTag.close();
    }
    await page4.keyboard.press('Escape');    await page4.keyboard.press('Escape');
    await page4.waitForTimeout(300);
    await page4.evaluate(() => document.getElementById('feedback-panel').showModal());
    await page4.waitForTimeout(400);
    await take(page4, '의견 창·보내기 전');
    await page4.selectOption('#feedback-category', 'bug');
    await page4.fill('#feedback-body', '화면 공통 검사기 시험 문장입니다');
    await page4.click('#feedback-send');
    await page4.waitForFunction(() => !document.getElementById('feedback-done')?.hidden, null, { timeout: 8000 });
    await page4.waitForTimeout(300);
    await take(page4, '의견 창·보낸 뒤');
    await page4.keyboard.press('Escape');
    await page4.waitForTimeout(400);
    // #638: 새 소식 펼침 — 펼친 새 소식 목록에서 겹침·작은 글자가 0인지.
    await page4.evaluate(() => document.getElementById('updates-link')?.click());
    await page4.waitForFunction(() => !!document.getElementById('updates-panel')?.open, null, { timeout: 8000 }).catch(() => {});
    await page4.waitForTimeout(500);
    const footerWhileOpen = await page4.evaluate(() => {
      const links = document.querySelector('.home-links'), card = document.getElementById('updates-card'), fab = document.getElementById('mobile-add');
      const foot = document.querySelector('#updates-panel .updates-foot');
      const text = document.querySelector('#updates-panel .updates-version');
      const box = (el) => { const r = el?.getBoundingClientRect(); return r && { width: r.width, height: r.height }; };
      return { linksDisplay: links && getComputedStyle(links).display, links: box(links), card: box(card), fab: box(fab), foot: box(foot), text: box(text) };
    });
    assert.equal(footerWhileOpen.linksDisplay, 'none', `창이 열리면 아래 링크 줄을 숨긴다: ${JSON.stringify(footerWhileOpen)}`);
    assert.equal(footerWhileOpen.links?.width, 0, `창이 열리면 아래 링크 줄의 화면 폭이 0이다: ${JSON.stringify(footerWhileOpen)}`);
    assert.ok(footerWhileOpen.foot?.width > 0 && footerWhileOpen.text?.width > 0, `새 소식 창 감사 대상(닫기 줄·본문)이 화면에 있다: ${JSON.stringify(footerWhileOpen)}`);
    await take(page4, '새 소식 펼침');
    // #638: '새로워진 것'·'고친 것' 제목은 한 버전에 한 번 — 출처 묶음마다 되풀이되지 않는다(수치로 판정).
    const repeats = await page4.evaluate(() => {
      const out = [];
      for (const v of document.querySelectorAll('.updates-version')) {
        const counts = new Map();
        for (const h of v.querySelectorAll('.updates-kind h3')) counts.set(h.textContent.trim(), (counts.get(h.textContent.trim()) || 0) + 1);
        for (const [t, n] of counts) if (n > 1) out.push(`${v.getAttribute('data-updates-version')} 버전 "${t}" ${n}번`);
      }
      return out;
    });
    for (const r of repeats) rows.push({ 항목: '되풀이', 줄: `새 소식 펼침 제목 되풀이 ${r} · ${width}·${theme}` });
    // 새 소식 창 닫기 규칙(2026-11-16 대표 지적): 머리 고정 ×(aria-label '닫기')·맨 아래 '닫기'·Esc.
    // 비모달이라 열린 채 위 메뉴를 누르면 창이 닫히고 이동한다(아래 겹친 창 닫기에서 같이 잰다).
    const closeTop = await page4.evaluate(() => {
      const close = document.querySelector('#updates-panel .panel-heading .close');
      if (!close) return null;
      const r = close.getBoundingClientRect();
      return { label: close.getAttribute('aria-label'), visible: r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight };
    });
    assert.deepEqual(closeTop, { label: '닫기', visible: true }, '새 소식 창 머리의 닫기 ×가 스크롤과 무관하게 보이고 aria-label은 닫기다');
    await page4.evaluate(() => { const p = document.getElementById('updates-panel'); if (p) p.scrollTop = p.scrollHeight; });
    await page4.waitForTimeout(300);
    const closeBottom = await page4.evaluate(() => {
      const rows = [...document.querySelectorAll('#updates-panel .updates-foot button')];
      const bottom = rows[rows.length - 1];
      if (!bottom) return null;
      const r = bottom.getBoundingClientRect();
      return { text: bottom.textContent.trim(), visible: r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight };
    });
    assert.deepEqual(closeBottom, { text: '닫기', visible: true }, '새 소식 창 맨 아래에도 닫기가 보인다');
    await take(page4, '새 소식 닫기 버튼');
    // 겹친 창 닫기(2026-11-16 대표 지적): 새 소식(비모달) 위에 또 창(설정·모달)을 띄우고 Esc →
    // 맨 위 창 하나만 닫힌다(설정 닫힘·새 소식은 남음) → Esc 한 번 더 → 새 소식 닫힘.
    // (#1092부터 둘러보기는 창이 아니라 서재·책·보드·지도와 같은 화면이다 — Esc·바깥 누름으로 닫히지 않으므로,
    //  겹친 창 시험은 맨 위 모달로 설정 창을 띄운다.)
    // 머리 메뉴(공유 목록 단추)는 '창이 열린 채 누르면 창 닫고 이동' 규칙의 대상이라, 겹친 창 시험은 메뉴를 거치지 않고 직접 띄운다.
    await page4.evaluate(() => document.getElementById('account-settings')?.showModal());
    await page4.waitForFunction(() => !!document.getElementById('account-settings')?.open, null, { timeout: 8000 }).catch(() => {});
    await page4.keyboard.press('Escape');
    await page4.waitForTimeout(500);
    const afterFirst = await page4.evaluate(() => ({ settings: !!document.getElementById('account-settings')?.open, updates: !!document.getElementById('updates-panel')?.open }));
    assert.deepEqual(afterFirst, { settings: false, updates: true }, 'Esc 1회는 맨 위 창(설정) 하나만 닫는다 — 새 소식은 남는다');
    await take(page4, '겹친 창 닫기');
    await page4.keyboard.press('Escape');
    await page4.waitForTimeout(500);
    const afterSecond = await page4.evaluate(() => ({ updates: !!document.getElementById('updates-panel')?.open }));
    assert.deepEqual(afterSecond, { updates: false }, 'Esc 2회차에 새 소식 창이 닫힌다(맨 위 창 하나 규칙)');
    await page4.keyboard.press('Escape');
    await page4.waitForTimeout(400);
    // #638: 내 의견 목록 — 가짜 게시물로 상태 말·출처 묶음이 그려진 목록을 검사한다.
    await page4.evaluate(() => document.getElementById('account-my-posts')?.onclick?.());
    await page4.waitForFunction(() => !!document.getElementById('myposts-panel')?.open, null, { timeout: 8000 }).catch(() => {});
    await page4.waitForTimeout(500);
    // #678 후속(회차 지적): 내 의견 머리 줄에 운영센터와 같은 의견 번호(#N)가 작게 보인다.
    const nos = await page4.evaluate(() => [...document.querySelectorAll('.myposts-no')].map((n) => n.textContent.trim()));
    assert.deepEqual(nos, ['#1', '#2', '#3', '#4', '#5'], '게시물마다 의견 번호(#N)가 보인다');
    await take(page4, '내 의견 목록');
    // #678 후속 B: 내 덧붙임 고치기 열림 — 고치기를 눌러 입력칸이 열린 자리. 내 덧붙임에만 단추가 있고
    // 고친 덧붙임에는 (고침) 표시가 붙으며, 운영센터 답변에는 단추가 없는 것까지 한 화면에서 본다.
    const editButtons = await page4.locator('.myposts-reply-btn[data-reply-edit]').count();
    assert.equal(editButtons, 2, '내 덧붙임 둘에만 고치기 단추가 있다(운영센터 답변에는 없다)');
    assert.equal(await page4.locator('.myposts-reply-edited').count(), 1, '고친 덧붙임에 (고침) 표시가 하나 있다');
    // 단추는 덧붙임 머리 줄 안에 있고, 겉모양은 작아도 누름 영역은 44px 이상이다(수치로 판정).
    const buttons = await page4.evaluate(() => {
      const list = [...document.querySelectorAll('.myposts-reply-head .myposts-reply-btn')];
      const rects = list.map(b => b.getBoundingClientRect());
      return { count: list.length, inHead: list.every(b => b.closest('.myposts-reply-head')), minH: Math.round(Math.min(...rects.map(r => r.height))), minW: Math.round(Math.min(...rects.map(r => r.width))) };
    });
    assert.equal(buttons.count, 4, '고치기·지우기 단추 네 개(내 덧붙임 둘)가 모두 머리 줄 안에 있다');
    assert.equal(buttons.inHead, true, '단추의 부모는 덧붙임 머리 줄이다');
    assert.ok(buttons.minH >= 44 && buttons.minW >= 44, `누름 영역 44px 이상(최소 ${buttons.minW}×${buttons.minH}px)`);
    await page4.locator('.myposts-reply-btn[data-reply-edit]').first().click();
    // 고치기 중에는 원래 덧붙임 카드가 숨는다(같은 글이 두 번 보이지 않게).
    await page4.waitForFunction(() => !!document.querySelector('.myposts-reply-edit input'), null, { timeout: 8000 });
    await page4.waitForTimeout(400);
    const editState = await page4.evaluate(() => {
      const editInput = document.querySelector('.myposts-reply-edit input');
      const hiddenBoxes = [...document.querySelectorAll('.myposts-reply')].filter(b => b.hidden);
      return { open: Boolean(editInput), hiddenCount: hiddenBoxes.length };
    });
    assert.equal(editState.open, true, '고치기 입력칸이 열려 있다');
    assert.equal(editState.hiddenCount, 1, '고치는 덧붙임 카드 하나가 숨는다');
    await take(page4, '내 의견 덧붙임 고치기 열림');
    await ctx4.close();
    }

    if (auditSelected('common')) {
    // 2026-11-17: 운영센터 '한눈에' — 숫자 4장·할 일 3장이 1440·1920에서 각각 한 줄, 390은 줄바꿈(가로 넘침 0),
    // 모든 카드가 같은 누름 모양(role·tabindex·44px 이상)이고, 탭이 있는 카드는 그 탭을 조건으로 열며
    // 탭이 없는 카드는 내역을 펼친다(다시 누르면 접힘). 관리자 세션은 가짜 API(응답 모형)로 만든다.
    const ctxAdm = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    await ctxAdm.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
    await ctxAdm.route('**://i.ytimg.com/**', THUMB);
    await ctxAdm.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    await ctxAdm.route('**/api/admin/session', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, authenticated: true, admin: true, role: 'admin' }) }));
    await ctxAdm.route('**/api/admin/feedback', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, feedback: [
      { id: 'f1', kind: 'opinion', status: 'received', replyCount: 0, createdAt: '2026-11-14T09:00:00.000Z', displayTitle: '꼬리표가 안 붙어요', issueNumber: 741 },
      { id: 'f2', kind: 'opinion', status: 'fixed', replyCount: 2, createdAt: '2026-11-13T09:00:00.000Z', displayTitle: '편집 창 꼬리표', issueNumber: 736 },
      { id: 'f3', kind: 'journal', status: 'reviewing', replyCount: 0, createdAt: '2026-11-12T09:00:00.000Z', displayTitle: '오늘 사용 일지', issueNumber: null }
    ] }) }));
    await ctxAdm.route('**/api/admin/journals', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, journals: [] }) }));
    await ctxAdm.route('**/api/community/admin/reports', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, reports: [
      { id: 'r1', status: 'open', reason: '시험 신고', shareId: 'share-1', createdAt: '2026-11-14T10:00:00.000Z', hidden: false }
    ] }) }));
    await ctxAdm.route('**/api/admin/stats', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, stats: {
      checkedAt: '2026-11-16T00:00:00.000Z', window: { days: 7, since: '2026-11-09T00:00:00.000Z' },
      accounts: { total: 8, real: 2, aiTester: 4, tester: 2, new: { total: 3, real: 1, aiTester: 1, tester: 1 } },
      trees: { total: 9, real: 4, aiTester: 3, tester: 2, titles: ['가을 노래', '겨울 산책', '봄의 기록'], public: { total: 3, real: 2, aiTester: 1, tester: 0, titles: ['가을 노래', '봄의 기록'] }, featured: { total: 1, real: 1, aiTester: 0, tester: 0, titles: ['가을 노래'] } },
      moments: { total: 40, real: 21, aiTester: 12, tester: 7, new: { total: 6, real: 3, aiTester: 2, tester: 1 } }
    } }) }));
    await ctxAdm.route('**://api.github.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ number: 736, title: '시험 이슈', state: 'open' }) }));
    const pageAdm = await ctxAdm.newPage();
    await pageAdm.goto(`${base}/admin.html`, { waitUntil: 'load' });
    await pageAdm.waitForFunction(() => document.querySelectorAll('.lt-stats .lt-stat').length === 4 && document.querySelectorAll('.lt-ov-cards .lt-ov-card').length === 3, null, { timeout: 20000 });
    await pageAdm.waitForTimeout(400);
    const adminCards = await pageAdm.evaluate(() => {
      const stat = [...document.querySelectorAll('.lt-stats .lt-stat')];
      const todo = [...document.querySelectorAll('.lt-ov-cards .lt-ov-card')];
      const all = [...stat, ...todo];
      const rects = all.map((el) => el.getBoundingClientRect());
      const flat = (el) => el.textContent.replace(/\s+/g, ' ').trim();
      return {
        statCount: stat.length, todoCount: todo.length,
        statTops: [...new Set(stat.map((el) => Math.round(el.getBoundingClientRect().top)))],
        todoTops: [...new Set(todo.map((el) => Math.round(el.getBoundingClientRect().top)))],
        minW: Math.round(Math.min(...rects.map((r) => r.width))), minH: Math.round(Math.min(...rects.map((r) => r.height))),
        roles: all.map((el) => el.getAttribute('role')), tabs: all.map((el) => el.getAttribute('tabindex')),
        cursors: [...new Set(all.map((el) => getComputedStyle(el).cursor))],
        overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
        firstStatText: flat(stat[0]),
        treeCardText: flat(stat.find((el) => el.dataset.statToggle === 'public-trees'))
      };
    });
    assert.equal(adminCards.statCount, 4, '전체 숫자 카드 4개');
    assert.equal(adminCards.todoCount, 3, '처리할 일 카드 3개');
    if (width >= 1440) {
      assert.equal(adminCards.statTops.length, 1, `전체 숫자 카드가 한 줄이다(카드 위 좌표 ${JSON.stringify(adminCards.statTops)})`);
      assert.equal(adminCards.todoTops.length, 1, `처리할 일 카드가 한 줄이다(카드 위 좌표 ${JSON.stringify(adminCards.todoTops)})`);
    }
    assert.equal(adminCards.overflow, 0, `운영센터 가로 넘침 0(실제 ${adminCards.overflow}px)`);
    assert.ok(adminCards.minH >= 44 && adminCards.minW >= 44, `카드 누름 영역 44px 이상(최소 ${adminCards.minW}×${adminCards.minH}px)`);
    assert.deepEqual(adminCards.roles, Array(7).fill('button'), '모든 카드가 role=button이다');
    assert.deepEqual(adminCards.tabs, Array(7).fill('0'), '모든 카드가 tabindex=0이다(키보드로 연다)');
    assert.deepEqual(adminCards.cursors, ['pointer'], `모든 카드가 같은 누름 모양(커서 ${JSON.stringify(adminCards.cursors)})`);
    // 숫자 뜻: 큰 숫자가 '실제 고객'이고, 전체 = 실제 + AI + 시험을 카드 안에 함께 적는다.
    assert.ok(adminCards.firstStatText.includes('실제 고객'), `큰 숫자가 무엇을 세는지 카드 안에 적는다(실측: ${adminCards.firstStatText})`);
    assert.ok(adminCards.firstStatText.includes('전체 8') && adminCards.firstStatText.includes('AI 4') && adminCards.firstStatText.includes('시험 2'), `전체 = 실제+AI+시험을 함께 적는다(실측: ${adminCards.firstStatText})`);
    assert.ok(adminCards.treeCardText.includes('전체 3'), `공개 트리 카드도 전체를 함께 적는다(실측: ${adminCards.treeCardText})`);
    await take(pageAdm, '운영센터 한눈에');

    // 1920에서도 두 묶음이 각각 한 줄이다(#743 대표 요청).
    if (width >= 1440) {
      await pageAdm.setViewportSize({ width: 1920, height: 1080 });
      await pageAdm.waitForTimeout(400);
      const wide = await pageAdm.evaluate(() => ({
        statTops: [...new Set([...document.querySelectorAll('.lt-stats .lt-stat')].map((el) => Math.round(el.getBoundingClientRect().top)))],
        todoTops: [...new Set([...document.querySelectorAll('.lt-ov-cards .lt-ov-card')].map((el) => Math.round(el.getBoundingClientRect().top)))],
        overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)
      }));
      assert.equal(wide.statTops.length, 1, `1920 전체 숫자 한 줄(실측 ${JSON.stringify(wide.statTops)})`);
      assert.equal(wide.todoTops.length, 1, `1920 처리할 일 한 줄(실측 ${JSON.stringify(wide.todoTops)})`);
      assert.equal(wide.overflow, 0, `1920 가로 넘침 0(실제 ${wide.overflow}px)`);
      await pageAdm.setViewportSize({ width, height });
      await pageAdm.waitForTimeout(300);
    }

    // 탭이 없는 카드(전체 숫자)는 내역이 펼쳐지고, 다시 누르면 접힌다. Enter로도 열린다.
    const expand = await pageAdm.evaluate(() => {
      const card = document.querySelector('[data-stat-toggle="trees"]');
      card.click();
      const detail = document.getElementById('stat-detail-trees');
      const open = { hidden: detail.hidden, expanded: card.getAttribute('aria-expanded'), titles: detail.querySelectorAll('.lt-stat-titles li').length, split: detail.querySelectorAll('.lt-stat-split li').length, text: detail.textContent.replace(/\s+/g, ' ').trim() };
      card.click();
      const closed = { hidden: detail.hidden, expanded: card.getAttribute('aria-expanded') };
      return { open, closed };
    });
    assert.deepEqual([expand.open.hidden, expand.open.expanded], [false, 'true'], '탭이 없는 카드를 누르면 내역이 펼쳐진다');
    assert.equal(expand.open.titles, 3, `트리 카드 내역에 제목 목록(최대 20)이 보인다(실측 ${expand.open.titles}개)`);
    assert.equal(expand.open.split, 3, '내역에 실제 고객·AI 명예회원·시험 계정 갈래 수가 있다');
    assert.ok(expand.open.text.includes('AI 명예회원') && !/@/.test(expand.open.text), '내역에 이메일 같은 개인정보는 없다');
    assert.deepEqual([expand.closed.hidden, expand.closed.expanded], [true, 'false'], '다시 누르면 내역이 접힌다');
    await pageAdm.focus('[data-stat-toggle="accounts"]');
    await pageAdm.keyboard.press('Enter');
    await pageAdm.waitForTimeout(200);
    const byEnter = await pageAdm.evaluate(() => ({ hidden: document.getElementById('stat-detail-accounts').hidden, expanded: document.querySelector('[data-stat-toggle="accounts"]').getAttribute('aria-expanded') }));
    assert.deepEqual([byEnter.hidden, byEnter.expanded], [false, 'true'], 'Enter로도 내역이 펼쳐진다');
    await pageAdm.keyboard.press('Enter');
    await pageAdm.waitForTimeout(200);

    // 탭이 있는 카드는 그 탭을 해당 조건으로 걸러 연다(주소에 조건이 남는다).
    const jump = async (selector) => {
      await pageAdm.evaluate(() => { location.hash = '#overview'; });
      await pageAdm.waitForFunction(() => document.querySelectorAll('.lt-ov-cards .lt-ov-card').length === 3, null, { timeout: 8000 });
      await pageAdm.click(selector);
      await pageAdm.waitForFunction(() => location.hash !== '#overview', null, { timeout: 8000 });
      await pageAdm.waitForTimeout(200);
      return pageAdm.evaluate(() => ({ hash: location.hash, filterNote: !!document.querySelector('[data-clear-filter]') }));
    };
    const pending = await jump('[data-ov-view="board"][data-ov-status="pending"]');
    assert.equal(pending.hash, '#board?status=pending', `처리 대기 카드 → 고객 글 탭의 처리 대기(실제 ${pending.hash})`);
    const unanswered = await jump('[data-ov-unanswered="1"]');
    assert.equal(unanswered.hash, '#board?unanswered=1', `답글 0 카드 → 답글 0만 거른 고객 글(실제 ${unanswered.hash})`);
    assert.equal(unanswered.filterNote, true, '거른 조건을 지우는 단추가 함께 보인다');
    // 2026-11-17: 할 일 카드만 남았고 신고·고치는 일 카드는 없다(고객 글 거르기로 옮김).
    assert.equal(await pageAdm.locator('[data-ov-view="reports"]').count(), 0, '신고 카드 없음');
    assert.equal(await pageAdm.locator('[data-ov-view="issues"]').count(), 0, '고치는 일 카드 없음');
    // 키보드(Space)로도 남은 카드가 열린다.
    await pageAdm.evaluate(() => { location.hash = '#overview'; });
    await pageAdm.waitForFunction(() => document.querySelectorAll('.lt-ov-cards .lt-ov-card').length === 3, null, { timeout: 8000 });
    await pageAdm.focus('[data-ov-view="board"][data-ov-status="pending"]');
    await pageAdm.keyboard.press(' ');
    await pageAdm.waitForFunction(() => location.hash.startsWith('#board?status='), null, { timeout: 8000 });
    assert.equal(await pageAdm.evaluate(() => location.hash), '#board?status=pending', 'Space로도 카드가 열린다');
    await ctxAdm.close();
    }

    if (auditSelected('home', 'board', 'book', 'map', 'shell')) {
    // #666 2번: 계정 메뉴가 열린 자리에서 첫 트리 안내가 메뉴를 덮지 않는다(한 번에 하나만).
    // 안내가 뜨고 메뉴가 열리면 안내를 잠시 접고, 메뉴를 닫으면 다시 뜨는 것까지 확인한다.
    const ctx5 = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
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
    assert.ok(chips0 && chips0.chips.some((t) => t.includes('노래 · Super Shy')), '꼬리표 칩에 노래 · Super Shy가 있다 — 실측=' + JSON.stringify(chips0));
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
    const pickDetail = `실측=${JSON.stringify(picked)}, 기다린 것: 열린 목록 창 + 고른 꼬리표 1개 이상 + 줄 수 감소 + 칩 높이 44px 이상`;
    assert.ok(picked && picked.picked >= 1, '고른 꼬리표가 위에 모여 보인다 — ' + pickDetail);
    assert.ok(picked.rows >= 1 && picked.rows < chips0.rows, '걸러 보기로 순간 수가 준다 — ' + pickDetail);
    assert.ok(picked.open, '칩을 잴 때 목록 창이 열려 있다 — ' + pickDetail);
    assert.ok(picked.minH >= 44, '칩 누름 영역 44px 이상 — ' + pickDetail);
    await take(page5b, '순간 목록 꼬리표 걸러 보기');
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
    assert.ok(tagBoard, '보드 프레임이 열린다(꼬리표 줄 상태)');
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
    assert.deepStrictEqual(tagFolded, { toggle: true, row: false }, '꼬리표 직접 붙이기는 접힘이 기본이다 — [직접 붙이기]만 보인다');
    await tagBoard.evaluate(() => document.querySelector('#dTags .lt-tagline-toggle')?.click());
    await tagBoard.waitForFunction(() => !!document.querySelector('#dTags .lt-tagline-kind'), null, { timeout: 8000 });
    // 펼친 입력 줄이 실제로 보이는지 단정한다(숨김 클래스를 쓰면 검사기 겹침만으로는 못 잡는다 — 실측에서 잡았던 결함).
    const tagInputSeen = await tagBoard.evaluate(() => ['.lt-tagline-kind', '.lt-tagline-value', '.lt-tagline-add'].map((s) => {
      const el = document.querySelector(`#dTags ${s}`);
      if (!el) return false;
      const b = el.getBoundingClientRect();
      return b.width > 0 && b.height > 0 && getComputedStyle(el).visibility === 'visible' && getComputedStyle(el).display !== 'none';
    }));
    assert.deepStrictEqual(tagInputSeen, [true, true, true], '펼친 꼬리표 입력 줄(갈래·내용·붙이기)이 상세 판에 보여야 한다');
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
    assert.equal(await tagBoard.evaluate(() => document.getElementById('app').scrollLeft), 0, '꼬리표 줄로 스크롤해도 보드 판이 가로로 밀리지 않는다');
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
    await take(page6, '꼬리표 줄이 열린 상세');
    // #627 PR B: 꼬리표 정리 화면 — 목록·개수와 '제목에서 꼬리표 한 번에 제안받기'가 그려진 자리를 잰다.
    await clickToolbarTreeChoice(page6);
    await page6.waitForTimeout(400);
    await page6.evaluate(() => document.querySelector('[data-tree-action="tags"]')?.click());
    await page6.waitForFunction(() => !!document.getElementById('tag-panel')?.open, null, { timeout: 8000 });
    await page6.waitForTimeout(300);
    await page6.evaluate(() => document.getElementById('tag-suggest-open')?.click());
    await page6.waitForTimeout(400);
    await take(page6, '꼬리표 정리 화면');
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
      const ctxNotice = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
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
    assert.equal(mapAfterConc.view, 'tag', '그래프의 [묶음]으로 지도가 꼬리표 묶음 보기로 열린다');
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

    if (auditSelected('map')) {
    // #627 PR3: 그래프 보기 — 지금은 주소(#my/graph)로만 열리는 화면이라 호스트가 LT41을 직접 넘긴다
    // (share-host와 같은 틀, 실제 트리 = 셸이 넘기는 순간들과 같은 모양). 허브 이름 상자 겹침 0·
    // 가로 넘침 0·고리 썸네일 동그라미 보임을 수치로 단정한다.
    const ctx7 = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    await ctx7.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
    await ctx7.route('**://i.ytimg.com/**', THUMB);
    await ctx7.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    // #627 3단계 '다른 팬 보기' 가짜 응답: 무대 허브 꼬리표는 5건(AI 명예회원 1건), 그 외 꼬리표는 빈 응답 —
    // 3개 미리보기·'더 보기'·빈 상태 문구를 한 상태에서 단정한다. (playwright는 나중에 등장한 경로가 먼저 맞는다.)
    const fansFixture = [
      { shareId: 'fan1', link: '/t/fan1', treeTitle: '시험 사용자의 기억 나무', title: '데뷔쇼 직관 기록', url: 'https://www.youtube.com/watch?v=aaa11111111', thumbnail: 'https://i.ytimg.com/vi/aaa11111111/hqdefault.jpg', date: '2026-01-10', aiTester: false },
      { shareId: 'fan2', link: '/t/fan2', treeTitle: 'AI 명예회원 나무', title: '데뷔쇼 다시 보기', url: '', thumbnail: '', date: '2026-01-20', aiTester: true },
      { shareId: 'fan3', link: '/t/fan3', treeTitle: '은지의 앨범', title: '데뷔쇼 엔딩 멘트', url: 'https://www.youtube.com/watch?v=bbb22222222', thumbnail: 'https://i.ytimg.com/vi/bbb22222222/hqdefault.jpg', date: '2026-01-12', aiTester: false },
      { shareId: 'fan4', link: '/t/fan4', treeTitle: '민의 사담', title: '데뷔쇼 리허설 후기', url: '', thumbnail: '', date: '2026-01-11', aiTester: false },
      { shareId: 'fan5', link: '/t/fan5', treeTitle: '서현의 순간', title: '데뷔쇼 첫 소환', url: '', thumbnail: '', date: '2026-01-09', aiTester: false }
    ];
    await ctx7.route('**/api/public/tag-moments**', (r) => {
      const tag = new URL(r.request().url()).searchParams.get('tag') || '';
      r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ tag, items: tag.startsWith('무대:') ? fansFixture : [] }) });
    });
    const page7 = await ctx7.newPage();
    await page7.goto(`${base}/graph-host.html`, { waitUntil: 'domcontentloaded' });
    const graphFrame = await frameOf(page7, /track60-graph/);
    assert.ok(graphFrame, '그래프 프레임이 열린다');
    await page7.waitForTimeout(700);
    // 2026-11-16 대표 결정: 그래프 머리줄에도 지도와 같은 모양의 보기 고르기가 있고 그래프가 눌린 상태다.
    const graphSwitch = await graphFrame.evaluate(() => {
      const b = [...document.querySelectorAll('.g-view-switch .pill')];
      return {
        n: b.length,
        labels: b.map((x) => x.textContent.trim()),
        pressed: b.map((x) => x.getAttribute('aria-pressed')),
        overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)
      };
    }).catch(() => null);
    assert.ok(graphSwitch, '그래프 머리줄 보기 고르기를 잰다');
    assert.deepEqual(graphSwitch.labels, ['이어진 길', '묶음', '시간 순'], `보기 고르기 세 단추(실제 ${JSON.stringify(graphSwitch.labels)})`);
    assert.deepEqual(graphSwitch.pressed, ['false', 'false', 'true'], '현재 보기(그래프)만 aria-pressed=true');
    assert.equal(graphSwitch.overflow, 0, `그래프 머리줄에서 가로 넘침 0(실제 ${graphSwitch.overflow})`);
    await take(page7, '그래프 보기');
    const graphCheck = await page7.evaluate(() => {
      const f = [...document.querySelectorAll('iframe')].at(-1);
      const doc = f.contentDocument;
      const names = [...doc.querySelectorAll('.g-hubname')];
      const boxes = names.map((x) => x.getBoundingClientRect());
      let hubPairs = 0;
      const pairTexts = [];
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) {
          hubPairs++;
          pairTexts.push(names[i].textContent + '×' + names[j].textContent + ' @' + Math.round(a.left) + ',' + Math.round(a.top));
        }
      }
      return {
        hubPairs,
        pairTexts,
        hubs: names.length,
        thumbs: doc.querySelectorAll('#gsvg image').length,
        stacks: [...doc.querySelectorAll('.g-stackcount')].map((x) => x.textContent),
        overflow: Math.max(0, doc.documentElement.scrollWidth - doc.documentElement.clientWidth),
        badge: doc.getElementById('gBadge')?.textContent || '',
        // CTO 지적(#714 후속): 이름 상자가 빈 곳만 피하는지로는 부족하다 — 아래 세 가지를 잰다.
        narrow: doc.documentElement.clientWidth < 700,
        hubDots: [...doc.querySelectorAll('.g-hubdot')].map((c) => {
          const r = c.getBoundingClientRect();
          return { key: c.parentElement?.getAttribute('data-hub-key'), cr: Number(c.parentElement?.getAttribute('data-cr') || 0), x: r.left + r.width / 2, y: r.top + r.height / 2 };
        }),
        nameBoxes: [...doc.querySelectorAll('.g-hubname')].filter((x) => !x.classList.contains('g-hubsub') && x.getBoundingClientRect().width > 0).map((x) => {
          const r = x.getBoundingClientRect();
          return { key: x.parentElement?.getAttribute('data-hub-key'), cx: r.left + r.width / 2, cy: r.top + r.height / 2, h: r.height, t: x.textContent };
        }),
        rings: [...doc.querySelectorAll('.g-ring')].map((c) => { const r = c.getBoundingClientRect(); return { key: c.getAttribute('data-key'), x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 }; }),
        counts: [...doc.querySelectorAll('.g-stackcount')].map((x) => {
          const box = x.getBoundingClientRect();
          const dot = x.parentElement?.querySelector('circle');
          const dr = dot ? dot.getBoundingClientRect() : null;
          return { t: x.textContent, x: box.left + box.width / 2, y: box.top + box.height / 2, h: box.height, dotX: dr ? dr.left + dr.width / 2 : null, dotY: dr ? dr.top + dr.height / 2 : null, dotR: dr ? dr.width / 2 : null };
        })
      };
    });
    // ① 각 허브 이름의 중심은 자기 고리 중심에서 (고리 반지름 + 이름 높이 + 여유) 안에 있다(좁은 화면).
    if (graphCheck.narrow) {
      const tooFar = graphCheck.nameBoxes.map((n) => {
        const dot = graphCheck.hubDots.find((d) => d.key === n.key);
        if (!dot) return n.t + ' ← 자기 고리를 못 찾음';
        const dist = Math.hypot(n.cx - dot.x, n.cy - dot.y);
        const limit = dot.cr + n.h + 12;
        return dist <= limit ? null : `${n.t} 거리 ${Math.round(dist)} > ${Math.round(limit)}`;
      }).filter(Boolean);
      assert.deepEqual(tooFar, [], `390 허브 이름은 자기 고리 바로 아래에 있어야 한다: ${JSON.stringify(tooFar)}`);
      // ③ 좁은 화면에서는 허브 이름을 숨기지 않는다.
      const hidden = graphCheck.hubDots.length - graphCheck.nameBoxes.length;
      assert.equal(hidden, 0, `390에서 숨겨진 허브 이름 0(실제 ${hidden}개 숨김)`);
    }
    // ② 고리끼리 겹침 0(원-원 거리, 2px 여유).
    const ringPairs = [];
    for (let i = 0; i < graphCheck.rings.length; i++) for (let j = i + 1; j < graphCheck.rings.length; j++) {
      const a = graphCheck.rings[i], b = graphCheck.rings[j];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (dist < a.r + b.r - 2) ringPairs.push(`${a.key}×${b.key} @거리${Math.round(dist)} < r${Math.round(a.r)}+${Math.round(b.r)}`);
    }
    assert.deepEqual(ringPairs, [], `고리끼리 겹침 0: ${JSON.stringify(ringPairs)}`);
    // '×N' 개수 표시는 점과 원 거리로 판정한다(상자 겹침이 아니라) — 점 표면에서 떨어져 있어야 한다.
    const countTouch = graphCheck.counts.map((c) => {
      if (c.dotX == null) return null;
      const dist = Math.hypot(c.x - c.dotX, c.y - c.dotY);
      return dist >= c.dotR + c.h / 2 + 1 ? null : `${c.t} 점 표면에서 ${Math.round(dist - c.dotR)}px`;
    }).filter(Boolean);
    assert.deepEqual(countTouch, [], `무더기 개수(×N)가 점에 닿지 않게 떨어져 있다: ${JSON.stringify(countTouch)}`);
    assert.equal(graphCheck.hubPairs, 0, `허브 이름 상자 겹침 0(실제 ${graphCheck.hubPairs}: ${JSON.stringify(graphCheck.pairTexts)})`);
    assert.equal(graphCheck.overflow, 0, `그래프 보기 가로 넘침 0(실제 ${graphCheck.overflow})`);
    assert.ok(graphCheck.hubs >= 4, `허브가 그려진다(실제 ${graphCheck.hubs})`);
    assert.ok(graphCheck.thumbs >= 3, `고리 썸네일 동그라미가 보인다(실제 ${graphCheck.thumbs})`);
    assert.ok(graphCheck.stacks.length >= 1, `같은 영상·같은 무대 무더기 개수가 표시된다(실제 ${JSON.stringify(graphCheck.stacks)})`);
    assert.match(graphCheck.badge, /순간 17/, '표시에 순간 수가 있다');
    // CTO 지적(#713 후속): 검사기가 이름 상자끼리만 재었다 — 이름↔허브 점·이름↔'처음/지금'·'×N'↔점도 0이어야 한다.
    const graphTouch = await page7.evaluate(() => {
      const f = [...document.querySelectorAll('iframe')].at(-1);
      const doc = f.contentDocument;
      const rect = (x) => x.getBoundingClientRect().toJSON();
      const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      const out = { nameOnDot: [], nameOnMark: [], countOnDot: [] };
      const dots = [...doc.querySelectorAll('.g-hubdot')].map((c) => ({ key: c.parentElement.getAttribute('data-hub-key'), r: rect(c) }));
      const marks = [...doc.querySelectorAll('.g-mark')].map((x) => ({ r: rect(x) }));
      for (const name of [...doc.querySelectorAll('.g-hubname')]) {
        const nr = rect(name);
        const key = name.parentElement?.getAttribute('data-hub-key');
        const own = dots.find((d) => d.key === key);
        if (own && hit(nr, own.r)) out.nameOnDot.push(name.textContent + ' ← 자기 점 @' + Math.round(nr.left) + ',' + Math.round(nr.top) + ' w' + Math.round(nr.width) + ' | dot @' + Math.round(own.r.left) + ',' + Math.round(own.r.top) + ' w' + Math.round(own.r.width) + ' h' + Math.round(own.r.height));
        for (const mk of marks) if (hit(nr, mk.r)) out.nameOnMark.push(name.textContent + ' ← 처음/지금');
      }
      for (const count of [...doc.querySelectorAll('.g-stackcount')]) {
        const cr = rect(count);
        const dot = count.parentElement?.querySelector('circle');
        if (dot && hit(cr, rect(dot))) out.countOnDot.push(count.textContent + ' ← 점');
      }
      return out;
    });
    assert.deepEqual(graphTouch.nameOnDot, [], `허브 이름이 자기 점 위에 겹친다: ${JSON.stringify(graphTouch.nameOnDot)}`);
    assert.deepEqual(graphTouch.nameOnMark, [], `허브 이름이 '처음/지금' 표시와 겹친다: ${JSON.stringify(graphTouch.nameOnMark)}`);
    assert.deepEqual(graphTouch.countOnDot, [], `무더기 개수(×N)가 점 위에 겹친다: ${JSON.stringify(graphTouch.countOnDot)}`);
    assert.match(graphCheck.badge, /순간 17/, '표시에 순간 수가 있다');
    // #627 3단계: 허브 상세의 '같은 노래를 담은 다른 팬' 칸 — 가짜 응답(무대=5건·AI 1건, 그 외=빈 응답)으로
    // 3개 미리보기·AI 명예회원 표시·'더 보기'·빈 상태 문구·판 안 배치(겹침·넘침 0)를 단정한다.
    const fansCheck = await page7.evaluate(async () => {
      const f = [...document.querySelectorAll('iframe')].at(-1);
      const doc = f.contentDocument;
      const hub = [...doc.querySelectorAll('#gsvg g[role="button"]')].find((g) => (g.getAttribute('aria-label') || '').startsWith('무대'));
      hub?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await new Promise((res) => setTimeout(res, 700));
      const box = doc.querySelector('.d-fans');
      const cardR = doc.getElementById('detailCard').getBoundingClientRect();
      const rows = box ? [...box.children].filter((x) => x.querySelector?.('.d-fans-row')) : [];
      const rowRects = rows.map((x) => x.getBoundingClientRect());
      let rowPairs = 0;
      for (let i = 0; i < rowRects.length; i++) for (let j = i + 1; j < rowRects.length; j++) {
        const a = rowRects[i], b = rowRects[j];
        if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) rowPairs++;
      }
      const outside = rows.filter((x) => { const r = x.getBoundingClientRect(); return r.width === 0 || r.left < cardR.left - 1 || r.right > cardR.right + 1; }).length;
      return {
        head: doc.querySelector('.d-fanshead')?.textContent || '',
        rows: rows.length,
        rowPairs,
        outside,
        aiBadge: doc.querySelector('.d-fans-ai')?.textContent || '',
        aiOnRow: rows[1]?.querySelector('.d-fans-ai')?.textContent || '',
        links: rows.map((x) => x.querySelector('a')?.getAttribute('href') || ''),
        more: doc.querySelector('.d-fans-more')?.textContent || '',
        thumbs: rows.filter((x) => x.querySelector('.d-fans-thumb')).length
      };
    });
    assert.match(fansCheck.head, /같은 무대를 본 다른 팬/, `칸 제목은 소스 상수(실제 "${fansCheck.head}")`);
    assert.equal(fansCheck.rows, 3, `처음엔 3개만 보인다(실제 ${fansCheck.rows})`);
    assert.equal(fansCheck.rowPairs, 0, `다른 팬 줄끼리 겹침 0(실제 ${fansCheck.rowPairs})`);
    assert.equal(fansCheck.outside, 0, `다른 팬 줄이 상세 판 안에 있다(벗어난 줄 ${fansCheck.outside})`);
    assert.equal(fansCheck.aiBadge, 'AI 명예회원', 'AI 명예회원 표시가 있다');
    assert.equal(fansCheck.aiOnRow, 'AI 명예회원', 'AI 표시는 aiTester 줄(fixture 2번째)에 붙는다');
    assert.ok(fansCheck.links.every((l) => l.startsWith('/t/')), `줄이 공개 트리 링크(/t/…)다: ${JSON.stringify(fansCheck.links)}`);
    assert.ok(fansCheck.thumbs >= 1, '썸네일 줄이 있다(썸네일 없는 줄은 자리를 비우지 않는다)');
    assert.match(fansCheck.more, /더 보기/, "나머지는 '더 보기'로");
    const afterMore = await page7.evaluate(async () => {
      const f = [...document.querySelectorAll('iframe')].at(-1);
      const doc = f.contentDocument;
      doc.querySelector('.d-fans-more')?.click();
      await new Promise((res) => setTimeout(res, 250));
      return [...doc.querySelectorAll('.d-fans > li')].filter((x) => x.querySelector('.d-fans-row')).length;
    });
    assert.equal(afterMore, 5, `'더 보기'로 나머지가 보인다(실제 ${afterMore})`);
    const emptyCheck = await page7.evaluate(async () => {
      const f = [...document.querySelectorAll('iframe')].at(-1);
      const doc = f.contentDocument;
      const hub = [...doc.querySelectorAll('#gsvg g[role="button"]')].find((g) => (g.getAttribute('aria-label') || '').startsWith('노래'));
      hub?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await new Promise((res) => setTimeout(res, 700));
      return {
        empty: doc.querySelector('.d-fans-empty')?.textContent || '',
        head: doc.querySelector('.d-fanshead')?.textContent || '',
        overflow: Math.max(0, doc.documentElement.scrollWidth - doc.documentElement.clientWidth)
      };
    });
    assert.equal(emptyCheck.head, '같은 노래를 담은 다른 팬', '노래 허브의 칸 제목(소스 상수)');
    assert.equal(emptyCheck.empty, '아직 같은 노래를 담은 다른 팬이 없어요', `빈 상태 문구(실제 "${emptyCheck.empty}")`);
    assert.equal(emptyCheck.overflow, 0, `다른 팬 칸이 있어도 가로 넘침 0(실제 ${emptyCheck.overflow})`);
    await ctx7.close();
    }

    if (auditSelected('map', 'shell')) {
    // 주소로 열리는지(#my/graph) — 셸이 그래프 보기를 화면 파일로 띄우는지 단정한다(메뉴 단추는 없다).
    const ctx8 = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    await ctx8.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
    await ctx8.route('**://i.ytimg.com/**', THUMB);
    await ctx8.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    await ctx8.route('**/api/workspace**', (r) => r.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ revision: 1, state: { version: 1, trees: [graphTree], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-15T09:00:00.000Z' })
    }));
    const page8 = await ctx8.newPage();
    await page8.goto(`${base}/v41/?account=1#my/graph`, { waitUntil: 'load' });
    const graphByHash = await frameOf(page8, /track60-graph/);
    assert.ok(graphByHash, '#my/graph 주소로 그래프 보기가 열린다(메뉴 연결 없이 주소로만)');
    // 프레임이 열렸어도 주소가 틀리면 배포가 4.0 첫 화면으로 되돌려 준다(2026-11-16 보고) — 문서 표시까지 본다.
    // 의견 #26 수정으로 트리 값이 쿼리에 붙을 수 있다 — 하위 폴더 경로 자체는 그대로다.
    assert.match(graphByHash.url(), /views\/graph\/track60-graph\.html(?:\?|$)/, '#my/graph 프레임 주소에 그래프 하위 폴더가 있다');
    assert.equal(await graphByHash.evaluate(() => document.documentElement.getAttribute('data-v41-screen')), 'graph', '#my/graph 프레임 문서가 그래프 화면이다');
    await ctx8.close();
    }

    if (auditSelected('home')) {
    // 261117 대표 결정: 글자 카드 세부 검사(존재·줄·말줄임·배치)는 1440에서 한다 — 390은 가운데가 커져
    // 위·아래 띠가 카드를 못 담아 안전망이 궤도 카드를 숨길 수 있다(소수 카드 숨김 계약은
    // '#657 후속 261117' 단언이 본다). 390에서 이 상태의 겹침 검사는 보이는 카드가 없어 자동 만족이다.
    if (width === 1440) {
    // shadowRoot 안에서 줄(감정·날짜·제목·알림)을 지키는지 — 제목이 3줄 높이 안(max-height 절단)·카드 안 배치·
    // '첫 순간' 배지와 감정 칩 겹침 0을 수치로 단정한다. 카드는 그림자 안에 있으므로 shadowRoot로
    // 스코핑한다(#730과 같은 판정). 셸이 lt41-date-style 동기화로 프레임을 다시 띄우므로 매번 전 프레임 검사.
    const ctx9 = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    await ctx9.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); localStorage.setItem('lt41.homeCards', 'mine'); } catch {} }, theme);
    await ctx9.route('**://i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="90"><rect width="120" height="90" fill="#282828"/><text x="60" y="52" font-size="18" fill="#777" text-anchor="middle">...</text></svg>' }));
    await ctx9.route('**/api/**', (r) => {
      if (/api\/workspace/.test(r.request().url())) {
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [thumbTree], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-16T00:00:00.000Z' }) });
      }
      return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' });
    });
    const page9 = await ctx9.newPage();
    await page9.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
    let homeFrame = null, cardCheck = null;
    /* 이슈 928: 셸은 부팅 때 첫 화면을 두 번 띄운다(기록 도착 전 예시 트리 → 도착 뒤 실제 트리, 두 장 교대).
       교대 창(reveal 뒤 600ms)에는 숨은 옛 장(#view-next — '다음 화면 준비' 슬롯)에 카드가 온전히 그려져 있고
       page.frames()가 그 숨은 장을 먼저 돌려준다. 내용만 보고 골랐더니 숨은 장의 rect 0(감정 0/날짜 0)을 재어
       가짜 결함을 냈다. 그래서 '지금 보이는 장'(frameElement가 hidden·inert가 아닌 장)만 고르고, 재는 사이에
       장이 바뀌면(hiddenFrame) 다시 고른다 — 단정 기준(3줄·같은 줄·겹침·넘침)은 그대로다. */
    const measureCards = () => {
      const fe = window.frameElement;
      if (!fe || fe.hidden || fe.hasAttribute('inert')) return { hiddenFrame: true, cards: 0, bad: [], overflow: 0 };
      const sh = document.getElementById('orbit').shadowRoot;
      const cards = [...sh.querySelectorAll('.card .lt-fallback-card, .recent-media .lt-fallback-card')];
      const bad = [];
      for (const card of cards) {
        const cr = card.getBoundingClientRect();
        const title = card.querySelector('.lt-fallback-title');
        if (!title) { bad.push('제목 칸이 없다'); continue; }
        const tcs = getComputedStyle(title);
        const limit = parseFloat(tcs.fontSize) * parseFloat(tcs.lineHeight) * 3 + 2;
        if (title.clientHeight > limit) bad.push(`제목이 3줄 높이를 넘는다(${title.clientHeight}px > ${Math.round(limit)}px — max-height 3줄 절단)`);
        const inside = (el) => { const r = el.getBoundingClientRect(); return r.top >= cr.top - 1 && r.bottom <= cr.bottom + 1 && r.left >= cr.left - 1 && r.right <= cr.right + 1; };
        for (const sel of ['.lt-fallback-head', '.lt-fallback-title', '.lt-fallback-notice']) {
          const el = card.querySelector(sel);
          if (el && !inside(el)) bad.push(sel + '이(가) 카드 밖으로 나온다');
        }
        const emo = card.querySelector('.lt-fallback-emotion');
        const date = card.querySelector('.lt-fallback-date');
        if (emo && date) {
          const er = emo.getBoundingClientRect(), dr = date.getBoundingClientRect();
          /* 감정 칩 박스는 패딩을 포함해 날짜 칸과 최대 4px 맞닿을 수 있다(글자 충돌 아님 — 2070 줌 실측).
             판정은 '날짜가 감정보다 한 줄 아래에서 시작하는가'(각자 다른 줄)로 한다. */
          if (!(dr.top >= er.top + parseFloat(getComputedStyle(emo).fontSize) - 1)) bad.push('감정과 날짜가 같은 줄에 붙어 있다(감정 ' + Math.round(er.top) + ' / 날짜 ' + Math.round(dr.top) + ')');
        }
        /* 4px 이하는 절대 위치 알림(하단 고정)·반올림 한계 — 시각 결함이 아니다(2070·1440 실측). */
        if (card.scrollHeight > card.clientHeight + 4) bad.push(`카드 내용이 카드 밖으로 넘친다(${card.scrollHeight - card.clientHeight}px)`);
      }
      for (const fm of [...sh.querySelectorAll('.card .firstMark')]) {
        const fb = fm.parentElement?.querySelector('.surface .lt-fallback-card');
        const emo = fb?.querySelector('.lt-fallback-emotion');
        if (!fb || !emo) continue;
        const a = fm.getBoundingClientRect(), b = emo.getBoundingClientRect();
        const ox = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
        const oy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
        if (ox * oy > 0) bad.push(`'첫 순간' 배지와 감정 칩이 겹친다(${Math.round(ox * oy)}px²)`);
      }
      return { cards: cards.length, bad, overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth) };
    };
    for (let i = 0; i < 80 && !cardCheck; i++) {
      for (const fr of page9.frames()) {
        if (fr === page9.mainFrame()) continue;
        const shown = await fr.evaluate(() => {
          const fe = window.frameElement;
          if (!fe || fe.hidden || fe.hasAttribute('inert')) return false;
          return !!document.getElementById('orbit')?.shadowRoot?.querySelector('.card .lt-fallback-title');
        }).catch(() => false);
        if (!shown) continue;
        homeFrame = fr;
        cardCheck = await fr.evaluate(measureCards).catch(() => null);
        if (cardCheck && !cardCheck.hiddenFrame) break;
        cardCheck = null; homeFrame = null;
      }
      if (!cardCheck) await page9.waitForTimeout(300);
    }
    assert.ok(homeFrame && cardCheck, '첫 화면 글자 카드가 그려진다(내려간 영상 → 글 카드, 보이는 장)');
    assert.ok(cardCheck.cards >= 1, `첫 화면 글자 카드 수(실제 ${cardCheck.cards})`);
    assert.deepEqual(cardCheck.bad, [], `첫 화면 글자 카드 줄·말줄임·배치: ${JSON.stringify(cardCheck.bad)}`);
    assert.equal(cardCheck.overflow, 0, `첫 화면 가로 넘침 0(실제 ${cardCheck.overflow})`);
    await take(page9, '첫 화면 글자 카드');
    await ctx9.close();
    }
    } // width 1440 — 390 리본은 별도 겹침 시험이 담당한다
}
