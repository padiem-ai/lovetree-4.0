import {readStoredDocument} from './workspace-service.js';
import {projectPublicTree} from './public-projection.js';
import {hiddenMomentIdsForTrees} from './hidden-moments.js';
import {sanctionNoticeText, sanctionNewsEvents} from './member-sanctions.js';
import {ApiError} from './errors.js';
import {parsePrincipal} from './principal.js';
import {aiHideMaskFor,normalizeHideAi} from './ai-reaction-settings.js';
import {loadPublicHandles, publicFace, publicFaces} from './public-comment.js';

// #1098 3단계 — 내 소식 서버 규칙(이번엔 서버만 — 상단 계정 단추 점·목록 창 화면은 다른 작업이 맡는다).
//  · 내 트리(공유 행)와 그 순간에 새로 남겨진 ♡·댓글·담기를 하루(KST) 단위로 묶어 한 줄로 내려준다.
//    같은 날 같은 순간의 ♡ 5개는 한 줄이다(화면에서 '♡ 5'로 보인다).
//  · 목록을 열면 그 시점까지 읽음으로 본다 — 계정별 마지막 읽은 시각 한 줄만 저장한다(새 표, 덧붙이기 마이그레이션).
//  · 시험 계정이 남긴 것은 소식도 안 읽은 수도 아니다. 내가 내 트리에 남긴 것도 아니다. 숨김·삭제된 댓글도 아니다.
//  · AI 명예회원이 남긴 것은 줄마다 aiCount 로 구분한다(내부 계정 정보는 내리지 않는다).
//  · 메일·푸시는 보내지 않는다(이슈 #1098 결정).
//  · 소식의 ♡는 heart 하나다 — 반응 표의 나머지 여섯 종은 소식이 아니다(순간 반응과 같은 판정).
//  · #2840: 나를 팔로우한 사람도 소식 줄(follow)이다 — 팔로우 표의 created_at 을 그대로 쓴다(새 표 없음).
//    같은 사람은 최근 한 줄이고(끊으면 행이 사라지고 다시 팔로우하면 새 시각 한 줄), 공개 아이디만 내린다.
const NO_STORE = {'cache-control': 'no-store, max-age=0', pragma: 'no-cache', 'x-content-type-options': 'nosniff'};
// 한 번에 내려주는 소식 줄 상한 — 순간 댓글 목록과 같은 50. 요청 파라미터로 늘리지 않는다.
const NEWS_LINE_LIMIT = 50;
const NEWS_ACTOR_LIMIT = 3;

function publicLine(line, owner, handles, ownerId = null) {
  const actors = line.actorSubjectIds || [];
  const shown = actors.filter(id => handles.get(id)).slice(0, NEWS_ACTOR_LIMIT), actorHandles = shown.map(id => handles.get(id));
  // #3213: 줄에 나온 별명의 캐릭터만 곁들인다(별명 → 캐릭터). 고른 사람이 없으면 칸이 없다.
  const faces = line.kind !== 'sanction' ? publicFaces(handles, shown) : {};
  return {
    id: line.id,
    day: line.day,
    kind: line.kind,
    targetKind: line.targetKind,
    shareId: line.shareId,
    treeId: line.treeId,
    momentId: line.momentId,
    count: line.count,
    aiCount: line.aiCount,
    lastAt: line.lastAt,
    ...((line.kind === 'comment' || line.kind === 'reply' || line.kind === 'sanction') ? {lastBody: line.lastBody} : {}),
    ...((line.kind === 'comment' || line.kind === 'reply') ? {commentId: line.commentId || ''} : {}),
    ...(line.kind === 'discovery' && line.discoveryId ? {discoveryId: line.discoveryId, title: line.title || '', video: line.video || ''} : {}),
    // #2351 3단계 보완: 제재 줄은 화면 사전이 문구를 만들 재료를 함께 준다(lastBody는 옛 화면용 한국어 한 줄).
    ...(line.kind === 'sanction' && line.sanction ? {sanction: line.sanction} : {}),
    ...(owner ? {owner: {handle: owner, ...publicFace(handles, ownerId)}} : {}),
    ...(line.kind !== 'sanction' ? {actorHandles, otherActorCount: actors.length - actorHandles.length} : {}),
    ...(Object.keys(faces).length ? {faces} : {})
  };
}

export function createMyNewsService({communityRepo, workspaceRepo, productId, now = () => Date.now(), shareRepo = null, handleRepo = null, discoveryRepo = null}) {
  // #2249: 내 소식 목록을 여는 사람이 곧 주인이다 — 그 사람의 설정에서 숨길 종류를 정한다(설정을 못 읽으면 숨기지 않는다).
  async function aiHideFor(subjectId) {
    if (typeof communityRepo.getAiReactionSettings !== 'function') return normalizeHideAi(false);
    return aiHideMaskFor(await communityRepo.getAiReactionSettings({productId, subjectId}));
  }
  // #1443: 남의 트리에서 받은 답글 줄에만 그 트리 주인의 공개 아이디를 붙인다(개인 페이지 입구).
  // 줄은 이미 공개·차단 조건을 통과했다. 댓글 작성자와 트리 주인의 아이디를 한 번에 읽는다.
  async function replyOwnerIds(subjectId, lines) {
    const shareIds = [...new Set(lines.filter(line => line.kind === 'reply' && line.shareId).map(line => line.shareId))];
    if (!shareIds.length || typeof shareRepo?.load !== 'function') return new Map();
    try {
      const rows = await Promise.all(shareIds.map(shareId => shareRepo.load({productId, shareId})));
      return new Map(rows.filter(row => row && row.subjectId !== subjectId).map(row => [row.shareId, row.subjectId]));
    } catch { return new Map(); }
  }
  async function visibleTargets(subjectId) {
    const stored = await workspaceRepo.load({productId, subjectId});
    const trees = stored && readStoredDocument(stored.doc)?.state.trees;
    // #2351: 숨긴 순간은 공개에서 빠지므로 그 순간 알림도 없다(판정 표는 한 번에 읽는다).
    const hiddenByTree = await hiddenMomentIdsForTrees(communityRepo, {
      productId, trees: (trees || []).map(source => ({ subjectId, treeId: source.id }))
    });
    return Object.fromEntries((trees || []).map(source => {
      const tree = projectPublicTree(source, hiddenByTree.get(`${subjectId}\0${source.id}`));
      return [tree.id, tree.moments.map(moment => moment.id)];
    }));
  }
  // #2351 3단계: 제재 소식 줄 — 제재 행을 한 줄씩 덧붙인다(표가 없는 구간에서는 없음).
  // 보완: 시작·기간 끝(저절로 풀림)·풀림·이의 신청 결과를 각각 한 줄로. 끝 줄은 끝난 시각에 생겨 그때 안 읽은 수에 든다.
  async function sanctionLines(subjectId) {
    if (typeof communityRepo?.listSanctions !== 'function') return [];
    let rows = [];
    let appeals = [];
    try {
      rows = await communityRepo.listSanctions({ productId, subjectId });
      if (typeof communityRepo.listAppeals === 'function') appeals = await communityRepo.listAppeals({ productId, subjectId, limit: NEWS_LINE_LIMIT });
    } catch (error) {
      if (error && (error.code === '42P01' || error.code === '42703')) return [];
      throw error;
    }
    return sanctionNewsEvents(rows, appeals, now()).map(event => {
      // #2351 후속: 시작 줄에는 이의 신청 상태(검토 중·받아들여짐·거절됨)와 거절 사유만 함께 준다(다른 사람 정보는 넣지 않는다).
      const ownAppeal = event.phase === 'start' ? appeals.find(appeal => appeal.sanctionId === event.sanctionId) : null;
      return {
      id: event.id,
      day: new Date(new Date(event.at).getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10),
      kind: 'sanction',
      targetKind: 'member',
      shareId: '',
      treeId: '',
      momentId: '',
      count: 1,
      aiCount: 0,
      lastAt: event.at,
      lastBody: sanctionNoticeText({ kind: event.kind, endsAt: event.endsAt, reason: event.reason }, event.phase),
      // #2351 대표 결정 D6(12-13): 제재 하나에 이의 신청은 1회 — 이미 낸 제재는 화면에서도 다시 열지 않게 표를 함께 준다.
      sanction: { phase: event.phase, kind: event.kind, endsAt: event.endsAt, reason: event.reason, sanctionId: event.sanctionId, appealUsed: !!ownAppeal, ...(ownAppeal ? { appealStatus: ownAppeal.status, ...(ownAppeal.status === 'rejected' ? { appealReason: ownAppeal.decisionReason || null } : {}) } : {}) }
      };
    });
  }
  // #3135 처리 시각만 쓴다. 같은 시각에 끝난 여러 건도 하나씩 구별한다.
  async function reportLines(subjectId, v51) {
    if (!v51) return [];
    const times = await communityRepo.reportNewsTimes({productId, subjectId, limit: NEWS_LINE_LIMIT});
    let same = 0;
    return times.map((lastAt, i) => {
      same = lastAt === times[i - 1] ? same + 1 : 0;
      return {id: `report|${lastAt}|${same}`, kind: 'report', lastAt, lastBody: '신고를 확인했어요.'};
    });
  }
  return {
    // 목록을 여는 순간이 곧 읽음이다 — 먼저 읽은 시각을 남기고 목록을 읽는다. lastReadAt 은 저장된 시각(동시에
    // 연 다른 창이 더 새 시각을 남겼다면 그 시각)이다.
    async list(subjectId, {v51 = false} = {}) {
      const at = new Date(now()).toISOString();
      const lastReadAt = await communityRepo.markNewsRead({productId, subjectId, at});
      // #2246·#2249: 막은 종류의 AI 소식 줄을 숨긴다(안 받음=전부, 댓글은 빼기=댓글·답글만; 지우지 않는다 — 다시 켜면 돌아온다).
      const hideAi = await aiHideFor(subjectId);
      const [existingLines, sanctionRows, reportRows] = await Promise.all([
        communityRepo.listMyNewsLines({productId, subjectId, limit: NEWS_LINE_LIMIT, targets: await visibleTargets(subjectId), hideAi, v51}),
        sanctionLines(subjectId),
        reportLines(subjectId, v51)
      ]);
      // 5.1 발견 소식은 지금 있는 발견만 보여 주고, 제목·영상 번호는 발견 표에서 바로 읽는다.
      let sourceLines = existingLines;
      if (v51) {
        sourceLines = [];
        for (const line of existingLines) {
          if (line.kind !== 'discovery') { sourceLines.push(line); continue; }
          let found = null;
          if (typeof discoveryRepo?.find === 'function') {
            try { found = await discoveryRepo.find({productId, discoveryId: line.discoveryId}); } catch { found = null; }
            if (!found || (found.subjectId && found.subjectId !== subjectId)) continue;
          }
          sourceLines.push({
            ...line,
            discoveryId: found?.discoveryId ?? line.discoveryId ?? '',
            title: found?.title ?? line.title ?? '',
            video: found?.videoId ?? line.video ?? ''
          });
        }
      }
      const lines = [...sourceLines, ...sanctionRows, ...reportRows]
        .sort((a, b) => String(b.lastAt).localeCompare(String(a.lastAt)))
        .slice(0, NEWS_LINE_LIMIT);
      const owners = await replyOwnerIds(subjectId, lines);
      const handles = await loadPublicHandles(handleRepo, productId, [...owners.values(), ...lines.flatMap(line => line.actorSubjectIds || [])]);
      return {lines: lines.map(line => line.kind === 'report' ? line : publicLine(line, line.kind === 'reply' ? handles.get(owners.get(line.shareId)) : null, handles, owners.get(line.shareId))), lastReadAt: lastReadAt ?? at};
    },
    // #2711: 서재 책 아래 새 반응 — 트리별·종류별 사건 수를 한 번에 센다(책마다 따로 묻지 않는다).
    // 기준 시각은 트리마다 고른다: 전역 읽음(lovetree_community_my_news_reads.last_read_at)과
    // 기기에서 알려 준 책 열람 시각(cutoffs) 중 늦은 쪽. 새 표는 만들지 않는다 — 책 열람 시각은
    // 읽기 위치와 같은 기기 저장 패턴이고, 서버는 시각만 받아 경계로 쓴다.
    async treeCounts(subjectId, cutoffs = {}) {
      const after = await communityRepo.lastNewsReadAt({productId, subjectId});
      if (typeof communityRepo.treeNewsCounts !== 'function') return {trees: {}, lastReadAt: after};
      const hideAi = await aiHideFor(subjectId);
      const targets = await visibleTargets(subjectId);
      const afterTime = after ? Date.parse(after) : null;
      const effective = {};
      for (const treeId of Object.keys(targets)) {
        const raw = cutoffs && typeof cutoffs === 'object' ? cutoffs[treeId] : null;
        const client = typeof raw === 'string' ? Date.parse(raw) : NaN;
        const best = Number.isFinite(client) && Number.isFinite(afterTime) ? Math.max(client, afterTime)
          : Number.isFinite(client) ? client : afterTime;
        effective[treeId] = Number.isFinite(best) ? new Date(best).toISOString() : null;
      }
      const trees = await communityRepo.treeNewsCounts({productId, subjectId, afterByTree: effective, targets, hideAi});
      return {trees, lastReadAt: after};
    },
    // 상단 계정 단추의 점 — 목록을 열지 않고도 안 읽은 줄 수를 센다. 읽음 표시는 여기서 하지 않는다.
    // kinds 를 물으면 종류별 수를 함께 준다(#3213 끈 종류를 화면이 뺀다). 전체 수는 전과 같다.
    async unread(subjectId, {kinds = false, v51 = false} = {}) {
      const after = await communityRepo.lastNewsReadAt({productId, subjectId});
      const hideAi = await aiHideFor(subjectId);
      const input = {productId, subjectId, after, targets: await visibleTargets(subjectId), hideAi, v51};
      const byKind = kinds ? await communityRepo.unreadNewsByKind(input) : null;
      const base = byKind ? Object.values(byKind).reduce((sum, n) => sum + n, 0) : await communityRepo.unreadNewsCount(input);
      const [sanctions, report] = await Promise.all([
        sanctionLines(subjectId),
        v51 ? communityRepo.unreadReportNewsCount({productId, subjectId, after}) : 0
      ]);
      const sanction = sanctions.filter(line => !after || Date.parse(line.lastAt) > Date.parse(after)).length;
      return {unreadCount: base + sanction + report, ...(byKind ? {kinds: {
        ...byKind, ...(sanction ? {sanction} : {}), ...(report ? {report} : {})
      }} : {})};
    }
  };
}

// 내 소식 경로만 맡는 핸들러. 나머지 경로는 null로 돌려 기존 커뮤니티 핸들러(순간 → 트리)가 그대로 판정한다 —
// 기존 핸들러들은 이 파일을 모른다(최소 결합, moment 핸들러와 같은 구조).
export function createMyNewsHandler({authenticate, service, productId, fallback = null}) {
  async function principal(request) {
    try {
      return parsePrincipal(await authenticate(request), productId);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(503, 'auth_unavailable', '로그인 연결에 문제가 생겼어요.');
    }
  }
  async function handle(request) {
    const path = String(request?.path || '');
    const method = request?.method || 'GET';
    // #2711: 트리별 새 반응 집계는 기준 시각 묶음을 실어 보내야 해서 POST로만 받는다(읽기 전용 계산 — 아무것도 쓰지 않는다).
    if (path === '/api/community/my-news/tree-counts') {
      if (method !== 'POST') return null;
      const who = await principal(request);
      let body = {};
      try { body = typeof request.body === 'string' ? JSON.parse(request.body || '{}') : (request.body || {}); } catch { body = {}; }
      return {status: 200, body: await service.treeCounts(who.subjectId, body?.cutoffs || {}), headers: NO_STORE};
    }
    if (path !== '/api/community/my-news' && path !== '/api/community/my-news/unread-count') return null;
    if (method !== 'GET') return null; // 읽기 전용 — 다른 메서드는 기존 커뮤니티 길로 넘긴다.
    const who = await principal(request);
    const v51 = request.query?.get?.('v51') === '1';
    if (path === '/api/community/my-news/unread-count') {
      return {status: 200, body: await service.unread(who.subjectId, {v51, kinds: request.query?.get?.('kinds') === '1'}), headers: NO_STORE};
    }
    return {status: 200, body: await service.list(who.subjectId, {v51}), headers: NO_STORE};
  }
  return async (request) => {
    try {
      const mine = await handle(request);
      if (mine) return mine;
      // 폴백(순간 → 트리 커뮤니티)이 던지는 판정(예: 모르는 경로 404)도 여기서 응답으로 바꾼다 —
      // moment 핸들러는 자기 폴백의 예외를 감싸지 않으므로, 사슬의 맨 앞에서 한 번만 바꾸면 된다.
      return fallback ? await fallback(request) : null;
    } catch (error) {
      if (error instanceof ApiError) return {status: error.status, body: {error: {code: error.code, message: error.message, ...(error.details || {})}}, headers: NO_STORE};
      console.error('[lovetree-my-news] request failed', {path: request?.path, method: request?.method});
      return {status: 500, body: {error: {code: 'internal_error', message: '서버에서 처리하지 못했어요.'}}, headers: NO_STORE};
    }
  };
}
