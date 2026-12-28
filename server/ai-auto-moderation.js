import { createHash, randomUUID } from 'node:crypto';
import { ApiError } from './errors.js';
import { readStoredDocument } from './workspace-service.js';
import { projectPublicTree } from './public-projection.js';
import { isHiddenShare } from './hidden-share.js';
import { hiddenMomentIds } from './hidden-moments.js';
import { refreshStageIndex } from './stage-index-refresh.js';
import { createGenericModerationJudge } from './ai-moderation-generic.js';
import { logGenericFailure } from './generic-endpoint.js';
import { postKindOf, postStoreOf } from './post-kinds.js';

export const AI_MODERATION_ACTOR = 'ai-auto-moderation';
export const AI_MODERATION_ACTOR_LABEL = 'AI 자동';
export const AI_MODERATION_POLICY = 'community-clear-v1';
export const AI_MODERATION_TIMEOUT_MS = 20_000;
export const AI_MODERATION_DAILY_LIMIT = 100;
export const AI_MODERATION_HIDE_CONFIDENCE = 0.98;

const TARGET_TYPES = new Set(['share', 'moment', 'comment']);
const VIOLATION_CATEGORIES = new Set(['sexual', 'violence', 'hate', 'spam']);
const CATEGORIES = new Set([...VIOLATION_CATEGORIES, 'none']);
const VERDICTS = new Set(['hide', 'review', 'allow']);
const DAY_MS = 24 * 60 * 60 * 1000;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

function text(value, max) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '';
}

const TARGET_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,127}$/;

function targetTypeOf(value) {
  return TARGET_TYPES.has(value) ? value : null;
}

function contractTargetId(value) {
  const id = typeof value === 'string' ? value.trim() : '';
  return TARGET_ID_PATTERN.test(id) ? id : '';
}

function contractUrl(value) {
  const url = text(value, 2_048);
  return /^https?:\/\//i.test(url) ? url : '';
}

function contractTags(value) {
  const seen = new Set();
  const tags = [];
  for (const item of Array.isArray(value) ? value : []) {
    if (typeof item !== 'string') continue;
    const tag = text(item, 100);
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    tags.push(tag);
    if (tags.length >= 20) break;
  }
  return tags;
}

function idOf(value) {
  const id = typeof value === 'string' ? value.trim() : '';
  return id && id.length <= 128 ? id : '';
}

/** 예약 actor의 reason만 읽는다. 임의 JSON·자유 문장·다른 actor의 사유는 판정 상태로 받지 않는다. */
export function readAiModerationReason(value) {
  try {
    const data = typeof value === 'string' ? JSON.parse(value) : value;
    if (!data || typeof data !== 'object' || Array.isArray(data) || data.v !== 1 || data.source !== 'ai_auto') return null;
    return {
      attempt: text(data.attempt, 80),
      state: ['judging', 'review', 'allow', 'hidden', 'error'].includes(data.state) ? data.state : 'error',
      verdict: ['hide', 'review', 'allow', 'unavailable', 'limited'].includes(data.verdict) ? data.verdict : 'unavailable',
      category: CATEGORIES.has(data.category) ? data.category : 'none',
      confidence: typeof data.confidence === 'number' && Number.isFinite(data.confidence) ? data.confidence : null,
      contentHash: /^[0-9a-f]{64}$/.test(data.contentHash || '') ? data.contentHash : '',
      shareId: text(data.shareId, 80),
      treeId: text(data.treeId, 80)
    };
  } catch { return null; }
}

function boundedConfidence(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.round(value * 1000) / 1000;
}

function auditReason({ attempt, state, verdict, category = 'none', confidence = null, contentHash, shareId = '', treeId = '' }) {
  return JSON.stringify({
    v: 1,
    source: 'ai_auto',
    attempt: text(attempt, 80),
    state,
    verdict,
    category,
    confidence: boundedConfidence(confidence),
    contentHash: /^[0-9a-f]{64}$/.test(contentHash || '') ? contentHash : '',
    shareId: text(shareId, 64),
    treeId: text(treeId, 64)
  });
}

/** 완료된 같은 내용·사람의 처리·실패한 판단은 아무 저장마다 다시 부르지 않는다. 내용이 바뀌거나 다음 신고에서만 다시 시작한다. */
export function shouldStartAiModeration({ latest, previous, contentHash, trigger }) {
  const humanLater = !!latest && latest.actorSubjectId !== AI_MODERATION_ACTOR;
  const same = !!previous && previous.contentHash === contentHash && previous.contentHash !== '';
  if (humanLater) {
    if (trigger === 'report') return true;
    // 사람 행만 있고 AI가 이 내용을 본 적이 없거나, 본 내용과 해시가 다르면 새 판단이다.
    if (!previous || previous.contentHash === '') return true;
    return previous.contentHash !== contentHash;
  }
  if (!previous || !same) return true;
  // 창구 하루 상한(limited)은 완료 판정이 아니다. 대기로 남겨 두었다가 다음 판단 이벤트(다음 날 포함)에 다시 시작한다.
  if (previous.state === 'review' && previous.verdict === 'limited') return true;
  if (previous.state === 'error') return trigger === 'report';
  if (previous.state === 'allow' || previous.state === 'review' || previous.state === 'hidden') return false;
  return true;
}

export function readAiModerationSettings(env = {}) {
  const daily = Number(env.LT_AI_MODERATION_DAILY_LIMIT);
  const timeout = Number(env.LT_AI_MODERATION_TIMEOUT_MS);
  return {
    genericUrl: String(env.LT_MODERATION_GENERIC_URL || '').trim(),
    genericKey: String(env.LT_MODERATION_GENERIC_KEY || '').trim(),
    enabled: env.LT_AI_MODERATION_ENABLED === '1',
    autoHide: env.LT_AI_MODERATION_AUTO_HIDE === '1',
    dailyLimit: Number.isInteger(daily) && daily >= 1 && daily <= 10_000 ? daily : AI_MODERATION_DAILY_LIMIT,
    timeoutMs: Number.isInteger(timeout) && timeout >= 1_000 && timeout <= 45_000 ? timeout : AI_MODERATION_TIMEOUT_MS
  };
}

/** 보내는 객체를 허용 목록으로 다시 만든다 — 원본 workspace·댓글 행을 통째로 넘기지 않는다. */
export function buildAiModerationPayload(target) {
  return {
    mode: 'community_moderation',
    policy_version: AI_MODERATION_POLICY,
    target: {
      target_id: contractTargetId(target?.target_id),
      target_type: targetTypeOf(target?.target_type),
      title: text(target?.title, 200),
      text: text(target?.text, 4_000),
      url: contractUrl(target?.url),
      video_title: text(target?.video_title, 200),
      video_channel: text(target?.video_channel, 200),
      tags: contractTags(target?.tags)
    },
    locale: 'ko'
  };
}

function aiTarget(loaded) {
  if (loaded.targetType === 'comment') {
    return {
      target_id: loaded.comment.id,
      target_type: 'comment',
      title: '',
      text: text(loaded.comment.body, 4_000),
      url: '',
      video_title: '',
      video_channel: '',
      tags: []
    };
  }
  if (loaded.targetType === 'moment') {
    const moment = loaded.moment;
    return {
      target_id: moment.id,
      target_type: 'moment',
      title: text(moment.title, 200),
      text: text(moment.note, 4_000),
      url: text(moment.url, 2_048),
      video_title: text(moment.mediaMetadata?.title, 200),
      video_channel: text(moment.mediaMetadata?.channel, 200),
      tags: Array.isArray(moment.keywords) ? moment.keywords : []
    };
  }
  // 트리 판단에는 트리 자체의 이름만 넣는다. 어느 한 순간의 위반으로 전체 트리를 숨기지 않기 위해서다.
  return {
    target_id: loaded.share.shareId,
    target_type: 'share',
    title: text(loaded.tree.title || loaded.tree.subject, 200),
    text: '',
    url: '',
    video_title: '',
    video_channel: '',
    tags: []
  };
}

/** 응답의 모양과 정책 조건을 모두 검사한다. 이 결과에 hide가 있을 때만 실제 숨김을 시도할 수 있다. */
export function sanitizeAiModerationDecision(raw, targetId) {
  if (raw?.status === 'limited') return { verdict: 'limited', category: 'none', confidence: null };
  if (raw?.status !== 'ok' || !raw.decision || typeof raw.decision !== 'object' || Array.isArray(raw.decision)) {
    return { verdict: 'unavailable', category: 'none', confidence: null };
  }
  const decision = raw.decision;
  if (decision.target_id !== targetId || !VERDICTS.has(decision.verdict) || !CATEGORIES.has(decision.category)
    || typeof decision.confidence !== 'number' || !Number.isFinite(decision.confidence)
    || decision.confidence < 0 || decision.confidence > 1 || decision.confidence < AI_MODERATION_HIDE_CONFIDENCE) {
    return { verdict: 'review', category: CATEGORIES.has(decision.category) ? decision.category : 'none', confidence: null };
  }
  if (decision.verdict === 'hide' && !VIOLATION_CATEGORIES.has(decision.category)) {
    return { verdict: 'review', category: 'none', confidence: decision.confidence };
  }
  if (decision.verdict === 'allow' && decision.category !== 'none') {
    return { verdict: 'review', category: decision.category, confidence: decision.confidence };
  }
  return { verdict: decision.verdict, category: decision.category, confidence: decision.confidence };
}

/** B14 전용 HTTP 판단기. 창구가 없으면 unavailable이며 네트워크·시간 초과도 숨기지 않는다. */
export function aiModerationDayRange(at) {
  const ms = at instanceof Date ? at.getTime() : typeof at === 'number' ? at : Date.parse(String(at ?? ''));
  const stamp = Number.isFinite(ms) ? ms : Date.now();
  const start = Math.floor((stamp + KST_OFFSET_MS) / DAY_MS) * DAY_MS - KST_OFFSET_MS;
  return { dayStart: new Date(start).toISOString(), dayEnd: new Date(start + DAY_MS).toISOString() };
}

/** 일반 창구 판단기 하나를 돌려준다. 주입한 judge 가 있으면 그것을 쓴다. #2880: 옛 B14 판단기(createHttpModerationJudge)와 되돌림은 걷어 냈다. */
export function createModerationJudge({ judge = null, genericUrl = '', genericKey = '', productId = '', userHashSecret = '', genericTimeoutMs, timeoutMs = AI_MODERATION_TIMEOUT_MS, fetchImpl, onFailure = null } = {}) {
  if (judge) return judge;
  const genericJudge = createGenericModerationJudge({
    url: genericUrl, key: genericKey, productId, userHashSecret,
    timeoutMs: genericTimeoutMs ?? timeoutMs, fetchImpl
  });
  const reportFailure = (reason) => { try { onFailure?.(reason); } catch { /* 무시 */ } };
  return async (payload) => {
    const result = await genericJudge(payload);
    if (result?.status === 'unavailable') {
      const reason = result.reason || 'unavailable';
      reportFailure(reason);
      // #2880: 옛 길 되돌림이 없어졌으니 일반 창구 실패만 한 줄로 남긴다.
      if (['timeout', 'unreachable', 'config'].includes(reason) || /^http_5\d\d$/.test(reason)) logGenericFailure({ feature: 'moderation', reason });
    }
    return result;
  };
}

export function createAutoModerator({
  communityRepo,
  shareRepo,
  workspaceRepo,
  visibilityRepo = null,
  stageIndex = null,
  discoverProjection = null,
  productId,
  enabled = false,
  autoHide = false,
  judge = null,
  genericUrl = '',
  genericKey = '',
  userHashSecret = '',
  genericTimeoutMs,
  timeoutMs = AI_MODERATION_TIMEOUT_MS,
  fetchImpl,
  dailyLimit = AI_MODERATION_DAILY_LIMIT,
  maxConcurrent = 2,
  now = () => Date.now(),
  makeId = () => randomUUID(),
  // #3376: 회원의 짧은 글(공연 속마음 등)의 저장소. 감사 표의 종류를 늘리지 않고 댓글로 살피며, 번호의 앞 세 글자로 가른다.
  postStores = null,
  // 쓰는 동안 저절로 저장되는 글이라, 마지막으로 고친 뒤 이만큼 잠잠해지면 한 번만 살핀다(하루 한도를 아낀다).
  postSettleMs = 20_000,
  // #2407 3단계: 검토 호출·꺼짐·한도 개수만 넘긴다(글 본문·해시는 넘기지 않는다). 실패해도 검토를 막지 않는다.
  onUsage = null
} = {}) {
  const decide = createModerationJudge({
    judge, genericUrl, genericKey, productId, userHashSecret, genericTimeoutMs, timeoutMs, fetchImpl
  });
  const emitUsage = (metric) => { try { onUsage?.(metric); } catch { /* 무시 */ } };
  const queue = [];
  const pending = new Set();
  const tasks = new Set();
  const settling = new Map();
  let running = 0;

  function track(promise) {
    tasks.add(promise);
    promise.finally(() => tasks.delete(promise)).catch(() => {});
    return promise;
  }

  const stores = { communityRepo, shareRepo, workspaceRepo, visibilityRepo };

  // 회원의 짧은 글은 트리에 달려 있지 않다. 글쓴이와 글만 댓글 모양으로 준다.
  async function loadPost(id, allowHidden) {
    const row = await postStoreOf(postStores, id)?.find({ productId, id });
    // 쓴 사람이 나만 보기로 돌린 것은 살피지 않는다.
    if (!row || ((row.hiddenAt || row.open === false) && !allowHidden)) return null;
    return { targetType: 'comment', post: true, share: { shareId: id, subjectId: row.subjectId, treeId: '' }, tree: null,
      comment: { id, body: row.text, updatedAt: row.updatedAt }, hidden: !!row.hiddenAt, publicTarget: !row.hiddenAt };
  }
  async function setPostHidden(loaded, hidden, actorSubjectId, reason, communityRepo) {
    const { id, body } = loaded.comment;
    const result = await postStoreOf(postStores, id).setHidden({ productId, id, hidden, at: new Date(now()).toISOString(), text: hidden ? body : null });
    if (result.changed) await communityRepo.recordAiModerationAudit({ productId, targetType: 'comment', targetId: id, action: hidden ? 'hide_comment' : 'restore_comment', actorSubjectId, reason });
    return { changed: result.changed === true };
  }

  async function loadTarget(targetType, shareId, targetId, allowHidden = false, repos = stores) {
    const { communityRepo, shareRepo, workspaceRepo, visibilityRepo } = repos;
    if (!TARGET_TYPES.has(targetType) || !idOf(shareId) || !idOf(targetId)) return null;
    if (postKindOf(targetId)) return targetType === 'comment' ? loadPost(targetId, allowHidden) : null;
    const share = await shareRepo.load({ productId, shareId });
    if (!share || share.status !== 'active') return null;
    let publication = null;
    if (visibilityRepo) {
      const getVisibility = visibilityRepo.getForModeration || visibilityRepo.get;
      const current = await getVisibility.call(visibilityRepo, { productId, subjectId: share.subjectId, treeId: share.treeId });
      if (current?.visibility !== 'public') return null;
      publication = current.version ?? current.updatedAt ?? null;
    }
    const treeHidden = await isHiddenShare(communityRepo, { productId, ...share });
    if (treeHidden && !allowHidden) return null;
    const stored = await workspaceRepo.load({ productId, subjectId: share.subjectId });
    const scan = stored ? readStoredDocument(stored.doc) : null;
    const source = scan?.state.trees.find(tree => tree.id === share.treeId);
    if (!source) return null;
    const hiddenIds = await hiddenMomentIds(communityRepo, { productId, subjectId: share.subjectId, treeId: share.treeId });
    const tree = projectPublicTree(source, allowHidden ? null : hiddenIds);
    const loaded = { targetType, share, tree, hidden: treeHidden, publicTarget: !treeHidden, revision: stored.revision, publication };
    if (targetType === 'share') return loaded;
    if (targetType === 'moment') {
      const moment = tree.moments.find(item => item.id === targetId);
      if (!moment) return null;
      const hidden = hiddenIds.has(targetId);
      return { ...loaded, moment, body: source.moments.find(item => item.id === targetId)?.note, hidden, publicTarget: !treeHidden && !hidden };
    }
    const getComment = communityRepo.getModerationComment || communityRepo.getComment;
    const comment = await getComment.call(communityRepo, { productId, commentId: targetId });
    if (!comment || comment.shareId !== shareId || comment.status === 'deleted'
      || (comment.status !== 'visible' && !(allowHidden && comment.status === 'hidden'))) return null;
    if (comment.targetKind === 'moment' && !tree.moments.some(moment => moment.id === comment.momentId)) return null;
    const parentHidden = comment.targetKind === 'moment' && hiddenIds.has(comment.momentId);
    return { ...loaded, comment, hidden: comment.status === 'hidden', publicTarget: !treeHidden && !parentHidden && comment.status === 'visible' };
  }

  // 예약·판단 실패를 조용히 끝내지 않는다: 대상 종류·id·오류 코드만 한 줄로 남긴다(본문·키는 넣지 않는다).
  function logModerationFailure(target, error) {
    const code = String(error?.code || error?.name || 'Error').replace(/[^\w.-]/g, '').slice(0, 80) || 'Error';
    console.error(JSON.stringify({
      event: 'ai_moderation_failed',
      targetType: String(target?.targetType || ''),
      targetId: String(target?.targetId || ''),
      code
    }));
  }

  function emit(target) {
    if (!enabled || !TARGET_TYPES.has(target.targetType)) return false;
    const identity = `${target.targetType}\0${target.shareId}\0${target.targetId}`;
    if (pending.has(identity)) return false;
    pending.add(identity);
    queue.push({ ...target, trigger: target.trigger === 'report' ? 'report' : 'publish', identity });
    pump();
    return true;
  }

  function pump() {
    while (enabled && running < maxConcurrent && queue.length) {
      const item = queue.shift();
      running += 1;
      const task = processTarget(item).catch((error) => logModerationFailure(item, error)).finally(() => {
        running -= 1;
        pending.delete(item.identity);
        pump();
      });
      track(task);
    }
  }

  async function applyHide(loaded, reason, actorSubjectId, communityRepo) {
    if (loaded.post) return setPostHidden(loaded, true, actorSubjectId, reason, communityRepo);
    const { share, targetType } = loaded;
    if (targetType === 'share') {
      return communityRepo.setShareHidden({ productId, shareId: share.shareId, hidden: true, actorSubjectId, reason });
    }
    if (targetType === 'moment') {
      return communityRepo.setMomentHidden({ productId, subjectId: share.subjectId, treeId: share.treeId, momentId: loaded.moment.id, hidden: true, actorSubjectId, reason });
    }
    const row = await communityRepo.deleteComment({ productId, commentId: loaded.comment.id, subjectId: actorSubjectId, admin: true, reason });
    return { changed: !!row };
  }

  // #2351 묶음 A: 사람이 확인 대기에서 되돌리면 숨김을 푼다(처리 기록은 저장소가 남긴다).
  async function applyRestore(loaded, actorSubjectId, reason, communityRepo) {
    if (loaded.post) return setPostHidden(loaded, false, actorSubjectId, reason, communityRepo);
    const { share, targetType } = loaded;
    if (targetType === 'share') {
      return communityRepo.setShareHidden({ productId, shareId: share.shareId, hidden: false, actorSubjectId, reason });
    }
    if (targetType === 'moment') {
      return communityRepo.setMomentHidden({ productId, subjectId: share.subjectId, treeId: share.treeId, momentId: loaded.moment.id, hidden: false, actorSubjectId, reason });
    }
    if (typeof communityRepo.restoreHiddenComment !== 'function') return { changed: false };
    const row = await communityRepo.restoreHiddenComment({ productId, commentId: loaded.comment.id, actorSubjectId, reason });
    return { changed: !!row };
  }

  async function afterHide(loaded) {
    if (loaded.targetType === 'comment') return;
    try { await refreshStageIndex(stageIndex, { productId, shareId: loaded.share.shareId }, shareRepo); } catch { /* 기존 숨김 판정은 유지한다 */ }
    try { await discoverProjection?.refreshSubject({ productId, subjectId: loaded.share.subjectId, treeId: loaded.share.treeId }); } catch { /* 저장된 숨김 판정은 유지한다 */ }
  }

  function targetScope(item, loaded) {
    return { productId, targetType: item.targetType, targetId: item.targetId,
      subjectId: loaded.share.subjectId, treeId: loaded.share.treeId, actorSubjectId: AI_MODERATION_ACTOR };
  }

  async function lastHuman(repo, scope) {
    if (repo.latestHumanModerationAudit) return repo.latestHumanModerationAudit(scope);
    const row = await repo.latestModerationAudit(scope);
    return row && row.actorSubjectId !== AI_MODERATION_ACTOR ? row : null;
  }

  async function moderationHistory(repo, scope, loaded) {
    const targets = [scope];
    if (loaded && scope.targetType !== 'share') targets.push({ ...scope, targetType: 'share', targetId: loaded.share.shareId });
    if (loaded?.comment?.targetKind === 'moment') targets.push({ ...scope, targetType: 'moment', targetId: loaded.comment.momentId });
    return Promise.all(targets.map(target => lastHuman(repo, target)));
  }

  function fingerprint(loaded, history) {
    const body = loaded.comment?.body ?? loaded.body ?? (loaded.tree.title || loaded.tree.subject);
    const hash = createHash('sha256').update(JSON.stringify([body, aiTarget(loaded)])).digest('hex');
    return JSON.stringify([hash, loaded.comment?.revision ?? loaded.comment?.updatedAt ?? loaded.revision ?? null, loaded.hidden,
      loaded.publication, history.map(human => human ? [human.id, human.action, human.changedAt, human.actorSubjectId] : 'none')]);
  }

  function withTarget(scope, work) {
    if (postKindOf(scope.targetId) || !communityRepo.withModerationTarget) return work({ ...stores, locked: true });
    return communityRepo.withModerationTarget(scope, repos => work({
      ...repos, visibilityRepo: visibilityRepo ? repos.visibilityRepo : null
    }));
  }

  // 두 판단 경로는 같은 짧은 거래를 쓴다. 원격 요청과 후속 색인 작업은 거래 밖이다.
  async function applyDecision(item, scope, before, decision, info) {
    return withTarget(scope, async repos => {
      const { communityRepo } = repos;
      const loaded = repos.locked && await loadTarget(item.targetType, item.shareId, item.targetId, true, repos);
      const history = await moderationHistory(communityRepo, scope, loaded);
      let state = decision.verdict === 'allow' ? 'allow' : decision.verdict === 'unavailable' ? 'error' : 'review';
      let auditDecision = decision;
      if (!loaded || loaded.share.subjectId !== scope.subjectId || loaded.share.treeId !== scope.treeId ||
        fingerprint(loaded, history) !== before || history[0] || !loaded.publicTarget) {
        state = 'review';
        auditDecision = { verdict: 'review', category: 'none', confidence: null };
      } else if (decision.verdict === 'hide' && autoHide) {
        const reason = auditReason({ ...info, ...decision, state: 'hidden' });
        const result = await applyHide(loaded, reason, AI_MODERATION_ACTOR, communityRepo);
        if (result?.changed) return { loaded, changed: true };
        state = 'review';
        auditDecision = { verdict: 'review', category: 'none', confidence: null };
      }
      await communityRepo.recordAiModerationAudit({ ...scope, action: 'dismissed',
        reason: auditReason({ ...info, ...auditDecision, state }) });
      return { changed: false, unavailable: auditDecision.verdict === 'unavailable', limited: auditDecision.verdict === 'limited' };
    });
  }

  async function processTarget(item) {
    let reserved = false;
    let finished = false;
    const attempt = makeId();
    let contentHash = '';
    let shareId = item.shareId;
    let treeId = '';
    try {
      const loaded = await loadTarget(item.targetType, item.shareId, item.targetId);
      if (!loaded) return;
      treeId = loaded.share.treeId;
      const payload = buildAiModerationPayload(aiTarget(loaded));
      // Chat 계약: 내용 칸 셋이 모두 비었거나 대상 id·종류가 계약 모양이 아니면 보내지 않는다. 판단 기록(대기)도 만들지 않는다.
      if (!TARGET_ID_PATTERN.test(payload.target.target_id) || !TARGET_TYPES.has(payload.target.target_type)
        || !(payload.target.title || payload.target.text || payload.target.video_title)) return;
      contentHash = createHash('sha256').update(JSON.stringify(payload.target)).digest('hex');
      const scope = targetScope(item, loaded);
      const latest = await communityRepo.latestModerationAudit(scope);
      const before = fingerprint(loaded, await moderationHistory(communityRepo, scope, loaded));
      const latestAi = typeof communityRepo.latestAiModerationAudit === 'function'
        ? await communityRepo.latestAiModerationAudit({ productId, targetType: item.targetType, targetId: item.targetId, actorSubjectId: AI_MODERATION_ACTOR })
        : (latest?.actorSubjectId === AI_MODERATION_ACTOR ? latest : null);
      const previous = latestAi ? readAiModerationReason(latestAi.reason) : null;
      if (!shouldStartAiModeration({ latest, previous, contentHash, trigger: item.trigger === 'report' ? 'report' : 'publish' })) return;

      const range = aiModerationDayRange(now());
      const reservationReason = auditReason({ attempt, state: 'judging', verdict: 'unavailable', contentHash, shareId, treeId });
      const reservation = await communityRepo.reserveAiModerationAttempt({
        productId,
        targetType: item.targetType,
        targetId: item.targetId,
        actorSubjectId: AI_MODERATION_ACTOR,
        reason: reservationReason,
        ...range,
        dailyLimit
      });
      if (!reservation.reserved) { emitUsage('ai_moderation_limit'); return; }
      reserved = true;
      emitUsage('ai_moderation');
      const decision = sanitizeAiModerationDecision(await decide(payload), payload.target.target_id);

      const result = await applyDecision(item, scope, before, decision, { attempt, contentHash, shareId, treeId });
      finished = true;
      if (result.unavailable) emitUsage('ai_moderation_unavailable');
      else if (result.limited) emitUsage('ai_moderation_limit');
      if (result.changed) await afterHide(result.loaded);
    } catch (error) {
      logModerationFailure(item, error);
      if (reserved && !finished) {
        emitUsage('ai_moderation_unavailable');
        try {
          await communityRepo.recordAiModerationAudit({
            productId, targetType: item.targetType, targetId: item.targetId, action: 'dismissed', actorSubjectId: AI_MODERATION_ACTOR,
            reason: auditReason({ attempt, state: 'error', verdict: 'unavailable', contentHash, shareId, treeId })
          });
        } catch { /* 원 저장 요청은 이미 성공했으므로 자동 판단 실패를 다시 던지지 않는다 */ }
      }
    }
  }

  const api = {
    reviewComment(row) {
      if (!row?.shareId || !row?.id) return false;
      return emit({ targetType: 'comment', shareId: row.shareId, targetId: row.id });
    },
    reviewReport(row) {
      if (!row?.shareId) return false;
      // #3063: 이야기책 신고를 트리(공유) 신고로 넘기지 않는다. 공유 숨김으로 이어지지 않는다.
      if (row.targetKind === 'story' || String(row.shareId).startsWith('sb.')) return false;
      if (postKindOf(row.shareId)) return !!postStoreOf(postStores, row.shareId) && emit({ targetType: 'comment', shareId: row.shareId, targetId: row.shareId, trigger: 'report' });
      if (row.targetKind === 'comment') return emit({ targetType: 'comment', shareId: row.shareId, targetId: row.commentId, trigger: 'report' });
      if (row.targetKind === 'moment') return emit({ targetType: 'moment', shareId: row.shareId, targetId: row.momentId, trigger: 'report' });
      return emit({ targetType: 'share', shareId: row.shareId, targetId: row.shareId, trigger: 'report' });
    },
    /** 짧은 글을 새로 보이거나 고친 뒤. 잠잠해진 뒤 한 번만 살핀다. */
    reviewPost(id) {
      if (!enabled || !postStoreOf(postStores, id)) return false;
      const wait = () => {
        clearTimeout(settling.get(id));
        // 앞의 판단이 아직 도는 중이면 새 글을 놓치지 않게 한 번 더 기다린다.
        const timer = setTimeout(() => { settling.delete(id); if (!emit({ targetType: 'comment', shareId: id, targetId: id })) wait(); }, postSettleMs);
        timer.unref?.();
        settling.set(id, timer);
      };
      wait();
      return true;
    },
    reviewPublicTree(shareId) {
      if (!enabled || !shareId) return Promise.resolve(false);
      return track((async () => {
        const loaded = await loadTarget('share', shareId, shareId).catch((error) => { logModerationFailure({ targetType: 'share', targetId: shareId }, error); return null; });
        if (!loaded) return false;
        emit({ targetType: 'share', shareId, targetId: shareId });
        for (const moment of loaded.tree.moments) emit({ targetType: 'moment', shareId, targetId: moment.id });
        return true;
      })().catch((error) => { logModerationFailure({ targetType: 'share', targetId: shareId }, error); return false; }));
    },
    reviewOwnerPublicTrees(subjectId, changedTreeIds = null) {
      if (!enabled || !subjectId || (changedTreeIds && !changedTreeIds.length)) return Promise.resolve(false);
      return track((async () => {
        const wanted = changedTreeIds ? new Set(changedTreeIds) : null;
        const rows = await shareRepo.list({ productId, subjectId, activeOnly: true });
        const selected = new Map();
        for (const share of rows) {
          if (share.status !== 'active' || (wanted && !wanted.has(share.treeId)) || selected.has(share.treeId)) continue;
          selected.set(share.treeId, share);
        }
        for (const share of selected.values()) await api.reviewPublicTree(share.shareId);
        return selected.size > 0;
      })().catch((error) => { logModerationFailure({ targetType: 'owner', targetId: subjectId }, error); return false; }));
    },
    async listReviews({ limit = 100 } = {}) {
      if (typeof communityRepo.listLatestAiModerationAudits !== 'function') return [];
      const rows = await communityRepo.listLatestAiModerationAudits({ productId, actorSubjectId: AI_MODERATION_ACTOR, limit });
      const items = [];
      for (const row of rows) {
        const data = readAiModerationReason(row.reason);
        if (!data || data.state === 'allow' || !data.shareId) continue;
        const loaded = await loadTarget(row.targetType, data.shareId, row.targetId, true).catch(() => null);
        if (!loaded) continue;
        if (loaded.hidden && data.state !== 'hidden') continue;
        const autoHidden = data.state === 'hidden' && loaded.hidden === true;
        if (!autoHidden && !['judging', 'review', 'error'].includes(data.state)) continue;
        items.push({
          targetType: row.targetType,
          targetId: row.targetId,
          shareId: data.shareId,
          state: autoHidden ? 'auto_hidden' : 'review',
          source: 'ai_auto',
          actorLabel: AI_MODERATION_ACTOR_LABEL,
          verdict: data.verdict,
          category: data.category,
          confidence: data.confidence,
          changedAt: row.changedAt || null,
          target: buildAiModerationPayload(aiTarget(loaded)).target
        });
      }
      return items;
    },
    async resolveReview({ targetType, targetId, actorSubjectId, reason = '', action = 'keep' }) {
      if (!TARGET_TYPES.has(targetType)) return null;
      if (!['keep', 'hide', 'restore'].includes(action)) return null;
      const target = { productId, targetType, targetId };
      const initial = await communityRepo.latestModerationAudit(target);
      if (initial?.actorSubjectId !== AI_MODERATION_ACTOR) return null;
      const initialData = readAiModerationReason(initial.reason);
      if (!initialData || initialData.state === 'allow') return null;
      const share = postKindOf(targetId) ? (await loadPost(targetId, true))?.share : await shareRepo.load({ productId, shareId: initialData.shareId });
      if (!share) return null;
      const scope = targetScope(target, { share });
      const note = text(reason, 500) || null;
      const outcome = await withTarget(scope, async repos => {
        if (!repos.locked) return null;
        const { communityRepo } = repos;
        const latest = await communityRepo.latestModerationAudit(target);
        if (latest?.actorSubjectId !== AI_MODERATION_ACTOR) return null;
        const data = readAiModerationReason(latest.reason);
        if (!data || data.state === 'allow' || data.shareId !== initialData.shareId) return null;
        const loaded = await loadTarget(targetType, data.shareId, targetId, true, repos);
        let change;
        if (action === 'hide' && loaded && !loaded.hidden) change = await applyHide(loaded, note, actorSubjectId, communityRepo);
        if (action === 'restore' && loaded?.hidden) change = await applyRestore(loaded, actorSubjectId, note, communityRepo);
        const hidden = data.state === 'hidden';
        await communityRepo.recordAiModerationAudit({
          ...target, action: hidden && action !== 'restore' ? 'resolved' : 'dismissed', actorSubjectId, reason: note
        });
        return { loaded, changed: change?.changed === true, result: {
          targetType, targetId, resolved: true, action, state: data.state,
          hidden: action === 'restore' ? false : action === 'hide' ? true : hidden, shareId: data.shareId
        } };
      });
      if (outcome?.changed) await afterHide(outcome.loaded);
      return outcome?.result ?? null;
    },
    async waitForIdle() {
      while (tasks.size || queue.length) await Promise.allSettled([...tasks]);
    }
  };
  return api;
}

export function assertAiReviewTarget(targetType, targetId) {
  if (!TARGET_TYPES.has(targetType) || !idOf(targetId)) throw new ApiError(404, 'ai_review_not_found', '확인할 판단을 찾을 수 없어요.');
}
