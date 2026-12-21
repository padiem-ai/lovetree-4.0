import assert from 'node:assert/strict';
import { COMMUNITY_CARDS, MINE_POSTS, THUMB, clickToolbarTreeChoice, firstTree, fiveMomentTree, graphTree, join, lowerToast, raiseToast, readyFrame, screenAuditCapture, test, thumbTree, tree } from './screen-audit-fixtures.mjs';
// #657 17 상태 화면 검사 — 화면별 단계(시험 본문에서 그대로 옮김, 단정·기다리는 값·기준값 불변).
export async function audit657Home({ page, context, take, base, width, height, theme, rows, browser, frameOf, auditSelected }) {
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
}

// #657 17 상태 화면 검사 — 화면별 단계(시험 본문에서 그대로 옮김, 단정·기다리는 값·기준값 불변).
export async function audit657HomeCards({ page, context, take, base, width, height, theme, rows, browser, frameOf, auditSelected }) {
    if (auditSelected('home')) {
    // 261117 대표 결정: 글자 카드 세부 검사(존재·줄·말줄임·배치)는 1440에서 한다 — 390은 가운데가 커져
    // 위·아래 띠가 카드를 못 담아 안전망이 궤도 카드를 숨길 수 있다(소수 카드 숨김 계약은
    // '#657 후속 261117' 단언이 본다). 390에서 이 상태의 겹침 검사는 보이는 카드가 없어 자동 만족이다.
    if (width === 1440) {
    // shadowRoot 안에서 줄(감정·날짜·제목·알림)을 지키는지 — 제목이 3줄 높이 안(max-height 절단)·카드 안 배치·
    // '첫 순간' 배지와 감정 칩 겹침 0을 수치로 단정한다. 카드는 그림자 안에 있으므로 shadowRoot로
    // 스코핑한다(#730과 같은 판정). 셸이 lt41-date-style 동기화로 프레임을 다시 띄우므로 매번 전 프레임 검사.
    const ctx9 = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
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
