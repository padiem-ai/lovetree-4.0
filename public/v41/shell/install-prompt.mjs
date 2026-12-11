// 앱 설치 단추와 설치 뒤 한 번 안내 (#2553, 2026-12-11).
// 판정·문구는 ../quick-add.mjs 한 벌을 쓰고, 이 파일은 DOM과 브라우저 신호(beforeinstallprompt·appinstalled)만 만진다.
// 단추를 보이는 자리: 담기 창 아래 한 줄(첫 순간을 담은 뒤부터), 설정의 '앱으로 설치' 묶음.
// 아이폰 사파리는 설치 단추가 없으므로 같은 묶음에 '홈 화면에 추가' 그림 안내를 보인다.
import {
  INSTALL_PROMPT_DISMISSED_KEY, INSTALL_JUST_INSTALLED_KEY, INSTALL_WELCOMED_KEY,
  installPromptWanted, installWelcomeWanted, isIosSafari,
} from '../quick-add.mjs';
import { t } from '../i18n/index.mjs';

export function createInstallPrompt(deps) {
  const $ = deps.$;
  const win = deps.window || globalThis;
  const store = deps.storage || (() => { try { return globalThis.localStorage; } catch { return null; } })();
  let deferred = null;

  const read = (key) => { try { return store?.getItem(key) ?? null; } catch { return null; } };
  const write = (key, value) => { try { store?.setItem(key, value); } catch { /* 저장 못 해도 안내는 계속한다 */ } };
  const remove = (key) => { try { store?.removeItem(key); } catch { /* 지울 수 없으면 세션 수명에 맡긴다 */ } };
  const isStandalone = () => deps.standalone === undefined
    ? !!globalThis.matchMedia?.('(display-mode: standalone)').matches || globalThis.navigator?.standalone === true
    : deps.standalone === true;
  const userAgent = () => deps.userAgent || globalThis.navigator?.userAgent || '';
  const momentCount = () => {
    try { const n = Number(deps.momentCount?.()); return Number.isFinite(n) && n > 0 ? n : 0; } catch { return 0; }
  };
  const dismissed = () => read(INSTALL_PROMPT_DISMISSED_KEY) === '1';
  const buttonWanted = () => installPromptWanted({ promptReady: !!deferred, standalone: isStandalone(), dismissed: dismissed() });
  // 담기 창의 줄은 첫 순간을 담은 뒤부터 보인다 — 열자마자 설치를 권하지 않는다.
  const rowVisible = () => buttonWanted() && momentCount() >= 1;
  const iosGuideWanted = () => isIosSafari(userAgent(), isStandalone());

  function render() {
    const row = $('quick-install-row');
    if (row) {
      const show = rowVisible();
      row.hidden = !show;
      if (show) {
        const text = $('quick-install-text');
        if (text && !text.textContent) text.textContent = t('install.rowText');
        // 단추 줄이 보이면 같은 뜻의 글 한 줄 안내(#788)는 겹쳐 보이지 않는다.
        const hint = $('quick-install-hint');
        if (hint) hint.hidden = true;
      }
    }
    const section = $('account-settings-install');
    if (section) {
      const showButton = buttonWanted();
      const showGuide = iosGuideWanted();
      section.hidden = !(showButton || showGuide);
      const settingsRow = $('settings-install-row');
      if (settingsRow) settingsRow.hidden = !showButton;
      const installNote = $('settings-install-note');
      if (installNote) installNote.hidden = !showButton;
      const iosNote = $('ios-install-note');
      if (iosNote) iosNote.hidden = !showGuide;
      const guide = $('ios-install-guide');
      if (guide) guide.hidden = !showGuide;
    }
    // 설치가 끝난 뒤 처음 열 때 한 번만(기기에 기억해 다시 띄우지 않는다).
    if (installWelcomeWanted({
      standalone: isStandalone(),
      justInstalled: read(INSTALL_JUST_INSTALLED_KEY) === '1',
      welcomed: read(INSTALL_WELCOMED_KEY) === '1',
    })) {
      write(INSTALL_WELCOMED_KEY, '1');
      remove(INSTALL_JUST_INSTALLED_KEY);
      deps.notify?.(t('install.welcome'));
    }
  }

  async function promptInstall() {
    const event = deferred;
    if (!event) return;
    deferred = null;   // 한 번 쓴 설치 신호는 다시 쓰지 못한다 — 다음 신호가 오기 전에는 단추도 감춘다.
    try {
      event.prompt?.();
      await event.userChoice;
    } catch { /* 사용자가 닫았거나 브라우저가 거절해도 흐름은 계속된다 */ }
    render();
  }
  function dismiss() {
    write(INSTALL_PROMPT_DISMISSED_KEY, '1');
    render();
  }

  // 브라우저가 설치를 허락하면 기본 안내를 막고 우리 단추로 미룬다(#2553).
  win?.addEventListener?.('beforeinstallprompt', (event) => {
    try { event.preventDefault?.(); } catch { /* 막지 못해도 단추는 그대로된다 */ }
    deferred = event;
    render();
  });
  win?.addEventListener?.('appinstalled', () => {
    deferred = null;
    write(INSTALL_JUST_INSTALLED_KEY, '1');
    render();
  });
  const quickButton = $('quick-install-button');
  if (quickButton) quickButton.onclick = () => { void promptInstall(); };
  const quickClose = $('quick-install-close');
  if (quickClose) quickClose.onclick = () => dismiss();
  const settingsButton = $('settings-install-button');
  if (settingsButton) settingsButton.onclick = () => { void promptInstall(); };

  render();
  return { render, rowVisible, promptInstall, dismiss };
}
