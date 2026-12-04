// 운영 점검: 공개 트리에 실제로 지워진(또는 가짜 주소의) 영상이 있으면 i.ytimg.com 썸네일이 404를 낸다.
// 화면은 그 자리에 대체 그림(.community-cover-fallback·.lt-fallback-card·.lt-recent-fallback 등)을 그린다.
// 이 파일은 그 404를 '알려진 것'으로 세면서, 그 순간 사용자에게 빈 칸이 보이는지 확인한다.
// 다른 404·페이지 오류는 여기서 건드리지 않는다(console-report가 그대로 실패로 센다).
//
// ytimg의 404는 120×90 회색 그림 본문을 함께 주므로 naturalWidth로 실패를 알 수 없다 — 콘솔이 준 주소를 쓴다.
// 또 404가 나는 썸네일은 화면에 보이지 않는 자리(다른 화면의 목록·미리 고르는 후보)일 수 있으므로,
// '지금 보이는 빈 칸'만 실패로 센다.

// 화면에서 도는 함수 — 섀도 루트까지 훑어 404가 난 썸네일(주소로 찾는다)과 대체 그림을 센다.
export const PROBE_THUMBNAIL_FALLBACK = function probeThumbnailFallback(urls) {
  const strip = (value) => String(value || '').split(/[?#]/)[0];
  const wanted = new Set((Array.isArray(urls) ? urls : []).map(strip));
  const roots = [document];
  for (let index = 0; index < roots.length; index += 1) {
    for (const node of roots[index].querySelectorAll('*')) if (node.shadowRoot) roots.push(node.shadowRoot);
  }
  const visible = (node) => {
    if (!node || !node.isConnected) return false;
    const style = getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) <= 0.05) return false;
    const box = node.getBoundingClientRect();
    if (box.width <= 2 || box.height <= 2) return false;
    return box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth;
  };
  const failed = [];
  for (const root of roots) {
    for (const image of root.querySelectorAll('img')) {
      if (wanted.has(strip(image.currentSrc || image.src))) failed.push(image);
    }
  }
  let fallbackVisible = 0;
  for (const root of roots) for (const node of root.querySelectorAll('[class*="fallback"],[data-lt-fallback]')) if (visible(node)) fallbackVisible += 1;
  // 대체 그림은 그 그림이 있던 카드 안에서만 찾는다(이웃 카드의 대체 그림을 빌려 오면 통과로 오판한다).
  const CARD = '[class*="card"],[class*="cover"],[class*="media"],[class*="moment"],[class*="clipping"],[class*="thumb"],li,article,figure';
  const blanks = [];
  let shown = 0;
  for (const image of failed) {
    const card = image.closest?.(CARD) || image.parentElement;
    const handled = !!card && [...card.querySelectorAll('[class*="fallback"],[data-lt-fallback]')].some(visible);
    if (visible(image)) {
      shown += 1;
      if (!handled) blanks.push(String(image.currentSrc || image.src).replace(/^https?:\/\/[^/]+/i, ''));
    }
  }
  return { failedImages: failed.length, shown, fallbackVisible, blanks };
};

// 셸과 안쪽 화면(iframe)을 모두 잰다 — 공개 목록 카드는 셸에, 감상 화면은 #view 안에 그려진다.
// 404 직후와 잠깐 뒤(대체 그림이 그려질 시간)를 나눠 재고, 마지막에 '보이는 빈 칸'만 남긴다.
async function probeAllFrames(page, urls) {
  const total = { failedImages: 0, shown: 0, fallbackVisible: 0, blanks: [] };
  for (const frame of page.frames()) {
    let probe;
    try { probe = await frame.evaluate(PROBE_THUMBNAIL_FALLBACK, urls); } catch { continue; }
    total.failedImages = Math.max(total.failedImages, Number(probe?.failedImages) || 0);
    total.shown = Math.max(total.shown, Number(probe?.shown) || 0);
    total.fallbackVisible = Math.max(total.fallbackVisible, Number(probe?.fallbackVisible) || 0);
    total.blanks = Array.isArray(probe?.blanks) ? probe.blanks : [];
  }
  return total;
}

export async function probeThumbnailFallback(page, urls, { waitMs = 1200 } = {}) {
  const early = await probeAllFrames(page, urls);
  if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
  const late = await probeAllFrames(page, urls).catch(() => early);
  return {
    failedImages: Math.max(early.failedImages, late.failedImages),
    shown: Math.max(early.shown, late.shown),
    fallbackVisible: Math.max(early.fallbackVisible, late.fallbackVisible),
    // 실패한 카드가 다른 화면으로 바뀌어 사라졌으면 사용자에게 빈 칸이 보이지 않는다(실패 아님).
    blanks: late.blanks
  };
}

// 썸네일 404 n건과 화면 확인 결과를 한 줄 판정으로 만든다.
// 보이는 빈 칸이 없으면 경고(개수 기록), 빈 칸이 남거나 확인 자체를 못 하면 실패다.
export function summarizeThumbnailFallback(count, probe) {
  const seen = Math.max(0, Number(count) || 0);
  const failedImages = Math.max(0, Number(probe?.failedImages) || 0);
  const shown = Math.max(0, Number(probe?.shown) || 0);
  const fallbackVisible = Math.max(0, Number(probe?.fallbackVisible) || 0);
  const blanks = Array.isArray(probe?.blanks) ? probe.blanks : [];
  const error = probe?.error ? String(probe.error) : '';
  const ok = !error && blanks.length === 0;
  const detail = ok
    ? `i.ytimg.com 썸네일 404 ${seen}건 — 보이는 빈 칸 0`
      + (failedImages || shown || fallbackVisible
        ? ` (실패 이미지 ${failedImages}장, 화면에 보인 ${shown}장, 보이는 대체 그림 ${fallbackVisible}개)`
        : ' (확인 시점에 화면에 남은 실패 썸네일 없음)')
    : `i.ytimg.com 썸네일 404 ${seen}건 — 빈 칸 ${blanks.length}곳`
      + (error ? ` · 확인 실패(${error})` : '')
      + (blanks.length ? ` · ${blanks.slice(0, 3).join(', ')}` : '');
  return {
    status: ok ? 'warn' : 'fail',
    fallbackOk: ok,
    detail,
    data: { count: seen, failedImages, shown, fallbackVisible, blanks: blanks.slice(0, 5), fallbackOk: ok, error: error || null }
  };
}
