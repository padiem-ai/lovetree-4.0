import {ApiError} from './errors.js';
import {ROLE_AI_CUSTOMER} from './admin-roles.js';

// #2249 아이디어 2 — AI 회원 반응 받기 설정을 읽고 지키는 한 곳.
// 설정은 {receiveAi, scope}다. receiveAi=false면 전부 막고(#2246), receiveAi=true일 때 scope가 범위를 정한다.
//   all         모두 받기(공감·댓글·담기) — 기본
//   no_comments 댓글은 빼기(공감·담기만)
// 반응 종류(kind): reaction=공감 · favorite=담기(즐겨찾기) · comment=댓글·답글 · save=트리 담기(담긴 횟수).
export const AI_REACTION_SCOPES = Object.freeze(['all', 'no_comments']);
export const DEFAULT_AI_REACTION_SETTINGS = Object.freeze({receiveAi: true, scope: 'all'});
// 설정이 바뀌면 바로 비운다. 서버가 둘 이상이어도 다른 서버는 이 시간 안에 새 값을 읽는다.
export const AI_REACTION_CACHE_TTL_MS = 5 * 60 * 1000;
const AI_REACTION_CACHE_MAX = 5000;

export const isAiReactionScope = value => AI_REACTION_SCOPES.includes(value);

export function normalizeAiReactionSettings(raw) {
  return {
    receiveAi: raw?.receiveAi !== false,
    scope: isAiReactionScope(raw?.scope) ? raw.scope : DEFAULT_AI_REACTION_SETTINGS.scope
  };
}

// 이 설정에서 AI 고객의 해당 종류 반응을 받는가.
export function aiReactionAllowed(settings, kind) {
  const value = normalizeAiReactionSettings(settings);
  if (!value.receiveAi) return false;
  return !(value.scope === 'no_comments' && kind === 'comment');
}

// 이미 받은 AI 반응 중 어떤 종류를 숨기는가(지우지 않는다). 저장소의 hideAi 인자로 내려간다.
// 담긴 횟수(save)는 하나로 합쳐진 숫자라 나중에 AI 몫만 뺄 수 없다 — 새로 올리지 않는 쪽으로만 지킨다.
export function aiHideMaskFor(settings) {
  const value = normalizeAiReactionSettings(settings);
  return {
    reactions: !value.receiveAi,
    favorites: !value.receiveAi,
    comments: !value.receiveAi || value.scope === 'no_comments'
  };
}

// 저장소가 받는 hideAi: true(전부) · false(없음) · {reactions,favorites,comments} 모두 받는다.
export function normalizeHideAi(hideAi) {
  if (hideAi === true) return {reactions: true, favorites: true, comments: true};
  if (hideAi && typeof hideAi === 'object') {
    return {reactions: hideAi.reactions === true, favorites: hideAi.favorites === true, comments: hideAi.comments === true};
  }
  return {reactions: false, favorites: false, comments: false};
}

export const anyHidden = mask => mask.reactions || mask.favorites || mask.comments;

// 회원별 설정을 읽는 캐시(만료 포함) + 저장. 서비스들이 한 벌을 나눠 쓰면 저장 한 번에 모두 새 값을 본다.
export function createAiReactionSettingsReader({communityRepo, productId, ttlMs = AI_REACTION_CACHE_TTL_MS, now = () => Date.now()}) {
  const cache = new Map();
  async function load(subjectId) {
    if (typeof communityRepo?.getAiReactionSettings !== 'function') return {...DEFAULT_AI_REACTION_SETTINGS};
    return normalizeAiReactionSettings(await communityRepo.getAiReactionSettings({productId, subjectId}));
  }
  return {
    async get(subjectId) {
      if (!subjectId) return {...DEFAULT_AI_REACTION_SETTINGS};
      const hit = cache.get(subjectId);
      if (hit && now() - hit.at < ttlMs) return hit.promise;
      if (cache.size >= AI_REACTION_CACHE_MAX) cache.clear();
      const entry = {at: now(), promise: null};
      entry.promise = load(subjectId).catch(error => {
        if (cache.get(subjectId) === entry) cache.delete(subjectId);
        throw error;
      });
      cache.set(subjectId, entry);
      return entry.promise;
    },
    // 저장하고 바로 그 회원의 캐시를 비운다. 바뀐 칸만 보낸다(없는 칸은 그대로).
    async save(subjectId, {receiveAi, scope} = {}) {
      let value;
      if (typeof communityRepo?.setAiReactionSettings === 'function') {
        value = await communityRepo.setAiReactionSettings({productId, subjectId, receiveAi, scope});
      } else {
        value = {...(await load(subjectId)), ...(receiveAi === undefined ? {} : {receiveAi}), ...(scope === undefined ? {} : {scope})};
      }
      cache.delete(subjectId);
      return normalizeAiReactionSettings(value);
    },
    clear(subjectId) {
      if (subjectId === undefined) cache.clear();
      else cache.delete(subjectId);
    }
  };
}

// 거절·집계가 함께 쓰는 판정. roleFor(subjectId)는 역할 문자열(없으면 null)을 돌려준다.
export function createAiReactionGuard({reader, roleFor}) {
  async function isAiActor(subjectId) {
    if (!subjectId || typeof roleFor !== 'function') return false;
    try { return await roleFor(subjectId) === ROLE_AI_CUSTOMER; } catch { return false; }
  }
  return {
    reader,
    // 받는 쪽(주인)이 막아 둔 종류를 AI 고객이 남기려 하면 403. 사람과 주인 본인은 거르지 않는다.
    async assert(ownerSubjectId, actorSubjectId, kind) {
      if (!ownerSubjectId || ownerSubjectId === actorSubjectId) return;
      if (!(await isAiActor(actorSubjectId))) return;
      const settings = await reader.get(ownerSubjectId);
      if (!settings.receiveAi) throw new ApiError(403, 'ai_reactions_off', '이 회원은 AI 반응을 받지 않아요');
      if (!aiReactionAllowed(settings, kind)) throw new ApiError(403, 'ai_reactions_scope', '이 회원은 AI의 댓글은 받지 않아요');
    },
    // 거절하지 않고 세어도 되는지만 본다(트리 담기 — AI 고객의 담기는 허용하되 주인의 담긴 횟수는 올리지 않는다).
    async counts(ownerSubjectId, actorSubjectId, kind) {
      if (!ownerSubjectId || ownerSubjectId === actorSubjectId) return true;
      if (!(await isAiActor(actorSubjectId))) return true;
      return aiReactionAllowed(await reader.get(ownerSubjectId), kind);
    },
    async hideFor(ownerSubjectId) {
      if (!ownerSubjectId) return normalizeHideAi(false);
      return aiHideMaskFor(await reader.get(ownerSubjectId));
    }
  };
}
