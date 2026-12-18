import {mountViewerHideSettings} from './shell/viewer-hide-settings.mjs';
import {mountBlockedSettings} from './shell/blocked-settings.mjs';
import {mountFollowSettings} from './shell/follow-settings.mjs';
import {mountPeopleProfileSettings} from './shell/people-profile-settings.mjs';

export function mountRecordSettingsLists(deps) {
  return [
    mountViewerHideSettings(deps).paint,
    mountBlockedSettings(deps).reload,
    mountFollowSettings(deps).reload,
    // #2824 D: 프로필 탭의 '내 프로필'(한마디·대표 트리)도 설정을 열 때 함께 읽는다.
    mountPeopleProfileSettings(deps).reload
  ];
}
