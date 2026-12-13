import {copyPublicMoment} from '../moments-copy.mjs';
import {closeDialog} from '../dialog-host.mjs';
import {memberPrefs} from '../member-session.mjs';
import {normalizeFavoriteCountries} from '../domain.mjs';

export function createCommunityMount(deps, panelLinks) {
  // 이어받은 연결(공유 판·들어갈 주소·트리 이름)은 여기서 받은 이름으로만 쓴다.
  const {openSharePanel, displayTreeTitle, visitEntryRoute} = panelLinks;
  const {$, shareApi, getMember, getSource, getModel, setCurrent, choose, writeLocation, notify, journey} = deps;
  const getDateStyle = deps.getDateStyle || (() => 'dot');
  const openSettingsData = deps.openSettingsData || (() => {});
  const openLoginStart = deps.openLoginStart;
  const requireLogin = deps.requireLogin || (intent => openLoginStart(intent || 'first'));

  const mountPanel = (mount,getShareContext) => mount({
    button: $('community-menu'),
    dialog: $('community-panel'),
    getShareContext,
    // #480 L13: 둘러보기 카드·댓글의 날짜도 계정 설정 한 벌을 따른다.
    getDateStyle: () => getDateStyle(),
    // #1443 3단계: 둘러보기에서 다른 사람의 트리로 가는 길은 모두 방문 화면(#visit/…)이다. 순간에서 가면 그 순간을 골라 연다.
    onOpenShare: item => { closeDialog($('community-panel')); location.hash = visitEntryRoute(item.shareId, {view: item.view || 'book', momentId: item.momentId || ''}); },
    // 카드에서 고른 방문 주소가 있으면 그 화면을 바로 연다.
    onVisitTree: (item, visitUrl) => { closeDialog($('community-panel')); location.hash = visitUrl || visitEntryRoute(item.shareId); },
    // #1443 3단계(11-27 결정 9) 서버 담기: 담기를 누를 때만 내 트리 요약(이름·저장 번호)을 서버에서 읽고,
    // 복사는 서버가 공개 데이터를 다시 읽어 한다. 기기 저장은 읽지도 쓰지도 않는다.
    visitSave: {
      targets: async () => {
        const answer = await shareApi.readSaveTargets();
        if (!answer.ok) return answer;
        const trees = (Array.isArray(answer.trees) ? answer.trees : []).filter(tree => tree && typeof tree.id === 'string')
          .map(tree => ({id: tree.id, title: displayTreeTitle(tree.title || tree.subject || '트리')}));
        return {ok: true, revision: answer.revision, subject: answer.subject, trees};
      },
      save: ({shareId, momentId, treeId, revision, subject, allowDuplicate = false}) => shareApi.saveVisitMoment(shareId, momentId,
        {treeId, expectedSubject: subject, expectedRevision: revision, ...(allowDuplicate ? {allowDuplicate: true} : {})},
        'visit-save-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10))
    },
    // #1025 2단계: [내 트리에 담기] — 고른 트리에 순간을 새로 복사한다(원본 공개 트리는 건드리지 않는다).
    onAddToTree: (item, treeId) => {
      const member = getMember();
      if (getSource() !== 'server' || !member?.snapshot().owned) return {ok:false,reason:'login'};
      const tree = (getModel()?.trees || []).find(t => t.id === treeId);
      if (!tree?.moments?.length) return {ok:false,reason:'tree'};
      const copied = copyPublicMoment(tree, item, location.origin);
      // #2356: 담기는 새 순간 하나만 실어 보낸다(기존 순간들은 병합이 그대로 둔다).
      try { member.apply('boardSync', {moments: copied.moments.filter((m)=>m.id===copied.copiedId)}, {treeId, momentId: copied.momentId}); }
      catch { return {ok:false,reason:'save'}; }
      return {ok:true,treeId};
    },
    // #1918 13번: '내 순간'의 공유 안 한 순간에서 '트리'는 없는 공유 주소 대신 내 트리의 그 순간(책)으로 간다.
    onOpenOwnMoment: item => {
      if (getSource() !== 'server' || !getMember()?.snapshot().owned) return false;
      const tree = (getModel()?.trees || []).find(t => t.moments?.some(m => m.id === item?.id));
      if (!tree) return false;
      closeDialog($('community-panel'));
      setCurrent('track59-sketchbook.html'); choose(tree.id, item.id); writeLocation();
      return true;
    },
    notify: (text, options) => notify(text, options),
    memberLogin: () => openSettingsData('new-tree'),
    // #2440: 내 나라 미설정 안내의 설정 바로가기.
    onOpenSettings: () => { closeDialog($('community-panel')); openSettingsData(); },
    // 이슈 457 5번: 공유할 내 트리가 있어야 "내 트리 공유하기" — 로그아웃·트리 0개는 "첫 트리 만들기"로 바뀐다.
    hasOwnTree: () => getSource() === 'server' && !!getMember()?.snapshot().owned && (getModel()?.trees?.length || 0) > 0,
    // #1356: '내 순간' 칩은 로그인 상태에서만 보인다 — 서버Source의 소유 계정이 기준.
    // #2347: 방문 화면에서는 방문자 계정 확인이 끝난 사람도 로그인한 사람이다(안내 줄 공감 칩·댓글 쓰기 공통).
    isMember: () => (getMember()?.snapshot().phase === 'synced' && !!getMember()?.snapshot().writable)
      || (getSource() === 'share' && !!deps.getVisitorAccount?.()),
    requireLogin: intent => requireLogin(intent),
    writeMember: () => deps.writeMember?.() || false,
    // #2633 4번: 지역 즐겨찾기는 계정 설정(prefs.favoriteCountries)에 저장한다. migration 없음.
    getFavoriteCountries: () => normalizeFavoriteCountries(memberPrefs(getMember())?.favoriteCountries),
    setFavoriteCountries: codes => {
      const member = getMember();
      const next = normalizeFavoriteCountries(codes);
      if (!member?.snapshot?.().owned) return false;
      try { member.apply('setPrefs', {favoriteCountries: next}); } catch { return false; }
      if (window.LT41) window.LT41.prefs = memberPrefs(member);
      return true;
    },
    communityFollows: deps.communityFollows,
    onShareOwn: () => {
      closeDialog($('community-panel'));
      if (!getMember()?.snapshot().owned) { requireLogin('new-tree'); return; }
      if (getSource() === 'server' && window.LT41) openSharePanel();
      else { notify('로그인하고 공유할 내 트리를 먼저 선택해 주세요.'); openSettingsData(); }
    },
    onStartRecord: subject => {
      closeDialog($('community-panel'));
      if (!getMember()?.snapshot().owned) { requireLogin('new-tree'); return; }
      if (getSource() !== 'server') {
        notify('로그인한 뒤 내 계정에 새 트리를 시작할 수 있어요. 원본 공개 트리는 복사하지 않아요.');
        openSettingsData('new-tree'); return;
      }
      journey.openFirstJourney({subject: subject || ''});
    }
  });
  return mountPanel;
}
