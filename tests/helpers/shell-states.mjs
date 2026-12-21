// 셸 공통 틀 화면 시험의 상태 준비(#1488): 가짜 계정·가짜 트리·공개 감상 응답으로 상태별 주소를 연다.
// 시험 계정·실제 사용자 기록은 쓰지 않는다. 영상 썸네일은 1px 그림, 영상 iframe은 막는다.
import { createTree, addMoment } from '../../public/v41/domain.mjs';

const T = '2026-11-20T00:00:00.000Z';
const YT = ['dQw4w9WgXcQ', '9bZkp7q19f0', 'kJQP7kiw5Fk', 'JGwWNGJdvx8'];
export const SHARE_ID = 'shell-states-share-0000001';
export const SCREEN_FILES = { shelf: 'track32-bookshelf.html', tree: 'track61-tree.html', board: 'track58-pinboard.html', book: 'track59-sketchbook.html', map: 'track56-network.html', home: 'src064-orbit.html' };
export const INNER_SCREENS = ['shelf', 'tree', 'board', 'book', 'map'];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

export function fixtureTree() {
  let tree = createTree({ subject: '시험 트리', title: '공통 틀 시험 트리', note: '', emotion: '설렘', date: '2026-11-18', url: 'https://www.youtube.com/watch?v=' + YT[0] }, T);
  let parent = tree.moments[0].id;
  [['둘째 순간', '2026-11-17', YT[1]], ['셋째 순간', '2026-11-16', YT[2]], ['넷째 순간', '2026-11-15', YT[3]]].forEach(([title, date, id], i) => {
    tree = addMoment(tree, { title, note: '시험 메모 ' + (i + 1), emotion: '설렘', date, url: 'https://www.youtube.com/watch?v=' + id }, parent, T);
    parent = tree.moments.at(-1).id;
  });
  return { ...tree, inbox: false, createdAt: T, updatedAt: T, moments: tree.moments.map((m) => ({ ...m, createdAt: T, links: m.links || [] })) };
}

/** 상태 하나를 새 브라우저 맥락에서 연다. kind: member(로그인)·guest(로그아웃)·share(공개 감상 손님).
 * workspaceWrites: 쓰기가 필요한 호출자가 주입하는 (state, options) => { handle } 팩터리.
 */
export async function openShellState(browser, origin, { kind = 'member', screen = 'book', width = 1440, height = 900, theme = 'night', lang = 'ko', locale = 'ko-KR', logoutNotice = false, notices = null, touch = false, account = {}, prefs = {}, extraTrees = [], stats = null, tree = fixtureTree(), fail = {}, shareDenied = false, emptyAccount = false, uploads = false, returning = false, newsCounts = null, publicTreeIds = null, workspaceWrites = false } = {}) {
  const memberState = {version:1,trees:emptyAccount?[]:[tree,...extraTrees],prefs};
  if (workspaceWrites !== false && typeof workspaceWrites !== 'function') {
    throw new TypeError('workspaceWrites에는 작업공간 쓰기 팩터리를 넘겨 주세요.');
  }
  const workspace = workspaceWrites && kind === 'member'
    ? await workspaceWrites({...memberState,prefs:{theme,...prefs}},{subjectId:'shell-states-member',now:Date.now})
    : null;
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', locale, timezoneId: 'Asia/Seoul', hasTouch: touch, isMobile: touch });
  // #2022: 기본은 올리기 꺼짐이다. uploads 를 켠 시험만 보관 파일 입구가 있던 때의 화면을 본다(그 시험에만 켠다).
  if (uploads) await ctx.addInitScript(() => { globalThis.LT41_UPLOADS_ENABLED = true; });
  await ctx.addInitScript(([t, ids, notice, back]) => {
    try {
      localStorage.setItem('lt41.theme', t);
      localStorage.setItem('lt41.boardTheme', t === 'garden' ? 'paper' : 'night');
      localStorage.setItem('lt41.discoverAsked', JSON.stringify(ids));
      // #2174: returning 이면 이미 첫 방문 안내를 지난 방문으로 열어, 안내·그 방문의 카드 숨김 없이 화면을 잰다.
      if (back) localStorage.setItem('lt41.homeFirstGuide.261213', '1');
      if (notice) sessionStorage.setItem('lt41.logoutNotice', '1');
    } catch {}
  }, [theme, [tree.id], logoutNotice, returning]);
  await ctx.route('**://i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  await ctx.route('**://img.youtube.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  await ctx.route('**://www.youtube.com/**', (r) => r.abort());
  await ctx.route('**://www.youtube-nocookie.com/**', (r) => r.abort());
  await ctx.route('**/api/**', async (r) => {
    const u = new URL(r.request().url());
    const json = (status, body) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    const member = kind === 'member';
    // #1940: 불러오기 실패 상태 — 가짜 서버가 이 길만 오류로 답한다(fail: {workspace, community, news}에 상태 번호).
    const failing = (code) => json(code, { ok: false, error: { code: 'server_error' }, message: '시험용 서버 오류' });
    if (fail.workspace && u.pathname === '/api/workspace') return failing(fail.workspace);
    if (fail.news && u.pathname.startsWith('/api/community/my-news')) return failing(fail.news);
    if (fail.community && u.pathname.startsWith('/api/community/') && !u.pathname.startsWith('/api/community/my-news')) return failing(fail.community);
    if (shareDenied && (u.pathname === '/api/public/shares/' + SHARE_ID || u.pathname === '/api/public/visits/' + SHARE_ID)) return json(403, { ok: false, error: { code: 'share_private' }, message: '소유자가 이 트리를 나만 보기로 바꿨어요.' });
    if (u.pathname === '/api/public/shares/' + SHARE_ID) return json(200, { ok: true, share: { id: SHARE_ID, view: 'book', entryMomentId: tree.moments[0].id }, tree });
    // #1443 3단계: 공유 주소(#share/…)는 방문 화면 구조로 열려 방문 읽기(/api/public/visits/…)를 쓴다 — 같은 자료를 방문 모양으로 준다.
    if (u.pathname === '/api/public/visits/' + SHARE_ID) return json(200, { ok: true, visit: { shareId: SHARE_ID, view: 'book', entryMomentId: tree.moments[0].id, prefs: {} }, tree, shelf: [] });
    if (u.pathname === '/api/account') return member ? json(200, { ok: true, subject: 'shell-states-member', email: 'member@example.test', ...account }) : json(401, { ok: false, error: { code: 'not_logged_in' } });
    if (u.pathname === '/api/workspace') {
      if (workspace) {
        const request=r.request();
        const result=await workspace.handle({method:request.method(),path:u.pathname,query:u.searchParams,headers:request.headers(),body:request.postData()||''});
        return json(result.status,result.body);
      }
      return member ? json(200, {revision:1,state:memberState,subject:'shell-states-member',writeSubjectBound:true,savedAt:T}) : json(401, {ok:false,error:{code:'not_logged_in'}});
    }
    if (u.pathname === '/api/community/stats' && stats) return json(200, stats);
    // #2711: 서재 새 반응 배치 집계 — 고른 트리별 {heart,comment,favorite}. 요청의 cutoffs(책 열람 시각)에 든 트리는 이미 본 것으로 보고 뺀다(가짜 자료는 모두 그 시각보다 이르다).
    if (u.pathname === '/api/community/my-news/tree-counts') {
      let cutoffs = {};
      try { cutoffs = JSON.parse(r.request().postData() || '{}').cutoffs || {}; } catch {}
      const trees = {};
      for (const [treeId, counts] of Object.entries(newsCounts || {})) if (!cutoffs[treeId]) trees[treeId] = counts;
      return json(200, { ok: true, trees, lastReadAt: null });
    }
    if (u.pathname === '/api/shares' && stats && member) return json(200, { ok: true, shares: (publicTreeIds || [tree.id]).map(treeId => ({ treeId, status: 'active' })) });
    if (u.pathname.startsWith('/api/youtube/oembed')) return json(200, { title: '시험 영상', author_name: '시험 채널', thumbnail_url: 'https://i.ytimg.com/vi/x/hqdefault.jpg', width: 480, height: 270 });
    return json(200, { ok: true, items: [], shares: [] });
  });
  if (notices) await ctx.route('**/api/notices**', (r) => {
    const u = new URL(r.request().url());
    const json = (status, body) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (u.pathname === '/api/notices/active') return json(200, { items: notices.active || [] });
    if (u.pathname === '/api/notices' && r.request().method() === 'GET') return json(200, { items: notices.items || [], unreadCount: (notices.items || []).filter((item) => !item.seen).length });
    return json(200, { ok: true });
  });
  // #1940 31번: fail.notices 에 상태 번호를 두면 공지 목록 요청이 오류로 답한다(0으로 되돌리면 정상 응답).
  await ctx.route('**/api/notices**', (r) => (fail.notices ? r.fulfill({ status: fail.notices, contentType: 'application/json', body: JSON.stringify({ ok: false, error: { code: 'server_error' } }) }) : r.fallback()));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));
  const route = screen === 'map' ? 'network' : screen;
  const query = [kind === 'member' ? 'account=1' : '', lang && lang !== 'ko' ? 'lang=' + encodeURIComponent(lang) : ''].filter(Boolean).join('&');
  const search = query ? '?' + query : '';
  let url;
  if (kind === 'share') url = origin + '/v41/' + search + '#share/' + SHARE_ID + '/' + route;
  else if (screen === 'home') url = origin + '/v41/' + search + '#home';
  else url = origin + '/v41/' + search + '#my/' + route;
  await page.goto(url, { waitUntil: 'load' });
  if (kind === 'member' && emptyAccount) await page.waitForFunction(() => document.body.dataset.member === 'in', null, { timeout: 30000 });
  else if (kind === 'member' && !fail.workspace) await page.waitForFunction(() => window.LT41?.source === 'server', null, { timeout: 30000 });
  if (kind === 'share') await page.waitForFunction(() => window.LT41?.source === 'share', null, { timeout: 30000 });
  if (fail.workspace) await page.waitForTimeout(1500);
  else if (kind === 'guest' && screen !== 'home') await page.waitForFunction(() => !!document.querySelector('#empty h1') && document.querySelector('#empty').getClientRects().length > 0, null, { timeout: 30000 });
  else await page.waitForFunction((f) => { const v = document.querySelector('#view'); const p = v?.contentWindow?.location?.pathname || ''; return !!v && !v.hidden && v.contentDocument?.readyState === 'complete' && (p.endsWith(f) || (f === 'src064-orbit.html' && p.endsWith('/home.html'))); }, SCREEN_FILES[screen], { timeout: 30000 }).catch(() => {});
  await page.evaluate(() => document.fonts?.ready).catch(() => {});
  await page.waitForTimeout(900);
  return { ctx, page, errors, tree, fail };
}

export async function openHeaderSettings(page, {menuTimeout} = {}) {
  const avatar = page.locator('#account-avatar');
  const desktop = await avatar.isVisible();
  await (desktop ? avatar : page.locator('#mobile-more')).click();
  if(menuTimeout)await page.locator(desktop?'#account-popover':'#header-overflow').waitFor({state:'visible',timeout:menuTimeout});
  await page.locator(desktop?'#account-open-settings':'#header-overflow .lt-fold-account').click();
}

/** 보이는 요소의 셸 좌표 상자(소수 한 자리). 안 보이면 null. */
export const BOX_FN = function (selector) {
  const el = typeof selector === 'string' ? document.querySelector(selector) : selector;
  if (!el || !el.getClientRects().length) return null;
  const cs = getComputedStyle(el);
  if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) < 0.05) return null;
  const r = el.getBoundingClientRect();
  const f = (n) => Math.round(n * 10) / 10;
  return { x: f(r.left), y: f(r.top), r: f(r.right), b: f(r.bottom), w: f(r.width), h: f(r.height) };
};

/** 화면 iframe(#view) 안에서 보이는 단추·링크·입력과 글자를 가진 요소를 셸 좌표로 모은다(그림자 DOM 포함). */
export const FRAME_ITEMS_FN = function (clipToFrame = false) {
  const out = [];
  const v = document.querySelector('#view');
  const doc = v?.contentDocument;
  if (!doc) return out;
  const fr = v.getBoundingClientRect(), fs = getComputedStyle(v);
  const offsetX = fr.left + parseFloat(fs.borderLeftWidth) + parseFloat(fs.paddingLeft);
  const offsetY = fr.top + parseFloat(fs.borderTopWidth) + parseFloat(fs.paddingTop);
  const walk = (root) => {
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) walk(el.shadowRoot);
      const cs = el.ownerDocument.defaultView.getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) < 0.05) continue;
      // 조상이 투명(opacity 0)·숨김이면 눈에 보이지 않는다 — 계산에서 뺀다.
      if (el.checkVisibility && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      const interactive = /^(BUTTON|A|INPUT|SELECT|TEXTAREA)$/.test(el.tagName);
      const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
      if (!own && !interactive) continue;
      const clientWidth = doc.documentElement.clientWidth, clientHeight = doc.documentElement.clientHeight;
      const x = offsetX + (clipToFrame ? Math.max(0, r.left) : r.left);
      const y = offsetY + (clipToFrame ? Math.max(0, r.top) : r.top);
      const right = offsetX + (clipToFrame ? Math.min(clientWidth, r.right) : r.right);
      const b = offsetY + (clipToFrame ? Math.min(clientHeight, r.bottom) : r.bottom);
      if (b <= offsetY || y >= offsetY + v.contentDocument.documentElement.clientHeight || right <= offsetX || x >= offsetX + v.contentDocument.documentElement.clientWidth) continue;
      // 굴러가는 상자(실제로 넘쳐 스크롤되는 조상) 안의 내용인지 — 화면에 고정된 단추 줄·안내와 구분한다.
      let scroll = false;
      // 문서 전체(html·body)의 스크롤은 세지 않는다 — 요소 안의 실제 스크롤 상자(가로 목록·판)만 굴러가는 내용으로 본다.
      for (let n = el.parentElement; n && n !== n.ownerDocument.body && n !== n.ownerDocument.documentElement; n = n.parentElement) {
        const s = n.ownerDocument.defaultView.getComputedStyle(n);
        const sy = /auto|scroll/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 1;
        const sx = /auto|scroll/.test(s.overflowX) && n.scrollWidth > n.clientWidth + 1;
        if (sy || sx) { scroll = true; break; }
      }
      out.push({ tag: el.tagName.toLowerCase(), interactive, scroll, fixed: cs.position === 'fixed' || cs.position === 'sticky', t: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40), x, y, r: right, b });
    }
  };
  walk(doc);
  return out;
};

export const overlapArea = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.y, b.y));
export const gapBetween = (a, b) => {
  const dx = Math.max(0, Math.max(a.x, b.x) - Math.min(a.r, b.r));
  const dy = Math.max(0, Math.max(a.y, b.y) - Math.min(a.b, b.b));
  return Math.round(Math.hypot(dx, dy) * 10) / 10;
};

/** 요소 글자색과 실제 바탕(겹친 반투명 바탕을 쌓아 계산)의 대비. page.evaluate(CONTRAST_FN, '선택자'). */
export const CONTRAST_FN = function (target) {
  const el = typeof target === 'string' ? document.querySelector(target) : target;
  if (!el) return null;
  const parse = (c) => { const m = String(c).match(/[\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m.length > 3 ? m[3] : 1 }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const layers = [];
  for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.a > 0) layers.push(c); if (c.a >= 1) break; }
  const root = parse(getComputedStyle(document.documentElement).backgroundColor);
  let bg = layers.length && layers[layers.length - 1].a >= 1 ? { r: 0, g: 0, b: 0 } : (root.a > 0 ? root : { r: 255, g: 255, b: 255 });
  for (const l of layers.reverse()) bg = { r: l.r * l.a + bg.r * (1 - l.a), g: l.g * l.a + bg.g * (1 - l.a), b: l.b * l.a + bg.b * (1 - l.a) };
  const f0 = parse(getComputedStyle(el).color);
  const fg = { r: f0.r * f0.a + bg.r * (1 - f0.a), g: f0.g * f0.a + bg.g * (1 - f0.a), b: f0.b * f0.a + bg.b * (1 - f0.a) };
  const a = lum(fg), b = lum(bg);
  return { ratio: Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100, size: parseFloat(getComputedStyle(el).fontSize) };
};
