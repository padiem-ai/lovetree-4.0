import { EMOTIONS } from '../public/v41/domain.mjs';
import { youtubeIdFrom } from '../public/v41/youtube-id.mjs';
import {
  SCOUT_CATALOG_VERSION,
  SCOUT_TIMEOUT_MS,
  requestScoutDraft,
  requestGenericScoutDraft,
  scoutTagCandidateList,
  toB14TagCandidates
} from './scout-draft.js';
import { sanitizeVideoAutoTags } from './db/video-auto-tags-postgres.js';
import { assistUserHash } from './ai-assist.js';

// #2369: 밤 일괄 처리의 핵심 — 영상마다 한 번만 묻고 결과를 함께 쓴다.
// 회원 문서에서는 영상 id만 뽑고, AI에는 videos.list 원제목·원채널만 보낸다. 회원 id·트리 이름·고친 제목은 다루지 않는다.
export const VIDEO_AUTO_TAG_NIGHTLY_MAX_DEFAULT = 30;
export const VIDEO_AUTO_TAG_RUN_MAX_MS = 20 * 60 * 1000;
export const VIDEO_AUTO_TAG_MAX_ATTEMPTS = 3;

/** 회원 문서 하나에서 영상 id만 모은다(제목·글 내용은 읽지 않는다). */
export function collectVideoIdsFromDoc(doc, into = new Set()) {
  const trees = Array.isArray(doc?.trees) ? doc.trees : [];
  for (const tree of trees) {
    const moments = Array.isArray(tree?.moments) ? tree.moments : [];
    for (const moment of moments) {
      const videoId = youtubeIdFrom(moment?.url || moment?.externalUrl || '');
      if (videoId) into.add(videoId);
    }
  }
  return into;
}

export function parseNightlyMax(value) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return VIDEO_AUTO_TAG_NIGHTLY_MAX_DEFAULT;
  return Math.min(parsed, 1000);
}

/**
 * 밤 일괄 처리 한 번. 스위치가 꺼져 있으면 아무것도 묻지 않고 건수만 돌려준다.
 * 한 번에 하나씩 차례로 처리하며(1~2개씩), 하룻밤 상한과 실행 시간 상한에서 멈춘다.
 * 반환값은 건수만 담는다 — 영상 제목·회원 정보는 넣지 않는다.
 */
export async function runVideoAutoTagsBatch({
  enabled = false,
  videoIds = [],
  repo,
  draftUrl = '',
  draftKey = '',
  genericEnabled = false,
  genericUrl = '',
  genericKey = '',
  userHashSecret = '',
  genericTimeoutMs,
  fetchImpl,
  youtubeVideos,
  nightlyMax = VIDEO_AUTO_TAG_NIGHTLY_MAX_DEFAULT,
  maxRunMs = VIDEO_AUTO_TAG_RUN_MAX_MS,
  timeoutMs = SCOUT_TIMEOUT_MS,
  catalogVersion = SCOUT_CATALOG_VERSION,
  now = () => new Date()
} = {}) {
  const counts = { enqueued: 0, asked: 0, saved: 0, failed: 0, noTitle: 0 };
  if (!enabled) return { disabled: true, ...counts };
  if (!repo || typeof youtubeVideos !== 'function') return { disabled: false, configMissing: true, ...counts };
  const ids = [...new Set((Array.isArray(videoIds) ? videoIds : []).filter((id) => typeof id === 'string' && id.trim()))];
  const startedAt = new Date(now()).getTime();
  const max = parseNightlyMax(nightlyMax);
  const budgetMs = Number.isFinite(maxRunMs) && maxRunMs > 0 ? maxRunMs : VIDEO_AUTO_TAG_RUN_MAX_MS;
  for (const videoId of ids) {
    await repo.ensurePending(videoId, { catalogVersion, now: now() });
    counts.enqueued += 1;
  }
  while (counts.asked < max) {
    if (new Date(now()).getTime() - startedAt >= budgetMs) break;
    const due = await repo.listDue({ now: now(), limit: 1, catalogVersion });
    const row = due?.[0];
    if (!row?.videoId) break;
    // 카탈로그가 바뀐 행은 처음부터 다시 묻는다(시도 횟수도 되돌린다).
    const current = row.catalogVersion === catalogVersion
      ? row
      : await repo.ensurePending(row.videoId, { catalogVersion, now: now() });
    if (!current?.videoId) break;
    counts.asked += 1;
    let info = null;
    try {
      const found = await youtubeVideos([current.videoId]);
      info = Array.isArray(found) ? found[0] : null;
    } catch { info = null; }
    const title = typeof info?.title === 'string' ? info.title.trim() : '';
    if (!title) {
      counts.noTitle += 1;
      counts.failed += 1;
      await repo.recordFailure({ videoId: current.videoId, catalogVersion, now: now() });
      continue;
    }
    const channel = typeof info.channelTitle === 'string' ? info.channelTitle.trim().slice(0, 120) : '';
    const candidates = scoutTagCandidateList({ title, channel, knownTags: [] });
    const payload = {
      video: { id: current.videoId, title, channel },
      tag_candidates: candidates,
      tag_catalog_version: catalogVersion,
      emotion_choices: [...EMOTIONS],
      locale: 'ko'
    };
    const draft = genericEnabled
      ? await requestGenericScoutDraft({ url: genericUrl, key: genericKey, userHash: userHashSecret ? assistUserHash('scout-video-batch', userHashSecret) : '', timeoutMs: genericTimeoutMs, fetchImpl, payload })
      : await requestScoutDraft({ url: draftUrl, key: draftKey, timeoutMs, fetchImpl, payload });
    if (draft.status === 'ok' || draft.status === 'partial') {
      const { wire, byWireKey } = toB14TagCandidates(candidates);
      const wireByKey = new Map(wire.map((item) => [item.key, item]));
      const wireByOriginal = new Map(
        [...byWireKey.entries()].map(([wireKey, original]) => [original, wireByKey.get(wireKey)])
      );
      const stored = sanitizeVideoAutoTags(
        (draft.tags || []).map((tag) => wireByOriginal.get(tag)).filter(Boolean)
      );
      await repo.saveResult({ videoId: current.videoId, tags: stored, catalogVersion, now: now() });
      counts.saved += 1;
    } else {
      counts.failed += 1;
      await repo.recordFailure({ videoId: current.videoId, catalogVersion, now: now() });
    }
  }
  return { disabled: false, ...counts };
}
