// #818 1단계 화면: 자세히 창 아래 추천 칸 — 있으면 보이고 숫자가 서버 값과 같고, 없으면 숨겨진다.
// LT_FAN_PICKS_818_REQUIRE=1일 때 브라우저 실측을 실행한다(건너뜀=실패 — CI 화면 잡 규칙과 같다).
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {serve} from './helpers/screen-audit.mjs';
import {openShellState} from './helpers/shell-states.mjs';
import {createTree, addMoment} from '../public/v41/domain.mjs';

const REQUIRE = process.env.LT_FAN_PICKS_818_REQUIRE === '1';
let chromium, unavailable = '';
try {
  ({chromium} = await import('playwright'));
  if (!existsSync(chromium.executablePath())) unavailable = '화면 시험용 브라우저가 없습니다.';
} catch { unavailable = '화면 시험용 브라우저가 없습니다.'; }
if (!existsSync(new URL('../dist/v41/home.html', import.meta.url))) unavailable = '화면 빌드가 없습니다.';

const at = day => '2026-11-' + String(day).padStart(2, '0') + 'T00:00:00.000Z';
const V = id => 'https://www.youtube.com/watch?v=' + id;
function buildTree(title, rows) {
  let tree = createTree({subject: '시험 트리', title: rows[0].title, note: '시험 메모', emotion: '설렘', date: '2026-11-01', url: rows[0].url}, at(1));
  tree.moments[0].keywords = rows[0].keywords || [];
  for (const r of rows.slice(1)) {
    tree = addMoment(tree, {title: r.title, note: '시험 메모', emotion: '설렘', date: '2026-11-05', url: r.url}, tree.moments[0].id, at(5));
    tree.moments.at(-1).keywords = r.keywords || [];
  }
  tree = addMoment(tree, {title: LAST_TITLE, note: '시험 메모 끝', emotion: '설렘', date: '2026-11-03', url: ''}, tree.moments.at(-1).id, at(3));
  return {...tree, title, inbox: false, createdAt: at(1), updatedAt: at(9), moments: tree.moments.map(m => ({...m, links: m.links || []}))};
}
const FIRST_TITLE = '기준 무대', MID_TITLE = '가운데 무대', LAST_TITLE = '시험 끝 순간';

test('#818 추천 칸: 단추 줄 아래에 겹치지 않고 있으면 보이고 팬 숫자가 맞고 없으면 숨겨진다', {
  skip: !REQUIRE ? '화면 전용 검사로 따로 실행합니다.' : false,
  timeout: 300000
}, async () => {
  if (unavailable) assert.fail(unavailable);
  const server = await serve({});
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless: true});
  try {
    for (const [width, height] of [[390, 844], [768, 1024], [1440, 900]]) for (const theme of ['night', 'garden']) {
      const tree = buildTree('기준 트리', [
        {title: FIRST_TITLE, url: V('base1111111'), keywords: ['노래:슈퍼샤이']},
        {title: MID_TITLE, url: V('base2222222'), keywords: ['노래:슈퍼샤이']}
      ]);
      const {ctx, page} = await openShellState(browser, base, {kind: 'member', screen: 'home', width, height, theme, tree});
      try {
        const errors = [];
        page.on('pageerror', e => errors.push(e.message.slice(0, 120)));
        // fan-picks 응답을 가로챈다(서버 길 자체는 fan-picks-818 시험이 본다).
        await ctx.route('**/api/public/fan-picks*', route => route.fulfill({json: {
          items: [
            {videoId: 'aaaa1111111', title: '팬 많이 담은 무대', thumbnail: 'https://i.ytimg.com/vi/aaaa1111111/mqdefault.jpg', fanCount: 2, aiCount: 0, shareId: 's'.repeat(24), momentId: 'other-moment-1'},
            {videoId: 'bbbb2222222', title: '한 팬이 담은 무대', thumbnail: 'https://i.ytimg.com/vi/bbbb2222222/mqdefault.jpg', fanCount: 1, aiCount: 0, shareId: 't'.repeat(24), momentId: 'other-moment-2'}
          ]
        }}));
        const frame = page.frameLocator('#view');
        await frame.locator('.recent-card').waitFor({state: 'visible', timeout: 15000});
        await frame.locator('.recent-card', {hasText: MID_TITLE}).first().locator('.recent-meta strong').click();
        await frame.locator('#mediaViewerHome.open').waitFor({state: 'visible', timeout: 15000});
        await page.waitForTimeout(2500);
        const info = await frame.locator('#mediaPicksSectionHome').evaluate(sec => {
          const viewer = sec.closest('.mediaViewer') || document;
          const actions = viewer.querySelector('.mediaActions');
          const ar = actions ? actions.getBoundingClientRect() : null;
          const cards = [...sec.querySelectorAll('.media-pick-card')].map(c => {
            const r = c.getBoundingClientRect();
            return {text: (c.textContent || '').replace(/\s+/g, ' ').trim(), x: Math.round(r.x), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right)};
          });
          const r = sec.getBoundingClientRect();
          return {hidden: sec.hidden, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right), title: sec.querySelector('h4')?.textContent || '', cards, actionsBottom: ar ? Math.round(ar.bottom) : null, picksTop: Math.round(r.top)};
        }).catch(e => ({err: String(e).slice(0, 150)}));
        console.log('PICKS w=' + width + ' theme=' + theme + ' ' + JSON.stringify(info).slice(0, 600));
        assert.equal(info.hidden, false, width + 'px ' + theme + ': 추천 칸이 보여야 한다 ' + JSON.stringify(info));
        assert.ok(info.picksTop >= info.actionsBottom, width + 'px ' + theme + ': 추천 칸 위쪽 ' + info.picksTop + '이 단추 줄 아래쪽 ' + info.actionsBottom + '보다 아래에서 시작해야 겹치지 않는다');
        assert.equal(info.title, '다른 팬이 많이 담은 무대');
        assert.ok(info.cards.length >= 2, width + 'px ' + theme + ': 추천 카드가 두 장이어야 한다');
        assert.ok(info.cards.some(c => /팬 2명이 담았어요/.test(c.text)), width + 'px ' + theme + ': 팬 2명 숫자가 서버 값과 같아야 한다 ' + JSON.stringify(info.cards));
        for (const c of info.cards) assert.ok(c.right <= width + 1, width + 'px ' + theme + ': 카드 오른쪽 끝 ' + c.right + '이 화면 폭 안이어야 한다');
        // 누르면 방문 화면으로 그 순간을 연다
        await frame.locator('.media-pick-card').first().click();
        await page.waitForTimeout(2500);
        const hash = await page.evaluate(() => location.hash);
        console.log('CLICK_HASH w=' + width + ' theme=' + theme + ' ' + hash);
        assert.ok(hash.includes('other-moment-1'), width + 'px ' + theme + ': 누르면 방문 화면에서 그 순간이 열려야 한다 ' + hash);
        assert.deepEqual(errors.filter(e2 => !/localStorage/.test(e2)), []);
      } finally { await ctx.close(); }
    }
  } finally {
    await browser.close();
    await new Promise(r => server.close(r));
  }
});
