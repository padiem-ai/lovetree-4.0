import { ACCOUNT_SEEN_DAY_MS } from '../account-seen.js';

export function createMemoryAccountSeenRepo({ emails = [], handles = [], roles = [] } = {}) {
  const observations = new Map();
  const keyFor = ({ productId, subjectId }) => JSON.stringify([productId, subjectId]);
  const matches = (row, productId, subjectId) => row.productId === productId && row.subjectId === subjectId;
  const identities = productId => new Set([...observations.values(), ...emails]
    .filter(row => row.productId === productId).map(row => row.subjectId));
  const inWindow = (value, start, end) => Date.parse(value) >= +start && Date.parse(value) < +end;

  return {
    async recordSeen({ productId, subjectId, seenAt }) {
      const key = keyFor({ productId, subjectId });
      const prior = observations.get(key);
      if (prior && +seenAt - Date.parse(prior.lastSeenAt) < ACCOUNT_SEEN_DAY_MS) return prior.lastSeenAt;
      const lastSeenAt = seenAt.toISOString();
      observations.set(key, { productId, subjectId, firstSeenAt: prior?.firstSeenAt ?? lastSeenAt, lastSeenAt });
      return lastSeenAt;
    },

    async firstSeenAt({ productId, subjectId }) {
      return observations.get(keyFor({ productId, subjectId }))?.firstSeenAt ?? null;
    },

    async listRecent({ productId, email = null, since = null, limit = null }) {
      const rows = [];
      for (const subjectId of identities(productId)) {
        const observed = observations.get(keyFor({ productId, subjectId }));
        const link = emails.find(row => matches(row, productId, subjectId));
        if (email && link?.email?.toLowerCase() !== email.toLowerCase()) continue;
        const firstSeenAt = [observed?.firstSeenAt, link?.createdAt].filter(Boolean).sort()[0];
        if (since && Date.parse(firstSeenAt) < +since) continue;
        const lastSeenAt = [observed?.lastSeenAt, link?.updatedAt].filter(Boolean).sort().at(-1) ?? null;
        rows.push({
          subjectId,
          firstSeenAt,
          lastSeenAt,
          email: link?.email ?? null,
          handle: handles.find(row => matches(row, productId, subjectId))?.handle ?? null,
          role: roles.find(row => matches(row, productId, subjectId))?.role ?? null
        });
      }
      rows.sort((a, b) => (b.firstSeenAt ?? '').localeCompare(a.firstSeenAt ?? '') || a.subjectId.localeCompare(b.subjectId));
      return limit === null ? rows : rows.slice(0, limit);
    },

    async subjectsForPrefix({ productId, prefix }) {
      return [...identities(productId)].filter(id => id.slice(0, 12) === prefix).sort().slice(0, 2);
    },

    async activityBetween({ productId, start, end }) {
      const links = emails.filter(row => row.productId === productId);
      const newAccounts = [...observations.values()].filter(row =>
        row.productId === productId && inWindow(row.firstSeenAt, start, end)
        && !links.some(link => link.subjectId === row.subjectId && Date.parse(link.createdAt) < +start)
      ).length;
      const emailWrites = links.filter(row => inWindow(row.createdAt, start, end) || inWindow(row.updatedAt, start, end)).length;
      return { newAccounts, emailWrites };
    }
  };
}
