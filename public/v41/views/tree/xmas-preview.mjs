// #1423 시안 선택은 주소의 명시적 표시가 있는 미리보기에서만 노출한다.
// 모양 선택은 시안 세션에서만 유지하며 기록·방문·계정 저장값을 바꾸지 않는다.
import { createXmasOrnamentView, warmXmasPlate } from './xmas-ornament-view.mjs';
import { xmasPreviewAllowed } from './xmas-preview-gate.mjs';
import { t } from '/v41/i18n/index.mjs';

// 표시가 있는 미리보기에서 크리스마스 모양으로 들어올 때만 바탕 그림 한 장을 미리 받는다.
try {
  const first = new URL(window.parent !== window ? parent.location.href : location.href);
  if (xmasPreviewAllowed(first.hostname, first.search) &&
      new URLSearchParams(first.search).get('shape') !== 'wood') warmXmasPlate();
} catch {}

export function mountXmasPreview() {
  let url;
  try {
    url = new URL(window.parent !== window ? parent.location.href : location.href);
  } catch {
    url = new URL(location.href);
  }
  if (!xmasPreviewAllowed(url.hostname, url.search)) return () => {};
  const toolbar = document.querySelector('.lt-toolbar-tools');
  if (!toolbar) return () => {};
  const group = document.createElement('div');
  group.className = 'lt-tree-xmas-choices';
  const shapeLabel = document.createElement('label');
  const shape = document.createElement('select');
  shape.id = 'ltTreeShape';
  shapeLabel.htmlFor = shape.id;
  shapeLabel.textContent = t('tree.xmasShape');
  for (const [id, name] of [['wood', t('tree.xmasShapeWood')], ['xmas', t('tree.xmasShapeXmas')]]) {
    const option = document.createElement('option');
    option.value = id;
    option.textContent = name;
    shape.append(option);
  }
  shape.setAttribute('aria-label', t('tree.xmasShape'));
  const starLabel = document.createElement('label');
  const star = document.createElement('select');
  star.id = 'ltTreeStar';
  starLabel.htmlFor = star.id;
  starLabel.textContent = t('tree.xmasStar');
  for (const [id, name] of [['first', t('tree.xmasStarFirst')], ['recent', t('tree.xmasStarRecent')]]) {
    const option = document.createElement('option');
    option.value = id;
    option.textContent = name;
    star.append(option);
  }
  star.setAttribute('aria-label', t('tree.xmasStarAria'));
  group.append(shapeLabel, shape, starLabel, star);
  toolbar.prepend(group);
  star.value = new URLSearchParams(url.search).get('top') === 'recent' ? 'recent' : 'first';
  shape.value = new URLSearchParams(url.search).get('shape') === 'wood' ? 'wood' : 'xmas';
  let view = null;
  let pending = 0;
  let destroyed = false;
  function update() {
    const enabled = shape.value === 'xmas';
    star.hidden = !enabled;
    starLabel.hidden = !enabled;
    if (!window.__LT_TREE_VIEW__ || !window.LTDEMO) return;
    if (enabled) {
      if (!view) view = createXmasOrnamentView();
      view.mount({ star: star.value });
    } else if (view) {
      view.destroy();
      view = null;
    }
  }
  const onChange = () => update();
  const waitForTree = () => {
    if (destroyed) return;
    if (window.__LT_TREE_VIEW__ && window.LTDEMO) update();
    else pending = requestAnimationFrame(waitForTree);
  };
  shape.addEventListener('change', onChange);
  star.addEventListener('change', onChange);
  pending = requestAnimationFrame(waitForTree);
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    cancelAnimationFrame(pending);
    shape.removeEventListener('change', onChange);
    star.removeEventListener('change', onChange);
    window.removeEventListener('pagehide', destroy);
    view?.destroy();
    view = null;
    group.remove();
  }
  window.addEventListener('pagehide', destroy);
  return destroy;
}
