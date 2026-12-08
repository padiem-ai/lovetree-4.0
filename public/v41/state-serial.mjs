// #1871: 기록 상태를 비교용 문자열로 만들고 서버 확인본과 견줘 델타를 만드는 도구.
// 트리마다 문자열을 한 번만 만들어 두고(객체가 같으면 다시 만들지 않는다) 이어 붙이므로, 큰 기록에서도
// 저장 한 번의 비용이 바뀐 트리 크기에 비례한다. 결과 문자열은 JSON.stringify(state)와 같다.
// 전제였으나 #2373: 화면 사본이 제자리에서 바뀌면(낡은 사본이 먼저 든 태그) 이 전제가 깨져, 굳은 글자로
// 견주던 델타가 그 반대 칸(태그 빼기)을 흘려버렸다. 그래서 캐시는 글자와 함께 트리 참조가 마지막으로
// 본 모습의 글자를 들고, 지금 글자와 견줘 달라졌으면 다시 만든다 — 안 바뀐 트리는 그대로 재사용한다.
const treeJsonCache = new WeakMap();

export function treeJson(tree) {
  const cached = treeJsonCache.get(tree);
  if (cached !== undefined) return cached;
  const json = JSON.stringify(tree);
  treeJsonCache.set(tree, json);
  return json;
}

// 제자리에서 바뀐 트리의 글자를 다시 만든다(캐시를 지우고 다시 읽는다).
export function refreshTreeJson(tree) {
  treeJsonCache.delete(tree);
  return treeJson(tree);
}

export function serializeState(state) {
  const keys = state && typeof state === 'object' ? Object.keys(state) : [];
  // 문서 모양(version·trees·prefs 순서)이 아니면 기존 방식 그대로 만든다.
  if (!Array.isArray(state?.trees) || keys.length !== 3 || keys[0] !== 'version' || keys[1] !== 'trees' || keys[2] !== 'prefs') return JSON.stringify(state);
  // #2373: 트리 글자는 매번 다시 읽는다(캐시를 들지 않는다) — 제자리에서 바뀐 순간이 있어도 지금 모습으로 견준다.
  return `{"version":${JSON.stringify(state.version)},"trees":[${state.trees.map(tree=>JSON.stringify(tree)).join(',')}],"prefs":${JSON.stringify(state.prefs)}}`;
}

// sync-controller의 diffWorkspaceDelta와 같은 규칙이다(tests/workspace-delta-client.test.mjs가 같은 결과인지 견준다).
export function diffStateByTree(baseState, nextState) {
  if (!baseState || !nextState || !Array.isArray(baseState.trees) || !Array.isArray(nextState.trees)) return null;
  const baseById = new Map(baseState.trees.map(tree => [tree.id, tree]));
  const nextIds = new Set(nextState.trees.map(tree => tree.id));
  const upsert = nextState.trees.filter(tree => {
    const base = baseById.get(tree.id);
    // #2373: 객체가 같아도 제자리에서 바뀐 트리는 바뀐 것으로 센다(굳은 글자로 흘려보내지 않는다).
    return !base || JSON.stringify(tree) !== JSON.stringify(base);
  });
  const remove = baseState.trees.map(tree => tree.id).filter(id => !nextIds.has(id));
  const oldOrder = baseState.trees.map(tree => tree.id).filter(id => nextIds.has(id));
  for (const tree of nextState.trees) if (!baseById.has(tree.id)) oldOrder.push(tree.id);
  const nextOrder = nextState.trees.map(tree => tree.id);
  const treeOrder = oldOrder.length === nextOrder.length && oldOrder.every((id, index) => id === nextOrder[index]) ? null : nextOrder;
  const prefs = JSON.stringify(baseState.prefs ?? null) === JSON.stringify(nextState.prefs ?? null) ? null : (nextState.prefs ?? null);
  return { trees: { upsert, remove }, treeOrder, prefs };
}
