// #1423 시안 선택은 주소의 명시적 표시가 있는 미리보기에서만 노출한다.
// 모양 선택은 시안 세션에서만 유지하며 기록·방문·계정 저장값을 바꾸지 않는다.
import { createXmasOrnamentView } from './xmas-ornament-view.mjs';
import { xmasPreviewAllowed } from './xmas-preview-gate.mjs';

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
  shapeLabel.textContent = '나무 모양';
  for (const [id, name] of [['wood', '지금 모양'], ['xmas', '크리스마스 모양']]) {
    const option = document.createElement('option');
    option.value = id;
    option.textContent = name;
    shape.append(option);
  }
  shape.setAttribute('aria-label', '나무 모양');
  const starLabel = document.createElement('label');
  const star = document.createElement('select');
  star.id = 'ltTreeStar';
  starLabel.htmlFor = star.id;
  starLabel.textContent = '꼭대기 순간';
  for (const [id, name] of [['first', '첫 순간 맨 위'], ['recent', '최근 순간 맨 위']]) {
    const option = document.createElement('option');
    option.value = id;
    option.textContent = name;
    star.append(option);
  }
  star.setAttribute('aria-label', '꼭대기 별에 놓는 순간');
  const styleLabel = document.createElement('label');
  const style = document.createElement('select');
  style.id = 'ltXmasStyle';
  styleLabel.htmlFor = style.id;
  styleLabel.textContent = '꾸밈 느낌';
  for(const [id,name] of [['a','포근한 숲'],['b','우아한 금빛'],['c','반짝이는 밤']]) {
    const option=document.createElement('option');
    option.value=id;
    option.textContent=name;
    style.append(option);
  }
  style.setAttribute('aria-label','크리스마스 트리 꾸밈 느낌');
  group.append(shapeLabel,shape,starLabel,star,styleLabel,style);
  toolbar.prepend(group);
  star.value = new URLSearchParams(url.search).get('top') === 'recent' ? 'recent' : 'first';
  shape.value = new URLSearchParams(url.search).get('shape') === 'wood' ? 'wood' : 'xmas';
  const styleParam=new URLSearchParams(url.search).get('xmasStyle');
  style.value=['a','b','c'].includes(styleParam)?styleParam:'a';
  let view = null;
  let pending = 0;
  let destroyed = false;
  function update() {
    const enabled = shape.value === 'xmas';
    star.hidden = !enabled;
    starLabel.hidden = !enabled;
    style.hidden = !enabled;
    styleLabel.hidden = !enabled;
    if(enabled)document.documentElement.dataset.ltXmasStyle=style.value;
    else document.documentElement.removeAttribute('data-lt-xmas-style');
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
  style.addEventListener('change', onChange);
  pending = requestAnimationFrame(waitForTree);
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    cancelAnimationFrame(pending);
    shape.removeEventListener('change', onChange);
    star.removeEventListener('change', onChange);
    style.removeEventListener('change', onChange);
    document.documentElement.removeAttribute('data-lt-xmas-style');
    window.removeEventListener('pagehide', destroy);
    view?.destroy();
    view = null;
    group.remove();
  }
  window.addEventListener('pagehide', destroy);
  return destroy;
}
