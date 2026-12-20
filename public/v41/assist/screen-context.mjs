// #2709 자유 질문에만 쓰는 자료 형식. 공개 확인용 참조와 화면 안의 별칭을 분리한다.
import { TAG_MAX_COUNT, TAG_MAX_LENGTH, parseTag, treeSignals } from '../tags.mjs';
import en from '../i18n/en.mjs';
import ja from '../i18n/ja.mjs';
import es from '../i18n/es.mjs';
import pt from '../i18n/pt.mjs';
import th from '../i18n/th.mjs';
export { treeSignals };

// #2940: 저장되는 꼬리표 머리말은 한국어('노래:')가 데이터 규칙이다. 도우미 문맥에는 화면 언어의 분류 이름으로 넘긴다.
const TAG_KIND_LABEL_KEYS = { artist: 'tag.kindArtist', song: 'tag.kindSong', member: 'tag.kindMember', era: 'tag.kindEra', stage: 'tag.kindStage', emotion: 'tag.kindEmotion' };
export function localizeContextTag(raw, lang = 'ko') {
  const value = String(raw ?? '');
  const dict = lang === 'en' ? en : lang === 'ja' ? ja : lang === 'es' ? es : lang === 'pt' ? pt : lang === 'th' ? th : null;
  if (!dict) return value;
  const parsed = parseTag(value);
  const key = parsed?.kindId ? TAG_KIND_LABEL_KEYS[parsed.kindId] : '';
  const label = key ? dict[key] : '';
  return label ? `${label}:${parsed.value}` : value;
}

const MAX_ITEMS = 30;
const MAX_TITLE = 80;
const MAX_BYTES = 65_536;
const prefixes = { entry: 'e', section: 's', tree: 't', moment: 'm' };
const screens = {
  // #2912: 첫 화면은 메뉴 입구(entry)와 내 트리 목록(tree: 이름·순간 수·공개 여부)을 함께 싣는다.
  home: ['entry', 'tree'], settings: ['section'], shelf: ['tree'], tree: ['tree', 'moment'],
  board: ['moment'], book: ['moment'], map: ['tree', 'section', 'moment'], moment: ['moment'],
  // #2794: 순간 추가·번역 창도 화면이다 — 고른 담을 곳(트리·모아둔 순간)과 번역할 글의 항목만 별칭으로 싣는다.
  quickadd: ['tree', 'moment'], translate: ['tree', 'moment']
};
// 창 안 화면의 보기 구분(=탭 또는 원문이 온 곳). 정해 둔 값만 보낸다.
const views = {
  quickadd: new Set(['easy', 'find', 'detailed']),
  translate: new Set(['moment_title', 'tree_title', 'comment'])
};
// #2810: 책은 지금 펼침면이 전체 순간 중 어느 자리인지 '첫-끝/전체'로 싣는다(예: 1-2/5, 한 장은 1/5).
// #2831: 보드도 지금 보이는 카드 자리를 같은 꼴로 싣는다(화면 밖 카드는 빼되 전체 수는 total).
const BOOK_VIEW = /^[1-9]\d{0,3}(?:-[1-9]\d{0,3})?\/[1-9]\d{0,3}$/;
const isBookView = value => typeof value === 'string' && BOOK_VIEW.test(value);
function viewFitsTotal(value, total) {
  if (!isBookView(value) || !Number.isSafeInteger(total) || total <= 0) return false;
  const [range, denominator] = value.split('/');
  const [first, last = first] = range.split('-').map(Number);
  return Number(denominator) === total && first <= last && last <= total;
}
const filters = new Set(['popular', 'newest', 'public', 'follow', 'portrait', 'landscape', 'all']);
export const menuLabels = {
  entry: {
    moments: 'header.homeMoments', community: 'header.homeBrowse', trees: 'header.homeShelf',
    start: 'header.homeFirstMoment', guide: 'header.homeGuide', new: 'home.firstMomentAdd', example: 'home.exampleBrowse'
  },
  section: { account: 'settings.tabAccount', profile: 'settings.tabProfile', records: 'settings.tabRecords', screen: 'settings.tabScreen' }
};

export function allowedTypes(screen, view) {
  if (typeof screen !== 'string') return null;
  if (screen === 'explore') {
    if (view === 'moments') return ['moment'];
    return ['trees.tree', 'trees.shelf', 'trees.board', 'trees.map'].includes(view) ? ['tree'] : null;
  }
  return Object.hasOwn(screens, screen) ? screens[screen] : null;
}

// 일부만 가리면 주소 뒷부분·계정명이 남을 수 있어 이런 값은 자르기 전에 통째로 뺀다.
export function safeText(value) {
  if (typeof value !== 'string') return '';
  const text = value.replace(/[\u0000-\u001f\u007f\u200b-\u200f\ufeff]/gu, ' ').trim();
  const probe = text.normalize('NFKC').replace(/\s+/gu, ' ');
  if (/@|:\/\/|\/\/|(?:https?|mailto|tel|data|file):|(?:^|[\s#])\/?(?:t|share|visit)\/|(?:[\p{L}\d-]+\.)+[a-z]{2,}\b|\b(?:\d{1,3}\.){3}\d{1,3}\b/iu.test(probe)) return '';
  if (/(?:계정|이메일|아이디|email|account)\s*[:=]|\b\d{2,3}[- ]\d{3,4}[- ]\d{4}\b/iu.test(probe)) return '';
  return text;
}

export const privateCard = card => card.private === true || card.visibility === 'private' || card.public === false || card.isPublic === false;

// #2932: 첫 화면 추천·제안 질문 판별(도구만 고르지 않고 글로 추천을 쓰게 하는 데 쓴다).
const HOME_SCREENS = new Set(['home.html', 'src064-orbit.html']);
export function isHomeScreen(current) {
  return HOME_SCREENS.has(String(current || ''));
}
export function isRecommendationQuestion(text) {
  const q = String(text || '').normalize('NFKC').trim();
  if (!q) return false;
  if (/(?:추천|제안)\s*(?:해|좀|받|있|부탁|가능|해\s*줘|해\s*주세요|해줄래|할래)/u.test(q)) return true;
  if (/(?:무엇|뭘|뭐|어떤\s*(?:거|것|걸|무대|영상)?)\s*(?:을|를|가|나)?\s*(?:담|추가|올리|넣|기록)\s*(?:으면|을까|면|까)/u.test(q)) return true;
  if (/(?:담으면|추가하면|올리면|기록하면)\s*(?:좋을|뭐가|뭘|뭐|어떤)/u.test(q)) return true;
  if (/^(?:오늘|요즘|다음|이번에?|지금)\s*(?:뭐|무엇|뭘)\s*(?:담|추가|올리|기록)/u.test(q)) return true;
  if (/\b(?:recommend|suggest(?:ion)?s?)\b/i.test(q)) return true;
  if (/\bwhat\s+(?:should|can|could|do)\s+(?:i|we)\s+(?:add|save|post|upload|record)\b/i.test(q)) return true;
  if (/\b(?:any|got|give\s+me)\s+(?:ideas?|suggestions?|recommendations?)\b/i.test(q)) return true;
  return false;
}

function homeRecommendation(treeCards, lang = 'ko') {
  const artists = [], tags = [], recent = [];
  const add = (list, value) => {
    if (typeof value === 'string' && value && !list.includes(value)) list.push(value);
  };
  for (const card of treeCards) {
    const signals = card?.signals;
    if (!signals || typeof signals !== 'object') continue;
    for (const artist of Array.isArray(signals.artists) ? signals.artists : []) add(artists, artist);
    for (const tag of Array.isArray(signals.tags) ? signals.tags : []) add(tags, localizeContextTag(tag, lang));
    for (const item of Array.isArray(signals.recent) ? signals.recent : []) {
      const row = item && typeof item === 'object' && Array.isArray(item.tags)
        ? { ...item, tags: item.tags.map(tag => localizeContextTag(tag, lang)) } : item;
      if (row && typeof row === 'object' && !recent.some(old => JSON.stringify(old) === JSON.stringify(row))) recent.push(row);
    }
  }
  return { artists: artists.slice(0, 5), tags: tags.slice(0, 8), recent: recent.slice(0, 3) };
}

// #2902: 트리 화면 순간 제목은 제목 안의 @무대이름·사이트 이름을 살리되 실제 주소·이메일·전화번호·계정 표기만 거른다.
// (safeText를 그대로 쓰면 '@인기가요'나 'youtube.com에서 간직한 순간' 제목이 통째로 빠져 순간 수가 달라졌다.)
export function safeMomentTitle(value) {
  if (typeof value !== 'string') return '';
  const text = value.replace(/[\u0000-\u001f\u007f\u200b-\u200f\ufeff]/gu, ' ').trim();
  const probe = text.normalize('NFKC').replace(/\s+/gu, ' ');
  if (/:\/\/|(?:https?|mailto|tel|data|file):|(?:^|[\s#])\/?(?:t|share|visit)\/|(?:[\p{L}\d-]+\.)+[a-z]{2,}\/\S*|\b(?:\d{1,3}\.){3}\d{1,3}\b/iu.test(probe)) return '';
  if (/[\p{L}\d._%+-]+@[\p{L}\d-]+\.[a-z]{2,}\b/iu.test(probe)) return '';
  if (/(?:계정|이메일|아이디|email|account)\s*[:=]|\b\d{2,3}[- ]\d{3,4}[- ]\d{4}\b/iu.test(probe)) return '';
  return text;
}
export const mapGroup = value => typeof value === 'string' && /^[ct](?:0|[1-9]\d*)$/.test(value);

const HOME_TREE_ID = /^[A-Za-z0-9_-]{1,80}$/;
const SHARE_ID = /^[\w-]{20,64}$/;
function reference(card, shares, screen) {
  const { type, code, treeId, momentId } = card;
  if (type === 'entry' || (type === 'section' && screen !== 'map')) return Object.hasOwn(menuLabels[type], code) ? { type, code } : null;
  // #2912: 첫 화면의 내 트리 목록은 내 작업공간의 treeId로 가리킨다. 공개 트리면 공개 목록의 shareId를 함께 둔다.
  if (screen === 'home' && type === 'tree') {
    if (typeof treeId !== 'string' || !HOME_TREE_ID.test(treeId)) return null;
    const mapped = shares instanceof Map ? shares.get(treeId) : undefined;
    const shareId = mapped !== undefined ? mapped : card.shareId;
    return typeof shareId === 'string' && SHARE_ID.test(shareId)
      ? { type, treeId, shareId } : { type, treeId };
  }
  const shareId = treeId ? shares?.get(treeId) : card.shareId;
  if (typeof shareId !== 'string' || !SHARE_ID.test(shareId)) return null;
  if (type === 'section') return mapGroup(card.group) ? { type, shareId, group: card.group } : null;
  if (type === 'tree') return { type, shareId };
  return typeof momentId === 'string' && /^[\w-]{1,128}$/.test(momentId) ? { type, shareId, momentId } : null;
}

function summary(card, id, title, context, published = false, lang = 'ko') {
  const clip = (text, limit) => {
    const chars = Array.from(text);
    if (chars.length > limit) context.truncated = true;
    return chars.slice(0, limit).join('');
  };
  const item = { type: card.type, id, title: clip(title, MAX_TITLE), tags: [] };
  if ((card.type === 'tree' || (context.screen === 'map' && card.type === 'section')) &&
      Number.isSafeInteger(card.count) && card.count >= 0) item.count = card.count;
  // #2912: 첫 화면 내 트리 목록은 공개 여부를 정확히 싣는다(공개=true, 공개 아님=false).
  if (context.screen === 'home' && card.type === 'tree') item.public = published === true;
  if (['entry', 'section'].includes(card.type) || context.screen === 'map') return item;
  const tags = new Set();
  for (const raw of Array.isArray(card.tags) ? card.tags : []) {
    const tag = safeText(localizeContextTag(raw, lang));
    if (tag) tags.add(clip(tag, TAG_MAX_LENGTH));
  }
  if (tags.size > TAG_MAX_COUNT) context.truncated = true;
  item.tags = [...tags].slice(0, TAG_MAX_COUNT);
  return item;
}

// 카드 순서는 화면이 정한다. 나머지 후보는 서버에서 total을 재기 위한 참조만 보낸다.
export function buildScreen(shot, shares, locale = 'ko') {
  if (!shot || shot.loading || shot.failed || !Array.isArray(shot.cards)) return {};
  const { screen, view } = shot;
  const types = allowedTypes(screen, view);
  if (!types) return {};
  const lang = ['en', 'ja', 'es', 'pt', 'th'].includes(locale) ? locale : 'ko';
  const context = { screen, filters: [], items: [], total: 0, truncated: false };
  if (screen === 'explore') context.view = view;
  else if (views[screen]) { if (typeof view === 'string' && views[screen].has(view)) context.view = view; }
  if (Array.isArray(shot.filters)) context.filters = [...new Set(shot.filters.filter(f => filters.has(f)))];
  const permitted = shot.needsShares ? new Set(shares?.values()) : null;
  const refs = [], seen = new Set();
  const counts = { entry: 0, section: 0, tree: 0, moment: 0 };
  const homeTrees = [];
  let homeEntryCount = 0;
  for (const card of shot.cards) {
    if (!types.includes(card?.type) || card.visible === false || privateCard(card)) continue;
    const ref = reference(card, shares, screen);
    const title = screen === 'tree' && card.type === 'moment' ? safeMomentTitle(card.title) : safeText(card.title);
    if (!ref || !title || (permitted && !permitted.has(ref.shareId))) continue;
    const key = JSON.stringify(ref);
    if (seen.has(key)) continue;
    seen.add(key);
    const id = prefixes[card.type] + ++counts[card.type];
    refs.push({ id, ...ref });
    const published = screen === 'home' && card.type === 'tree' &&
      (card.published === true || (shares instanceof Map && typeof card.treeId === 'string' && shares.has(card.treeId)));
    if (screen === 'home') {
      if (card.type === 'entry') homeEntryCount += 1;
      if (card.type === 'tree') homeTrees.push({ card, published });
    }
    if (card.selected && !context.selected_id) context.selected_id = id;
    if (context.items.length === MAX_ITEMS) {
      context.truncated = true;
      if (context.selected_id !== id) continue;
      context.items.pop();
    }
    context.items.push(summary(card, id, title, context, published, lang));
    if (screen === 'moment' || screen === 'settings') break;
  }
  // #2810·#2831: 책·보드는 보이는 카드만 items로 보내되, 화면 전체 순간 수를 total로 따로 싣는다(자르기 전 값).
  // 공개 참조가 하나도 없으면(비공개 트리 등) 전체 수를 주장하지 않는다.
  const declaredTotal = refs.length && Number.isSafeInteger(shot.total) && shot.total >= refs.length ? Math.min(shot.total, 1_000_000) : refs.length;
  context.total = declaredTotal;
  if (context.total > context.items.length) context.truncated = true;
  if (screen === 'home') {
    // #2932: 합계를 문맥에 직접 싣는다. total은 메뉴 입구(entry)와 트리 항목을 합친 수라 트리 수로 쓰지 않는다.
    const treeCount = homeTrees.length;
    const momentCount = homeTrees.reduce((sum, { card }) => sum + (Number.isSafeInteger(card.count) && card.count >= 0 ? card.count : 0), 0);
    const publicTreeCount = homeTrees.filter(({ published }) => published).length;
    const publicTrees = homeTrees.filter(({ published }) => published).map(({ card }) => ({ ...card, published: true }));
    context.totalScope = 'entry_and_tree_items';
    context.entryCount = homeEntryCount;
    context.treeCount = treeCount;
    context.momentCount = momentCount;
    context.publicTreeCount = publicTreeCount;
    context.totals = { treeCount, momentCount, publicTreeCount };
    context.recommendation = homeRecommendation(publicTrees, lang);
  }
  if ((screen === 'book' || screen === 'board') && viewFitsTotal(view, context.total)) context.view = view;
  const wire = { screen_context: context, screen_refs: refs };
  // #2794: 창 안 화면이 직접 적은 글(순간 추가: 주소·제목·시작·길이·이어짐 / 번역: 원문)은 서버가 다시 검사해 item으로 보낸다.
  if (shot.item && typeof shot.item.text === 'string' && shot.item.text.trim()) {
    wire.item = { type: screen, id: context.selected_id || screen, title: String(shot.item.title || '').slice(0, MAX_TITLE), text: shot.item.text.slice(0, 2000) };
  }
  return wire;
}

// 두 구간 모두 직렬화가 끝난 요청 전체로 잰다. 서버에서는 등급을 붙인 뒤 부른다.
export function fitAsk(body) {
  const fits = () => new TextEncoder().encode(JSON.stringify(body)).length <= MAX_BYTES;
  const ctx = body.screen_context;
  if (fits()) return body;
  if (!ctx) return null;
  for (let i = ctx.items.length - 1; i >= 0; i--) {
    if (ctx.items[i].id === ctx.selected_id) continue;
    ctx.items.splice(i, 1);
    ctx.truncated = true;
    if (ctx.items.length && fits()) return body;
  }
  delete body.screen_context;
  delete body.screen_refs;
  delete body.history_proof;
  delete body.item;
  body.history = [];
  return fits() ? body : null;
}
