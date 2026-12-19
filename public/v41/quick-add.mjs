import {getLang,t} from './i18n/index.mjs';
import {INBOX_SUBJECT} from './domain.mjs';
import {formatDisplayDate} from './book-usability.mjs';

// 빠른 추가의 순수 계산 (2026-11-09, #빠른 추가 ②).
// 화면은 이 파일의 판정만 쓰고, DOM은 shell/quick-add.mjs가 만진다(docs/TESTING.md).
// 데이터 규칙(quickAdd·inbox)은 로컬1 계약을 따른다 — 화면은 이름만 쓴다.

export const QUICK_INBOX_LABEL = t('quickAdd.inbox');
export const QUICK_SAVED_TEXT = t('quickAdd.savedInbox');
export const QUICK_REFINE_LABEL = t('quickAdd.refine');
export const DROP_VEIL_TEXT = t('quickAdd.dropVeil');
export const QUICK_EMPTY_ERROR = t('quickAdd.emptyError');
export const QUICK_INVALID_ERROR = t('quickAdd.invalidError');
// #343(2026-11-10): 미리보기 카드·붙여넣기 알약·안내 줄의 표시 규칙은 이 파일의 순수 함수가 정한다.
export const QUICK_PASTE_LABEL = t('quickAdd.paste');
export const QUICK_CLEAR_LABEL = t('quickAdd.clear');
export const QUICK_EMPTY_PREVIEW = t('quickAdd.emptyPreview');
export const QUICK_INVALID_PREVIEW = t('quickAdd.invalidPreview');
export const QUICK_PASTE_EMPTY = t('quickAdd.pasteEmpty');
export const QUICK_PASTE_ERROR = t('quickAdd.pasteError');
export const DROP_LOGIN_NOTICE = t('quickAdd.loginToSave');
export const DROP_READONLY_NOTICE = t('journey.readOnly');
// #638(고른 트리 우선): 담기 창의 트리 한 줄·단추·담은 안내는 고른 트리 이름을 따른다.
// 트리가 0개일 때는 기본 트리('모아둔 순간')가 새로 만들어지므로 QUICK_INBOX_LABEL을 쓴다.
export function quickTreeName(tree, fallback = t('shell.tree')) {
  const name = tree?.title || tree?.subject;
  return tree?.inbox === true && name === INBOX_SUBJECT ? t('quickAdd.inbox') : String(name || '') || fallback;
}
export function quickDuplicateDate(value) { return formatDisplayDate(value, getLang() === 'ko' ? 'long' : 'dash'); }
export function quickTreeLineText(name) { return t('quickAdd.treeLine', {name}); }
// #1940 26번: 트리가 하나도 없는 새 회원은 '모아둔 순간'이 무엇인지 모른다 — 새로 만들어진다는 것을 말해 준다.
export const QUICK_FIRST_TREE_LINE = t('quickAdd.firstTree');
// 이슈 671: '그 순간 다음에 담기'로 열렸을 때의 트리 한 줄 — 어디에 담기는지 순간 제목까지 알려 준다.
// 하은 2회차 손질 ③(261116): '두 번째 트리 트리에 담겨요'처럼 이름이 '트리'로 끝나면 겹쳤다 — 이름을 그대로 쓴다.
export function quickTreeAfterText(momentTitle, name) { return t('quickAdd.treeAfter', {momentTitle, name}); }
// #2626 6: 바로 저장 단추와 확인 창 단추의 차이를 이름으로 보인다 — 트리 이름은 위 줄이 말한다.
export const QUICK_SUBMIT_TEXT = t('quickAdd.submit');
export function quickSubmitText() { return QUICK_SUBMIT_TEXT; }
// #2626 2: '늘 열릴 트리' 별표 — 목록의 각 트리 옆에 하나만 표시한다(화면 읽기용 이름 포함).
export const QUICK_STAR_TEXT = '★';
export function quickStarLabel(name, starred) { return starred ? t('quickAdd.starOn', {name}) : t('quickAdd.starChoose', {name}); }
export function quickSavedTreeText(name) { return t('quickAdd.savedTree', {name}); }
// #2945/#2949: 담은 뒤 결과 카드는 실제로 담긴 트리 이름으로 말한다('모아둔 순간'은 고른 트리가 없을 때만).
export function savedTreeCardText(name) {
  const tree = String(name ?? '').trim() || t('quickAdd.inbox');
  return t('quickAdd.savedCard', {name: tree});
}

function httpUrl(value) {
  try {
    const parsed = new URL(String(value ?? '').trim());
    return ['http:', 'https:'].includes(parsed.protocol) ? parsed.href : '';
  } catch {
    return '';
  }
}

function readData(dataTransfer, type) {
  if (!dataTransfer) return '';
  if (typeof dataTransfer === 'string') return type === 'text/plain' ? dataTransfer : '';
  try { return String(dataTransfer.getData?.(type) || ''); } catch { return ''; }
}

// dataTransfer의 text/uri-list를 먼저, 없으면 text/plain을 본다.
// uri-list는 한 줄에 URL 하나이고 '#'으로 시작하는 줄은 주석이다(RFC 2483).
export function extractDropUrl(dataTransfer) {
  for (const raw of readData(dataTransfer, 'text/uri-list').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const url = httpUrl(line);
    if (url) return url;
  }
  return httpUrl(readData(dataTransfer, 'text/plain'));
}

// 드래그 중인 것이 우리가 받을 수 있는 것인지(주소 글자 또는 파일)만 본다.
export function hasDropPayload(dataTransfer) {
  if (!dataTransfer) return false;
  const types = Array.from(dataTransfer.types || []).map(String);
  if (types.includes('text/uri-list') || types.includes('text/plain') || types.includes('Files')) return true;
  return Array.from(dataTransfer.files || []).length > 0;
}

export function firstImageFile(dataTransfer) {
  const files = Array.from(dataTransfer?.files || []);
  return files.find((file) => /^image\//.test(String(file?.type || ''))) || null;
}

// #2949: 유튜브 주소 가운데 영상 주소(watch·shorts·live·embed·youtu.be)만 영상으로 본다.
// 피드·채널·검색·재생목록만 있는 주소는 영상 주소가 아니다.
function youtubeHost(value) {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be';
  } catch { return false; }
}
function youtubeVideoIdFromUrl(value) {
  let parsed;
  try { parsed = new URL(value); } catch { return ''; }
  const host = parsed.hostname.toLowerCase();
  if (host === 'youtu.be' || host === 'www.youtu.be') {
    const id = parsed.pathname.split('/').filter(Boolean)[0] || '';
    return /^[A-Za-z0-9_-]+$/.test(id) ? id : '';
  }
  if (!(host === 'youtube.com' || host.endsWith('.youtube.com'))) return '';
  const pathname = (parsed.pathname || '/').replace(/\/+$/, '') || '/';
  if (pathname === '/watch') return String(parsed.searchParams.get('v') || '').trim();
  const single = /^\/(shorts|live|embed)\/([A-Za-z0-9_-]+)/.exec(pathname);
  return single ? single[2] : '';
}
function youtubePlaylistOnly(value) {
  try {
    const parsed = new URL(value);
    const pathname = (parsed.pathname || '/').replace(/\/+$/, '') || '/';
    return pathname === '/playlist' || (!youtubeVideoIdFromUrl(value) && parsed.searchParams.has('list'));
  } catch { return false; }
}
// 붙여 넣은 주소를 즉시 판정한다. 빈 값과 지원하지 않는 주소를 구분한다.
export function parseQuickUrl(url, describe) {
  const value = String(url ?? '').trim();
  if (!value) return { status: 'empty', kind: 'none', value: '', videoId: '', label: '' };
  // #2949: 유튜브 주소인데 영상 주소가 아니면 담지 않는다(피드·채널·검색·재생목록만 등).
  if (youtubeHost(value) && !youtubeVideoIdFromUrl(value)) {
    return { status: 'notvideo', kind: 'youtube', value, videoId: '', label: '', thumb: '', playlist: youtubePlaylistOnly(value) };
  }
  let media = null;
  try { media = describe(value); } catch { media = null; }
  if (!media || !media.openUrl || media.kind === 'none' || media.kind === 'invalid') {
    return { status: 'invalid', kind: 'invalid', value, videoId: '', label: '', thumb: '' };
  }
  // 썸네일 주소는 기존 판정 한 벌(LTMedia.describe의 loadUrl)을 재사용한다 — 새로 만들지 않는다.
  return { status: 'ok', kind: media.kind, value, videoId: media.videoId || '', label: media.label || '', thumb: media.loadUrl || '' };
}
// #2949: 영상 주소가 아닌 유튜브 주소에 붙이는 안내 글.
export function notVideoText(parsed) {
  if (!parsed || parsed.status !== 'notvideo') return '';
  return parsed.playlist ? t('quickAdd.playlistNotVideo') : t('quickAdd.notVideoUrl');
}

// 미리보기 카드가 그릴 것: empty(빗금 안내) · invalid(같은 틀에 안내) · youtube · link.
// 화면(shell/quick-add.mjs)은 이 판정만 보고 그리고, 시험은 표로 확인한다.
export function previewState(parsed) {
  if (!parsed || parsed.status === 'empty') return 'empty';
  if (parsed.status === 'notvideo') return 'notvideo';
  if (parsed.status !== 'ok') return 'invalid';
  // #791: 틱톡은 영상 정보(제목·썸네일)를 서버에서 받아 미리보기에 보이므로 따로 가른다.
  if (parsed.kind === 'tiktok') return 'tiktok';
  // #791 2단계: 비메오도 영상 정보를 서버에서 받는다(가로 영상).
  if (parsed.kind === 'vimeo') return 'vimeo';
  return parsed.kind === 'youtube' ? 'youtube' : 'link';
}

// 금테 꼬리표: 어디서 온 주소인지 한눈에. YouTube는 Shorts·Live 모양까지 구분한다.
export function previewTag(url, kind = '') {
  let parsed;
  try { parsed = new URL(String(url ?? '').trim()); } catch { return ''; }
  if (!['http:', 'https:'].includes(parsed.protocol)) return '';
  const host = parsed.hostname.replace(/^www\./, '');
  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com' || host === 'youtu.be') {
    const shape = (parsed.pathname.match(/^\/(shorts|live)\//) || [])[1];
    return shape ? `YOUTUBE · ${shape.toUpperCase()}` : 'YOUTUBE';
  }
  // #791: 틱톡은 긴 주소(www)와 짧은 주소(vm·vt) 모두 한 이름으로 보인다.
  if (kind === 'tiktok' || host === 'tiktok.com' || host === 'm.tiktok.com' || host === 'vm.tiktok.com' || host === 'vt.tiktok.com') return 'TIKTOK';
  // #791 2단계: 비메오는 긴 주소와 재생기 주소 모두 한 이름으로 보인다.
  if (kind === 'vimeo' || host === 'vimeo.com' || host === 'player.vimeo.com') return 'VIMEO';
  return kind === 'youtube' ? 'YOUTUBE' : host;
}

// 안내 줄 제목 요약: 한 줄로 접고 max자 뒤는 말줄임(안내 줄 높이가 고정이라서).
export function noticeSummary(title, max = 32) {
  const text = String(title ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  const chars = Array.from(text);
  return chars.length > max ? chars.slice(0, max).join('').trimEnd() + '…' : text;
}

// 담은 뒤 안내: "✓ 담았어요 · 제목 요약". 제목이 없으면 담긴 사실만 남긴다.
export function savedNoticeText(title) {
  const summary = noticeSummary(title);
  return summary ? t('quickAdd.savedWithTitle', {summary}) : t('quickAdd.saved');
}

// 놓았을 때 어디로 갈지를 한 곳에서 정한다.
// share는 아무것도 받지 않고(#315 읽기 전용), 예시·파일·비로그인은 기존 로그인 안내를 쓴다.
// 자세한 추가가 열려 있으면 주소 칸으로, 빠른 추가가 열려 있으면 그 모달로, 아니면 바로 저장한다.
// 사진 파일(#425 2번: 올린 사진은 나만 보기)은 늘 자세한 추가의 업로더로 보낸다 —
// 쉬운 추가 탭에는 사진 올리기가 없으므로 빠른 추가가 열려 있어도 자세한 추가로 옮긴다.
export function dropRoute({ source = 'example', owned = false, writable = false, quickOpen = false, editorOpen = false, image = false } = {}) {
  if (source === 'share') return { kind: 'ignore', target: '', veil: '' };
  if (source !== 'server' || !owned) return { kind: 'login', target: '', veil: '' };
  if (!writable) return { kind: 'readonly', target: '', veil: '' };
  if (image) return { kind: 'photo', target: 'editor', veil: t('quickAdd.dropPhoto') };
  if (quickOpen) return { kind: 'modal', target: 'quick', veil: t('quickAdd.dropQuick') };
  if (editorOpen) return { kind: 'editor', target: 'editor', veil: t('quickAdd.dropEditor') };
  return { kind: 'quick', target: 'quick', veil: DROP_VEIL_TEXT };
}

// #788 미리보기 체험: 서버가 없는 미리보기에서만 공유 주소를 창에 채워 보여준다.
// 운영 주소(lovetree.padiem.net)에서는 절대 켜지지 않는다.
export const SHARE_DEMO_NOTICE = t('quickAdd.demo');
// #788: 공유 값에서 영상 주소를 찾지 못했을 때 담기 화면에 띄우는 안내(기존 안내 줄 모양을 쓴다).
export const SHARE_NOT_FOUND_NOTICE = t('quickAdd.shareMissing');
export const SHARE_DEMO_SUBMIT_NOTICE = t('quickAdd.demoNoSave');
export function isShareDemoHost(hostname = '') {
  const host = String(hostname ?? '').toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host.endsWith('.pages.dev');
}
export function shareDemoWanted({ hostname = '', source = '', owned = false } = {}) {
  return isShareDemoHost(hostname) && source !== 'server' && owned !== true;
}

// #788 홈 화면 추가 안내: 안드로이드 크롬에서만, 설치 전이고 아직 세 번 미만일 때.
export const INSTALL_HINT_KEY = 'lt41.installHintShown';
export const INSTALL_HINT_MAX = 3;
export const INSTALL_HINT_TEXT = t('install.rowText');
export function isAndroidChrome(userAgent = '') {
  const ua = String(userAgent ?? '');
  return /Android/i.test(ua) && /Chrome\//i.test(ua)
    && !/(EdgA|OPR|Firefox|SamsungBrowser)/i.test(ua);
}
export function installHintWanted({ userAgent = '', standalone = false, count = 0 } = {}) {
  return isAndroidChrome(userAgent) && standalone !== true && Number(count) < INSTALL_HINT_MAX;
}

// #2553: 앱 설치 단추(beforeinstallprompt)와 설치 뒤 한 번 안내, 아이폰 사파리 홈 화면 추가 안내의 판정.
// 화면 배선은 shell/install-prompt.mjs가 맡는다 — 여기서는 표시 조건과 문구만 정한다.
export const INSTALL_PROMPT_DISMISSED_KEY = 'lt41.installPromptDismissed';
export const INSTALL_JUST_INSTALLED_KEY = 'lt41.installJustInstalled';
export const INSTALL_WELCOMED_KEY = 'lt41.installWelcomed';
export const INSTALL_BUTTON_TEXT = '설치하기';
export const INSTALL_CLOSE_TEXT = '닫기';
export const INSTALL_ROW_TEXT = '홈 화면에 추가하면 공유로 바로 담을 수 있어요.';
export const INSTALL_WELCOME_TEXT = '이제 유튜브·인스타에서 공유 → 러브트리로 바로 담을 수 있어요';
export const IOS_INSTALL_GUIDE_CAPTION = '사파리에서 공유 단추를 누르고 ‘홈 화면에 추가’를 고르면 앱처럼 열려요.';
// 브라우저가 설치를 허락했고(beforeinstallprompt를 받았고), 아직 설치 전이며, 닫은 기억이 없을 때만 단추를 보인다.
export function installPromptWanted({ promptReady = false, standalone = false, dismissed = false } = {}) {
  return promptReady === true && standalone !== true && dismissed !== true;
}
// 설치가 끝난 뒤 처음 열 때 한 번만 안내한다 — 설치 사실(appinstalled)과 안내 완료를 기기에 기억한다.
export function installWelcomeWanted({ standalone = false, justInstalled = false, welcomed = false } = {}) {
  return standalone === true && justInstalled === true && welcomed !== true;
}
// 아이폰·아이패드 사파리에서 아직 설치 전일 때만 그림 안내를 보인다(안드로이드 크롬과 달리 설치 단추가 없다).
export function isIosSafari(userAgent = '', standalone = false) {
  if (standalone === true) return false;
  const ua = String(userAgent ?? '');
  if (!/iPhone|iPad|iPod/i.test(ua)) return false;
  if (/(CriOS|FxiOS|EdgiOS|DuckDuckGo)/i.test(ua)) return false;
  return /Safari\//i.test(ua);
}
