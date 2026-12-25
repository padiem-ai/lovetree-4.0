// #1423 크리스마스 전용 보기. 카드 클릭·상세·책에서 보기는 기존 트리의 공용 처리기를 그대로 쓴다.
import { layoutXmasMoments, countXmasCollisions } from './xmas-layout.mjs';
import { XMAS_ORNAMENTS } from './xmas-ornaments.mjs';
import { thumbnailCandidates, treeThumbAutoLoad, setThumbnailCandidates, isVideoMoment, isVerticalMoment } from '/v41/thumb-fallback.mjs';
import { displayMoment } from '/v41/moment-display.mjs';
import { t } from '../../i18n/index.mjs';

const SVG = 'http://www.w3.org/2000/svg';
const byId = id => document.getElementById(id);
const element = (tag, className, content) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content != null) node.textContent = content;
  return node;
};
const svgElement = (tag, className, attrs = {}) => {
  const node = document.createElementNS(SVG, tag);
  if (className) node.setAttribute('class', className);
  for (const [key, val] of Object.entries(attrs)) node.setAttribute(key, String(val));
  return node;
};
const ornamentOf = id => XMAS_ORNAMENTS.find(item => item.id === id);

function ornamentSymbol(layer, item, cx, y) {
  if (!item) return;
  const use = svgElement('use', 'lt-tree-xmas-ornament', {
    href: item.graphic, x: cx - item.size.width / 2, y,
    width: item.size.width, height: item.size.height
  });
  use.setAttribute('aria-hidden', 'true');
  layer.append(use);
}

function decorateTree(layout) {
  const artwork = svgElement('svg', 'lt-tree-xmas-art', {
    'aria-hidden': 'true', focusable: 'false'
  });
  const { halfWidth: half, bottomY, rows } = layout;
  artwork.append(
    svgElement('path', 'lt-tree-xmas-trunk', {
      d: 'M-28 ' + (bottomY - 36) + 'H28V' + (bottomY + 28) + 'H-28Z'
    }),
    svgElement('path', 'lt-tree-xmas-canopy', {
      d: 'M0 -38L' + (-half) + ' ' + bottomY +
        'Q0 ' + (bottomY + 18) + ' ' + half + ' ' + bottomY + 'Z'
    })
  );
  const byRow = new Map();
  for (const card of layout.cards) {
    if (!byRow.has(card.row)) byRow.set(card.row, []);
    byRow.get(card.row).push(card);
  }
  const lights = ornamentOf('warm-light');
  const ribbons = ornamentOf('red-ribbon');
  const snow = ornamentOf('winter-snow');
  const gift = ornamentOf('small-gift');
  for (let row = 1; row < rows; row++) {
    const cards = byRow.get(row);
    if (!cards?.length) continue;
    const leftEdge = Math.min(...cards.map(card => card.x));
    const rightEdge = Math.max(...cards.map(card => card.x + card.w));
    const y = cards[0].y + cards[0].h / 2;
    const p = 'M' + (leftEdge - 24) + ' ' + (y - 12) +
      'Q0 ' + (y + 22) + ' ' + (rightEdge + 24) + ' ' + (y - 12);
    artwork.append(svgElement('path', 'lt-tree-xmas-garland', { d: p }));
    ornamentSymbol(artwork, row % 3 === 0 ? ribbons : lights,
      leftEdge - 34, y - (row % 3 === 0 ? 18 : 17));
    ornamentSymbol(artwork, row % 3 === 1 ? ribbons : lights,
      rightEdge + 34, y - (row % 3 === 1 ? 18 : 17));
  }
  // 장식은 전부 뒤쪽 SVG에만 들어가며 누름·초점을 받지 않는다.
  ornamentSymbol(artwork, ornamentOf('gold-star'), 0, -56);
  ornamentSymbol(artwork, snow, -half * .55, bottomY * .25);
  ornamentSymbol(artwork, snow, half * .6, bottomY * .48);
  ornamentSymbol(artwork, gift, -64, bottomY - 18);
  ornamentSymbol(artwork, gift, 64, bottomY - 18);
  return artwork;
}

function makeMomentCard(card, selectedId) {
  const m = card.moment;
  const node = element('button',
    'ts-card lt-tree-xmas-card' + (card.root ? ' is-root' : ''));
  node.type = 'button';
  node.dataset.id = card.id;
  node.dataset.kind = 'moment';
  node.setAttribute('aria-controls', 'treeDetail');
  node.setAttribute('aria-pressed', String(card.id === selectedId));
  node.classList.toggle('is-pick', card.id === selectedId);
  node.style.setProperty('--x', card.x + 'px');
  node.style.setProperty('--y', card.y + 'px');
  node.style.setProperty('--w', card.w + 'px');
  node.style.setProperty('--h', card.h + 'px');
  const title = displayMoment({ ...m, note: m.note ?? m.memo });
  const text = title.title || m.title || m.memo || t('tree.untitled');
  const full = String(m.mediaMetadata?.title || m.title || m.memo || text).trim();
  const date = title.date || String(m.date || '');
  const picture = thumbnailCandidates(m, { autoLoad: treeThumbAutoLoad(window.LTDEMO?.source) });
  if (picture.length) {
    const thumb = element('span', 'ts-thumb');
    const image = element('img');
    image.alt = '';
    image.draggable = false;
    image.decoding = 'async';
    thumb.append(image);
    setThumbnailCandidates(image, picture, {
      video: isVideoMoment(m), vertical: isVerticalMoment(m),
      onResult: ({ status }) => {
        if (status !== 'fallback' || isVideoMoment(m)) return;
        thumb.remove();
        node.classList.add('is-note');
      }
    });
    if (card.root) thumb.append(element('span', 'ts-first', t('tree.firstMoment')));
    node.append(thumb);
    node.style.setProperty('--thumb', card.h - 24 + 'px');
  } else {
    node.classList.add('is-note');
  }
  const caption = element('span', 'ts-cap');
  caption.append(element('span', 'ts-title', text));
  node.append(caption);
  const emotion = t(m.emotion || 'emotion.unpicked');
  node.title = [date, emotion, full].filter(Boolean).join(' · ');
  node.setAttribute('aria-label',
    (card.id === selectedId ? t('tree.selectedPrefix') : '') +
    (card.root ? t('tree.firstPrefix') : '') +
    (date ? date + ' · ' : '') + (emotion ? emotion + ' · ' : '') + full);
  return node;
}

// 보기 모듈의 약속: mount(context) / layout(context) / destroy().
export function createXmasTreeView() {
  const stage = byId('stage');
  const world = byId('world');
  const cardsEl = byId('cards');
  const shared = window.__LT_TREE_VIEW__;
  if (!shared || !stage || !world || !cardsEl) throw new Error('tree view is not ready');
  const state = shared.state;
  const local = {
    active: false, star: 'first', snapshot: null, artwork: null,
    observer: null, resize: null, frame: 0, paintFrames: [],
    metrics: { firstPaintMs: null, drawMs: null, overlaps: 0, cards: 0 }
  };
  const snapshotNative = () => ({
    cards: [...cardsEl.childNodes],
    layout: state.layout, ribbons: state.ribbons,
    scale: state.scale, tx: state.tx, ty: state.ty, mode: state.mode,
    transform: world.style.transform, lod: stage.dataset.lod,
    noteText: byId('note')?.textContent || ''
  });
  const transform = () => {
    world.style.transform = 'translate3d(' + state.tx + 'px,' + state.ty +
      'px,0) scale(' + state.scale + ')';
    stage.dataset.lod = state.scale * 108 < 62 ? 'far' : 'near';
  };
  const centerAt = (id, top = false) => {
    const card = state.layout.cards.find(c => c.id === id);
    if (!card) return;
    state.scale = 1;
    state.tx = stage.clientWidth / 2 - card.cx;
    state.ty = (top ? Math.min(210, stage.clientHeight / 3) : stage.clientHeight / 2) - (card.y + card.h / 2);
    state.mode = 'free';
    transform();
  };
  const goRoot = event => {
    if (!local.active) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    centerAt(String(state.root?.id));
  };
  const goRootKey = event => {
    if (local.active && event.key === 'Home') goRoot(event);
  };
  const schedulePaint = () => {
    if (!local.active || local.frame) return;
    local.frame = requestAnimationFrame(() => {
      local.frame = 0;
      if (!local.active) return;
      if (!cardsEl.firstElementChild?.classList.contains('lt-tree-xmas-card')) {
        local.snapshot = snapshotNative();
      }
      layout();
    });
  };
  function layout() {
    if (!local.active) return;
    const t0 = performance.now();
    const wasNative = cardsEl.firstElementChild &&
      !cardsEl.firstElementChild.classList.contains('lt-tree-xmas-card');
    if (wasNative) local.snapshot = snapshotNative();
    const source = window.LTDEMO?.moments || [];
    const models = layoutXmasMoments(source, {
      star: local.star, narrow: stage.clientWidth < 700
    });
    const selectedId = state.pick == null ? '' : String(state.pick);
    const fragment = document.createDocumentFragment();
    for (const card of models.cards) fragment.append(makeMomentCard(card, selectedId));
    const artwork = decorateTree(models);
    if (local.artwork) local.artwork.remove();
    local.artwork = artwork;
    world.insertBefore(artwork, cardsEl);
    cardsEl.replaceChildren(fragment);
    state.layout = models;
    state.ribbons = new Map();
    if (byId('treeDetail')?.hidden) byId('note').textContent = t('tree.momentCount', { done: models.total, total: models.total });
    document.documentElement.dataset.ltTreeShape = 'xmas';
    stage.classList.toggle('has-pick', !!state.pick);
    const sharedPerf = window.__LT_TREE_VIEW__?.perf;
    local.metrics = {
      cards: models.cards.length, rows: models.rows, star: local.star,
      overlaps: countXmasCollisions(models.cards),
      minTarget: models.cards.length ? Math.min(...models.cards.map(card => Math.min(card.w, card.h))) : 0,
      drawMs: performance.now() - t0,
      firstPaintMs: local.metrics.firstPaintMs,
      nativeFirstPaintMs: sharedPerf?.firstPaintMs ?? null
    };
    window.__LT_XMAS_VIEW__ = { layout: models, metrics: local.metrics, ornaments: XMAS_ORNAMENTS };
  }
  const mount = (context = {}) => {
    if (local.active) {
      local.star = context.star === 'recent' ? 'recent' : 'first';
      layout();
      centerAt(state.layout.topId, true);
      return;
    }
    local.star = context.star === 'recent' ? 'recent' : 'first';
    local.snapshot = snapshotNative();
    local.active = true;
    layout();
    centerAt(state.layout.topId, true);
    local.observer = new MutationObserver(mutations => {
      if (mutations.some(m => m.type === 'childList') &&
          !cardsEl.firstElementChild?.classList.contains('lt-tree-xmas-card')) schedulePaint();
    });
    local.observer.observe(cardsEl, { childList: true });
    local.resize = new ResizeObserver(schedulePaint);
    local.resize.observe(stage);
    byId('goRoot').addEventListener('click', goRoot, true);
    stage.addEventListener('keydown', goRootKey, true);
    const first = requestAnimationFrame(() => {
      const second = requestAnimationFrame(() => {
        local.metrics.firstPaintMs = performance.now();
      });
      local.paintFrames.push(second);
    });
    local.paintFrames.push(first);
  };
  const destroy = () => {
    if (!local.active) return;
    local.active = false;
    local.observer?.disconnect();
    local.resize?.disconnect();
    byId('goRoot').removeEventListener('click', goRoot, true);
    stage.removeEventListener('keydown', goRootKey, true);
    if (local.frame) cancelAnimationFrame(local.frame);
    for (const frame of local.paintFrames) cancelAnimationFrame(frame);
    local.paintFrames.length = 0;
    local.artwork?.remove();
    local.artwork = null;
    const saved = local.snapshot;
    if (saved) {
      cardsEl.replaceChildren(...saved.cards);
      state.layout = saved.layout;
      state.ribbons = saved.ribbons;
      Object.assign(state, { scale:saved.scale, tx:saved.tx, ty:saved.ty, mode:saved.mode });
      world.style.transform = saved.transform;
      stage.dataset.lod = saved.lod;
      if (byId('treeDetail')?.hidden) byId('note').textContent = saved.noteText;
    }
    document.documentElement.removeAttribute('data-lt-tree-shape');
    delete window.__LT_XMAS_VIEW__;
  };
  return { mount, layout, destroy, get metrics() { return local.metrics; } };
}
