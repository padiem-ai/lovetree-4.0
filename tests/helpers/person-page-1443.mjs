// #1443 1단계 개인 페이지 화면 시험 — 둘러보기 순간 보기 시험 입구(CI 화면 잡)에서 함께 돈다.
// 공개 범위 자체는 서버 시험(tests/community-service.test.mjs)이 고정한다. 여기서는 화면 결과를 수치로 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './screen-audit.mjs';
import { createTree } from '../../public/v41/domain.mjs';

const REQUIRE = process.env.LT_MOMENTS_1025_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 개인 페이지 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 개인 페이지 시험을 건너뜀'; }
if (REQUIRE && !existsSync(new URL('../../dist/v41/home.html', import.meta.url))) skip = '빌드 결과가 없어 개인 페이지 시험을 건너뜀';

const THUMB = route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><rect width="480" height="360" fill="#2b4565"/><circle cx="240" cy="160" r="90" fill="#edcfaa"/></svg>' });
const VIDEOS = ['p001111111a', 'p002222222b', 'p003333333c'];
const SHARES = VIDEOS.map((_, i) => 'pshare' + String(i).padStart(18, '0'));

// #2504: total(최근 6개 밖의 순간까지 센 수)가 6보다 크면 '순간 모두 보기' 표식과 이어 받을 쪽(_more)을 함께 준다 — 12개씩.
function personBody(handle, count, { total = 0, followers = null } = {}) {
  const trees = Array.from({ length: count }, (_, i) => ({
    shareId: 'tree' + String(i).padStart(20, '0'), title: '공개 트리 ' + (i + 1), subject: '좋아하는 대상',
    momentCount: 3 + i, view: ['book', 'board', 'network'][i % 3], lastMomentDate: '2026-11-0' + (1 + (i % 9)),
    cover: i % 2 ? { thumbnailUrl: '', type: '', vertical: false } : { thumbnailUrl: `https://i.ytimg.com/vi/${VIDEOS[i % 3]}/mqdefault.jpg`, type: 'youtube', vertical: false }
  }));
  const moments = Array.from({ length: Math.min(6, count * 3) }, (_, i) => ({
    shareId: trees[i % count].shareId, momentId: 'm-public-' + (i + 1), title: '최근 순간 ' + (i + 1), treeTitle: trees[i % count].title, date: '2025-0' + (i + 1) + '-01',
    thumbnail: i === 2 ? '' : `https://i.ytimg.com/vi/${VIDEOS[i % 3]}/${i % 2 ? 'oardefault' : 'mqdefault'}.jpg`, vertical: i % 2 === 1
  }));
  const person = { handle, treeCount: count, lastMomentDate: '2026-11-30', momentCount: total || moments.length };
  if (Array.isArray(followers)) { person.followerCount = followers.length; person.followers = followers; }
  const body = { person, trees, moments };
  if (total > moments.length) {
    const rest = Array.from({ length: total - moments.length }, (_, i) => ({
      shareId: trees[i % count].shareId, momentId: 'm-more-' + (i + 1), title: '더 본 순간 ' + (i + 1), treeTitle: trees[i % count].title, date: '2025-0' + (1 + (i % 9)) + '-02',
      thumbnail: `https://i.ytimg.com/vi/${VIDEOS[i % 3]}/mqdefault.jpg`, vertical: false
    }));
    body.momentsCursor = 'cur-1';
    body._more = { 'cur-1': { moments: rest.slice(0, 12), nextCursor: rest.length > 12 ? 'cur-2' : '' }, 'cur-2': { moments: rest.slice(12, 24), nextCursor: '' } };
  }
  return body;
}
function ownerVisitBody(handle) {
  const tree = createTree({ subject: '방문 주인', title: '방문 트리', date: '2026-11-20', note: '방문 시험', emotion: '설렘', url: 'https://www.youtube.com/watch?v=' + VIDEOS[0] });
  const second = createTree({ subject: '방문 주인', title: '두 번째 방문 트리', date: '2026-11-21', note: '두 번째', emotion: '설렘', url: 'https://www.youtube.com/watch?v=' + VIDEOS[1] });
  second.title = '두 번째 방문 트리';
  const shareId = 'vshare' + '0'.repeat(18), secondShare = 'vshare' + '1'.repeat(18);
  const shelf = [
    { shareId, title: tree.title, openView: 'tree', momentCount: tree.moments.length, owner: { handle }, cover: { thumbnailUrl: '', type: '', vertical: false } },
    { shareId: secondShare, title: second.title, openView: 'book', momentCount: second.moments.length, owner: { handle }, cover: { thumbnailUrl: '', type: '', vertical: false } }
  ];
  return { handle, body: {
    visit: { shareId, view: 'shelf', ownerHandle: handle, owner: { handle, followerCount: 3 }, entryMomentId: tree.moments[0].id,
      prefs: { theme: 'garden', dateStyle: 'dot', titleDisplay: 'both', bookDisplay: 'auto', shelfView: 'shelf', treeChipOrder: [] } },
    tree, shelf
  }, second: {
    visit: { shareId: secondShare, view: 'book', ownerHandle: handle, entryMomentId: second.moments[0].id,
      prefs: { theme: 'garden', dateStyle: 'dot', titleDisplay: 'both', bookDisplay: 'auto', shelfView: 'shelf', treeChipOrder: [] } },
    tree: second, shelf
  } };
}
const shortsRows = VIDEOS.map((videoId, i) => ({
  id: 'pm-' + videoId, videoId, shareId: SHARES[i], owner: { handle: 'gardener-4821' }, treeTitle: '쇼츠 트리 ' + (i + 1),
  title: '세로 순간 ' + (i + 1), url: 'https://www.youtube.com/shorts/' + videoId, thumbnail: `https://i.ytimg.com/vi/${videoId}/oardefault.jpg`,
  note: '', emotion: '설렘', date: '2026-11-20', keywords: [], aiTester: false, startSeconds: null, endSeconds: null
}));

// #1443 3단계: 둘러보기에서 들어가는 방문 화면 응답 — 트리 아이디는 공유 아이디, 순간 아이디는 쇼츠 줄과 같다.
function shortsVisitBody(row, view = 'book') {
  const tree = createTree({ subject: '쇼츠 주인', date: '2026-11-20', note: '', emotion: '설렘', url: row.url });
  tree.id = row.shareId; tree.title = row.treeTitle;
  tree.moments[0] = { ...tree.moments[0], id: row.id, title: row.title };
  return { visit: { shareId: row.shareId, view, entryMomentId: row.id, prefs: {}, owner: { handle: 'gardener-4821' } }, tree, shelf: [] };
}

async function openContext(browser, base, { width, height, theme, people = {}, share = null, visit = null, visits = {}, calls = [] }) {
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce', isMobile: width < 500, hasTouch: width < 500 });
  await ctx.addInitScript(value => { try { localStorage.setItem('lt41.theme', value); } catch {} }, theme);
  await ctx.route('**/*', route => {
    const url = new URL(route.request().url()), path = url.pathname, method = route.request().method();
    const json = (body, status = 200) => route.fulfill({ status, json: body });
    if (url.origin !== base) return url.hostname === 'i.ytimg.com' ? THUMB(route) : route.abort();
    if (path.startsWith('/api/')) calls.push(method + ' ' + path);
    if (visit && path === '/api/public/people/' + visit.handle + '/visit') return json(visit.body);
    if (path.startsWith('/api/public/visits/') && visits[decodeURIComponent(path.split('/').pop())]) return json(visits[decodeURIComponent(path.split('/').pop())]);
    if (visit && visit.second && path === '/api/public/visits/' + visit.second.visit.shareId) return json(visit.second);
    if (visit && path === '/api/public/visits/' + visit.body.visit.shareId) return json(visit.body);
    // #2504: 사람 페이지 '순간 모두 보기' — 표식(cursor)마다 준비한 쪽을 준다. 없는 표식·없는 사람은 400.
    const morePath = /^\/api\/public\/people\/([^/]+)\/moments$/.exec(path);
    if (morePath && method === 'GET') {
      const owner = decodeURIComponent(morePath[1]).toLowerCase(), cursor = url.searchParams.get('cursor') || '';
      calls.push('CURSOR ' + owner + ' ' + cursor);
      const answer = people[owner]?._more?.[cursor];
      return answer ? json({ handle: owner, momentCount: people[owner].person.momentCount, ...answer }) : json({ error: { code: 'invalid_cursor', message: '순간을 이어서 불러오지 못했어요.' } }, 400);
    }
    if (path.startsWith('/api/public/people/')) {
      const body = people[decodeURIComponent(path.split('/').pop()).toLowerCase()];
      return body ? json(body) : json({ error: { code: 'person_not_found', message: '없는 페이지예요.' } }, 404);
    }
    if (path === '/api/account') return json({}, 401);
    if (share && path === '/api/public/shares/' + share.id) return json({ share: { id: share.id, view: 'book', owner: { handle: share.handle }, entryMomentId: share.tree.moments[0].id }, tree: share.tree });
    // #1443 3단계: 공유 주소(#share/…)는 방문 화면 구조로 열려 방문 읽기를 쓴다.
    if (share && path === '/api/public/visits/' + share.id) return json({ visit: { shareId: share.id, view: 'book', owner: { handle: share.handle }, entryMomentId: share.tree.moments[0].id, prefs: {} }, tree: { ...share.tree, id: share.id }, shelf: [] });
    if (path === '/api/community/shares') {
      const owner = url.searchParams.get('owner');
      const body = owner && people[owner];
      const items = body ? body.trees.map(tree => ({ ...tree, owner: { handle: owner }, stats: {}, cover: { ...tree.cover, momentId: 'm' } })) : [];
      return json({ items: items.slice(0, Number(url.searchParams.get('limit')) || 12), totalVisible: items.length, groups: [], ...(owner ? { owner: { handle: owner, treeCount: items.length, exploreUrl: '#explore?owner=' + owner } } : {}) });
    }
    if (path === '/api/public/moments') {
      const excludes = (url.searchParams.get('exclude') || '').split(',');
      const rows = shortsRows.filter(row => !excludes.includes(row.videoId));
      return json({ items: rows, total: rows.length, groups: [] });
    }
    if (path.startsWith('/api/')) return json({ items: [], comments: [] });
    return route.continue();
  });
  return ctx;
}

// 개인 페이지 칸 안의 수치: 가로 넘침, 누를 수 있는 것의 크기, 12px 미만 글자, 화면 글자의 undefined·null·NaN.
function pageMetrics(page) {
  return page.evaluate(() => {
    const dialog = document.getElementById('person-page');
    const shown = el => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
    const targets = [...dialog.querySelectorAll('a,button')].filter(shown).map(el => {
      const box = el.getBoundingClientRect();
      return { name: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30), width: Math.round(box.width), height: Math.round(box.height), right: Math.round(box.right), node: el };
    });
    const textNodes = [...dialog.querySelectorAll('*')].filter(el => shown(el) && [...el.childNodes].some(node => node.nodeType === 3 && node.textContent.trim()));
    return {
      open: dialog.open,
      docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      dialogOverflow: dialog.scrollWidth - dialog.clientWidth,
      small: targets.filter(target => target.width < 44 || target.height < 44),
      outside: targets.filter(target => target.right > window.innerWidth && !dialog.querySelector('.person-tree-list')?.contains(target.node)),
      tinyText: textNodes.filter(el => parseFloat(getComputedStyle(el).fontSize) < 12).map(el => el.textContent.trim().slice(0, 20)),
      badText: /undefined|null|NaN/.test(dialog.innerText)
    };
  });
}

test('#1443 개인 페이지: 공개 트리·최근 순간·단추, 로그아웃 팔로우 안내, 없는 페이지 — 누름 44px·가로 넘침 0 (1440·390·360 × 밤·정원)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const people = { tree_keeper: personBody('tree_keeper', 8, { total: 20, followers: ['alpha_fan', 'beta_fan'] }), more_fail: { ...personBody('more_fail', 3, { total: 9 }), _more: {} } };
  let browser;
  try {
    browser = await chromium.launch({ headless: true, args: ['--lt-person-1443'] });
    for (const [width, height] of [[1440, 900], [390, 844], [360, 800]]) for (const theme of ['night', 'garden']) {
      const calls = [];
      const ctx = await openContext(browser, base, { width, height, theme, people, calls });
      try {
        const page = await ctx.newPage();
        await page.goto(base + '/v41/#u/tree_keeper', { waitUntil: 'load' });
        const dialog = page.locator('#person-page');
        await dialog.locator('#person-title').getByText('@tree_keeper', { exact: true }).waitFor({ timeout: 20000 });
        await dialog.locator('.person-follow:not([hidden])').waitFor({ timeout: 15000 });
        assert.match(await dialog.locator('.person-summary').innerText(), /^공개 트리 8개 · 팔로워 2명 · 순간 20개 · 마지막 순간 (?:2026년 )?11월 30일$/);
        // #3001: 팔로워 목록은 공개 아이디만 사람 페이지 링크로 보인다.
        assert.equal(await dialog.locator('#person-followers-title .person-section-count').innerText(), '2');
        assert.deepEqual(await dialog.locator('.person-follower-link').evaluateAll(nodes => nodes.map(node => [node.textContent, node.getAttribute('href')])), [['@alpha_fan', '#u/alpha_fan'], ['@beta_fan', '#u/beta_fan']]);
        assert.equal(await dialog.locator('.person-intro').innerText(), '좋아하는 대상의 무대를 모읍니다.', '#2504 소개 한 줄은 트리의 좋아하는 대상을 모은 문장');
        // #2824 D: 주인이 대표를 고르지 않았으면 서버 목록 첫 트리(최근 활동)가 대표 카드로 올라가고, 나머지 7그루가 '다른 공개 트리'다.
        assert.equal(await dialog.locator('.person-rep-card').getAttribute('href'), '#share/' + people.tree_keeper.trees[0].shareId + '/book');
        assert.equal(await dialog.locator('.person-rep-label').innerText(), '최근에 순간을 담은 트리');
        assert.equal(await dialog.locator('.person-tree-link').count(), 7);
        assert.equal(await dialog.locator('.person-tree-link').first().getAttribute('href'), '#share/' + people.tree_keeper.trees[1].shareId + '/board');
        assert.equal(await dialog.locator('.person-moment').count(), 6);
        assert.equal(await dialog.locator('.person-moment').first().getAttribute('href'), '#share/' + people.tree_keeper.trees[0].shareId + '/book?moment=m-public-1');
        // #2504 C안: 트리 카드 줄이 위, 최근 순간 격자가 아래. 1440은 트리 4열·순간 3열, 휴대폰은 트리 가로 넘김·순간 2열.
        const layout = await dialog.evaluate(node => {
          const firstRow = selector => { const tops = [...node.querySelectorAll(selector)].map(item => Math.round(item.getBoundingClientRect().top)); return tops.filter(top => top === tops[0]).length; };
          const list = node.querySelector('.person-tree-list');
          return { treeFirstRow: firstRow('.person-tree-link'), momentFirstRow: firstRow('.person-moment'), treesFirst: node.querySelector('.person-trees').getBoundingClientRect().top < node.querySelector('.person-moments').getBoundingClientRect().top,
            treeScrolls: list.scrollWidth > list.clientWidth, headFirst: node.querySelector('.person-head').getBoundingClientRect().top < node.querySelector('.person-trees').getBoundingClientRect().top };
        });
        assert.equal(layout.headFirst && layout.treesFirst, true, width + ' 머리 → 공개 트리 → 최근 순간 차례');
        if (width < 500) {
          assert.deepEqual([layout.treeFirstRow, layout.momentFirstRow, layout.treeScrolls], [7, 2, true], width + ' 휴대폰: 트리는 한 줄로 옆으로 밀고 순간은 2열');
        } else {
          assert.deepEqual([layout.treeFirstRow, layout.momentFirstRow, layout.treeScrolls], [4, 3, false], width + ' 1440: 트리 4열, 순간 3열');
        }
        const firstMomentTitle=await dialog.locator('.person-moment').first().innerText();
        assert.ok(firstMomentTitle.includes('2025년 1월 1일'),'순간 날짜는 2025년 6월 1일이 아니라 입력한 무대 날짜로만');
        assert.equal(await dialog.getByRole('link', { name: '방문하기' }).getAttribute('href'), '#u/tree_keeper/shelf');
        assert.equal(await dialog.getByRole('button', { name: '팔로우' }).count(), 1);
        assert.equal(await dialog.getByRole('button', { name: '주소 복사' }).count(), 1);
        assert.equal(await page.locator('#community-menu').getAttribute('aria-current'), 'true', '둘러보기 탭이 지금 화면');
        const metrics = await pageMetrics(page);
        assert.deepEqual({ open: metrics.open, docOverflow: metrics.docOverflow, dialogOverflow: metrics.dialogOverflow, small: metrics.small, outside: metrics.outside, tinyText: metrics.tinyText, badText: metrics.badText },
          { open: true, docOverflow: 0, dialogOverflow: 0, small: [], outside: [], tinyText: [], badText: false }, `${width}x${height} ${theme}`);
        if (width < 500) {
          await page.evaluate(() => { const list = document.querySelector('.person-tree-list'); list.scrollLeft = list.scrollWidth - list.clientWidth; });
          assert.equal(await dialog.locator('.person-tree-list').evaluate(node => node.scrollLeft > 0 && node.scrollWidth > node.clientWidth), true, '휴대폰 남은 트리는 가로로 밀어 본다');
        }
        // #2504 순간 모두 보기: 첫 쪽 6개 → 12개씩 이어 받는다(표식은 서버가 준 값 그대로). 다 받으면 단추가 사라지고 중복이 없다.
        const more = dialog.locator('.person-more');
        assert.equal((await more.innerText()).trim(), '순간 모두 보기 20');
        const sizeOf = async () => (await more.boundingBox());
        assert.ok((await sizeOf()).height >= 44, '순간 모두 보기 누름 44px');
        await more.click();
        await dialog.locator('.person-moment').nth(17).waitFor({ timeout: 10000 });
        assert.equal(await dialog.locator('.person-moment').count(), 18);
        assert.deepEqual(calls.filter(call => call.startsWith('CURSOR ')), ['CURSOR tree_keeper cur-1']);
        assert.equal((await more.innerText()).trim(), '순간 모두 보기 20', '다 받기 전에는 단추가 남는다');
        await more.click();
        await dialog.locator('.person-moment').nth(19).waitFor({ timeout: 10000 });
        assert.equal(await dialog.locator('.person-moment').count(), 20);
        assert.deepEqual(calls.filter(call => call.startsWith('CURSOR ')), ['CURSOR tree_keeper cur-1', 'CURSOR tree_keeper cur-2']);
        assert.equal(await more.isHidden(), true, '다 받으면 순간 모두 보기가 사라진다');
        const hrefs = await dialog.locator('.person-moment').evaluateAll(nodes => nodes.map(node => node.getAttribute('href')));
        assert.equal(new Set(hrefs).size, 20, '순간 링크 중복 없음');
        const loaded = await pageMetrics(page);
        assert.deepEqual([loaded.docOverflow, loaded.dialogOverflow, loaded.small, loaded.outside, loaded.tinyText, loaded.badText], [0, 0, [], [], [], false], width + ' 이어 받은 뒤에도 넘침 0·누름 44·12px');
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth===document.documentElement.clientWidth),true,'밀기 후에도 가로 넘침 0');
        if (width === 1440) {
          // 로그아웃: 팔로우는 공통 로그인 안내만 띄우고 쓰기 요청을 보내지 않는다.
          await dialog.getByRole('button', { name: '팔로우' }).click();
          await dialog.locator('.person-act .lt-login-prompt').getByText('로그인하면 이 기능을 사용할 수 있어요.').waitFor({ timeout: 5000 });
          assert.equal(calls.filter(call => /^(PUT|DELETE) \/api\/community\/follows\//.test(call)).length, 0);
        }
        await page.evaluate(() => { location.hash = '#u/missing_fan'; });
        await dialog.locator('#person-title').getByText('없는 페이지예요', { exact: true }).waitFor({ timeout: 10000 });
        assert.equal(await dialog.getByRole('link', { name: '둘러보기로 가기' }).getAttribute('href'), '#explore');
        assert.equal(await dialog.locator('.person-follow,.person-tree-link,.person-followers').count(), 0, '없는 페이지에는 이전 사람의 내용이 남지 않는다');
        const missing = await pageMetrics(page);
        assert.deepEqual([missing.docOverflow, missing.dialogOverflow, missing.small, missing.badText], [0, 0, [], false]);
        const before = calls.length;
        await page.evaluate(() => { location.hash = '#u/a'; });
        await dialog.locator('#person-title').getByText('없는 페이지예요', { exact: true }).waitFor();
        assert.equal(calls.slice(before).filter(call => call.includes('/api/public/people/')).length, 0, '형식이 틀린 아이디는 서버에 묻지 않는다');
        if (width === 1440 && theme === 'night') {
          // #2504: 이어 받기가 실패하면 안내 한 줄을 보이고 단추는 다시 눌러 볼 수 있다(이미 받은 순간은 그대로).
          await page.evaluate(() => { location.hash = '#u/more_fail'; });
          await dialog.locator('#person-title').getByText('@more_fail', { exact: true }).waitFor({ timeout: 10000 });
          assert.equal(await dialog.locator('.person-moment').count(), 6);
          await dialog.locator('.person-more').click();
          await dialog.locator('.person-more-notice').getByText('순간을 더 불러오지 못했어요. 다시 눌러 보세요.').waitFor({ timeout: 10000 });
          assert.equal(await dialog.locator('.person-more').isEnabled(), true, '실패 뒤에도 다시 눌러 볼 수 있다');
          assert.equal(await dialog.locator('.person-moment').count(), 6, '실패하면 받은 순간은 그대로');
        }
      } finally { await ctx.close(); }
    }
  } finally {
    try { await browser?.close(); } finally { await new Promise(resolve => server.close(resolve)); }
  }
});

// #2824 D: 주인이 쓴 한마디·고른 대표 트리 — 한마디는 자동 소개 줄 자리에, 대표 트리는 큰 카드로, 나머지는 '다른 공개 트리'로.
test('#2824 D 사람 페이지: 한마디·고른 대표 트리 큰 카드·다른 공개 트리 — 누름 44px·넘침 0·12px (1440·390 × 밤·정원)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const chosen = personBody('bio_keeper', 5);
  chosen.person.bio = '계절마다 듣는 노래를 모아요. 아주긴낱말도칸밖으로넘치지않아야합니다아주긴낱말도칸밖으로넘치지않아야';
  chosen.person.representativeShareId = chosen.trees[2].shareId;
  const single = personBody('one_tree', 1);
  single.person.bio = null;
  single.person.representativeShareId = null;
  const gone = personBody('gone_pick', 3);
  gone.person.representativeShareId = 'tree-not-on-this-page';
  const people = { bio_keeper: chosen, one_tree: single, gone_pick: gone };
  const shots = process.env.LT_2824_SHOTS || '';
  let browser;
  try {
    browser = await chromium.launch({ headless: true, args: ['--lt-person-2824'] });
    for (const [width, height] of [[1440, 900], [390, 844]]) for (const theme of ['night', 'garden']) {
      const ctx = await openContext(browser, base, { width, height, theme, people });
      try {
        const page = await ctx.newPage();
        await page.goto(base + '/v41/#u/bio_keeper', { waitUntil: 'load' });
        const dialog = page.locator('#person-page');
        await dialog.locator('#person-title').getByText('@bio_keeper', { exact: true }).waitFor({ timeout: 20000 });
        await dialog.locator('.person-follow:not([hidden])').waitFor({ timeout: 15000 });
        assert.equal(await dialog.locator('.person-bio').innerText(), chosen.person.bio, '한마디가 자동 소개 줄 자리에 보인다');
        assert.equal(await dialog.locator('.person-intro').count(), 1, '자동 소개 줄은 함께 보이지 않는다');
        const card = dialog.locator('.person-rep-card');
        assert.equal(await card.getAttribute('href'), '#share/' + chosen.trees[2].shareId + '/network', '주인이 고른 트리가 대표 카드');
        assert.equal(await dialog.locator('.person-rep-label').innerText(), '@bio_keeper 님이 고른 대표 트리');
        assert.equal(await dialog.locator('.person-rep-title').innerText(), '공개 트리 3');
        assert.match(await dialog.locator('.person-rep-meta').innerText(), /^순간 5개 · 마지막 (?:2026년 )?11월 3일$/);
        assert.equal(await dialog.locator('#person-trees-title').textContent(), '다른 공개 트리4');
        const others = await dialog.locator('.person-tree-link').evaluateAll(nodes => nodes.map(node => node.getAttribute('href').split('/')[1]));
        assert.deepEqual(others, [0, 1, 3, 4].map(i => chosen.trees[i].shareId), '대표 트리를 뺀 나머지가 원래 차례로');
        const layout = await dialog.evaluate(node => {
          const top = selector => node.querySelector(selector).getBoundingClientRect().top;
          const art = node.querySelector('.person-rep-art').getBoundingClientRect(), text = node.querySelector('.person-rep-text').getBoundingClientRect();
          const box = node.querySelector('.person-rep-card').getBoundingClientRect();
          return { order: top('.person-head') < top('.person-rep') && top('.person-rep') < top('.person-trees') && top('.person-trees') < top('.person-moments'),
            sideBySide: Math.round(art.top) === Math.round(text.top) || art.right <= text.left, stacked: art.bottom <= text.top,
            artWider: art.width > text.width, cardHeight: Math.round(box.height), cardRight: Math.round(box.right),
            titleSize: parseFloat(getComputedStyle(node.querySelector('.person-rep-title')).fontSize),
            bioRight: Math.round(node.querySelector('.person-bio').getBoundingClientRect().right), names: Math.round(node.querySelector('.person-names').getBoundingClientRect().right) };
        });
        assert.equal(layout.order, true, width + ' 머리 → 대표 트리 → 다른 공개 트리 → 최근 순간');
        if (width < 500) assert.deepEqual([layout.stacked, layout.titleSize], [true, 18], width + ' 휴대폰: 그림 위·글 아래, 제목 18px');
        else assert.deepEqual([layout.sideBySide, layout.artWider, layout.titleSize], [true, true, 22], width + ' 1440: 그림 5 : 글 4, 제목 22px');
        assert.ok(layout.cardHeight >= 44 && layout.cardRight <= width, '대표 카드 누름 44px 이상·화면 안');
        assert.ok(layout.bioRight <= layout.names + 1, '긴 한마디도 이름 칸 밖으로 넘치지 않는다');
        const metrics = await pageMetrics(page);
        assert.deepEqual([metrics.docOverflow, metrics.dialogOverflow, metrics.small, metrics.outside, metrics.tinyText, metrics.badText], [0, 0, [], [], [], false], `${width} ${theme}`);
        if (shots) await page.screenshot({ path: `${shots}/person-${width}-${theme}.png`, fullPage: true });
        // 트리가 한 그루면 대표 카드만 있고 '다른 공개 트리' 칸은 없다. 한마디가 없으면 자동 소개 줄.
        await page.evaluate(() => { location.hash = '#u/one_tree'; });
        await dialog.locator('#person-title').getByText('@one_tree', { exact: true }).waitFor({ timeout: 10000 });
        assert.deepEqual([await dialog.locator('.person-rep-card').count(), await dialog.locator('.person-trees').count(), await dialog.locator('.person-bio').count()], [1, 0, 0]);
        assert.equal(await dialog.locator('.person-intro').innerText(), '좋아하는 대상의 무대를 모읍니다.');
        // 고른 대표가 이 페이지에 없으면(비공개로 바뀌는 등) 자동 대표로 돌아간다.
        await page.evaluate(() => { location.hash = '#u/gone_pick'; });
        await dialog.locator('#person-title').getByText('@gone_pick', { exact: true }).waitFor({ timeout: 10000 });
        assert.equal(await dialog.locator('.person-rep-card').getAttribute('href'), '#share/' + gone.trees[0].shareId + '/book');
        assert.equal(await dialog.locator('.person-rep-label').innerText(), '최근에 순간을 담은 트리');
        assert.equal(await dialog.locator('.person-tree-link').count(), 2);
      } finally { await ctx.close(); }
    }
  } finally {
    try { await browser?.close(); } finally { await new Promise(resolve => server.close(resolve)); }
  }
});

test('#1443 키보드로 열고 닫기: 감상 머리·둘러보기 주인 줄의 @아이디 → 개인 페이지 → Esc·돌아가기', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const tree = createTree({ subject: '공개 트리', title: '키보드 트리', date: '2026-11-20', note: '시험', emotion: '설렘', url: 'https://www.youtube.com/watch?v=' + VIDEOS[0] });
  const share = { id: 'kshare' + '0'.repeat(18), handle: 'tree_keeper', tree };
  let browser;
  try {
    browser = await chromium.launch({ headless: true, args: ['--lt-person-1443'] });
    const ctx = await openContext(browser, base, { width: 1440, height: 900, theme: 'night', people: { tree_keeper: personBody('tree_keeper', 3) }, share });
    try {
      const page = await ctx.newPage();
      const title = page.locator('#person-page #person-title');
      await page.goto(base + '/v41/#share/' + share.id + '/book', { waitUntil: 'load' });
      const caption = page.locator('#lt-visitor-caption');
      const ownerLink = caption.getByRole('link', { name: '@tree_keeper', exact: true });
      await ownerLink.waitFor({ timeout: 20000 });
      assert.equal(await ownerLink.getAttribute('href'), '#u/tree_keeper');
      await ownerLink.focus();
      await page.keyboard.press('Enter');
      await title.getByText('@tree_keeper', { exact: true }).waitFor({ timeout: 15000 });
      assert.equal(new URL(page.url()).hash, '#u/tree_keeper');
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'person-title', '열리면 이름 제목으로 초점');
      assert.ok(await caption.isHidden(), '개인 페이지에서는 감상 안내 줄을 접는다');
      await page.keyboard.press('Escape');
      await page.waitForFunction(shareId => {
       const url=new URL(location.hash, 'https://app.invalid');
       // #1443 3단계: 공유 주소는 방문 화면 주소(#visit/…)로 바뀌어 열린다 — 돌아오는 자리도 그 방문 화면이다.
       return url.hash.startsWith('#visit/'+shareId+'/book') && !document.getElementById('person-page').open;
      }, share.id, { timeout: 15000 });
      await ownerLink.waitFor({ timeout: 15000 });
      await ownerLink.focus();
      await page.keyboard.press('Enter');
      await title.getByText('@tree_keeper', { exact: true }).waitFor({ timeout: 15000 });
      await page.keyboard.press('Shift+Tab');
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), '돌아가기');
      await page.keyboard.press('Enter');
      await page.waitForFunction(shareId => {
       const url=new URL(location.hash, 'https://app.invalid');
       // #1443 3단계: 공유 주소는 방문 화면 주소(#visit/…)로 바뀌어 열린다 — 돌아오는 자리도 그 방문 화면이다.
       return url.hash.startsWith('#visit/'+shareId+'/book') && !document.getElementById('person-page').open;
      }, share.id, { timeout: 15000 });
      // 둘러보기의 주인 거름 줄도 같은 연결이다.
      await page.evaluate(() => { location.hash = '#explore?owner=tree_keeper'; });
      const exploreLink = page.locator('#community-panel .community-owner-handle');
      await exploreLink.waitFor({ timeout: 15000 });
      await page.locator('#community-panel .community-owner-label').getByText('@tree_keeper의 공개 트리 · 3개', { exact: true }).waitFor({ timeout: 15000 });
      await exploreLink.focus();
      await page.keyboard.press('Enter');
      await title.getByText('@tree_keeper', { exact: true }).waitFor({ timeout: 15000 });
      assert.equal(await page.locator('#community-panel').evaluate(node => node.open), false, '개인 페이지가 열리면 둘러보기 화면은 닫힌다');
      await page.keyboard.press('Escape');
      await exploreLink.waitFor({ timeout: 15000 });
      assert.equal(new URL(page.url()).hash, '#explore?owner=tree_keeper');
    } finally { await ctx.close(); }
  } finally {
    try { await browser?.close(); } finally { await new Promise(resolve => server.close(resolve)); }
  }
});

test('#1443 쇼츠 주인 메뉴 → 개인 페이지 → 뒤로: 보던 순간·재생 위치로, 영상 크기 그대로(390·1440)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({ headless: true, args: ['--lt-person-1443'] });
    for (const [width, height] of [[390, 844], [1440, 900]]) {
      const ctx = await openContext(browser, base, { width, height, theme: 'night', people: { 'gardener-4821': personBody('gardener-4821', 2) } });
      try {
        const page = await ctx.newPage();
        await page.goto(base + '/v41/#explore/moments', { waitUntil: 'load' });
        const panel = page.locator('#community-moments-panel'), menu = panel.locator('.moments-owner-menu');
        const current = panel.locator('.moments-frame:not(.moments-next)');
        const video = panel.locator('.moments-card');
        const waitMoment = id => page.waitForFunction(value => {
          const stage = document.querySelector('.moments-stage');
          return stage && !stage.hidden && stage.dataset.ltMomentsId === value;
        }, id, { timeout: 15000 });
        await waitMoment(shortsRows[0].videoId);
        assert.ok(await current.getAttribute('src'), '들어가면 바로 재생기가 뜬다');
        await panel.getByRole('button', { name: '다음 순간', exact: true }).click();
        await waitMoment(shortsRows[1].videoId);
        await current.evaluate(frame => window.dispatchEvent(new MessageEvent('message', { source: frame.contentWindow, data: { event: 'infoDelivery', info: { currentTime: 18.5, duration: 60 } } })));
        const baseline = await video.boundingBox();
        await panel.locator(width === 390 ? '.moments-card-tree' : '.moments-tree-owner').click();
        const pageLink = menu.getByRole('link', { name: '@gardener-4821 페이지', exact: true });
        await pageLink.waitFor({ timeout: 15000 });
        assert.equal(await pageLink.getAttribute('href'), '#u/gardener-4821');
        assert.deepEqual(await video.boundingBox(), baseline, '주인 메뉴를 열어도 영상 크기와 자리는 그대로');
        const linkBox = await pageLink.boundingBox();
        assert.ok(linkBox.height >= 44 && linkBox.width >= 44, '누름 영역 44px');
        const menuBox = await menu.boundingBox();
        assert.ok(menuBox.x >= 0 && menuBox.y >= 0 && menuBox.x + menuBox.width <= width && menuBox.y + menuBox.height <= height);
        await pageLink.click();
        await page.locator('#person-page #person-title').getByText('@gardener-4821', { exact: true }).waitFor({ timeout: 15000 });
        assert.equal(await panel.locator('.moments-frame').count(), 0, '개인 페이지로 가면 재생기를 멈추고 거둔다');
        await page.goBack();
        await waitMoment(shortsRows[1].videoId);
        assert.equal(new URL(await current.getAttribute('src')).searchParams.get('start'), '18', '보던 재생 위치로 돌아온다');
        assert.equal(await page.locator('#person-page').evaluate(node => node.open), false);
        assert.deepEqual(await video.boundingBox(), baseline, '돌아와도 영상 크기와 자리는 그대로');
      } finally { await ctx.close(); }
    }
  } finally {
    try { await browser?.close(); } finally { await new Promise(resolve => server.close(resolve)); }
  }
});

test('#1443 3단계 입구: 트리 카드·쇼츠 주인 메뉴·트리 단추는 옛 미리보기 창 대신 방문하기로 — 뒤로 오면 보던 순간·재생 위치, 영상 크기 그대로(390·1440)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const people = { 'gardener-4821': personBody('gardener-4821', 2) };
  const card = people['gardener-4821'].trees[0];
  // 카드의 공유 보기(book)와 주인이 정한 첫 보기(tree)를 다르게 둔다 — 카드는 주인의 첫 보기로 연다(11-27 결정 6).
  const cardTree = createTree({ subject: '카드 주인', date: '2026-11-20', note: '카드 트리', emotion: '설렘', url: '' });
  cardTree.id = card.shareId; cardTree.title = card.title;
  const visits = {
    [card.shareId]: { visit: { shareId: card.shareId, view: 'tree', entryMomentId: cardTree.moments[0].id, prefs: {}, owner: { handle: 'gardener-4821' } }, tree: cardTree, shelf: [] },
    [shortsRows[1].shareId]: shortsVisitBody(shortsRows[1])
  };
  const inVisit = (page, id, view, momentId = '') => page.waitForFunction(([id, view, momentId]) => {
    const frame = document.getElementById('view');
    return location.hash === '#visit/' + id + '/' + view && window.LT41?.visitReadOnly === true && window.LT41?.tree?.id === id
      && (!momentId || window.LT41?.momentId === momentId) && !!frame && !frame.hidden && /track61-tree\.html/.test(frame.contentWindow?.location?.pathname || '');
  }, [id, view, momentId], { timeout: 20000 });
  let browser;
  try {
    browser = await chromium.launch({ headless: true, args: ['--lt-person-1443'] });
    for (const [width, height] of [[390, 844], [1440, 900]]) {
      const ctx = await openContext(browser, base, { width, height, theme: 'night', people, visits });
      try {
        const page = await ctx.newPage();
        // ① 트리 카드 → 방문하기(주인이 정한 첫 보기). 옛 미리보기 창은 열리지 않는다.
        await page.goto(base + '/v41/#explore?owner=gardener-4821', { waitUntil: 'load' });
        await page.locator('#community-list .community-card[data-share-id="' + card.shareId + '"]').click();
        await inVisit(page, card.shareId, 'tree');
        assert.equal(await page.evaluate(() => document.getElementById('community-preview')?.open === true), false, width + ' 카드에서 옛 미리보기 창이 열리지 않는다');
        assert.equal(await page.evaluate(() => document.body.innerText.includes('공개 순간 미리보기')), false, width + " 옛 '공개 순간 미리보기' 이름이 화면에 없다");
        await page.goBack();
        await page.waitForFunction(() => location.hash === '#explore?owner=gardener-4821' && document.getElementById('community-panel')?.open === true && window.LT41?.visitReadOnly !== true, null, { timeout: 15000 });

        // ② 쇼츠: 보던 순간·재생 위치를 지키며 주인 메뉴 맨 위 '이 트리 방문하기' → 트리 보기(그 순간까지 길 켜짐).
        await page.goto(base + '/v41/#explore/moments', { waitUntil: 'load' });
        const panel = page.locator('#community-moments-panel'), menu = panel.locator('.moments-owner-menu');
        const current = panel.locator('.moments-frame:not(.moments-next)'), video = panel.locator('.moments-card');
        const waitMoment = id => page.waitForFunction(value => { const stage = document.querySelector('.moments-stage'); return stage && !stage.hidden && stage.dataset.ltMomentsId === value; }, id, { timeout: 15000 });
        await waitMoment(shortsRows[0].videoId);
        assert.ok(await current.getAttribute('src'), width + ' 들어가면 바로 재생기가 뜬다');
        await panel.getByRole('button', { name: '다음 순간', exact: true }).click();
        await waitMoment(shortsRows[1].videoId);
        const seek = () => current.evaluate(frame => window.dispatchEvent(new MessageEvent('message', { source: frame.contentWindow, data: { event: 'infoDelivery', info: { currentTime: 18.5, duration: 60 } } })));
        await seek();
        const baseline = await video.boundingBox();
        await panel.locator(width === 390 ? '.moments-card-tree' : '.moments-tree-owner').click();
        const visitLink = menu.getByRole('link', { name: '이 트리 방문하기', exact: true });
        await visitLink.waitFor({ timeout: 15000 });
        assert.equal(await visitLink.getAttribute('href'), '#visit/' + shortsRows[1].shareId + '/tree?moment=' + shortsRows[1].id);
        // 로그아웃이면 메뉴 맨 위에 공통 로그인 안내가 붙는다 — 메뉴 항목 가운데 첫째가 방문하기다.
        assert.equal(await menu.locator('.moments-owner-action').first().textContent(), '이 트리 방문하기', width + ' 주인 메뉴 항목 맨 위');
        const linkBox = await visitLink.boundingBox();
        assert.ok(linkBox.height >= 44 && linkBox.width >= 44, width + ' 누름 영역 44px');
        assert.deepEqual(await video.boundingBox(), baseline, width + ' 메뉴를 열어도 영상 크기와 자리는 그대로');
        await visitLink.click();
        await inVisit(page, shortsRows[1].shareId, 'tree', shortsRows[1].id);
        assert.equal(await panel.locator('.moments-frame').count(), 0, width + ' 방문으로 가면 쇼츠 재생기를 거둔다');
        await page.goBack();
        await waitMoment(shortsRows[1].videoId);
        assert.equal(new URL(await current.getAttribute('src')).searchParams.get('start'), '18', width + ' 보던 재생 위치로 돌아온다');
        assert.deepEqual(await video.boundingBox(), baseline, width + ' 돌아와도 영상 크기와 자리는 그대로');

        // ③ 오른쪽 '트리' 단추도 같은 방문(트리 보기·그 순간)으로 가고, 돌아오면 같은 자리다.
        await seek();
        await panel.getByRole('button', { name: '트리', exact: true }).click();
        await inVisit(page, shortsRows[1].shareId, 'tree', shortsRows[1].id);
        await page.goBack();
        await waitMoment(shortsRows[1].videoId);
        assert.equal(new URL(await current.getAttribute('src')).searchParams.get('start'), '18', width + " '트리' 단추에서 돌아와도 재생 위치 그대로");
        assert.deepEqual(await video.boundingBox(), baseline, width + " '트리' 단추에서 돌아와도 영상 크기 그대로");
      } finally { await ctx.close(); }
    }
  } finally {
    try { await browser?.close(); } finally { await new Promise(resolve => server.close(resolve)); }
  }
});

test('#1443 2단계 방문: #u/<아이디>/shelf 띠·주소·주인 테마, 저장 0·기기 저장 그대로, 고치기 입구 막힘, 나가기 뒤 화면·스크롤·내 테마', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const visit = ownerVisitBody('owner_fan');
  const calls = [];
  let browser;
  try {
    browser = await chromium.launch({ headless: true, args: ['--lt-person-1443'] });
    const ctx = await openContext(browser, base, { width: 390, height: 844, theme: 'night', people: { owner_fan: personBody('owner_fan', 8) }, visit, calls });
    try {
      const page = await ctx.newPage();
      await page.goto(base + '/v41/#u/owner_fan', { waitUntil: 'load' });
      await page.locator('#person-page #person-title').getByText('@owner_fan', { exact: true }).waitFor({ timeout: 20000 });
      const before = await page.evaluate(() => {
        localStorage.setItem('lt41.visit.probe', 'keep');
        const out = {};
        for (const key of Object.keys(localStorage).filter(k => /^(lt41\.|lovetree\.v41\.)/.test(k)).sort()) out[key] = localStorage.getItem(key);
        return out;
      });
      await page.evaluate(() => { const dialog = document.getElementById('person-page'); dialog.scrollTop = Math.min(80, Math.max(0, dialog.scrollHeight - dialog.clientHeight)); });
      const personScroll = await page.evaluate(() => document.getElementById('person-page').scrollTop);

      await page.locator('.person-visit').click();
      const band = page.locator('#lt-visitor-caption');
      await band.waitFor({ state: 'visible', timeout: 20000 });
      await page.waitForFunction(() => location.hash === '#u/owner_fan/shelf', null, { timeout: 20000 });
      assert.equal(await band.getAttribute('role'), 'region');
      assert.equal(await band.getAttribute('aria-label'), '방문하기 상태');
      assert.match(await band.innerText(), /@owner_fan/);
      assert.match(await band.innerText(), /팔로워 3명/, '공개 트리 방문 화면에도 팔로워 수가 보인다');
      assert.equal(await page.evaluate(() => window.LT41_VISIT_READ_ONLY), true, '읽기 전용 신호 하나가 켜진다');
      assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-lt-theme')), 'garden', '주인이 고른 테마로 보인다');
      assert.equal(await page.evaluate(() => localStorage.getItem('lt41.visit.probe')), null, '방문 중에는 기기 저장을 읽지 않는다');
      assert.equal(await page.locator('#write-menu').isVisible(), false, '방문 중에는 순간 추가 입구가 보이지 않는다');
      await page.waitForFunction(() => document.querySelector('#view')?.contentWindow?.LTDEMO, null, { timeout: 20000 });
      assert.equal(await page.evaluate(() => document.querySelector('#view').contentWindow.LTDEMO.visitReadOnly), true, '안쪽 화면도 같은 읽기 전용 신호를 받는다');

      for (const [view, file] of [['tree', 'track61'], ['book', 'track59'], ['board', 'track58'], ['network', 'track56']]) {
        await page.evaluate(value => { location.hash = '#u/owner_fan/' + value; }, view);
        await page.waitForFunction(([expected, name]) => location.hash === '#u/owner_fan/' + expected && document.querySelector('#view')?.contentWindow?.location?.href?.includes(name), [view, file], { timeout: 20000 });
        assert.equal(await band.isVisible(), true, '보기를 옮겨도 띠가 남는다');
        assert.equal(await page.evaluate(() => document.querySelector('#view').contentWindow.LTDEMO.visitReadOnly), true, view + '도 읽기 전용 신호를 받는다');
        assert.equal(await page.evaluate(() => window.LT41_VISIT_READ_ONLY), true, view + '에서도 읽기 전용');
      }

      const add = page.locator('#mobile-add');
      if (await add.isVisible()) {
        await add.click();
        await page.waitForFunction(() => /방문 중에는/.test(document.getElementById('toast')?.textContent || ''), null, { timeout: 10000 });
        assert.equal(await page.locator('#write-panel').evaluate(node => node.open), false, '고치기 창은 열리지 않는다');
      }

      // 붙여넣기 담기도 방문 중에는 막고 저장 요청을 보내지 않는다.
      await page.evaluate(() => {
        const event = new Event('paste', { bubbles: true, cancelable: true });
        Object.defineProperty(event, 'clipboardData', { value: { getData: type => type === 'text/plain' ? 'https://www.youtube.com/watch?v=p003333333c' : '' } });
        document.dispatchEvent(event);
      });
      await page.waitForFunction(() => /방문 중에는/.test(document.getElementById('toast')?.textContent || ''), null, { timeout: 10000 });

      // 서재에서 다른 공개 트리를 고르면 그 트리로 옮겨 가고 띠·주소는 그대로 방문 화면이다.
      await page.evaluate(() => { location.hash = '#u/owner_fan/shelf'; });
      await page.waitForFunction(() => location.hash === '#u/owner_fan/shelf' && document.querySelector('#view')?.contentWindow?.location?.href?.includes('track32'), null, { timeout: 20000 });
      assert.equal(await page.evaluate(() => document.querySelector('#view').contentDocument.getElementById('shelfNewTree').hidden), true, '방문 중에는 주인 서재의 새 트리 입구가 닫힌다');
      assert.equal(await page.evaluate(() => document.querySelectorAll('#view').length >= 1 && document.querySelector('#view').contentDocument.querySelectorAll('.shelf-empty-slot').length), 0, '빈 칸 새 트리 자리도 없다');
      await page.evaluate(() => { location.hash = '#u/owner_fan/board'; });
      await page.waitForFunction(() => document.querySelector('#view')?.contentWindow?.location?.href?.includes('track58'), null, { timeout: 20000 });
      assert.equal(await page.evaluate(() => document.querySelector('#view').contentWindow.LTDEMO.writable), false, '보드도 방문 중에는 쓰기 불가');
      await page.evaluate(() => { location.hash = '#u/owner_fan/shelf'; });
      await page.waitForFunction(() => location.hash === '#u/owner_fan/shelf' && document.querySelector('#view')?.contentWindow?.location?.href?.includes('track32'), null, { timeout: 20000 });
      const frame = page.frameLocator('#view');
      const secondBook = frame.locator('.book-card').nth(1);
      await secondBook.locator('button[data-book-id]').click();
      await page.waitForFunction(() => window.LT41?.tree?.title === '두 번째 방문 트리', null, { timeout: 20000 });
      assert.equal(await band.isVisible(), true, '다른 트리를 골라도 띠가 남는다');
      assert.equal(await page.evaluate(() => document.querySelector('#view').contentWindow.LTDEMO.visitReadOnly), true);
      const stillHash = await page.evaluate(() => location.hash);
      assert.match(stillHash, /^#u\/owner_fan\/(shelf|tree|book|board|network)$/, '다른 트리를 골라도 방문 주소를 지킨다');

      await page.locator('#owner-visit-exit').focus();
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'owner-visit-exit', '띠의 나가기 단추는 키보드로 닿는다');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.getElementById('person-page')?.open === true && !document.body.classList.contains('owner-visit-screen'), null, { timeout: 20000 });
      await page.locator('#person-page #person-title').getByText('@owner_fan', { exact: true }).waitFor({ timeout: 20000 });
      assert.equal(new URL(page.url()).hash, '#u/owner_fan', '나가면 들어오기 전 개인 페이지로 돌아온다');
      assert.equal(await page.evaluate(() => window.LT41_VISIT_READ_ONLY), false);
      assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-lt-theme')), null, '나가면 내 테마로 돌아온다');
      const after = await page.evaluate(() => {
        const out = {};
        for (const key of Object.keys(localStorage).filter(k => /^(lt41\.|lovetree\.v41\.)/.test(k)).sort()) out[key] = localStorage.getItem(key);
        return out;
      });
      assert.deepEqual(after, before, '방문 전·후 기기 저장 값이 같다');
      const scrollAfter = await page.evaluate(() => document.getElementById('person-page').scrollTop);
      assert.ok(Math.abs(scrollAfter - personScroll) <= 1, '나가면 들어오기 전 스크롤 자리로 돌아온다');
      assert.deepEqual(calls.filter(call => /^(PUT|POST|PATCH|DELETE) \/api\//.test(call)), [], '방문 중 저장 호출 0');

      await page.goto(base + '/v41/#u/owner_fan/tree', { waitUntil: 'load' });
      await band.waitFor({ state: 'visible', timeout: 20000 });
      assert.equal(new URL(page.url()).hash, '#u/owner_fan/tree', '주소로 바로 들어가도 같은 방문 화면');
      await page.reload({ waitUntil: 'load' });
      await band.waitFor({ state: 'visible', timeout: 20000 });
      assert.equal(new URL(page.url()).hash, '#u/owner_fan/tree', '새로고침해도 같은 방문 주소');
      assert.equal(await page.locator('#person-page').evaluate(node => node.open), false);

      await page.goto(base + '/v41/#u/missing_owner/shelf', { waitUntil: 'load' });
      await page.locator('#empty').waitFor({ state: 'visible', timeout: 20000 });
      assert.match(await page.locator('#empty h1').innerText(), /없는 페이지예요/);
      assert.equal(await band.isVisible(), false, '없는 아이디는 방문 띠도 남기지 않는다');
    } finally { await ctx.close(); }
  } finally {
    try { await browser?.close(); } finally { await new Promise(resolve => server.close(resolve)); }
  }
});


// #2904: 새 팔로워 줄에서 온 사람에게 공개 트리가 없으면 '없는 페이지예요'가 떴다. 이제 기본 프로필(아이디·한마디)과
// 맞팔로우 단추, '아직 공개한 트리가 없어요' 안내를 보여 주고, 없는 아이디만 '없는 페이지예요'다.
test('#2904 공개 트리 없는 사람 기본 프로필: 아이디·한마디·맞팔로우·안내, 없는 아이디는 그대로 없는 페이지 — 넘침 0·누름 44·12px (1280·390)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const noTrees = (handle, bio) => ({ person: { handle, treeCount: 0, lastMomentDate: '', momentCount: 0, bio, representativeShareId: null }, trees: [], moments: [] });
  const people = { new_fan: noTrees('new_fan', '조용히 모으는 중이에요.'), bare_fan: noTrees('bare_fan', null) };
  const shots = process.env.LT_2904_SHOTS || '';
  let browser;
  try {
    browser = await chromium.launch({ headless: true, args: ['--lt-person-2904'] });
    for (const [width, height] of [[1280, 900], [390, 844]]) for (const theme of ['night', 'garden']) {
      const calls = [];
      const ctx = await openContext(browser, base, { width, height, theme, people, calls });
      try {
        const page = await ctx.newPage();
        await page.goto(base + '/v41/#u/new_fan', { waitUntil: 'load' });
        const dialog = page.locator('#person-page');
        await dialog.locator('#person-title').getByText('@new_fan', { exact: true }).waitFor({ timeout: 20000 });
        // 머리: 아이디·한마디만. '공개 트리 0개' 같은 빈 숫자 줄은 두지 않는다.
        assert.equal(await dialog.locator('.person-summary').count(), 0, '숫자 줄 없음');
        assert.equal(await dialog.locator('.person-bio').innerText(), '조용히 모으는 중이에요.', '한마디가 머리에 보인다');
        // 안내 한 칸.
        assert.equal(await dialog.locator('.person-empty #person-empty-title').innerText(), '아직 공개한 트리가 없어요');
        assert.equal(await dialog.locator('.person-empty-note').innerText(), '이 사람이 공개한 트리가 생기면 여기에 보여요.');
        // 볼 공개 트리가 없으므로 방문하기·대표 카드·트리 줄·순간 격자는 없다.
        assert.deepEqual(await dialog.evaluate(node => ['.person-visit', '.person-rep-card', '.person-trees', '.person-moments', '.person-moment'].map(selector => node.querySelectorAll(selector).length)), [0, 0, 0, 0, 0]);
        assert.equal(await dialog.locator('.person-empty').evaluate(node => node.getBoundingClientRect().top > node.closest('.person-page').querySelector('.person-head').getBoundingClientRect().bottom - 1), true, '안내는 머리 아래');
        // 맞팔로우 단추: 공개 트리가 없어도 단추가 보인다(예전에는 트리 0개라 단추를 감췄다).
        const follow = dialog.locator('.person-follow');
        await follow.waitFor({ timeout: 15000 });
        assert.equal(await follow.isVisible(), true, width + ' 맞팔로우 단추가 보인다');
        assert.equal((await follow.innerText()).trim(), '팔로우');
        // 로그아웃 상태: 공통 로그인 안내만 띄우고 쓰기 요청을 보내지 않는다(맞팔로우 성립은 서버 시험이 고정한다).
        await follow.click();
        await dialog.locator('.person-act .lt-login-prompt').getByText('로그인하면 이 기능을 사용할 수 있어요.').waitFor({ timeout: 5000 });
        assert.deepEqual(calls.filter(call => call.startsWith('PUT ') || call.startsWith('DELETE ')), [], '로그아웃은 팔로우를 보내지 않는다');
        const metrics = await pageMetrics(page);
        assert.deepEqual({ docOverflow: metrics.docOverflow, dialogOverflow: metrics.dialogOverflow, small: metrics.small, outside: metrics.outside, tinyText: metrics.tinyText, badText: metrics.badText },
          { docOverflow: 0, dialogOverflow: 0, small: [], outside: [], tinyText: [], badText: false }, width + 'x' + height + ' ' + theme);
        if (shots) await page.screenshot({ path: shots + '/person-no-trees-' + width + '-' + theme + '.png', fullPage: true });
        // 한마디가 없으면 그 줄도 없다.
        await page.evaluate(() => { location.hash = '#u/bare_fan'; });
        await dialog.locator('#person-title').getByText('@bare_fan', { exact: true }).waitFor({ timeout: 10000 });
        assert.deepEqual([await dialog.locator('.person-bio').count(), await dialog.locator('.person-intro').count(), await dialog.locator('.person-empty').count()], [0, 0, 1]);
        // 없는 아이디는 지금처럼 '없는 페이지예요' — 기본 프로필 칸이 남지 않는다.
        await page.evaluate(() => { location.hash = '#u/missing_fan'; });
        await dialog.locator('#person-title').getByText('없는 페이지예요', { exact: true }).waitFor({ timeout: 10000 });
        assert.deepEqual(await dialog.evaluate(node => ['.person-empty', '.person-follow'].map(selector => node.querySelectorAll(selector).length)), [0, 0], '이전 사람의 기본 프로필 칸이 남지 않는다');
        if (shots && width === 390 && theme === 'night') await page.screenshot({ path: shots + '/person-missing-390-night.png', fullPage: true });
      } finally { await ctx.close(); }
    }
  } finally {
    try { await browser?.close(); } finally { await new Promise(resolve => server.close(resolve)); }
  }
});

// #2933: 손님이 사람 페이지의 대표 트리 카드로 방문 책에 들어가도 '첫 트리가 생겼어요' 안내가 뜨지 않는다.
// 같은 #visit 주소를 바로 연 경우와 견줘, 방문(#visit, source 'share')의 트리 순간 수 변화가 내 트리 알림으로 오인되지 않는지 본다.
test('#2933 손님 사람 페이지 → 대표 트리 카드 → 방문 책: 첫 트리 안내가 뜨지 않는다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const person = personBody('guest_owner', 1);
  const shareId = person.trees[0].shareId;
  person.person.representativeShareId = shareId;
  const tree = createTree({ subject: '방문 주인', title: '방문 트리', date: '2026-11-20', note: '첫 순간', emotion: '설렘', url: 'https://www.youtube.com/watch?v=' + VIDEOS[0] });
  tree.id = shareId;
  tree.title = '방문 트리';
  const first = tree.moments[0];
  tree.moments.push(
    { ...first, id: 'visit-m2', title: '두 번째 순간', note: '두 번째', url: 'https://www.youtube.com/watch?v=' + VIDEOS[1], parentId: first.id },
    { ...first, id: 'visit-m3', title: '세 번째 순간', note: '세 번째', url: 'https://www.youtube.com/watch?v=' + VIDEOS[2], parentId: 'visit-m2' }
  );
  const visit = { visit: { shareId, view: 'book', ownerHandle: 'guest_owner', entryMomentId: first.id, prefs: {} }, tree, shelf: [] };
  let browser;
  try {
    browser = await chromium.launch({ headless: true, args: ['--lt-person-2933'] });
    const ctx = await openContext(browser, base, { width: 1280, height: 800, theme: 'night', people: { guest_owner: person }, visits: { [shareId]: visit } });
    try {
      const page = await ctx.newPage();
      await page.goto(base + '/v41/#u/guest_owner', { waitUntil: 'load' });
      const dialog = page.locator('#person-page');
      await dialog.locator('#person-title').getByText('@guest_owner', { exact: true }).waitFor({ timeout: 20000 });
      const card = dialog.locator('.person-rep-card');
      await card.waitFor({ timeout: 15000 });
      assert.equal(await card.getAttribute('href'), '#share/' + shareId + '/book', '대표 트리 카드가 방문 책 주소를 가리킨다');
      await card.click();
      await page.waitForFunction(() => location.hash.startsWith('#visit/') && window.LT41?.visitReadOnly === true, null, { timeout: 15000 });
      // 첫 트리 알림은 700ms 뒤에 뜬다 — 그보다 넉넉히 기다린 뒤 확인한다.
      await page.waitForTimeout(1400);
      const state = await page.evaluate(() => {
        const toast = document.getElementById('toast');
        return {
          hash: location.hash,
          visit: window.LT41?.visitReadOnly === true,
          toastHidden: toast ? toast.hidden : true,
          toastText: toast ? (toast.textContent || '').trim() : '',
          noticeTextInBody: /첫 트리가 생겼어요/.test(document.body.innerText),
          notifiedAt: localStorage.getItem('lt41.firstTreeGuide.createdNotifiedAt')
        };
      });
      assert.equal(state.hash, '#visit/' + shareId + '/book', '대표 트리 카드 → 방문 책 주소');
      assert.equal(state.visit, true, '방문 읽기 전용 화면');
      assert.equal(state.noticeTextInBody, false, '손님 방문 화면에 첫 트리 안내 문구가 없다');
      assert.ok(state.toastHidden || !state.toastText.includes('첫 트리가 생겼어요'), '손님 방문 화면 토스트에 첫 트리 안내가 없다: ' + state.toastText);
      assert.equal(state.notifiedAt, null, '손님 방문은 첫 트리 알림 보냄 기록을 남기지 않는다');
    } finally { await ctx.close(); }
  } finally {
    try { await browser?.close(); } finally { await new Promise(resolve => server.close(resolve)); }
  }
});
