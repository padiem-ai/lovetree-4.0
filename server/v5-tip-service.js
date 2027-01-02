// 놀이 문제 제보. 회원과 손님 모두 같은 익명 자료를 보낸다.
import { ApiError } from './errors.js';
import { maskPersonal, maskSecrets } from './feedback-service.js';
import { cleanText, createV5RouteHandler, makePostId, onlyKeys } from './v5-member-post.js';
export const V5_TIP_LIMIT = 2000;
export function createV5TipService({ repo, productId, rateLimiter = null, makeId = () => makePostId('tp.') }) {
  return { async add({ body }) {
    const { kind, ref, text } = onlyKeys(body, ['kind','ref','text'], 'invalid_tip');
    const fields = { ref: cleanText(ref, 60, { code: 'invalid_tip' }), text: cleanText(text, 200, { code: 'invalid_tip' }) };
    if (!['who','word','dead','etc','want'].includes(kind) || (kind !== 'want' && !fields.ref) || (['etc','want'].includes(kind) && !fields.text)) throw new ApiError(400, 'invalid_tip', '제보 내용을 확인해 주세요.');
    if (fields.ref && !/^[A-Za-z0-9_-]+(?:@[0-9]+)?$/.test(fields.ref)) throw new ApiError(400, 'invalid_tip', '문제 번호를 확인해 주세요.');
    fields.text = cleanText(maskSecrets(maskPersonal(fields.text)), 200, { code: 'invalid_tip' });
    // 출처를 확인하지 못하는 요청까지 전체 한도 안에 둔다. 개인 식별값을 제보에 저장하지 않는다.
    await rateLimiter?.rateWindows(`${productId}|v5TipWrite|all`, [{limit:60, windowMs:60_000}]);
    const got = await repo.add({ productId, id: makeId(), kind, ...fields, most: V5_TIP_LIMIT });
    if (got.missing) throw new ApiError(503, 'v5_tips_unavailable', '아직 제보를 받을 수 없어요.');
    if (got.full) throw new ApiError(429, 'too_many_tips', '지금은 제보를 더 받을 수 없어요.');
    return { received: true };
  } };
}
export function createV5TipHandler({ service, ...options }) {
  return createV5RouteHandler({ ...options, name: 'v5-tip', routes: [
    { method: 'POST', path: /^\/api\/v5\/tips$/, guest: true, limit: 'v5TipWrite', status: 201, run: service.add }
  ] });
}
