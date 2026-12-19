// 원본 작업이 끝난 뒤 공개 소속을 보완한다. 실패한 소속은 전체 대조로 다시 만들 수 있다.
// #2975: rethrow=true 는 저장 응답 뒤 차례 줄이 실패를 한 줄 기록하고 다음 저장 때 다시 하도록 던진다.
export async function refreshStageIndex(stageIndex, { productId, subjectId, shareId }, shareRepo, { rethrow = false } = {}) {
  if (!stageIndex) return true;
  try {
    const owner = subjectId ?? (await shareRepo.load({ productId, shareId }))?.subjectId;
    if (owner) await stageIndex.reconcile({ productId, subjectId: owner });
    return true;
  } catch (error) {
    if (rethrow) throw error;
    console.error('[lovetree-stage] 공개 무대 색인 갱신 실패');
    return false;
  }
}
