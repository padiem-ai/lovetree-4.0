// #2323: 쉬운 추가로 담을 때 긴 자동 제목 자르기. 직접 쓴 긴 제목 안내는 옛 확인 창과 함께 지웠고,
// 저장 뒤 다듬기 입구는 서버 저장이 있어야 보여 v41-quick-add-flow 시험이 맡는다.
// LT_QUICK_TITLE_2323_REQUIRE=1일 때 브라우저 실측을 실행한다(건너뜀=실패 — CI 화면 잡 규칙과 같다).
import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {serve} from './helpers/screen-audit.mjs';
import {openShellState} from './helpers/shell-states.mjs';

const REQUIRE = process.env.LT_QUICK_TITLE_2323_REQUIRE === '1';
const LONG_TITLE = '아주아주아주 길어서 팔십 자를 훌쩍 넘기는 영상 제목입니다 이 제목은 여든 자를 넘어도 저장되어야 합니다 꼭요 정말로요 반드시 그렇게 되어야 합니다';
assert.ok(LONG_TITLE.length > 80, '시험 제목이 80자를 넘어야 한다');

test('#2323 쉬운 추가: 긴 자동 제목은 80자 이하로 잘려 담긴다', {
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
        await page.locator('#quick-url').fill('https://www.youtube.com/watch?v=Lt2323Title');
        await page.waitForTimeout(2000);
        await page.waitForFunction(() => !document.getElementById('quick-submit')?.disabled, null, {timeout: 15000});
        await page.locator('#quick-submit').click();
        const saved = await page.waitForFunction(() => {
          const moment = (window.LT41?.trees || []).flatMap(tree => tree.moments || []).find(m => /Lt2323Title/.test(m.url || ''));
          return moment && moment.title && !/^(영상|YouTube)/.test(moment.title) ? moment.title : null;
        }, null, {timeout: 20000}).then(handle => handle.jsonValue());
        assert.ok(saved.length <= 80, width + 'px ' + theme + ': 자동 제목 ' + saved.length + '자는 80자 이하여야 한다');
        assert.ok(saved.endsWith('…'), width + 'px ' + theme + ': 긴 자동 제목은 …로 끝나야 한다: ' + saved);
        assert.deepEqual(errors.filter(e2 => !/localStorage/.test(e2)), []);
      } finally { await ctx.close(); }
    }
  } finally {
    await browser.close();
    await new Promise(r => server.close(r));
  }
});
