import path from 'node:path';
import { FRAME_LOAD_COUNTER, FRAME_RELOAD_LIMIT, HOME_CARD_STATE, RELOAD_SCREENS, frameReloadUrl, reloadCheckId } from './frame-reload.mjs';
import { sleep, visibleViewFrame } from './browser-runtime.mjs';
import { record } from './result-report.mjs';
export { checkPageLoad, checkResponsive, checkFrameReloads };

async function checkPageLoad(page, target, opts) {
  try {
    await page.goto(target.href, { waitUntil: 'domcontentloaded', timeout: opts.timeout });
  } catch (error) {
    record('page-load', 'page', 'fail', `${target.href} 접속 실패: ${error.message}`);
    return { reachable: false };
  }
  await page.waitForLoadState('load', { timeout: opts.timeout }).catch(() => {});
  await page
    .waitForFunction(() => {
      const frame = document.querySelector('iframe#view');
      return !!frame && !!frame.contentDocument && frame.contentDocument.readyState !== 'loading';
    }, null, { timeout: 20000 })
    .catch(() => {});
  const info = await page.evaluate(() => ({
    title: document.title,
    ready: document.readyState,
    hasNav: !!document.querySelector('nav'),
    hasCommunityMenu: !!document.querySelector('#community-menu'),
    hasStage: !!document.querySelector('main#stage'),
    hasViewFrame: !!document.querySelector('iframe#view'),
    frameUrl: document.querySelector('iframe#view')?.contentWindow?.location?.href || null
  }));
  const ok = info.hasCommunityMenu && info.hasNav;
  record('page-load', 'page', ok ? 'pass' : 'fail',
    `title="${info.title}" ready=${info.ready} menu=${info.hasCommunityMenu} view=${info.hasViewFrame}`, info);
  return info;
}

async function measure(page) {
  const topDoc = await page.evaluate(() => {
    const path = (el) => {
      const parts = [];
      let node = el;
      while (node && node.nodeType === 1 && parts.length < 4) {
        let name = node.tagName.toLowerCase();
        if (node.id) { parts.unshift(`${name}#${node.id}`); break; }
        if (node.className && typeof node.className === 'string') name += '.' + node.className.trim().split(/\s+/).slice(0, 2).join('.');
        parts.unshift(name);
        node = node.parentElement;
      }
      return parts.join('>');
    };
    const de = document.scrollingElement || document.documentElement;
    const vw = window.innerWidth;
    // 2026-11-07: 헤더 탭 줄은 좁은 폭에서 가로 스크롤 컨테이너다. 그 안에서 스크롤로 닿는 요소는
    // 페이지 넘침이 아니다. 스크롤 컨테이너 밖으로 나간 요소만 넘침으로 센다.
    const scrollableAncestor = (el) => {
      for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
        const ox = getComputedStyle(n).overflowX;
        if ((ox === 'auto' || ox === 'scroll') && n.scrollWidth > n.clientWidth + 1) return n;
      }
      return null;
    };
    const overflow = [];
    const scrolledInside = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (!(r.width > 2 && r.height > 2 && r.right > vw + 1)) continue;
      const box = scrollableAncestor(el);
      if (box) { scrolledInside.push({ el: path(el), box: path(box) }); continue; }
      overflow.push({ el: path(el), right: Math.round(r.right) });
    }
    const nodes = [...document.querySelectorAll('button,a,[role="button"],input,select,textarea')]
      .map((el) => ({ el, r: el.getBoundingClientRect(), s: getComputedStyle(el) }))
      .filter(({ r, s }) => r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05);
    const overlaps = [];
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j];
        if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
        const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
        const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (w > 0 && h > 0 && w * h > 4) overlaps.push({ a: path(a.el), b: path(b.el), area: Math.round(w * h), ra: [Math.round(a.r.left), Math.round(a.r.top), Math.round(a.r.width), Math.round(a.r.height)], rb: [Math.round(b.r.left), Math.round(b.r.top), Math.round(b.r.width), Math.round(b.r.height)] });
      }
    }
    return {
      doc: { vw, scrollWidth: de.scrollWidth, clientWidth: de.clientWidth },
      overflow: overflow.slice(0, 15),
      overflowCount: overflow.length,
      scrolledInsideCount: scrolledInside.length,
      overlaps: overlaps.slice(0, 10),
      overlapCount: overlaps.length
    };
  });
  let frameDoc = null;
  let frameOverflow = [];
  let frameOverlaps = [];
  const frame = await visibleViewFrame(page);
  if (frame) {
    try {
      const result = await frame.evaluate(() => {
        const de = document.scrollingElement || document.documentElement;
        const vw = window.innerWidth;
        const overflow = [];
        // iframe 안에서도 최상위 문서와 동일하게, 실제 가로 스크롤 칸 안의 항목은 페이지 넘침이 아니다.
        const scrollableAncestor = (el) => {
          for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
            const ox = getComputedStyle(n).overflowX;
            if ((ox === 'auto' || ox === 'scroll') && n.scrollWidth > n.clientWidth + 1) return n;
          }
          return null;
        };
        for (const el of document.querySelectorAll('body *')) {
          const r = el.getBoundingClientRect();
          if (r.width > 2 && r.height > 2 && r.right > vw + 1 && !scrollableAncestor(el)) {
            overflow.push(Math.round(r.right));
          }
        }
        const pathOf = (el) => { const parts = []; let node = el; while (node && node.nodeType === 1 && parts.length < 4) { let name = node.tagName.toLowerCase(); if (node.id) { parts.unshift(name + '#' + node.id); break; } if (node.className && typeof node.className === 'string') name += '.' + node.className.trim().split(/s+/).slice(0, 2).join('.'); parts.unshift(name); node = node.parentElement; } return parts.join('>'); };
        const nodes = [...document.querySelectorAll('button,a,[role="button"],input,select,textarea')]
          .map((el) => ({ el, r: el.getBoundingClientRect(), s: getComputedStyle(el) }))
          .filter(({ r, s }) => r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05);
        const overlaps = [];
        for (let i = 0; i < nodes.length; i++) {
          for (let j = i + 1; j < nodes.length; j++) {
            const a = nodes[i].r, b = nodes[j].r;
            const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
            const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
            if (w > 0 && h > 0 && w * h > 4) overlaps.push({ a: pathOf(nodes[i].el), b: pathOf(nodes[j].el), area: Math.round(w * h), ra: [Math.round(a.left), Math.round(a.top), Math.round(a.width), Math.round(a.height)], rb: [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)] });
          }
        }
        return { vw, scrollWidth: de.scrollWidth, clientWidth: de.clientWidth, overflow, overlaps: overlaps.slice(0, 10), overlapCount: overlaps.length };
      });
      frameDoc = { vw: result.vw, scrollWidth: result.scrollWidth, clientWidth: result.clientWidth };
      frameOverflow = result.overflow.slice(0, 15);
      frameOverlaps = result.overlaps || [];
      frameOverlaps.count = result.overlapCount;
    } catch { /* frame not ready */ }
  }
  return { topDoc, frameDoc, frameOverflow, frameOverlaps };
}

async function checkResponsive(page, width, height, outDir, stamp) {
  await page.setViewportSize({ width, height }).catch(() => {});
  await sleep(500);
  const m = await measure(page);
  const label = `${width}x${height}`;
  const topScroll = m.topDoc.doc.scrollWidth - m.topDoc.doc.clientWidth;
  const frameScroll = m.frameDoc ? m.frameDoc.scrollWidth - m.frameDoc.clientWidth : 0;
  const scrollOk = topScroll <= 1 && frameScroll <= 1;
  record(`no-hscroll-${width}`, 'layout', scrollOk ? 'pass' : 'fail',
    `top scrollWidth-client=${topScroll}, frame=${frameScroll}`, m);

  const overflowOk = m.topDoc.overflowCount === 0 && m.frameOverflow.length === 0;
  // 2026-11-07: 390·360에서 탭이 잘리는 것은 실제 결함이라 warn 이 아니라 fail 로 본다.
  record(`no-overflow-${width}`, 'layout', overflowOk ? 'pass' : 'fail',
    overflowOk ? `뷰포트를 넘는 요소 없음${m.topDoc.scrolledInsideCount ? ` (탭 줄 안 스크롤 ${m.topDoc.scrolledInsideCount}개)` : ''}`
      : `top ${m.topDoc.overflowCount}개 / frame ${m.frameOverflow.length}개 요소가 오른쪽으로 넘침`
      + (m.topDoc.overflow.length ? ` — 예: ${m.topDoc.overflow.slice(0, 3).map((o) => o.el).join(', ')}` : ''),
    { top: m.topDoc.overflow, frame: m.frameOverflow });

  // 2026-11-10: 좁은 폭에서는 가운데 메뉴를 접고 트리·S·접기(☰)만 남긴다.
  if (width <= 780) {
    const tabs = await page.evaluate(() => {
      const nav = document.querySelector('.app-header nav');
      const more = document.getElementById('mobile-more');
      if (!nav || !more) return { ok: false, reason: 'no-nav-or-more' };
      const items = [...nav.querySelectorAll('button')].filter((b) => b.getClientRects().length > 0);
      const tree = document.getElementById('record-menu');
      return {
        ok: true,
        count: items.length,
        moreVisible: more.getClientRects().length > 0,
        treeVisible: !!tree && tree.getClientRects().length > 0,
        labels: items.map((b) => (b.textContent || '').trim().slice(0, 12))
      };
    }).catch((e) => ({ ok: false, reason: e.message }));
    if (!tabs.ok) record(`tabs-${width}`, 'layout', 'fail', `접기 메뉴 확인 실패: ${tabs.reason}`);
    else record(`tabs-${width}`, 'layout', tabs.moreVisible ? 'pass' : 'fail',
      tabs.moreVisible
        ? `가운데 탭 ${tabs.count}개 접힘 · 접기 메뉴 보임${tabs.treeVisible ? ' · 트리 선택 보임' : ''}`
        : '접기 메뉴가 보이지 않음', { ...tabs });
  }

  const framePairs = Array.isArray(m.frameOverlaps) ? m.frameOverlaps : [];
  const overlapCount = m.topDoc.overlapCount + (m.frameOverlaps.count || 0);
  const pairText = (p) => `${p.a} ${JSON.stringify(p.ra)} ↔ ${p.b} ${JSON.stringify(p.rb)} (area ${p.area})`;
  const examples = [...m.topDoc.overlaps, ...framePairs].slice(0, 3).map(pairText);
  record(`no-overlap-${width}`, 'layout', overlapCount === 0 ? 'pass' : 'warn',
    overlapCount === 0 ? '겹치는 조작 요소 없음' : `겹치는 조작 요소 ${overlapCount}쌍 — ${examples.join(' / ')}`,
    { top: m.topDoc.overlaps, frame: framePairs });

  await page.screenshot({ path: path.join(outDir, `${stamp}-${label}.png`) }).catch(() => {});
  return m;
}

// #477: 프레임 다시 뜨기(무한 새로고침) 검사 — 로그아웃 미리보기에서도 돈다(계정 불필요).
// 화면을 각각 연 뒤 5초 동안 안쪽 프레임(#view·#view-next)이 몇 번 다시 떴는지 센다. 2회 넘으면 fail.
// 첫 화면은 5초 뒤 카드 중 transform이 빈 카드 0장, 가운데 안전 구역 침범 0도 함께 본다.
// 2026-11-12 사고(초당 약 6회 다시 뜸)를 배포 직후에 잡는 것이 목적이다. 근거: 4055286 빌드는 fail, 0693a8e(수리) 다음은 pass.
async function checkFrameReloads(page, target, opts, stamp) {
  const WATCH_MS = 5000;
  const results = [];
  for (const screen of RELOAD_SCREENS) {
    const url = frameReloadUrl(target, screen);
    await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: opts.timeout }).catch(() => {});
    // 세는 장치를 화면 문서보다 먼저 심는다(이미 지난 load는 1로 잡고, 이후 load만 더한다).
    await page.evaluate(FRAME_LOAD_COUNTER).catch(() => {});
    // 화면이 실제로 그려진 뒤부터 5초를 잰다 — 안쪽 문서가 준비되지 않으면 다시 잰다.
    const opened = await page.waitForFunction(() => {
      const el = document.getElementById('view');
      const d = el?.contentDocument;
      return !!(d && d.readyState !== 'loading' && d.body && d.body.children.length > 0);
    }, null, { timeout: 20000 }).then(() => true).catch(() => false);
    const startLoads = await page.evaluate(() => window.__ltFrameLoads?.total ?? 0).catch(() => 0);
    await sleep(WATCH_MS);
    const info = await page.evaluate(() => ({
      loads: { ...(window.__ltFrameLoads || { view: 0, 'view-next': 0, total: 0 }) },
      href: ([document.getElementById('view'), document.getElementById('view-next')].find((el) => el && !el.hidden && el.getClientRects().length > 0) || document.getElementById('view'))?.contentWindow?.location?.href || ''
    })).catch(() => ({ loads: { view: 0, 'view-next': 0, total: 0 }, href: '' }));
    const reloads = Math.max(0, (info.loads.total || 0) - startLoads);
    const extra = { opened, reloads, loads: info.loads, href: String(info.href || '').replace(url.origin, '') };
    if (screen.key === 'home') {
      await sleep(500);
      // 261116 수리: 궤도 애니메이션 표본 경계에서 카드 모서리가 구역 여유선에 순간적으로 닿는 것은
      // main에서도 있는 순간 값이다(대조: main 733bc5b에서 같은 순간 침범 재현). 한 번의 스냅샷은 그
      // 순간과 겹칠 수 있으므로 네 표본을 보고 정착 상태(마지막 표본)로 판정한다 — 몇 표본을 보든
      // 침범이 사라지지 않으면 진짜 배치 결함이므로 여전히 fail이다.
      const cardSamples = [];
      for (let i = 0; i < 4; i++) {
        const s = await page.evaluate(HOME_CARD_STATE).catch(() => null);
        if (s) cardSamples.push(s);
        if (i < 3) await sleep(700);
      }
      extra.cards = cardSamples[cardSamples.length - 1] || { ready: false };
      extra.cardSampleInSafeZone = cardSamples.map((s) => s.inSafeZone);
    }
    results.push({ screen, reloads, extra });
  }
  // 화면별 판정. 한 화면이라도 2회를 넘거나 첫 화면 카드가 어긋나면 fail.
  for (const { screen, reloads, extra } of results) {
    const okReload = reloads <= FRAME_RELOAD_LIMIT;
    // 검사 이름 예: stability/frame-reload-home (record()가 area/id를 붙이므로 id에는 접두사를 넣지 않는다).
    const id = reloadCheckId(screen.key);
    let status = okReload ? 'pass' : 'fail';
    let detail = `${WATCH_MS / 1000}초 동안 프레임 다시 뜸 ${reloads}회 (기준 ${FRAME_RELOAD_LIMIT}회 이하)`;
    if (screen.key === 'home') {
      const c = extra.cards || {};
      const cardsOk = !!c.ready && c.cards > 0 && c.unplaced === 0 && c.inSafeZone === 0;
      if (!okReload || !cardsOk) status = 'fail';
      detail += ` · 카드 ${c.cards ?? 0}장 중 배치 안 된 카드 ${c.unplaced ?? '-'}장 / 가운데 안전 구역 침범 ${c.inSafeZone ?? '-'}장(표본 ${JSON.stringify(extra.cardSampleInSafeZone || [])} 중 마지막 판정)`;
    }
    if (!extra.opened) { status = 'fail'; detail = '안쪽 프레임이 열리지 않아 다시 뜨기를 셀 수 없음 · ' + detail; }
    record(id, 'stability', status, detail, extra);
  }
  const worst = results.reduce((a, b) => (b.reloads > a.reloads ? b : a), results[0]);
  return { screens: results.length, worst: { screen: worst.screen.key, reloads: worst.reloads }, results };
}
