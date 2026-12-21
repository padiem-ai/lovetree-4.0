// #1941 글자 대비·크기를 "실제로 그려진 모습"으로 잰다(대비 4.5:1, 큰 글자 3:1 · 글자 12px).
// 변수 값끼리 계산하지 않는다: 글자 색은 브라우저가 계산한 값(반투명·조상 opacity 포함)을 읽고,
// 바탕은 모든 글자를 투명하게 만든 화면을 한 장 찍어 글자 자리의 점들을 표본으로 읽는다(그라데이션·그림 위도 같은 방식).
// 두 쪽 모두 같은 함수를 쓴다: tests/v41-font-floor-548.test.mjs(화면 시험)와 화면 캡처 스크립트.
import { createTree, addMoment } from '../../public/v41/domain.mjs';

const EMOTIONS = ['설렘', '위로', '벅참', '그리움', '고마움', '즐거움'];

/** 순간이 여러 개인 가짜 트리들(운영 자료 아님). */
export function sampleTrees({ chain = false } = {}) {
  const specs = [['모아둔 순간', '가수', 7], ['아일릿 직캠', '아일릿', 4], ['민주 직캠 다시보기', '민주', 2]];
  return specs.map(([title, subject, count], t) => {
    const base = { subject, title, note: '남기고 싶은 마음 ' + title, emotion: EMOTIONS[t % 6], date: '2026-11-2' + (t + 1), url: '' };
    let tree = createTree(base, '2026-11-2' + (t + 1) + 'T00:00:00Z');
    tree.moments[0].keywords = ['가수:' + subject];
    for (let i = 1; i < count; i += 1) {
      tree = addMoment(tree, { ...base, title: title + ' 순간 ' + i, note: '이어서 남긴 이야기 ' + i, emotion: EMOTIONS[(t + i) % 6], date: '2026-11-' + String(20 - i).padStart(2, '0') }, chain ? tree.moments[i - 1].id : tree.moments[0].id, '2026-11-2' + (t + 1) + 'T00:00:0' + i + 'Z');
      tree.moments[i].keywords = ['가수:' + subject];
    }
    tree.id = 'f0000000-0000-4000-8000-00000000000' + (t + 1);
    return tree;
  });
}

const COMMUNITY_CARDS = Array.from({ length: 4 }, (_, i) => ({
  shareId: 'mock-share-' + String(i + 1).padStart(16, '0'), title: '공개 트리 ' + (i + 1), subject: '음악과 무대', summary: '서로 다른 순간을 천천히 살펴보세요.',
  momentCount: 8, aiTester: i % 2 === 0, publicDisplayName: '시험 공개자', owner: { handle: 'wind_garden' }, createdAt: '2026-11-20T00:00:00.000Z',
  cover: { title: '첫 순간', type: 'photo', url: '' }, stats: { hearts: 3, favorites: 1, hearted: false, favored: false, reactions: { heart: 3 }, mine: [] }
}));
const COMMUNITY_MOMENTS = ['첫 순간', '다음 순간'].map((id, i) => ({ id, videoId: 'a' + String(i).repeat(10), shareId: COMMUNITY_CARDS[0].shareId, treeTitle: '공개 트리 1', ownerName: '공개 사용자', owner: { handle: 'wind_garden' }, title: id, date: '2026-11-0' + (i + 1), emotion: '설렘', parentId: null, keywords: [], aiTester: i === 0, url: 'https://www.youtube.com/shorts/a' + String(i).repeat(10), thumbnail: 'https://i.ytimg.com/vi/a' + String(i).repeat(10) + '/hqdefault.jpg' }));
const json = (route, body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

/** 로그인한 회원 화면(가짜 자료). origin 은 시험 서버 주소. */
export async function bootMember(browser, origin, { theme = 'night', width = 1440, height = width === 390 ? 844 : 900, chain = false, fixture = null } = {}) {
  const mobile = width <= 780;
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce', hasTouch: mobile, isMobile: mobile, deviceScaleFactor: 1 });
  await ctx.addInitScript((value) => { try { localStorage.setItem('lt41.theme', value); localStorage.setItem('lt41.updatesSeen', '4.1.99'); } catch {} }, theme);
  const trees = fixture?.trees ?? sampleTrees({ chain });
  const cards = fixture?.cards ?? COMMUNITY_CARDS;
  await ctx.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === 'i.ytimg.com') return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="640"><rect width="360" height="640" fill="#526177"/></svg>' });
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/api/workspace') return json(route, { revision: 1, state: { version: 1, trees, prefs: { theme } }, subject: 'fixture-contrast', writeSubjectBound: true, savedAt: '2026-11-28T00:00:00.000Z' });
    if (url.pathname === '/api/community/stats' && fixture?.stats) return json(route, fixture.stats);
    if (url.pathname === '/api/community/shares') return json(route, { ok: true, items: cards, totalVisible: cards.length, groups: [], groupsAll: [], nextCursor: '' });
    if (url.pathname === '/api/public/moments') return json(route, { items: COMMUNITY_MOMENTS, total: COMMUNITY_MOMENTS.length, groups: [] });
    // #1443 3단계: 둘러보기 카드는 방문하기로 들어간다 — 카드의 트리를 방문 읽기로 준다(트리 아이디 = 공유 아이디).
    const visitCard = url.pathname.startsWith('/api/public/visits/') && COMMUNITY_CARDS.find((card) => url.pathname.endsWith('/' + card.shareId));
    if (visitCard) {
      const tree = createTree({ subject: visitCard.subject, note: visitCard.summary, emotion: '설렘', date: '2026-11-20', url: '' }, '2026-11-20T00:00:00Z');
      tree.id = visitCard.shareId; tree.title = visitCard.title;
      return json(route, { ok: true, visit: { shareId: visitCard.shareId, view: 'book', entryMomentId: tree.moments[0].id, owner: visitCard.owner, prefs: {} }, tree, shelf: [] });
    }
    if (/^\/api\/community\/shares\/[^/]+\/stats$/.test(url.pathname)) return json(route, { ok: true, stats: COMMUNITY_CARDS[0].stats });
    if (url.pathname.startsWith('/api/')) return json(route, { ok: true, items: [], shares: [], trees: [] });
    return route.continue();
  });
  const page = await ctx.newPage();
  await page.goto(origin + '/v41/?account=1', { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 30000 });
  await page.waitForFunction(() => document.getElementById('stage-loading')?.hidden === true, null, { timeout: 20000 }).catch(() => {});
  const intro = page.getByRole('button', { name: '아니요', exact: true });
  if (await intro.isVisible().catch(() => false)) await intro.click();
  return { ctx, page };
}

export async function openView(page, file) {
  await page.locator('[data-view="' + file + '"]').first().evaluate((button) => button.click());
  await page.waitForFunction((name) => { const frame = document.querySelector('iframe#view'); return !!frame && !frame.hidden && frame.contentWindow?.location.pathname.endsWith('/' + name) && frame.contentDocument?.readyState === 'complete'; }, file, { timeout: 30000 });
  await page.waitForTimeout(900);
}

/** 문서 하나 안에서 도는 글자 수집(직렬화되므로 바깥 변수를 쓰지 않는다). */
function collectInFrame(options = {}) {
  const out = [];
  const parse = (text) => { const m = /rgba?\(([^)]+)\)/.exec(text || ''); if (m) { const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; } const srgb = /^color\(srgb\s+([^)]+)\)$/.exec(text || ''); if (!srgb) return null; const p=srgb[1].split(/[\s,/]+/).filter(Boolean).map(Number); return {r:p[0]*255,g:p[1]*255,b:p[2]*255,a:p.length>3?p[3]:1}; };
  const label = (el) => { let s = el.tagName.toLowerCase(); if (el.id) s += '#' + el.id; const c = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).join('.') : ''; return c ? s + '.' + c : s; };
  const up = (el) => { const list = []; for (let n = el; n; n = n.parentElement || (n.getRootNode && n.getRootNode().host)) list.push(n); return list; };
  const shown = (el) => up(el).every((n) => { const cs = getComputedStyle(n); return cs.display !== 'none' && cs.visibility !== 'hidden' && !n.hidden; });
  const clip = (el, r) => { let b = { l: r.left, t: r.top, r: r.right, b: r.bottom }; for (let n = options.selectors?.length ? el : el.parentElement || (el.getRootNode && el.getRootNode().host); n; n = n.parentElement || (n.getRootNode && n.getRootNode().host)) { const cs = getComputedStyle(n); if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') { const q = n.getBoundingClientRect(); b = { l: Math.max(b.l, q.left), t: Math.max(b.t, q.top), r: Math.min(b.r, q.right), b: Math.min(b.b, q.bottom) }; } } return b; };
  const walk = (root) => {
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) walk(el.shadowRoot);
      if (['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'HEAD', 'META', 'LINK', 'TITLE'].includes(el.tagName)) continue;
      let own = false;
      for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { own = true; break; }
      if (!own || !shown(el)) continue;
      if (options.selectors?.length && !options.selectors.some(selector => el.matches(selector))) continue;
      const cs = getComputedStyle(el);
      const rects = [];
      for (const n of el.childNodes) {
        if (n.nodeType !== 3 || !n.textContent.trim()) continue;
        const range = document.createRange(); range.selectNodeContents(n);
        for (const q of range.getClientRects()) { const c = clip(el, q); if (c.r - c.l > 1 && c.b - c.t > 1 && c.r > 0 && c.b > 0 && c.l < innerWidth && c.t < innerHeight) rects.push({ x: Math.max(0, c.l), y: Math.max(0, c.t), w: Math.min(innerWidth, c.r) - Math.max(0, c.l), h: Math.min(innerHeight, c.b) - Math.max(0, c.t) }); }
      }
      if (!rects.length) continue;
      // 그림자 DOM 안의 글자(첫 화면의 순간 목록 등)는 문서의 elementFromPoint 가 호스트만 돌려줘 늘 '가려짐'으로 읽힌다 — shadowAware 일 때는 그 글자가 속한 뿌리에서 묻는다.
      const root = options.shadowAware && el.getRootNode && el.getRootNode().elementFromPoint ? el.getRootNode() : document;
      const top = root.elementFromPoint(rects[0].x + rects[0].w / 2, rects[0].y + rects[0].h / 2);
      // #2633: 분할 카드에서는 카드 전체를 덮는 .community-card-open 아래 글자(제목·설명)가 '가려짐'으로 읽힌다.
      // 덮개는 투명 단추라 글자를 가리지 않으므로, 같은 카드 안의 덮개가 맨 위에 있어도 가려진 것으로 보지 않는다.
      // 맨 아래 줄(.community-card-meta)은 직접 텍스트가 없고 감정·날짜·수 칩 자식들의 글자만 있으므로, 그 자식들도 함께 본다.
      const cardOpen = top && top.classList && top.classList.contains('community-card-open') ? top.closest('.community-card') : null;
      let covered = !(top && (top === el || el.contains(top) || top.contains(el) || (cardOpen && cardOpen.contains(el)) || (top.getRootNode && top.getRootNode().host && (el.contains(top.getRootNode().host) || top.getRootNode().host.contains(el)))));
      if (covered && el.classList && el.classList.contains('community-card-meta')) {
        // 자식 글자의 위치에서도 덮개가 글자를 가리는지 다시 본다(덮개 아래여도 가려진 것으로 보지 않는다).
        for (const child of el.querySelectorAll('*')) {
          const cs2 = getComputedStyle(child);
          if (cs2.display === 'none' || cs2.visibility === 'hidden') continue;
          const b = child.getBoundingClientRect();
          if (b.width < 2 || b.height < 2) continue;
          const t2 = root.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
          const co2 = t2 && t2.classList && t2.classList.contains('community-card-open') ? t2.closest('.community-card') : null;
          if (t2 && (t2 === child || t2 === el || el.contains(t2) || t2.contains(child) || t2.contains(el) || (co2 && co2 === el.closest('.community-card')))) { covered = false; break; }
        }
      }
      const fill = cs.webkitTextFillColor && cs.webkitTextFillColor !== cs.color ? cs.webkitTextFillColor : cs.color;
      const opacity = up(el).reduce((product, n) => product * Number(getComputedStyle(n).opacity || 1), 1);
      const scale = up(el).reduce((product,n)=>{const transform=getComputedStyle(n).transform;return transform==='none'?product:product*Math.hypot(new DOMMatrixReadOnly(transform).c,new DOMMatrixReadOnly(transform).d);},1);
      out.push({ sel: label(el), text: el.textContent.trim().replace(/\s+/g, ' ').slice(0, 40), fs: parseFloat(cs.fontSize), visualFs: parseFloat(cs.fontSize)*scale, fw: Number(cs.fontWeight) || 400, color: parse(fill), opacity, rects, covered, dialog: !!el.closest('dialog') });
    }
  };
  walk(document);
  return out;
}

const HIDE_TEXT = '*,*::before,*::after{-webkit-text-fill-color:transparent!important;text-shadow:none!important;caret-color:transparent!important;text-decoration-color:transparent!important}::placeholder{color:transparent!important;-webkit-text-fill-color:transparent!important}';
const luminance = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
const ratioOf = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** 필요한 대비: 24px 이상 또는 18.66px 이상 굵은 글자는 3:1, 나머지는 4.5:1. */
export const neededRatio = (item) => (item.fs >= 24 || (item.fs >= 18.66 && item.fw >= 700)) ? 3 : 4.5;

/**
 * 지금 화면(셸과 안쪽 프레임)의 보이는 글자 전부를 잰다.
 * 반환: [{ sel, text, fs, ratio, fg, bg, covered, dialog }] — ratio 는 가장 나쁜 표본의 대비.
 */
export async function scanText(page, options = {}) {
  const parts = [];
  for (const frame of page.frames()) {
    if (frame.isDetached()) continue;
    let offset = { x: 0, y: 0 };
    if (frame.parentFrame()) {
      const holder = await frame.frameElement().catch(() => null);
      if (!holder) continue;
      const box = await holder.boundingBox();
      const visible = await holder.evaluate((el) => !el.hidden && getComputedStyle(el).visibility !== 'hidden' && el.getClientRects().length > 0).catch(() => false);
      if (!box || !visible) continue;
      const inset = options.selectors?.length ? await holder.evaluate(el=>{const cs=getComputedStyle(el);return {x:el.clientLeft+parseFloat(cs.paddingLeft),y:el.clientTop+parseFloat(cs.paddingTop)};}) : {x:0,y:0};
      offset = { x: box.x + inset.x, y: box.y + inset.y };
    }
    const items = await frame.evaluate(collectInFrame, options).catch(() => null);
    if (items) parts.push({ frame, offset, items });
  }
  let png;
  try {
    for (const part of parts) {
      part.style = await part.frame.addStyleTag({ content: HIDE_TEXT }).catch(() => null);
      if (options.hideShadowText) await part.frame.evaluate(css=>{
        const visit=root=>{for(const e of root.querySelectorAll('*'))if(e.shadowRoot){const style=document.createElement('style');style.dataset.ltContrastScan='';style.textContent=css;e.shadowRoot.append(style);visit(e.shadowRoot);}};visit(document);
      },HIDE_TEXT);
    }
    await page.waitForTimeout(150);
    png = await page.screenshot({ type: 'png', animations: 'disabled' });
  } finally {
    for(const part of parts){
      await part.style?.evaluate(node=>node.remove()).catch(()=>{});
      if(options.hideShadowText)await part.frame.evaluate(()=>{const visit=root=>{for(const e of root.querySelectorAll('*'))if(e.shadowRoot){e.shadowRoot.querySelectorAll('style[data-lt-contrast-scan]').forEach(style=>style.remove());visit(e.shadowRoot);}};visit(document);}).catch(()=>{});
    }
  }
  const jobs = parts.flatMap((part) => part.items.map((item) => item.rects.map((r) => ({ x: r.x + part.offset.x, y: r.y + part.offset.y, w: r.w, h: r.h }))));
  const samples = await page.evaluate(async ({ b64, jobs: list }) => {
    const image = new Image(); image.src = 'data:image/png;base64,' + b64; await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
    const g = canvas.getContext('2d', { willReadFrequently: true }); g.drawImage(image, 0, 0);
    return list.map((rects) => { const points = []; for (const r of rects) { const nx = Math.max(2, Math.min(8, Math.round(r.w / 6))), ny = Math.max(1, Math.min(3, Math.round(r.h / 8))); for (let i = 0; i < nx; i += 1) for (let j = 0; j < ny; j += 1) { const x = Math.min(canvas.width - 1, Math.max(0, Math.floor(r.x + (i + 0.5) * r.w / nx))), y = Math.min(canvas.height - 1, Math.max(0, Math.floor(r.y + (j + 0.5) * r.h / ny))); const d = g.getImageData(x, y, 1, 1).data; points.push([d[0], d[1], d[2]]); } } return points; });
  }, { b64: png.toString('base64'), jobs });
  let index = 0;
  const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const rows = [];
  for (const part of parts) {
    for (const item of part.items) {
      const points = samples[index++];
      let worst = null;
      if (item.color && points.length) {
        const alpha = item.color.a * item.opacity;
        for (const bg of points) {
          const fg = [item.color.r * alpha + bg[0] * (1 - alpha), item.color.g * alpha + bg[1] * (1 - alpha), item.color.b * alpha + bg[2] * (1 - alpha)];
          const r = ratioOf(fg, bg);
          if (!worst || r < worst.r) worst = { r, fg, bg };
        }
      }
      rows.push({ sel: item.sel, text: item.text, fs: item.fs, visualFs:item.visualFs, fw: item.fw, ratio: worst ? Math.round(worst.r * 100) / 100 : null, fg: worst ? hex(worst.fg) : '', bg: worst ? hex(worst.bg) : '', covered: item.covered, dialog: item.dialog });
    }
  }
  return rows;
}

/** 문서 하나 안의 누를 수 있는 것들: 보이는 크기와 ::before/::after 로 넓힌 누름 영역(보이는 모양은 그대로). */
function collectHitsInFrame() {
  const out = [];
  const label = (el) => { let s = el.tagName.toLowerCase(); if (el.id) s += '#' + el.id; const c = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).join('.') : ''; return c ? s + '.' + c : s; };
  const up = (el) => { const list = []; for (let n = el; n; n = n.parentElement || (n.getRootNode && n.getRootNode().host)) list.push(n); return list; };
  const shown = (el) => up(el).every((n) => { const cs = getComputedStyle(n); return cs.display !== 'none' && cs.visibility !== 'hidden' && !n.hidden; });
  const walk = (root) => {
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) walk(el.shadowRoot);
      if (!el.matches('button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab],[role=menuitem]') || !shown(el)) continue;
      const q = el.getBoundingClientRect();
      if (q.width < 1 || q.height < 1 || q.right <= 0 || q.bottom <= 0 || q.left >= innerWidth || q.top >= innerHeight) continue;
      let h = { l: q.left, t: q.top, r: q.right, b: q.bottom };
      for (const pseudo of ['::before', '::after']) {
        const p = getComputedStyle(el, pseudo);
        if (p.content === 'none' || p.content === 'normal' || p.position !== 'absolute' || p.pointerEvents === 'none') continue;
        const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
        const L = num(p.left), T = num(p.top), R = num(p.right), B = num(p.bottom);
        const l = L === null ? q.left : q.left + L, t = T === null ? q.top : q.top + T, r = R === null ? q.right : q.right - R, b = B === null ? q.bottom : q.bottom - B;
        if (r > l && b > t) h = { l: Math.min(h.l, l), t: Math.min(h.t, t), r: Math.max(h.r, r), b: Math.max(h.b, b) };
      }
      const top = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, (q.left + q.right) / 2)), Math.min(innerHeight - 1, Math.max(0, (q.top + q.bottom) / 2)));
      const covered = !(top && (top === el || el.contains(top) || top.contains(el)));
      out.push({ sel: label(el), text: (el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ').slice(0, 24), hitW: Math.round((h.r - h.l) * 10) / 10, hitH: Math.round((h.b - h.t) * 10) / 10, visW: Math.round(q.width * 10) / 10, visH: Math.round(q.height * 10) / 10, covered });
    }
  };
  walk(document);
  return out;
}

/** 지금 화면(셸과 보이는 안쪽 프레임)의 누를 수 있는 것들의 누름 영역을 잰다. */
export async function scanHits(page) {
  const rows = [];
  for (const frame of page.frames()) {
    if (frame.isDetached()) continue;
    if (frame.parentFrame()) {
      const holder = await frame.frameElement().catch(() => null);
      const visible = holder ? await holder.evaluate((el) => !el.hidden && getComputedStyle(el).visibility !== 'hidden' && el.getClientRects().length > 0).catch(() => false) : false;
      if (!visible) continue;
    }
    rows.push(...(await frame.evaluate(collectHitsInFrame).catch(() => [])));
  }
  return rows;
}
