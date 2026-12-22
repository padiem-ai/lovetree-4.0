import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { serve } from './helpers/screen-audit.mjs';
import { exploreCards, explorePeople, openExploreFixture, peopleAudit } from './helpers/explore-2633.mjs';
import { neededRatio, scanText } from './helpers/contrast-scan.mjs';
import * as domain from '../public/v41/domain.mjs';
import * as peopleRules from '../public/v41/community-people.mjs';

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
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width <= 780 ? 844 : 900 }, reducedMotion: 'reduce' });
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
  assert.deepEqual(domain.normalizePrefs({ favoriteCountries: ['us', 'kr'] }).favoriteCountries, ['us', 'kr']);
  assert.deepEqual(domain.normalizePrefs({ favoriteCountries: ['kr', 'us', 'kr', 'xx!', 'JP'] }).favoriteCountries, ['kr', 'us']);
  assert.deepEqual(domain.normalizeFavoriteCountries(['kr', 'us', 'kr', 'xx!', 'JP']), ['kr', 'us']);
  assert.equal(domain.normalizePrefs({}).favoriteCountries, undefined, '미설정은 기본값을 만들지 않는다');
});

// #2853: 390 영어처럼 상단 필터 칩 줄이 화면보다 길어도 가로로 숨기지 않고 화면 안에 모두 보여야 한다.
// 1280에서는 기존처럼 한 줄 배치를 유지한다(한국어 390도 한 줄 그대로).
test('#2853 둘러보기 상단 필터 줄: 390 한·영 모두 화면 안, 1280은 한 줄 유지', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 이 시험의 건너뜀이 실패다 — ${skip}`);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[390, 844], [1280, 900]]) {
      for (const [lang, member] of [['en', false], ['en', true], ['', true]]) {
        const { context, page } = await openExploreFixture(browser, base, { width, height, lang, member });
        try {
          const m = await page.evaluate(() => {
            const row = document.querySelector('.community-top-row');
            const rr = row.getBoundingClientRect();
            const controls = [...row.querySelectorAll('button, summary')].filter((el) => {
              const r = el.getBoundingClientRect();
              const cs = getComputedStyle(el);
              return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden';
            }).map((el) => {
              const r = el.getBoundingClientRect();
              return { txt: (el.innerText || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 24), left: r.left, right: r.right, top: r.top };
            });
            return { vw: innerWidth, row: { left: rr.left, right: rr.right, height: rr.height, sw: row.scrollWidth, cw: row.clientWidth }, controls };
          });
          const label = `${width} ${lang || 'ko'} ${member ? 'member' : 'guest'}`;
          assert.ok(m.controls.length >= 3, `${label}: 상단 필터 단추가 보인다 (${m.controls.length})`);
          assert.ok(m.row.sw <= m.row.cw + 1, `${label}: 가로로 숨은 넘침 0 (scrollWidth ${m.row.sw} ≤ clientWidth ${m.row.cw})`);
          assert.ok(m.row.left >= -0.5 && m.row.right <= m.vw + 0.5, `${label}: 상단 줄이 화면 안 (${m.row.left}~${m.row.right} / ${m.vw})`);
          for (const c of m.controls) {
            assert.ok(c.left >= -0.5 && c.right <= m.vw + 0.5, `${label}: ${c.txt} 화면 안 (${c.left}~${c.right})`);
          }
          if (width === 1280) {
            assert.ok(m.row.height <= 52, `${label}: 1280은 한 줄 유지 (height ${m.row.height})`);
            const tops = m.controls.map((c) => c.top);
            assert.ok(Math.max(...tops) - Math.min(...tops) <= 4, `${label}: 1280 단추들이 같은 줄에 있다 (${tops.map((n) => Math.round(n)).join(', ')})`);
          } else {
            assert.ok(m.row.height <= 120, `${label}: 390은 줄바꿈해도 높이가 과하지 않다 (height ${m.row.height})`);
          }
        } finally { await context.close(); }
      }
    }
  } finally {
    await browser.close().catch(() => {});
    await new Promise((r) => server.close(r));
  }
});

async function withExploreFixture(run, options) {
  if (skip) assert.fail(`미리보기 검사에서는 이 시험의 건너뜀이 실패다 — ${skip}`);
  const server = await serve();
  let browser, fixture;
  try {
    browser = await chromium.launch({ headless: true });
    fixture = await openExploreFixture(browser, `http://127.0.0.1:${server.address().port}`, options);
    return await run(fixture);
  } finally {
    await fixture?.context.close();
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
}

const browserTest = { skip: REQUIRE ? false : skip, timeout: 60000 };

test('#2633 4번: 나라 찾기에서 결과를 선택하고 즐겨찾기를 계정에 저장한다', browserTest, () => withExploreFixture(async ({ page, reads, workspace }) => {
  const scope = page.locator('.community-region-scope');
  await scope.locator('summary').click({ timeout: 3000 });
  const menu = scope.locator('.community-region-options');
  const search = menu.getByRole('searchbox', { name: '나라 찾기' });
  assert.ok(await search.isVisible(), '지역 목록에 나라 찾기 입력 칸이 보인다');
  const primary = menu.locator('[data-region]').filter({ visible: true });
  assert.deepEqual(await primary.evaluateAll(rows => rows.map(row => row.dataset.region)), ['all', 'mine', 'us']);
  const result = code => menu.locator(`.community-region-search-results [data-region="${code}"]`);
  await search.fill('us');
  assert.equal(await result('us').count(), 1, '즐겨찾기에서도 검색 결과가 나오고');
  assert.equal(await primary.and(menu.locator('[data-region="us"]')).count(), 2, '원래 즐겨찾기 목록에서도 사라지지 않는다');
  await search.fill('vn');
  assert.match(await result('vn').innerText(), /베트남 · 1/, '즐겨찾지 않은 나라도 검색과 트리 개수는 유지한다');
  await search.fill('일본');
  assert.equal(await result('jp').count(), 1, '공개 트리가 없는 나라를 이름으로 찾는다');
  assert.match(await result('jp').innerText(), /\(아직 없음\)/);
  await Promise.all([
    page.waitForResponse(response => response.url().endsWith('/api/workspace') && response.request().method() === 'PUT' && response.ok(), { timeout: 7000 }),
    result('jp').getByRole('button', { name: '즐겨찾기', exact: true }).press('Space', { timeout: 3000 }),
  ]);
  assert.deepEqual(workspace.state.prefs.favoriteCountries, ['jp', 'us'], '누른 나라가 계정 설정에 저장된다');
  assert.equal(await scope.getAttribute('open'), '', '별을 눌러도 선택 목록을 닫지 않는다');
  assert.equal(await search.inputValue(), '일본', '즐겨찾기 뒤에도 입력을 유지한다');
  assert.equal(await result('jp').getByRole('button', { name: '즐겨찾기', exact: true }).getAttribute('aria-pressed'), 'true');
  await Promise.all([
    page.waitForResponse(response => new URL(response.url()).searchParams.get('region') === 'jp' && response.ok(), { timeout: 5000 }),
    result('jp').locator('.community-region-option').click({ timeout: 3000 }),
  ]);
  await page.waitForFunction(() => document.querySelector('.community-region-trigger')?.getAttribute('aria-label')?.includes('일본'));
  assert.equal(reads.at(-1)?.region, 'jp', '아직 트리가 없는 나라도 고를 수 있다');
}));

test('#2633 5번: 다음 쪽을 펼친 자리와 진행 수를 방문 후 유지한다', browserTest, () => withExploreFixture(async ({ page, reads }) => {
  const panel = page.locator('#community-panel');
  const progress = panel.locator('.community-seen-progress');
  assert.equal(await progress.count(), 1, '공개 트리 진행 수가 있다');
  assert.match(await progress.innerText(), /18개 중 12개 봄/);
  await panel.locator('#community-more').click({ timeout: 6000 });
  const card = panel.locator('.community-card-open').nth(12);
  await card.waitFor({ timeout: 6000 });
  assert.match(await progress.innerText(), /18개 중 18개 봄/);
  await card.scrollIntoViewIfNeeded();
  const scroll = await panel.evaluate(node => node.scrollTop);
  assert.ok(scroll > 100, '둘째 쪽으로 내려가 있다');
  const firstPageReads = reads.filter(read => !read.cursor).length;
  await card.click({ timeout: 6000 });
  await page.waitForFunction(() => location.hash.startsWith('#visit/') && window.LT41?.visitReadOnly === true, null, { timeout: 8000 });
  await page.goBack({ waitUntil: 'domcontentloaded' });
  await panel.waitFor({ state: 'visible', timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('#community-list .community-card'), null, { timeout: 8000 });
  assert.match(await progress.innerText(), /18개 중 18개 봄/, '돌아와도 이어 붙인 수를 유지한다');
  assert.equal(await panel.locator('.community-card').count(), 18);
  assert.ok(Math.abs(await panel.evaluate(node => node.scrollTop) - scroll) <= 2, '돌아와도 스크롤 위치를 유지한다');
  assert.equal(reads.filter(read => !read.cursor).length, firstPageReads, '첫 쪽을 다시 요청하지 않는다');
}));

test('#2633 2번: 넓은 화면에서 필터 줄이 카드에 맞고 상단에 붙을 때만 선이 생긴다', browserTest, () => withExploreFixture(async ({ page }) => {
  const row = page.locator('.community-top-row');
  const filters = await row.boundingBox();
  const cards = await page.locator('#community-list').boundingBox();
  assert.ok(Math.abs(filters.width - cards.width) <= 2, `필터 폭 ${filters.width}px과 목록 폭 ${cards.width}px이 같다`);
  assert.ok(Math.abs(filters.x - cards.x) <= 2, '필터와 목록이 같은 왼쪽 끝에 맞는다');
  assert.equal(await row.evaluate(node => getComputedStyle(node).boxShadow), 'none');
  const distance = await row.evaluate(node => {
    const dialog = node.closest('dialog');
    const stickyTop = dialog.getBoundingClientRect().top + dialog.clientTop + parseFloat(getComputedStyle(dialog).paddingTop);
    const distance = node.getBoundingClientRect().top - stickyTop;
    dialog.scrollTop = Math.ceil(distance) + 4;
    return distance;
  });
  assert.ok(distance > 4, '처음에는 머리 아래 떨어져 있다');
  await page.waitForFunction(() => {
    const row = document.querySelector('.community-top-row');
    const dialog = row.closest('dialog');
    const stickyTop = dialog.getBoundingClientRect().top + dialog.clientTop + parseFloat(getComputedStyle(dialog).paddingTop);
    return Math.abs(row.getBoundingClientRect().top - stickyTop) <= 2;
  }, null, { timeout: 2000 });
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.community-top-row')).boxShadow !== 'none', null, { timeout: 2000 });
  await row.evaluate(node => { node.closest('dialog').scrollTop = 0; });
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.community-top-row')).boxShadow === 'none', null, { timeout: 2000 });
}, { width: 1920, height: 1080, cards: exploreCards(12) }));

test('#2633 3번: 휴대폰 카드의 날짜와 집계는 한 줄에서 겹치지 않는다', browserTest, () => withExploreFixture(async ({ page }) => {
  await page.evaluate(() => document.fonts.ready);
  const owners = page.locator('.community-card-owner');
  await owners.filter({ hasText: /^나$/ }).waitFor({ timeout: 5000 });
  assert.equal(await owners.nth(0).getAttribute('href'), '#u/owner1');
  assert.equal(await owners.nth(1).getAttribute('href'), '#u/owner2');
  assert.equal(await owners.nth(2).getAttribute('href'), null, '내 트리는 나 표시이고 사람 링크가 아니다');
  const footers = await page.locator('.community-card-footer').evaluateAll(nodes => nodes.map(footer => {
    const box = selector => footer.querySelector(selector).getBoundingClientRect();
    const date = footer.querySelector('.community-card-date');
    const counts = box('.community-card-counts');
    return { dateEnd: box('.community-card-date').right, countsStart: counts.left,
      gap: counts.top - box('.community-card-date').bottom, countsEnd: counts.right, footerEnd: footer.getBoundingClientRect().right,
      fullDate: date.clientWidth >= date.scrollWidth - 1 };
  }));
  assert.equal(footers.length, 3);
  for (const footer of footers) {
    assert.ok(footer.dateEnd < footer.countsStart, `날짜와 집계 사이에 틈이 있다 ${JSON.stringify(footer)}`);
    assert.ok(footer.gap < 0 && footer.countsEnd <= footer.footerEnd + 1, '집계는 같은 줄 안에 있다');
    assert.ok(footer.fullDate, '일반 날짜는 말줄이지 않고 전부 읽힌다');
  }
}, { width: 390, height: 844, ownHandle: 'owner3', cards: exploreCards(3).map((card, i) => i === 1 ? { ...card, aiTester: true, publicDisplayName: '화면 예시' } : card) }));

for (const width of [1440, 390]) {
  test(`#2633 보완: 일반·AI·내 트리 정보 높이 ${width}`, browserTest, () => withExploreFixture(async ({ page }) => {
    const cards = page.locator('.community-card');
    assert.equal(await cards.count(), 3);
    await page.evaluate(() => document.fonts.ready);
    await page.locator('.community-card-owner-me, .community-own').first().waitFor({ timeout: 5000 });
    const rows = await cards.evaluateAll(nodes => nodes.map(card => {
      const owner = card.querySelector('.community-card-owner');
      if (!owner) return null;
      const top = selector => card.querySelector(selector).getBoundingClientRect().top - card.getBoundingClientRect().top;
      return { owner: top('.community-card-owner'), ownerHeight: owner.getBoundingClientRect().height, font: getComputedStyle(owner).fontSize,
        story: top('.community-card-story'), date: top('.community-card-date') };
    }));
    assert.ok(rows.every(Boolean), '세 종류 카드 모두 같은 작성자 줄을 사용한다');
    for (const row of rows.slice(1)) {
      for (const key of ['owner', 'ownerHeight', 'story', 'date']) assert.ok(Math.abs(row[key] - rows[0][key]) <= 1, `${key}: ${JSON.stringify(rows)}`);
      assert.equal(row.font, rows[0].font);
    }
  }, { width, height: width === 390 ? 844 : 900, ownHandle: 'owner3', cards: exploreCards(3).map((card, i) => i === 1 ? { ...card, aiTester: true, publicDisplayName: '화면 예시' } : card) }));
}

test('#2633 보완: 주소로 연 판은 초점선 없이 키보드로 연 판만 초점선을 보인다', browserTest, async () => {
  const probe = ({ page }) => page.locator('#community-panel').evaluate(node => {
    const style = getComputedStyle(node);
    return { focus: node.matches(':focus'), visible: node.matches(':focus-visible'), outline: style.outlineWidth, border: style.borderTopWidth };
  });
  const automatic = await withExploreFixture(probe);
  const keyboard = await withExploreFixture(probe, { keyboardEntry: true });
  assert.deepEqual(automatic, {focus: true, visible: false, outline: '0px', border: '0px'}, `주소 진입: ${JSON.stringify(automatic)}`);
  assert.deepEqual(keyboard, {focus: true, visible: true, outline: '2px', border: '0px'}, `키보드 진입: ${JSON.stringify(keyboard)}`);
});

test('#2633 보완: 1920에서 제목·필터·카드 왼쪽이 같다', browserTest, () => withExploreFixture(async ({ page }) => {
  const xs = await page.evaluate(() => ['#community-title', '.community-top-row', '#community-list'].map(s => document.querySelector(s).getBoundingClientRect().left));
  assert.ok(Math.max(...xs) - Math.min(...xs) <= 1, `제목·필터·카드 x: ${xs.join(', ')}`);
}, { width: 1920, height: 1080 }));

test('#2633 보완: 공감·댓글·담긴 횟수 0을 모두 숫자로 보인다', browserTest, () => withExploreFixture(async ({ page }) => {
  const counts = await page.locator('.community-card').first().locator('[data-count-kind]').evaluateAll(nodes => nodes.map(node => [node.dataset.countKind, !!node.querySelector('svg'), node.textContent.trim()]));
  assert.deepEqual(counts, [['heart', true, '0'], ['comment', true, '0'], ['save', true, '0']]);
}, { cards: exploreCards(2).map(card => ({ ...card, saveCount: 0, stats: { ...card.stats, hearts: 0, comments: 0 } })) }));

test('둘러보기 보기를 바꿔도 카드와 목록 요청은 그대로다', browserTest, () => withExploreFixture(async ({ page, reads }) => {
  await page.evaluate(() => { window.savedExploreCards = [...document.querySelectorAll('#community-list .community-card')]; });
  const before = reads.length;
  await page.locator('.community-discover-view-buttons').getByRole('button', { name: '보드', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('#community-list [data-preview-view="board"]'));
  assert.equal(reads.length, before, '보기를 바꿀 때 목록을 다시 요청하지 않는다');
  assert.equal(await page.evaluate(() => window.savedExploreCards.every((node, i) => document.querySelectorAll('#community-list .community-card')[i] === node)), true, '기존 카드 요소가 그대로다');
}));

test('서재의 같은 영상도 선택한 표지 장면을 각각 그린다', browserTest, () => withExploreFixture(async ({ page, context }) => {
  await context.route('https://i.ytimg.com/**', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60"/>' }));
  await page.locator('.community-discover-view-buttons').getByRole('button', { name: '서재', exact: true }).click();
  const art = page.locator('#community-list .community-card [data-preview-view="shelf"]').first();
  await art.waitFor({ state: 'visible' });
  const urls = await art.locator('.community-mini-book img').evaluateAll(images => images.map(image => new URL(image.src).pathname));
  assert.match(urls[0], /\/mq1\.jpg$/);
  assert.match(urls[1], /\/mq2\.jpg$/);
  assert.match(urls[2], /\/mqdefault\.jpg$/, '장면이 없는 옛 자료는 기본 그림을 쓴다');
}, { cards: exploreCards(1).map(card => ({ ...card, previews: { shelf: { trees: [
  {title:'첫 장면',videoId:'00000000001',scene:1}, {title:'둘째 장면',videoId:'00000000001',scene:2}, {title:'옛 자료',videoId:'00000000001'}
] } } })) }));

test('보기 전환 뒤에도 AI 표시를 잃지 않는다', browserTest, () => withExploreFixture(async ({ page }) => {
  const card = page.locator('#community-list .community-card').first();
  assert.match(await card.locator('.community-cover-badges').innerText(), /AI/);
  await page.locator('.community-discover-view-buttons').getByRole('button', { name: '보드', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('#community-list [data-preview-view="board"]'));
  assert.match(await card.locator('.community-discover-card-labels').innerText(), /AI/);
}, { cards: exploreCards(1).map(card => ({ ...card, aiTester: true, previews: { board: { moments: [] } } })) }));

test('둘러보기 이어 보기는 앞 카드를 유지하고 새 카드만 덧붙인다', browserTest, () => withExploreFixture(async ({ page }) => {
  const more = page.locator('#community-more');
  await more.waitFor({ state: 'visible' });
  await page.evaluate(() => {
    window.savedExploreCards = [...document.querySelectorAll('#community-list .community-card')];
    const panel = document.getElementById('community-panel');
    panel.scrollTop = 200;
    window.exploreScroll = panel.scrollTop;
    document.getElementById('community-more').click();
  });
  await page.waitForFunction(() => document.querySelectorAll('#community-list .community-card').length === 18);
  const after = await page.evaluate(() => ({
    same: window.savedExploreCards.every((node, i) => document.querySelectorAll('#community-list .community-card')[i] === node),
    beforeScroll: window.exploreScroll,
    scroll: document.getElementById('community-panel').scrollTop,
    progress: document.querySelector('.community-seen-progress').textContent
  }));
  assert.equal(after.same, true, '앞 카드 요소는 바꾸지 않는다');
  assert.equal(after.scroll, after.beforeScroll, '스크롤 위치는 그대로다');
  assert.match(after.progress, /18개 중 18개 봄/);
}));

test('이어 보기 응답의 겹친 ID는 한 장만 보인다', browserTest, () => withExploreFixture(async ({ page, context }) => {
  const cards = exploreCards(13);
  await context.route('**/api/community/shares?*', route => {
    if (!new URL(route.request().url()).searchParams.get('cursor')) return route.fallback();
    return route.fulfill({ json: { ok: true, items: [cards[0], cards[12], cards[12]], totalVisible: 13, nextCursor: '' } });
  });
  await page.locator('#community-more').click();
  await page.waitForFunction(() => document.querySelectorAll('#community-list .community-card').length >= 13);
  const ids = await page.locator('#community-list .community-card').evaluateAll(cards => cards.map(card => card.dataset.shareId));
  assert.equal(ids.length, 13);
  assert.equal(new Set(ids).size, 13);
}));

test('이어 보기 실패는 앞 카드를 유지하고 같은 쪽을 다시 시도한다', browserTest, () => withExploreFixture(async ({ page, context }) => {
  let fail = true;
  await context.route('**/api/community/shares?*', route => {
    const url = new URL(route.request().url());
    if (fail && url.searchParams.get('cursor')) return route.fulfill({ status: 503, json: { error: { code: 'unavailable' } } });
    return route.fallback();
  });
  await page.evaluate(() => { window.savedExploreCards = [...document.querySelectorAll('#community-list .community-card')]; });
  await page.locator('#community-more').click();
  const retry = page.locator('#community-more');
  await page.getByRole('button', { name: '다시 시도', exact: true }).waitFor({ state: 'visible', timeout: 5000 });
  assert.equal(await page.locator('#community-list .community-card').count(), 12);
  assert.equal(await page.evaluate(() => window.savedExploreCards.every((node, i) => document.querySelectorAll('#community-list .community-card')[i] === node)), true);
  fail = false;
  await retry.click();
  await page.waitForFunction(() => document.querySelectorAll('#community-list .community-card').length === 18);
  assert.equal(await page.evaluate(() => window.savedExploreCards.every((node, i) => document.querySelectorAll('#community-list .community-card')[i] === node)), true);
}));

test('지역 뒤 세계 목록 실패는 잘못된 커서를 쓰지 않고 다시 시도한다', browserTest, () => withExploreFixture(async ({ page, context }) => {
  let fail = true;
  const cards = exploreCards(2);
  await context.route('**/api/community/shares?*', route => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('region') === 'us') return route.fulfill({ json: { ok: true, items: cards.slice(0, 1), totalVisible: 1, nextCursor: 'region-cursor', regionFew: true } });
    if (fail && !url.searchParams.get('region')) return route.fulfill({ status: 503, json: { error: { code: 'unavailable' } } });
    return route.fallback();
  });
  await page.locator('.community-region-scope summary').click();
  await page.locator('.community-region-options [data-region="us"] .community-region-option').first().click();
  const retry = page.locator('#community-more');
  await page.getByRole('button', { name: '다시 시도', exact: true }).waitFor({ state: 'visible', timeout: 5000 });
  assert.match(await page.locator('#community-feedback').innerText(), /불러오지 못했어요/);
  assert.equal(await page.locator('#community-list .community-card').count(), 1, '받은 지역 카드를 유지한다');
  fail = false;
  await retry.click();
  await page.waitForFunction(() => document.querySelectorAll('#community-list .community-card').length > 1);
}));

test('느린 서재 자료를 기다리는 동안 둘러보기 주소와 기존 카드를 유지한다', browserTest, () => withExploreFixture(async ({ page, context }) => {
  let release, intercepted = 0;
  const held = new Promise(resolve => { release = resolve; });
  await context.route('https://i.ytimg.com/**', async route => {
    intercepted++;
    await held;
    return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60"/>' });
  });
  try {
    await page.evaluate(() => { window.savedExploreCard = document.querySelector('#community-list .community-card'); });
    await page.locator('.community-discover-view-buttons').getByRole('button', { name: '서재', exact: true }).click();
    await page.locator('#community-list .community-art-loading').first().waitFor({ state: 'visible', timeout: 5000 });
    assert.ok(intercepted > 0, '서재 그림 요청을 실제로 지연했다');
    assert.equal(await page.evaluate(() => location.hash), '#explore');
    assert.equal(await page.evaluate(() => document.body.classList.contains('community-screen')), true);
    assert.equal(await page.evaluate(() => document.querySelector('#community-list .community-card') === window.savedExploreCard), true, '자료가 늦어도 기존 카드를 유지한다');
    release();
    await page.locator('#community-list [data-preview-view="shelf"]').first().waitFor({ state: 'visible' });
  } finally { release(); }
}, { cards: exploreCards(1).map(card => ({ ...card, previews: { shelf: { trees: [{ title: '시험', videoId: '00000000001' }] } } })) }));

test('그림이 늦으면 기존 카드를 유지하면서 그림 칸에 자리 표시를 보인다', browserTest, () => withExploreFixture(async ({ page, context }) => {
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await context.route('https://i.ytimg.com/**', async route => {
    await held;
    return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60"><rect width="80" height="60" fill="gray"/></svg>' });
  });
  try {
    await page.evaluate(() => { window.savedExploreCard = document.querySelector('#community-list .community-card'); });
    await page.locator('.community-discover-view-buttons').getByRole('button', { name: '보드', exact: true }).click();
    await page.locator('#community-list .community-card .community-art-loading').first().waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await page.evaluate(() => document.querySelector('#community-list .community-card') === window.savedExploreCard), true);
    release();
    await page.waitForFunction(() => [...document.querySelectorAll('#community-list .community-card img')].some(img => img.complete && img.naturalWidth > 0));
  } finally { release(); }
}, { cards: exploreCards(2).map(card => ({ ...card, previews: { board: { moments: [{ videoId: '00000000001', emotion: '설렘', note: '시험' }] } } })) }));

test('보기 그림이 실패하면 카드와 주소를 유지하고 다시 시도한다', browserTest, () => withExploreFixture(async ({ page, context }) => {
  let fail = true;
  await context.route('https://i.ytimg.com/**', route => fail
    ? route.fulfill({ status: 503, body: '' })
    : route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60"><rect width="80" height="60" fill="gray"/></svg>' }));
  await page.evaluate(() => { window.savedExploreCard = document.querySelector('#community-list .community-card'); });
  await page.locator('.community-discover-view-buttons').getByRole('button', { name: '보드', exact: true }).click();
  const card = page.locator('#community-list .community-card').first();
  const failure = card.locator('.community-art-loading');
  await failure.getByRole('button', { name: '다시 시도' }).waitFor({ state: 'visible', timeout: 5000 });
  assert.match(await failure.innerText(), /불러오지 못했어요/);
  assert.equal(new URL(page.url()).hash, '#explore');
  assert.equal(await page.evaluate(() => document.querySelector('#community-list .community-card') === window.savedExploreCard), true);
  fail = false;
  await failure.getByRole('button', { name: '다시 시도' }).click();
  await card.locator('[data-preview-view="board"] img').first().waitFor({ state: 'visible', timeout: 5000 });
  assert.equal(await card.locator('.community-art-loading').count(), 0);
}, { cards: exploreCards(1).map(card => ({ ...card, previews: { board: { moments: [{ videoId: '00000000001', emotion: '설렘', note: '시험' }] } } })) }));

test('표지의 첫 그림이 실패해도 다음 후보가 성공하면 표지를 보인다', browserTest, () => withExploreFixture(async ({ page, context }) => {
  await page.locator('.community-discover-view-buttons').getByRole('button', { name: '보드', exact: true }).click();
  let requests = 0;
  await context.route('https://i.ytimg.com/**', route => {
    requests++;
    return requests === 1 ? route.fulfill({ status: 503, body: '' }) : route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="gray"/></svg>' });
  });
  await page.locator('.community-discover-view-buttons').getByRole('button', { name: '표지', exact: true }).click();
  const card = page.locator('#community-list .community-card').first();
  await card.locator('.community-cover img').waitFor({ state: 'visible', timeout: 5000 });
  assert.ok(requests >= 2, '첫 그림 실패 뒤 다음 후보를 실제로 요청한다');
  assert.equal(await card.locator('.community-art-loading').count(), 0);
}, { cards: exploreCards(1).map(card => ({ ...card, cover: { ...card.cover, type: 'youtube', url: 'https://youtu.be/00000000001', thumbnailUrl: 'https://i.ytimg.com/vi/00000000001/mqdefault.jpg' }, previews: { board: { moments: [] } } })) }));

test('보기 그림이 10초 넘게 준비되지 않으면 다시 시도할 수 있다', browserTest, () => withExploreFixture(async ({ page, context }) => {
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await context.route('https://i.ytimg.com/**', async route => {
    await held;
    return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60"/>' });
  });
  try {
    await page.clock.install();
    await page.evaluate(() => { window.savedExploreCard = document.querySelector('#community-list .community-card'); });
    await page.locator('.community-discover-view-buttons').getByRole('button', { name: '보드', exact: true }).click();
    await page.clock.fastForward(10000);
    const card = page.locator('#community-list .community-card').first();
    const failure = card.locator('.community-art-loading');
    assert.match(await failure.innerText(), /불러오지 못했어요/);
    assert.equal(await failure.getByRole('button', { name: '다시 시도' }).isVisible(), true);
    assert.equal(await page.evaluate(() => document.querySelector('#community-list .community-card') === window.savedExploreCard), true);
    assert.equal(new URL(page.url()).hash, '#explore');
  } finally { release(); }
}, { cards: exploreCards(1).map(card => ({ ...card, previews: { board: { moments: [{ videoId: '00000000001', emotion: '설렘', note: '시험' }] } } })) }));

test('첫 목록이 10초 넘게 지연되면 주소를 유지하고 실패와 다시 시도를 보인다', browserTest, async () => {
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  let release;
  const held = new Promise(resolve => { release = resolve; });
  try {
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== base) return route.abort();
      if (url.pathname === '/api/community/shares') {
        await held;
        return route.fulfill({ json: { ok: true, items: exploreCards(2), totalVisible: 2, nextCursor: '' } });
      }
      if (url.pathname === '/api/workspace') return route.fulfill({ json: { revision: 1, subject: 'fixture-explore', writeSubjectBound: true, state: { version: 1, trees: [], prefs: {} } } });
      if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { ok: true, items: [] } });
      return route.continue();
    });
    const page = await context.newPage();
    await page.goto(`${base}/v41/?account=1#explore`, { waitUntil: 'domcontentloaded' });
    await page.locator('#community-panel[open]').waitFor();
    const failed = page.locator('#stage-loading-failed');
    await failed.waitFor({ state: 'visible', timeout: 13000 });
    assert.match(await failed.innerText(), /불러오지 못했어요/);
    assert.equal(await failed.getByRole('button', { name: '다시 시도' }).isVisible(), true);
    assert.equal(new URL(page.url()).hash, '#explore');
    assert.equal(await page.evaluate(() => document.body.classList.contains('community-screen')), true);
    release();
    await failed.getByRole('button', { name: '다시 시도' }).click();
    await page.locator('#community-list .community-card').first().waitFor({ state: 'visible' });
    assert.equal(new URL(page.url()).hash, '#explore');
  } finally {
    release();
    await context.close();
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

// #2824 B: 사람 단위 둘러보기 — 좁히기 없는 기본 목록은 사람 카드, 전체 범위 맨 위 '팔로우한 사람들' 띠, 팔로우 범위는 사람별 줄 + 카드.
test('#2824 B: 사람 목록을 쓸지와 카드로 바꾸는 규칙', () => {
  assert.equal(peopleRules.peopleMode({ q: '', artist: '', owner: '' }), true, '좁히기가 없으면 사람 단위');
  for (const narrowed of [{ q: '달' }, { artist: '아일릿' }, { owner: 'owner1' }]) assert.equal(peopleRules.peopleMode(narrowed), false, '찾는 말·가수·한 사람으로 좁히면 트리 단위');
  const good = { ok: true, items: [], nextCursor: null, counts: { people: 0 } };
  assert.equal(peopleRules.peopleUsable(good), true);
  assert.equal(peopleRules.peopleUsable({ ok: true, items: [], totalVisible: 0 }), false, '사람 수가 없으면 사람 목록이 아니다');
  assert.equal(peopleRules.peopleFallback(good), '', '쓸 수 있으면 그대로 쓴다');
  assert.equal(peopleRules.peopleFallback({ ok: true, items: [] }), 'always', '다른 모양의 응답이면 이 화면에서는 트리 목록만 쓴다');
  assert.equal(peopleRules.peopleFallback({ ok: false, status: 404 }), 'always', '사람 목록이 없는 서버');
  assert.equal(peopleRules.peopleFallback({ ok: false, status: 405 }), 'always');
  assert.equal(peopleRules.peopleFallback({ ok: false, status: 503 }), 'once', '서버가 이번에만 실패하면 이번만 트리 목록으로');
  assert.equal(peopleRules.peopleFallback({ ok: false, status: 0, code: 'timeout' }), '', '시간 초과·끊김은 지금처럼 실패 안내');
  const row = (handle, shareId, extra = {}) => ({ owner: { handle }, treeCount: 2, fresh: false, lastActivityAt: '2026-11-20T09:00:00.000Z', card: shareId ? { shareId, title: '트리' } : null, ...extra });
  const cards = peopleRules.peopleItems({ items: [row('aaa1', 's1', { fresh: true }), row('aaa1', 's2'), row('bbb2', ''), row('ccc3', 's3', { treeCount: 0 })] });
  assert.deepEqual(cards.map(card => card.shareId), ['s1', 's3'], '사람당 한 장, 카드 없는 줄은 버린다');
  assert.deepEqual(cards[0].person, { handle: 'aaa1', treeCount: 2, fresh: true, lastActivityAt: '2026-11-20T09:00:00.000Z' });
  assert.equal(cards[0].owner.handle, 'aaa1', '카드의 올린 사람은 공개 아이디뿐이다');
  assert.equal(cards[1].person.treeCount, 1, '트리 수가 이상하면 1로 본다');
  assert.deepEqual(peopleRules.uniqueCards([...cards, { shareId: 's1' }, { shareId: 's9', person: { handle: 'ccc3' } }, { shareId: 's10' }]).map(card => card.shareId), ['s1', 's3', 's10'], '이어 붙일 때 같은 트리·같은 사람은 한 번만');
  assert.equal(peopleRules.personInitial('moon_fan'), 'M');
});

const PEOPLE = explorePeople(14);
const FOLLOWS = ['owner2', 'owner5', 'owner9'];
const PEOPLE_TEXT = ['.community-card-person-name', '.community-card-person-count', '.community-card-fresh',
  '.community-follow-strip-title', '.community-follow-strip-count', '.community-follow-chip-name', '.community-follow-person-handle',
  '.community-follow-person-meta', '.community-follow-people-title', '.community-follow-trees-title'];
const peopleTest = { ...browserTest, timeout: 120000 };

// 숫자로 판정한다: 겹침·잘림·틀 밖 0, 누를 자리 44px 이상, 글자 12px 이상, 대비 4.5:1(큰 글자 3:1) 이상.
async function assertPeopleScreen(page, label) {
  await page.evaluate(() => document.fonts.ready);
  assert.deepEqual(await page.evaluate(peopleAudit), [], `${label}: 겹침·잘림·누를 자리`);
  const rows = await scanText(page, { selectors: PEOPLE_TEXT });
  assert.ok(rows.length > 0, `${label}: 잰 글자가 있다`);
  assert.deepEqual(rows.filter(row => row.fs < 12).map(row => `${row.text} ${row.fs}px`), [], `${label}: 글자는 12px 이상`);
  assert.deepEqual(rows.filter(row => row.ratio === null || row.ratio < neededRatio(row)).map(row => `${row.sel} ${row.text} ${row.ratio}:1`), [], `${label}: 글자 대비`);
  // 첫 글자 동그라미는 CSS로 그린 글자라 따로 잰다: 글자 하나, 12px 이상, 동그라미 바탕과의 대비 4.5:1 이상.
  const avatars = await page.locator('#community-panel .community-person-avatar').evaluateAll(nodes => nodes.filter(node => node.getClientRects().length).map(node => {
    const light = text => {
      const parts = (text.match(/-?\d*\.?\d+/g) || []).map(Number), scale = text.startsWith('color(') ? 1 : 255;
      const [r, g, b] = parts.slice(0, 3).map(value => { const c = value / scale; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
      return (parts.length > 3 && parts[3] < 1) ? NaN : 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const style = getComputedStyle(node), ink = light(style.color), paper = light(style.backgroundColor);
    return { letter: getComputedStyle(node, '::before').content, fs: parseFloat(style.fontSize), ratio: Math.round((Math.max(ink, paper) + 0.05) / (Math.min(ink, paper) + 0.05) * 100) / 100 };
  }));
  assert.ok(avatars.length > 0, `${label}: 첫 글자 동그라미가 있다`);
  assert.deepEqual(avatars.filter(item => !/^"[A-Z0-9·]"$/.test(item.letter) || item.fs < 12 || !(item.ratio >= 4.5)), [], `${label}: 첫 글자 동그라미의 글자·크기·대비`);
}
const cardFacts = page => page.locator('#community-list .community-card').evaluateAll(nodes => nodes.map(card => ({
  person: !!card.querySelector('.community-card-person'),
  handle: card.querySelector('.community-card-person-name')?.textContent || '',
  count: card.querySelector('.community-card-person-count')?.textContent || '',
  fresh: card.querySelector('.community-card-fresh')?.textContent || '',
  stacked: card.classList.contains('community-card-stacked'),
  shadow: getComputedStyle(card).boxShadow,
})));

for (const [width, height] of [[1440, 900], [390, 844]]) for (const theme of ['night', 'garden']) {
  test(`#2824 B: 사람 카드·팔로우한 사람들 띠·팔로우 범위 ${width} ${theme}`, peopleTest, () => withExploreFixture(async ({ page, reads, peopleReads }) => {
    const strip = page.locator('.community-follow-strip');
    await strip.waitFor({ timeout: 8000 });
    assert.equal(reads.length, 0, '좁히기가 없으면 트리 목록을 부르지 않는다');
    const facts = await cardFacts(page);
    assert.equal(facts.length, 12, '첫 쪽은 사람 12명');
    const edge = width <= 780 ? '4px 4px 0px 0px' : '6px 6px 0px 0px';
    facts.forEach((fact, i) => {
      assert.equal(fact.person, true, '카드마다 사람 줄이 있다');
      assert.equal(fact.handle, '@owner' + (i + 1), '사람 줄은 @아이디다');
      assert.equal(fact.count, i % 3 ? `트리 ${(i % 3) + 1}개` : '', '트리가 둘 이상일 때만 트리 수를 적는다');
      assert.equal(fact.stacked, i % 3 !== 0, '트리가 둘 이상일 때만 겹친 가장자리');
      assert.equal(fact.shadow.includes(edge), i % 3 !== 0, `겹친 종이 가장자리 그림자(${edge}): ${fact.shadow}`);
      assert.equal(fact.fresh, i % 4 === 0 ? '새로 온 사람' : '', '새로 온 사람만 표시한다');
    });
    assert.deepEqual(await strip.locator('.community-follow-chip-name').allTextContents(), FOLLOWS.map(handle => '@' + handle), '띠에는 내가 팔로우한 사람만');
    assert.equal(await strip.locator('.community-follow-chip').first().getAttribute('href'), '#u/owner2', '칩을 누르면 사람 페이지로 간다');
    assert.match(await strip.locator('.community-follow-strip-title').textContent(), /^팔로우한 사람들\s*3명$/);
    assert.equal(await page.locator('.community-follow-strip [class*="dot"]').count(), 0, '새 순간 점은 두지 않는다');
    assert.match(await page.locator('.community-seen-progress').textContent(), /14명 중 12명 봄/);
    const more = page.locator('#community-more');
    assert.equal((await more.textContent()).trim(), '다음 사람 보기');
    await assertPeopleScreen(page, '전체 범위');
    await more.click();
    await page.waitForFunction(() => document.querySelectorAll('#community-list .community-card').length === 14, null, { timeout: 8000 });
    assert.equal(peopleReads.at(-1).cursor, 'page2', '다음 쪽도 사람 목록으로 받는다');
    assert.match(await page.locator('.community-seen-progress').textContent(), /14명 중 14명 봄/);
    await page.evaluate(() => { location.hash = '#explore?scope=follow'; });
    await page.locator('.community-follow-person').first().waitFor({ timeout: 8000 });
    assert.equal(peopleReads.at(-1).scope, 'follow', '팔로우 범위도 사람 목록으로 받는다');
    assert.deepEqual(await page.locator('.community-follow-person-handle').allTextContents(), FOLLOWS.map(handle => '@' + handle), '사람별 줄');
    assert.match(await page.locator('.community-follow-person-meta').first().textContent(), /^공개 트리 2개 · 마지막 /);
    assert.equal(await page.locator('.community-follow-trees-title').textContent(), '팔로우한 사람들의 대표 트리');
    assert.equal(await strip.count(), 0, '팔로우 범위에는 띠 대신 사람별 줄을 둔다');
    assert.deepEqual((await cardFacts(page)).map(fact => fact.handle), FOLLOWS.map(handle => '@' + handle), '사람당 대표 트리 한 장');
    await page.locator('.community-follow-people').scrollIntoViewIfNeeded();
    await assertPeopleScreen(page, '팔로우 범위');
  }, { width, height, theme, people: PEOPLE, follows: FOLLOWS }));
}

test('#2824 B: 로그아웃 방문도 사람 카드를 보고, 띠와 팔로우 범위는 없다', peopleTest, () => withExploreFixture(async ({ page, reads, peopleReads, followReads }) => {
  assert.equal(await page.evaluate(() => document.body.dataset.member === 'in'), false, '로그아웃 방문이다');
  const facts = await cardFacts(page);
  assert.equal(facts.length, 12);
  assert.ok(facts.every(fact => fact.person), '사람 카드로 본다');
  assert.equal(peopleReads.length >= 1 && reads.length === 0, true, '사람 목록만 부른다');
  await page.waitForTimeout(400);
  assert.equal(await page.locator('.community-follow-strip, .community-follow-people').count(), 0, '팔로우한 사람들 띠가 없다');
  assert.equal(await page.locator('.community-people-top').isHidden(), true);
  assert.equal(await page.locator('.community-tree-scope').isHidden(), true, '팔로우 범위 고르기도 없다');
  assert.equal(followReads.length, 0, '로그아웃이면 팔로우 목록을 묻지 않는다');
  await assertPeopleScreen(page, '로그아웃');
}, { width: 390, height: 844, people: PEOPLE, follows: FOLLOWS, member: false }));

test('#2824 B: 로그인했어도 팔로우 0명이면 띠가 없다', peopleTest, () => withExploreFixture(async ({ page, followReads }) => {
  await page.waitForFunction(() => document.querySelectorAll('#community-list .community-card-person').length === 12, null, { timeout: 8000 });
  for (let i = 0; i < 20 && !followReads.length; i += 1) await page.waitForTimeout(100);
  assert.ok(followReads.length >= 1, '로그인하면 팔로우 목록을 한 번 묻는다');
  await page.waitForTimeout(300);
  assert.equal(await page.locator('.community-follow-strip').count(), 0);
  assert.equal(await page.locator('.community-people-top').isHidden(), true);
}, { people: PEOPLE, follows: [] }));

test('#2824 B: 찾으면 트리 카드로 돌아가고 띠를 내린다', peopleTest, () => withExploreFixture(async ({ page, reads }) => {
  await page.locator('.community-follow-strip').waitFor({ timeout: 8000 });
  await page.locator('.community-search-toggle').click();
  await page.locator('#community-query').fill('공개');
  await page.locator('#community-query').press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('#community-list .community-card').length > 0 && !document.querySelector('#community-list .community-card-person'), null, { timeout: 8000 });
  assert.ok(reads.length >= 1, '찾는 말은 트리 목록으로 받는다');
  assert.equal(await page.locator('#community-list .community-card-people, #community-list .community-card-fresh').count(), 0, '트리 카드에는 사람 카드 표시가 없다');
  assert.equal(await page.locator('.community-people-top').isHidden(), true, '좁히면 띠를 내린다');
  assert.equal((await page.locator('#community-more').textContent()).trim(), '다음 공개 트리 보기');
  assert.match(await page.locator('.community-seen-progress').textContent(), /개 중 \d+개 봄/);
}, { people: PEOPLE, follows: FOLLOWS }));

test('#2824 B: 영어 화면도 겹치거나 잘리지 않는다 (390)', peopleTest, () => withExploreFixture(async ({ page }) => {
  const strip = page.locator('.community-follow-strip');
  await strip.waitFor({ timeout: 8000 });
  assert.match(await strip.locator('.community-follow-strip-title').textContent(), /^People you follow\s*3$/);
  const facts = await cardFacts(page);
  assert.equal(facts[1].count, '2 trees');
  assert.equal(facts[0].fresh, 'New here');
  assert.equal((await page.locator('#community-more').textContent()).trim(), 'Show more people');
  assert.match(await page.locator('#community-feedback').textContent(), /Found 14 people with public trees\./);
  assert.match(await page.locator('.community-seen-progress').textContent(), /Seen 12 of 14 people/);
  await assertPeopleScreen(page, '영어 전체 범위');
  await page.evaluate(() => { location.hash = '#explore?scope=follow'; });
  await page.locator('.community-follow-person').first().waitFor({ timeout: 8000 });
  assert.equal(await page.locator('.community-follow-trees-title').textContent(), 'Featured trees from people you follow');
  await page.locator('.community-follow-people').scrollIntoViewIfNeeded();
  await assertPeopleScreen(page, '영어 팔로우 범위');
}, { width: 390, height: 844, theme: 'garden', people: PEOPLE, follows: FOLLOWS, lang: 'en' }));

// #2869: 사람 목록의 한마디(bio)를 사람 카드에 한 줄로 보여 준다 — 숨김·빈 값은 그리지 않는다.
test('#2869 사람 목록 한마디: bio만 옮기고 숨김·빈 값은 버린다(순수 규칙)', () => {
  const row = (handle, extra = {}) => ({
    owner: { handle }, treeCount: 1, fresh: false, lastActivityAt: '2026-11-20T09:00:00.000Z',
    card: { shareId: 'share-' + handle, title: '대표 트리' }, ...extra
  });
  const cards = peopleRules.peopleItems({ items: [
    row('with', { bio: '  계절별 노래를 모아요  ' }),
    row('hidden', { bio: '숨긴 한마디', bioHidden: true }),
    row('none', { bio: null }),
    row('blank', { bio: '   ' }),
    row('line', { bio: '첫 줄\n둘째 줄' })
  ] });
  assert.equal(cards[0].person.bio, '계절별 노래를 모아요', '앞뒤 공백을 정리해 한마디를 옮긴다');
  for (const i of [1, 2, 3]) assert.equal('bio' in cards[i].person, false, `숨김·빈 값은 bio를 싣지 않는다 (${i})`);
  assert.equal(cards[4].person.bio, '첫 줄 둘째 줄', '줄바꿈은 한 줄 공백으로 합친다');
});

const BIO_LONG = '무대 직캠과 노래를 계절별로 정리해 두고 새 영상이 올라오면 가장 먼저 담아요';
const BIO_PEOPLE = explorePeople(4).map((row, i) => ({
  ...row,
  bio: i === 0 ? '계절별 노래를 모아요' : i === 1 ? BIO_LONG : i === 2 ? '숨긴 한마디' : null,
  ...(i === 2 ? { bioHidden: true } : {})
}));
for (const [width, height] of [[1280, 900], [390, 844]]) for (const lang of ['', 'en']) {
  test(`#2869 사람 카드 한마디 표시·한 줄 말줄임·숨김 ${width} ${lang || 'ko'}`, { skip: REQUIRE ? false : skip, timeout: 120000 }, () => withExploreFixture(async ({ page }) => {
    await page.evaluate(() => document.fonts.ready);
    const facts = await page.locator('#community-list .community-card').evaluateAll(nodes => nodes.map(card => {
      const bio = card.querySelector('.community-card-bio');
      if (!bio) return { has: false, owner: card.querySelector('.community-card-person-name')?.textContent || '' };
      const cs = getComputedStyle(bio), r = bio.getBoundingClientRect(), lineHeight = parseFloat(cs.lineHeight) || 0;
      return {
        has: true, owner: card.querySelector('.community-card-person-name')?.textContent || '',
        text: bio.textContent, whiteSpace: cs.whiteSpace, textOverflow: cs.textOverflow,
        overflowX: cs.overflowX, fontSize: parseFloat(cs.fontSize), lines: lineHeight ? Math.round(r.height / lineHeight) : 0,
        scrollW: bio.scrollWidth, clientW: bio.clientWidth,
        inside: r.left >= card.getBoundingClientRect().left - 1 && r.right <= card.getBoundingClientRect().right + 1
      };
    }));
    assert.equal(facts.length, 4, '사람 카드 4장');
    assert.deepEqual(facts.map(f => f.has), [true, true, false, false], '한마디가 있는 사람만 그리고 숨김·빈 값은 그리지 않는다');
    assert.equal(facts[0].text, '계절별 노래를 모아요');
    assert.equal(facts[1].text, BIO_LONG);
    for (const fact of facts.filter(f => f.has)) {
      assert.equal(fact.whiteSpace, 'nowrap', '한 줄 유지');
      assert.equal(fact.overflowX, 'hidden', '넘치는 글자 숨김');
      assert.equal(fact.textOverflow, 'ellipsis', '넘치면 말줄임');
      assert.equal(fact.lines, 1, '한 줄 높이');
      assert.ok(fact.fontSize >= 12, '글자 12px 이상');
      assert.equal(fact.inside, true, '카드 밖으로 넘치지 않는다');
    }
    assert.ok(facts[1].scrollW > facts[1].clientW, '긴 한마디는 말줄임으로 잘린다');
    const rows = await scanText(page, { selectors: ['.community-card-bio'] });
    assert.ok(rows.length >= 2, '한마디 글자를 쟀다');
    assert.deepEqual(rows.filter(row => row.fs < 12 || row.ratio === null || row.ratio < neededRatio(row)).map(row => `${row.text} ${row.fs}px ${row.ratio}:1`), [], '한마디 글자 크기·대비');
    const overflow = await page.evaluate(() => Math.max(document.documentElement.scrollWidth - innerWidth, document.querySelector('#community-panel').scrollWidth - document.querySelector('#community-panel').clientWidth));
    assert.equal(overflow, 0, '가로 넘침 0');
  }, { width, height, lang, people: BIO_PEOPLE, cards: exploreCards(4), follows: [] }));
}

// #2870: 로그인한 내 사람 카드의 '나' 주인 줄은 내 사람 페이지(#u/<내 공개 아이디>)로 가고, 카드 본문은 그대로 대표 트리 방문으로 간다.
for (const [width, height] of [[1280, 900], [390, 844]]) for (const lang of ['', 'en']) {
  test(`#2870 내 사람 카드 주인 줄 링크 ${width} ${lang || 'ko'}`, { skip: REQUIRE ? false : skip, timeout: 120000 }, () => {
    const cards = exploreCards(3), ownShare = cards[2].shareId;
    return withExploreFixture(async ({ page }) => {
      await page.locator('#community-list .community-card-owner-me').first().waitFor({ timeout: 8000 });
      const ownCard = page.locator('#community-list .community-card').filter({ has: page.locator('.community-card-owner-me') });
      assert.equal(await ownCard.count(), 1, '내 사람 카드 한 장');
      const owner = ownCard.locator('.community-card-owner');
      const info = await owner.evaluate(el => ({ tag: el.tagName, href: el.getAttribute('href'), text: el.textContent.replace(/\s+/g, ' ').trim() }));
      assert.equal(info.tag, 'A', '내 카드의 주인 줄도 링크다');
      assert.equal(info.href, '#u/owner3', '내 사람 페이지 주소(#u/<내 공개 아이디>)');
      assert.ok(info.text.includes(lang === 'en' ? 'Me' : '나'), `주인 줄에 ${lang === 'en' ? 'Me' : '나'} 표시: ${info.text}`);
      // 카드 본문을 누르면 지금처럼 대표 트리 방문으로 간다.
      await ownCard.click({ position: { x: 20, y: 20 } });
      await page.waitForFunction(() => location.hash.startsWith('#visit/') && window.LT41?.visitReadOnly === true, null, { timeout: 8000 });
      assert.equal(await page.evaluate(() => location.hash), `#visit/${ownShare}/tree`, '카드 본문 클릭은 대표 트리 방문으로 간다');
      // 뒤로 가서 이번에는 '나' 주인 줄을 누르면 사람 페이지로 간다.
      await page.goBack({ waitUntil: 'domcontentloaded' });
      await page.locator('#community-panel[open]').waitFor({ state: 'visible', timeout: 8000 });
      await page.waitForFunction(() => document.querySelectorAll('#community-list .community-card-owner-me').length === 1, null, { timeout: 8000 });
      await page.locator('#community-list .community-card-owner-me').click();
      await page.waitForFunction(() => location.hash === '#u/owner3', null, { timeout: 8000 });
      assert.equal(await page.evaluate(() => location.hash), '#u/owner3', '주인 줄 클릭은 내 사람 페이지로 간다');
    }, { width, height, lang, cards, people: explorePeople(3), ownHandle: 'owner3', follows: [], member: true });
  });
}

// #3074: 목록이 다시 그려지는 순간에 눌러도 방문 화면이 열린다(누름이 사라지지 않는다).
test("#3074 목록이 다시 그려지는 순간 눌러도 방문 화면이 열린다", browserTest, () => withExploreFixture(async ({ page }) => {
  const card = page.locator("#community-list .community-card").first();
  const box = await card.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  // 누른 채로 목록을 다시 그린다(정렬을 바꿔 새 목록을 받는다).
  await page.evaluate(() => {
    const select = document.getElementById("community-sort");
    if (select) { select.value = select.options[1]?.value || select.value; select.dispatchEvent(new Event("change", { bubbles: true })); }
  });
  await page.waitForTimeout(80);
  await page.mouse.up();
  await page.waitForFunction(() => location.hash.startsWith("#visit/") && window.LT41?.visitReadOnly === true, null, { timeout: 8000 });
  assert.match(await page.evaluate(() => location.hash), /^#visit\//, "다시 그려지는 순간에 눌러도 방문 화면이 열린다");
}));

// #3074: 공유 읽기가 실패하면 안내와 [다시 시도]가 나오고, 누르면 방문 화면이 열린다.
test("#3074 공유 읽기가 실패하면 안내와 다시 시도가 나온다", browserTest, () => withExploreFixture(async ({ page, context }) => {
  let fail = true;
  await context.route("**/api/public/visits/**", route => fail
    ? route.fulfill({ status: 500, json: { error: { code: "server_error" } } })
    : route.fallback());
  await page.locator("#community-list .community-card").first().click();
  const retry = page.locator("#empty-share-retry");
  await retry.waitFor({ state: "visible", timeout: 8000 });
  assert.match(await page.locator("#empty h1").innerText(), /불러오지 못했어요/);
  fail = false;
  await retry.click();
  await page.waitForFunction(() => location.hash.startsWith("#visit/") && window.LT41?.visitReadOnly === true, null, { timeout: 8000 });
  await page.waitForFunction(() => document.getElementById("empty")?.hidden === true, null, { timeout: 8000 });
  assert.equal(await page.locator("#empty").isVisible(), false, "다시 시도로 방문 화면이 열리면 안내가 사라진다");
}));

// #3074: 카드를 누르면 곧바로 여는 중 안내가 보이고 둘러보기 창이 닫힌다(응답을 기다리는 동안).
test("#3074 카드를 누르면 바로 여는 중 안내가 보인다", browserTest, () => withExploreFixture(async ({ page, context }) => {
  await context.route("**/api/public/visits/**", async route => {
    await new Promise(resolve => setTimeout(resolve, 1200));
    await route.fallback();
  });
  await page.locator("#community-list .community-card").first().click();
  await page.waitForFunction(() => location.hash.startsWith("#visit/"), null, { timeout: 8000 });
  const loading = await page.evaluate(() => ({
    panelOpen: !!document.querySelector("#community-panel")?.open,
    emptyShown: document.getElementById("empty")?.hidden === false,
    title: document.querySelector("#empty h1")?.textContent || ""
  }));
  assert.equal(loading.panelOpen, false, "누르면 둘러보기 창이 닫힌다");
  assert.equal(loading.emptyShown, true, "여는 동안 안내 화면이 보인다");
  assert.match(loading.title, /펼치고 있어요/, "여는 중 안내 문구가 보인다");
  await page.waitForFunction(() => window.LT41?.visitReadOnly === true, null, { timeout: 8000 });
}));

// #3074: 누름을 버리는 경우 — 오른쪽·가운데 단추, 밖으로 끌어 떼기, 스크롤, 길게 누르기, Ctrl+누름은 열지 않는다.
// 누른 카드가 화면에서 사라졌을 때만 뗀 자리에서 대신 연다.
const pressCard = async (page, options = {}) => {
  const card = page.locator("#community-list .community-card").first();
  const box = await card.boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down(options);
  return { x, y, box };
};
const stillExplore = async page => {
  await page.waitForTimeout(400);
  return (await page.evaluate(() => location.hash)) === "#explore";
};

test("#3074 오른쪽·가운데 단추로 누르면 열지 않는다", browserTest, () => withExploreFixture(async ({ page }) => {
  await pressCard(page, { button: "right" });
  await page.mouse.up({ button: "right" });
  assert.equal(await stillExplore(page), true, "오른쪽 단추로 누르면 열지 않는다");
  await pressCard(page, { button: "middle" });
  await page.mouse.up({ button: "middle" });
  assert.equal(await stillExplore(page), true, "가운데 단추로 누르면 열지 않는다");
}));

test("#3074 누른 채 카드 밖으로 끌어 떼면 열지 않는다", browserTest, () => withExploreFixture(async ({ page }) => {
  const { x, y } = await pressCard(page);
  await page.mouse.move(x + 200, y + 200, { steps: 6 });
  await page.mouse.up();
  assert.equal(await stillExplore(page), true, "밖으로 끌어 떼면 열지 않는다");
}));

test("#3074 누른 채 스크롤하면 열지 않는다", browserTest, () => withExploreFixture(async ({ page }) => {
  const { x, y } = await pressCard(page);
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(120);
  await page.mouse.move(x, y);
  await page.mouse.up();
  assert.equal(await stillExplore(page), true, "스크롤하면 열지 않는다");
}));

test("#3074 카드가 그대로일 때 1초 누름은 열린다", browserTest, () => withExploreFixture(async ({ page }) => {
  const { x, y } = await pressCard(page);
  await page.waitForTimeout(1000);
  await page.mouse.up();
  await page.waitForFunction(() => location.hash.startsWith("#visit/") && window.LT41?.visitReadOnly === true, null, { timeout: 8000 });
  assert.match(await page.evaluate(() => location.hash), /^#visit\//, "천천히 누른 평소 click 도 열린다");
}));

test("#3074 카드가 그대로일 때 Ctrl 을 누른 채 누르면 열린다", browserTest, () => withExploreFixture(async ({ page }) => {
  const card = page.locator("#community-list .community-card").first();
  const box = await card.boundingBox();
  await page.keyboard.down("Control");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.up();
  await page.keyboard.up("Control");
  await page.waitForFunction(() => location.hash.startsWith("#visit/") && window.LT41?.visitReadOnly === true, null, { timeout: 8000 });
  assert.match(await page.evaluate(() => location.hash), /^#visit\//, "평소 click 은 보조 키와 상관없이 열린다");
}));

// #3074: 다시 그리는 순간의 1초 누름·Ctrl 누름은 대신 열지 않는다.
test("#3074 다시 그리는 순간의 1초 누름은 대신 열지 않는다", browserTest, () => withExploreFixture(async ({ page }) => {
  const card = page.locator("#community-list .community-card").first();
  const box = await card.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.evaluate(() => {
    const select = document.getElementById("community-sort");
    if (select) { select.value = select.options[1]?.value || select.value; select.dispatchEvent(new Event("change", { bubbles: true })); }
  });
  await page.waitForTimeout(1000);
  await page.mouse.up();
  assert.equal(await stillExplore(page), true, "다시 그리는 순간의 1초 누름은 대신 열지 않는다");
}));

test("#3074 다시 그리는 순간의 Ctrl 누름은 대신 열지 않는다", browserTest, () => withExploreFixture(async ({ page }) => {
  const card = page.locator("#community-list .community-card").first();
  const box = await card.boundingBox();
  await page.keyboard.down("Control");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.evaluate(() => {
    const select = document.getElementById("community-sort");
    if (select) { select.value = select.options[1]?.value || select.value; select.dispatchEvent(new Event("change", { bubbles: true })); }
  });
  await page.waitForTimeout(80);
  await page.mouse.up();
  await page.keyboard.up("Control");
  assert.equal(await stillExplore(page), true, "다시 그리는 순간의 Ctrl 누름은 대신 열지 않는다");
}));

// #3074: 다시 그려지는 순간에 누르면 한 번만 열린다(20번).
test("#3074 다시 그려지는 순간 누름은 한 번만 연다 (20번)", { skip: REQUIRE ? false : skip, timeout: 240000 }, () => withExploreFixture(async ({ page, context }) => {
  let visits = 0;
  await context.route("**/api/public/visits/**", route => { visits += 1; return route.fallback(); });
  for (let round = 0; round < 20; round += 1) {
    visits = 0;
    await page.goto(page.url().split("#")[0] + "#explore", { waitUntil: "domcontentloaded" });
    await page.locator("#community-panel[open] #community-list .community-card").first().waitFor({ timeout: 15000 });
    const card = page.locator("#community-list .community-card").first();
    const box = await card.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.evaluate(() => {
      const select = document.getElementById("community-sort");
      if (select) { select.value = select.options[1]?.value || select.value; select.dispatchEvent(new Event("change", { bubbles: true })); }
    });
    await page.waitForTimeout(80);
    await page.mouse.up();
    await page.waitForFunction(() => location.hash.startsWith("#visit/") && window.LT41?.visitReadOnly === true, null, { timeout: 8000 });
    await page.waitForTimeout(200);
    assert.equal(visits, 1, round + "번째: 방문 화면이 한 번만 열린다(방문 요청 " + visits + "번)");
  }
}));
