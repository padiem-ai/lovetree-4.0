// #790: 영어 사전. 없는 키는 ko로 대체된다(시험이 목록을 보고한다).
export default {
  // Admin usage (#2407)
  'admin.usage.activeToday': 'Active today',
  'admin.usage.activeWindow': 'Active in last {days} days',
  'admin.usage.withdrawalsRequested': 'Withdrawal requests',
  'admin.usage.withdrawalsCompleted': 'Withdrawals completed',
  'admin.usage.withdrawals': 'Requests {requested} · completed {completed}',
  'admin.usage.youtube': "YouTube API units today",
  'admin.usage.youtubeDetail': '{used} of {cap} cap used',
  'admin.usage.youtubeHalf': 'Past half of the daily cap',
  'admin.usage.youtubeEighty': 'Past 80% of the daily cap',
  'admin.usage.youtubeBlocked': 'Daily cap reached for today',
  'admin.usage.unavailable': 'Could not load usage',
  'admin.usage.notTracked': 'Not tracked yet',
  'admin.usage.members': 'All members',
  'admin.usage.membersToday': '{today} joined today',
  'admin.usage.aiAutoModeration': 'AI auto-review today',
  'admin.usage.aiAssist': 'Assistant today',
  'admin.usage.aiLimit': 'Cap {limit}',
  'admin.usage.searches': 'Searches today',
  // Common
  'common.login': 'Log in',
  'common.myAccount': 'My account',
  'common.loginPrompt': 'Log in to use this feature.',
  'common.loginNotice': "You've been logged out. Please log in again.",
  'common.loginAgain': 'Log in again',
  'common.shareCopyFailed': "Couldn't copy. Please check the address with Open preview.",
  'common.emailMasked': 'Hidden',
  'common.momentLimit': 'A tree can hold up to {limit} moments.',
  'common.revisionCheckFailed': "Couldn't check the save number.",
  // Settings theme (theme.mjs)
  'settings.themeSessionOnly': "Couldn't save, so this will only apply for this session.",
  // Panel (video-dup.mjs)
  'panel.videoDupView': 'View that moment',
  'panel.videoDupSkip': 'Skip',
  'panel.videoDupContinue': 'Add anyway',
  // Board (board-wiring.js)
  'board.themeChanged': 'Switched to the {name} theme.',
  // Moment view (home.js)
  'moment.sameSongTitle': 'Other stages of the same song',
  'moment.sameSongStage': 'Stage',
  'moment.sameSongBy': 'Stage by @{handle}',
  // Book YouTube notice (book-youtube-availability.mjs)
  'book.youtubeUnavailable': "This video can't be played here.",
  'book.watchOnYoutube': 'Watch on YouTube',
  // Shell (navigation-runtime.mjs)
  'shell.navigationRuntime.uploadBlocked': 'Finish or cancel the file transfer first.',
  // Board hints (board-layout.js, board-plus.js)
  'board.moreHintScroll': 'There are moments below too. Scroll to see them.',
  'board.moreHintDrag': 'There are moments below too. Drag the empty board to see them.',

  // Shared header (header-state.mjs)
  'header.accountMenuAria': 'My account menu, signed in as {who}',
  'header.emptyInitial': 'Me',
  'header.treePicker': 'Choose a tree',
  'header.treeNone': 'No tree',
  'header.treePrefix': 'Tree: {title}',
  'header.treePickerAria': '{text}, change tree',
  'header.unsavedDraft': 'Unsaved record',
  'header.unsavedShort': 'Not saved',
  'header.unsavedSyncing': 'Saving your changes to the server. It will save again by itself in a moment.',
  'header.unsavedThrottled': 'Too many save requests right now. It will save again automatically in a moment.',
  'header.unsavedFailed': "Couldn't save to the server. Please check the save notice.",
  'header.writeStart': 'Get started',
  'header.writeNewTree': 'Create a new tree',
  'header.writeAddMoment': 'Add a moment',
  'header.homeFirstMoment': '＋ Add your first moment',
  'header.homeMoments': 'Moment list',
  'header.homeBrowse': 'Browse',
  'header.homeShelf': 'Library',
  'header.homeGuide': 'How it works',
  'header.tipRenameTitle': 'You can rename your tree now',
  'header.tipRenameBody': "We named it 'Gathered moments' automatically. Try a name you like better.",
  'header.tipViewsTitle': 'View it as a book, board, or map',
  'header.tipViewsBody': 'See the same record as a book, as cards, or as connected lines.',
  'header.themeSwitchAria': 'Switch to the {label} theme',
  'header.bookList': 'List',
  'header.book': 'Book',
  'header.bookListAria': 'View as a list',
  'header.bookAria': 'View as a book',
  'header.shelfCarousel': 'Carousel',
  'header.shelf': 'Shelf',
  'header.shelfCarouselAria': 'Carousel library view',
  // Scene candidates in the range picker(segment-capture.mjs, #1316)
  'segment.scenesTitle': 'Capture this scene',
  'segment.scenesUnavailable': 'Not available right now.',
  'header.shelfAria': 'Shelf view',

  // Tags (tag-line.mjs) — #2369 auto tag badge
  'tag.autoBadge': 'Auto',

  // #2440 discover region · country picker
  'discover.world': 'Worldwide',
  'discover.myCountry': 'My country',
  'discover.pickCountry': 'Pick your country in Settings to browse your country.',
  'discover.openSettings': 'Open settings',
  'settings.country': 'My country',
  'settings.countryDesc': 'Used only for My country browsing. Never shown on public pages.',
  'country.none': 'Not selected',
  'country.kr': 'South Korea',
  'country.us': 'United States',
  'country.jp': 'Japan',
  'country.th': 'Thailand',
  'country.ph': 'Philippines',
  'country.id': 'Indonesia',
  'country.vn': 'Vietnam',
  'country.tw': 'Taiwan',
  'settings.countrySaved': 'Country saved. It applies to My country browsing.',
  'settings.countryFailed': 'Could not save your country. Please try again shortly.',

  // Scout draft (shell/scout-draft.mjs) — new tag suggestions when no candidate tags matched (#823)
  'scout.newTags': 'New tag suggestions',
  // First tree guide (v41/home-first-tree-guide.js) — one-line guide on small screens
  'firstTree.smallLine': 'Add a moment to get started',
  'firstTree.makeFirst': 'Make your first tree',
  'scout.assistOpen': 'Ask the AI assistant',

  // Playlist import (playlist-import.mjs, #822) — failure messages by server reason code
  'playlist.unavailable': 'Not available right now.',
  'playlist.notPublic': "This doesn't look like a public playlist. Please check the address.",
  'playlist.mixUnsupported': "Mixes can't be loaded. Please paste a playlist address (list=…).",
};
