import assert from 'node:assert/strict';
import { COMMUNITY_CARDS, MINE_POSTS, THUMB, clickToolbarTreeChoice, firstTree, fiveMomentTree, graphTree, join, lowerToast, raiseToast, readyFrame, screenAuditCapture, test, thumbTree, tree } from './screen-audit-fixtures.mjs';
// #657 17 상태 화면 검사 — 화면별 단계(시험 본문에서 그대로 옮김, 단정·기다리는 값·기준값 불변).
export async function audit657Shelf({ page, context, take, base, width, height, theme, rows, browser, frameOf, auditSelected }) {
    if (auditSelected('home', 'shell', 'explore/settings', 'shelf')) {
    // 둘러보기 → 의견 보내기 창 — 새로 뜬 셸에서(지도 잔상 상태에 좌우되지 않게)
    const ctx4 = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    // #2174: 처음 온 손님에게는 새 소식 카드를 띄우지 않는다 — 이 상태는 카드·링크 줄·＋ 단추가 함께 뜨는 자리를 재야 하므로 다시 온 손님으로 연다.
    await ctx4.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); localStorage.setItem('lt41.homeFirstGuide.261205', '1'); } catch {} }, theme);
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
    // #784: 반응 단추는 격자 카드에 없다. #1443 3단계: 카드는 옛 미리보기 창 대신 방문하기로 들어가고,
    // ♡·즐겨찾기·댓글은 방문 화면 '댓글·반응' 창에 있다(같은 부품·같은 규칙).
    const visitTree = { id: COMMUNITY_CARDS[0].shareId, title: COMMUNITY_CARDS[0].title, subject: COMMUNITY_CARDS[0].subject, openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: '2026-11-15T09:00:00.000Z', updatedAt: '2026-11-15T09:00:00.000Z',
      moments: [{ id: 'v657-1', parentId: null, title: '첫 순간', note: '', emotion: '설렘', date: '2026-11-15', relation: '', url: '', links: [], createdAt: '2026-11-15T09:00:00.000Z' }] };
    await ctx4.route('**/api/public/visits/*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, visit: { shareId: visitTree.id, view: 'book', entryMomentId: 'v657-1', prefs: {} }, tree: visitTree, shelf: [] }) }));
    await ctx4.route('**/api/community/shares/*/stats', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, stats: COMMUNITY_CARDS[0].stats }) }));
    await page4.locator('.community-card').first().click();
    await page4.waitForFunction(() => location.hash.startsWith('#visit/') && window.LT41?.visitReadOnly === true, null, { timeout: 15000 });
    await page4.locator('#lt-visitor-social').click();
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
    assert.equal(reactions.previewOpen, true, '방문 화면에서 댓글·반응 창이 열린다');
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
    // 즐겨찾기는 ⋯ 안 맨 위다(11-27 결정 7) — ⋯를 연 채 누른다.
    await page4.evaluate(() => { const more = document.querySelector('#community-preview .community-more-menu'); if (more) more.open = true; document.querySelector('#community-preview [data-community-action="favorite"]')?.click(); });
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
    // #1443 3단계: 방문 화면 검사를 마치면 둘러보기로 돌아간다 — 아래 의견 창·새 소식 검사는 방문 밖 화면에서 한다(방문 중 쓰기는 막힌다).
    await page4.keyboard.press('Escape');
    for (let step = 0; step < 4 && !/^#explore/.test(await page4.evaluate(() => location.hash)); step += 1) { await page4.goBack(); await page4.waitForTimeout(300); }
    await page4.waitForFunction(() => /^#explore/.test(location.hash) && window.LT41?.visitReadOnly !== true, null, { timeout: 8000 });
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
    await page4.evaluate(() => { const p = document.querySelector('#updates-panel .updates-surface'); if (p) p.scrollTop = p.scrollHeight; });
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
}
