// #2504 사람 페이지 1단계 — 시안 3안(?variant=a|b|c, ?theme=night|garden). 대표가 고른다.
// 시험용 가짜 사람 하나만 그린다: 서버를 부르지 않고, 실제 메뉴·링크 어디에도 붙어 있지 않다.
// 카드·단추는 어디로도 가지 않는다(주소 # 그대로). 색·모서리는 identity.css 토큰만 쓴다.
import {PREVIEW_PERSON, PREVIEW_TREES, PREVIEW_MOMENTS, dayLabel} from './person-preview-data.mjs';

export const VARIANTS = Object.freeze({
  a: {label: 'A 유튜브형', note: '채널 머리 + 트리·순간 탭 + 가로 카드 목록'},
  b: {label: 'B 인스타·틱톡형', note: '작은 프로필 + 트리 고르기 칩 + 정사각 썸네일 격자'},
  c: {label: 'C 섞은 형', note: '위는 트리 카드 줄, 아래는 최근 순간 격자'}
});
const THEMES = Object.freeze({night: '밤', garden: '정원'});

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};

export function readChoice(search = globalThis.location?.search || '') {
  const params = new URLSearchParams(search);
  const variant = Object.hasOwn(VARIANTS, params.get('variant')) ? params.get('variant') : 'a';
  const theme = Object.hasOwn(THEMES, params.get('theme')) ? params.get('theme') : 'night';
  return {variant, theme};
}

const hrefFor = (variant, theme) => '?variant=' + variant + '&theme=' + theme;

// 시안 안의 카드·단추는 눌러도 어디로 가지 않는다.
function inert(root) {
  root.addEventListener('click', event => {
    const link = event.target.closest?.('a[data-pv-link]');
    if (link) event.preventDefault();
  });
}

function pickerBar(choice) {
  const bar = el('nav', 'pv-bar');
  bar.setAttribute('aria-label', '시안 고르기');
  const title = el('p', 'pv-bar-title');
  title.append(el('strong', '', '사람 페이지 시안'), el('span', '', ' · 시험용 가짜 사람'), el('span', 'pv-bar-extra', ' · #2504 · 어디에도 연결되지 않아요'));
  const variants = el('div', 'pv-bar-group pv-bar-variants');
  for (const [key, info] of Object.entries(VARIANTS)) {
    const link = el('a', 'pv-bar-link', info.label);
    link.href = hrefFor(key, choice.theme);
    if (key === choice.variant) link.setAttribute('aria-current', 'page');
    variants.append(link);
  }
  const themes = el('div', 'pv-bar-group pv-bar-themes');
  for (const [key, label] of Object.entries(THEMES)) {
    const link = el('a', 'pv-bar-link', label);
    link.href = hrefFor(choice.variant, key);
    if (key === choice.theme) link.setAttribute('aria-current', 'page');
    themes.append(link);
  }
  bar.append(title, variants, themes);
  return bar;
}

function actions(kind) {
  const box = el('div', 'pv-actions');
  const follow = el('button', 'pv-btn pv-btn-secondary', '팔로우');
  follow.type = 'button';
  const visit = el('a', 'pv-btn pv-btn-primary', '방문하기');
  visit.href = '#preview-visit';
  visit.dataset.pvLink = '';
  if (kind === 'b') {
    box.append(visit, follow);
  } else {
    const copy = el('button', 'pv-btn pv-btn-secondary', '주소 복사');
    copy.type = 'button';
    box.append(follow, copy, visit);
  }
  return box;
}


function head(kind) {
  const person = PREVIEW_PERSON;
  const header = el('header', 'pv-head pv-head-' + kind);
  const avatar = el('span', 'pv-avatar', person.handle.slice(0, 1));
  avatar.setAttribute('aria-hidden', 'true');
  const names = el('div', 'pv-names');
  const title = el('h1', 'pv-handle', '@' + person.handle);
  const intro = el('p', 'pv-intro', person.intro);
  names.append(title);
  if (kind === 'b') {
    const counts = el('ul', 'pv-counts');
    for (const [value, label] of [[person.treeCount, '트리'], [person.momentCount, '순간'], [dayLabel(person.lastMomentDate), '마지막 순간']]) {
      const item = el('li', 'pv-count');
      item.append(el('strong', '', String(value)), el('span', '', label));
      counts.append(item);
    }
    names.append(counts);
  } else {
    const summary = el('p', 'pv-summary');
    [`공개 트리 ${person.treeCount}개`, `순간 ${person.momentCount}개`, `마지막 순간 ${dayLabel(person.lastMomentDate)}`].forEach((text, index) => {
      if (index) summary.append(' · ');
      summary.append(el('span', 'pv-fact', text));
    });
    names.append(summary);
  }
  names.append(intro);
  header.append(avatar, names, actions(kind));
  return header;
}

function thumb(url, className) {
  const frame = el('span', className);
  frame.setAttribute('aria-hidden', 'true');
  const img = el('img');
  img.alt = '';
  img.loading = 'lazy';
  img.decoding = 'async';
  img.src = url;
  frame.append(img);
  return frame;
}

function treeDot(number) {
  const dot = el('span', 'pv-dot');
  dot.dataset.tree = String(number);
  dot.setAttribute('aria-hidden', 'true');
  return dot;
}

function treeMeta(tree) {
  return tree.subject + ' · 순간 ' + tree.momentCount + '개 · 마지막 ' + dayLabel(tree.lastDate);
}

// A: 가로 카드(왼쪽 그림, 오른쪽 글자)
function treeRow(tree) {
  const item = el('li', 'pv-hcard');
  const link = el('a', 'pv-hcard-link');
  link.href = '#preview-tree';
  link.dataset.pvLink = '';
  const art = thumb(tree.cover.thumbnailUrl, 'pv-hthumb pv-hthumb-tree');
  art.append(el('span', 'pv-badge', '순간 ' + tree.momentCount));
  const body = el('span', 'pv-hbody');
  body.append(el('span', 'pv-hcard-title', tree.title), el('span', 'pv-hcard-meta', treeMeta(tree)), el('span', 'pv-hcard-sub', '최근 순간 · ' + tree.latestTitle));
  link.append(art, body);
  item.append(link);
  return item;
}

function momentRow(moment) {
  const item = el('li', 'pv-hcard');
  const link = el('a', 'pv-hcard-link');
  link.href = '#preview-moment';
  link.dataset.pvLink = '';
  const art = thumb(moment.thumbnail, 'pv-hthumb');
  if (moment.vertical) art.append(el('span', 'pv-badge', '세로'));
  const body = el('span', 'pv-hbody');
  const meta = el('span', 'pv-hcard-meta');
  meta.append(treeDot(moment.treeNumber), el('span', 'pv-meta-text', moment.treeTitle + ' · ' + dayLabel(moment.date)));
  body.append(el('span', 'pv-hcard-title', moment.title), meta);
  link.append(art, body);
  item.append(link);
  return item;
}

function variantA() {
  const root = el('div', 'pv-a');
  root.append(head('a'));
  const tabs = el('div', 'pv-tabs');
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', '트리와 순간');
  const defs = [
    {id: 'trees', label: '트리', count: PREVIEW_TREES.length, rows: PREVIEW_TREES.map(treeRow), className: 'pv-hlist pv-hlist-trees'},
    {id: 'moments', label: '순간', count: PREVIEW_MOMENTS.length, rows: PREVIEW_MOMENTS.map(momentRow), className: 'pv-hlist pv-hlist-moments'}
  ];
  const panels = new Map(), buttons = new Map();
  const select = id => {
    for (const [key, button] of buttons) {
      const on = key === id;
      button.setAttribute('aria-selected', String(on));
      button.tabIndex = on ? 0 : -1;
      panels.get(key).hidden = !on;
    }
  };
  for (const def of defs) {
    const button = el('button', 'pv-tab');
    button.type = 'button';
    button.id = 'pv-tab-' + def.id;
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-controls', 'pv-panel-' + def.id);
    button.append(el('span', '', def.label), el('span', 'pv-tab-count', String(def.count)));
    button.onclick = () => select(def.id);
    button.onkeydown = event => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      const next = defs[(defs.findIndex(item => item.id === def.id) + (event.key === 'ArrowRight' ? 1 : defs.length - 1)) % defs.length];
      select(next.id);
      buttons.get(next.id).focus();
    };
    buttons.set(def.id, button);
    tabs.append(button);
    const panel = el('div', 'pv-panel');
    panel.id = 'pv-panel-' + def.id;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', button.id);
    const list = el('ul', def.className);
    list.append(...def.rows);
    panel.append(list);
    panels.set(def.id, panel);
  }
  root.append(tabs, ...panels.values());
  select(new URLSearchParams(location.search).get('tab') === 'moments' ? 'moments' : 'trees');
  return root;
}

// B: 정사각 썸네일 격자 + 트리 고르기 칩
function tile(moment) {
  const item = el('li', 'pv-tile-item');
  item.dataset.tree = String(moment.treeNumber);
  const link = el('a', 'pv-tile');
  link.href = '#preview-moment';
  link.dataset.pvLink = '';
  link.title = moment.title + ' · ' + moment.treeTitle;
  link.setAttribute('aria-label', moment.title + ', ' + moment.treeTitle + ', ' + dayLabel(moment.date));
  link.append(thumb(moment.thumbnail, 'pv-tile-art'), treeDot(moment.treeNumber));
  if (moment.vertical) link.append(el('span', 'pv-badge pv-badge-corner', '세로'));
  item.append(link);
  return item;
}

function variantB() {
  const root = el('div', 'pv-b');
  root.append(head('b'));
  const chips = el('div', 'pv-chips');
  chips.setAttribute('role', 'group');
  chips.setAttribute('aria-label', '트리 고르기');
  const grid = el('ul', 'pv-tiles');
  grid.append(...PREVIEW_MOMENTS.map(tile));
  const defs = [{id: '', label: '전체', count: PREVIEW_MOMENTS.length}, ...PREVIEW_TREES.map(tree => ({id: String(tree.treeNumber), label: tree.title, count: tree.momentCount}))];
  const buttons = [];
  const choose = id => {
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.chip === id));
    for (const item of grid.children) item.hidden = id !== '' && item.dataset.tree !== id;
  };
  for (const def of defs) {
    const chip = el('button', 'pv-chip');
    chip.type = 'button';
    chip.dataset.chip = def.id;
    const face = el('span', 'pv-chip-face');
    if (def.id) face.append(treeDot(Number(def.id)));
    face.append(el('span', '', def.label), el('span', 'pv-chip-count', String(def.count)));
    chip.append(face);
    chip.onclick = () => choose(def.id);
    buttons.push(chip);
    chips.append(chip);
  }
  root.append(chips, grid);
  choose('');
  return root;
}

// C: 트리 카드 가로 줄 + 최근 순간 격자
function treeCard(tree) {
  const item = el('li', 'pv-vcard');
  const link = el('a', 'pv-vcard-link');
  link.href = '#preview-tree';
  link.dataset.pvLink = '';
  const art = thumb(tree.cover.thumbnailUrl, 'pv-vthumb');
  art.append(el('span', 'pv-badge', '순간 ' + tree.momentCount));
  link.append(art, el('span', 'pv-vcard-title', tree.title), el('span', 'pv-vcard-meta', tree.subject + ' · 마지막 ' + dayLabel(tree.lastDate)));
  item.append(link);
  return item;
}

function momentCard(moment) {
  const item = el('li', 'pv-vcard');
  const link = el('a', 'pv-vcard-link');
  link.href = '#preview-moment';
  link.dataset.pvLink = '';
  const art = thumb(moment.thumbnail, 'pv-vthumb');
  if (moment.vertical) art.append(el('span', 'pv-badge', '세로'));
  const meta = el('span', 'pv-vcard-meta');
  meta.append(treeDot(moment.treeNumber), el('span', 'pv-meta-text', moment.treeTitle + ' · ' + dayLabel(moment.date)));
  link.append(art, el('span', 'pv-vcard-title', moment.title), meta);
  item.append(link);
  return item;
}

function variantC() {
  const root = el('div', 'pv-c');
  root.append(head('c'));
  const treeSection = el('section', 'pv-section');
  treeSection.setAttribute('aria-labelledby', 'pv-c-trees');
  const treeTitle = el('h2', 'pv-section-title', '공개 트리');
  treeTitle.id = 'pv-c-trees';
  treeTitle.append(el('span', 'pv-section-count', String(PREVIEW_TREES.length)));
  const treeList = el('ul', 'pv-vrow');
  treeList.setAttribute('aria-label', '공개 트리, 휴대폰에서는 옆으로 밀어 보세요');
  treeList.append(...PREVIEW_TREES.map(treeCard));
  treeSection.append(treeTitle, treeList);
  const momentSection = el('section', 'pv-section');
  momentSection.setAttribute('aria-labelledby', 'pv-c-moments');
  const momentTitle = el('h2', 'pv-section-title', '최근 순간');
  momentTitle.id = 'pv-c-moments';
  const momentList = el('ul', 'pv-vgrid');
  momentList.append(...PREVIEW_MOMENTS.slice(0, 12).map(momentCard));
  const more = el('button', 'pv-btn pv-btn-secondary pv-more', '순간 모두 보기 ' + PREVIEW_MOMENTS.length);
  more.type = 'button';
  momentSection.append(momentTitle, momentList, more);
  root.append(treeSection, momentSection);
  return root;
}

export function mountPreview(host = document.getElementById('pv-root')) {
  const choice = readChoice();
  const root = document.documentElement;
  if (choice.theme === 'garden') root.setAttribute('data-lt-theme', 'garden');
  else root.removeAttribute('data-lt-theme');
  document.title = '사람 페이지 시안 ' + VARIANTS[choice.variant].label + ' · 러브트리 (#2504)';
  host.dataset.variant = choice.variant;
  const page = el('main', 'pv-main');
  page.append({a: variantA, b: variantB, c: variantC}[choice.variant]());
  host.replaceChildren(pickerBar(choice), page);
  inert(host);
  host.dataset.ready = '1';
  return choice;
}

if (typeof document !== 'undefined' && document.getElementById('pv-root')) mountPreview();
