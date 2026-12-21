// 자유 질문 전용. 화면에서 온 글은 공개 사본 또는 고정 사전과 일치하는 칸만 쓴다.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { allowedTypes, buildScreen, fitAsk, isRecommendationQuestion, mapGroup, menuLabels, privateCard, safeMomentTitle, safeText, treeSignals, localizeContextTag } from '../public/v41/assist/screen-context.mjs';
import { toolsFor } from '../public/v41/assist/tool-catalog.mjs';
import '../public/v41/views/network/network-model.js';
import { parseTag } from '../public/v41/tags.mjs';
import { displayTreeTitle } from '../public/v41/tree-name.mjs';
import ko from '../public/v41/i18n/ko.mjs';
import en from '../public/v41/i18n/en.mjs';
import ja from '../public/v41/i18n/ja.mjs';
import { ApiError } from './errors.js';

// 한 질문에서 같은 공유를 여러 번 읽지 않는다. 조작한 참조로 무제한 조회도 못 한다.
const MAX_SHARES = 64;
const SHARE_ID = /^[\w-]{20,64}$/;
const HOME_TREE_ID = /^[A-Za-z0-9_-]{1,80}$/;
const localSecret = randomBytes(32);
async function publicTrees(refs, viewer, read, screen) {
  const usesTree = r => r.type === 'tree' || r.type === 'moment' || (screen === 'map' && r.type === 'section');
  const ids = [...new Set(refs.filter(usesTree).map(r => r.shareId))];
  if (ids.length > MAX_SHARES) return null;
  const trees = new Map();
  for (let i = 0; i < ids.length; i += 4) {
    await Promise.all(ids.slice(i, i + 4).map(async id => {
      try {
        const result = await read(id, viewer);
        const tree = result?.tree;
        if (tree?.moments?.length) trees.set(id, tree);
      } catch (error) {
        if (!(error instanceof ApiError && [403, 404, 410, 422].includes(error.status))) throw error;
      }
    }));
  }
  return trees;
}

// 비공개 순간을 빼고 다시 묶어도 화면의 묶음 번호와 달라질 수 있어 트리 제목만 쓴다.
function restrictMapTrees(trees) {
  const titleOnly = new Set();
  for (const [id, tree] of trees) {
    if (privateCard(tree)) trees.delete(id);
    else if (tree.moments.some(privateCard)) titleOnly.add(id);
  }
  return titleOnly;
}

// 화면 범례와 같은 계산을 공개 사본에만 적용한다. 한 질문에서 보기마다 한 번만 묶는다.
function mapSection({ shareId, group }, claim, trees, cache) {
  const tree = trees.get(shareId);
  if (!tree) return null;
  const key = `${shareId}:${group[0]}`;
  if (!cache.has(key)) {
    const model = globalThis.LT56Model;
    const groups = group[0] === 't' ? model.tagGroups(tree.moments).groups
      : model.pickGroups(tree.moments, tree.moments.filter(m => m.parentId).map(m => ({ kind: 'parent', from: m.parentId, to: m.id })));
    cache.set(key, groups);
  }
  const found = cache.get(key)[Number(group.slice(1))];
  const title = safeText(found?.name);
  if (!title || found.shelf || (claim && Array.from(title).slice(0, 80).join('') !== claim.title)) return null;
  return { type: 'section', shareId, group, title, count: Number.isSafeInteger(claim?.count) ? found.ids.length : undefined };
}

function verifiedCard(ref, claim, trees, screen, locale = 'ko') {
  const { type, code, shareId, momentId } = ref;
  if (type === 'section' || type === 'entry') {
    if (!Object.hasOwn(menuLabels[type], code)) return null;
    const key = menuLabels[type][code];
    const title = [ko[key], en[key], ja[key]].find(label => label === claim?.title);
    return title ? { type, code, title } : null;
  }
  const tree = trees.get(shareId);
  if (!tree || privateCard(tree)) return null;
  const moment = type === 'moment' ? tree.moments.find(m => m.id === momentId) : null;
  if (type === 'moment' && (!moment || privateCard(moment))) return null;
  const publicMoments = tree.moments.filter(m => m && !privateCard(m));
  const candidates = moment ? [moment.title, moment.mediaMetadata?.title] : [displayTreeTitle(tree.title), tree.title];
  // 상한 뒤의 참조는 세기만 한다. 화면에 없던 제목으로 바뀌었으면 대신 보내지 않는다.
  const clean = screen === 'tree' && type === 'moment' ? safeMomentTitle : safeText;
  const title = candidates.map(clean).find(value => value && (!claim || Array.from(value).slice(0, 80).join('') === claim.title));
  if (!title) return null;
  const keywords = moment ? (moment.keywords || []) : [];
  const allowed = new Set(moment ? keywords.flatMap(tag => [tag, parseTag(tag)?.value, localizeContextTag(tag, locale)]) : publicMoments.map(m => m.emotion));
  const tags = Array.isArray(claim?.tags) ? claim.tags.map(tag => localizeContextTag(tag, locale)).filter(tag => allowed.has(tag)) : [];
  const card = { type, shareId, momentId: moment?.id, title, tags };
  if (!moment && Number.isSafeInteger(claim?.count)) card.count = publicMoments.length;
  return card;
}

async function ownTreeMap(loadTrees) {
  if (typeof loadTrees !== 'function') return null;
  try {
    const raw = await loadTrees();
    const trees = Array.isArray(raw) ? raw : Array.isArray(raw?.state?.trees) ? raw.state.trees : [];
    return new Map(trees.filter(tree => tree && typeof tree.id === 'string' && HOME_TREE_ID.test(tree.id)).map(tree => [tree.id, tree]));
  } catch {
    return null;
  }
}

// #2912: 첫 화면 내 트리 목록. 서버가 본인 작업공간과 현재 공개 상태를 대조해 이름·순간 수·공개 여부만 다시 만든다.
// 공개 트리는 공개 사본에서 공개 순간 수를 세고, 공개가 아니면 본인 작업공간에서 제목과 전체 순간 수만 쓴다(순간 내용·태그는 싣지 않는다).
async function homeTreeCard(ref, claim, viewer, read, ownMap) {
  const treeId = ref.treeId;
  const own = ownMap?.get(treeId) || null;
  if (ownMap && !own) return null;
  let shared = null;
  if (typeof read === 'function') {
    const key = typeof ref.shareId === 'string' && SHARE_ID.test(ref.shareId) ? ref.shareId : treeId;
    if (SHARE_ID.test(key)) {
      try {
        const result = await read(key, viewer);
        const tree = result?.tree;
        if (tree && !privateCard(tree)) {
          const share = result.share;
          if ((!share?.subjectId || share.subjectId === viewer) && (!share?.treeId || share.treeId === treeId)) shared = { tree, key };
        }
      } catch (error) {
        if (!(error instanceof ApiError && [403, 404, 410, 422].includes(error.status))) throw error;
      }
    }
  }
  if (shared) {
    const rawTitle = String(shared.tree.title || shared.tree.subject || own?.title || own?.subject || claim?.title || '').trim();
    const title = safeText(displayTreeTitle(rawTitle)) || safeText(rawTitle);
    if (title) {
      const count = Array.isArray(shared.tree.moments) ? shared.tree.moments.filter(m => m && !privateCard(m)).length
        : Array.isArray(own?.moments) ? own.moments.length
        : Number.isSafeInteger(claim?.count) && claim.count >= 0 ? claim.count : undefined;
      return { type: 'tree', treeId, ...(SHARE_ID.test(shared.key) ? { shareId: shared.key } : {}), title,
        ...(count === undefined ? {} : { count }), published: true,
        signals: treeSignals(shared.tree.moments) };
    }
  }
  if (own && !privateCard(own)) {
    const rawTitle = String(own.title || own.subject || '').trim();
    const title = safeText(displayTreeTitle(rawTitle)) || safeText(rawTitle);
    if (!title) return null;
    const count = Array.isArray(own.moments) ? own.moments.length : (Number.isSafeInteger(own.momentCount) ? own.momentCount : 0);
    return { type: 'tree', treeId, title, count, published: false };
  }
  // 작업공간을 읽을 수 없는 호출자(시험·대체 구현)에서는 화면이 보낸 제목·순간 수만 쓴다. 순간 내용·태그는 받지 않는다.
  if (ownMap !== null) return null;
  const title = safeText(claim?.title);
  if (!title) return null;
  const count = Number.isSafeInteger(claim?.count) && claim.count >= 0 ? claim.count : undefined;
  return { type: 'tree', treeId, title, ...(count === undefined ? {} : { count }), published: false };
}

async function reconstruct(body, viewer, read, loadTrees = null) {
  const raw = body.screen_context, refs = body.screen_refs;
  const locale = ['en', 'ja', 'es', 'pt', 'th'].includes(body.locale) ? body.locale : 'ko';
  const isMap = raw?.screen === 'map';
  const isHome = raw?.screen === 'home';
  const types = isMap ? ['tree', 'section'] : allowedTypes(raw?.screen, raw?.view);
  if (!types || !Array.isArray(raw.items) || raw.items.length > 30 || !Array.isArray(refs)) return;
  const claims = new Map(raw.items.map(item => [item?.id, item]));
  const ids = new Set();
  for (const r of refs) {
    if (!types.includes(r?.type) || typeof r.id !== 'string' || !/^[tesm]\d+$/.test(r.id) || ids.has(r.id)) return;
    const group = isMap && r.type === 'section';
    if (isHome && r.type === 'tree') {
      if (typeof r.treeId !== 'string' || !HOME_TREE_ID.test(r.treeId)) return;
      if (r.shareId !== undefined && (typeof r.shareId !== 'string' || !SHARE_ID.test(r.shareId))) return;
    } else {
      if (group && !mapGroup(r.group)) return;
      if ((group || ['moment', 'tree'].includes(r.type)) && (typeof r.shareId !== 'string' || !SHARE_ID.test(r.shareId))) return;
      if (r.type === 'moment' && (typeof r.momentId !== 'string' || !/^[\w-]{1,128}$/.test(r.momentId))) return;
    }
    if (claims.has(r.id) && claims.get(r.id)?.type !== r.type) return;
    ids.add(r.id);
  }
  if (claims.size !== raw.items.length || [...claims.keys()].some(id => !ids.has(id))) return;
  const trees = isHome ? null : await publicTrees(refs, viewer, read, raw.screen);
  if (!isHome && !trees) return;
  const titleOnly = isMap ? restrictMapTrees(trees) : new Set();
  const homeCards = new Map();
  if (isHome) {
    const ownMap = await ownTreeMap(loadTrees);
    await Promise.all(refs.filter(r => r.type === 'tree').map(async r => {
      const card = await homeTreeCard(r, claims.get(r.id), viewer, read, ownMap);
      if (card) homeCards.set(r.id, card);
    }));
  }
  const cards = [], aliases = [];
  const seen = new Set(), groups = new Map();
  for (const r of refs) {
    const limited = titleOnly.has(r.shareId);
    if (limited && r.type !== 'tree') continue;
    let card;
    if (isHome && r.type === 'tree') card = homeCards.get(r.id) || null;
    else card = isMap && r.type === 'section'
      ? mapSection(r, claims.get(r.id), trees, groups) : verifiedCard(r, claims.get(r.id), trees, raw.screen, locale);
    if (!card) continue;
    const identity = JSON.stringify([card.type, card.code, card.shareId, card.momentId, card.group, card.treeId]);
    if (seen.has(identity)) continue;
    seen.add(identity);
    if (claims.has(r.id)) {
      aliases.push(r.id);
      cards.push(limited ? { type: 'tree', shareId: r.shareId, title: card.title }
        : { ...card, selected: r.id === raw.selected_id });
    }
  }
  // #2810·#2831: 책·보드는 보이는 카드만 보내되 전체 순간 수는 확인된 공개 사본에서 다시 센다.
  const needsTreeTotal = raw.screen === 'book' || raw.screen === 'board';
  const totalTree = needsTreeTotal
    ? cards.map(card => card.shareId && trees.get(card.shareId)).find(tree => tree && !privateCard(tree))
    : null;
  const full = totalTree?.moments?.filter(m => m && !privateCard(m)).length;
  const shot = { screen: raw.screen, view: raw.view, filters: raw.filters, cards };
  if (needsTreeTotal && Number.isSafeInteger(full)) shot.total = Math.max(cards.length, full);
  const { screen_context: context } = buildScreen(shot, undefined, locale);
  if (needsTreeTotal && !Number.isSafeInteger(full)) {
    context.total = seen.size;
    delete context.view;
  } else if (!needsTreeTotal && raw.screen !== 'moment' && raw.screen !== 'settings') context.total = seen.size;
  if (context.total > context.items.length || (raw.truncated === true && context.items.length)) context.truncated = true;
  // 공개 철회·중복 제거·크기 제한으로 m2가 m1이 되면 이 질문은 설명만 한다.
  const stable = context.items.length === raw.items.length && context.selected_id === raw.selected_id &&
    context.items.every((item, index) => item.id === aliases[index] && item.id === raw.items[index].id);
  return { context, stable };
}

function declareTools(payload, names) {
  // #2989: 창구 계약 상한은 32개다. 33개 선언을 그대로 보내면 창구가 400으로 거절한다.
  if (!Array.isArray(names) || !names.length || names.length > 32 || new Set(names).size !== names.length) return;
  // #2932: 첫 화면 추천 질문에서는 열기 도구(open_write)를 선언하지 않는다 — 글로 추천만 쓰게 하고 단추는 화면이 붙인다.
  const recommendationAsk = payload.screen_context?.screen === 'home' && isRecommendationQuestion(payload.question);
  const wanted = recommendationAsk ? names.filter(name => name !== 'open_write' && name !== 'open_write_tab') : names;
  if (!wanted.length) return;
  // 브라우저가 보낸 설명·인자·권한은 사용하지 않는다. 선언은 실행 권한이 아니다.
  const registered = toolsFor(payload.screen_context, { owned: true, writable: true });
  const tools = registered.filter(tool => wanted.includes(tool.name));
  if (tools.length !== wanted.length) return;
  const bytes = new TextEncoder().encode(JSON.stringify({ ...payload, tools })).length;
  if (bytes <= 65_536) payload.tools = tools;
}

// 자동 첨부 기록에 임의 메모를 보탤 수 없도록 직전 문답과 검증된 공개 범위를 함께 인증한다.
// 서버에는 대화를 저장하지 않는다. 서명은 두 러브트리 끝점 사이에서만 쓰며 외부 요청에 넣지 않는다.
function proofFor(secret, payload, refs, history) {
  return createHmac('sha256', secret || localSecret)
    .update(JSON.stringify(['assist.history', payload.user_hash, payload.screen_context, refs, history])).digest('hex');
}

// #2794: 순간 추가·번역 창이 직접 적은 글 — 제어문자를 벗기고 크기만 잃는다(값은 사용자가 적은 자기 글이다).
const DRAFT_MAX = 2000;
function cleanDraftText(value) {
  return typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/gu, ' ').trim().slice(0, DRAFT_MAX) : '';
}
// 창 안 화면의 item 제목은 화면이 보낸 주장을 믿지 않고 고정 사전에서 고른다.
const DRAFT_LABELS = { quickadd: 'assist.entry.quickTitle', translate: 'translation.askTitle' };
function draftTitle(screen, claim) {
  const key = DRAFT_LABELS[screen];
  const titles = [ko[key], en[key], ja[key]].filter(Boolean);
  return titles.includes(claim?.title) ? claim.title : (ko[key] || '');
}

export async function prepareScreenAsk(payload, body, subject, read, secret, enableTools = false, loadTrees = null) {
  payload.profile = 'lovetree.assist';
  let checked;
  try { checked = await reconstruct(body, subject, read, loadTrees); } catch { /* 읽기 실패는 빈 목록이 아니다. */ }
  const context = checked?.context;
  if (context) payload.screen_context = context;
  const selected = context?.items.find(item => item.id === context.selected_id);
  // 선택 탭·메뉴는 item이 아니다. 옛 명시적 순간 첨부도 검증된 별칭만 사용한다.
  if (body.item?.type === 'moment' && selected?.type === 'moment') {
    payload.item = { type: selected.type, id: selected.id, title: selected.title, text: '' };
  }
  // #2794: 순간 추가·번역은 그 창의 화면 문맥이 확인됐을 때만, 별칭 하나와 다듬은 글만 item으로 보낸다.
  if (context && Object.hasOwn(DRAFT_LABELS, context.screen) && body.item?.type === context.screen) {
    const text = cleanDraftText(body.item.text);
    if (text) payload.item = { type: context.screen, id: context.selected_id || context.screen, title: draftTitle(context.screen, body.item), text };
  }
  const sign = history => proofFor(secret, payload, body.screen_refs, history);
  const proof = body.history_proof;
  if (!context || typeof proof !== 'string' || !/^[a-f0-9]{64}$/.test(proof) ||
      !timingSafeEqual(Buffer.from(proof), Buffer.from(sign(payload.history)))) payload.history = [];
  if (!fitAsk(payload)) throw new ApiError(400, 'ask_too_large', '질문을 줄여 주세요.');
  if (!payload.screen_context) return null;
  if (enableTools && checked?.stable && payload.screen_context.items.length === body.screen_context.items.length) {
    declareTools(payload, body.tool_names);
  }
  return stream => signedHistory(stream, payload, sign);
}

// B14의 delta는 즉시 중계한다. 정상 종료한 경우만 다음 요청용 확인값을 끝에 한 번 붙인다.
function signedHistory(stream, payload, sign) {
  const decoder = new TextDecoder();
  let buffer = '', answer = '', complete = false;
  return stream.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      controller.enqueue(chunk);
      buffer += decoder.decode(chunk, { stream: true });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop().slice(-65_536);
      for (const block of blocks) {
        if (complete) break;
        try {
          const data = JSON.parse(block.match(/^data: *(.*)$/m)?.[1]);
          if (/^event: *complete\s*$/m.test(block)) complete = data.status === 'ok';
          if (typeof data.delta === 'string') answer = (answer + data.delta).slice(0, 1000);
        } catch { /* 알림·주석 */ }
      }
    },
    flush(controller) {
      if (!complete || !safeText(answer) || !safeText(payload.question)) return;
      const history = [...payload.history, { role: 'user', content: payload.question }, { role: 'assistant', content: answer }].slice(-10);
      controller.enqueue(new TextEncoder().encode(`event: history_proof\ndata: ${sign(history)}\n\n`));
    }
  }));
}
