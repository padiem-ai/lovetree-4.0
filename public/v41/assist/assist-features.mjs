// #2501: 도우미 기능 한 개 = 제안 단추 + 요청 함수(B14 mode) + 카드 그리기(A2UI) + 저장 동작.
// 새 기능(#2520 import_sort·#2521 트리 점검·#2530 번역 언어·ask)은 registerFeature 한 번으로 붙인다 — 판·작은 대화창·엔진은 건드리지 않는다.
import { A2UI_VERSION, BASIC_CATALOG_ID } from './a2ui-model.mjs';
import { findVideosBySpeech } from '../ai-assist.mjs';
import { normalizeTags, parseTag } from '../tags.mjs';
import { chipText } from '../tag-model.mjs';
import { TREE_BLURB_LIMITS } from '../domain.mjs';
import { VIDEO_ID_RE } from '../youtube-id.mjs';
import { formatVideoDuration } from '../youtube-search.mjs';

export const ASSIST_WAIT_MS = 70_000; // 창구 예산 60초 + 여유. 이 안에 못 받으면 timeout 안내 한 줄.
export const BLURB_FIELD = Object.freeze({ tree_intro: 'intro', book_opening: 'bookOpening', share_line: 'shareLine' });
export const BLURB_ORDER = Object.freeze(['tree_intro', 'book_opening', 'share_line']);
// #2985: 정리 제안 카드의 태그 칩은 저장 원문('가수:BLACKPINK') 대신 화면 언어 이름표(Artist · BLACKPINK)로 보인다.
export function tidyTagLabel(raw) {
  const parsed = parseTag(raw);
  return parsed ? chipText(parsed) : String(raw ?? '');
}

const SCREEN_OF = Object.freeze({
  'track61-tree.html': 'tree', 'track58-pinboard.html': 'board', 'track59-sketchbook.html': 'book',
  'track56-network.html': 'map', 'track32-bookshelf.html': 'shelf', 'src064-orbit.html': 'home'
});
export const screenOf = (file) => SCREEN_OF[file] || 'other';

/** 요청 한 번. 서버 답을 화면이 다루는 status 한 낱말로 줄인다. */
export async function postLane(path, treeId, { signal, locale, fetchImpl = (...args) => fetch(...args) } = {}) {
  let response;
  try {
    response = await fetchImpl(path, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ tree_id: treeId, ...(locale ? { locale } : {}) }), signal });
  } catch {
    // abort(이유)로 끊으면 fetch는 그 이유를 그대로 던진다 — 이름이 아니라 신호를 본다.
    return { status: signal?.aborted ? (signal.reason === 'timeout' ? 'timeout' : 'cancelled') : 'failed' };
  }
  let json = null;
  try { json = await response.json(); } catch { json = null; }
  if (response.ok && json && ['ok', 'partial', 'nothing', 'limited', 'unavailable'].includes(json.status)) return { status: json.status, data: json };
  const code = json?.error?.code || '';
  if (response.status === 401) return { status: 'login' };
  if (response.status === 503 && (code === 'assist_off' || code === 'review_off')) return { status: 'off' };
  if (response.status === 400 || response.status === 404) return { status: 'invalid' };
  if (response.status === 504) return { status: 'timeout' };
  return { status: 'failed' };
}

const surfaceId = (prefix, serial) => prefix + '_' + serial;
const comp = (id, component, props = {}) => ({ id, component, ...props });
const when = (cond, list) => (cond ? list : []);
const orAll = (items) => (items.length === 1 ? items[0] : { '@call': 'or', args: { values: items } });

/** 카드 공통 아래줄: 취소 · 한 번에 저장(체크한 것이 하나도 없으면 꺼진다). keys: 저장 때 화면으로 돌려받을 모델 칸. */
function footer(t, selection, keys, { saveLabelKey = 'assist.card.saveAll', checks = [] } = {}) {
  return [
    comp('cancel_label', 'Text', { text: t('assist.card.cancel') }),
    comp('cancel', 'Button', { child: 'cancel_label', variant: 'borderless', action: { event: { name: 'cancel' } } }),
    comp('save_label', 'Text', { text: t(saveLabelKey) }),
    comp('save', 'Button', {
      child: 'save_label', variant: 'primary', action: { event: { name: 'save', context: Object.fromEntries(keys.map((key) => [key, { '@path': '/' + key }])) } },
      '@checks': [{ condition: selection, message: t('assist.card.nothingChecked') }, ...checks]
    }),
    comp('actions', 'Row', { children: ['cancel', 'save'], justify: 'end', align: 'center' })
  ];
}

const create = (id, components, dataModel) => [{ version: A2UI_VERSION, createSurface: { surfaceId: id, catalogId: BASIC_CATALOG_ID, components, dataModel } }];

export function createTidyFeature({ t }) {
  return {
    id: 'tree_tidy',
    order: 10,
    label: () => t('assist.suggest.tidy'),
    userText: () => t('assist.suggest.tidy'),
    relevance: (screen) => (['tree', 'board', 'shelf', 'map'].includes(screen) ? 2 : screen === 'book' ? 1 : 0),
    available: (ctx) => (!ctx.treeId ? { ok: false, reason: t('assist.reason.noTree') } : !ctx.owned || !ctx.writable ? { ok: false, reason: t('assist.reason.readonly') } : { ok: true }),
    request: (ctx, io) => postLane('/api/ai-assist/tree-tidy', ctx.treeId, io),
    /** 서버 제안 → 카드(A2UI 메시지) + 저장 때 되짚을 payload. 쓸 수 있는 제안이 없으면 null. */
    card(outcome, ctx, serial) {
      const proposals = (outcome.data?.proposals || []).filter((p) => ctx.momentOf(ctx.treeId, p.moment_id)).map((p) => {
        const moment = ctx.momentOf(ctx.treeId, p.moment_id);
        const existing = Array.isArray(moment.keywords) ? moment.keywords : [];
        return { momentId: p.moment_id, title: moment.title || t('assist.untitled'), tags: p.tags.filter((tag) => !existing.includes(tag)) };
      }).filter((p) => p.tags.length);
      if (!proposals.length) return null;
      const id = surfaceId('tidy', serial);
      const components = [
        comp('head', 'Text', { text: t('assist.tidy.head', { count: proposals.length }) }),
        comp('saveNote', 'Text', { variant: 'caption', text: t('assist.tidy.saveNote') }),
        ...when(outcome.data?.remaining > 0, [comp('rest', 'Text', { variant: 'caption', text: t('assist.tidy.rest', { count: outcome.data.remaining }) })]),
        ...proposals.flatMap((p, i) => [
          comp('pick_' + i, 'ChoicePicker', { label: p.title, variant: 'multipleSelection', displayStyle: 'chips', options: p.tags.map((tag) => ({ label: tidyTagLabel(tag), value: tag })), value: { '@path': '/picked/' + i } }),
          comp('card_' + i, 'Card', { child: 'pick_' + i })
        ]),
        comp('list', 'Column', { children: ['head', 'saveNote', ...(outcome.data?.remaining > 0 ? ['rest'] : []), ...proposals.map((_, i) => 'card_' + i), 'actions'] }),
        ...footer(t, orAll(proposals.map((_, i) => ({ '@call': 'required', args: { value: { '@path': '/picked/' + i } } }))), ['picked']),
        comp('root', 'Card', { child: 'list' })
      ];
      return { surfaceId: id, messages: create(id, components, { picked: proposals.map((p) => [...p.tags]) }), payload: { treeId: ctx.treeId, proposals } };
    },
    /** 한 번에 저장: 체크한 태그만, 이미 있던 태그에 더해서 한 번에 저장한다. */
    async apply(context, { payload, ctx }) {
      const picked = Array.isArray(context?.picked) ? context.picked : [];
      const moments = [];
      payload.proposals.forEach((p, i) => {
        const chosen = (Array.isArray(picked[i]) ? picked[i] : []).filter((tag) => p.tags.includes(tag));
        if (!chosen.length) return;
        const current = ctx.momentOf(payload.treeId, p.momentId);
        if (!current) return;
        const merged = normalizeTags([...(Array.isArray(current.keywords) ? current.keywords : []), ...chosen]).tags;
        moments.push({ id: p.momentId, keywords: merged });
      });
      if (!moments.length) return { ok: false, error: 'empty' };
      const saved = ctx.saveTags({ treeId: payload.treeId, moments });
      return saved.ok ? { ok: true, count: moments.length } : { ok: false, error: saved.error || 'failed' };
    },
    savedText: (result) => t('assist.tidy.saved', { count: result.count })
  };
}

export function createIntroFeature({ t }) {
  return {
    id: 'intro',
    order: 20,
    label: () => t('assist.suggest.intro'),
    userText: () => t('assist.suggest.intro'),
    relevance: (screen) => (screen === 'book' ? 3 : screen === 'tree' ? 1 : 0),
    available: (ctx) => (!ctx.treeId ? { ok: false, reason: t('assist.reason.noTree') } : !ctx.owned || !ctx.writable ? { ok: false, reason: t('assist.reason.readonly') } : { ok: true }),
    request: (ctx, io) => postLane('/api/ai-assist/intro', ctx.treeId, io),
    card(outcome, ctx, serial) {
      const proposals = (outcome.data?.proposals || []).filter((p) => BLURB_FIELD[p.kind]).sort((a, b) => BLURB_ORDER.indexOf(a.kind) - BLURB_ORDER.indexOf(b.kind));
      if (!proposals.length) return null;
      const tree = ctx.treeOf(ctx.treeId) || {};
      const id = surfaceId('intro', serial);
      const rows = proposals.flatMap((p, i) => {
        const field = BLURB_FIELD[p.kind];
        const limit = TREE_BLURB_LIMITS[field];
        const replaces = !!tree[field];
        return [
          comp('use_' + i, 'CheckBox', { label: t('assist.intro.kind.' + p.kind) + (replaces ? ' · ' + t('assist.intro.replace') : ''), value: { '@path': '/use/' + i } }),
          comp('text_' + i, 'TextField', {
            label: t('assist.intro.edit'), variant: p.kind === 'share_line' ? 'shortText' : 'longText', value: { '@path': '/text/' + i },
            '@checks': [{ condition: { '@call': 'length', args: { value: { '@path': '/text/' + i }, max: limit } }, message: t('assist.intro.tooLong', { max: limit }) }]
          }),
          comp('col_' + i, 'Column', { children: ['use_' + i, 'text_' + i] }),
          comp('card_' + i, 'Card', { child: 'col_' + i })
        ];
      });
      const ready = orAll(proposals.map((_, i) => ({ '@path': '/use/' + i })));
      // 체크한 글이 길이 상한을 넘으면 저장 단추도 꺼진다(체크하지 않은 글은 상관없다).
      const fits = proposals.map((p, i) => ({ '@call': 'or', args: { values: [{ '@call': 'not', args: { value: { '@path': '/use/' + i } } }, { '@call': 'length', args: { value: { '@path': '/text/' + i }, max: TREE_BLURB_LIMITS[BLURB_FIELD[p.kind]] } }] } }));
      const components = [
        comp('head', 'Text', { text: t('assist.intro.head') }),
        ...rows,
        comp('list', 'Column', { children: ['head', ...proposals.map((_, i) => 'card_' + i), 'actions'] }),
        ...footer(t, ready, ['use', 'text'], { checks: [{ condition: { '@call': 'and', args: { values: fits } } }] }),
        comp('root', 'Card', { child: 'list' })
      ];
      return {
        surfaceId: id,
        messages: create(id, components, { use: proposals.map((p) => !tree[BLURB_FIELD[p.kind]]), text: proposals.map((p) => p.text) }),
        payload: { treeId: ctx.treeId, proposals: proposals.map((p) => ({ kind: p.kind })) }
      };
    },
    async apply(context, { payload, ctx }) {
      const use = Array.isArray(context?.use) ? context.use : [];
      const text = Array.isArray(context?.text) ? context.text : [];
      const input = {};
      payload.proposals.forEach((p, i) => { if (use[i] === true && typeof text[i] === 'string' && text[i].trim()) input[BLURB_FIELD[p.kind]] = text[i]; });
      if (!Object.keys(input).length) return { ok: false, error: 'empty' };
      const saved = ctx.saveBlurbs({ treeId: payload.treeId, input });
      return saved.ok ? { ok: true, count: Object.keys(input).length } : { ok: false, error: saved.error || 'failed' };
    },
    savedText: (result) => t('assist.intro.saved', { count: result.count })
  };
}

/** 말로 찾기 한 번. 서버 답을 엔진이 다루는 status로 줄인다(후보 카드 그리기는 판이 맡는다 — 빠른 검색과 같은 길). */
export async function postFindLane(payload, { signal, fetchImpl } = {}) {
  const answer = await findVideosBySpeech(payload, { signal, ...(fetchImpl ? { fetchImpl } : {}) });
  if (!answer.ok) return { status: answer.reason === 'cancelled' ? 'cancelled' : answer.reason, data: { items: [] } };
  return { status: answer.partial ? 'partial' : 'ok', data: { items: answer.items, partial: answer.partial, dropped: answer.dropped } };
}

export function createFindFeature({ t, fetchImpl } = {}) {
  return {
    id: 'find',
    order: 30,
    label: () => t('assist.suggest.find'),
    userText: () => t('assist.suggest.find'),
    relevance: (screen) => (['tree', 'board', 'book', 'shelf', 'map'].includes(screen) ? 1 : 0),
    // 스위치가 꺼져 있으면(상태에서 확인) 입구를 숨긴다 — 꺼진 단추를 보여 주지 않는다.
    available: (ctx) => (ctx.findEnabled === true ? { ok: true } : { ok: false, hidden: true }),
    request: (ctx, io) => postFindLane(
      { query: ctx.findQuery || '', locale: ctx.locale || 'ko', tree_id: ctx.treeId || undefined, moment_id: ctx.momentId || undefined },
      { signal: io.signal, ...(io.fetchImpl || fetchImpl ? { fetchImpl: io.fetchImpl || fetchImpl } : {}) }
    ),
    // 후보는 카드(A2UI)가 아니라 대화 후보 목록으로 그린다(assist-ui의 find-candidates). 저장은 기존 쉬운 추가 확인 흐름이 맡는다.
    card: () => null,
    apply: async () => ({ ok: false, error: 'failed' }),
    savedText: () => ''
  };
}

/**
 * #2521 2단계 B: 추가할 만한 영상 찾기 — 서버 규칙이 고른 후보를 카드로 보여 주고, 체크한 것만 기존 담기 길(ctx.addVideos)로 한 번에 담는다.
 * AI 창구는 쓰지 않는다. 웹 검색(#2502)은 만들지 않는다 — find가 켜져 있을 때만 카드에 안내 한 줄을 남긴다(findEnabled를 서버가 실어 준다).
 */
export function createMoreVideosFeature({ t }) {
  const cleanCandidate = (raw) => {
    const videoId = typeof raw?.videoId === 'string' ? raw.videoId.trim() : '';
    if (!VIDEO_ID_RE.test(videoId)) return null;
    const candidate = {
      kind: raw.kind === 'fan_scene' ? 'fan_scene' : 'same_song',
      videoId,
      url: typeof raw.url === 'string' && /^https:/i.test(raw.url) ? raw.url.trim().slice(0, 2048) : `https://www.youtube.com/watch?v=${videoId}`,
      title: typeof raw.title === 'string' ? raw.title.trim().slice(0, 200) : '',
      channel: typeof raw.channel === 'string' ? raw.channel.trim().slice(0, 120) : '',
      thumbnail: typeof raw.thumbnail === 'string' && /^https:/i.test(raw.thumbnail) ? raw.thumbnail.trim().slice(0, 2048) : ''
    };
    if (candidate.kind === 'fan_scene') {
      if (Number.isSafeInteger(raw.startSeconds) && raw.startSeconds > 0) candidate.startSeconds = raw.startSeconds;
      if (Number.isSafeInteger(raw.fanCount) && raw.fanCount > 0) candidate.fanCount = raw.fanCount;
    }
    return candidate;
  };
  const kindLabel = (candidate) => {
    if (candidate.kind !== 'fan_scene') return t('assist.more.sameSong');
    const parts = [t('assist.more.fanScene')];
    if (candidate.fanCount) parts.push(t('assist.more.fans', { count: candidate.fanCount }));
    if (candidate.startSeconds) parts.push(t('assist.more.at', { time: formatVideoDuration(candidate.startSeconds) }));
    return parts.join(' · ');
  };
  return {
    id: 'more_videos',
    order: 40,
    label: () => t('assist.suggest.more'),
    userText: () => t('assist.suggest.more'),
    relevance: (screen) => (['tree', 'board', 'shelf', 'map'].includes(screen) ? 2 : screen === 'book' ? 1 : 0),
    available: (ctx) => (!ctx.treeId ? { ok: false, reason: t('assist.reason.noTree') } : !ctx.owned || !ctx.writable ? { ok: false, reason: t('assist.reason.readonly') } : { ok: true }),
    request: (ctx, io) => postLane('/api/ai-assist/more-videos', ctx.treeId, io),
    card(outcome, ctx, serial) {
      const candidates = (Array.isArray(outcome.data?.candidates) ? outcome.data.candidates : []).map(cleanCandidate).filter(Boolean).slice(0, 8);
      if (!candidates.length) return null;
      const id = surfaceId('more', serial);
      const components = [
        comp('head', 'Text', { text: t('assist.more.head', { count: candidates.length }) }),
        ...when(outcome.data?.findEnabled === true, [comp('find_hint', 'Text', { variant: 'caption', text: t('assist.more.findHint') })]),
        ...candidates.flatMap((candidate, i) => {
          const col = [
            comp('more_title_' + i, 'Text', { text: candidate.title || t('assist.untitled') }),
            comp('more_sub_' + i, 'Text', { variant: 'caption', text: [kindLabel(candidate), candidate.channel].filter(Boolean).join(' · ') }),
            comp('more_pick_' + i, 'CheckBox', { label: t('assist.more.pick'), value: { '@path': '/picked/' + i } })
          ];
          const img = candidate.thumbnail ? [comp('more_img_' + i, 'Image', { url: candidate.thumbnail, description: candidate.title || '' })] : [];
          const colComp = comp('more_col_' + i, 'Column', { children: col.map((c) => c.id) });
          return [
            comp('more_row_' + i, 'Row', { children: [...img.map((c) => c.id), colComp.id], align: 'start' }),
            ...img,
            colComp,
            ...col,
            comp('more_card_' + i, 'Card', { child: 'more_row_' + i })
          ];
        }),
        comp('list', 'Column', { children: ['head', ...(outcome.data?.findEnabled === true ? ['find_hint'] : []), ...candidates.map((_, i) => 'more_card_' + i), 'actions'] }),
        ...footer(t, orAll(candidates.map((_, i) => ({ '@path': '/picked/' + i }))), ['picked'], { saveLabelKey: 'assist.more.apply' }),
        comp('root', 'Card', { child: 'list' })
      ];
      return { surfaceId: id, messages: create(id, components, { picked: candidates.map(() => false) }), payload: { treeId: ctx.treeId, candidates } };
    },
    /** 골라서 담기: 체크한 후보만 기존 담기 길로 넘긴다(저장 규칙은 담기 길이 맡는다). */
    async apply(context, { payload, ctx }) {
      const picked = Array.isArray(context?.picked) ? context.picked : [];
      const items = (payload?.candidates || []).filter((_, i) => picked[i] === true).map((candidate) => ({
        url: candidate.url,
        title: candidate.title,
        ...(candidate.channel ? { channel: candidate.channel } : {}),
        ...(candidate.kind === 'fan_scene' && Number.isSafeInteger(candidate.startSeconds) ? { startSeconds: candidate.startSeconds } : {})
      }));
      if (!items.length) return { ok: false, error: 'empty' };
      if (typeof ctx?.addVideos !== 'function') return { ok: false, error: 'failed' };
      const saved = await ctx.addVideos({ treeId: payload.treeId, items });
      return saved?.ok ? { ok: true, count: saved.count } : { ok: false, error: saved?.error === 'readonly' ? 'readonly' : 'failed' };
    },
    savedText: (result) => t('assist.more.saved', { count: result.count })
  };
}

/** 기능 등록부: 지금 등록된 기능을 순서대로 돌려준다. */
export function createFeatureRegistry(initial = []) {
  const map = new Map();
  const registry = {
    register(feature) { if (feature?.id) map.set(feature.id, feature); return registry; },
    get: (id) => map.get(id) || null,
    list: () => [...map.values()].sort((a, b) => (a.order ?? 100) - (b.order ?? 100))
  };
  initial.forEach((feature) => registry.register(feature));
  return registry;
}
