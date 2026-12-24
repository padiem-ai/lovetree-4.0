// #3192: 메모의 첫머리가 옮겨 간 한마디·제목도 메모다. 공개로 나가는 문서에서 그 글만 비운다.
// 메모는 5 전용 값(lovetree_v5_tree_extras)에 있고 한마디·제목은 작업 기록에 있어, 둘을 견주어야 알 수 있다.
// 공개 읽기 · 순위 · 찾기 · 도우미처럼 남에게 가거나 밖으로 나가는 길은 openWorkspaceRepo 로 감싼 저장소를 쓴다.
// 주인이 자기 기록을 읽고 저장하는 길은 감싸지 않은 저장소를 그대로 쓴다.
import { closedMemos, isAnyMemoHead, isMemoHead, memoHeadFields, openNote, withoutMemoHeads } from '../public/v41/memo-heads.mjs';
export { closedMemos, isAnyMemoHead, isMemoHead, memoHeadFields, openNote, withoutMemoHeads };

// 읽기(load · loadMany)만 바꾼 저장소. 메모를 읽지 못하면 가려야 할 글을 알 수 없으므로 오류를 그대로 올린다.
export function openWorkspaceRepo(repo, extrasRepo) {
  if (typeof extrasRepo?.closedMemos !== 'function') return repo;
  const hide = (stored, byTree) => {
    if (!stored?.doc) return stored;
    const doc = withoutMemoHeads(stored.doc, byTree);
    return doc === stored.doc ? stored : { ...stored, doc };
  };
  const open = Object.create(repo);
  open.load = async input => {
    const [stored, memos] = await Promise.all([
      repo.load(input), extrasRepo.closedMemos({ productId: input.productId, subjectIds: [input.subjectId] })
    ]);
    return hide(stored, memos.get(input.subjectId));
  };
  if (typeof repo.loadMany === 'function') open.loadMany = async input => {
    const [docs, memos] = await Promise.all([
      repo.loadMany(input), extrasRepo.closedMemos({ productId: input.productId, subjectIds: input.subjectIds })
    ]);
    return new Map([...docs].map(([subjectId, stored]) => [subjectId, hide(stored, memos.get(subjectId))]));
  };
  // #3135: 표식에는 메모의 표식을 함께 넣는다. 메모 쪽 표식을 읽을 수 없는 저장소면 표식을 쓰지 않게 비운다.
  const marked = typeof repo.publicMarks === 'function' && typeof repo.loadMarked === 'function' && typeof extrasRepo.memoMarks === 'function';
  const join = (mark, memo) => mark + '/' + (memo || '');
  open.publicMarks = marked ? async input => {
    const [marks, memos] = await Promise.all([repo.publicMarks(input), extrasRepo.memoMarks(input)]);
    return new Map([...marks].map(([subjectId, mark]) => [subjectId, join(mark, memos.get(subjectId))]));
  } : undefined;
  // 메모의 표식을 메모보다 먼저 읽는다. 그사이 메모가 바뀌면 옛 표식으로 남아 다음 물음이 다시 읽는다.
  open.loadMarked = marked ? async input => {
    const memoMarks = await extrasRepo.memoMarks(input);
    const [docs, memos] = await Promise.all([repo.loadMarked(input), extrasRepo.closedMemos(input)]);
    return new Map([...docs].map(([subjectId, stored]) => [subjectId, { doc: hide(stored, memos.get(subjectId)).doc, mark: join(stored.mark, memoMarks.get(subjectId)) }]));
  } : undefined;
  return open;
}
