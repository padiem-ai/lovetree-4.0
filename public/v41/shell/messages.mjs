import {displayTreeTitle} from '../tree-name.mjs';
import {visitEntryRoute} from '../selection-location.mjs';
import {watchFrameMessages} from './message-frames.mjs';
import {createSharePanel} from './message-share.mjs';

export {lastShelfTreeId} from './message-frames.mjs';

export function createMessages(deps) {
  watchFrameMessages(deps, () => openSharePanel());
  const {openSharePanel} = createSharePanel(deps);

  // 둘러보기 연결도 창 모듈과 함께 받는다. 열기 단추는 기존 화면 모듈이 바로 연결한다.
  const mountCommunity = deps.mountCommunity || (() => import('../community-panel.mjs').then(m => m.mountCommunity));
  const loadCommunity = () => Promise.all([mountCommunity(), import('./message-community.mjs')])
    .then(([mount, {createCommunityMount}]) => createCommunityMount(deps, {openSharePanel, displayTreeTitle, visitEntryRoute}).bind(null, mount));
  if (deps.communityScreen?.connect) {
    deps.communityScreen.connect(loadCommunity, (mount, getShareContext) => mount(getShareContext), deps.notify);
  } else if (deps.mountCommunity) {
    void loadCommunity().then(mount => mount());
  }

  return {openSharePanel};
}
