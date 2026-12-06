// 카드 크기 예약, 실측, 계산 결과 보관. 상태와 시작 순서는 board.js가 맡는다.
function boardReservedHeight(id) {
  const height = reservedHeights.get(id) || BASE_RESERVED_H;
  // 세로 영상은 기존 카드 사이 여백에 순서 단추 줄까지 들어가지 않는다.
  return height === YT_VERTICAL_RESERVED_H && canEditBoard && !LTDEMO.readOnly
    ? height + ORDER_CONTROLS_SPACE
    : height;
}

function reservedH(m) {
  return boardReservedHeight(m.id);
}

function featuredForWidth() {
  return innerWidth < 700 ? featuredMomentId() : '';
}

// CSS의 카드 폭(휴대폰 160·첫 순간과 가운데 카드 264, 넓은 화면 242·첫 순간 264)과 같은 값이다.
function cardWidthOf(m, featured) {
  if (innerWidth < 700) return m.id === featured ? 264 : 160;
  return m.first ? 264 : 242;
}

function resetSizeCaches() {
  sizeByKey.clear();
  sizeById.clear();
  sizeInfoById.clear();
  sizeStats.clear();
  sizeEpoch++;
}

// 폭 구분(휴대폰·넓은 화면)·가운데 카드·쓰기 가능 여부가 바뀌면 기억한 크기를 버린다.
function syncSizeContext(featured) {
  const ctx = [innerWidth < 700 ? 'n' : 'w', featured, canEditBoard && !LTDEMO.readOnly ? 'e' : ''].join('|');
  if (ctx === sizeContext) return;
  sizeContext = ctx;
  resetSizeCaches();
}

function sizeInfo(m, featured) {
  const id = String(m.id);
  let info = sizeInfoById.get(id);
  if (!info) {
    const tags = !!m.keywords?.length && (window.LTTagLine?.cardTags?.(m.keywords) || []).length > 0;
    const kind = m.url ? window.LTMedia?.describe?.(m.url)?.kind || 'u' : m.type;
    const variable =
      tags || (m.type === 'note' && !m.url) || (!!m.url && kind !== 'youtube' && kind !== 'video' && kind !== 'photo');
    info = {
      variable,
      key: [
        innerWidth < 700 ? 'n' : 'w',
        m.first ? 'f' : '',
        m.id === featured ? 'F' : '',
        kind,
        reservedH(m),
        m.cardStyle || '',
        tags ? 'T' : '',
        canEditBoard && !LTDEMO.readOnly ? 'e' : ''
      ].join('|')
    };
    sizeInfoById.set(id, info);
  }
  return info;
}

function noteExactSize(m, size, featured) {
  sizeRevision++;
  const id = String(m.id);
  const info = sizeInfo(m, featured);
  const had = sizeById.get(id);
  sizeById.set(id, size);
  if (!info.variable) return;
  const stat = sizeStats.get(info.key) || { sum: 0, n: 0 };
  stat.sum += size.h - (had ? had.h : 0);
  if (!had) stat.n++;
  sizeStats.set(info.key, stat);
}

// 카드 모양대로 만든 틀을 화면 밖에 잠깐 붙여 크기만 읽고 바로 뗀다(그림 주소는 빼서 요청을 만들지 않는다).
function probeCardSizes(list, featured) {
  if (!list.length || !activeCardRenderer) return [];
  const tpl = document.createElement('template');
  tpl.innerHTML = list.map(m => activeCardRenderer(m, featured)).join('');
  for (const img of tpl.content.querySelectorAll('img[src]')) img.removeAttribute('src');
  const wrap = document.createElement('div');
  wrap.setAttribute('aria-hidden', 'true');
  wrap.style.cssText = 'position:absolute;left:-99999px;top:0;visibility:hidden;pointer-events:none';
  wrap.append(...tpl.content.children);
  cardLayer.appendChild(wrap);
  const clock = globalThis.performance;
  const probeStart = clock ? clock.now() : 0;
  const sizes = [...wrap.children].map(el => ({ id: el.dataset.id, w: el.offsetWidth, h: el.offsetHeight }));
  try { clock?.measure('lt41:layout', { start: probeStart, end: clock.now() }); } catch {}
  wrap.remove();
  return sizes;
}

function measureCardSizes(list, featured) {
  if (!list.length || !(innerWidth > 0 && innerHeight > 0)) return;
  const stamp = `${sizeEpoch}|${innerWidth}|${innerHeight}`;
  if (probeBlock === stamp) return;
  const sizes = new Map(probeCardSizes(list, featured).map(s => [s.id, s]));
  let measured = 0;
  for (const m of list) {
    const s = sizes.get(String(m.id));
    if (!s || !(s.w > 0 && s.h > 0)) continue;
    measured++;
    const info = sizeInfo(m, featured);
    if (info.variable) noteExactSize(m, { w: s.w, h: s.h }, featured);
    else {
      sizeByKey.set(info.key, { w: s.w, h: s.h });
      sizeRevision++;
    }
  }
  if (!measured) probeBlock = stamp;
}

function hasExactSize(m, featured) {
  const info = sizeInfo(m, featured);
  return sizeById.has(String(m.id)) || (!info.variable && sizeByKey.has(info.key));
}

function estimateCardSize(m, featured) {
  const info = sizeInfo(m, featured);
  const stat = info.variable ? sizeStats.get(info.key) : null;
  return { w: cardWidthOf(m, featured), h: stat ? Math.round(stat.sum / stat.n) : reservedH(m) };
}

function modelCardSize(m, featured) {
  const own = sizeById.get(String(m.id));
  if (own) return own;
  const info = sizeInfo(m, featured);
  if (!info.variable) {
    const shared = sizeByKey.get(info.key);
    if (shared) return shared;
    measureCardSizes([m], featured);
    return sizeByKey.get(info.key) || estimateCardSize(m, featured);
  }
  return estimateCardSize(m, featured);
}

function exactCardSize(m, featured) {
  if (!hasExactSize(m, featured)) measureCardSizes([m], featured);
  return modelCardSize(m, featured);
}

// 판의 맨 아래를 정하는 카드: 열마다 가장 아래 두 장(쌓는 배치에서는 한 열 안에서 아래 카드가 항상 더 아래에 끝난다).
function columnBottomMoments() {
  if (extremeCache && extremeCache.arr === moments && extremeCache.len === moments.length && extremeCache.layout === layoutVersion)
    return extremeCache.list;
  const cols = new Map();
  for (const m of moments) {
    const col = cols.get(m.x);
    if (!col) cols.set(m.x, [m, null]);
    else if (m.y > col[0].y) {
      col[1] = col[0];
      col[0] = m;
    } else if (!col[1] || m.y > col[1].y) col[1] = m;
  }
  const list = [];
  for (const [a, b] of cols.values()) {
    list.push(a);
    if (b) list.push(b);
  }
  extremeCache = { arr: moments, len: moments.length, layout: layoutVersion, list };
  return list;
}

function ensureCardSizes(featured) {
  syncSizeContext(featured);
  scheduleExactSizes();
  if (
    ensuredFor &&
    ensuredFor.arr === moments &&
    ensuredFor.len === moments.length &&
    ensuredFor.epoch === sizeEpoch &&
    ensuredFor.layout === layoutVersion
  )
    return;
  // 모양별 크기는 처음 필요할 때(modelCardSize) 한 장씩 잰다. 여기서는 값을 정하는 카드만 정확히 잰다.
  const first = moments.find(m => m.first) || moments[0];
  const focus = moments.find(m => m.id === LTDEMO.get?.()) || moments.find(m => m.id === selected);
  const need = new Map();
  for (const m of [...columnBottomMoments(), first, focus]) if (m && !hasExactSize(m, featured)) need.set(String(m.id), m);
  measureCardSizes([...need.values()], featured);
  if ([...need.values()].every(m => hasExactSize(m, featured)))
    ensuredFor = { arr: moments, len: moments.length, epoch: sizeEpoch, layout: layoutVersion };
}

function pendingExactMoments() {
  const featured = featuredForWidth();
  return moments.filter(m => sizeInfo(m, featured).variable && !sizeById.has(String(m.id)));
}

function boardSizesPending() {
  return isWindowed() ? pendingExactMoments().length : 0;
}

function scheduleExactSizes() {
  if (sizeIdleHandle || boardBootHold || !isWindowed()) return;
  const stamp = `${sizeEpoch}|${moments.length}`;
  if (sizeIdleDone === stamp) return;
  const later = fn => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 1000 }) : setTimeout(() => fn({ timeRemaining: () => 8 }), 60));
  sizeIdleHandle = later(deadline => {
    sizeIdleHandle = 0;
    if (!isWindowed()) return;
    if (drag || pan || cinema || document.hidden || !(innerWidth > 0 && innerHeight > 0)) return;
    const featured = featuredForWidth();
    syncSizeContext(featured);
    const queueStamp = `${sizeEpoch}|${moments.length}`;
    if (!sizeQueue || sizeQueueFor !== queueStamp) {
      sizeQueue = pendingExactMoments();
      sizeQueueFor = queueStamp;
    }
    let failed = false;
    while (sizeQueue.length) {
      const batch = sizeQueue.splice(0, 2).filter(m => !sizeById.has(String(m.id)));
      if (batch.length) {
        const before = sizeById.size;
        measureCardSizes(batch, featured);
        if (sizeById.size === before) {
          sizeQueue.unshift(...batch);
          failed = true;
          break;
        }
      }
      if (deadline.didTimeout || deadline.timeRemaining() <= 5) break;
    }
    if (!sizeQueue.length) sizeIdleDone = queueStamp;
    else if (!failed) scheduleExactSizes();
  });
}
