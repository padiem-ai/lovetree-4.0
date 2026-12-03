// #1918 15번: 서버가 한 번에 주는 수(둘러보기 목록은 최대 24개)를 넘는 목록을 다음 쪽 커서로 이어 받는다.
// 상한을 키우지 않고 끝까지 본다. 같은 커서가 다시 오거나 쪽이 비면 멈춘다(무한 반복 방지).
// fetchPage(cursor) 는 {ok, items, nextCursor} 를 돌려주는 함수다. 한 쪽이라도 실패하면 {ok:false}.
export async function collectPages(fetchPage) {
  const items = [];
  const seenCursors = new Set();
  let cursor = '';
  for (;;) {
    const answer = await fetchPage(cursor);
    if (!answer?.ok) return { ok: false, status: answer?.status ?? 0, items: [] };
    const page = Array.isArray(answer.items) ? answer.items : [];
    items.push(...page);
    const next = typeof answer.nextCursor === 'string' && answer.nextCursor ? answer.nextCursor : '';
    if (!next || !page.length || seenCursors.has(next)) return { ok: true, items };
    seenCursors.add(next);
    cursor = next;
  }
}
