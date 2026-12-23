// #2975: /api/workspace 저장 뒤처리 편성.
// 응답 전에는 저장 결과에 꼭 필요한 것만 한다 — 사라진 트리의 공유 행·소개 행 숨김(hideStaleShares)과,
// 그 숨김이 실제로 일어났거나 트리가 빠진 저장이면 무대 색인에서도 바로 빼는 재조정(reconcileOwner)이다.
// 나머지(번역 정리·놀이 기록 정리·보임 공유 동기화·무대 색인 뒤맞춤·자동 검토)는 응답 뒤 같은 프로세스
// 안의 계정별 차례 줄로 미루고, 실패하면 한 줄 기록하고 그 계정의 다음 저장 때 다시 시도한다.
import { createAfterCommitQueue } from './after-commit-queue.js';

export function createWorkspaceAfterCommit({ translationService, v5PlayService, v5TreeExtrasService = null, shareService, log } = {}) {
  const queue = createAfterCommitQueue(log ? { log } : {});
  // 최근 삭제에서 빠진 것이 있어 남은 줄까지 살펴야 하는 계정. 정리가 끝날 때까지 남긴다(뒤이은 저장이 같은 일을 새로 넣어도 잊지 않게).
  const deep = new Set();
  const valueJobs = subjectId => [
    {
      feature: 'plays-cleanup',
      run: async () => {
        try { await v5PlayService.afterWorkspaceCommit({ subjectId, doc: { partial: true } }); }
        catch (error) { if (error?.code !== '42P01') throw error; }
      }
    },
    // #3000 묶음 C: 삭제한 트리의 5 전용 값 줄을 정리한다(서비스가 주입된 서버에서만 — 기존 시험 호출은 그대로).
    ...(v5TreeExtrasService ? [{
      feature: 'v5-tree-extras-cleanup',
      run: async () => {
        const all = deep.delete(subjectId);
        try { await v5TreeExtrasService.afterWorkspaceCommit({ subjectId, doc: { partial: true }, deep: all }); }
        catch (error) { if (error?.code === '42P01') return; if (all) deep.add(subjectId); throw error; }
      }
    }] : [])
  ];

  // 완전히 삭제하거나 기한이 지나 최근 삭제에서 빠졌다: 함께 지키던 5 의 값을 없앤다.
  function onTrashGone({ subjectId } = {}) {
    if (!subjectId) return;
    deep.add(subjectId);
    queue.enqueue(subjectId, valueJobs(subjectId), { retryFailed: false });
  }

  async function onCommit({ subjectId, changedTreeIds = null, removedTreeIds = [] } = {}) {
    // 응답 전(숨김): 사라진 트리의 공유는 다음 공개 조회에서 바로 막혀야 한다.
    const hidden = await shareService.hideStaleForSave(subjectId);
    // 응답 전(무대 색인 숨김): 트리가 사라졌거나 공유·소개 행이 내려갔으면 공개 무대에서도 바로 뺀다.
    if (hidden || (Array.isArray(removedTreeIds) && removedTreeIds.length > 0)) {
      await shareService.refreshStagesForSave(subjectId);
    }
    queue.enqueue(subjectId, [
      {
        feature: 'translation-cleanup',
        run: async () => {
          try { await translationService.purgeDeletedWorkspaceSources({ subjectId }); }
          catch (error) { if (error?.code !== '42P01') throw error; }
        }
      },
      ...valueJobs(subjectId),
      {
        feature: 'share-sync',
        run: () => shareService.syncVisibleAfterCommit(subjectId, changedTreeIds)
      },
      {
        feature: 'stage-refresh',
        run: () => shareService.refreshStagesAfterCommit(subjectId)
      },
      {
        feature: 'moderation-review',
        run: () => shareService.reviewOwnerTreesAfterSave?.(subjectId, changedTreeIds)
      }
    ]);
  }

  // 다음 조회에서 실패한 보임 동기화 표식이 있으면 차례 줄 안에서 다시 한다(다른 뒤처리와 겹치지 않게).
  function onAccess({ subjectId } = {}) {
    if (!subjectId) return;
    queue.enqueue(subjectId, [{
      feature: 'share-sync-pending',
      run: () => shareService.retryPendingVisibleSyncNow(subjectId)
    }], { retryFailed: false });
  }

  return { onCommit, onAccess, onTrashGone, queue, waitForIdle: () => queue.waitForIdle() };
}
