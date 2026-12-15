import { validateState } from '../../public/v41/domain.mjs';

// 보드 화면용: 한 트리에서 순간 하나를 삭제하고 그 사이의 저장을 보존하며 되돌린다.
// 실제 작업공간 처리기와 더 넓은 휴지통 계약은 Node 통합 시험에서 검증한다.
export function browserWorkspaceTrash(initialState, { subjectId, now = Date.now }) {
  let doc = validateState(initialState);
  let revision = 1;
  let savedAt = new Date(now()).toISOString();
  const reject = (status, code, extra) => ({ status, body: { error: { code, ...extra } } });
  const read = () => ({ doc: structuredClone(doc), revision });

  function handle({ method, query, headers = {}, body }) {
    if (method === 'GET') {
      const features = new Set(query.get('features')?.split(','));
      return { status: 200, body: { revision, savedAt, subject: subjectId, state: read().doc,
        ...(features.has('bound-writes') ? { writeSubjectBound: true } : {}),
        ...(features.has('delta-writes') ? { deltaWrites: true } : {}) } };
    }
    if (method !== 'PATCH' && method !== 'PUT') return reject(405, 'method_not_allowed');
    if (headers['content-type']?.split(';')[0].toLowerCase() !== 'application/json') return reject(415, 'unsupported_media_type');
    let request;
    try { request = JSON.parse(body); } catch { return reject(400, 'invalid_json'); }
    if (request?.expectedSubject !== subjectId) return reject(401, 'account_changed');
    if (typeof request.clientKey !== 'string' || !request.clientKey) return reject(400, 'invalid_client_key');
    if (request.expectedRevision !== revision) return reject(409, 'revision_conflict', { currentRevision: revision });
    const at = new Date(now()).toISOString();
    let next, returnState = false;
    if (Object.hasOwn(request, 'trashAction')) {
      const action = request.trashAction;
      if (method !== 'PATCH' || action?.kind !== 'restore' ||
          Object.keys(action).length !== 2 || Object.keys(request).length !== 4) return reject(400, 'invalid_request');
      const entry = doc.trash?.find(item => item.id === action.id);
      if (!entry) return reject(404, 'trash_not_found');
      if (entry.kind === 'path') {
        const tree = doc.trees.find(item => item.id === entry.treeId);
        if (!tree || (tree.paths || []).some(path => path.id === entry.pathId)) return reject(409, 'trash_restore_conflict');
        const alive = new Set(tree.moments.map(moment => moment.id));
        const paths = [...(tree.paths || [])];
        paths.splice(Math.min(entry.index ?? paths.length, paths.length), 0, { ...entry.path, momentIds: entry.path.momentIds.filter(id => alive.has(id)) });
        next = { ...doc, trees: doc.trees.map(item => item.id === tree.id ? { ...tree, paths, updatedAt: at } : item),
          trash: doc.trash.filter(item => item.id !== entry.id) };
        returnState = true;
      } else {
      const tree = doc.trees.find(item => item.id === entry.treeId);
      if (!tree || tree.moments.some(moment => moment.id === entry.momentId)) return reject(409, 'trash_restore_conflict');
      const moments = tree.moments.map(moment => {
        const child = entry.children.find(item => item.id === moment.id);
        if (child && moment.parentId === child.afterParentId && moment.relation === child.afterRelation) {
          moment = { ...moment, parentId: entry.momentId, relation: child.relation };
        }
        const link = entry.linkedFrom.find(item => item.id === moment.id);
        if (link && !moment.links.includes(entry.momentId)) {
          const links = [...moment.links];
          links.splice(link.index, 0, entry.momentId);
          moment = { ...moment, links };
        }
        return moment;
      });
      moments.splice(entry.index, 0, entry.moment);
      const restored = { ...tree, moments, updatedAt: at,
        coverMomentId: tree.coverMomentId || (entry.tree.coverMomentId === entry.momentId ? entry.momentId : '') };
      next = { ...doc, trees: doc.trees.map(item => item.id === tree.id ? restored : item),
        trash: doc.trash.filter(item => item.id !== entry.id) };
      returnState = true;
      }
    } else {
      if (method === 'PATCH' && !request.trees) return reject(400, 'invalid_request');
      const trash = doc.trash;
      if (method === 'PUT') {
        if (request.state?.version !== 1) return reject(400, 'invalid_document');
        next = { ...request.state, trash };
      } else {
        const trees = new Map(doc.trees.map(tree => [tree.id, tree]));
        for (const id of request.trees.remove ?? []) trees.delete(id);
        for (const tree of request.trees.upsert ?? []) trees.set(tree.id, tree);
        next = { ...doc, trees: request.treeOrder?.map(id => trees.get(id)) ?? [...trees.values()],
          prefs: request.prefs ?? doc.prefs };
      }
      try { next = validateState(next); } catch { return reject(400, 'invalid_document'); }
      for (const [treeIndex, tree] of doc.trees.entries()) {
        const updated = next.trees.find(item => item.id === tree.id);
        if (!updated) return reject(400, 'unsupported_fixture_request');
        const live = new Map(updated.moments.map(moment => [moment.id, moment]));
        for (const [index, moment] of tree.moments.entries()) {
          if (live.has(moment.id)) continue;
          if (returnState || !moment.parentId || tree.paths?.length) return reject(400, 'unsupported_fixture_request');
          const children = tree.moments.filter(item => item.parentId === moment.id).map(item => ({
            id: item.id, relation: item.relation, afterParentId: live.get(item.id)?.parentId, afterRelation: live.get(item.id)?.relation
          }));
          const linkedFrom = tree.moments.flatMap(item => item.links.includes(moment.id)
            ? [{ id: item.id, index: item.links.indexOf(moment.id) }] : []);
          const { moments: _moments, ...shell } = tree;
          next.trash = [...(trash ?? []), { id: `browser-trash-${revision + 1}`, deletedAt: at, kind: 'moment',
            treeId: tree.id, treeIndex, tree: shell, momentId: moment.id, title: moment.title, moment, index, children, linkedFrom, paths: [] }];
          returnState = true;
        }
      }
      const additions = [];
      for (const [treeIndex, before] of doc.trees.entries()) {
        const after = next.trees.find(item => item.id === before.id);
        if (!after) continue;
        const live = new Set((after.paths || []).map(path => path.id));
        const { moments: _m2, paths: _p2, ...shell } = before;
        (before.paths || []).forEach((path, index) => {
          if (!live.has(path.id)) additions.push({ id: `browser-trash-path-${revision + 1}-${treeIndex}-${index}`, deletedAt: at, kind: 'path',
            treeId: before.id, treeIndex, tree: shell, title: path.title || '', pathId: path.id, path, index });
        });
      }
      if (additions.length) { next = { ...next, trash: [...(next.trash || []), ...additions] }; returnState = true; }
    }
    try { doc = validateState(next); } catch { return reject(400, 'invalid_document'); }
    revision += 1;
    savedAt = at;
    return { status: 200, body: { revision, savedAt, ...(returnState ? { state: read().doc } : {}) } };
  }

  return { handle, read };
}
