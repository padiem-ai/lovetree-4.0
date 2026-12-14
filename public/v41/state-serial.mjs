// #1871: 기록 상태를 비교용 문자열로 만들고 서버 확인본과 견줘 델타를 만드는 도구.
// 트리마다 문자열을 한 번만 만들어 두고(객체가 같으면 다시 만들지 않는다) 이어 붙이므로, 큰 기록에서도
// 저장 한 번의 비용이 바뀐 트리 크기에 비례한다. 결과 문자열은 JSON.stringify(state)와 같다.
// 전제: 세션 문서의 트리 객체는 만든 뒤 제자리에서 바뀌지 않는다(회원 세션이 지킨다).
const treeJsonCache = new WeakMap();

export function treeJson(tree) {
  let json = treeJsonCache.get(tree);
  if (json === undefined) {
    json = JSON.stringify(tree);
    treeJsonCache.set(tree, json);
  }
  return json;
}

export function serializeState(state) {
  const keys = state && typeof state === 'object' ? Object.keys(state) : [];
  // 문서 모양(version·trees·prefs 순서)이 아니면 기존 방식 그대로 만든다.
  if (!Array.isArray(state?.trees) || keys.length !== 3 || keys[0] !== 'version' || keys[1] !== 'trees' || keys[2] !== 'prefs') return JSON.stringify(state);
  return `{"version":${JSON.stringify(state.version)},"trees":[${state.trees.map(treeJson).join(',')}],"prefs":${JSON.stringify(state.prefs)}}`;
}

// sync-controller의 diffWorkspaceDelta와 같은 규칙이다(tests/workspace-delta-client.test.mjs가 같은 결과인지 견준다).
export function diffStateByTree(baseState, nextState) {
  if (!baseState || !nextState || !Array.isArray(baseState.trees) || !Array.isArray(nextState.trees)) return null;
  if (JSON.stringify(baseState.trash) !== JSON.stringify(nextState.trash)) return null;
  const baseById = new Map(baseState.trees.map(tree => [tree.id, tree]));
  const nextIds = new Set(nextState.trees.map(tree => tree.id));
  const upsert = nextState.trees.filter(tree => {
    const base = baseById.get(tree.id);
    return !base || (base !== tree && treeJson(tree) !== treeJson(base));
  });
  const remove = baseState.trees.map(tree => tree.id).filter(id => !nextIds.has(id));
  const oldOrder = baseState.trees.map(tree => tree.id).filter(id => nextIds.has(id));
  for (const tree of nextState.trees) if (!baseById.has(tree.id)) oldOrder.push(tree.id);
  const nextOrder = nextState.trees.map(tree => tree.id);
  const treeOrder = oldOrder.length === nextOrder.length && oldOrder.every((id, index) => id === nextOrder[index]) ? null : nextOrder;
  const prefs = JSON.stringify(baseState.prefs ?? null) === JSON.stringify(nextState.prefs ?? null) ? null : (nextState.prefs ?? null);
  return { trees: { upsert, remove }, treeOrder, prefs };
}
