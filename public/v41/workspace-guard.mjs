import {validateState, validateTrash, normalizePrefs, MAX_TREES} from './domain.mjs';

// #977: 작업 공간(/api/workspace)에는 도메인 규칙을 어긴 트리가 섞여 있을 수 있다.
// 트리 하나가 어긋났다고 셸 전체를 못 열면(게다가 안내도 없으면) 화면은 빈 채로 멈춘다.
// 그래서 읽을 때 트리 하나씩 검사한다.
//   ① 고칠 수 있는 값(시각·이름·표지)만 기본값으로 채워 읽고
//   ② 그래도 규칙에 맞지 않으면 그 트리만 빼고 나머지로 연다.
// #986: 뺀 트리의 원본 보존은 서버 몫이다 — 서버가 저장할 때 격리 원본을 다시 붙여 보관하고
// 읽을 때는 빠진 개수(quarantined)만 응답에 알린다. 화면은 본문에 원본을 붙이지 않는다(붙이면
// 서버 전체 검사에 400 invalid_document로 거절되어 그 계정은 영영 저장하지 못하게 된다).
const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
const idValid = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value);
const timeValid = value => typeof value === 'string' && value.length <= 40 && !Number.isNaN(Date.parse(value));
const line = (value, fallback, max) => typeof value === 'string' && value.trim() && value.length <= max ? value.trim() : fallback;

// 기본값으로 고쳐도 되는 값만 고친다. 순간 목록처럼 내용이 걸린 값은 고치지 않는다(그 트리는 뺀다).
export function repairTreeForRead(tree, now) {
  if (!isObject(tree)) return { tree, fields: [] };
  const fields = [];
  const out = { ...tree };
  const moments = Array.isArray(out.moments) ? out.moments : [];
  if (!timeValid(out.updatedAt)) {
    out.updatedAt = timeValid(out.createdAt) ? out.createdAt : now;
    fields.push('updatedAt');
  }
  if (!timeValid(out.createdAt)) {
    out.createdAt = out.updatedAt;
    fields.push('createdAt');
  }
  if (typeof out.subject !== 'string' || !out.subject.trim() || out.subject.length > 60) {
    out.subject = line(out.title, '기록', 60);
    fields.push('subject');
  }
  if (typeof out.title !== 'string' || !out.title.trim() || out.title.length > 100) {
    out.title = line(out.subject, '제목 없는 트리', 100);
    fields.push('title');
  }
  if (typeof out.coverMomentId !== 'string' || (out.coverMomentId && !moments.some(m => m?.id === out.coverMomentId))) {
    out.coverMomentId = '';
    fields.push('coverMomentId');
  }
  const ids = new Set(moments.map(moment => moment?.id).filter(Boolean));
  const roots = moments.filter(moment => moment?.parentId === null);
  if (roots.length === 1) {
    let fixed = false;
    out.moments = moments.map(moment => {
      if (!isObject(moment) || typeof moment.parentId !== 'string' || ids.has(moment.parentId)) return moment;
      fixed = true;
      return { ...moment, parentId: roots[0].id, relation: '' };
    });
    if (fixed) fields.push('parentId');
  }
  return { tree: out, fields };
}

// 문서 뼈대(version·trees)가 읽을 수 있는 모양인지만 본다. 트리 내용은 보지 않는다(읽기 응답을 받자마자 하는 확인용).
export function workspaceSkeletonOk(value){
  return isObject(value)&&value.version===1&&Array.isArray(value.trees);
}

// raw는 서버(또는 저장본)가 준 state. 돌려주는 값:
//   state     — 읽을 수 있는 트리만 담은 검증된 상태(셸·도메인이 쓰는 값)
//   skipped   — 뺀 트리 [{id, reason}] (화면 안내·콘솔 경고에 쓴다)
//   repaired  — 기본값으로 고쳐 읽은 트리 [{id, fields}]
// #1871: 트리마다 한 번만 검증한다. 예전에는 트리를 더할 때마다 앞선 트리까지 다시 검증해 트리 수의 제곱만큼
// 시간이 들었다(트리 50개 계정에서 한 번에 7초). 같은 id·트리 수 상한·inbox 하나는 트리 사이 규칙이라 따로 본다.
export function guardWorkspaceState(value, { now = new Date().toISOString() } = {}) {
  const skipped = [], repaired = [];
  const unreadable = !workspaceSkeletonOk(value) ? '지원하지 않는 러브트리 파일이에요.' : null;
  const prefs = isObject(value) ? value.prefs : undefined;
  const trees = [], ids = new Set();
  let inboxSeen = false;
  for (const raw of (unreadable ? [] : value.trees)) {
    const { tree, fields } = repairTreeForRead(raw, now);
    let checked;
    try {
      // 트리 하나씩만 검증한다 — 한 트리의 문제가 다른 트리까지 막지 않게.
      checked = validateState({ version: 1, trees: [tree], prefs: undefined }).trees[0];
      if (ids.has(checked.id)) throw new Error('트리 데이터가 올바르지 않아요.');
      if (trees.length >= MAX_TREES) throw new Error('지원하지 않는 러브트리 파일이에요.');
    } catch (error) {
      skipped.push({
        id: idValid(raw?.id) ? raw.id : null,
        reason: error?.message || '트리 데이터가 올바르지 않아요.'
      });
      continue;
    }
    ids.add(checked.id);
    if (checked.inbox) {
      if (inboxSeen) checked = { ...checked, inbox: false };
      else inboxSeen = true;
    }
    trees.push(checked);
    if (fields.length && idValid(tree?.id)) repaired.push({ id: tree.id, fields });
  }
  // 읽을 수 있는 트리가 하나도 없으면 설정은 받은 그대로 둔다(뒤의 검증이 정리한다).
  const state = { version: 1, trees, prefs: trees.length ? normalizePrefs(prefs) : prefs, ...(value?.trash !== undefined ? {trash: validateTrash(value.trash)} : {}) };
  return { state, skipped, repaired, unreadable };
}
