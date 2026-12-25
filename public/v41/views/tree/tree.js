
import { buildHierarchy, layoutTree, branchWidth, edgeWidths, branchRibbon, branchPoints } from './tree-layout.mjs';
import { WINDOW_CARD_LIMIT, viewRect, windowOf, stillInside, hits, edgeBox, syncOrdered } from './tree-window.mjs';
import { LIT_DRAW_MS, LIT_BREATHE_MS, LIT_BREATHES, LIT_TOTAL_MS, polyLength, pointAlong, pathEdges, drawPlan } from './tree-lit.mjs';
import { createTreePaths } from './tree-path-ui.mjs';
import { t } from '/v41/i18n/index.mjs';
import { thumbnailCandidates, treeThumbAutoLoad, setThumbnailCandidates, mountThumbFallback, isVideoMoment, isVerticalMoment } from '/v41/thumb-fallback.mjs';
import { mountScreenToolbar } from '/v41/screen-toolbar.mjs';
import { MSG, isShellMessage } from '/v41/frame-messages.mjs';
import {readTitleDisplay,normalizeTitleDisplay} from '/v41/book-usability.mjs';
import {displayMoment} from '/v41/moment-display.mjs';
import { registerView, createView, frameContext } from '../view-registry.mjs';
const emotionText = value => { const text = String(value ?? '').trim(); return t(text || 'emotion.unpicked'); };

// #1375 1단계: 여기부터 mountTreeDefault 끝까지가 트리 화면의 기본 보기(나무)다 — 지금 화면 그대로.
// 파일 끝에서 공용 한 곳(view-registry)에 등록하고 골라 붙인다. 다른 보기는 ctx(순간·트리 데이터와 공용 동작)만 받는다(docs/view-contract.md).
// 문서 전체에 거는 리스너·관찰자는 scope에 맡겨 destroy 때 함께 푼다. 책으로 열기는 공용 동작(ctx.actions.open)을 부른다.
function mountTreeDefault(treeCtx, scope) {

const scriptStart = performance.now();
const SVG = 'http://www.w3.org/2000/svg';
const $ = (id) => document.getElementById(id);
mountThumbFallback(document);
const stage = $('stage'), world = $('world'), cardsEl = $('cards'), note = $('note');
const layers = { ground: $('ground'), leaves: $('leaves'), limbs: $('limbs'), peek: $('peek'), lit: $('lit') };
// #2237 단계 2: 💬 점(연결 한마디)은 나무 좌표에 두고 화면 크기는 거꾸로 맞춘다. 미리보기 카드는 무대 좌표(확대와 무관).
const marks = $('marks'), peekCard = $('treePeek'), litMask = $('tsLitMask');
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

const state = { expanded:new Set(),root:null,layout:null,sizes:SIZES.wide,scale:1,tx:0,ty:0,pick:null,mode:'fit',windowed:false,keepId:null,byId:null,index:null,infoOf:null,wood:[],path:new Set(),
  nodes:null,edgeTo:null,fanOut:null,litStart:0,litFor:null,litTimer:0,pinTarget:null,playingId:null,hitPads:null,hitScale:0,hitLayout:null };
// 화면 근처 카드만 DOM에 둔다. 있는 카드 노드는 순간 id별로 보관한다(tree-window.mjs).
const cardStore = new Map();
let lastView = null;
// #2237 첫 보기: 트리를 열면 크기와 관계없이 나무 전체를 한 화면에 맞춘다(작은 나무는 최대 2배까지 키워 화면을 채운다).
// 도구 줄 #goFit(⤢ 맞춤)을 누르면 언제나 이 맞춤 자리로 돌아온다. 사용자가 옮기거나 확대한 보기는 트리마다 기억해 다음에 먼저 쓴다(#2004 보드와 같은 방식).
const TREE_VIEW_KEY = 'lt41.treeView';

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
  else applyNow();
  const shellMoment = st.lt41TreeShellMoment || state.pick || data.get?.();
  if (shellMoment) data.select?.(shellMoment, { noHistory: true });
  if (moment) showDetail(moment);
  else if (previous) focusMoment(previous);
  restoringTree = false;
}
scope.on(window, 'popstate', () => {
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
const titleMain=(m)=>displayFor(m).title||m.memo||t('tree.untitled');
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
  computeHitPads();
  state.wood = woodOf(layout, style);
  state.infoOf = new Map(state.wood.map((info) => [info.e.to, info]));
  state.edgeTo = new Map(layout.edges.map((e) => [e.to, e]));
  state.fanOut = new Map();
  for (const e of layout.edges) state.fanOut.set(e.from, (state.fanOut.get(e.from) || 0) + 1);
  hidePeek();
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
      node.append(thumb);
      node.style.setProperty('--thumb', (c.root ? state.sizes.rootCard[2] : state.sizes.card[2]) + 'px');
    }
    const meta = el('span', 'ts-meta');
    // 카드 폭에 늘 들어가도록 감정은 색 점으로만, 낱말은 고른 순간 안내와 풍선말·읽어 주는 이름에 둔다.
    meta.append(el('i', 'ts-emo'), document.createTextNode(dateText(m)));
    if(!m.thumb)cap.append(kindIcon(m.kind));
    // #2237: 브라우저 기본 말풍선(title)은 두지 않는다 — 올리면 0.3초 뒤 미리보기 카드가 뜬다(읽어 주는 이름은 아래 aria-label).
    cap.append(meta, el('span', 'ts-title', titleMain(m)));
    node.append(cap);
    // #1762: 보이는 제목이 잘려도 화면 읽기 이름은 전체 제목을 말한다.
    node.setAttribute('aria-label', `${c.root ? t('tree.firstMoment') : t('tree.fromRoot', {n: c.depth + 1})} · ${dateText(m)} · ${emotionText(m.emotion)} · ${fullTitle(m)}`);
    // '첫 순간' 알약은 카드 테두리 바깥 위쪽에 둬서 카드 글을 덮지 않는다.
    if (c.root) node.append(el('span', 'ts-first', t('tree.firstMoment')));
  } else if (c.kind === 'bundle') {
    node = el('button', 'ts-chip', t('tree.foldedCount', {count: c.count}));
    node.setAttribute('aria-label', t('tree.unfoldBranchAria', {count: c.count, size: c.size}));
  } else {
    node = el('button', 'ts-chip is-fold', t('tree.fold'));
    node.setAttribute('aria-label', t('tree.refoldAria', {count: c.count}));
  }
  node.type = 'button';
  node.dataset.id = c.id;
  node.dataset.kind = c.kind;
  if (c.kind === 'moment') node.setAttribute('aria-controls', detail.id);
  node.style.setProperty('--x', c.x + 'px'); node.style.setProperty('--y', c.y + 'px');
  node.style.setProperty('--w', c.w + 'px'); node.style.setProperty('--h', c.h + 'px');
  const pad = state.hitPads?.get(c.id);
  if (pad) setHitPad(node, pad);
  return node;
}
// #2941: 화면에서 카드·묶음 누름 칸을 44×44px 이상으로 넓힌다(보이는 크기·배치는 그대로).
// 이웃과 겹치게 되면 두 카드의 여백을 함께 줄여 겹침 0을 지킨다 — 빽빽한 나무에서는 44px까지 못 미칠 수 있고, 누름은 cardNearPoint가 받는다.
const HIT_TARGET = 44;
const HIT_EPS = 0.001;
function setHitPad(node, pad) {
  node.style.setProperty('--ts-hit-x', Math.max(0, pad.x).toFixed(2) + 'px');
  node.style.setProperty('--ts-hit-y', Math.max(0, pad.y).toFixed(2) + 'px');
}
function computeHitPads() {
  const cards = state.layout?.cards;
  if (!cards) return;
  const z = state.scale || 1;
  const target = HIT_TARGET / z;
  const pads = cards.map((c) => ({ x: Math.max(0, (target - c.w) / 2), y: Math.max(0, (target - c.h) / 2) }));
  const cyOf = (c) => c.y + c.h / 2;
  for (let pass = 0; pass < 64; pass++) {
    let changed = false;
    for (let i = 0; i < cards.length; i++) {
      const a = cards[i], acy = cyOf(a);
      for (let j = i + 1; j < cards.length; j++) {
        const b = cards[j];
        // 시각 상자가 서로 겹치지 않는다고 보고, 좌우·위아래 빈 틈을 계산한다.
        const dx = Math.abs(a.cx - b.cx) - (a.w + b.w) / 2;
        const dy = Math.abs(acy - cyOf(b)) - (a.h + b.h) / 2;
        const sx = pads[i].x + pads[j].x, sy = pads[i].y + pads[j].y;
        if (dx - sx < -HIT_EPS && dy - sy < -HIT_EPS) {
          const canX = dx >= 0 && sx > 0, canY = dy >= 0 && sy > 0;
          if (canX && (!canY || dx / sx >= dy / sy)) {
            const f = dx > 0 ? dx / sx : 0;
            pads[i].x *= f; pads[j].x *= f; changed = true;
          } else if (canY) {
            const f = dy > 0 ? dy / sy : 0;
            pads[i].y *= f; pads[j].y *= f; changed = true;
          }
        }
      }
    }
    if (!changed) break;
  }
  state.hitPads = new Map(cards.map((c, i) => [c.id, pads[i]]));
  state.hitScale = z;
  state.hitLayout = state.layout;
  for (const [id, nodes] of cardStore) {
    const pad = state.hitPads.get(id);
    if (!pad) continue;
    for (const node of nodes) setHitPad(node, pad);
  }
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
  relight();
}
// #2237 단계 3: 고정한 길이 있으면 그 길(뿌리에서 고정한 순간까지)을, 없으면 고른 순간의 길을 빛낸다. 고른 순간(pick)과 빛나는 길은 따로다.
function relight() {
  const id = state.pinTarget || state.pick;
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
    node.classList.toggle('is-playing', node.dataset.id === state.playingId);
    if (node.dataset.kind === 'moment') node.setAttribute('aria-pressed', String(node.dataset.id === state.pick));
  }
}
function syncCards(win) {
  const cards = state.layout.cards;
  const items = win ? cards.filter((c) => hits(c, win) || c.id === state.pick || c.id === state.keepId) : cards;
  syncOrdered(cardsEl, items, (c) => c.id, cardStore, (c) => [makeCard(c)]);
  markCards();
}
/* ── #2237 빛나는 길: 눌렀을 때 뿌리부터 그려지고(약 0.8초, 갈림마다 잠깐 머묾) 두세 번 숨 쉬듯 반짝인 뒤 은은하게 남는다 ── */
const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
const centerOf = (info) => info.pts || (info.pts = branchPoints(info.e, STYLE.curve, 14));
const lineD = (pts) => 'M' + pts.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L');
function litChain() {
  const id = state.pinTarget || state.pick;
  if (!id || !state.edgeTo) return [];
  return pathEdges(id, state.edgeTo).map((e) => state.infoOf.get(e.to)).filter(Boolean);
}
// 누름(들어가기)에서만 그리기를 건다. 움직임 줄이기 설정이면 바로 켜진 채로 둔다.
function armLit(id) {
  clearTimeout(state.litTimer);
  state.litTimer = 0;
  if (!id || motionQuery.matches) { state.litStart = 0; state.litFor = null; return; }
  state.litStart = performance.now();
  state.litFor = id;
  state.litTimer = setTimeout(settleLit, LIT_TOTAL_MS + 40);
}
function settleLit() {
  state.litStart = 0;
  state.litTimer = 0;
  litMask.replaceChildren();
  layers.lit.removeAttribute('mask');
  stage.dataset.lit = state.pinTarget || state.pick ? 'steady' : 'off';
}
function drawLit(win) {
  const chain = litChain();
  const halos = document.createDocumentFragment(), ribbons = document.createDocumentFragment(), reveal = document.createDocumentFragment();
  // 다시 그려도(창 이동·크기 바꿈) 애니메이션이 처음부터 시작하지 않게 지난 시간만큼 앞당겨 잇는다.
  const litId = state.pinTarget || state.pick;
  const elapsed = state.litStart && state.litFor === litId ? performance.now() - state.litStart : Infinity;
  const playing = elapsed < LIT_TOTAL_MS;
  const plan = playing && elapsed < LIT_DRAW_MS
    ? drawPlan(chain.map((info) => polyLength(centerOf(info))), chain.map((info) => (state.fanOut.get(info.e.from) || 0) > 1))
    : null;
  chain.forEach((info, i) => {
    if (win && !hits(info.box, win)) return;
    const pts = centerOf(info);
    halos.append(svg('path', 'ts-halo', { d: lineD(pts), 'stroke-width': (info.w[0] + 10).toFixed(1) }));
    ribbons.append(svg('path', 'ts-lit', { d: ribbonOf(info) }));
    if (plan) {
      const line = svg('path', 'ts-lit-reveal', { d: lineD(pts), pathLength: 1, 'stroke-width': (info.w[0] + 16).toFixed(1) });
      line.style.setProperty('--ts-at', Math.round(plan[i].at - elapsed) + 'ms');
      line.style.setProperty('--ts-for', Math.max(1, Math.round(plan[i].dur)) + 'ms');
      reveal.append(line);
    }
  });
  litMask.replaceChildren(reveal);
  if (plan) layers.lit.setAttribute('mask', 'url(#tsLitMask)'); else layers.lit.removeAttribute('mask');
  // 반짝임 시작·1회 길이·횟수는 tree-lit.mjs 상수 한 곳에서 CSS로 넘긴다.
  stage.style.setProperty('--ts-breathe-at', (playing ? Math.round(LIT_DRAW_MS - elapsed) : 0) + 'ms');
  stage.style.setProperty('--ts-breathe-ms', LIT_BREATHE_MS + 'ms');
  stage.style.setProperty('--ts-breathes', String(LIT_BREATHES));
  stage.dataset.lit = !litId ? 'off' : playing ? 'play' : 'steady';
  halos.append(ribbons);
  // #2237 단계 3: 길 재생 중이면 지금 재생 중인 카드로 이어지는 가지를 따라 빛이 흐른다(움직임 줄이기는 흐르지 않고 켜진 채).
  for (const { id, back, delay } of paths.flowSegments()) {
    const info = state.infoOf.get(id);
    if (!info || (win && !hits(info.box, win))) continue;
    const pts = centerOf(info);
    const line = svg('path', 'ts-flow-line' + (back ? ' is-back' : ''), { d: lineD(back ? [...pts].reverse() : pts), pathLength: 1, 'stroke-width': (info.w[0] + 6).toFixed(1) });
    line.style.setProperty('--ts-at', delay + 'ms');
    halos.append(line);
  }
  layers.lit.replaceChildren(halos);
  drawWhyDots(chain, plan, elapsed);
}
// 빛나는 길의 가지 마디마다 💬 점 — 연결 한마디(자식 순간의 relation)가 있는 마디만. 올리면(초점·누름) 그 한마디가 뜬다.
function drawWhyDots(chain, plan, elapsed) {
  const frag = document.createDocumentFragment();
  chain.forEach((info, i) => {
    const why = String(state.byId.get(info.e.to)?.moment?.relation || '').trim();
    if (!why) return;
    const [x, y] = pointAlong(centerOf(info), 0.5);
    const dot = el('button', 'ts-why-dot');
    dot.type = 'button';
    dot.dataset.whyFor = info.e.to;
    dot.style.setProperty('--x', x.toFixed(1) + 'px');
    dot.style.setProperty('--y', y.toFixed(1) + 'px');
    if (plan) dot.style.setProperty('--ts-at', Math.round(plan[i].at + plan[i].dur / 2 - elapsed) + 'ms');
    dot.setAttribute('aria-label', t('tree.why.dot', { text: why }));
    const icon = el('span', 'ts-why-icon', '💬');
    icon.setAttribute('aria-hidden', 'true');
    const tip = el('span', 'ts-why-tip', why);
    tip.setAttribute('aria-hidden', 'true');
    dot.append(icon, tip);
    frag.append(dot);
  });
  marks.replaceChildren(frag);
}

/* ── #2237 올렸을 때(둘러보기): 0.3초 뒤 미리보기 카드 + 뿌리에서 그 순간까지 옅은 금색 길(애니메이션 없음) ── */
const PEEK_DELAY_MS = 300, PRESS_MS = 450;
// 올리기·누르기·이전/다음·닫기 한 번의 동기 작업 시간을 'lt41:tree-…' 구간으로 남긴다(시험이 50ms 넘는 작업이 0인지 본다).
function timed(name, fn) {
  return (...args) => {
    const t0 = performance.now();
    try { return fn(...args); } finally { try { performance.measure('lt41:tree-' + name, { start: t0, end: performance.now() }); } catch { /* 측정 실패는 동작에 영향을 주지 않는다 */ } }
  };
}
// 점 칸(44px) 안의 점 — 점이 많지 않아(한마디 있는 마디만) 누를 때마다 훑어도 가볍다.
function dotAt(x, y) {
  let best = null, bestDistance = Infinity;
  for (const dot of marks.children) {
    const r = dot.getBoundingClientRect();
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
    const distance = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2));
    if (distance < bestDistance) { best = dot; bestDistance = distance; }
  }
  return best;
}
let hotDot = null;
function setHotDot(dot) {
  if (dot === hotDot) return;
  hotDot?.classList.remove('is-hot');
  hotDot = dot;
  hotDot?.classList.add('is-hot');
}
stage.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || !marks.firstElementChild) { if (hotDot) setHotDot(null); return; }
  setHotDot(drag?.live || cardNearPoint(e.clientX, e.clientY) ? null : dotAt(e.clientX, e.clientY));
});
stage.addEventListener('pointerleave', () => setHotDot(null));
let peekTimer = 0, peekId = null;
function hidePeek() {
  clearTimeout(peekTimer);
  peekTimer = 0;
  if (peekId === null && peekCard.hidden) return;
  peekId = null;
  peekCard.hidden = true;
  peekCard.replaceChildren();
  layers.peek.replaceChildren();
}
function showPeek(id) {
  const c = state.byId?.get(id), node = cardStore.get(id)?.[0];
  if (!c || c.kind !== 'moment' || !node?.isConnected) return;
  peekId = id;
  const frag = document.createDocumentFragment();
  for (let at = c; at && at.parentId != null; at = state.byId.get(at.parentId)) {
    const info = state.infoOf.get(at.id);
    if (info) frag.append(svg('path', 'ts-peek', { d: ribbonOf(info) }));
  }
  layers.peek.replaceChildren(frag);
  fillPeek(c.moment);
  placePeek(node);
}
function fillPeek(m) {
  const parts = [];
  if (m.thumb) {
    const box = el('span', 'ts-peek-thumb');
    const img = el('img');
    img.alt = ''; img.decoding = 'async'; img.draggable = false;
    box.append(img);
    const video = isVideoMoment(m);
    setThumbnailCandidates(img, m.thumbs, { video, vertical: isVerticalMoment(m), onResult: ({ status }) => { if (!video && status === 'fallback') box.remove(); } });
    parts.push(box);
  }
  parts.push(el('strong', 'ts-peek-title', titleMain(m)));
  parts.push(el('span', 'ts-peek-meta', [dateText(m), emotionText(m.emotion)].filter(Boolean).join(' · ')));
  const memo = String(m.memo || '').split('\n').map((s) => s.trim()).find(Boolean);
  if (memo) parts.push(el('span', 'ts-peek-memo', memo));
  peekCard.replaceChildren(...parts);
}
// 순간 바로 위에 둔다. 위에 자리가 없으면 아래, 무대 밖으로는 나가지 않는다(판·영상 위로 올라가지 않는다).
function placePeek(node) {
  peekCard.hidden = false;
  const s = stage.getBoundingClientRect(), r = node.getBoundingClientRect();
  const w = peekCard.offsetWidth, h = peekCard.offsetHeight, gap = 10, m = 8;
  const x = clamp(r.left - s.left + r.width / 2 - w / 2, m, Math.max(m, s.width - w - m));
  let y = r.top - s.top - h - gap;
  if (y < m) y = Math.min(r.bottom - s.top + gap, s.height - h - m);
  peekCard.style.setProperty('--peek-x', Math.round(x) + 'px');
  peekCard.style.setProperty('--peek-y', Math.round(Math.max(m, y)) + 'px');
}
showPeek = timed('peek', showPeek);
cardsEl.addEventListener('pointerover', (e) => {
  if (e.pointerType !== 'mouse' || drag?.live || pointers.size > 1) return;
  const node = e.target.closest?.('.ts-card[data-kind="moment"]');
  if (!node || node.dataset.id === peekId) return;
  clearTimeout(peekTimer);
  const id = node.dataset.id;
  peekTimer = setTimeout(() => { peekTimer = 0; if (cardStore.get(id)?.[0]?.matches(':hover')) showPeek(id); }, PEEK_DELAY_MS);
});
cardsEl.addEventListener('pointerout', (e) => {
  if (e.pointerType !== 'mouse') return;
  const node = e.target.closest?.('.ts-card[data-kind="moment"]');
  if (!node || node.contains(e.relatedTarget)) return;
  hidePeek();
});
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

function tell(){const L=state.layout;if(!L)return;note.textContent=t('tree.statusCount', {visible: L.visible, total: L.total, count: L.total})+(L.hidden?' · '+t('tree.statusFolded', {count: L.hidden}):'');}

/* ── 옮기기·확대 ────────────────────────────────────────────────────── */

// 끌기처럼 한 프레임에 여러 번 부르는 곳은 apply(), 한 번에 자리를 옮기는 곳은 applyNow().
let frame = 0;
function applyNow() {
  if (frame) { cancelAnimationFrame(frame); frame = 0; }
  world.style.transform = `translate3d(${state.tx}px,${state.ty}px,0) scale(${state.scale})`;
  world.style.setProperty('--ts-z', String(state.scale));
  if (state.layout && (state.hitScale !== state.scale || state.hitLayout !== state.layout)) computeHitPads();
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
  // #2237: 맞춤은 나무를 화면에 꽉 차게 한다 — 작은 나무도 2배까지 키워 폭이나 높이의 85% 이상을 쓴다(최소 0.04는 #1903과 같다).
  const scale = clamp(Math.min((w - pad.side * 2) / b.width, (h - pad.top - pad.bottom) / (b.height + below)), 0.04, 2);
  state.scale = scale;
  state.tx = w / 2 - (b.minX + b.maxX) / 2 * scale;
  state.ty = pad.top + (h - pad.top - pad.bottom) / 2 - (b.minY + b.maxY + below) / 2 * scale;
  state.mode = 'fit';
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
// 사용자가 바꾼 보기(옮기기·확대·축소·뿌리로·맞춤)만 기억한다. 첫 보기 규칙이 정한 맞춤 보기는 기억하지 않는다.
let rememberTimer = 0;
function rememberView() {
  if (state.transientNavigation || !data.treeId || !['free', 'fit', 'root'].includes(state.mode)) return;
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
// 첫 그림의 보기: 기억한 보기 → 없으면 나무 전체 맞춤(#2237).
function startView() {
  const saved = savedView();
  if (saved?.mode === 'fit') return fitAll(false);
  if (saved?.mode === 'root') return toRoot(false);
  if (saved?.mode === 'free') {
    const z = clamp(saved.z, 0.04, 3), tx = view.w / 2 - saved.cx * z, ty = view.h / 2 - saved.cy * z;
    // 기억한 자리에 카드가 하나도 보이지 않으면(트리가 바뀌었거나 화면 크기가 다르면) 이번 그림만 첫 보기 규칙으로 연다. 기억한 값은 그대로 둔다.
    if (cardsShown(tx, ty, z)) { state.scale = z; state.tx = tx; state.ty = ty; state.mode = 'free'; applyNow(); return; }
  }
  fitAll(false);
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
// #2237 휴대폰: 올리기 대신 길게 누르기로 미리보기 카드를 연다. 손을 떼도 다음 누름까지 남고, 뒤따르는 누름(click)은 판을 열지 않는다.
let press = null, pressShown = false, pressBlockUntil = 0;
const endPress = () => { if (press) { clearTimeout(press.timer); press = null; } };
stage.addEventListener('pointerdown', (e) => {
  hidePeek();
  endPress();
  if (e.pointerType === 'mouse' || e.button > 0) return;
  const node = e.target.closest?.('.ts-card[data-kind="moment"]');
  if (!node) return;
  const id = node.dataset.id;
  pressShown = false;
  press = { pointer: e.pointerId, x: e.clientX, y: e.clientY, timer: setTimeout(() => { press = null; pressShown = true; showPeek(id); }, PRESS_MS) };
});
stage.addEventListener('pointermove', (e) => {
  if (press && e.pointerId === press.pointer && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) endPress();
});
// 손을 뗀 뒤 따로 늦게 오는 누름(click)도 막는다 — 터치의 click은 pointerup과 다른 작업으로 올 수 있다.
stage.addEventListener('pointerup', () => { endPress(); if (pressShown) { pressShown = false; pressBlockUntil = performance.now() + 600; } });
stage.addEventListener('pointercancel', () => { endPress(); pressShown = false; });
stage.addEventListener('contextmenu', (e) => { if (e.target.closest?.('.ts-card')) e.preventDefault(); });
stage.addEventListener('wheel', (e) => {
  e.preventDefault();
  hidePeek();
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
  if (pressBlockUntil && performance.now() < pressBlockUntil) { pressBlockUntil = 0; e.preventDefault(); e.stopPropagation(); return; }
  pressBlockUntil = 0;
  const node = e.target.closest('[data-id]') || (e.detail > 0 ? cardNearPoint(e.clientX, e.clientY) : null);
  if (!node) {
    // 💬 점: 카드 둘레 44px 밖의 빈 곳에서 점 칸(44px)을 누르면 한마디를 펴고 접는다. 카드가 먼저다.
    const why = e.detail > 0 ? dotAt(e.clientX, e.clientY) : null;
    if (why) {
      for (const other of marks.querySelectorAll('.ts-why-dot.is-open')) if (other !== why) other.classList.remove('is-open');
      why.classList.toggle('is-open');
    } else paths.outsideClick(); // 고정하지 않았으면 선택만 푼다(고정한 길은 그대로). 끌기·확대 직후의 누름은 위에서 이미 걸러졌다.
    return;
  }
  if (node.dataset.kind === 'moment') {
    const moment = findMoment(node.dataset.id);
    if (!moment) return;
    const first = detail.hidden;
    if (first) rememberTree();
    showDetail(moment, { play: true });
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
// #2237 전체 화면: 머리줄까지 숨기고 나무만 보인다. Esc와 같은 단추로 돌아온다(보드 #fullscreenBtn과 같은 방식).
// 상태는 요청이 끝난 뒤에도 직접 맞춘다 — iframe 문서로 fullscreenchange가 발화되지 않는 환경(CI 리눅스)에서도 단추 상태가 바른다.
const syncFullscreenBtn = () => { const btn = $('fullscreenBtn'); btn.setAttribute('aria-label', document.fullscreenElement ? t('board.exitFullscreenAria') : t('tree.enterFullscreenAria')); btn.setAttribute('aria-pressed', String(!!document.fullscreenElement)); };
$('fullscreenBtn').addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen?.();
    else await document.documentElement.requestFullscreen?.();
  } catch {}
  syncFullscreenBtn();
});
scope.on(document, 'fullscreenchange', syncFullscreenBtn);
// iframe 문서로 이벤트가 오지 않는 환경을 위해 상위 문서의 전체 화면 변화에도 상태를 맞춘다(같은 출처).
try { parent.document.addEventListener('fullscreenchange', syncFullscreenBtn); } catch {}
// 브라우저가 Esc를 화면에 전달하는 환경에서도 전체 화면이 나가지게 한다(브라우저가 가로채는 환경에서는 이 낭이 부르지 않는다).
scope.on(document, 'keydown', e => { if (e.key === 'Escape' && !e.defaultPrevented && document.fullscreenElement) { (async () => { try { await document.exitFullscreen?.(); } catch {} syncFullscreenBtn(); })(); } });


const data=window.LTDEMO;
const titleSource=el('span','',data.title||t('shell.tree'));
mountScreenToolbar({screen:'tree',titleFrom:titleSource,initialBar:document.querySelector('.lt-screen-toolbar'),tools:['goRoot','goFit','zoomOut','zoomIn','fullscreenBtn'].map($)});
function findMoment(id) {
  return data.moments.find(moment => String(moment.id) === id);
}
// #2237 오른쪽 판 — 첫 화면 순간 자세히 창(#2230)과 같은 내용: 영상·제목·날짜·감정·메모·꼬리표·이어진 순간(이전/다음)·왜 이어졌나·책·보드·지도·YouTube.
// 글자는 ko 사전 키(t)로 쓴다. 짧은 화면(높이 400px 이하)에서는 아래 칸(이어진 순간·단추)을 본문 스크롤 맨 위로 옮겨 기록이 끝까지 보이게 한다.
// 판 순서(대표 결정 12-10): 넓은 화면은 본문(영상·만든 사람·기록) 아래 고정 칸에 이어진 순간과 단추 줄.
// 휴대폰(폭 699px 이하)은 제목 → 영상 → 이어진 순간 → 만든 사람·채널·기록 → 단추 줄(아래 고정) — 처음 열면 스크롤 없이 이전 칸이 보인다.
// 짧은 화면(높이 400px 이하)은 판이 낮아 단추 줄을 본문 맨 위에 두고(책 단추가 처음부터 보이고 기록이 맨 끝이라 끝까지 내리면 다 보인다, #1763),
// 영상 바로 아래에 이어진 순간을 둔다.
const detailFoot = $('treeDetailFoot'), detailPath = $('treeDetailPath'), detailActions = detailFoot.querySelector('.ts-detail-actions');
const footQuery = matchMedia('(max-height: 400px)'), narrowQuery = matchMedia('(max-width: 699px)');
function placeFoot() {
  if (footQuery.matches) {
    detailScroll.prepend(detailActions);
    detailMedia.after(detailPath);
    detailFoot.hidden = true;
    return;
  }
  detailFoot.hidden = false;
  if (narrowQuery.matches) { detailFoot.replaceChildren(detailActions); detailMedia.after(detailPath); }
  else detailFoot.replaceChildren(detailPath, detailActions);
}
footQuery.addEventListener?.('change', placeFoot);
narrowQuery.addEventListener?.('change', placeFoot);
placeFoot();
function paintPanelWords() {
  $('treeDetailPathTitle').textContent = t('tree.panel.path');
  $('openMoment').textContent = t('tree.panel.book');
  for (const [id, word, name] of [['treeDetailBoard', 'tree.panel.board', 'tree.panel.boardAria'], ['treeDetailMap', 'tree.panel.map', 'tree.panel.mapAria']]) {
    $(id).textContent = t(word);
    $(id).setAttribute('aria-label', t(name));
  }
}
paintPanelWords();
// 내 트리(쓰기 가능)일 때만 연결 한마디를 남길 수 있다. 방문·공유·예시는 읽기만 한다.
// 문서를 읽을 때의 값(data)과 셸의 지금 값(parent.LT41)이 모두 쓰기 가능일 때만. 방문·공유·예시·읽기 전용은 칸 자체를 두지 않는다.
const canWrite = () => {
  if (!data.writable || data.readOnly || data.visitReadOnly) return false;
  try {
    const shell = parent.LT41;
    if (shell?.writable === false || shell?.visitReadOnly || shell?.source === 'share') return false;
    return parent.__lt41LoginPrompt?.isMember?.() !== false;
  } catch { return true; }
};
// #1903에서 옮김: '이 트리를 만든 사람'(내 트리 = 나, 공개 트리 = 공개 아이디)과 '영상 채널'을 따로 적는다.
function treeMaker() {
  try {
    const shell = parent.LT41;
    if (shell?.source === 'server' && !shell.visitReadOnly) return t('tree.panel.me');
    const handle = String(parent.document.body?.dataset?.ltPublicOwner || '').trim();
    if (handle) return handle.startsWith('@') ? handle : '@' + handle;
  } catch {}
  return '';
}
function renderPeople(moment) {
  const host = $('treeDetailPeople');
  host.replaceChildren();
  const rows = [];
  const maker = treeMaker();
  if (maker) rows.push(['tree', t('tree.panel.treeMaker'), maker]);
  const channel = isVideoMoment(moment) ? String(moment.mediaMetadata?.channel || moment.mediaMetadata?.authorName || '').trim() : '';
  if (channel) rows.push(['channel', t('tree.panel.channel'), channel]);
  for (const [kind, key, value] of rows) {
    const row = el('p', 'ts-person');
    row.dataset.kind = kind;
    row.append(el('span', 'ts-person-key', key), el('span', 'ts-person-value', value));
    host.append(row);
  }
  host.hidden = !rows.length;
}
// 이전 = 바로 아래 가지(부모), 다음 = 바로 위 가지(첫 자식). 없는 쪽은 흐린 칸으로 자리를 지킨다(#2230과 같은 규칙).
function fillPathCell(host, dir, target, branchCount) {
  host.replaceChildren();
  host.dataset.dir = dir;
  if (!target) { host.append(el('p', 'ts-path-empty', t(dir === 'prev' ? 'tree.panel.first' : 'tree.panel.last'))); return; }
  const m = target.moment;
  const button = el('button', 'ts-path-btn');
  button.type = 'button';
  button.dataset.go = String(target.id);
  button.dataset.dir = dir;
  button.setAttribute('aria-label', t(dir === 'prev' ? 'tree.panel.prevAria' : 'tree.panel.nextAria', { title: fullTitle(m) }));
  const thumb = el('span', 'ts-path-thumb');
  thumb.setAttribute('aria-hidden', 'true');
  if (m.thumb) {
    const img = el('img');
    img.alt = ''; img.decoding = 'async'; img.draggable = false;
    thumb.append(img);
    setThumbnailCandidates(img, m.thumbs, { video: isVideoMoment(m), vertical: isVerticalMoment(m) });
  } else thumb.append(kindIcon(m.kind));
  const copy = el('span', 'ts-path-copy');
  copy.append(el('span', 'ts-path-dir', t(dir === 'prev' ? 'tree.panel.prev' : 'tree.panel.next')), el('span', 'ts-path-name', titleMain(m)));
  // 갈림길 수는 누르는 곳이 아니라 표시다(#2227) — 단추 안 작은 글자로만 둔다.
  if (dir === 'next' && branchCount > 1) copy.append(el('span', 'ts-path-branch', t('tree.panel.branches', { count: branchCount })));
  button.append(thumb, copy);
  host.append(button);
}
let whyRequest = null;
function renderWhy(moment, parentNode) {
  const host = $('treeDetailWhy');
  host.replaceChildren();
  delete host.dataset.state;
  host.hidden = !parentNode;
  if (!parentNode) return;
  const why = String(moment.relation || '').trim();
  const mark = el('span', 'ts-why-mark', '💬');
  mark.setAttribute('aria-hidden', 'true');
  if (why) {
    host.dataset.state = 'text';
    host.append(mark, el('span', 'ts-why-label', t('tree.panel.why')), el('span', 'ts-why-text', why));
    return;
  }
  if (!canWrite()) { host.hidden = true; return; }
  host.dataset.state = 'add';
  const add = el('button', 'ts-why-add');
  add.type = 'button';
  add.append(mark, document.createTextNode(t('tree.panel.whyAdd')));
  add.addEventListener('click', () => openWhyEditor(String(parentNode.id), String(moment.id)));
  host.append(add);
}
// 책의 '두 순간 사이에 한마디'와 같은 자료·같은 저장 길(MSG.storySave)을 쓴다. 새 칸을 만들지 않는다.
function openWhyEditor(fromMomentId, momentId) {
  const host = $('treeDetailWhy');
  host.replaceChildren();
  host.dataset.state = 'edit';
  const form = el('form', 'ts-why-form');
  const input = el('input');
  input.name = 'relation'; input.maxLength = 100; input.autocomplete = 'off';
  input.placeholder = t('tree.panel.whyInput');
  input.setAttribute('aria-label', t('tree.panel.whyInput'));
  const save = el('button', 'ts-detail-control is-primary', t('tree.panel.whySave'));
  save.type = 'submit';
  const cancel = el('button', 'ts-detail-control', t('tree.panel.whyCancel'));
  cancel.type = 'button';
  const status = el('p', 'ts-why-status');
  status.setAttribute('role', 'status');
  cancel.addEventListener('click', () => { whyRequest = null; if (detailMoment) renderPath(detailMoment); });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const relation = input.value.trim();
    if (!relation) { input.focus(); return; }
    if (relation.length > 100) { status.textContent = t('tree.panel.whyTooLong'); return; }
    whyRequest = { treeId: String(data.treeId || ''), fromMomentId, momentId };
    save.disabled = true;
    parent.postMessage({ type: MSG.storySave, ...whyRequest, relation }, location.origin);
  });
  form.append(input, save, cancel, status);
  host.append(form);
  input.focus({ preventScroll: true });
}
function setRelation(id, relation) {
  const moment = findMoment(id);
  if (moment) moment.relation = relation;
  const node = state.nodes?.get(id);
  if (node?.moment) node.moment.relation = relation;
  if (detailMoment) renderPath(detailMoment);
  refresh(true);
}
function renderPath(moment) {
  const node = state.nodes?.get(String(moment.id));
  const parentNode = node?.parent || null;
  fillPathCell($('treeDetailPrev'), 'prev', parentNode, 0);
  fillPathCell($('treeDetailNext'), 'next', node?.children?.[0] || null, node?.children?.length || 0);
  renderWhy(moment, parentNode);
}
function renderDetailText(moment) {
  const title = $('treeDetailTitle');
  title.textContent = titleMain(moment);
  title.title = title.textContent;
  const note = $('treeDetailNote');
  const shown = displayFor(moment);
  $('treeDetailMeta').textContent = [shown.date, emotionText(moment.emotion)].filter(Boolean).join(' · ');
  const memo = $('treeDetailMemo');
  memo.textContent = String(moment.memo || '');
  memo.hidden = !memo.textContent;
  const tags = $('treeDetailTags');
  tags.replaceChildren(...shown.tagTexts.map((text) => el('span', 'ts-tag', text)));
  tags.hidden = !shown.tagTexts.length;
  note.hidden = !note.textContent;
  // 꼬리표 줄이 판 아래 접힌 곳에서 반쯤 잘려 보이지 않게, 접힌 경우에만 안으로 끌어온다.
  if (!tags.hidden) {
    try {
      const scroller = $('treeDetailScroll');
      const tr = tags.getBoundingClientRect(), sr = scroller.getBoundingClientRect();
      if (tr.bottom > sr.bottom || tr.top < sr.top) tags.scrollIntoView?.({ block: 'nearest' });
    } catch { /* 스크롤을 못 잡는 환경 */ }
  }
  renderPeople(moment);
  renderPath(moment);
}
function renderDetailMedia(moment) {
  const url = moment.externalUrl || moment.url || '';
  const media = window.LTMedia.describe(url);
  const link = $('treeDetailSource');
  link.hidden = !media.openUrl || !!media.privateFile;
  if (link.hidden) link.removeAttribute('href');
  else link.href = media.openUrl;
  // 단추 줄: YouTube는 짧은 이름(읽어 주는 이름은 길게), 그 밖은 원래 이름(원본 링크 열기 등).
  link.textContent = media.kind === 'youtube' ? t('tree.panel.youtube') : (media.actionLabel || t('tree.panel.source'));
  if (media.kind === 'youtube') link.setAttribute('aria-label', t('tree.panel.youtubeAria')); else link.removeAttribute('aria-label');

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
  const vimeo = media.kind === 'vimeo';
  const direct = ['video', 'photo'].includes(media.kind) && (media.privateFile || media.loadUrl.startsWith('https:'));
  if (!youtube && !tiktok && !vimeo && (!direct || (image && media.kind === 'photo'))) {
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
  const action = el('button', 'ts-detail-control', media.kind === 'photo' ? t('tree.loadPhoto') : t('tree.playVideo'));
  action.type = 'button';
  if (youtube || tiktok || vimeo) action.dataset.ltPlay = '';
  else action.dataset.ltLoad = '';
  if (image) poster.append(image);
  poster.append(action);
  body.append(poster);
  const status = el('p', 'lt-media-status');
  status.setAttribute('role', 'status');
  preview.append(body, status);
  detailMedia.append(preview);
}
// 화면 밖(접힌 묶음 안)의 순간이면 그 위 갈림을 펼쳐 카드가 생기게 한다.
function revealInLayout(id) {
  if (!state.layout || state.byId?.has(id) || !state.nodes?.has(id)) return;
  for (let n = state.nodes.get(id).parent; n; n = n.parent) state.expanded.add(n.id);
  draw();
  applyNow();
}
// 판을 처음 열기 전 자리 — 좁은 화면에서 판을 열 때 고른 순간을 가운데로 옮긴 뒤 닫으면 여기로 돌아간다.
let viewBeforeDetail = null;
// 판이 열리거나 순간을 옮긴 뒤 고른 순간이 무대 밖이면 안으로 데려온다(맞춤 보기는 이미 전체가 보인다).
function bringPickIntoView() {
  const card = state.pick ? ensureCard(state.pick) : null;
  if (!card) return;
  const r = card.getBoundingClientRect(), s = stage.getBoundingClientRect(), m = 12;
  // 좁은 화면에서 순간 판이 열려 있으면(재생 중 가려진 판은 제외) 고른 순간을 남은 칸의 가운데에 둔다.
  // 판이 올라오는 동안이라 미끄러짐 없이 바로 맞춘다 — 움직이는 카드 둘레를 눌러도 빗나가지 않는다.
  if (view.narrow && !detail.hidden && getComputedStyle(detail).display !== 'none') {
    state.tx += (s.left + s.width / 2) - (r.left + r.width / 2);
    state.ty += (s.top + s.height / 2) - (r.top + r.height / 2);
    state.mode = 'free';
    applyNow();
    rememberView();
    return;
  }
  if (r.left >= s.left + m && r.right <= s.right - m && r.top >= s.top + m && r.bottom <= s.bottom - m) return;
  glide();
  keepCardVisible(card);
  rememberView();
}
function showDetail(moment, { play = false } = {}) {
  const previous = detailMoment;
  const changed = previous?.id !== moment.id;
  const mediaChanged = changed || ['externalUrl', 'url', 'image', 'startSeconds', 'endSeconds'].some(key => previous[key] !== moment[key]);
  const id = String(moment.id);
  const opensPanel = detail.hidden;
  detailMoment = moment;
  hidePeek();
  detail.hidden = false;
  resizeStage();
  if (opensPanel && view.narrow && !viewBeforeDetail) viewBeforeDetail = { tx: state.tx, ty: state.ty, scale: state.scale, mode: state.mode };
  revealInLayout(id);
  // 누름(들어가기)만 선을 그린다. 다시 읽기·뒤로 가기는 바로 켜진 채로 둔다.
  if (play && !paths.isPinned()) armLit(id); else if (paths.isPinned() || state.litFor !== id) armLit(null);
  setPick(id);
  renderDetailText(moment);
  bringPickIntoView();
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
  paths.onDetailShown(moment);
}
function hideDetail() {
  detail.hidden = true;
  detailMoment = null;
  detailMedia.replaceChildren();
  paths.onDetailHidden();
}
// keepView: 바깥을 눌러 선택만 풀 때(자리·초점은 그대로). Esc·×는 맞춤 자리로 돌아온다.
function closeDetail({ keepView = false } = {}) {
  if (detail.hidden) return;
  const id = String(detailMoment.id);
  hideDetail();
  whyRequest = null;
  armLit(null);
  setPick(null);
  resizeStage();
  // 자리 유지 닫기(바깥 누름)는 판을 열기 전 자리로 돌아간다. Esc·×는 아래 맞춤 자리를 쓴다.
  if (keepView && viewBeforeDetail) {
    state.tx = viewBeforeDetail.tx; state.ty = viewBeforeDetail.ty; state.scale = viewBeforeDetail.scale; state.mode = viewBeforeDetail.mode;
    applyNow(); rememberView();
  }
  viewBeforeDetail = null;
  // #2237: Esc·×로 닫으면 맞춤 자리로 돌아온다.
  if (!keepView) { fitAll(true); rememberView(); focusMoment(id); }
  // 닫기는 현재 기록만 갱신한다. 셸에는 고른 순간이 남아 책에서 이어 볼 수 있다.
  rememberTree();
  parent.postMessage({ type: MSG.treeDetail, open: false }, location.origin);
}
showDetail = timed('detail', showDetail);
closeDetail = timed('close', closeDetail);
detailClose.addEventListener('click', () => closeDetail());
/* ── #2237 단계 3: 길 고정·길 재생(tree-path-ui.mjs) — 화면 상태는 여기서 넘기고 DOM·흐름은 모듈이 맡는다 ── */
// 재생 중인 카드가 화면 가장자리 밖이면 가운데로 데려온다(안쪽 16% 안이면 움직이지 않는다 — 작은 나무는 흔들리지 않는다).
function followCard(id) {
  revealInLayout(id);
  ensureCard(id);
  const c = state.byId?.get(id);
  if (!c) return;
  const z = state.scale, cx = (c.x + c.w / 2) * z + state.tx, cy = (c.y + c.h / 2) * z + state.ty;
  const mx = view.w * 0.16, my = view.h * 0.16;
  if (cx > mx && cx < view.w - mx && cy > my && cy < view.h - my) return;
  glide();
  state.tx += view.w / 2 - cx;
  state.ty += view.h / 2 - cy;
  state.mode = 'free';
  applyNow();
}
// 바깥 여백 누름: 선택만 풀고 자리·초점은 그대로 둔다.
function deselect() {
  if (detail.hidden) return false;
  closeDetail({ keepView: true });
  return true;
}
function refreshPaths() {
  try { const fresh = parent.LT41?.tree; if (fresh && String(fresh.id) === String(data.treeId)) data.paths = Array.isArray(fresh.paths) ? fresh.paths : []; } catch { /* 셸을 못 읽으면 지금 값을 쓴다 */ }
}
const paths = createTreePaths({
  $, data, state, findMoment, titleMain, dateText, describe: (url) => window.LTMedia.describe(url), canWrite, timed,
  relight, markCards, redraw: () => refresh(true), followCard, deselect, refreshPaths, showDetail: (moment, options) => showDetail(moment, options)
});
scope.on(document, 'keydown', event => {
  if (event.key !== 'Escape' || event.defaultPrevented || detail.hidden || document.fullscreenElement) return;
  event.preventDefault();
  closeDetail();
});
$('openMoment').addEventListener('click', () => {
  if (detailMoment) treeCtx.actions.open({ treeId: data.treeId, id: detailMoment.id });
});
// #2230과 같은 길: 내 트리는 주소(#my/board·#my/network)로 그 순간에 초점을 맞춰 열고, 방문·공유는 셸의 화면 이동으로 연다.
function openIn(view) {
  if (!detailMoment) return;
  const id = String(detailMoment.id), treeId = String(data.treeId || '');
  let own = false;
  try { const shell = parent.LT41; own = shell?.source === 'server' && !shell.visitReadOnly && !!shell.trees?.some((tree) => tree.id === treeId); } catch {}
  const enc = encodeURIComponent;
  if (own) {
    parent.location.hash = view === 'board' ? `#my/board?tree=${enc(treeId)}&moment=${enc(id)}&detail=1` : `#my/network?tree=${enc(treeId)}&moment=${enc(id)}`;
    return;
  }
  data.select?.(id, { noHistory: true });
  parent.postMessage({ type: MSG.navigate, view: view === 'board' ? 'track58-pinboard.html' : 'track56-network.html' }, location.origin);
}
$('treeDetailBoard').addEventListener('click', () => openIn('board'));
$('treeDetailMap').addEventListener('click', () => openIn('network'));
// 이전/다음: 나무의 초점과 빛나는 길이 그 순간으로 따라간다. 누른 쪽 단추에 초점을 남겨 이어서 누를 수 있게 한다.
function goToMoment(id) {
  const moment = findMoment(id);
  if (!moment) return;
  showDetail(moment, { play: true });
  data.select?.(moment.id, { noHistory: true });
  rememberTree();
}
$('treeDetailPath').addEventListener('click', (event) => {
  const button = event.target.closest('.ts-path-btn');
  if (!button) return;
  const dir = button.dataset.dir;
  goToMoment(button.dataset.go);
  ($(dir === 'prev' ? 'treeDetailPrev' : 'treeDetailNext').querySelector('.ts-path-btn') || detailClose).focus({ preventScroll: true });
});
scope.on(document, 'keydown', (event) => { if (event.key === 'Escape') hidePeek(); }, true);
function resizeStage() {
  const before = { ...view };
  measure();
  if (!state.layout || (before.w === view.w && before.h === view.h && before.narrow === view.narrow && before.readable === view.readable)) return false;
  if (before.readable !== view.readable) clearFocusedTitle();
  if (before.narrow !== view.narrow || before.readable !== view.readable) draw();
  if (state.mode === 'fit') fitAll(false);
  else if (state.mode === 'root') toRoot(false);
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
 const moments=data.moments.map(m=>{const thumbs=thumbnailCandidates(m,{autoLoad:treeThumbAutoLoad(data.source)});return {...m,id:String(m.id),parentId:m.parentId==null?null:String(m.parentId),thumb:thumbs[0]||'',thumbs};});
 state.root=buildHierarchy(moments);
 state.nodes=new Map();
 for(const stack=state.root?[state.root]:[];stack.length;){const n=stack.pop();state.nodes.set(String(n.id),n);stack.push(...n.children);}
 if(!wasDetailOpen)state.expanded.clear();
 state.pick=moment ? String(moment.id) : null;
 $('treeEmpty').hidden=!!state.root;stage.hidden=!state.root;
 for(const id of ['goRoot','goFit','zoomOut','zoomIn','fullscreenBtn'])$(id).disabled=!state.root;
 if(!state.root){state.layout=null;note.textContent=t('tree.statusEmpty');rememberTree();if(wasDetailOpen)parent.postMessage({type:MSG.treeDetail,open:false},location.origin);return;}
 measure();draw();
 // #2237: 첫 그림은 첫 보기 규칙(기억한 보기 → 나무 전체 맞춤).
 // 다시 읽을 때(저장·배경 갱신·미리보기 뒤 전체 문서)는 지금 보기 방식을 그대로 잇는다 — 사용자가 옮긴 보기는 그대로이고,
 // 자료가 같으면 같은 자리라 전체 문서가 와도 튀지 않는다.
 if(firstTreeLoad)startView();
 else if(state.mode==='fit')fitAll(false);
 else if(state.mode==='root')toRoot(false);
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
 paths.sync();
}
scope.observe(new ResizeObserver(() => { if (resizeStage()) rememberTree(); }), stage);
addEventListener('message',e=>{
 if(!isShellMessage(e))return;
 if(e.data.type===MSG.dateStyle){
  const nextDateStyle=e.data.value==='dash'||e.data.value==='long'?e.data.value:'dot';
  try{document.documentElement.setAttribute('data-lt-date-style',nextDateStyle)}catch{}
  // #2648: 같은 표기를 또 받으면 다시 그리지 않는다 — 다시 그리면 카드 DOM이 통째로 바뀌어 초점이 사라진다(뜰 때 셸이 두 번 보낸다).
  if(nextDateStyle===dateStyle)return;
  dateStyle=nextDateStyle;
  const focused=document.activeElement?.classList?.contains('ts-card')?document.activeElement:null;
  if(state.root)draw();
  if(detailMoment)renderDetailText(detailMoment);
  // 값이 실제로 바뀌어 다시 그린 뒤에는 초점이 있던 카드에 초점을 돌려준다.
  if(focused&&state.root)focusMoment(focused.dataset.id);
  return;
 }
 if(e.data.type===MSG.titleDisplay){
  titleDisplay=normalizeTitleDisplay(e.data.value);
  try{localStorage.setItem('lt41.titleDisplay',titleDisplay)}catch{}
  if(state.root)draw();
  if(detailMoment)renderDetailText(detailMoment);
  return;
 }
 // #2237 오른쪽 판의 연결 한마디 저장 결과(책과 같은 MSG.storySaved).
 if(e.data.type===MSG.storySaved){
  const request=whyRequest;
  if(!request||e.data.treeId!==request.treeId||e.data.fromMomentId!==request.fromMomentId||e.data.momentId!==request.momentId)return;
  whyRequest=null;
  if(!e.data.ok){const host=$('treeDetailWhy');const status=host.querySelector('.ts-why-status');if(status)status.textContent=e.data.error||t('tree.panel.whyFailed');const save=host.querySelector('button[type="submit"]');if(save)save.disabled=false;return;}
  setRelation(request.momentId,String(e.data.relation||''));
  return;
 }
 // 회원 상태가 배경에서 바뀐 알림(treesSaved)도 저장 알림(momentsSaved)처럼 이 문서에서 다시 그린다 — 셸이 프레임을 갈지 않는다(#1109).
 if((e.data.type===MSG.momentsSaved||(e.data.type===MSG.treesSaved&&e.data.background))&&data.refresh()){titleSource.textContent=data.title;load();}
},{signal:scope.signal});
load();
globalThis.LT41_viewPainted?.('tree', visible =>
  visible('#treeEmpty') || (visible('.ts-card[data-kind="moment"]') && (detail.hidden || visible('#treeDetail:not([hidden])'))));
perf.firstBuildMs=perf.drawMs;requestAnimationFrame(()=>requestAnimationFrame(()=>{perf.firstPaintMs=performance.now();}));
window.__LT_TREE_VIEW__={state,perf,fitAll,toRoot,paths,timing:{drawMs:LIT_DRAW_MS,totalMs:LIT_TOTAL_MS}};
// 공용 코드가 보기에 부탁하는 일: 이전·다음 순간으로 옮기기(move), 다시 맞추기(layout).
return {
  layout() { if (resizeStage()) rememberTree(); },
  move(direction) { const go = $(direction === 'prev' ? 'treeDetailPrev' : 'treeDetailNext').querySelector('.ts-path-btn')?.dataset.go; if (go) goToMoment(go); }
};
}

// 공용: 트리 화면의 보기를 등록하고(기본은 지금 나무) 고른 보기를 붙인다. 데이터·공용 동작은 runtime.js의 LTDEMO와 셸의 기존 길에서 온다.
const TREE_SCREEN = 'tree';
registerView(TREE_SCREEN, 'tree', () => { let view = null; return { mount(ctx, scope) { view = mountTreeDefault(ctx, scope); }, layout() { view?.layout(); }, move(ctx, direction) { view?.move(direction); }, destroy() { view = null; } }; }, { default: true });
const treeView = createView(TREE_SCREEN);
treeView.mount(frameContext({ screen: TREE_SCREEN, host: document.getElementById('stage'), source: window.LTDEMO, types: MSG, display: { titleDisplay: readTitleDisplay(window.LTDEMO?.prefs || {}) } }));
addEventListener('pagehide', (event) => { if (!event.persisted) treeView.destroy(); });
