import {mountViewerHideSettings} from './shell/viewer-hide-settings.mjs';
import {mountBlockedSettings} from './shell/blocked-settings.mjs';
import {mountFollowSettings} from './shell/follow-settings.mjs';

export function mountRecordSettingsLists(deps) {
  return [
    mountViewerHideSettings(deps).paint,
    mountBlockedSettings(deps).reload,
    mountFollowSettings(deps).reload
  ];
}
