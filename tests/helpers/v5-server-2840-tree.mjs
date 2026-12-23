import assert from 'node:assert/strict';
import { MOMENTS, auditHitOwners, auditOverlapOwners } from './v5-server-2840.mjs';

export const save51 = (dev, skin, n = 5, name = '5.1 트리') => dev.p.evaluate(async ({ skin, ms, name }) => (await account.save({ name, skin, moments: ms })).key, { skin, name, ms: Array.from({ length: n }, (_, i) => ({ ...MOMENTS[i % 3], momentKey: 'v51-moment-' + String(i + 1).padStart(5, '0'), note: '순간 ' + (i + 1), videoTitle: '영상 ' + (i + 1) })) });
export const open51 = async (dev, key) => {
  await dev.go('/v51/tree?t=' + encodeURIComponent(key));
  await dev.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  await dev.p.waitForTimeout(250);
};
export const clean51 = async (dev, label, within = '') => {
  const a = await dev.p.evaluate(auditOverlapOwners, { within }), b = await dev.p.evaluate(auditHitOwners, { within });
  assert.deepEqual(a.padSteal.map((x) => x.name), [], label + ': 투명 누름 칸이 이웃을 덮지 않는다');
  assert.deepEqual(a.blocked.map((x) => x.name), [], label + ': 다른 것이 누름을 가로채지 않는다');
  assert.deepEqual(a.unreachable, [], label + ': 모든 단추가 눌린다');
  assert.deepEqual(a.smallFront, [], label + ': 앞에 놓인 단추 누름 칸 44px');
  assert.deepEqual(b.small, [], label + ': 누름 칸 44px 미만 0');
  assert.ok(b.overflowX <= 1, label + ': 가로 넘침 0');
};
