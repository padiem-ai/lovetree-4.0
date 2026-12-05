export const viewerHideBody = `
<p class="panel-note">둘러보기·순간에서 숨긴 트리·순간·기록자입니다. 상대에게는 알리지 않으며, 링크나 검색으로 들어오면 그대로 보입니다. 로그인하면 계정에 저장돼 다른 기기에서도 같고, 로그아웃한 상태에서는 이 기기에만 둡니다.</p>
<div id="settings-viewer-hide-list" class="settings-viewer-hide-list"></div>
<div class="button-row"><button id="settings-viewer-hide-clear" type="button">모두 다시 보기</button></div>
`;

export const blockedBody = `
<p class="panel-note">숨긴 공개자는 서로의 트리와 댓글이 보이지 않아요. 다시 보게 하면 바로 돌아옵니다.</p>
<div id="settings-blocked-list" class="settings-viewer-hide-list settings-blocked-list"></div>
`;

export const followsBody = `
<p class="panel-note">조용히 팔로우한 공개 기록자예요. 상대에게는 알리지 않아요. 끊으면 바로 빠지고, 되돌리기로 다시 잇습니다.</p>
<div id="settings-follows-list" class="settings-viewer-hide-list settings-follows-list"></div>
`;
