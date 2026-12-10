/**
 * 운영센터 전체 숫자의 메모리 모형 (#655 2차). 테스트 전용이다.
 *
 * PostgreSQL 판(`server/db/stats-postgres.js`)과 **같은 뜻**으로 세도록 맞춰 두었다 —
 * 계정·트리·순간·공개 트리·둘러보기 소개·AI 명예회원 가르기·최근 창(window) 판정이 모두 같은 규칙이다.
 * 계정은 인증된 요청과 이전 메일 기록에서 모은다. 가장 이른 시각이 집계 기간에 들면 새 계정이다.
 * 여기 통과가 PostgreSQL 검증은 아니다(실제 SQL 은 필수 검사 'PostgreSQL 저장·로그인 상태 검증'이 본다).
 *
 * 세는 근거는 이미 시험들이 쓰는 메모리 저장소 그대로다 — 저장 경로로 실제로 쌓은 문서·공유 행·
 * 고객 글·역할을 읽어 센다(숫자를 손으로 넣지 않는다).
 */

import { DISCOVER_MIN_MOMENTS } from '../db/social-visibility-sql.js';

const DAY_MS = 24 * 60 * 60 * 1000;

const subjectOf = (row) => String(row?.subjectId ?? '');
const atOf = (value) => {
  const time = Date.parse(String(value ?? ''));
  return Number.isFinite(time) ? time : null;
};

export function createMemoryStatsRepo({
  workspaceRepo, shareRepo, accountRepo = null, accountSeen = null, roleStore = null, visibilityRepo = null, discoverRepo = null, communityRepo = null
} = {}) {
  if (!workspaceRepo || typeof workspaceRepo.documents !== 'function') throw new Error('workspaceRepo.documents 가 필요합니다.');
  if (!shareRepo || typeof shareRepo.allForProduct !== 'function') throw new Error('shareRepo.allForProduct 가 필요합니다.');

  return {
    async aggregate({ productId, since, now = null } = {}) {
      const sinceMs = atOf(since);
      const documents = await workspaceRepo.documents({ productId });
      const allShares = await shareRepo.allForProduct({ productId });
      const shares = allShares.filter((row) => row?.status === 'active');
      const roles = roleStore?.list ? await roleStore.list({ productId }) : [];
      const openTrees = visibilityRepo?.publicTrees ? await visibilityRepo.publicTrees({ productId }) : null;
      const hiddenShares = communityRepo?.inspect ? new Set(communityRepo.inspect().hiddenShares ?? []) : new Set();

      const aiSubjects = new Set(roles.filter((row) => row?.role === 'ai_customer').map(subjectOf).filter(Boolean));
      // 시험 계정(role='tester', #671) — 레인 시험 계정을 '실제 사용자'와 갈라 센다. AI 와 겹치면 AI 로 센다.
      const testerSubjects = new Set(roles.filter((row) => row?.role === 'tester').map(subjectOf).filter(Boolean));
      const where = (row) => (aiSubjects.has(subjectOf(row)) ? 'Ai' : (testerSubjects.has(subjectOf(row)) ? 'Tester' : 'Real'));
      const publicKeys = openTrees ? new Set(openTrees.map((row) => `${subjectOf(row)}\u0000${row.treeId}`)) : null;

      const totals = {
        accountsReal: 0, accountsAi: 0, accountsTester: 0, accountsNewReal: 0, accountsNewAi: 0, accountsNewTester: 0,
        treesReal: 0, treesAi: 0, treesTester: 0,
        momentsReal: 0, momentsAi: 0, momentsTester: 0,
        momentsNewReal: 0, momentsNewAi: 0, momentsNewTester: 0,
        publicReal: 0, publicAi: 0, publicTester: 0,
        featuredReal: 0, featuredAi: 0, featuredTester: 0
      };
      for (const document of documents) {
        const trees = Array.isArray(document?.doc?.trees) ? document.doc.trees : [];
        let moments = 0;
        let momentsSince = 0;
        for (const tree of trees) {
          const list = Array.isArray(tree?.moments) ? tree.moments : [];
          moments += list.length;
          for (const moment of list) {
            const created = atOf(moment?.createdAt);
            if (created !== null && sinceMs !== null && created >= sinceMs) momentsSince += 1;
          }
        }
        totals['trees' + where(document)] += trees.length;
        totals['moments' + where(document)] += moments;
        totals['momentsNew' + where(document)] += momentsSince;
      }

      const legacy = await accountRepo?.accounts?.({ productId }) ?? [];
      const accounts = new Map(legacy.map(row => [row.subjectId, atOf(row.createdAt)]));
      // #2407: 접속자는 마지막으로 본 시각(lastSeenAt)으로 센다 — 오늘 / 창 안.
      const nowMs = atOf(now ?? since);
      const dayStartMs = nowMs === null ? null : Date.parse(new Date(nowMs).toISOString().slice(0, 10) + 'T00:00:00.000Z');
      let activeToday = 0;
      let activeWindow = 0;
      for (const row of await accountSeen?.listRecent({ productId }) ?? []) {
        const prior = accounts.get(row.subjectId);
        const observed = atOf(row.firstSeenAt);
        accounts.set(row.subjectId, prior == null || observed == null ? prior ?? observed : Math.min(prior, observed));
        const last = atOf(row.lastSeenAt);
        if (last !== null && dayStartMs !== null && last >= dayStartMs) activeToday += 1;
        if (last !== null && sinceMs !== null && last >= sinceMs) activeWindow += 1;
      }
      for (const [subjectId, created] of accounts) {
        const group = where({ subjectId });
        totals['accounts' + group] += 1;
        if (created !== null && sinceMs !== null && created >= sinceMs) totals['accountsNew' + group] += 1;
      }

      // 공개 트리 = 활성 공유 행이 있고 비공개가 아닌 트리(중복 제거). 둘러보기 소개는 같은 조건에
      // 순간 최소 수 이상 + 소개 켬(2026-11-16 대표 결정 — 기본 꺼짐) + 숨김 없음 — discovery SQL 과 같은 뜻.
      // #743: 펼침 내역의 제목 목록(최대 20)이 같은 근거를 쓰게 — 지도 값에 갈래 이름과 트리 제목을 함께 둔다.
      const publicTrees = new Map();
      const featuredTrees = new Map();
      const treeTitleOf = (subjectId, treeId) => {
        const document = documents.find((entry) => subjectOf(entry) === subjectId);
        const tree = document && (Array.isArray(document?.doc?.trees) ? document.doc.trees : []).find((t) => String(t?.id ?? '') === String(treeId));
        return String(tree?.title || tree?.subject || '').trim();
      };
      for (const share of shares) {
        const key = `${subjectOf(share)}\u0000${share.treeId}`;
        if (publicKeys && !publicKeys.has(key)) continue;
        publicTrees.set(key, { group: where(share), title: treeTitleOf(subjectOf(share), share.treeId) });
        const discoverOn = discoverRepo ? await discoverRepo.isOn(productId, subjectOf(share), share.treeId) : true;
        // 숨김은 공유 행 하나가 아니라 트리 전체에 걸린다 — 같은 트리의 다른 행이 숨겨졌으면 그 트리도 빠진다(SQL 과 같은 규칙).
        const hidden = allShares.some((other) => other.treeId === share.treeId && subjectOf(other) === subjectOf(share) && hiddenShares.has(`${productId}\u0000${other.shareId}`));
        if (Number(share.momentCount ?? 0) >= DISCOVER_MIN_MOMENTS && discoverOn && !hidden) {
          featuredTrees.set(key, { group: where(share), title: treeTitleOf(subjectOf(share), share.treeId) });
        }
      }
      const countTrees = (map) => {
        const out = { Real: 0, Ai: 0, Tester: 0 };
        for (const value of map.values()) out[value.group] += 1;
        return out;
      };
      // 제목 목록은 제목·id 순으로 정해 둬어 PostgreSQL 판과 같은 답을 돌려준다(각 최대 20).
      const titlesOf = (pairs) => pairs
        .map(([treeId, title]) => ({ treeId: String(treeId), title: String(title ?? '').trim() }))
        .filter((entry) => entry.title)
        .sort((a, b) => a.title.localeCompare(b.title) || a.treeId.localeCompare(b.treeId))
        .slice(0, 20)
        .map((entry) => entry.title);
      const allTreeTitles = titlesOf(documents.flatMap((document) =>
        (Array.isArray(document?.doc?.trees) ? document.doc.trees : []).map((t) => [String(t?.id ?? ''), String(t?.title || t?.subject || '')])));
      const publicCount = countTrees(publicTrees);
      const featuredCount = countTrees(featuredTrees);

      // #2407: 탈퇴 신청(대기 행 requestedAt)·실삭제(deletions 시각)는 회원 저장소가 남긴 행에서 센다.
      const withdrawalCounts = await (async () => {
        if (!accountRepo) return { requested: 0, completed: 0 };
        const pendingRows = accountRepo.pendingRows ? await accountRepo.pendingRows({ productId }) : [];
        const deletionRows = accountRepo.deletionRows ? await accountRepo.deletionRows({ productId }) : [];
        const inWindow = (value) => { const at = atOf(value); return at !== null && sinceMs !== null && at >= sinceMs; };
        return {
          requested: pendingRows.filter((row) => inWindow(row.requestedAt)).length,
          completed: deletionRows.filter((row) => inWindow(row.deletedAt)).length
        };
      })();

      return {
        ...totals,
        activeToday, activeWindow,
        withdrawalsRequested: withdrawalCounts.requested,
        withdrawalsCompleted: withdrawalCounts.completed,
        publicReal: publicCount.Real, publicAi: publicCount.Ai, publicTester: publicCount.Tester,
        featuredReal: featuredCount.Real, featuredAi: featuredCount.Ai, featuredTester: featuredCount.Tester,
        treesTitles: allTreeTitles,
        publicTitles: titlesOf([...publicTrees.entries()].map(([key, value]) => [key.split('\u0000')[1], value.title])),
        featuredTitles: titlesOf([...featuredTrees.entries()].map(([key, value]) => [key.split('\u0000')[1], value.title]))
      };
    }
  };
}