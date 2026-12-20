import { FOLLOW_DAILY_LIMIT, FOLLOW_LIMIT, FOLLOW_LIST_MAX } from '../db/follows-postgres.js';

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

  return {
    seed,
    follow({ productId, followerSubjectId, followeeSubjectId, unlimited = false, followBack = false }) {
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
        if (shares.length === 0 && !followBack) return { unavailable: true };
        const createdAt = now();
        seed({ productId, followerSubjectId, followeeSubjectId, createdAt });
        return { createdAt };
      });
    },
    // #3000 묶음 D: 공개 팔로워 총계 — 사람별로 몇 명이 따르는지(차단한 쌍은 빼고).
    async countsByFollowee({ productId }) {
      const out = new Map();
      for (const [scope, rows] of byFollower) {
        const [pid, follower] = JSON.parse(scope);
        if (pid !== productId) continue;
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
        if (handle && !await blocked(productId, followerSubjectId, followeeSubjectId)) items.push({ handle, createdAt });
      }
      return items.sort((a, b) => compareText(b.createdAt, a.createdAt) || compareText(a.handle, b.handle)).slice(0, FOLLOW_LIST_MAX);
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
}
