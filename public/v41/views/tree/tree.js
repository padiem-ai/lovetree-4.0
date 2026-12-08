
import { buildHierarchy, layoutTree, branchWidth, edgeWidths, branchRibbon, branchPoints } from './tree-layout.mjs';
import { WINDOW_CARD_LIMIT, viewRect, windowOf, stillInside, hits, edgeBox, syncOrdered } from './tree-window.mjs';
import { thumbnailCandidates, treeThumbAutoLoad, setThumbnailCandidates, mountThumbFallback, isVideoMoment, isVerticalMoment } from '/v41/thumb-fallback.mjs';
import { mountScreenToolbar } from '/v41/screen-toolbar.mjs';
import { MSG, isShellMessage } from '/v41/frame-messages.mjs';
import {readTitleDisplay,normalizeTitleDisplay} from '/v41/book-usability.mjs';
import {displayMoment} from '/v41/moment-display.mjs';

const scriptStart = performance.now();
const SVG = 'http://www.w3.org/2000/svg';
const $ = (id) => document.getElementById(id);
mountThumbFallback(document);
const stage = $('stage'), world = $('world'), cardsEl = $('cards'), note = $('note');
const layers = { ground: $('ground'), leaves: $('leaves'), limbs: $('limbs'), lit: $('lit') };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// 시안 두 개: 자리 규칙은 같고 가지 그리는 법만 다르다(굵은 가지에 맞춰 가지 띠가 조금 넓고 높다).
const STYLE = { bandPad:22, bandMin:56, bandSlope:.12, curve:{lean:.16,k1:.42,k2:.6}, width:n=>({min:2.6,max:clamp(12+1.8*Math.sqrt(n),14,34),power:.5,flare:1.35}) };
// 카드 크기: 뿌리·사진 카드·글 카드·묶음이 서로 다르다(가변 크기 배치). 좁은 화면은 한 단계 작게.
const SIZES = {
  wide: { card: [108, 100, 60], rootCard: [132, 122, 80], noteCard: [108, 66, 0], chip: [80, 38] },
  // #2136: 방문 넓은 화면은 기존 사진 높이와 카드 폭을 유지하고 제목 자리만 40px 더 둔다.
  readable: { card: [108, 140, 60], rootCard: [132, 162, 80], noteCard: [108, 106, 0], chip: [80, 38] },
  narrow: { card: [92, 88, 52], rootCard: [112, 106, 68], noteCard: [92, 60, 0], chip: [68, 34] }
};

const state = { expanded:new Set(),root:null,layout:null,sizes:SIZES.wide,scale:1,tx:0,ty:0,pick:null,mode:'fit',windowed:false,keepId:null,byId:null,index:null,infoOf:null,wood:[],path:new Set() };
// 화면 근처 카드만 DOM에 둔다. 있는 카드 노드는 순간 id별로 보관한다(tree-window.mjs).
const cardStore = new Map();
let lastView = null;
// #1903 첫 보기(대표 결정 2026-12-03): 순간 30개 이하는 트리 전체를 한 화면에 맞춘다. 31개부터는 최근 순간 쪽에서 열고
// '전체 보기'(도구 줄 #goFit)를 누르면 전체를 맞춘다. 사용자가 옮기거나 확대한 보기는 트리마다 기억해 다음에 먼저 쓴다(#2004 보드와 같은 방식).
const FIRST_VIEW_FIT_MAX = 30;
const RECENT_CARDS = 12;
const TREE_VIEW_KEY = 'lt41.treeView';
let momentOrder = new Map();

/* #1295 뒤로 가기: 순간 열기·상세는 기록하고, 접기·뿌리로·전체·확대·축소는 기록하지 않는다.
   기록하지 않는 동작은 같은 자리에서 여러 번 눌러도 기록이 쌓이지 않게 pushState를 쓰지 않는다. */
const detail = $('treeDetail');
const detailClose = $('treeDetailClose');
const detailMedia = $('treeDetailMedia');
const detailScroll = $('treeDetailScroll');
let detailMoment = null;
let restoringTree = false;
function treeSnapshot(panel) {
  return {
    lt41Tree: true,
    lt41TreePanel: panel || null,
    lt41TreePick: state.pick,
    // #1333: 셸의 현재 순간도 함께 적어 두면 뒤로 가기로 되돌릴 때 같이 복원된다.
    lt41TreeShellMoment: window.LT41?.momentId || (typeof data?.get === 'function' ? String(data.get() || '') : ''),
    lt41TreeExpanded: [...state.expanded],
    lt41TreeView: { scale: state.scale, tx: state.tx, ty: state.ty, mode: state.mode }
  };
}
function pushTree(panel) {
  if (restoringTree) return;
  try { history.pushState(treeSnapshot(panel), ''); } catch {}
}
function rememberTree() {
  if (restoringTree) return;
  // 크기·위치 재계산으로 현재 열린 상세 기록을 닫힌 상태로 덮어쓰지 않는다.
  try { history.replaceState(treeSnapshot(detail.hidden ? null : 'detail'), ''); } catch {}
}
function restoreTree(st) {
  if (!st?.lt41Tree || !state.root) return;
  restoringTree = true;
  const previous = detailMoment?.id;
  const moment = st.lt41TreePanel === 'detail' ? findMoment(st.lt41TreePick) : null;
  if (!moment) hideDetail();
  state.pick = moment?.id ?? null;
  state.expanded = new Set(st.lt41TreeExpanded || []);
  if (moment) detail.hidden = false;
  measure();
  draw();
  const v = st.lt41TreeView;
  if (v) { state.scale = v.scale; state.tx = v.tx; state.ty = v.ty; state.mode = v.mode || 'free'; }
  if (state.mode === 'fit') fitAll(false);
  else if (state.mode === 'root') toRoot(false);
  else if (state.mode === 'recent') toRecent(false);
  else applyNow();
  const shellMoment = st.lt41TreeShellMoment || state.pick || data.get?.();
  if (shellMoment) data.select?.(shellMoment, { noHistory: true });
  if (moment) showDetail(moment);
  else if (previous) focusMoment(previous);
  restoringTree = false;
}
addEventListener('popstate', () => {
  const st = history.state;
  if (st?.lt41Tree) restoreTree(st);
  else restoreTree(treeSnapshot(null));
});
// 숫자로 재는 것: 계산·그리기 시간, 주소를 연 때부터 첫 그림까지, 끌기 중 프레임 간격.
// 무대 크기는 카드를 넣기 전에 한 번 재 둔다 — 카드 120장을 넣은 뒤에 재면 그 자리에서 전체 배치를 다시 계산하게 된다.
const view = { w: 0, h: 0, narrow: false, readable: false };
const measure = () => {
  view.w = stage.clientWidth;
  view.h = stage.clientHeight;
  view.narrow = innerWidth < 700;
  view.readable = innerWidth >= 1440 && window.LTDEMO?.visitReadOnly === true;
  stage.toggleAttribute('data-readable-titles', view.readable);
};
const perf = { scriptStartMs: scriptStart, layoutMs: 0, drawMs: 0, firstBuildMs: null, firstPaintMs: null, drag: null };

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const svg = (tag, cls, attrs) => { const e = document.createElementNS(SVG, tag); if (cls) e.setAttribute('class', cls); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
let dateStyle='dot';
try{const value=document.documentElement.getAttribute('data-lt-date-style')||localStorage.getItem('lt41.dateStyle');dateStyle=value==='dash'||value==='long'?value:'dot'}catch{}
const displayFor = (m) => displayMoment({...m, note: m?.note ?? m?.memo}, {dateStyle, titleDisplay});
const dateText = (m) => displayFor(m).date;
const readTitleSetting=()=>{try{return readTitleDisplay(parent.LT41?.prefs?parent.LT41:{titleDisplay:localStorage.getItem('lt41.titleDisplay')})}catch{return 'both'}};
let titleDisplay=readTitleSetting();
const titleMain=(m)=>displayFor(m).title||m.memo||'제목 없음';
// #1762: 화면엔 짧은 보이는 제목을 두고, 읽어 주는 이름에는 저장된 전체 제목을 쓴다.
const fullTitle=(m)=>String(m?.mediaMetadata?.title||m?.title||m?.memo||'').trim()||titleMain(m);
// #2136: 전체 제목은 영상이나 카드 위가 아닌 기존 아래 정보 줄에서 읽는다.
const focusedTitle=el('p','ts-focused-title');focusedTitle.hidden=true;focusedTitle.setAttribute('aria-hidden','true');note.after(focusedTitle);
function clearFocusedTitle(){focusedTitle.hidden=true;note.hidden=false;}
cardsEl.addEventListener('focusin',event=>{
  const card=event.target.closest('.ts-card[data-kind="moment"]');
  if(!view.readable||!card)return;
  const moment=findMoment(card.dataset.id);if(!moment)return;
  focusedTitle.textContent=fullTitle(moment);focusedTitle.hidden=false;note.hidden=true;
});
cardsEl.addEventListener('focusout',clearFocusedTitle);
function kindIcon(kind){
 const paths={video:'M8 5 L19 12 L8 19 Z',link:'M9 15 L15 9 M8 11 L6 13 A3 3 0 0 0 11 18 L13 16 M13 8 L15 6 A3 3 0 0 1 20 11 L18 13',note:'M5 7 H19 M5 12 H19 M5 17 H14',photo:'M4 6 H20 V18 H4 Z M7 14 L11 10 L14 13 L17 9'};
 const icon=document.createElementNS(SVG,'svg');
 icon.setAttribute('class','ts-kind');icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');
 const p=document.createElementNS(SVG,'path');p.setAttribute('d',paths[kind]||paths.photo);
 icon.append(p);return icon;
}

function sizeOf(item) {
  const s = state.sizes;
  const pick = item.kind !== 'moment' ? s.chip : item.root ? s.rootCard : item.moment.thumb ? s.card : s.noteCard;
  return { w: pick[0], h: pick[1] };
}

/* ── 그리기 ─────────────────────────────────────────────────────────── */

function draw() {
  const t0 = performance.now();
  const style = STYLE;
  state.sizes = view.narrow ? SIZES.narrow : view.readable ? SIZES.readable : SIZES.wide;
  const layout = layoutTree(state.root, { sizeOf, expanded: state.expanded, bandPad: style.bandPad, bandMin: style.bandMin, bandSlope: style.bandSlope });
  state.layout = layout;
  state.windowed = layout.cards.length > WINDOW_CARD_LIMIT;
  state.byId = new Map(layout.cards.map((c) => [c.id, c]));
  state.index = new Map(layout.cards.map((c, i) => [c.id, i]));
  state.wood = woodOf(layout, style);
  state.infoOf = new Map(state.wood.map((info) => [info.e.to, info]));
  perf.layoutMs = performance.now() - t0;
  const drawStart = performance.now();
  try { performance.measure('lt41:layout', { start: t0, end: drawStart }); } catch { /* 측정 실패는 그리기에 영향을 주지 않는다 */ }
  cardsEl.replaceChildren();
  cardStore.clear();
  drawGround(layout, style);
  setPick(state.pick);
  perf.drawMs = performance.now() - t0;
  try { performance.measure('lt41:draw', { start: drawStart, end: performance.now() }); } catch {}
  tell();
}

function makeCard(c) {
  let node;
  if (c.kind === 'moment') {
    const m = c.moment;
    node = el('button', 'ts-card' + (c.root ? ' is-root' : '') + (m.thumb ? '' : ' is-note'));

    const cap = el('span', 'ts-cap');
    if (m.thumb) {
      const thumb = el('span', 'ts-thumb');
      const img = el('img');
      img.alt = ''; img.decoding = 'async'; img.draggable = false;
      const video = isVideoMoment(m);
      thumb.append(img);
      setThumbnailCandidates(img, m.thumbs, {
        video, vertical: isVerticalMoment(m),
        onResult: ({status}) => {
          if (video || status !== 'fallback') return;
          thumb.remove();
          node.classList.add('is-note');
          cap.prepend(kindIcon(m.kind));
        }
      });
      if (c.root) thumb.append(el('span', 'ts-first', '첫 순간'));
      node.append(thumb);
      node.style.setProperty('--thumb', (c.root ? state.sizes.rootCard[2] : state.sizes.card[2]) + 'px');
    }
    const meta = el('span', 'ts-meta');
    // 카드 폭에 늘 들어가도록 감정은 색 점으로만, 낱말은 고른 순간 안내와 풍선말·읽어 주는 이름에 둔다.
    meta.append(el('i', 'ts-emo'), document.createTextNode(dateText(m)));
    if(!m.thumb)cap.append(kindIcon(m.kind));
    node.title = `${dateText(m)} · ${m.emotion} · ${fullTitle(m)}`;
    cap.append(meta, el('span', 'ts-title', titleMain(m)));
    node.append(cap);
    // #1762: 보이는 제목이 잘려도 화면 읽기 이름은 전체 제목을 말한다.
    node.setAttribute('aria-label', `${c.root ? '첫 순간' : '뿌리에서 ' + (c.depth + 1) + '번째'} · ${dateText(m)} · ${m.emotion} · ${fullTitle(m)}`);
  } else if (c.kind === 'bundle') {
    node = el('button', 'ts-chip', `+${c.count}개`);
    node.setAttribute('aria-label', `접힌 갈림 ${c.count}개 펼치기 (순간 ${c.size}개)`);
  } else {
    node = el('button', 'ts-chip is-fold', '접기');
    node.setAttribute('aria-label', `갈림 ${c.count}개를 다시 접기`);
  }
  node.type = 'button';
  node.dataset.id = c.id;
  node.dataset.kind = c.kind;
  if (c.kind === 'moment') node.setAttribute('aria-controls', detail.id);
  node.style.setProperty('--x', c.x + 'px'); node.style.setProperty('--y', c.y + 'px');
  node.style.setProperty('--w', c.w + 'px'); node.style.setProperty('--h', c.h + 'px');
  return node;
}

function woodOf(layout, style) {
  const total = layout.total;
  const widths = style.width(total);
  // 가는 가지부터 그려 굵은 줄기가 위에 온다 → 갈림에서 곁가지가 줄기 뒤에서 나오는 것처럼 보인다.
  return layout.edges.map((e) => ({ e, w: edgeWidths(e, total, widths), box: edgeBox(e), d: null })).sort((a, b) => a.w[1] - b.w[1]);
}
function ribbonOf(info) {
  if (info.d === null) info.d = branchRibbon(info.e, info.w[0], info.w[1], STYLE.curve, 14).d;
  return info.d;
}
function drawWood(win) {
  const limbs = document.createDocumentFragment(), leaves = document.createDocumentFragment();
  for (const info of state.wood) {
    if (win && !hits(info.box, win)) continue;
    const { e, w } = info;
    limbs.append(svg('path', 'ts-limb' + (e.kind === 'moment' ? '' : ' is-bundle'), { d: ribbonOf(info) }));
    if (w[1] >= 7) {
      // 굵은 가지에만 왼쪽 가장자리에 밝은 결 한 줄(시안 ②에서만 보인다) — 둥근 줄기처럼 보이게.
      const pts = branchPoints(e, STYLE.curve, 14);
      limbs.append(svg('path', 'ts-grain', { d: 'M' + pts.map((p) => `${(p[0] - w[1] * 0.3).toFixed(1)} ${p[1].toFixed(1)}`).join('L'), 'stroke-width': Math.max(1, w[1] * 0.07).toFixed(1) }));
    }
    if (e.kind === 'moment' && e.size === 1) {
      // 장식 잎: 가지 끝(더 이어지지 않는 순간)의 카드 바로 아래에만 두 장. 카드보다 아래 층에 그려 구조를 가리지 않는다.
      const k = state.sizes === SIZES.narrow ? 0.8 : 1;
      leaves.append(svg('path', 'ts-leaf', { d: 'M0 0C4 -7 13 -8 18 -2C12 3 4 4 0 0Z', transform: `translate(${e.x1.toFixed(1)} ${(e.y1 + 15).toFixed(1)}) rotate(-32) scale(${k})` }));
      leaves.append(svg('path', 'ts-leaf', { d: 'M0 0C4 -7 13 -8 18 -2C12 3 4 4 0 0Z', transform: `translate(${e.x1.toFixed(1)} ${(e.y1 + 24).toFixed(1)}) rotate(212) scale(${k * 0.85})` }));
    }
  }
  layers.limbs.replaceChildren(limbs);
  layers.leaves.replaceChildren(leaves);
}
function drawGround(layout, style) {
  const total = layout.total;
  const widths = style.width(total);
  const rootCard = layout.cards[0];
  // 뿌리 아래: 시안 ①은 흙 선 한 줄, 시안 ②는 밑동과 뿌리.
  const base = branchWidth(total, total, widths);
  const ground = document.createDocumentFragment();
  const half = rootCard.w * 0.9;
  ground.append(svg('path', 'ts-soil', { d: `M${-half} 20Q0 8 ${half} 20`, 'stroke-width': 1.5 }));
  ground.append(svg('path', 'ts-stump', { d: `M${-base / 2} -10L${-base / 2} 4C${-base / 2} 14 ${-base * 0.9} 20 ${-base * 1.5} 24L${base * 1.5} 24C${base * 0.9} 20 ${base / 2} 14 ${base / 2} 4L${base / 2} -10Z` }));
  for (const [dx, dy, k] of [[-2.6, 16, 0.42], [2.6, 16, 0.42], [-1.5, 22, 0.3], [1.6, 22, 0.3]]) {
    ground.append(svg('path', 'ts-root', { d: `M${dx * base * 0.3} 14Q${dx * base * 0.7} ${14 + dy * 0.4} ${dx * base} ${14 + dy}`, 'stroke-width': (base * k).toFixed(1) }));
  }
  layers.ground.replaceChildren(ground);
}

/* ── 고른 순간 강조 ─────────────────────────────────────────────────── */

function setPick(id) {
  state.pick = id;
  state.path = new Set();
  if (id && state.layout) for (let at = state.byId.get(id); at; at = state.byId.get(at.parentId)) state.path.add(at.id);
  stage.classList.toggle('has-pick', !!id);
  refresh(true);
  tell();
}
function markCards() {
  for (const node of cardsEl.children) {
    node.classList.toggle('on-path', state.path.has(node.dataset.id));
    node.classList.toggle('is-pick', node.dataset.id === state.pick);
    if (node.dataset.kind === 'moment') node.setAttribute('aria-pressed', String(node.dataset.id === state.pick));
  }
}
function syncCards(win) {
  const cards = state.layout.cards;
  const items = win ? cards.filter((c) => hits(c, win) || c.id === state.pick || c.id === state.keepId) : cards;
  syncOrdered(cardsEl, items, (c) => c.id, cardStore, (c) => [makeCard(c)]);
  markCards();
}
function drawLit(win) {
  const lit = document.createDocumentFragment();
  for (const pid of state.path) {
    const info = state.infoOf.get(pid);
    if (info && (!win || hits(info.box, win))) lit.append(svg('path', 'ts-lit', { d: ribbonOf(info) }));
  }
  layers.lit.replaceChildren(lit);
}
// 창이 화면을 덮는 자리를 벗어날 때만 다시 맞춘다(끌기 중 프레임마다 DOM을 건드리지 않는다).
function refresh(force = false) {
  if (!state.layout) return;
  let win = null;
  if (state.windowed) {
    const now = viewRect(state, view.w, view.h);
    if (!force && stillInside(lastView, now)) return;
    lastView = now;
    win = windowOf(now);
  }
  syncCards(win);
  drawWood(win);
  drawLit(win);
}

function tell(){const L=state.layout;if(!L)return;note.textContent='순간 '+L.visible+'/'+L.total+'개'+(L.hidden?' · 접힌 순간 '+L.hidden+'개':'');}

/* ── 옮기기·확대 ────────────────────────────────────────────────────── */

// 끌기처럼 한 프레임에 여러 번 부르는 곳은 apply(), 한 번에 자리를 옮기는 곳은 applyNow().
let frame = 0;
function applyNow() {
  if (frame) { cancelAnimationFrame(frame); frame = 0; }
  world.style.transform = `translate3d(${state.tx}px,${state.ty}px,0) scale(${state.scale})`;
  const lod = state.sizes.card[0] * state.scale < 62 ? 'far' : 'near';
  if (stage.dataset.lod !== lod) stage.dataset.lod = lod;
  // 읽을 수 있는 확대 범위에서는 무대의 축소 배율을 글자 크기에만 보상한다.
  if (view.readable) stage.style.setProperty('--ts-readable-size', (14 / Math.min(1, Math.max(state.scale, 62 / state.sizes.card[0]))) + 'px');
  if (state.windowed) refresh();
}
function apply() {
  if (!frame) frame = requestAnimationFrame(() => { frame = 0; applyNow(); });
}
function glide() {
  stage.dataset.glide = 'true';
  clearTimeout(glide.timer);
  glide.timer = setTimeout(() => { stage.dataset.glide = 'false'; }, 320);
}
// 화면에서 상태 글·조작 단추가 가리는 자리(좁은 화면: 위 한 줄 + 아래 한 줄, 넓은 화면: 아래 여백만).
function insets() {
  const narrow = view.w < 700;
  return narrow ? {side:12,top:16,bottom:16} : {side:36,top:28,bottom:24};
}
function fitAll(animate) {
  const b = state.layout.bounds, pad = insets();
  const w = view.w, h = view.h, below = 30;
  const scale = clamp(Math.min((w - pad.side * 2) / b.width, (h - pad.top - pad.bottom) / (b.height + below)), 0.04, 1);
  state.scale = scale;
  state.tx = w / 2 - (b.minX + b.maxX) / 2 * scale;
  state.ty = pad.top + (h - pad.top - pad.bottom) / 2 - (b.minY + b.maxY + below) / 2 * scale;
  state.mode = 'fit';
  if (animate) glide();
  applyNow();
}
// 최근에 남긴 순간 카드(남긴 시각, 같으면 기록 순서). 접힌 묶음 안의 순간은 화면에 없으므로 빼고 고른다.
function recentCards() {
  const stamp = c => String(c.moment?.createdAt || c.moment?.date || '');
  return state.layout.cards.filter(c => c.kind === 'moment')
    .sort((a, b) => (stamp(a) === stamp(b) ? (momentOrder.get(b.id) ?? 0) - (momentOrder.get(a.id) ?? 0) : stamp(a) < stamp(b) ? 1 : -1))
    .slice(0, RECENT_CARDS);
}
// 가장 작은 순간 카드도 누를 수 있는 크기(44px, #1525)가 되는 배율.
const readableScale = () => Math.min(1, (TAP_TARGET + 0.5) / Math.min(...[state.sizes.card, state.sizes.noteCard].map(size => Math.min(size[0], size[1]))));
function toRecent(animate) {
  const recent = recentCards();
  if (!recent.length) return fitAll(animate);
  const pad = insets(), w = view.w - pad.side * 2, h = view.h - pad.top - pad.bottom;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const c of recent) { minX = Math.min(minX, c.x); maxX = Math.max(maxX, c.x + c.w); minY = Math.min(minY, c.y); maxY = Math.max(maxY, c.y + c.h); }
  const scale = clamp(Math.min(w / (maxX - minX), h / (maxY - minY)), readableScale(), 1);
  // 최근 카드 묶음이 한 화면에 들면 묶음 가운데를, 아니면 가장 최근 카드를 가운데에 둔다.
  const fits = (maxX - minX) * scale <= w && (maxY - minY) * scale <= h, newest = recent[0];
  const cx = fits ? (minX + maxX) / 2 : newest.cx, cy = fits ? (minY + maxY) / 2 : newest.y + newest.h / 2;
  state.scale = scale;
  state.tx = view.w / 2 - cx * scale;
  state.ty = pad.top + h / 2 - cy * scale;
  // 트리 바깥의 빈 자리를 보이지 않게 당긴다 — 최근 순간은 대개 가지 끝(위쪽)이라 가운데에 두면 화면 위쪽이 비었다(390에서 절반).
  // 당기는 만큼은 빈 자리보다 작으므로 가장 최근 카드는 화면 안에 남는다.
  const b = state.layout.bounds;
  const pull = (near, far, lo, hi) => (near > lo && far > hi ? -Math.min(near - lo, far - hi) : far < hi && near < lo ? Math.min(hi - far, lo - near) : 0);
  state.ty += pull(b.minY * scale + state.ty, b.maxY * scale + state.ty, pad.top, view.h - pad.bottom);
  state.tx += pull(b.minX * scale + state.tx, b.maxX * scale + state.tx, pad.side, view.w - pad.side);
  state.mode = 'recent';
  if (animate) glide();
  applyNow();
}
function savedViews() {
  try { const all = JSON.parse(localStorage.getItem(TREE_VIEW_KEY) || '{}'); return all && typeof all === 'object' && !Array.isArray(all) ? all : {}; } catch { return {}; }
}
function savedView() {
  const entry = savedViews()[String(data.treeId || '')];
  if (!entry || typeof entry !== 'object') return null;
  if (entry.mode === 'fit' || entry.mode === 'root') return { mode: entry.mode };
  return entry.mode === 'free' && [entry.cx, entry.cy, entry.z].every(Number.isFinite) && entry.z > 0 ? entry : null;
}
// 사용자가 바꾼 보기(옮기기·확대·축소·뿌리로·전체 보기)만 기억한다. 첫 보기 규칙이 정한 최근 순간 쪽 보기는 기억하지 않는다.
let rememberTimer = 0;
function rememberView() {
  if (!data.treeId || !['free', 'fit', 'root'].includes(state.mode)) return;
  clearTimeout(rememberTimer);
  rememberTimer = setTimeout(() => {
    const entry = state.mode === 'free'
      ? { mode: 'free', cx: (view.w / 2 - state.tx) / state.scale, cy: (view.h / 2 - state.ty) / state.scale, z: state.scale, at: Date.now() }
      : { mode: state.mode, at: Date.now() };
    try {
      const others = Object.entries(savedViews()).filter(([id, item]) => id !== String(data.treeId) && item && typeof item === 'object')
        .sort((a, b) => (Number(b[1].at) || 0) - (Number(a[1].at) || 0)).slice(0, 19);
      localStorage.setItem(TREE_VIEW_KEY, JSON.stringify(Object.fromEntries([[String(data.treeId), entry], ...others])));
    } catch { /* 기억하지 못해도 보기는 그대로다 */ }
  }, 250);
}
const cardsShown = (tx, ty, z) => state.layout.cards.some(c => c.x * z + tx < view.w && (c.x + c.w) * z + tx > 0 && c.y * z + ty < view.h && (c.y + c.h) * z + ty > 0);
// 첫 그림의 보기: 기억한 보기 → 30개 이하 전체 맞춤 → 그 위로는 최근 순간 쪽.
function startView() {
  const saved = savedView();
  if (saved?.mode === 'fit') return fitAll(false);
  if (saved?.mode === 'root') return toRoot(false);
  if (saved?.mode === 'free') {
    const z = clamp(saved.z, 0.04, 3), tx = view.w / 2 - saved.cx * z, ty = view.h / 2 - saved.cy * z;
    // 기억한 자리에 카드가 하나도 보이지 않으면(트리가 바뀌었거나 화면 크기가 다르면) 이번 그림만 첫 보기 규칙으로 연다. 기억한 값은 그대로 둔다.
    if (cardsShown(tx, ty, z)) { state.scale = z; state.tx = tx; state.ty = ty; state.mode = 'free'; applyNow(); return; }
  }
  if (state.root.size <= FIRST_VIEW_FIT_MAX) fitAll(false);
  else toRecent(false);
}
function toRoot(animate) {
  // 뿌리 카드가 읽히는 크기(1배)로, 화면 아래 가운데에 온다.
  state.scale = 1;
  state.tx = view.w / 2;
  state.ty = view.h - insets().bottom - 36;
  state.mode = 'root';
  if (animate) glide();
  applyNow();
}
function zoomAt(factor, px, py) {
  const next = clamp(state.scale * factor, 0.04, 3);
  const k = next / state.scale;
  state.tx = px - (px - state.tx) * k;
  state.ty = py - (py - state.ty) * k;
  state.scale = next;
  state.mode = 'free';
  apply();
  rememberView();
}
const center = () => [view.w / 2, view.h / 2];

const pointers = new Map();
let drag = null, pinch = null, suppressClick = false, meter = null;
function startMeter() {
  meter = { stamps: [], on: true };
  const tick = (t) => { if (!meter || !meter.on) return; meter.stamps.push(t); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}
function stopMeter() {
  if (!meter) return;
  meter.on = false;
  const gaps = [];
  for (let i = 1; i < meter.stamps.length; i++) gaps.push(meter.stamps[i] - meter.stamps[i - 1]);
  if (gaps.length > 5) {
    const sorted = [...gaps].sort((a, b) => a - b);
    perf.drag = { frames: gaps.length, avgGap: gaps.reduce((a, b) => a + b, 0) / gaps.length, p95Gap: sorted[Math.floor(sorted.length * 0.95)], maxGap: sorted[sorted.length - 1], over20: gaps.filter((g) => g > 20).length, over34: gaps.filter((g) => g > 34).length };
    if (!state.pick) tell();
  }
  meter = null;
}
stage.addEventListener('pointerdown', (e) => {
  if (e.button > 0) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) drag = { id: e.pointerId, x: e.clientX, y: e.clientY, tx: state.tx, ty: state.ty, live: false };
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, scale: state.scale };
    drag = null;
  }
});
stage.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  const before = pointers.get(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const box = stage.getBoundingClientRect();
    const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    zoomAt(pinch.scale * d / pinch.d / state.scale, (a.x + b.x) / 2 - box.left, (a.y + b.y) / 2 - box.top);
    state.tx += (e.clientX - before.x) / 2; state.ty += (e.clientY - before.y) / 2;
    suppressClick = true;
    return;
  }
  if (!drag || drag.id !== e.pointerId) return;
  if (!drag.live) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
    drag.live = true; suppressClick = true;
    stage.dataset.dragging = 'true';
    stage.setPointerCapture(e.pointerId);
    startMeter();
  }
  state.tx = drag.tx + e.clientX - drag.x;
  state.ty = drag.ty + e.clientY - drag.y;
  state.mode = 'free';
  apply();
});
function endPointer(e) {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch = null;
  if (drag && drag.id === e.pointerId) {
    if (drag.live) { stage.dataset.dragging = 'false'; stopMeter(); rememberView(); }
    drag = null;
  }
  // 끌기가 끝난 뒤 뒤따라오는 click 한 번만 막는다.
  if (suppressClick) setTimeout(() => { suppressClick = false; }, 0);
}
stage.addEventListener('pointerup', endPointer);
stage.addEventListener('pointercancel', endPointer);
stage.addEventListener('wheel', (e) => {
  e.preventDefault();
  const box = stage.getBoundingClientRect();
  zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX - box.left, e.clientY - box.top);
}, { passive: false });
// #1941 19번: 휴대폰에서 상세가 열리면 트리가 작아져 카드가 33×22px 까지 줄어든다. 보이는 크기와 배치는 그대로 두고,
// 작은 카드의 둘레를 눌러도 가장 가까운 카드가 눌리게 해 누름 영역을 44×44px 까지 넓힌다(이미 44px 이상인 카드는 그대로).
const TAP_TARGET = 44;
function cardNearPoint(x, y) {
  let best = null, bestDistance = Infinity;
  for (const card of stage.querySelectorAll('[data-id]')) {
    const r = card.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const padX = Math.max(0, (TAP_TARGET - r.width) / 2), padY = Math.max(0, (TAP_TARGET - r.height) / 2);
    if (padX === 0 && padY === 0) continue;
    if (x < r.left - padX || x > r.right + padX || y < r.top - padY || y > r.bottom + padY) continue;
    const distance = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2));
    if (distance < bestDistance) { best = card; bestDistance = distance; }
  }
  return best;
}
stage.addEventListener('click', (e) => {
  if (suppressClick) { e.preventDefault(); e.stopPropagation(); return; }
  const node = e.target.closest('[data-id]') || (e.detail > 0 ? cardNearPoint(e.clientX, e.clientY) : null);
  if (!node) return;
  if (node.dataset.kind === 'moment') {
    const moment = findMoment(node.dataset.id);
    if (!moment) return;
    const first = detail.hidden;
    if (first) rememberTree();
    showDetail(moment);
    if (first && state.mode === 'free') keepCardVisible(node);
    // 셸의 현재 순간은 이어서 보기에 쓰고, 뒤로 가기 기록은 판을 열 때 한 번만 쌓는다.
    data.select?.(moment.id, { noHistory: true });
    if (first) pushTree('detail');
    else rememberTree();
    parent.postMessage({ type: MSG.treeDetail, open: true }, location.origin);
    if (e.detail === 0 && node === document.activeElement) detailClose.focus({ preventScroll: true });
    return;
  }
  // 묶음 가지를 펼치거나 다시 접는다. 그 갈림의 부모 카드가 화면에서 움직이지 않게 자리를 맞춘다.
  const hubId = node.dataset.id.slice(0, node.dataset.id.lastIndexOf(':'));
  const before = state.layout.cards.find((c) => c.id === hubId);
  if (node.dataset.kind === 'bundle') state.expanded.add(hubId); else state.expanded.delete(hubId);
  draw();
  const after = state.layout.cards.find((c) => c.id === hubId);
  state.tx += (before.cx - after.cx) * state.scale;
  state.ty += (before.y - after.y) * state.scale;
  state.mode = 'free';
  applyNow();
  rememberView();
  ensureCard(hubId)?.focus({ preventScroll: true });
}, true);
stage.addEventListener('keydown', (e) => {
  const step = e.shiftKey ? 240 : 80;
  const [cx, cy] = center();
  if (e.key === 'ArrowLeft') state.tx += step; else if (e.key === 'ArrowRight') state.tx -= step;
  else if (e.key === 'ArrowUp') state.ty += step; else if (e.key === 'ArrowDown') state.ty -= step;
  else if (e.key === '+' || e.key === '=') return zoomAt(1.25, cx, cy);
  else if (e.key === '-') return zoomAt(0.8, cx, cy);
  else if (e.key === 'Home') { toRoot(true); rememberView(); return; }
  else return;
  e.preventDefault(); state.mode = 'free'; apply(); rememberView();
});
// 자판으로 옮겨 간 카드가 화면 밖이면 안으로 데려온다.
function keepCardVisible(card) {
  const r = card.getBoundingClientRect(), s = stage.getBoundingClientRect(), m = 12;
  const dx = r.left < s.left + m ? s.left + m - r.left : r.right > s.right - m ? s.right - m - r.right : 0;
  const dy = r.top < s.top + m ? s.top + m - r.top : r.bottom > s.bottom - m ? s.bottom - m - r.bottom : 0;
  if (dx || dy) { state.tx += dx; state.ty += dy; state.mode = 'free'; applyNow(); }
}
// 화면 밖이어도 그 카드를 그려 돌려준다. 초점을 가진 카드는 창이 옮겨 가도 남긴다.
function ensureCard(id) {
  state.keepId = id;
  if (state.layout && !cardStore.has(id) && state.byId?.has(id)) refresh(true);
  return cardStore.get(id)?.[0] ?? null;
}
function focusMoment(id) {
  const card = ensureCard(id);
  if (card) keepCardVisible(card);
  (card || stage).focus({ preventScroll: true });
}
cardsEl.addEventListener('focusin', (e) => {
  if (e.target.dataset?.id) state.keepId = e.target.dataset.id;
  if (e.target.matches(':focus-visible')) keepCardVisible(e.target);
});
// DOM에 없는 카드는 브라우저 Tab이 건너뛰므로, 다음 카드가 창 밖이면 그려서 초점을 준다.
cardsEl.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return;
  const at = state.index?.get(e.target.dataset?.id);
  const next = at === undefined ? null : state.layout.cards[at + (e.shiftKey ? -1 : 1)];
  if (!next || cardStore.has(next.id)) return;
  e.preventDefault();
  const card = ensureCard(next.id);
  if (card) { card.focus({ preventScroll: true }); keepCardVisible(card); }
});

$('goRoot').addEventListener('click', () => { toRoot(true); rememberView(); });
$('goFit').addEventListener('click', () => { fitAll(true); rememberView(); });
$('zoomIn').addEventListener('click', () => { glide(); zoomAt(1.3, ...center()); });
$('zoomOut').addEventListener('click', () => { glide(); zoomAt(1 / 1.3, ...center()); });


const data=window.LTDEMO;
const titleSource=el('span','',data.title||'트리');
mountScreenToolbar({screen:'tree',titleFrom:titleSource,initialBar:document.querySelector('.lt-screen-toolbar'),tools:['goRoot','goFit','zoomOut','zoomIn'].map($)});
function findMoment(id) {
  return data.moments.find(moment => String(moment.id) === id);
}
function renderDetailText(moment) {
  const title = $('treeDetailTitle');
  title.textContent = titleMain(moment);
  title.title = title.textContent;
  const note = $('treeDetailNote');
  note.textContent = [dateText(moment), moment.emotion, moment.memo, ...displayFor(moment).tagTexts].filter(Boolean).join(' · ');
  note.hidden = !note.textContent;
}
function renderDetailMedia(moment) {
  const url = moment.externalUrl || moment.url || '';
  const media = window.LTMedia.describe(url);
  const link = $('treeDetailSource');
  link.hidden = !media.openUrl || !!media.privateFile;
  if (link.hidden) link.removeAttribute('href');
  else link.href = media.openUrl;

  const candidates = thumbnailCandidates(moment, { autoLoad: treeThumbAutoLoad(data.source) });
  const image = candidates.length ? el('img') : null;
  if (image) {
    image.alt = '';
    image.referrerPolicy = 'no-referrer';
    const video = isVideoMoment(moment);
    setThumbnailCandidates(image, candidates, {
      video, vertical: isVerticalMoment(moment),
      onResult: ({status}) => { if (!video && status === 'fallback') image.remove(); }
    });
  }
  detailMedia.replaceChildren();
  const youtube = media.kind === 'youtube';
  const tiktok = media.kind === 'tiktok';
  const direct = ['video', 'photo'].includes(media.kind) && (media.privateFile || media.loadUrl.startsWith('https:'));
  if (!youtube && !tiktok && (!direct || (image && media.kind === 'photo'))) {
    if (image) {
      image.className = 'ts-detail-photo';
      detailMedia.append(image);
    }
    return;
  }

  const preview = el('div', 'lt-media ts-preview');
  preview.dataset.ltUrl = url;
  preview.dataset.ltTitle = fullTitle(moment);
  preview.dataset.ltInlineOnly = '';
  if (moment.startSeconds != null) preview.dataset.ltStart = moment.startSeconds;
  if (moment.endSeconds != null) preview.dataset.ltEnd = moment.endSeconds;
  if (window.LTMedia.verticalVideo(url, moment.mediaMetadata)) preview.dataset.ltVertical = '1';

  const body = el('div', 'lt-media-body');
  const poster = el('div', 'ts-poster');
  const action = el('button', 'ts-detail-control', media.kind === 'photo' ? '사진 불러오기' : '영상 재생');
  action.type = 'button';
  if (youtube || tiktok) action.dataset.ltPlay = '';
  else action.dataset.ltLoad = '';
  if (image) poster.append(image);
  poster.append(action);
  body.append(poster);
  const status = el('p', 'lt-media-status');
  status.setAttribute('role', 'status');
  preview.append(body, status);
  detailMedia.append(preview);
}
function showDetail(moment) {
  const previous = detailMoment;
  const changed = previous?.id !== moment.id;
  const mediaChanged = changed || ['externalUrl', 'url', 'image', 'startSeconds', 'endSeconds'].some(key => previous[key] !== moment[key]);
  detailMoment = moment;
  detail.hidden = false;
  resizeStage();
  setPick(String(moment.id));
  renderDetailText(moment);
  // #1865: read-only public overlap line in the tree's moment detail panel.
  void import('/v41/same-moment-appeal.mjs').then(({mountSameMomentSlot})=>{
    if(detailMoment?.id!==moment.id||detail.hidden)return;
    mountSameMomentSlot({anchor:document.getElementById('treeDetailNote'),momentId:moment.id});
  }).catch(()=>{});
  // #2347: 반응 줄은 단추 줄(.ts-detail-actions) 바로 아래 — 공용 한 벌을 쓴다.
  void import('/v41/detail-reactions.mjs').then(({mountDetailReactions})=>{
    if(detailMoment?.id!==moment.id||detail.hidden)return;
    mountDetailReactions({anchor:document.querySelector('#treeDetail .ts-detail-actions'),momentId:moment.id});
  }).catch(()=>{});
  if (mediaChanged) renderDetailMedia(moment);
  if (changed) detailScroll.scrollTop = 0;
}
function hideDetail() {
  detail.hidden = true;
  detailMoment = null;
  detailMedia.replaceChildren();
}
function closeDetail() {
  if (detail.hidden) return;
  const id = String(detailMoment.id);
  hideDetail();
  setPick(null);
  resizeStage();
  focusMoment(id);
  // 닫기는 현재 기록만 갱신한다. 셸에는 고른 순간이 남아 책에서 이어 볼 수 있다.
  rememberTree();
  parent.postMessage({ type: MSG.treeDetail, open: false }, location.origin);
}
detailClose.addEventListener('click', closeDetail);
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.defaultPrevented || detail.hidden || document.fullscreenElement) return;
  event.preventDefault();
  closeDetail();
});
$('openMoment').addEventListener('click', () => {
  if (detailMoment) parent.postMessage({ type: MSG.openBook, treeId: data.treeId, id: detailMoment.id }, location.origin);
});
function resizeStage() {
  const before = { ...view };
  measure();
  if (!state.layout || (before.w === view.w && before.h === view.h && before.narrow === view.narrow && before.readable === view.readable)) return false;
  if (before.readable !== view.readable) clearFocusedTitle();
  if (before.narrow !== view.narrow || before.readable !== view.readable) draw();
  if (state.mode === 'fit') fitAll(false);
  else if (state.mode === 'root') toRoot(false);
  else if (state.mode === 'recent') toRecent(false);
  else {
    state.tx += (view.w - before.w) / 2;
    state.ty += (view.h - before.h) / 2;
    applyNow();
  }
  return true;
}
let firstTreeLoad=true;
function load(){
 const wasDetailOpen=!detail.hidden;
 const priorPanel=history.state?.lt41TreePanel;
 const openId=firstTreeLoad
   ? new URLSearchParams(location.search).get('open')||(priorPanel==='detail'?history.state?.lt41TreePick:null)
   : wasDetailOpen?String(detailMoment.id):null;
 const moment=findMoment(openId);
 if(!moment)hideDetail();
 momentOrder=new Map(data.moments.map((m,i)=>[String(m.id),i]));
 const moments=data.moments.map(m=>{const thumbs=thumbnailCandidates(m,{autoLoad:treeThumbAutoLoad(data.source)});return {...m,id:String(m.id),parentId:m.parentId==null?null:String(m.parentId),thumb:thumbs[0]||'',thumbs};});
 state.root=buildHierarchy(moments);
 if(!wasDetailOpen)state.expanded.clear();
 state.pick=moment ? String(moment.id) : null;
 $('treeEmpty').hidden=!!state.root;stage.hidden=!state.root;
 for(const id of ['goRoot','goFit','zoomOut','zoomIn'])$(id).disabled=!state.root;
 if(!state.root){state.layout=null;note.textContent='순간 0개';rememberTree();if(wasDetailOpen)parent.postMessage({type:MSG.treeDetail,open:false},location.origin);return;}
 measure();draw();
 // #1903: 첫 그림은 첫 보기 규칙(기억한 보기 → 30개 이하 전체 맞춤 → 그 위로는 최근 순간 쪽, 카드는 누를 수 있는 크기 #1525).
 // 다시 읽을 때(저장·배경 갱신·미리보기 뒤 전체 문서)는 지금 보기 방식을 그대로 잇는다 — 사용자가 옮긴 보기는 그대로이고,
 // 자료가 같으면 같은 자리라 전체 문서가 와도 튀지 않는다.
 if(firstTreeLoad)startView();
 else if(state.mode==='fit')fitAll(false);
 else if(state.mode==='root')toRoot(false);
 else if(state.mode==='recent')toRecent(false);
 else applyNow();
 firstTreeLoad=false;
 if(moment){
   // 최초 상세 열기만 새 기록이다. 열린 상세의 데이터 재적재는 같은 기록을 갱신한다.
   if(!wasDetailOpen&&priorPanel!=='detail')rememberTree();
   showDetail(moment);
   if(!wasDetailOpen)data.select?.(moment.id,{noHistory:true});
   if(wasDetailOpen||priorPanel==='detail')rememberTree();
   else pushTree('detail');
 }else{
   rememberTree();
   if(wasDetailOpen)parent.postMessage({type:MSG.treeDetail,open:false},location.origin);
 }
}
new ResizeObserver(() => { if (resizeStage()) rememberTree(); }).observe(stage);
addEventListener('message',e=>{
 if(!isShellMessage(e))return;
 if(e.data.type===MSG.dateStyle){
  dateStyle=e.data.value==='dash'||e.data.value==='long'?e.data.value:'dot';
  try{document.documentElement.setAttribute('data-lt-date-style',dateStyle)}catch{}
  if(state.root)draw();
  if(detailMoment)renderDetailText(detailMoment);
  return;
 }
 if(e.data.type===MSG.titleDisplay){
  titleDisplay=normalizeTitleDisplay(e.data.value);
  try{localStorage.setItem('lt41.titleDisplay',titleDisplay)}catch{}
  if(state.root)draw();
  if(detailMoment)renderDetailText(detailMoment);
  return;
 }
 // 회원 상태가 배경에서 바뀐 알림(treesSaved)도 저장 알림(momentsSaved)처럼 이 문서에서 다시 그린다 — 셸이 프레임을 갈지 않는다(#1109).
 if((e.data.type===MSG.momentsSaved||(e.data.type===MSG.treesSaved&&e.data.background))&&data.refresh()){titleSource.textContent=data.title;load();}
});
load();
globalThis.LT41_viewPainted?.('tree', visible =>
  visible('#treeEmpty') || (visible('.ts-card[data-kind="moment"]') && (detail.hidden || visible('#treeDetail:not([hidden])'))));
perf.firstBuildMs=perf.drawMs;requestAnimationFrame(()=>requestAnimationFrame(()=>{perf.firstPaintMs=performance.now();}));
window.__LT_TREE_VIEW__={state,perf,fitAll,toRoot};
