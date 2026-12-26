// #3135 권한 표의 줄. 메모리 저장소와 PostgreSQL 이 같은 줄을 쓴다.
import { MARK, emailOf, freshId, handleOf, keyed, must, opsProof, plant, share, subjectOf } from './guard-roles-3135.mjs';

const own = [200];
const no = (status, code) => [status, code];
const ALL = 'GTBbLcnSPA';
const NEVER = 'GOTBbLcnSP';
const OPEN = seed => seed.open.shareId;

// 가. 남의 비공개 내용이 응답에 나올 수 있는 읽기
export const reads = [
  ...[
    ['/api/trees/visibility', 'GTBbLcnPA', s => s.open.treeId], ['/api/community/me/acts', 'GTBbLcnPA', '"said":{"count":1'],
    ['/api/community/me/acts/liked', 'GTBbLcnPA', '저마다연나무'], ['/api/community/me/acts/said', 'GTBbLcnPA', MARK],
    ['/api/community/me/planted', 'GTBbLcnPA', '저마다연나무'], ['/api/agreement', 'GTBbLcnPA', '"news":true'],
    ['/api/v5/country-consent', 'LcnA', '"on":true'], ['/api/v5/match-prefs', 'LcnA', '"matchOn":true'],
    ['/api/v5/character', 'LcnA', '"heart"'], ['/api/v5/collects', 'TBbLcnPA', 'karina']
  ].map(([path, who, sees]) => ({ route: 'GET ' + path, who, other: own, allow: '주인', sees,
    make: (_w, s) => ({ path, secrets: [s.open.treeId] }), check: (out, _role, s) => out.status === 200 && out.text.includes(typeof sees === 'function' ? sees(s) : sees) ? '남의 값과 같은 답이다' : '' })),
  { route: 'GET /api/v5/kin', who: 'GTLcnPA', other: own, allow: '주인', sees: '"on":true', make: (_w, s) => ({ path: '/api/v5/kin?treeId=' + s.open.treeId }),
    check: out => out.status === 200 && out.body.on !== false ? '참여를 켜지 않았는데 열렸다' : '' },
  { route: 'GET /api/v5/share-state', who: 'BbP', expect: { B: no(404, 'share_unviewable'), b: no(404, 'share_unviewable') }, allow: '주인', sees: 'heart',
    make: (_w, s) => ({ path: '/api/v5/share-state?shareId=' + OPEN(s) }) },
  { route: 'GET /api/admin/share-flow', who: 'OBbLcnSP', other: no(403, 'admin_forbidden'), expect: { S: no(403, 'admin_forbidden') }, allow: '관리자', sees: '"flow"',
    make: () => ({ path: '/api/admin/share-flow' }) },
  ...[
    ['/api/v5/play-counts'], ['/api/v5/discoveries'], ['/api/v5/discoveries/countries'], ['/api/v5/cups'], ['/api/v5/lovees'],
    ['/api/v5/people', '?person=karina'], ['/api/v5/falls'], ['/api/community/ranks', '?kind=trees&span=today'],
    ['/api/community/person-fans', '?person=karina', 'GP'], ['/api/community/moment-stats', s => '?shareIds=' + OPEN(s)]
  ].map(([path, query = '', who = 'P']) => ({ route: 'GET ' + path, who, allow: '다른회원',
    make: (_w, s) => ({ path: path + (typeof query === 'function' ? query(s) : query) }) })),
  ...[['discoveries', w => ({ source: 'link', videoId: 'firstscene1', title: MARK })], ['cups', w => cup()]].map(([kind, body]) => ({
    route: `GET /api/v5/${kind}/{번호}`, who: 'P', allow: '다른회원', sees: MARK,
    make: async w => {
      const made = await must(w, '주인', { method: 'POST', path: '/api/v5/' + kind, body: body(w) });
      const path = `/api/v5/${kind}/${made.discovery?.discoveryId || made.cup.cupId}`;
      await must(w, '주인', { method: 'PUT', path, body: { visibility: 'link' } });
      return { path };
    } }))
];

function cup() {
  return { title: MARK, field: 'all', candidates: [1, 2, 3, 4].map(n => ({ kind: 'link', videoId: 'roundscene' + n, label: '후보 ' + n, start: n, end: n + 5 })) };
}

const link = (n = 1) => ({ source: 'link', videoId: 'firstscene' + n, title: MARK });
const make = async (w, role, path, body, headers) => must(w, role, { method: 'POST', path, body, headers });
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const uuid = () => crypto.randomUUID();
/** 순간마다 새로 만든 공개 트리. 삭제하는 요청이 다른 줄의 자료를 건드리지 않게 한다. */
const shared = async (w, role = '주인', mark = '모두에게연나무') => share(w, role, await plant(w, role, mark));

async function upload(w, role = '주인') {
  const done = await must(w, role, { method: 'POST', path: '/api/media', raw: png, headers: { 'x-lovetree-subject': subjectOf[role], 'x-lovetree-upload-id': uuid(), 'content-type': 'image/png' } });
  return done.name;
}
async function trashed(w) {
  const name = await upload(w);
  const out = await must(w, '주인', { method: 'DELETE', path: '/api/media/' + name, headers: { 'x-lovetree-subject': subjectOf['주인'] } });
  return out;
}
async function commentOn(w, spot, role = '주인', body = '남긴 말') {
  const base = `/api/community/shares/${spot.shareId}${spot.momentId ? '/moments/' + spot.momentId : ''}/comments`;
  const out = await make(w, role, base, { body }, keyed());
  return { base, commentId: out.comment.id };
}

// 나. 남의 것을 바꾸거나 삭제하는 쓰기
const v5Edit = (kind, body) => ['PUT', 'PATCH', 'DELETE'].map(method => ({
  route: `${method} /api/v5/${kind}/{번호}`, who: 'LcnA', other: no(404, kind === 'cups' ? 'cup_not_found' : 'discovery_not_found'), allow: '주인',
  make: async w => {
    const made = await make(w, '주인', '/api/v5/' + kind, body());
    const path = `/api/v5/${kind}/${made.discovery?.discoveryId || made.cup.cupId}`;
    return { path, look: [path], body: method === 'PUT' ? { title: '바꾼 제목' } : method === 'PATCH' ? { visibility: 'public' } : undefined };
  }
}));
const media = name => ({ headers: { 'x-lovetree-subject': subjectOf[name] } });
export const writes = [
  { route: 'PUT /api/v5/tree-extras', who: 'LcnA', other: no(403, 'tree_not_owner'), allow: '주인', make: (_w, s) => ({ path: '/api/v5/tree-extras', body: { treeId: s.secret.treeId, extras: { skin: 'mind' } }, look: ['/api/v5/tree-extras?treeId=' + s.secret.treeId] }) },
  { route: 'POST /api/v5/tree-extras/import', who: 'LcnA', other: own, allow: '주인', make: async w => { const t = await plant(w, '주인'); return { path: '/api/v5/tree-extras/import', body: { trees: { [t.treeId]: { skin: 'mind' } } }, look: ['/api/v5/tree-extras?treeId=' + t.treeId] }; } },
  { route: 'PATCH /api/v5/plays', who: 'LcnA', other: no(404, 'play_not_found'), allow: '주인', make: async w => {
    const { play } = await make(w, '주인', '/api/v5/plays', { game: 'laugh', clientKey: freshId('play'), version: 1, mode: 'solo', result: MARK });
    return { path: '/api/v5/plays', body: { playId: play.playId, visibility: 'public' } }; } },
  ...v5Edit('discoveries', link), ...v5Edit('cups', cup),
  { route: 'PUT /api/v5/country-consent', who: 'LcnA', other: own, allow: '주인', make: () => ({ path: '/api/v5/country-consent', body: { on: false } }) },
  { route: 'PUT /api/v5/match-prefs', who: 'LcnA', other: own, allow: '주인', make: () => ({ path: '/api/v5/match-prefs', body: { matchOn: false, treeIds: [] } }) },
  { route: 'PUT /api/v5/character', who: 'LcnA', other: own, allow: '주인', make: () => ({ path: '/api/v5/character', body: { characterId: 'wave' } }) },
  { route: 'PUT /api/v5/share-state', who: 'LcnSPA', other: no(403, 'share_not_owner'), allow: '주인', make: (_w, s) => ({ path: '/api/v5/share-state', body: { shareId: OPEN(s), state: { form: 'star', n: 100, days: 20 } }, look: ['/api/v5/share-state?shareId=' + OPEN(s)] }) },
  { route: 'POST /api/agreement', who: ALL, other: own, allow: '주인', make: () => ({ path: '/api/agreement', body: { terms: '2026-12-01', privacy: '2026-12-01', age14: true, news: false } }) },
  { route: 'POST /api/community/my-news/tree-counts', who: ALL, other: own, allow: '주인', moves: false, sees: s => s.open.treeId,
    make: (_w, s) => ({ path: '/api/community/my-news/tree-counts', body: { cutoffs: { [s.open.treeId]: '2026-12-01T00:00:00.000Z' } } }),
    check: (out, _role, s) => out.status === 200 && out.text.includes(s.open.treeId) ? '남의 트리 소식이 들어 있다' : '' },
  { route: 'DELETE /api/shares/{공유}', who: 'LcnSPA', other: no(403, 'share_forbidden'), allow: '주인', make: async w => ({ path: '/api/shares/' + (await shared(w)).shareId }) },
  { route: 'PUT /api/shares/{공유}/discovery', who: 'LcnSPA', other: no(403, 'share_forbidden'), allow: '주인', make: async w => ({ path: `/api/shares/${(await share(w, '주인', await plant(w, '주인', '모두에게연나무'), { discover: false })).shareId}/discovery` }) },
  { route: 'DELETE /api/shares/{공유}/discovery', who: 'LcnSPA', other: no(403, 'share_forbidden'), allow: '주인', moves: 'db', make: async w => { const t = await shared(w); return { path: `/api/shares/${t.shareId}/discovery`, look: [`/api/trees/${t.treeId}/discover`] }; } },
  { route: 'PUT /api/trees/{트리}/visibility', who: 'LcnSPA', other: no(404, 'tree_not_found'), allow: '주인', make: async w => ({ path: `/api/trees/${(await plant(w, '주인')).treeId}/visibility`, body: { visibility: 'public' } }) },
  { route: 'PUT /api/trees/{트리}/discover', who: 'LcnSPA', other: no(404, 'tree_not_found'), allow: '주인', make: async w => ({ path: `/api/trees/${(await share(w, '주인', await plant(w, '주인', '모두에게연나무'), { discover: false })).treeId}/discover`, body: { discover: true } }) },
  { route: 'POST /api/shares/preview', who: ALL, other: no(410, 'share_removed'), allow: '주인', moves: 'db', make: async (_w, s) => ({ path: '/api/shares/preview', body: { treeId: s.secret.treeId, view: 'book' } }) },
  { route: 'POST /api/shares', who: ALL, other: no(410, 'share_removed'), allow: '주인', make: async w => {
    const { treeId } = await plant(w, '주인'), wanted = { treeId, view: 'book' };
    const { preview } = await make(w, '주인', '/api/shares/preview', wanted);
    return { path: '/api/shares', body: { ...wanted, previewToken: preview.previewToken } }; } },
  { route: 'PUT /api/workspace', who: ALL, other: no(401, 'account_changed'), allow: '주인', make: async w => {
    const { state, revision } = await must(w, '주인', { path: '/api/workspace' });
    return { path: '/api/workspace', body: { expectedRevision: revision, expectedSubject: subjectOf['주인'], clientKey: freshId('save'), state: { ...state, prefs: { ...state.prefs, displayName: '새 이름' } } } }; } },
  { route: 'PATCH /api/workspace', who: ALL, other: no(401, 'account_changed'), allow: '주인', make: async w => {
    const { treeId } = await plant(w, '주인');
    const { revision } = await must(w, '주인', { path: '/api/workspace' });
    return { path: '/api/workspace', body: { expectedRevision: revision, clientKey: freshId('save'), expectedSubject: subjectOf['주인'], trees: { upsert: [], remove: [treeId] } } }; } },
  { route: 'POST /api/media', pgOnly: true, who: ALL, other: no(401, 'account_changed'), allow: '주인', moves: false, make: () => ({ path: '/api/media', raw: png, look: ['/api/media'],
    headers: { 'x-lovetree-subject': subjectOf['주인'], 'x-lovetree-upload-id': uuid(), 'content-type': 'image/png' } }) },
  // 파일은 회원마다 따로 둔다. 남의 파일 이름을 알아도 자기 자리에서만 찾는다.
  { route: 'DELETE /api/media/{파일}', pgOnly: true, who: ALL, other: no(404, 'media_not_found'), allow: '주인', make: async w => ({ path: '/api/media/' + await upload(w), look: ['/api/media', '/api/media/trash'], as: media }) },
  { route: 'PATCH /api/media/trash/{기록}', pgOnly: true, who: ALL, other: no(404, 'media_not_found'), allow: '주인', make: async w => ({ path: '/api/media/trash/' + trashId(await trashed(w)), look: ['/api/media', '/api/media/trash'], as: media, body: {} }) },
  { route: 'DELETE /api/media/trash/{기록}', pgOnly: true, who: ALL, other: no(404, 'media_not_found'), allow: '주인', make: async w => ({ path: '/api/media/trash/' + trashId(await trashed(w)), look: ['/api/media', '/api/media/trash'], as: media }) },
  // 댓글은 주소 모양이 셋이다. 고치는 것은 쓴 사람만 한다.
  ...[['/api/community/comments/{댓글}'], ['/api/community/shares/{공유}/comments/{댓글}', 'tree'], ['/api/community/shares/{공유}/moments/{순간}/comments/{댓글}', 'moment']].flatMap(([shape, spot]) => [
    { route: 'PATCH ' + shape, who: ALL, other: no(403, 'comment_forbidden'), allow: '주인', make: async (w, s) => ({ ...await commentPath(w, s, spot, '주인'), body: { body: '고친 말' } }) },
    { route: 'DELETE ' + shape, who: 'GSP', allow: '주인', make: (w, s) => commentPath(w, s, spot, '주인') },
    { route: `POST ${shape}/restore`, who: 'GSPA', other: no(403, 'comment_forbidden'), allow: '주인', make: async (w, s) => {
      const { path, look } = await commentPath(w, s, spot, '주인');
      await must(w, '주인', { method: 'DELETE', path });
      return { path: path + '/restore', look }; } }
  ]),
  { route: 'DELETE /api/community/me/viewer-hides', who: ALL, other: own, allow: '주인', make: async (w, s) => { await hide(w, 'tree', s.mine['다른회원'].shareId); return { path: '/api/community/me/viewer-hides' }; } },
  ...['moment', 'owner', 'tree'].flatMap(kind => [
    { route: `PUT /api/community/me/viewer-hides/${kind}/{대상}`, who: ALL, other: own, allow: '주인', make: (_w, s) => ({ path: `/api/community/me/viewer-hides/${kind}/${hidden(s, kind)}`, body: { title: '그만 볼 것' } }) },
    { route: `DELETE /api/community/me/viewer-hides/${kind}/{대상}`, who: ALL, other: own, allow: '주인', make: async (w, s) => { await hide(w, kind, hidden(s, kind)); return { path: `/api/community/me/viewer-hides/${kind}/${hidden(s, kind)}` }; } }
  ]),
  { route: 'DELETE /api/community/me/blocks/{대상}', who: 'GTbLcnSPA', other: own, allow: '주인', make: async w => { await make(w, '주인', `/api/community/people/${handleOf['링크받음']}/block`); return { path: '/api/community/me/blocks/' + handleOf['링크받음'] }; } },
  { route: 'PUT /api/community/me/profile', who: ALL, other: own, allow: '주인', make: () => ({ path: '/api/community/me/profile', body: { bio: '새 한마디' } }) },
  { route: 'POST /api/community/me/ai-reactions', who: ALL, other: own, allow: '주인', make: () => ({ path: '/api/community/me/ai-reactions', body: { receiveAi: false } }) },
  { route: 'PUT /api/community/me/ai-reactions', who: ALL, other: own, allow: '주인', make: () => ({ path: '/api/community/me/ai-reactions', body: { receiveAi: true } }) },
  { route: 'POST /api/community/me/sanction/appeal', who: 'GTBbLcnPA', pgOnly: false, other: no(404, 'sanction_not_found'), allow: '정지', make: async w => {
    const { sanction } = await must(w, '정지', { path: '/api/community/me/sanction' });
    return { path: '/api/community/me/sanction/appeal', body: { body: '다시 봐 주세요', sanctionId: sanction?.id } }; } },
  ...['click', 'dismiss', 'seen'].map(act => ({ route: `POST /api/notices/{공지}/${act}`, who: ALL, pgOnly: true, other: own, allow: '주인', make: async w => ({ path: `/api/notices/${await notice(w, true)}/${act}` }) })),
  { route: 'POST /api/board/mine/{글}/followup', who: ALL, other: no(404, 'feedback_not_found'), allow: '주인', make: async w => ({ path: `/api/board/mine/${await opinion(w)}/followup`, body: { body: '덧붙임' } }) },
  { route: 'PATCH /api/board/mine/{글}/followup/{답}', who: ALL, other: no(404, 'feedback_not_found'), allow: '주인', make: async w => ({ path: await followup(w), body: { body: '고친 덧붙임' } }) },
  { route: 'DELETE /api/board/mine/{글}/followup/{답}', who: ALL, other: no(404, 'feedback_not_found'), allow: '주인', make: async w => ({ path: await followup(w) }) },
  { route: 'PUT /api/account/handle', who: ALL, pgOnly: true, other: no(409, 'handle_taken'), allow: '주인', make: async w => { await w.oldHandles(); return ({ path: '/api/account/handle', body: { handle: handleOf['주인'] }, as: role => role === '주인' ? { body: { handle: 'guard_renamed' } } : {} }); } },
  { route: 'POST /api/account/delete', who: 'GTBbLcnA', other: no(400, 'account_delete_confirm_mismatch'), allow: '코드없음',
    make: () => ({ path: '/api/account/delete', body: { confirm: emailOf('주인') } }), ready: () => ({ body: { confirm: emailOf('코드없음') } }), after: w => comeBack(w) },
  // 되살리기는 자기 계정만 본다. 탈퇴를 기다리는 다른 회원의 기록까지 그대로여야 한다.
  { route: 'POST /api/account/restore', who: 'GTBbLcnA', other: own, still: true, allow: '코드없음', make: () => ({ path: '/api/account/restore', body: {} }),
    check: out => out.status === 200 && out.body.restored !== false ? '되살린 것이 있다고 답했다' : '',
    ready: async w => { await make(w, '코드없음', '/api/account/delete', { confirm: emailOf('코드없음') }); return {}; } }
];
const comeBack = w => make(w, '코드없음', '/api/account/restore', {});
const trashId = out => out.trashId || out.item?.trashId || out.trash?.trashId;
const hidden = (seed, kind) => kind === 'moment' ? seed.mine['다른회원'].momentIds[0] : kind === 'owner' ? handleOf['다른회원'] : seed.mine['다른회원'].shareId;
const hide = (w, kind, id) => must(w, '주인', { method: 'PUT', path: `/api/community/me/viewer-hides/${kind}/${id}`, body: { title: '그만 볼 것' } });
async function commentPath(w, s, spot, role) {
  const { shareId, momentIds } = s.mine['다른회원'], momentId = spot === 'moment' ? momentIds[0] : '';
  const { base, commentId } = await commentOn(w, { shareId, momentId }, role);
  return { path: spot ? `${base}/${commentId}` : '/api/community/comments/' + commentId, look: [base] };
}
async function opinion(w, role = '주인') {
  return (await make(w, role, '/api/feedback', { category: 'other', body: MARK + ' 의견' })).id;
}
async function followup(w) {
  const id = await opinion(w);
  const { followup: added } = await make(w, '주인', `/api/board/mine/${id}/followup`, { body: '덧붙임' });
  return `/api/board/mine/${id}/followup/${added.id}`;
}
const noticeBody = title => ({ kind: 'service', priority: 'info', title, body: '시험 공지', audience: 'all', channels: ['list'] });
async function notice(w, live = false) {
  const { id } = await make(w, '관리자', '/api/admin/notices', noticeBody('시험 공지'));
  if (live) await make(w, '관리자', `/api/admin/notices/${id}/live`, {});
  return id;
}

// 다. 관리자 전용
const adminRow = (route, how, more = {}) => ({ route, who: NEVER, other: no(403, 'admin_forbidden'), allow: '관리자', make: how, ...more });
const reason = '시험 까닭';
export const admins = [
  adminRow('PATCH /api/community/admin/shares/{공유}/visibility', async w => ({ path: `/api/community/admin/shares/${(await shared(w)).shareId}/visibility`, body: { hidden: true, reason } })),
  adminRow('PATCH /api/community/admin/shares/{공유}/moments/{순간}/visibility', async w => { const t = await shared(w); return { path: `/api/community/admin/shares/${t.shareId}/moments/${t.momentIds[1]}/visibility`, body: { hidden: true, reason } }; }),
  adminRow('PATCH /api/community/admin/comments/{댓글}/visibility', async (w, s) => ({ path: `/api/community/admin/comments/${(await commentOn(w, s.mine['다른회원'])).commentId}/visibility`, body: { hidden: true, reason } })),
  adminRow('POST /api/community/admin/members/{회원}/sanctions', () => ({ path: `/api/community/admin/members/${subjectOf['코드없음']}/sanctions`, body: { kind: 'warn', reason } })),
  adminRow('POST /api/community/admin/members/{회원}/sanctions/lift', async w => { await make(w, '관리자', `/api/community/admin/members/${subjectOf['코드있음']}/sanctions`, { kind: 'suspend', reason, days: 1 }); return { path: `/api/community/admin/members/${subjectOf['코드있음']}/sanctions/lift`, body: { reason } }; }, { who: 'GOTBbLcnSP', expect: { c: no(403, 'member_write_restricted') } }),
  adminRow('PUT /api/community/admin/people/{대상}/profile-visibility', async w => { await must(w, '다른회원', { method: 'PUT', path: '/api/community/me/profile', body: { bio: '한마디' } }); return { path: `/api/community/admin/people/${subjectOf['다른회원']}/profile-visibility`, body: { hidden: true, reason } }; }),
  ...['comment', 'moment', 'share'].map(kind => adminRow(`POST /api/community/admin/ai-reviews/${kind}/{대상}/resolve`, async (w, s) => {
    const t = await shared(w);
    const id = kind === 'comment' ? (await commentOn(w, s.mine['다른회원'])).commentId : kind === 'moment' ? t.momentIds[1] : t.shareId;
    const { shareId, treeId } = kind === 'comment' ? s.mine['다른회원'] : t;
    await w.review({ targetType: kind, targetId: id, shareId, treeId });
    return { path: `/api/community/admin/ai-reviews/${kind}/${id}/resolve`, body: { action: 'keep', reason } }; })),
  adminRow('POST /api/community/admin/sanction-appeals/{이의}/decide', async w => {
    await make(w, '정지', '/api/community/me/sanction/appeal', { body: '다시 봐 주세요', sanctionId: (await must(w, '정지', { path: '/api/community/me/sanction' })).sanction?.id });
    return { path: `/api/community/admin/sanction-appeals/${await w.appealId()}/decide`, body: { accept: false, reason } }; }),
  adminRow('POST /api/admin/notices', () => ({ path: '/api/admin/notices', body: noticeBody('새 공지') }), { pgOnly: true }),
  adminRow('PATCH /api/admin/notices/{공지}', async w => ({ path: '/api/admin/notices/' + await notice(w), body: { title: '고친 공지' } }), { pgOnly: true }),
  adminRow('POST /api/admin/notices/{공지}/live', async w => ({ path: `/api/admin/notices/${await notice(w)}/live`, body: {} }), { pgOnly: true }),
  adminRow('POST /api/admin/notices/{공지}/end', async w => ({ path: `/api/admin/notices/${await notice(w, true)}/end`, body: {} }), { pgOnly: true }),
  adminRow('PATCH /api/admin/feedback/{의견}', async w => ({ path: '/api/admin/feedback/' + await opinion(w), body: { status: 'reviewing', memo: '메모' } })),
  adminRow('POST /api/admin/feedback/{의견}/reply', async w => ({ path: `/api/admin/feedback/${await opinion(w)}/reply`, body: { authorType: 'internal', body: '안쪽 메모' } })),
  adminRow('PUT /api/admin/persona/{회원}', () => ({ path: '/api/admin/persona/' + subjectOf['다른회원'], body: { name: '이름', intro: '소개' }, look: ['관리자 /api/admin/persona/' + subjectOf['다른회원']] })),
  adminRow('PUT /api/admin/customers/{회원}/tier', () => ({ path: `/api/admin/customers/${subjectOf['다른회원']}/tier`, body: { tier: 'plus', reason } }), { moves: 'db' })
];

// 라. 차단, 정지, 탈퇴 대기
const spot = s => `/api/community/shares/${s.mine['다른회원'].shareId}`;
const spotMoment = s => `${spot(s)}/moments/${s.mine['다른회원'].momentIds[1]}`;
const member = (route, who, how, more = {}) => ({ route, who, allow: '링크받음', make: how, ...more });
export const states = [
  member('POST /api/v5/rooms', 'SP', () => ({ path: '/api/v5/rooms', body: { game: 'talk' } }), { moves: 'db' }),
  member('POST /api/v5/play-counts', 'SP', () => ({ path: '/api/v5/play-counts', body: { game: 'cup' } })),
  member('PUT /api/v5/collects', 'GSP', () => ({ path: '/api/v5/collects', body: { person: 'iu', on: true } })),
  member('POST /api/v5/falls', 'GSP', () => ({ path: '/api/v5/falls', body: { person: 'iu' } })),
  member('POST /api/public/moment-search', 'SP', () => ({ path: '/api/public/moment-search', body: { words: ['저마다'] } }), { moves: false }),
  member('POST /api/visits/{공유}/moments/{순간}/save', 'GBbSP', async (w, s) => ({ path: `/api/visits/${OPEN(s)}/moments/${s.open.momentIds[0]}/save`, headers: keyed(), body: { treeId: s.mine['링크받음'].treeId, expectedSubject: subjectOf['링크받음'], expectedRevision: (await must(w, '링크받음', { path: '/api/workspace' })).revision, allowDuplicate: true },
    as: role => role.startsWith('막') ? { body: { treeId: s.mine[role].treeId, expectedSubject: subjectOf[role], expectedRevision: 1, allowDuplicate: true } } : {} }), { other: no(404, 'share_unviewable') }),
  member('POST /api/visits/{공유}/tree/save', 'GBbSP', async (w, s) => ({ path: `/api/visits/${OPEN(s)}/tree/save`, headers: keyed(), body: { expectedSubject: subjectOf['링크받음'], expectedRevision: (await must(w, '링크받음', { path: '/api/workspace' })).revision },
    as: role => role.startsWith('막') ? { body: { expectedSubject: subjectOf[role], expectedRevision: 1 } } : {} }), { other: no(404, 'share_unviewable') }),
  member('POST /api/community/shares/{공유}/comments', 'GSP', (_w, s) => ({ path: spot(s) + '/comments', look: [spot(s) + '/comments'], headers: keyed(), body: { body: '새 댓글' } })),
  member('PUT /api/community/shares/{공유}/favorite', 'GSP', (_w, s) => ({ path: spot(s) + '/favorite', look: [`링크받음 ${spot(s)}/stats`] })),
  member('DELETE /api/community/shares/{공유}/favorite', 'GSP', (_w, s) => ({ path: spot(s) + '/favorite', look: [`링크받음 ${spot(s)}/stats`] })),
  member('PUT /api/community/shares/{공유}/reaction', 'GSP', (_w, s) => ({ path: spot(s) + '/reaction', body: { kind: 'heart' }, look: [`링크받음 ${spot(s)}/stats`] })),
  member('DELETE /api/community/shares/{공유}/reaction', 'GSP', (_w, s) => ({ path: spot(s) + '/reaction', body: { kind: 'heart' }, look: [`링크받음 ${spot(s)}/stats`] })),
  member('POST /api/community/shares/{공유}/moments/{순간}/comments', 'GSP', (_w, s) => ({ path: spotMoment(s) + '/comments', look: [spotMoment(s) + '/comments'], headers: keyed(), body: { body: '순간 댓글' } })),
  member('PUT /api/community/shares/{공유}/moments/{순간}/reaction', 'GSP', (_w, s) => ({ path: spotMoment(s) + '/reaction', body: { kind: 'heart' }, look: ['링크받음 /api/community/moment-stats?shareIds=' + s.mine['다른회원'].shareId] })),
  member('DELETE /api/community/shares/{공유}/moments/{순간}/reaction', 'GSP', (_w, s) => ({ path: spotMoment(s) + '/reaction', body: { kind: 'heart' }, look: ['링크받음 /api/community/moment-stats?shareIds=' + s.mine['다른회원'].shareId] })),
  ...['PUT', 'DELETE'].map(method => member(`${method} /api/community/stages/{무대}/vote`, 'GSP', async w => ({ path: `/api/community/stages/${await w.stageId()}/vote` }), { pgOnly: true })),
  member('PUT /api/community/follows/{대상}', 'GOBbSP', () => ({ path: '/api/community/follows/' + handleOf['주인'], look: ['링크받음 /api/community/follows/' + handleOf['주인']] }), { expect: { O: no(400, 'cannot_follow_self'), B: no(403, 'follow_blocked') }, other: no(404, 'follow_target_not_found') }),
  member('DELETE /api/community/follows/{대상}', 'GSP', () => ({ path: '/api/community/follows/' + handleOf['주인'], look: ['링크받음 /api/community/follows/' + handleOf['주인']] })),
  member('POST /api/community/comments/{대상}/block', 'GOSP', async (w, s) => ({ path: `/api/community/comments/${(await commentOn(w, s.mine['다른회원'])).commentId}/block` }), { expect: { O: no(400, 'cannot_block_self') }, allow: '관리자' }),
  member('POST /api/community/people/{대상}/block', 'GOSP', () => ({ path: `/api/community/people/${handleOf['주인']}/block` }), { expect: { O: no(400, 'cannot_block_self') }, allow: '코드있음' }),
  member('POST /api/community/shares/{공유}/block', 'GOSP', (_w, s) => ({ path: `/api/community/shares/${OPEN(s)}/block` }), { expect: { O: no(400, 'cannot_block_self') }, allow: '코드없음' }),
  member('DELETE /api/community/shares/{공유}/block', 'GOSP', (_w, s) => ({ path: `/api/community/shares/${OPEN(s)}/block` }), { other: own, still: true, allow: '코드없음' })
];

// 마. 나머지: 회원에게만 여는 도우미와 의견, 바깥 연결
const exportPath = '/api/youtube/playlist-export/';
async function exportState(w) { return (await make(w, '주인', exportPath + 'start', {})).state; }
async function exportSession(w) { return (await make(w, '주인', exportPath + 'exchange', { state: await exportState(w), code: 'guard-code' })).session; }
const sending = session => ({ session, title: '보낼 목록', videoIds: ['guard0video'], privacyStatus: 'private', treeUrl: 'https://guard.example.test/v5/', description: '트리 https://guard.example.test/v5/' });
const helper = (path, how, pgOnly = true) => member('POST ' + path, 'GSP', async (w, s) => ({ path, body: await how(s, w) }), { moves: false, pgOnly });
export const rest = [
  member('POST /api/feedback', 'SP', () => ({ path: '/api/feedback', body: { category: 'other', body: '의견이에요' } })),
  member('POST /api/board', 'GSP', () => ({ path: '/api/board', body: { title: '일지', body: '오늘 쓴 것', score: 4 } }), { allow: '관리자' }),
  helper('/api/scout/draft', () => ({ video: { id: 'guard0video', title: '시험 노래 무대', channel: '시험 채널' } })),
  helper('/api/video-auto-tags', () => ({ video_ids: ['guard0video'] })),
  helper('/api/ai-assist/ask', () => ({ question: '안녕하세요', history: [] })),
  helper('/api/ai-assist/tree-tidy', s => ({ tree_id: s.mine['링크받음'].treeId })),
  helper('/api/ai-assist/tree-review', s => ({ tree_id: s.mine['링크받음'].treeId })),
  helper('/api/ai-assist/intro', s => ({ tree_id: s.mine['링크받음'].treeId })),
  { ...helper('/api/ai-assist/import-sort', () => ({ items: [] })), ok: [503] },
  helper('/api/ai-assist/find', () => ({ query: '시험 노래 무대 영상' })),
  helper('/api/ai-assist/more-videos', s => ({ tree_id: s.mine['링크받음'].treeId })),
  helper('/api/text-translations', s => ({ source_kind: 'tree_title', source_id: OPEN(s), share_id: OPEN(s), target_lang: 'en' }), false),
  helper('/api/usage/views', () => ({ views: { view_home: 1 } }), false),
  // 운영센터가 서버끼리 보내는 길이다. 어떤 회원의 로그인으로도 열리지 않고, 두 증명이 맞아야 열린다.
  { route: 'POST /api/ops-feedback/ingest', pgOnly: true, who: 'GOTBbLcnSPA', other: no(401, 'proxy_proof_required'), expect: Object.fromEntries([...'GSP'].map(letter => [letter, no(401, 'proxy_proof_required')])),
    allow: '손님', ready: (w, _s, sent) => ({ headers: { ...sent.headers, ...opsProof(sent.raw) } }),
    make: async w => ({ path: '/api/ops-feedback/ingest', headers: { 'content-type': 'application/json' },
      raw: JSON.stringify({ kind: 'status', eventKey: freshId('ops-event-key'), feedbackId: Number(await opinion(w)), status: 'fixed' }) }) },
  { route: 'POST /api/youtube/playlist-export/start', pgOnly: true, who: ALL, other: own, allow: '주인', moves: false, make: async w => ({ path: exportPath + 'start', body: {}, waiting: await exportState(w) }),
    // 남이 허락을 새로 시작해도 내가 기다리던 허락은 그대로 이어진다.
    ready: (_w, _s, sent) => ({ path: exportPath + 'exchange', body: { state: sent.waiting, code: 'guard-code' } }) },
  { route: 'POST /api/youtube/playlist-export/exchange', pgOnly: true, who: ALL, other: no(400, 'youtube_export_state'), allow: '주인', moves: false, make: async w => ({ path: exportPath + 'exchange', body: { state: await exportState(w), code: 'guard-code' } }) },
  { route: 'POST /api/youtube/playlist-export/run', pgOnly: true, who: ALL, other: no(400, 'youtube_export_session'), allow: '주인', moves: false, make: async w => ({ path: exportPath + 'run', body: sending(await exportSession(w)) }), ready: async w => ({ body: sending(await exportSession(w)) }) },
  { route: 'POST /api/youtube/playlist-export/cancel', pgOnly: true, who: ALL, other: own, allow: '주인', moves: false, make: async w => ({ path: exportPath + 'cancel', body: { session: await exportSession(w) } }),
    // 남이 내 연결을 취소하려 해도 그 연결로 끝까지 보낼 수 있다.
    ready: (_w, _s, sent) => ({ path: exportPath + 'run', body: sending(sent.body.session) }) }
];

// 바. 이야기책과 신고
const bookBy = async (w, s) => (await make(w, '주인', '/api/v5/story-books', { treeId: s.open.treeId, memoIds: [] })).book.bookId;
const why = { reason: '시험 신고' };
export const stories = [
  { route: 'GET /api/v5/story-books', who: 'GTBbLcnSPA', other: own, expect: { S: own }, allow: '주인', sees: '모두에게연나무',
    make: async (w, s) => ({ path: '/api/v5/story-books?treeId=' + s.open.treeId, secrets: [await bookBy(w, s), '모두에게연나무'] }) },
  { route: 'POST /api/v5/story-books', who: 'GTBbLcnSPA', other: no(404, 'story_not_found'), allow: '주인', make: (_w, s) => ({ path: '/api/v5/story-books', look: ['/api/v5/story-books'], body: { treeId: s.secret.treeId, memoIds: [] } }) },
  // 이야기책은 주소를 받은 사람이 읽는 사본이다. 차단한 사이와 탈퇴를 기다리는 회원에게는 열리지 않는다.
  { route: 'GET /api/v5/story-books/{번호}', who: 'GTBbLcnSPA', other: own, expect: { G: own, S: own, B: no(404, 'share_unviewable'), b: no(404, 'share_unviewable') }, allow: '주인', sees: '"mine":true',
    make: async (w, s) => ({ path: '/api/v5/story-books/' + await bookBy(w, s) }), check: out => out.status === 200 && out.body.mine !== false ? '남의 책을 자기 것이라고 답했다' : '' },
  { route: 'DELETE /api/v5/story-books/{번호}', who: 'GTBbLcnSPA', other: no(403, 'story_forbidden'), allow: '주인',
    make: async (w, s) => { const path = '/api/v5/story-books/' + await bookBy(w, s); return { path, look: [path] }; } }
];
const reported = (route, target, self, status = 403, code = 'community_blocked') => ({ route: 'POST ' + route, who: self ? 'GOBbSP' : 'GBbSP', expect: { O: no(400, self), B: no(status, code), b: no(status, code) }, allow: '다른회원',
  make: async (w, s) => ({ path: await target(w, s), body: why, headers: keyed() }), sees: '"status":"open"' });
export const reports = [
  reported('/api/v5/story-books/{번호}/reports', async (w, s) => `/api/v5/story-books/${await bookBy(w, s)}/reports`, 'cannot_report_own_story', 404, 'share_unviewable'),
  reported('/api/community/shares/{공유}/report', async w => `/api/community/shares/${(await shared(w)).shareId}/report`, 'cannot_report_own_tree'),
  reported('/api/community/shares/{공유}/moments/{순간}/report', async w => { const t = await shared(w); return `/api/community/shares/${t.shareId}/moments/${t.momentIds[1]}/report`; }, 'cannot_report_own_moment'),
  reported('/api/community/shares/{공유}/moments/{순간}/comments/{댓글}/report', async w => { const t = await shared(w), { base, commentId } = await commentOn(w, { shareId: t.shareId, momentId: t.momentIds[1] }); return `${base}/${commentId}/report`; }, 'cannot_report_own_comment'),
  reported('/api/community/shares/{공유}/comments/{댓글}/report', async w => { const { base, commentId } = await commentOn(w, await shared(w)); return `${base}/${commentId}/report`; }, 'cannot_report_own_comment', 404, 'comment_not_found'),
  { route: 'GET /api/community/admin/reports', who: NEVER, other: no(403, 'admin_forbidden'), expect: { S: no(403, 'admin_forbidden') }, allow: '관리자', sees: '시험 신고',
    make: async w => { await reportOne(w); return { path: '/api/community/admin/reports', secrets: ['시험 신고'] }; } },
  adminRow('PATCH /api/community/admin/reports/{신고}', async w => ({ path: '/api/community/admin/reports/' + await reportOne(w), body: { status: 'resolved', visibility: 'hidden', reason } }))
];
async function reportOne(w) {
  return (await make(w, '다른회원', `/api/community/shares/${(await shared(w)).shareId}/report`, why, keyed())).report.id;
}
