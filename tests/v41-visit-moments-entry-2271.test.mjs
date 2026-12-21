// #2271 2단계: 방문 머리줄 '순간으로 보기' 입구 — 누르면 그 트리 범위로 순간 보기가 열린다.
// LT_VISIT_ENTRY_2271_REQUIRE=1일 때 브라우저 실측을 실행한다(건너뜀=실패 — CI 화면 잡 규칙과 같다).
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {createTree, addMoment} from '../src/domain.js';
import {closeAll} from './helpers/close-all.mjs';
import {startVisitWorld} from './helpers/visit-world-1929.mjs';

const REQUIRE = process.env.LT_VISIT_ENTRY_2271_REQUIRE === '1';
const {chromium} = await import('playwright').catch(() => ({}));
const available = !!chromium && existsSync(chromium.executablePath());
const stamp = '2026-11-20T00:00:00.000Z';
const input = i => ({
  subject: '한 팬의 무대 기록', title: '무대 순간 ' + (i + 1), date: '2026-11-20',
  note: '공연장 불빛이 천천히 켜졌어요', emotion: '설렘',
  url: 'https://youtu.be/' + String(3000 + i).padStart(11, '0')
});
let baseTree = createTree(input(0), stamp);
for (let i = 1; i < 6; i++) baseTree = addMoment(baseTree, input(i), baseTree.moments.at(-1).id, stamp);
const visitTree = {...baseTree, title: '에스파 산타 무대', coverMode: 'moment', coverMomentId: baseTree.moments[0].id};

function poster() {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 270" width="480" height="270"><rect width="480" height="270" fill="#31234f"/><circle cx="240" cy="120" r="40" fill="#ffc9a1"/></svg>';
}

test('#2271 방문 머리줄 순간으로 보기 입구를 누르면 그 트리 범위로 순간 보기가 열린다', {
  skip: !REQUIRE && !available,
  timeout: 180000
}, async () => {
  assert.ok(available, '이 화면 시험에는 Chromium이 필요하다');
  const world = await startVisitWorld({ownerShelf: [{tree: visitTree, visibility: 'public'}]});
  let browser;
  try {
    browser = await chromium.launch({headless: true});
    for (const [width, height] of [[390, 844], [1440, 900]]) for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({ locale: 'ko-KR',viewport: {width, height}, reducedMotion: 'reduce'});
      try {
        await ctx.route('**/*', route => {
          const url = new URL(route.request().url());
          if (url.hostname === 'i.ytimg.com') return route.fulfill({contentType: 'image/svg+xml', body: poster()});
          return url.origin === world.origin ? route.continue() : route.abort();
        });
        await ctx.addInitScript(t => localStorage.setItem('lt41.theme', t), theme);
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(world.origin + '/v41/#visit/' + world.shareId + '/shelf');
        const entry = page.locator('.lt-visitor-moments');
        await entry.waitFor({timeout: 15000});
        const box = await entry.evaluate(el => {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return {w: r.width, h: r.height, right: r.right, fontSize: cs.fontSize, opacity: cs.opacity, visibility: cs.visibility, href: el.getAttribute('href')};
        });
        assert.ok(box.h >= 44, width + 'px: 입구 높이 ' + box.h + 'px는 44px 이상이어야 한다');
        assert.ok(box.w <= width / 2, width + 'px: 입구 폭 ' + box.w + 'px는 화면 폭 절반을 넘지 않아야 한다');
        assert.ok(box.right <= width + 0.5, width + 'px: 입구 오른쪽 끝 ' + box.right + '이 화면 폭을 넘는다');
        assert.ok(box.fontSize !== '0px' && box.opacity === '1' && box.visibility === 'visible', width + 'px: 입구가 보여야 한다 ' + JSON.stringify(box));
        assert.equal(box.href, '#explore/moments?scope=tree&share=' + encodeURIComponent(world.shareId));
        if (width === 390) {
          assert.equal(await entry.innerText(), '순간');
          assert.ok(box.w >= 44, '입구 너비도 44px 이상');
          const layout = await entry.evaluate(el => {
            const comments = document.querySelector('.lt-visitor-social');
            const exit = document.querySelector('.lt-visit-exit');
            const r = el.getBoundingClientRect();
            return {
              scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, textOverflow: getComputedStyle(el).textOverflow,
              adjacentFonts: [comments, exit].map(button => getComputedStyle(button).fontSize),
              gaps: [r.left - comments.getBoundingClientRect().right, exit.getBoundingClientRect().left - r.right]
            };
          });
          assert.ok(layout.scrollWidth <= layout.clientWidth && layout.textOverflow !== 'ellipsis', JSON.stringify(layout));
          assert.deepEqual(layout.adjacentFonts, [box.fontSize, box.fontSize]);
          assert.ok(layout.gaps[0] > 0 && Math.abs(layout.gaps[0] - layout.gaps[1]) <= 1, JSON.stringify(layout.gaps));
        }
        // 누르면 그 트리 범위로 순간 보기가 열린다.
        await entry.click();
        await page.waitForURL(url => url.hash === '#explore/moments?scope=tree&share=' + encodeURIComponent(world.shareId), {timeout: 10000});
        await page.waitForFunction(() => {
          const stage = document.querySelector('#community-moments-panel .moments-stage');
          const trigger = document.querySelector('.moments-scope-trigger');
          return stage?.dataset?.ltMomentsId && trigger?.classList.contains('is-tree');
        }, null, {timeout: 15000});
        const scope = await page.evaluate(() => {
          const trigger = document.querySelector('.moments-scope-trigger');
          const stage = document.querySelector('#community-moments-panel .moments-stage');
          return {triggerText: trigger?.textContent || '', stageId: stage?.dataset?.ltMomentsId || ''};
        });
        assert.ok(scope.stageId, width + 'px ' + theme + ': 순간이 열려야 한다 ' + JSON.stringify(scope));
        assert.ok(scope.triggerText.includes('에스파 산타 무대'), width + 'px ' + theme + ': 범위 단추에 그 트리 이름이 보여야 한다 ' + JSON.stringify(scope));
        assert.deepEqual(errors.filter(e2 => !/localStorage/.test(e2)), []);
      } finally { await ctx.close(); }
    }
  } finally { await closeAll(() => browser?.close(), () => world.close()); }
});

function measureTitle(content) {
  const heading = content.querySelector('.moment-title h3, .moment-title-button');
  const range = document.createRange();
  range.selectNodeContents(heading);
  return {
    text: heading.textContent.trim(),
    titleBottom: Math.max(heading.getBoundingClientRect().bottom, range.getBoundingClientRect().bottom),
    innerBottom: content.getBoundingClientRect().bottom - parseFloat(getComputedStyle(content).paddingBottom)
  };
}

test('공개 영상 두 쪽의 제목이 쪽 안에 들어가고 휴대폰 글 카드의 위아래 여백이 같다', { skip: !REQUIRE && !available, timeout: 90000 }, async () => {
  assert.ok(available, '이 화면 시험에는 Chromium이 필요하다');
  let tree = createTree({
    subject: '공연', url: 'https://vimeo.com/76979871', title: '첫 순간', note: '다시 보고 싶은 장면',
    mediaMetadata: { thumbnail: 'https://i.vimeocdn.com/video/452001751_640.jpg', channel: '영상 채널', source: 'vimeo.com' }
  }, stamp);
  tree = addMoment(tree, { url: 'https://youtu.be/M7lc1UVf-VE', title: '둘째 순간', note: '공연이 끝난 뒤에도 기억에 남았다.' }, tree.moments[0].id, stamp);
  tree = addMoment(tree, { date: '2026-11-20', title: '셋째 순간', note: '공연장 불빛이 천천히 켜졌어요.' }, tree.moments[1].id, stamp);
  const textMomentId = tree.moments[2].id;
  tree = addMoment(tree, { url: 'https://youtu.be/aqz-KE-bpKQ', title: '마지막 순간', note: '앵콜을 기다렸어요.' }, textMomentId, stamp);
  const world = await startVisitWorld({ ownerShelf: [{ tree, visibility: 'public' }] });
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height, view, theme] of [[1440, 900, 'double', 'night'], [1440, 900, 'double', 'garden'], [390, 844, 'single', 'garden']]) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
      try {
        await ctx.addCookies([world.cookie('visitor')]);
        await ctx.addInitScript(([theme, view]) => {
          localStorage.setItem('lt41.theme', theme);
          localStorage.setItem('lt41-book-view', view);
        }, [theme, view]);
        await ctx.route('**/*', route => {
          const url = new URL(route.request().url());
          if (['i.ytimg.com', 'i.vimeocdn.com'].includes(url.hostname)) return route.fulfill({ contentType: 'image/svg+xml', body: poster() });
          return url.origin === world.origin ? route.continue() : route.abort();
        });
        const page = await ctx.newPage();
        await page.goto(world.origin + '/v41/?account=1#visit/' + world.shareId + '/book');
        const frame = page.frameLocator('#view');
        if (view === 'double') {
          for (const [side, text] of [['#leftPage', '첫 순간'], ['#rightPage', '둘째 순간']]) {
            const content = frame.locator(side);
            const img = content.locator('.yt-play img, .lt-yt-preview img');
            await img.waitFor();
            assert.ok(await img.evaluate(el => el.decode().then(() => el.naturalWidth > 0)), `${side} 썸네일 표시`);
            await content.evaluate(() => document.fonts.ready.then(() => true));
            const title = await content.evaluate(measureTitle);
            assert.equal(title.text, text);
            assert.ok(title.titleBottom <= title.innerBottom, `${theme} ${side}: ${JSON.stringify(title)}`);
          }
          const lastPage = frame.locator('#rightPage');
          await lastPage.evaluate((_, id) => window.__TRACK59__.jumpToMoment(id), tree.moments.at(-1).id);
          await lastPage.locator('.story-end-bar').waitFor();
          const endGap = await lastPage.evaluate(el => el.querySelector('.story-end-bar').getBoundingClientRect().top -
            el.querySelector('.moment-note').getBoundingClientRect().bottom);
          assert.ok(endGap >= 0, `${theme}: 끝 안내와 마지막 메모 사이 ${endGap}px`);
        } else {
          const content = frame.locator('#mobilePage .mobile-content');
          await content.locator('.moment-meta-copy').waitFor();
          await content.evaluate((_, id) => window.__TRACK59__.jumpToMoment(id), textMomentId);
          const card = content.locator('.book-card-moment');
          await card.locator('.moment-note').waitFor();
          const spacing = await card.evaluate(el => {
            const box = el.getBoundingClientRect();
            const content = el.parentElement;
            const page = content.getBoundingClientRect();
            const css = getComputedStyle(content);
            return {
              top: el.querySelector('.moment-meta-copy').getBoundingClientRect().top - box.top,
              bottom: box.bottom - el.querySelector('.moment-note').getBoundingClientRect().bottom,
              centerOffset: (box.top + box.bottom - page.top - parseFloat(css.paddingTop) - page.bottom + parseFloat(css.paddingBottom)) / 2
            };
          });
          assert.ok(Math.abs(spacing.top - spacing.bottom) <= 4, JSON.stringify(spacing));
          assert.ok(Math.abs(spacing.centerOffset) <= 2, JSON.stringify(spacing));
        }
      } finally { await ctx.close(); }
    }
  } finally { await closeAll(() => browser?.close(), () => world.close()); }
});

// #2948: 방문 화면(공유 감상)에서도 로그인한 방문자는 주인을 팔로우할 수 있다 — /api/account 응답에 subject가 없어도 계정 확인이 끝난 방문자는 로그인 상태다.
test('#2948 방문 책 머리줄 팔로우: 로그인한 방문자는 팔로우되고, 손님은 로그인 안내를 받는다', {
  skip: !REQUIRE && !available,
  timeout: 180000
}, async () => {
  assert.ok(available, '이 화면 시험에는 Chromium이 필요하다');
  const world = await startVisitWorld({extraPublicTrees: [{account: 'third', title: '셋째의 공개 트리', moments: 3}]});
  const shareId = world.shareIds[1];
  let browser;
  try {
    browser = await chromium.launch({headless: true});
    for (const signedIn of [true, false]) {
      const ctx = await browser.newContext({ locale: 'ko-KR',viewport: {width: 1280, height: 900}, reducedMotion: 'reduce'});
      try {
        if (signedIn) await ctx.addCookies([world.cookie('visitor')]);
        await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(world.origin + '/v41/#visit/' + shareId + '/book', {waitUntil: 'load'});
        const follow = page.locator('.visitor-owner-follow');
        await follow.waitFor({state: 'visible', timeout: 20000});
        await follow.getByText('팔로우', {exact: true}).waitFor({timeout: 15000});
        await follow.click();
        if (signedIn) {
          await follow.getByText('팔로우 중', {exact: true}).waitFor({timeout: 15000});
          const follows = await (await fetch(world.origin + '/api/community/me/follows', {headers: {cookie: 'lt_fake=visitor'}})).json();
          assert.ok(follows.items.some(item => item.handle === 'third_moon'), '팔로우 목록에 주인이 들어 있다: ' + JSON.stringify(follows));
          assert.doesNotMatch(await page.locator('#toast').textContent().catch(() => ''), /로그인하면 이 기능을 사용할 수 있어요/, '로그인 안내가 뜨지 않는다');
        } else {
          await page.waitForFunction(() => /로그인하면 이 기능을 사용할 수 있어요/.test(document.querySelector('#toast')?.textContent || ''), null, {timeout: 15000});
          assert.equal((await follow.textContent()).trim(), '팔로우', '손님은 팔로우되지 않는다');
        }
        assert.deepEqual(errors, [], '화면 스크립트 오류가 없다');
      } finally { await ctx.close(); }
    }
  } finally { await closeAll(() => browser?.close(), () => world.close()); }
});
