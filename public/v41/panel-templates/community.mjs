import { DISCOVER_MIN_MOMENTS } from '../first-tree-guide.mjs';

export const communityBody = `<div class="community-tabs" role="tablist" aria-label="둘러보기 보기"><button type="button" id="community-tab-trees" role="tab" aria-selected="true" aria-controls="community-tree-panel">트리</button><button type="button" id="community-tab-moments" role="tab" aria-selected="false" aria-controls="community-moments-panel">순간</button></div><div id="community-tree-panel" role="tabpanel" aria-labelledby="community-tab-trees"><div class="panel-heading"><div><h2 id="community-title">마음이 머무는 순간들을<br>천천히 감상해 보세요</h2></div><p class="panel-note community-note"><span class="community-note-mark">※</span> <span id="community-note-text">순간 ${DISCOVER_MIN_MOMENTS}개 이상인 공개 트리</span></p></div>
<form id="community-search-form" class="community-toolbar"><label class="sr-only" for="community-query">가수·노래·무대 찾기</label><input id="community-query" type="search" maxlength="80" placeholder="가수·노래·무대 찾기" autocomplete="off"><label class="community-sort-label"><span class="sr-only">정렬</span><select id="community-sort" aria-label="정렬"><option value="newest">최신</option><option value="popular">많이 담긴</option></select></label></form>
<div class="community-results"><p id="community-feedback" role="status"></p><section id="community-list" aria-live="polite"></section><button id="community-more" type="button" hidden>다음 공개 트리 보기</button></div>
</div>
<div id="community-moments-panel" role="tabpanel" aria-labelledby="community-tab-moments" hidden></div>
`;
