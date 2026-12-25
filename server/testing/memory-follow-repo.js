import { FOLLOW_DAILY_LIMIT, FOLLOW_LIMIT, FOLLOW_LIST_MAX } from '../db/follows-postgres.js';
import { ROLE_AI_CUSTOMER, ROLE_TESTER } from '../admin-roles.js';
import { characterField } from '../handles.js';

const DAY_MS = 24 * 60 * 60 * 1000;

const compareText = (a, b) => a < b ? -1 : a > b ? 1 : 0;

export function createMemoryFollowRepo({ communityRepo, handleRepo, now = () => new Date().toISOString() }) {
  const byFollower = new Map();
  const key = (productId, subjectId) => JSON.stringify([productId, subjectId]);
  const rowsFor = (productId, subjectId) => byFollower.get(key(productId, subjectId));
  const blocked = (productId, followerSubjectId, followeeSubjectId) => communityRepo.isBlocked({
    productId, blockerSubjectId: followerSubjectId, blockedSubjectId: followeeSubjectId
  });

  // 비동기 공개 판정이 들어가도 같은 팔로우를 두 번 쓰거나 한도를 지나치지 않게 한다.
  let pending = Promise.resolve();
  function write(task) {
    const result = pending.then(task);
    pending = result.catch(() => {});
    return result;
  }

  function seed({ productId, followerSubjectId, followeeSubjectId, createdAt = now() }) {
    const scope = key(productId, followerSubjectId);
    const rows = byFollower.get(scope) ?? new Map();
    rows.set(followeeSubjectId, createdAt);
    byFollower.set(scope, rows);
    // #2840: 내 소식(follow 줄)이 같은 팔로우 표를 읽는다 — 운영에서는 표 하나를 함께 본다.
    communityRepo?.noteFollowNews?.({ productId, followerSubjectId, followeeSubjectId, createdAt });
  }

  const api = {
    seed,
    follow({ productId, followerSubjectId, followeeSubjectId, unlimited = false, followBack = false, bot = false }) {
      return write(async () => {
        if (await blocked(productId, followerSubjectId, followeeSubjectId)) return { blocked: true };
        const rows = rowsFor(productId, followerSubjectId);
        if (rows?.has(followeeSubjectId)) return { createdAt: rows.get(followeeSubjectId) };
        if (!unlimited && (rows?.size ?? 0) >= FOLLOW_LIMIT) return { limitReached: true };
        // #2824 결정 6: 최근 24시간에 새로 팔로우한 수 — 운영 저장소의 created_at 판정과 같다.
        if (!unlimited) {
          const since = new Date(now()).getTime() - DAY_MS;
          let recent = 0;
          for (const createdAt of rows?.values() ?? []) if (new Date(createdAt).getTime() > since) recent += 1;
          if (recent >= FOLLOW_DAILY_LIMIT) return { dailyLimitReached: true };
        }
        const shares = await communityRepo.listDiscoverable({ productId, ownerSubjectId: followeeSubjectId, limit: 1 });
        if (await blocked(productId, followerSubjectId, followeeSubjectId)) return { blocked: true };
        // #2904: 상대가 먼저 나를 따랐으면(맞팔로우) 공개 트리가 없어도 이어진다.
        // #3001: 봇(ai_customer)은 공개 아이디가 있으면 공개 트리가 없어도 팔로우를 받는다.
        let botOpen = false;
        if (shares.length === 0 && !followBack && bot) {
          try {
            botOpen = await communityRepo.roleFor?.({ productId, subjectId: followeeSubjectId }) === ROLE_AI_CUSTOMER
              && !communityRepo.isPublicSuspendedOwner?.(productId, followeeSubjectId)
              && !communityRepo.isPendingDeletion?.(productId, followeeSubjectId);
          } catch { botOpen = false; }
        }
        if (shares.length === 0 && !followBack && !botOpen) return { unavailable: true };
        const createdAt = now();
        seed({ productId, followerSubjectId, followeeSubjectId, createdAt });
        return { createdAt };
      });
    },
    // #3000 묶음 D: 공개 팔로워 총계 — 사람별로 몇 명이 따르는지(차단한 쌍은 빼고).
    // #3135: 팔로워 목록과 같은 사람을 센다 — 정지·탈퇴 대기 중인 팔로워, 공개 아이디가 없는 팔로워, 시험 계정은 세지 않는다.
    async countsByFollowee({ productId }) {
      const out = new Map();
      for (const [scope, rows] of byFollower) {
        const [pid, follower] = JSON.parse(scope);
        if (pid !== productId) continue;
        if (communityRepo?.isPublicSuspendedOwner?.(productId, follower) || communityRepo?.isPendingDeletion?.(productId, follower)) continue;
        if (!(await handleRepo?.handlesFor?.({ productId, subjectIds: [follower] }))?.get?.(follower)?.handle) continue;
        if (await communityRepo?.roleFor?.({ productId, subjectId: follower }) === ROLE_TESTER) continue;
        for (const followee of rows.keys()) {
          if (await blocked(productId, follower, followee)) continue;
          out.set(followee, (out.get(followee) || 0) + 1);
        }
      }
      return out;
    },
    unfollow({ productId, followerSubjectId, followeeSubjectId }) {
      return write(() => {
        rowsFor(productId, followerSubjectId)?.delete(followeeSubjectId);
        communityRepo?.removeFollowNews?.({ productId, followerSubjectId, followeeSubjectId });
      });
    },
    async list({ productId, followerSubjectId }) {
      const rows = [...(rowsFor(productId, followerSubjectId) ?? [])];
      if (rows.length === 0) return [];
      const handles = await handleRepo.handlesFor({ productId, subjectIds: rows.map(([id]) => id) });
      const items = [];
      for (const [followeeSubjectId, createdAt] of rows) {
        const handle = handles.get(followeeSubjectId)?.handle;
        // #3135: 정지·영구 정지·강제 탈퇴 중이거나 탈퇴 대기인 회원은 목록에서 빠진다(PostgreSQL 과 같은 경계).
        if (communityRepo?.isPublicSuspendedOwner?.(productId, followeeSubjectId) || communityRepo?.isPendingDeletion?.(productId, followeeSubjectId)) continue;
        if (handle && !await blocked(productId, followerSubjectId, followeeSubjectId)) items.push({ handle, createdAt, ...characterField(handles.get(followeeSubjectId)?.characterId) });
      }
      return items.sort((a, b) => compareText(b.createdAt, a.createdAt) || compareText(a.handle, b.handle)).slice(0, FOLLOW_LIST_MAX);
    },
    async followers({ productId, followeeSubjectId, viewerSubjectId = null, limit = FOLLOW_LIST_MAX }) {
      const found = [];
      for (const [scope, targets] of byFollower) {
        let product = '', followerSubjectId = '';
        try { [product, followerSubjectId] = JSON.parse(scope); } catch { continue; }
        if (product !== productId || !targets.has(followeeSubjectId)) continue;
        if (await blocked(productId, followerSubjectId, followeeSubjectId)) continue;
        if (viewerSubjectId && await blocked(productId, viewerSubjectId, followerSubjectId)) continue;
        if (communityRepo?.isPublicSuspendedOwner?.(productId, followerSubjectId)) continue;
        if (communityRepo?.isPendingDeletion?.(productId, followerSubjectId)) continue;
        found.push({ subjectId: followerSubjectId, createdAt: targets.get(followeeSubjectId) });
      }
      if (!found.length || typeof handleRepo?.handlesFor !== 'function') return [];
      const handles = await handleRepo.handlesFor({ productId, subjectIds: found.map(row => row.subjectId) });
      const items = [];
      for (const row of found) {
        const handle = handles?.get?.(row.subjectId)?.handle;
        if (handle) items.push({ subjectId: row.subjectId, handle, createdAt: row.createdAt, ...characterField(handles.get(row.subjectId)?.characterId) });
      }
      const take = Math.max(1, Math.min(FOLLOW_LIST_MAX, Math.trunc(Number(limit)) || FOLLOW_LIST_MAX));
      return items.sort((a, b) => compareText(b.createdAt, a.createdAt) || compareText(a.handle, b.handle)).slice(0, take);
    },
    async isFollowing({ productId, followerSubjectId, followeeSubjectId }) {
      return !!rowsFor(productId, followerSubjectId)?.has(followeeSubjectId)
        && !await blocked(productId, followerSubjectId, followeeSubjectId);
    },
    dropPair({ productId, first, second }) {
      return write(() => {
        rowsFor(productId, first)?.delete(second);
        rowsFor(productId, second)?.delete(first);
        communityRepo?.removeFollowNews?.({ productId, followerSubjectId: first, followeeSubjectId: second });
        communityRepo?.removeFollowNews?.({ productId, followerSubjectId: second, followeeSubjectId: first });
      });
    }
  };
  communityRepo?.bindBlockFollowDrop?.(pair => api.dropPair(pair));
  communityRepo?.bindFollowHandles?.(handleRepo);
  return api;
}
