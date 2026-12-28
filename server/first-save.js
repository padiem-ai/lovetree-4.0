// 기록을 한 번도 저장하지 않은 회원의 답을 한 곳에서 정한다. 5.1 의 회원 표는 기록 줄(lovetree_workspaces)이 있어야 저장된다.
import { ApiError } from './errors.js';

/** 기록 줄이 없어 저장하지 못한 것인가. 다른 외래키의 실패는 여기에 넣지 않는다. */
export const noWorkspace = error => error?.code === '23503' && /_workspace_fk$/.test(String(error.constraint || ''));
export const workspaceRequired = () => new ApiError(409, 'workspace_required', '기록을 한 번 저장한 뒤에 쓸 수 있어요.');
/** 처리부가 잡은 오류를 답으로 바꾸기 전에 거친다. */
export const firstSaveError = error => noWorkspace(error) ? workspaceRequired() : error;
