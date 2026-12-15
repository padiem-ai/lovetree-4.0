// #1611: Explicit ownership of every test referenced by the screen jobs.
// Unknown tests fail open to all. Common tests are consolidated into screen-common-a/b.
export const TEST_OWNERS = {
  "tests/admin-view.test.mjs": ["common"],
  "tests/save-state-1985.test.mjs": ["shell"],
  "tests/updates-card-611-followup.test.mjs": ["explore/settings", "book"],
  "tests/updates-screen-611.test.mjs": ["explore/settings"],
  "tests/v41-ai-reactions-setting-2246.test.mjs": ["explore/settings"],
  "tests/updates-screen-b-611.test.mjs": ["explore/settings"],
  "tests/v41-1284-home.test.mjs": ["home"],
  "tests/v41-1286-moments.test.mjs": ["explore/settings"],
  "tests/v41-1440-cleanup-cards.test.mjs": ["board", "shell"],
  "tests/v41-2225-font-fallback.test.mjs": ["home"],
  "tests/v41-932-937-board-legend.test.mjs": ["board"],
  "tests/v41-970-cleanup-fab.test.mjs": ["shell"],
  "tests/v41-970-shelf-date.test.mjs": ["shelf"],
  "tests/v41-a11y-514-remaining.test.mjs": ["common"],
  "tests/v41-a11y-shell-names.test.mjs": ["common"],
  "tests/v41-a11y-views.test.mjs": ["common"],
  "tests/v41-account-menu-2078.test.mjs": ["shell", "explore/settings"],
  "tests/v41-account-settings.test.mjs": ["explore/settings", "board"],
  "tests/v41-auth-skin.test.mjs": ["shell"],
  "tests/v41-board-card-contrast.test.mjs": ["board"],
  "tests/v41-board-frame-height-2328.test.mjs": ["board"],
  "tests/v41-board-cursor-detail.test.mjs": ["board", "book"],
  "tests/v41-board-date-edit-608.test.mjs": ["board"],
  "tests/v41-board-partial-save-2356.test.mjs": ["board"],
  "tests/v41-tag-save-2373.test.mjs": ["board"],
  "tests/v41-board-map-tree-title.test.mjs": ["board", "map"],
  "tests/v41-board-mobile-plus.test.mjs": ["board"],
  "tests/v41-board-order-619.test.mjs": ["board"],
  "tests/v41-board-pinboard-582.test.mjs": ["board"],
  "tests/v41-board-pinboard2-601.test.mjs": ["board"],
  "tests/v41-board-readonly-520-521.test.mjs": ["board"],
  "tests/v41-board-stack-619.test.mjs": ["board"],
  "tests/v41-board-theme-flow.test.mjs": ["board", "map"],
  "tests/v41-board-unused-1722.test.mjs": ["board"],
  "tests/v41-board-wide-view-536.test.mjs": ["board"],
  "tests/v41-board-yt-overlap-553.test.mjs": ["board"],
  "tests/v41-book-closed-focus-519.test.mjs": ["book"],
  "tests/v41-book-contrast-515-516.test.mjs": ["book"],
  "tests/v41-book-folio-contrast-522.test.mjs": ["book"],
  "tests/v41-book-fullscreen-833.test.mjs": ["book"],
  "tests/v41-book-long-note.test.mjs": ["book"],
  "tests/v41-book-page-bottom-2227.test.mjs": ["book"],
  "tests/v41-moment-add-2248.test.mjs": ["book"],
  "tests/v41-moment-edit-2248.test.mjs": ["book"],
  "tests/v41-quick-title-2323.test.mjs": ["book"],
  "tests/v41-book-play-584.test.mjs": ["book", "board", "shelf", "map"],
  "tests/v41-book-reel-2251.test.mjs": ["book"],
  "tests/v41-book-share-2227.test.mjs": ["book"],
  "tests/v41-book-single-537.test.mjs": ["book"],
  "tests/v41-book-youtube-lazy-1365.test.mjs": ["book"],
  "tests/v41-book-youtube-continue-2251.test.mjs": ["book"],
  "tests/v41-bookmark-import-2520-finish.test.mjs": ["home", "shell", "explore/settings"],
  "tests/v41-bookmark-import-screen.test.mjs": ["shell", "explore/settings"],
  "tests/v41-bottom-links-850.test.mjs": ["home"],
  "tests/v41-community-chips-784.test.mjs": ["explore/settings"],
  "tests/v41-dialog-unify-1109.test.mjs": ["shell", "board", "book", "shelf", "map"],
  "tests/v41-empty-tree-463.test.mjs": ["shell", "book"],
  "tests/v41-explore-1918.test.mjs": ["explore/settings"],
  "tests/v41-explore-moments-1025.test.mjs": ["explore/settings", "shelf"],
  "tests/v41-explore-moments-orientation-2271.test.mjs": ["explore/settings"],
  "tests/v41-explore-sort-search-1363.test.mjs": ["explore/settings"],
  "tests/v41-explore-views-2270.test.mjs": ["explore/settings"],
  "tests/v41-explore-cycle-2318.test.mjs": ["explore/settings"],
  "tests/v41-visit-moments-entry-2271.test.mjs": ["explore/settings"],
  "tests/v41-moment-list-2614.test.mjs": ["explore/settings"],
  "tests/v41-stage-same-video-2627.test.mjs": ["explore/settings"],
  "tests/v41-tree-check-2521.test.mjs": ["explore/settings"],
  "tests/v41-explore-card-story-2270.test.mjs": ["explore/settings"],
  "tests/v41-font-floor-548.test.mjs": ["common"],
  "tests/v41-frame-blank-996.test.mjs": ["common"],
  "tests/v41-graph-842-841.test.mjs": ["map"],
  "tests/v41-header-ia.test.mjs": ["shell", "board"],
  "tests/v41-header-tabs-mobile.test.mjs": ["shell", "shelf"],
  "tests/v41-home-1010.test.mjs": ["home", "book"],
  "tests/v41-home-add-1349.test.mjs": ["home", "shell", "board", "book", "map"],
  "tests/v41-home-back-1289.test.mjs": ["home"],
  "tests/v41-home-card-1077.test.mjs": ["home", "shell"],
  "tests/v41-home-discover-history-1289.test.mjs": ["home", "explore/settings"],
  "tests/v41-home-screen-952.test.mjs": ["home", "shelf", "board", "book", "map"],
  "tests/v41-home-screen-952-moments.test.mjs": ["home", "shelf", "board", "book", "map"],
  "tests/v41-i18n-overflow-2562.test.mjs": ["board", "shelf"],
  "tests/v41-inbox-display.test.mjs": ["shell", "board"],
  "tests/v41-journal-body-cap-1960.test.mjs": ["shell"],
  "tests/v41-local-date-547.test.mjs": ["common"],
  "tests/v41-logo-home.test.mjs": ["shell", "board", "book", "shelf", "map"],
  "tests/v41-map-contrast.test.mjs": ["map"],
  "tests/v41-map-fan-open.test.mjs": ["map"],
  "tests/v41-map-fly-2290.test.mjs": ["map"],
  "tests/v41-shared-state-map-2290.test.mjs": ["map"],
  "tests/v41-map-open-book-518.test.mjs": ["map", "book"],
  "tests/v41-map-relations-601.test.mjs": ["map"],
  "tests/v41-map-theme-flow.test.mjs": ["map"],
  "tests/v41-media-vertical.test.mjs": ["home", "book", "board"],
  "tests/v41-tiktok-detail-791.test.mjs": ["home", "book", "board"],
  "tests/v41-moment-detail-2230.test.mjs": ["home"],
  "tests/v41-detail-fan-picks-818.test.mjs": ["home"],
  "tests/v41-stale-sync-2329.test.mjs": ["home", "shelf"],
  "tests/v41-my-news-screen-1098.test.mjs": ["explore/settings"],
  "tests/v41-network-toolbar-517.test.mjs": ["map"],
  "tests/v41-news-overlay-2078.test.mjs": ["shell", "explore/settings"],
  "tests/v41-nov-feedback-2548.test.mjs": ["board", "book", "map"],
  "tests/v41-ops-1917-46.test.mjs": ["common"],
  "tests/v41-orbit-535-float-overlap.test.mjs": ["home"],
  "tests/v41-public-state-1916.test.mjs": ["shell", "shelf", "explore/settings"],
  "tests/v41-quick-add.test.mjs": ["home", "shell", "book"],
  "tests/v41-quick-gap.test.mjs": ["shell"],
  "tests/v41-screen-audit-board.test.mjs": ["common"],
  "tests/v41-screen-audit-common.test.mjs": ["common"],
  "tests/v41-screen-audit-home.test.mjs": ["common"],
  "tests/v41-screen-audit-map-media.test.mjs": ["common"],
  "tests/v41-screen-audit-share-window.test.mjs": ["common"],
  "tests/v41-screen-audit-shelf-book.test.mjs": ["common"],
  "tests/v41-screen-audit-shell-header.test.mjs": ["common"],
  "tests/v41-screen-audit-tabs.test.mjs": ["common"],
  "tests/v41-screen-audit-touch.test.mjs": ["common"],
  "tests/v41-share-guest-635.test.mjs": ["common"],
  "tests/v41-shelf-book-actions-2236.test.mjs": ["shelf"],
  "tests/v41-shared-state-shelf-2286.test.mjs": ["shelf"],
  "tests/v41-shelf-new-tree.test.mjs": ["shelf", "shell", "board", "book"],
  "tests/v41-assist-panel.test.mjs": ["shell", "shelf"],
  "tests/v41-assist-suggest-fold-2613.test.mjs": ["shell"],
  "tests/v41-moment-add-tidy-2626.test.mjs": ["shell"],
  "tests/v41-assist-phone-half.test.mjs": ["shell", "home"],
  "tests/v41-assist-layout-dock.test.mjs": ["shell"],
  "tests/v41-assist-entry-2567.test.mjs": ["shell"],
  "tests/v41-assist-entry-tree-board-book-2567.test.mjs": ["shell", "board", "book"],
  "tests/v41-assist-find-2502.test.mjs": ["shell", "book", "shelf"],
  "tests/v41-shell-deploy-switch.test.mjs": ["shell"],
  "tests/v41-shell-dialogs.test.mjs": ["shell", "home"],
  "tests/v41-shell-notice.test.mjs": ["shell", "book", "map"],
  "tests/v41-theme-ab.test.mjs": ["common"],
  "tests/v41-timeout-order-1924.test.mjs": ["shell"],
  "tests/v41-token-color-886.test.mjs": ["common"],
  "tests/v41-topmenu-885.test.mjs": ["shell", "board", "book", "shelf", "map"],
  "tests/v41-tree-layout-777.test.mjs": ["shell", "book"],
  "tests/v41-tree-firstfit-2237.test.mjs": ["shell"],
  "tests/v41-xmas-toolbar-2663.test.mjs": ["shell"],
  "tests/v41-tree-line-view-row.test.mjs": ["book", "board", "shelf", "map", "shell"],
  "tests/v41-tree-rename-tips-571.test.mjs": ["shell", "book"],
  "tests/v41-tree-tag-small-862.test.mjs": ["shell"],
  "tests/v41-tree-tips-549.test.mjs": ["shell"],
  "tests/v41-view-a11y-panel.test.mjs": ["shell"],
  "tests/v41-write-panel-868.test.mjs": ["shell"],
  "tests/v41-write-tab-462.test.mjs": ["shell", "book"],
  "tests/v41-explore-card-count-pad-2235.test.mjs": ["explore/settings"],
  "tests/v41-explore-2633.test.mjs": ["explore/settings"],
  "tests/v41-visit-caption-1765.test.mjs": ["explore/settings", "book", "board", "map"]
};

// 기능별 파일의 화면 소유. 명시한 파일은 공용 셸 경로 규칙보다 먼저 고른다.
export const SCREEN_SOURCE_OWNERS = Object.freeze({
  "public/v41/community-discover-views.mjs": ["explore/settings"],
  "public/v41/shell/message-share.mjs": ["shelf", "book"],
  "public/v41/shell/message-community.mjs": ["explore/settings"]
});

// #2750: 공유 소스가 바뀌면 방문 화면 시험(tests/v41-visit-caption-1765)이 골라져야 한다.
// 이 시험은 화면 잡 기준 명령(baseline)에 없어 영역 소유만으로는 좁혀 고르기에 들어가지 못했다(#2733에서 못 잡음).
// 그래서 소스 파일을 시험 파일로 직접 짚고, 브라우저 시험 환경값도 함께 적는다.
export const SCREEN_SOURCE_TESTS = Object.freeze({
  "server/share-service.js": ["tests/v41-visit-caption-1765.test.mjs"],
  "server/public-share-access.js": ["tests/v41-visit-caption-1765.test.mjs"],
  "server/share-visits-service.js": ["tests/v41-visit-caption-1765.test.mjs"],
  "server/social-access.js": ["tests/v41-visit-caption-1765.test.mjs"],
  "server/hidden-share.js": ["tests/v41-visit-caption-1765.test.mjs"],
  "public/v41/shell/message-share.mjs": ["tests/v41-visit-caption-1765.test.mjs"],
  "tests/helpers/visit-world-1929.mjs": ["tests/v41-visit-caption-1765.test.mjs"]
});

export const SCREEN_TEST_ENV = Object.freeze({
  "tests/v41-visit-caption-1765.test.mjs": Object.freeze({ LT_1765_REQUIRE: "1" })
});

// Source-wide shared paths are separate from test owners. A change here affects every screen.
export const SHARED_SCREEN_SOURCES = Object.freeze([
  /^public\/v41\/shell\//,
  /^public\/v41\/shell\.css$/,
  /^public\/v41\/frame-messages\.js$/
]);

// 화면에 들어갈 때 받는 전용 스타일은 해당 화면의 잡만 고른다.
export const SCREEN_STYLE_OWNERS = Object.freeze({
  'public/v41/community-explore.css': ['explore/settings'],
  'public/v41/home.css': ['home'],
  'public/v41/account-menu.css': ['shell'],
  'public/v41/settings-screen.css': ['explore/settings'],
  'public/v41/share-screen.css': ['shell']
});

export const PANEL_TEMPLATE_SOURCES = Object.freeze([
  [/^public\/v41\/record-settings-lists\.mjs$/, ['explore/settings']],
  [/^public\/v41\/panel-templates\/community\.mjs$/, ['explore/settings']],
  // record-lists는 설정 목록뿐 아니라 계정 설정 시험(A3)이 여는 보드 화면 검증에도 닿는다.
  [/^public\/v41\/panel-templates\/record-lists\.mjs$/, ['explore/settings', 'board']],
  [/^public\/v41\/panel-templates\/cleanup\.mjs$/, ['board', 'shell']],
  [/^public\/v41\/panel-templates\/(?:tags|video-dup)\.mjs$/, ['shell']]
]);

// The ownership table is the only authority for cross-screen test files.
export const COMMON_OWNER_TESTS = Object.freeze(Object.entries(TEST_OWNERS)
  .filter(([, owners]) => owners.includes('common')).map(([file]) => file).sort());
