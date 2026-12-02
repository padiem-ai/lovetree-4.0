const MIB = 1024 * 1024;

// 기본 응답, 공개 트리, 작업공간의 본문 상한을 서버와 중계에서 함께 쓴다.
export const DEFAULT_RESPONSE_LIMIT_BYTES = 8 * MIB;
export const PUBLIC_TREE_RESPONSE_LIMIT_BYTES = 16 * MIB;
export const WORKSPACE_RESPONSE_LIMIT_BYTES = 160 * MIB;

export const PUBLIC_TREE_SIZE_ERROR = Object.freeze({
  status: 413,
  code: 'public_tree_too_large',
  message: '공개로 불러올 수 있는 기록 크기를 넘었어요.'
});
