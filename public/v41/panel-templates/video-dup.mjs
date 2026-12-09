import {t} from '../i18n/index.mjs';

export function videoDuplicateBody() {
  return `<p id="video-dup-text" class="panel-note"></p><div class="button-row"><button id="video-dup-view" type="button">${t('panel.videoDupView')}</button><button id="video-dup-skip" type="button">${t('panel.videoDupSkip')}</button><button id="video-dup-continue" class="primary" type="button">${t('panel.videoDupContinue')}</button></div>`;
}
