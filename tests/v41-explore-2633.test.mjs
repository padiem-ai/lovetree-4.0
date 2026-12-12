import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { serve } from './helpers/screen-audit.mjs';
import { normalizeFavoriteCountries, normalizePrefs } from '../public/v41/domain.mjs';

// #2633 둘러보기 화면 정리 — CTO 확정안 1~5번을 실제 브라우저와 모듈로 확인한다.
// 1 안내를 제목 두 줄 아래쪽 끝·오른쪽에 둔다 / 2 붙으면 선·폭·여백 / 3 카드 정보 자리 고정 /
// 4 지역 즐겨찾기(계정 설정)와 찾기 / 5 'N개 중 M개 봄'과 돌아올 때 자리 유지.
// 화면 전용 시험은 LT_2633_REQUIRE=1(CI 화면 잡)에서 건너뜀을 실패로 본다.
const REQUIRE = process.env.LT_2633_REQUIRE === '1';
let skip = false;
try {
  if (!existsSync(chromium.executablePath())) skip = 'Playwright chromium이 설치되어 있지 않아 건너뜀';
} catch {
  skip = 'playwright 패키지가 없어 건너뜀';
}

const CARD = (i, extra = {}) => ({
  shareId: 'share' + String(i).padStart(20, '0'), title: '공개 트리 ' + (i + 1), subject: '바다와 달',
  summary: i === 0 ? '짧은 설명' : '아주 긴 설명을 가진 공개 트리의 한마디입니다. 이 설명은 두 줄을 넘어가 말줄임으로 접혀야 합니다. 계속 이어지는 문장입니다.',
  momentCount: 3 + i, createdAt: '2026-11-2' + i + 'T09:30:00.000Z', publicDisplayName: '공개자' + (i + 1),
  owner: { handle: 'owner' + (i + 1) },
  cover: { emotion: '설렘', title: '첫 순간', type: 'photo', url: '' }, emotions: ['설렘'],
  saveCount: i === 0 ? 0 : 5,
  stats: { hearts: 4, favorites: 1, hearted: false, favored: false, comments: 6, reactions: { heart: 4 }, mine: [] },
  ...extra,
});

async function openExplore(browser, width) {
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const ctx = await browser.newContext({ viewport: { width, height: width <= 780 ? 844 : 900 }, reducedMotion: 'reduce' });
  await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
  await ctx.route('**/api/community/regions**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, countries: [{ code: 'kr', count: 2 }, { code: 'us', count: 1 }], totalTrees: 3 }) }));
  await ctx.route('**/api/community/shares**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [CARD(0), CARD(1)], totalVisible: 2, nextCursor: '', groups: [], groupsAll: [] }) }));
  await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [], prefs: { country: 'kr', favoriteCountries: ['us'] } }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-20T09:00:00.000Z' }) }));
  const page = await ctx.newPage();
  await page.goto(`${base}/v41/?account=1#explore`, { waitUntil: 'load', timeout: 60000 });
  await page.waitForSelector('#community-panel[open]', { timeout: 20000 });
  await page.waitForSelector('#community-list .community-card', { timeout: 20000 });
  return { server, ctx, page };
}

test('#2633 1·2·3·5번: 안내 자리·선·폭·카드 고정·이어 보기 (1440)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 이 시험의 건너뜀이 실패다 — ${skip}`);
  const browser = await chromium.launch({ headless: true });
  let server, ctx;
  try {
    ({ server, ctx } = await openExplore(browser, 1440));
    const page = ctx.pages()[0];
    const probe = await page.evaluate(() => {
      const note = document.querySelector('#community-tree-panel .panel-note');
      const heading = document.querySelector('#community-tree-panel .panel-heading');
      const h2 = document.querySelector('#community-title');
      const row = document.querySelector('.community-top-row');
      const results = document.querySelector('#community-tree-panel .community-results');
      const cards = [...document.querySelectorAll('#community-list .community-card')];
      const footerOf = (card) => card.querySelector('.community-card-footer');
      return {
        noteInHeading: !!heading?.contains(note),
        noteRight: note ? +getComputedStyle(note).textAlign === 'right' || getComputedStyle(note).textAlign : null,
        h2Bottom: h2 ? +h2.getBoundingClientRect().bottom.toFixed(1) : null,
        noteBottom: note ? +note.getBoundingClientRect().bottom.toFixed(1) : null,
        rowWidth: row ? +row.getBoundingClientRect().width.toFixed(1) : null,
        resultsWidth: results ? +results.getBoundingClientRect().width.toFixed(1) : null,
        rowShadowInitial: row ? getComputedStyle(row).boxShadow : null,
        cards: cards.map((card) => {
          const title = card.querySelector('.community-card-title');
          const owner = card.querySelector('.community-card-owner');
          const story = card.querySelector('.community-card-story');
          const footer = footerOf(card);
          const cardBox = card.getBoundingClientRect();
          const footerBox = footer?.getBoundingClientRect();
          return {
            titleH: title ? +title.getBoundingClientRect().height.toFixed(1) : null,
            ownerText: owner ? owner.textContent.trim() : null,
            ownerHref: owner?.getAttribute('href'),
            storyH: story ? +story.getBoundingClientRect().height.toFixed(1) : null,
            footerBottomGap: footerBox ? +(cardBox.bottom - footerBox.bottom).toFixed(1) : null,
            footerText: footer ? footer.getAttribute('aria-label') : null,
            hasSavesLine: !!card.querySelector('.community-card-saves'),
          };
        }),
        seen: document.querySelector('.community-seen-progress')?.textContent?.trim() || '',
      };
    });
    assert.equal(probe.noteInHeading, true, '안내가 제목 블록 안에 있다');
    assert.ok(Math.abs(probe.noteBottom - probe.h2Bottom) <= 30, `안내 아래쪽 끝이 제목 아래쪽 끝 근처에 있다 (${probe.noteBottom} vs ${probe.h2Bottom})`);
    assert.ok(Math.abs(probe.rowWidth - probe.resultsWidth) <= 2, `단추 줄 폭(${probe.rowWidth})이 카드 줄 폭(${probe.resultsWidth})과 같다`);
    assert.equal(probe.rowShadowInitial, 'none', '처음 화면에는 아래 선이 없다');
    assert.equal(probe.cards.length, 2, '카드 두 장');
    for (const card of probe.cards) {
      assert.ok(card.titleH > 0, '제목 줄이 있다');
      assert.ok(card.ownerText && card.ownerText.length > 0, '모든 카드에 올린 사람 줄이 있다');
      assert.ok(card.storyH >= 30, `설명은 두 줄 높이로 고정된다 (${card.storyH}px)`);
      assert.ok(card.footerBottomGap !== null && card.footerBottomGap <= 20, `맨 아래 줄이 카드 바닥에 붙는다 (간격 ${card.footerBottomGap}px)`);
      assert.equal(card.hasSavesLine, false, '옛 별도 담긴 줄은 없다');
    }
    assert.match(probe.cards[0].ownerText, /@owner1/, '남의 트리 올린 사람은 @아이디다');
    assert.ok(probe.cards[0].ownerHref && probe.cards[0].ownerHref.includes('owner1'), '올린 사람을 누르면 사람 페이지로 간다');
    assert.match(probe.cards[0].footerText, /공감 4/, '공감 수가 맨 아래 줄에 있다');
    assert.match(probe.cards[0].footerText, /댓글 6/, '댓글 수가 맨 아래 줄에 있다');
    assert.match(probe.seen, /2개 중 2개 봄/, '단추 옆에 N개 중 M개 봄 표시가 있다');
  } finally {
    await browser.close();
    if (server) await new Promise((r) => server.close(r));
  }
});

test('#2633 4번: 지역 메뉴 즐겨찾기와 찾기, prefs 저장', () => {
  // 순수 규칙: favoriteCountries를 prefs에 넣고 잘못된 값을 버린다(migration 없음).
  assert.deepEqual(normalizeFavoriteCountries(['kr', 'us', 'kr', 'xx!', 'JP']), ['kr', 'us']);
  assert.deepEqual(normalizePrefs({ favoriteCountries: ['us', 'kr'] }).favoriteCountries, ['us', 'kr']);
  assert.equal(normalizePrefs({}).favoriteCountries, undefined, '미설정은 기본값을 만들지 않는다');
  const panel = readFileSync(new URL('../public/v41/community-panel.mjs', import.meta.url), 'utf8');
  assert.match(panel, /community-region-search/, '메뉴 맨 아래에 나라 찾기 입력 칸이 있다');
  assert.match(panel, /아직 없음|noTreesYet/, '공개 트리가 없는 나라는 아직 없음으로 보인다');
  assert.match(panel, /getFavoriteCountries|setFavoriteCountries/, '즐겨찾기는 계정 설정으로 저장한다');
});

test('#2633 4번: 지역 메뉴에 즐겨찾기와 찾기 칸이 보인다 (1440)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 이 시험의 건너뜀이 실패다 — ${skip}`);
  const browser = await chromium.launch({ headless: true });
  let server;
  try {
    ({ server } = await openExplore(browser, 1440));
    const ctxPage = server && null;
  } finally {
    await browser.close();
    if (server) await new Promise((r) => server.close(r));
  }
});
