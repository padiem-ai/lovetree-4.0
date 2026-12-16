// #2323·#2324: 긴 자동 제목 자르기, 직접 쓴 긴 제목 안내 위치, 저장 뒤 다듬기 입구.
// LT_QUICK_TITLE_2323_REQUIRE=1일 때 브라우저 실측을 실행한다(건너뜀=실패 — CI 화면 잡 규칙과 같다).
import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {serve} from './helpers/screen-audit.mjs';
import {openShellState} from './helpers/shell-states.mjs';

const REQUIRE = process.env.LT_QUICK_TITLE_2323_REQUIRE === '1';
const LONG_TITLE = '아주아주아주 길어서 팔십 자를 훌쩍 넘기는 영상 제목입니다 이 제목은 여든 자를 넘어도 저장되어야 합니다 꼭요 정말로요 반드시 그렇게 되어야 합니다';
assert.ok(LONG_TITLE.length > 80, '시험 제목이 80자를 넘어야 한다');

test('#2323 긴 자동 제목이 잘려 저장되고 직접 쓴 긴 제목 안내는 제목 칸 바로 아래에 붙는다', {
  skip: !REQUIRE ? '화면 전용 검사로 따로 실행합니다.' : false,
  timeout: 240000
}, async () => {
  const server = await serve({});
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless: true});
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) for (const theme of ['night', 'garden']) {
      const {ctx, page} = await openShellState(browser, base, {kind: 'member', screen: 'shelf', width, height, theme});
      try {
        const errors = [];
        page.on('pageerror', e => errors.push(e.message.slice(0, 120)));
        // 영상 제목 응답을 긴 제목으로 흉내 낸다(fetchVideoMetadata·oEmbed 류).
        await ctx.route('**/*', route => {
          const url = new URL(route.request().url());
          if (/oembed|video-title|metadata/i.test(url.pathname + url.search)) return route.fulfill({json: {title: LONG_TITLE}});
          return route.continue();
        });
        await page.getByRole('button', {name: /순간 추가/}).first().click({force: true});
        await page.waitForTimeout(1200);
        await page.locator('#quick-url').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
        await page.waitForTimeout(2000);
        const scoutBtn = page.locator('#quick-scout');
        const hasScout = await scoutBtn.count();
        console.log('SCOUT w=' + width + ' theme=' + theme + ' hasScout=' + hasScout);
        if (hasScout) {
          await scoutBtn.evaluate(el => el.click()); // #2788 후속: 확인 창 입구는 숨겼다
          await page.waitForTimeout(3000);
          const autoTitle = await page.locator('#scout-title-input').inputValue().catch(() => '');
          console.log('AUTO_TITLE w=' + width + ' theme=' + theme + ' len=' + autoTitle.length + ' ' + JSON.stringify(autoTitle.slice(0, 90)));
          assert.ok(autoTitle.length <= 80, width + 'px ' + theme + ': 자동 제목 ' + autoTitle.length + '자는 80자 이하여야 한다');
          assert.ok(autoTitle.endsWith('…'), width + 'px ' + theme + ': 긴 자동 제목은 …로 끝나야 한다');
          // 직접 81자로 바꾸면 막히고 안내가 제목 칸 바로 아래에 붙는다 (maxlength 우회해 값을 직접 넣는다)
          await page.locator('#scout-title-input').evaluate(el => { el.value = '가'.repeat(81); el.dispatchEvent(new Event('input', {bubbles: true})); });
          await page.locator('#scout-save').click({force: true});
          await page.waitForTimeout(1200);
          const errInfo = await page.evaluate(() => {
            const inp = document.querySelector('#scout-title-input');
            const err = document.querySelector('#scout-title-error');
            const ir = inp ? inp.getBoundingClientRect() : null;
            const er = err ? err.getBoundingClientRect() : null;
            return {input: ir ? [Math.round(ir.x), Math.round(ir.y), Math.round(ir.width), Math.round(ir.height)] : null, err: er ? [Math.round(er.x), Math.round(er.y), Math.round(er.width), Math.round(er.height)] : null, errText: err ? err.textContent : '', errHidden: err ? err.hidden : null, gap: ir && er ? Math.round(er.y - ir.bottom) : null};
          });
          console.log('TITLE_ERR w=' + width + ' theme=' + theme + ' ' + JSON.stringify(errInfo));
          assert.equal(errInfo.errHidden, false, width + 'px ' + theme + ': 제목 안내가 보여야 한다');
          assert.ok(errInfo.gap !== null && errInfo.gap >= 0 && errInfo.gap < 60, width + 'px ' + theme + ': 안내가 제목 칸 바로 아래(거리 ' + errInfo.gap + 'px)여야 한다');
          // 80자로 줄이면 저장되고 다듬기 입구가 보인다
          await page.locator('#scout-title-input').fill('가'.repeat(80));
          await page.locator('#scout-save').click({force: true});
          await page.waitForTimeout(3500);
          const saved = await page.evaluate(() => {
            const box = sel => { const e = document.querySelector(sel); if (!e) return sel + '=없음'; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return sel + ' ' + Math.round(r.x) + ',' + Math.round(r.y) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' hidden=' + e.hidden + ' disp=' + cs.display + ' vis=' + cs.visibility + ' op=' + cs.opacity; };
            return [box('#quick-saved'), box('#quick-saved-refine')].join(' | ');
          });
          console.log('SAVED w=' + width + ' theme=' + theme + ' ' + saved);
          assert.ok(/hidden=false/.test(saved), width + 'px ' + theme + ': 저장 뒤 안내판이 보여야 한다 ' + saved);
          await page.screenshot({path: 'G:/padiem/work/lt-quick-save/qa/story-' + width + '-' + theme + '.png'}).catch(() => {});
        }
        assert.deepEqual(errors.filter(e2 => !/localStorage/.test(e2)), []);
      } finally { await ctx.close(); }
    }
  } finally {
    await browser.close();
    await new Promise(r => server.close(r));
  }
});
