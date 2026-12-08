// #2385: 세션 트리·순간 객체를 얼리는 시험 도우미(시험 전용 — 제품 코드에 넣지 않는다).
// 화면 코드가 이 객체들을 제자리에서 바꾸면 엄격 모드에서 TypeError가 나 시험이 바로 실패한다.
export function freezeTreeDeep(tree) {
  const seen = new Set();
  const visit = (v) => {
    if (!v || typeof v !== 'object' || seen.has(v)) return;
    seen.add(v);
    for (const key of Object.keys(v)) visit(v[key]);
    Object.freeze(v);
  };
  visit(tree);
  return tree;
}
