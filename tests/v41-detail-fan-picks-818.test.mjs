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
          const btn = sel => {
            const el = viewer.querySelector(sel);
            if (!el) return null;
            const br = el.getBoundingClientRect();
            const range = document.createRange();
            range.selectNodeContents(el);
            return {sel, x: +br.x.toFixed(2), y: +br.y.toFixed(2), w: +br.width.toFixed(2), h: +br.height.toFixed(2), right: +br.right.toFixed(2), bottom: +br.bottom.toFixed(2), lines: range.getClientRects().length, sw: el.scrollWidth, cw: el.clientWidth};
          };
          return {hidden: sec.hidden, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right), title: sec.querySelector('h4')?.textContent || '', cards, actionsBottom: ar ? Math.round(ar.bottom) : null, picksTop: Math.round(r.top),
            btns: ['#mediaBookHome', '#mediaBoardHome', '#mediaNetworkHome', '#mediaEditHome', '#mediaExternalHome', '#mediaMoreHome'].map(btn)};
        }).catch(e => ({err: String(e).slice(0, 150)}));
        console.log('PICKS w=' + width + ' theme=' + theme + ' ' + JSON.stringify(info).slice(0, 600));
        assert.equal(info.hidden, false, width + 'px ' + theme + ': 추천 칸이 보여야 한다 ' + JSON.stringify(info));
        assert.ok(info.picksTop >= info.actionsBottom, width + 'px ' + theme + ': 추천 칸 위쪽 ' + info.picksTop + '이 단추 줄 아래쪽 ' + info.actionsBottom + '보다 아래에서 시작해야 겹치지 않는다');
        // #2333 고침: 영상 순간에서도 외부 단추는 390에서 단추 줄 안에 보이지 않고 더 보기 메뉴 안에 있다.
        // 390 아랫줄 보드·지도·고치기는 높이 44·같은 y·한 줄·말줄임 없이 #2314 값(각 약 99.33px)을 지킨다.
        const btnOf = sel => info.btns.find(b => b && b.sel === sel);
        if (width === 390) {
          const lower = [btnOf('#mediaBoardHome'), btnOf('#mediaNetworkHome'), btnOf('#mediaEditHome')];
          const first = lower[0];
          for (const b of lower) {
            assert.ok(Math.abs(b.h - 44) <= 1, width + 'px ' + theme + ' ' + b.sel + ' 높이가 44px여야 합니다: ' + b.h);
            assert.ok(Math.abs(b.y - first.y) <= 1, width + 'px ' + theme + ' 아랫줄 단추 y가 같아야 합니다: ' + b.sel + ' ' + b.y + ' vs ' + first.y);
            assert.equal(b.lines, 1, width + 'px ' + theme + ' ' + b.sel + ' 글자가 한 줄이어야 합니다: ' + b.lines + '줄');
            assert.ok(b.sw <= b.cw + 1, width + 'px ' + theme + ' ' + b.sel + ' 글자가 말줄임 없이 들어가야 합니다: sw=' + b.sw + ' cw=' + b.cw);
            assert.ok(b.right <= width + 1, width + 'px ' + theme + ' ' + b.sel + ' 오른쪽 끝 ' + b.right + '이 화면 폭 안이어야 합니다');
          }
          const ext = btnOf('#mediaExternalHome');
          assert.ok(ext && ext.w === 0, width + 'px ' + theme + ': 영상 순간에서도 외부 단추는 390 단추 줄 안에 보이지 않아야 합니다(더 보기 메뉴에 있다): ' + JSON.stringify(ext));
        }
        // #2368: 같은 노래 줄은 이 가로채기가 있어도 버그 없이 숨겨진다(실제 응답 길은 서버 시험이 본다).
        const sameSongHidden = await frame.locator('#mediaSameSongSectionHome').evaluate(el => el.hidden === true).catch(() => false);
        assert.equal(sameSongHidden, true, width + 'px ' + theme + ': 같은 노래 줄은 응답이 없으면 숨겨진다');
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

// #2368 1단계 화면: 같은 노래 줄 — 응답이 있으면 보이고 누르면 그 순간을 열고, 없으면 숨겨진다.
test('#2368 같은 노래 줄: 있으면 보이고 없으면 숨겨진다', {
  skip: !REQUIRE ? '화면 전용 검사로 따로 실행합니다.' : false,
  timeout: 300000
}, async () => {
  if (unavailable) assert.fail(unavailable);
  const server = await serve({});
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless: true});
  try {
    for (const [width, height, theme] of [[390, 844, 'night'], [390, 844, 'garden'], [1440, 900, 'night']]) {
      const tree = buildTree('기준 트리', [
        {title: FIRST_TITLE, url: V('base1111111'), keywords: ['노래:슈퍼샤이']},
        {title: MID_TITLE, url: V('base2222222'), keywords: ['노래:슈퍼샤이']}
      ]);
      const {ctx, page} = await openShellState(browser, base, {kind: 'member', screen: 'home', width, height, theme, tree});
      try {
        const errors = [];
        page.on('pageerror', e => errors.push(e.message.slice(0, 120)));
        await ctx.route('**/api/public/same-song-moments*', route => route.fulfill({json: {
          items: [
            {shareId: 's'.repeat(24), momentId: 'same-moment-1', videoId: 'aaaa1111111', title: '같은 노래 무대 A', thumbnail: 'https://i.ytimg.com/vi/aaaa1111111/mqdefault.jpg', owner: {handle: 'fan_a'}},
            {shareId: 't'.repeat(24), momentId: 'same-moment-2', videoId: 'bbbb2222222', title: '같은 노래 무대 B', thumbnail: 'https://i.ytimg.com/vi/bbbb2222222/mqdefault.jpg', owner: {handle: 'fan_b'}}
          ]
        }}));
        await ctx.route('**/api/public/fan-picks*', route => route.fulfill({json: {items: []}}));
        const frame = page.frameLocator('#view');
        await frame.locator('.recent-card').waitFor({state: 'visible', timeout: 15000});
        await frame.locator('.recent-card', {hasText: MID_TITLE}).first().locator('.recent-meta strong').click();
        await frame.locator('#mediaViewerHome.open').waitFor({state: 'visible', timeout: 15000});
        await page.waitForTimeout(2500);
        const info = await frame.locator('#mediaSameSongSectionHome').evaluate(sec => {
          const cards = [...sec.querySelectorAll('.media-pick-card')].map(c => {
            const r = c.getBoundingClientRect();
            return {text: (c.textContent || '').replace(/\s+/g, ' ').trim(), right: Math.round(r.right)};
          });
          return {hidden: sec.hidden, title: sec.querySelector('h4')?.textContent || '', cards};
        }).catch(e => ({err: String(e).slice(0, 150)}));
        console.log('SAMESONG w=' + width + ' theme=' + theme + ' ' + JSON.stringify(info).slice(0, 500));
        assert.equal(info.hidden, false, width + 'px ' + theme + ': 같은 노래 줄이 보여야 한다 ' + JSON.stringify(info));
        assert.equal(info.cards.length, 2, width + 'px ' + theme + ': 같은 노래 카드가 두 장이다');
        for (const c of info.cards) assert.ok(c.right <= width + 1, width + 'px ' + theme + ': 카드 오른쪽 끝이 화면 안이다');
        // #2504: 카드의 '{아이디} 님의 무대'는 그 사람의 사람 페이지(#u/아이디)로 가는 별도 링크이고(단추 안이 아니다), 누름 영역은 44px 이상이다.
        const owners = await frame.locator('#mediaSameSongSectionHome .media-pick-owner').evaluateAll(links => links.map(a => {
          const box = a.getBoundingClientRect();
          return {text: a.textContent.trim(), href: a.getAttribute('href'), width: Math.round(box.width), height: Math.round(box.height), insideButton: !!a.closest('button'), right: Math.round(box.right)};
        }));
        assert.deepEqual(owners.map(o => [o.text, o.href]), [['fan_a 님의 무대', '/v41/#u/fan_a'], ['fan_b 님의 무대', '/v41/#u/fan_b']], width + 'px ' + theme + ': 이름 링크');
        for (const o of owners) {
          assert.ok(o.width >= 44 && o.height >= 44, width + 'px ' + theme + ': 이름 누름 영역 44px 이상 ' + o.width + 'x' + o.height);
          assert.equal(o.insideButton, false, width + 'px ' + theme + ': 링크는 단추 안에 있지 않다');
          assert.ok(o.right <= width + 1, width + 'px ' + theme + ': 이름 링크가 화면 안이다');
        }
        if (theme === 'garden') {
          // 이름을 누르면 사람 페이지로 간다(카드의 나머지는 아래 다른 줄에서 그 순간으로 간다).
          await frame.locator('#mediaSameSongSectionHome .media-pick-owner').first().click();
          await page.waitForTimeout(2500);
          assert.equal(await page.evaluate(() => location.hash), '#u/fan_a', width + 'px ' + theme + ': 이름을 누르면 사람 페이지');
        } else {
          await frame.locator('#mediaSameSongSectionHome .media-pick-open').first().click();
          await page.waitForTimeout(2500);
          const hash = await page.evaluate(() => location.hash);
          assert.ok(hash.includes('same-moment-1'), width + 'px ' + theme + ': 카드를 누르면 그 순간이 열린다 ' + hash);
        }
        assert.deepEqual(errors.filter(e2 => !/localStorage/.test(e2)), []);
      } finally { await ctx.close(); }
    }
  } finally {
    await browser.close();
    await new Promise(r => server.close(r));
  }
});
