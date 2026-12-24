// #3135: 여러 트리를 한 번에 묻는 길이 함께 쓰는 규칙.
import {ApiError} from './errors.js';

export const SHARE_BATCH_MAX = 24;
const SHARE_ID = /^[A-Za-z0-9_-]{20,64}$/;

// asked: 물은 트리 수(횟수 한도에 이만큼 센다). shareIds: 그 가운데 모양이 맞는 것.
// 모양이 틀린 번호는 볼 수 없는 트리와 똑같이 말없이 빠진다.
export function readShareIds(value) {
  const asked = [...new Set(String(value ?? '').split(',').map(id => id.trim()).filter(Boolean))];
  if (!asked.length || asked.length > SHARE_BATCH_MAX)
    throw new ApiError(400, 'invalid_request', `트리는 한 번에 1개부터 ${SHARE_BATCH_MAX}개까지 물을 수 있어요.`);
  return {asked: asked.length, shareIds: asked.filter(id => SHARE_ID.test(id))};
}
