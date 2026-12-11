import {t} from '../i18n/index.mjs';

export function viewerHideBody() {
  return `
<p class="panel-note">${t('settings.viewerHideNote')}</p>
<div id="settings-viewer-hide-list" class="settings-viewer-hide-list"></div>
<div class="button-row"><button id="settings-viewer-hide-clear" type="button">${t('settings.viewerHideClearBtn')}</button></div>
`;
}

export function blockedBody() {
  return `
<p class="panel-note">${t('settings.blockedNote')}</p>
<div id="settings-blocked-list" class="settings-viewer-hide-list settings-blocked-list"></div>
`;
}

export function followsBody() {
  return `
<p class="panel-note">${t('settings.followsNote')}</p>
<div id="settings-follows-list" class="settings-viewer-hide-list settings-follows-list"></div>
`;
}
