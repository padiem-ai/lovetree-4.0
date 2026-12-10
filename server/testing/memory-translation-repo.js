// 테스트 전용 메모리 저장소 — server/db/translations-postgres.js 와 같은 계약(임대·하루 횟수 예약·등급 읽기).
import { TRANSLATION_LEASE_SECONDS, TRANSLATION_RETENTION_DAYS } from '../db/translations-postgres.js';

const KEY_NAMES = ['productId', 'authorSubjectId', 'sourceKind', 'sourceId', 'sourceHash', 'targetLang', 'translatorVersion'];
const keyOf = (key) => KEY_NAMES.map((name) => {
  if (typeof key?.[name] !== 'string' || !key[name]) throw new Error('translation key missing: ' + name);
  return key[name];
}).join('\u0000');

export function createMemoryTranslationRepo({ now = () => Date.now(), tiers = new Map() } = {}) {
  const rows = new Map();
  const usage = new Map();
  const detections = [];
  const usageKey = ({ productId, usageDay, subjectHash }) => [productId, usageDay, subjectHash].join('\u0000');
  const slot = (input) => usage.get(usageKey(input)) || { pending: 0, used: 0 };
  return {
    // 시험 관찰용
    rows, usage, detections, tiers,
    setTier(subjectId, tier, expiresAt = null) { tiers.set(subjectId, { tier, expiresAt }); },
    async findReady(key) {
      const row = rows.get(keyOf(key));
      return row && row.status === 'ready' ? { sourceLanguage: row.sourceLanguage, translatedText: row.translatedText } : null;
    },
    async claim(key, { leaseSeconds = TRANSLATION_LEASE_SECONDS } = {}) {
      const id = keyOf(key);
      const row = rows.get(id);
      if (row?.status === 'ready') return { claimed: false, state: 'ready', row: { sourceLanguage: row.sourceLanguage, translatedText: row.translatedText } };
      if (row?.status === 'pending' && row.leaseExpiresAt > now()) return { claimed: false, state: 'pending' };
      rows.set(id, { ...key, status: 'pending', leaseExpiresAt: now() + leaseSeconds * 1000, updatedAt: now() });
      return { claimed: true };
    },
    async complete(key, { sourceLanguage, translatedText }) {
      const id = keyOf(key);
      const row = rows.get(id);
      if (!row || row.status !== 'pending') return false;
      rows.set(id, { ...row, status: 'ready', sourceLanguage, translatedText, leaseExpiresAt: null, updatedAt: now() });
      return true;
    },
    async release(key) {
      const id = keyOf(key);
      if (rows.get(id)?.status === 'pending') rows.delete(id);
    },
    async purgeStale({ productId, authorSubjectId, sourceKind, sourceId, keepHash }) {
      let removed = 0;
      for (const [id, row] of rows) {
        if (row.productId === productId && row.authorSubjectId === authorSubjectId && row.sourceKind === sourceKind && row.sourceId === sourceId && row.sourceHash !== keepHash) {
          rows.delete(id);
          removed += 1;
        }
      }
      return removed;
    },
    async listWorkspaceSources({ productId, authorSubjectId }) {
      const seen = new Map();
      for (const row of rows.values()) {
        if (row.productId === productId && row.authorSubjectId === authorSubjectId && row.sourceKind !== 'comment') seen.set(row.sourceKind + '\u0000' + row.sourceId, { sourceKind: row.sourceKind, sourceId: row.sourceId });
      }
      return [...seen.values()];
    },
    async purgeSources({ productId, authorSubjectId, sources }) {
      let removed = 0;
      const gone = new Set((sources || []).map((source) => source.sourceKind + '\u0000' + source.sourceId));
      for (const [id, row] of rows) {
        if (row.productId === productId && row.authorSubjectId === authorSubjectId && gone.has(row.sourceKind + '\u0000' + row.sourceId)) { rows.delete(id); removed += 1; }
      }
      return removed;
    },
    async reserveUsage(input) {
      const { limit } = input;
      if (!Number.isFinite(limit) || limit <= 0) return false;
      const current = slot(input);
      if (current.pending + current.used >= Math.floor(limit)) return false;
      usage.set(usageKey(input), { ...current, pending: current.pending + 1 });
      return true;
    },
    async commitUsage(input) {
      const current = slot(input);
      usage.set(usageKey(input), { pending: Math.max(0, current.pending - 1), used: current.used + 1 });
    },
    async releaseUsage(input) {
      const current = slot(input);
      usage.set(usageKey(input), { ...current, pending: Math.max(0, current.pending - 1) });
    },
    async usageOf(input) { return { ...slot(input) }; },
    async tierFor({ subjectId }) { return tiers.get(subjectId) || null; },
    async prune({ usageKeepFromDay, retentionDays = TRANSLATION_RETENTION_DAYS } = {}) {
      let translations = 0;
      for (const [id, row] of rows) {
        const old = row.status === 'ready' && row.updatedAt < now() - retentionDays * 86_400_000;
        const stale = row.status === 'pending' && row.leaseExpiresAt < now() - 3_600_000;
        if (old || stale) { rows.delete(id); translations += 1; }
      }
      let usageRows = 0;
      if (usageKeepFromDay) for (const id of [...usage.keys()]) if (id.split('\u0000')[1] < usageKeepFromDay) { usage.delete(id); usageRows += 1; }
      return { translations, detections: 0, usage: usageRows };
    }
  };
}
