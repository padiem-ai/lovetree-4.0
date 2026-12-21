import assert from 'node:assert/strict';
import { COMMUNITY_CARDS, MINE_POSTS, THUMB, clickToolbarTreeChoice, firstTree, fiveMomentTree, graphTree, join, lowerToast, raiseToast, readyFrame, screenAuditCapture, test, thumbTree, tree } from './screen-audit-fixtures.mjs';
// #657 17 상태 화면 검사 — 화면별 단계(시험 본문에서 그대로 옮김, 단정·기다리는 값·기준값 불변).
export async function audit657Book({ page, context, take, base, width, height, theme, rows, browser, frameOf, auditSelected }) {
    if (auditSelected('book')) {
    // 책(공유 링크) — 첫 장부터 마지막 장까지 넘기며 매 장 검사
    const ctx2 = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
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
    // #2131: 공개 책 첫 장의 갈림길은 한 줄로 읽히고 단추와 무대 경계에서 잘리지 않는다.
    const branchTab = await book.evaluate(() => {
      const tab = document.getElementById('branchTab');
      if (!tab || tab.hidden) return null;
      const stage = document.querySelector('.stage');
      const tr = tab.getBoundingClientRect(), sr = stage.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(tab);
      const parts = [...range.getClientRects()].filter(rect => rect.width > 0 && rect.height > 0);
      const oneLine = parts.length > 0 && Math.max(...parts.map(rect => rect.top)) < Math.min(...parts.map(rect => rect.bottom));
      const fitsButton = parts.every(rect => rect.left >= tr.left && rect.right <= tr.right
        && rect.top >= tr.top && rect.bottom <= tr.bottom);
      return {
        font: parseFloat(getComputedStyle(tab).fontSize), text: tab.textContent.trim(), title: tab.title,
        inStage: tr.left >= sr.left && tr.right <= sr.right, oneLine, fitsButton
      };
    });
    assert.ok(branchTab, '첫 장에 갈림길 단추가 보인다');
    assert.match(branchTab.text, /^(?:⑂\s*)?이어지는 길 \d+개 보기$/u, '공유 책의 갈림길 이름: ' + branchTab.text);
    assert.ok(branchTab.font >= 14, '갈림길 단추 글자는 14px 이상이다: ' + branchTab.font);
    assert.ok(branchTab.oneLine, '갈림길 단추의 이름과 아이콘은 한 줄이다: ' + branchTab.text);
    assert.ok(branchTab.inStage && branchTab.fitsButton, '갈림길 단추와 글자는 잘리지 않는다: ' + JSON.stringify(branchTab));
    assert.ok(branchTab.title.includes('에서 갈라진 길'), '긴 제목은 도움말에 있다: ' + branchTab.title);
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
}
