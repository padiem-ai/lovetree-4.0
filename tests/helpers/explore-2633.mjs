const STAMP = '2026-11-20T09:00:00.000Z';

export function exploreCards(count, coverUrl = '') {
  return Array.from({ length: count }, (_, i) => ({
    shareId: 'share' + String(i).padStart(20, '0'), title: `공개 트리 ${i + 1}`, subject: '바다와 달',
    summary: i % 2 ? '아주 긴 공개 트리의 한마디입니다. 두 줄을 넘어가는 내용을 담았습니다. '.repeat(3) : '짧은 설명',
    momentCount: 3, createdAt: STAMP, owner: { handle: `owner${i + 1}` },
    cover: { momentId: 'm1', emotion: '설렘', title: '첫 순간', type: 'photo', url: coverUrl, thumbnailUrl: coverUrl },
    emotions: ['설렘'], saveCount: i % 2 ? 5 : 0,
    stats: { hearts: 4, favorites: 1, hearted: false, favored: false, comments: 6, reactions: { heart: 4 }, mine: [] },
  }));
}

export async function openExploreFixture(browser, base, { width = 1440, height = 900, theme = 'night', cards = exploreCards(18), ownHandle = '', keyboardEntry = false } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', locale: 'ko-KR' });
  const workspace = { revision: 1, subject: 'fixture-explore', writeSubjectBound: true, savedAt: STAMP,
    state: { version: 1, trees: [{ id: 'mine', title: '내 시험 트리', subject: '기록', moments: [] }], prefs: { country: 'kr', favoriteCountries: ['us'], theme } } };
  const reads = [];
  try {
    await context.addInitScript(value => localStorage.setItem('lt41.theme', value), theme);
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== base) return route.abort();
      const reply = json => route.fulfill({ json });
      if (url.pathname === '/api/workspace' && request.method() === 'PUT') {
        const { state, document } = request.postDataJSON();
        workspace.state = state || document || workspace.state;
        workspace.revision += 1;
        return reply(workspace);
      }
      if (url.pathname === '/api/workspace') return reply(workspace);
      if (url.pathname === '/api/account') return reply({ ok: true, subject: workspace.subject });
      if (url.pathname === '/api/account/handle') return reply({ ok: true, handle: ownHandle });
      if (url.pathname === '/api/community/regions') return reply({ ok: true, countries: [{ code: 'kr', count: 2 }, { code: 'us', count: 1 }, { code: 'vn', count: 1 }], totalTrees: cards.length });
      if (url.pathname === '/api/community/shares') {
        const cursor = url.searchParams.get('cursor') || '';
        const region = url.searchParams.get('region') || '';
        reads.push({ cursor, region });
        const items = region === 'jp' ? [] : cards;
        return reply({ ok: true, items: cursor ? items.slice(12) : items.slice(0, 12), totalVisible: items.length,
          nextCursor: !cursor && items.length > 12 ? 'page2' : '', groups: [], groupsAll: [] });
      }
      const share = url.pathname.match(/^\/api\/public\/(?:visits|shares)\/([^/]+)$/)?.[1];
      if (share && cards.some(card => card.shareId === share)) {
        const item = cards.find(card => card.shareId === share);
        const detail = { shareId: share, view: 'book', entryMomentId: 'm1', prefs: {} };
        return reply({ ok: true, visit: detail, share: detail, shelf: [], tree: { id: 'visit-tree', title: item.title,
          subject: item.subject, createdAt: STAMP, updatedAt: STAMP, moments: [1, 2, 3].map(i => ({
            id: `m${i}`, title: `순간 ${i}`, date: '2026-11-20', type: 'memo', note: '공개 시험 기록',
            parentId: i === 1 ? null : 'm1', links: [], createdOrder: i, createdAt: STAMP,
          })) } });
      }
      if (url.pathname.startsWith('/api/')) return reply({ ok: true, items: [] });
      return route.continue();
    });
    const page = await context.newPage();
    await page.goto(`${base}/v41/?account=1#${keyboardEntry ? 'home' : 'explore'}`, { waitUntil: 'domcontentloaded' });
    if (keyboardEntry) await page.locator('#community-menu').press('Enter', { timeout: 5000 });
    await page.locator('#community-panel[open] #community-list .community-card').first().waitFor({ timeout: 12000 });
    await page.waitForFunction(() => document.body.dataset.member === 'in' && window.LT41?.prefs?.country === 'kr', null, { timeout: 12000 });
    return { context, page, reads, workspace };
  } catch (error) {
    await context.close();
    throw error;
  }
}