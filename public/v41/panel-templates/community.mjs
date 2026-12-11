import { DISCOVER_MIN_MOMENTS } from '../first-tree-guide.mjs';
import {t} from '../i18n/index.mjs';

export const communityBody = `<div class="community-tabs" role="tablist" aria-label="${t('explore.tabListAria')}"><button type="button" id="community-tab-trees" role="tab" aria-selected="true" aria-controls="community-tree-panel">${t('explore.tabTrees')}</button><button type="button" id="community-tab-moments" role="tab" aria-selected="false" aria-controls="community-moments-panel">${t('explore.tabMoments')}</button></div><div id="community-tree-panel" role="tabpanel" aria-labelledby="community-tab-trees"><div class="panel-heading"><div><h2 id="community-title">${t('explore.exploreHeading')}</h2></div></div>
<p class="panel-note"><span class="community-note-mark">※</span> ${t('explore.publicNote',{count:DISCOVER_MIN_MOMENTS})}</p>
<form id="community-search-form" class="community-toolbar"><label class="sr-only" for="community-query">${t('explore.searchLabel')}</label><input id="community-query" type="search" maxlength="80" placeholder="${t('explore.searchLabel')}" autocomplete="off"><label class="community-sort-label"><span class="sr-only">${t('explore.sortWord')}</span><select id="community-sort" aria-label="${t('explore.sortWord')}"><option value="newest">${t('explore.sortNewest')}</option><option value="popular">${t('explore.sortPopular')}</option></select></label></form>
<div class="community-results"><p id="community-feedback" role="status"></p><section id="community-list" aria-live="polite"></section><button id="community-more" type="button" hidden>${t('explore.moreTrees')}</button></div>
</div>
<div id="community-moments-panel" role="tabpanel" aria-labelledby="community-tab-moments" hidden></div>
`;
