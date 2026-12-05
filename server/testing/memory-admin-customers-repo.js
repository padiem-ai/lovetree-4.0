// 운영센터 고객 정보의 메모리 저장소. 열람 기록만 더한다.

export function createMemoryAdminCustomersRepo({ accounts = [], accountSeen = null } = {}) {
  const views = [];
  let nextViewId = 1;
  const rows = accounts.map(account => ({ ...account }));

  async function accountsFor(productId) {
    const bySubject = new Map(rows.filter(row => row.productId === productId).map(row => [row.subjectId, row]));
    for (const seen of await accountSeen?.listRecent({ productId }) ?? []) {
      const prior = bySubject.get(seen.subjectId);
      bySubject.set(seen.subjectId, {
        ...seen,
        ...prior,
        email: prior?.email ?? seen.email,
        firstSeenAt: [prior?.firstSeenAt ?? prior?.joinedAt, seen.firstSeenAt].filter(Boolean).sort()[0],
        lastSeenAt: [prior?.lastSeenAt ?? prior?.lastLoginAt, seen.lastSeenAt].filter(Boolean).sort().at(-1)
      });
    }
    return bySubject;
  }

  return {
    rows,
    views,
    async list({ productId }) {
      return [...(await accountsFor(productId)).values()]
        .sort((a, b) => String(b.firstSeenAt ?? b.joinedAt ?? '').localeCompare(String(a.firstSeenAt ?? a.joinedAt ?? ''))
          || String(b.lastActivityAt ?? '').localeCompare(String(a.lastActivityAt ?? ''))
          || String(a.subjectId).localeCompare(String(b.subjectId)))
        .map(row => ({ ...row }));
    },
    async detail({ productId, subjectId }) {
      const row = (await accountsFor(productId)).get(subjectId);
      if (!row) return null;
      return { ...row, markers: (row.markers ?? []).map(marker => ({ ...marker })) };
    },
    async recordView({ productId, customerSubjectId, adminSubjectId }) {
      views.push({ id: nextViewId++, productId, customerSubjectId, adminSubjectId, viewedAt: '2026-11-16T09:00:00.000Z' });
    },
    async recentViews({ productId, limit = 20 }) {
      const accounts = await accountsFor(productId);
      return views
        .filter(row => row.productId === productId)
        .reverse()
        .slice(0, Math.max(1, Math.min(100, Number(limit) || 20)))
        .map(row => {
          const account = accounts.get(row.customerSubjectId);
          return { ...row, email: account?.email ?? '', displayName: account?.displayName ?? '' };
        });
    }
  };
}
