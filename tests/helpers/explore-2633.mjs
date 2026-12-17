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

// #2824 B: 사람 목록(GET /api/community/people) 한 줄 — 사람 정보에 대표 트리 카드 한 장을 얹은 서버 응답 모양.
// 트리 수는 1·2·3이 돌아가며 나오고, 네 명에 한 명은 새로 온 사람이다.
export function explorePeople(count) {
  return exploreCards(count).map((card, i) => ({
    owner: { handle: card.owner.handle, aiTester: false }, bio: null, treeCount: (i % 3) + 1,
    lastActivityAt: STAMP, fresh: i % 4 === 0, representative: 'auto', card,
  }));
}

// people을 주면 사람 목록을 답한다(없으면 지금처럼 빈 응답 → 화면은 트리 목록으로 받는다).
// member=false는 로그아웃 방문, follows는 내가 팔로우한 공개 아이디, lang은 주소의 개발용 언어(?lang=)다.
export async function openExploreFixture(browser, base, { width = 1440, height = 900, theme = 'night', cards = exploreCards(18), ownHandle = '', keyboardEntry = false, people = null, follows = [], member = true, lang = '' } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', locale: 'ko-KR' });
  const workspace = { revision: 1, subject: 'fixture-explore', writeSubjectBound: true, savedAt: STAMP,
    state: { version: 1, trees: [{ id: 'mine', title: '내 시험 트리', subject: '기록', moments: [] }], prefs: { country: 'kr', favoriteCountries: ['us'], theme } } };
  const reads = [], peopleReads = [], followReads = [];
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
      if (url.pathname === '/api/community/people' && people) {
        const cursor = url.searchParams.get('cursor') || '';
        const scope = url.searchParams.get('scope') || '';
        peopleReads.push({ cursor, scope, region: url.searchParams.get('region') || '', sort: url.searchParams.get('sort') || '' });
        const rows = scope === 'follow' ? people.filter(row => follows.includes(row.owner.handle)) : people;
        return reply({ ok: true, items: cursor ? rows.slice(12) : rows.slice(0, 12),
          nextCursor: !cursor && rows.length > 12 ? 'page2' : null, counts: { people: rows.length } });
      }
      if (url.pathname === '/api/community/me/follows') {
        followReads.push(request.method());
        return member ? reply({ ok: true, items: follows.map(handle => ({ handle })) })
          : route.fulfill({ status: 401, json: { error: { code: 'unauthenticated' } } });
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
    const search = [member ? 'account=1' : '', lang ? `lang=${lang}` : ''].filter(Boolean).join('&');
    await page.goto(`${base}/v41/${search ? '?' + search : ''}#${keyboardEntry ? 'home' : 'explore'}`, { waitUntil: 'domcontentloaded' });
    if (keyboardEntry) await page.locator('#community-menu').press('Enter', { timeout: 5000 });
    await page.locator('#community-panel[open] #community-list .community-card').first().waitFor({ timeout: 12000 });
    if (member) await page.waitForFunction(() => document.body.dataset.member === 'in' && window.LT41?.prefs?.country === 'kr', null, { timeout: 12000 });
    return { context, page, reads, workspace, peopleReads, followReads };
  } catch (error) {
    await context.close();
    throw error;
  }
}
// #2824 B: 사람 카드·팔로우한 사람들 띠·사람별 줄을 숫자로 잰다(화면 안에서 돌므로 바깥 변수를 쓰지 않는다).
// 돌려주는 목록이 비어 있어야 통과다: 겹침, 틀 밖으로 나감, 글자 잘림, 누를 자리 44px 미만, 깨진 글자, 가로 넘침.
export function peopleAudit() {
  const panel = document.querySelector('#community-tree-panel');
  const problems = [];
  const box = node => node.getBoundingClientRect();
  const shown = node => { const r = box(node); return r.width > 0 && r.height > 0; };
  const all = selector => [...panel.querySelectorAll(selector)].filter(shown);
  const hit = (a, b) => {
    const x = box(a), y = box(b);
    return Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 1;
  };
  const pairs = (nodes, what) => nodes.forEach((a, i) => nodes.slice(i + 1).forEach(b => { if (hit(a, b)) problems.push('겹침: ' + what); }));
  const inside = (node, frame, what) => {
    const r = box(node);
    if (r.left < frame.left - 1 || r.right > frame.right + 1) problems.push('틀 밖: ' + what);
  };
  const cut = (node, what) => { if (node && shown(node) && node.scrollWidth > node.clientWidth + 1) problems.push('잘림: ' + what); };
  for (const card of all('.community-card-people')) {
    const row = card.querySelector('.community-card-person');
    if (!row || !shown(row)) { problems.push('사람 줄 없음'); continue; }
    const fresh = card.querySelector('.community-card-fresh');
    pairs([...row.children].filter(shown), '사람 줄 안');
    for (const part of [row, ...row.children, fresh].filter(node => node && shown(node))) inside(part, box(card), '카드 ' + part.className);
    cut(row.querySelector('.community-card-person-count'), '트리 수');
    cut(fresh, '새로 온 사람 표시');
    if (fresh && shown(fresh)) for (const other of [card.querySelector('.community-card-title'), row]) if (other && hit(fresh, other)) problems.push('겹침: 새로 온 사람 표시');
  }
  pairs(all('#community-list .community-card'), '카드끼리');
  const frame = box(panel);
  for (const node of all('.community-people-top, .community-follow-strip, .community-follow-strip-title, .community-follow-strip-list, .community-follow-people, .community-follow-person')) inside(node, frame, node.className);
  pairs(all('.community-follow-chip'), '팔로우 칩');
  pairs(all('.community-follow-person'), '팔로우한 사람 줄');
  for (const person of all('.community-follow-person')) {
    pairs([...person.children].filter(shown), '팔로우한 사람 줄 안');
    for (const part of person.querySelectorAll('.community-follow-person-handle, .community-follow-person-meta')) inside(part, box(person), part.className);
  }
  for (const strip of all('.community-follow-strip')) {
    if (hit(strip.querySelector('.community-follow-strip-title'), strip.querySelector('.community-follow-strip-list'))) problems.push('겹침: 띠 제목과 칩');
    cut(strip.querySelector('.community-follow-strip-title'), '띠 제목');
  }
  const top = panel.querySelector('.community-people-top'), list = panel.querySelector('#community-list');
  if (top && shown(top) && list && shown(list) && hit(top, list)) problems.push('겹침: 띠와 카드 목록');
  for (const link of all('.community-follow-chip, .community-follow-person-handle')) {
    const r = box(link);
    if (r.width < 44 || r.height < 44) problems.push('누를 자리 ' + Math.round(r.width) + 'x' + Math.round(r.height));
  }
  if (/undefined|null|NaN/.test(panel.innerText)) problems.push('깨진 글자');
  if (document.scrollingElement.scrollWidth > innerWidth + 1) problems.push('가로 넘침');
  return problems;
}
