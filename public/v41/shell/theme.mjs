// 셸의 테마 적용·표시 (#231 1-B ①).
// 2026-11-08 리팩터링: 동작·겉모습 변경 0. 계산은 header-state.mjs, 화면 반영은 여기서 한다.
// 저장 키(lt41.theme)와 버튼 id·문구는 그대로다.
import {memberLoginUrl} from '../member-entry.mjs';
import {readTheme, writeTheme, normalizeTheme, nextTheme, themeButtonLabel, themeButtonAriaLabel, themeIconGlyph, themePressed, appliedTheme, applyThemeAttribute, paintPolicyLinks, THEMES, DEFAULT_THEME} from '../header-state.mjs';
import {isVisitMode,readVisitTheme,setVisitTheme} from '../visit-mode.mjs';
import {themedViewFor} from './navigation.mjs';
import {t,onLangChange} from '../i18n/index.mjs';

const $ = id => document.getElementById(id);

try{onLangChange(()=>{document.querySelectorAll('#settings-theme-choices [data-set-theme]').forEach(b=>{b.textContent=t(b.dataset.setTheme==='garden'?'settings.themeGarden':'settings.themeNight');});const views=$('settings-cleanup-choices');const registry=globalThis.LT41_THEME_REGISTRY;if(views&&registry)[...views.children].forEach((b,i)=>{const item=registry.cleanupViews[i];if(item)b.textContent=t(item.id==='cards'?'settings.cleanupCards':'settings.cleanupList');});paintThemeControls();});}catch{}
export function renderThemeChoices() {
  const views = $('settings-cleanup-choices');
  const registry = globalThis.LT41_THEME_REGISTRY;
  if (views && registry && !views.childElementCount) {
    for (const item of registry.cleanupViews) {
      const button = document.createElement('button');
      button.type = 'button'; button.role = 'radio'; button.textContent = t(item.id === 'cards' ? 'settings.cleanupCards' : 'settings.cleanupList');
      button.setAttribute('aria-checked', String(registry.readCleanupView() === item.id));
      button.onclick = () => {
        const saved = registry.writeCleanupView(item.id);
        for (const sibling of views.children) sibling.setAttribute('aria-checked', String(sibling === button));
        const notice = $('settings-cleanup-storage-note');
        notice.hidden = saved;
        notice.textContent = saved ? '' : t('settings.themeSessionOnly');
      };
      views.append(button);
    }
  }
  const container = $('settings-theme-choices');
  if (!container || container.childElementCount) return;
  for (const theme of THEMES) {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('role', 'radio');
    button.setAttribute('aria-checked', String(theme.id === DEFAULT_THEME));
    button.dataset.setTheme = theme.id;
    button.textContent = t(theme.id === 'garden' ? 'settings.themeGarden' : 'settings.themeNight');
    container.append(button);
  }
}

export function paintLoginLinks(theme = readVisitTheme()||readTheme(localStorage)) {
  const href = memberLoginUrl(theme);
  const entry = $('account-entry');
  if (entry) entry.href = href;
  for (const a of document.querySelectorAll('[data-guest-login]')) a.href = href;
}

export function paintThemeControls(theme = readVisitTheme()||readTheme(localStorage)) {
  for (const button of document.querySelectorAll('[data-lt-theme-toggle]')) {
    button.textContent = themeButtonLabel(theme);
    // 계정 메뉴 안에서는 role="menuitemcheckbox"라 aria-pressed가 아니라 aria-checked를 쓴다.
    button.setAttribute('aria-checked', String(themePressed(theme)));
    button.setAttribute('aria-label', themeButtonAriaLabel(theme));
    button.title = themeButtonAriaLabel(theme);
  }
  // 머리줄 44px 원형 단추 — aria-label은 다른 테마 조절과 같은 값(themeButtonAriaLabel)을 쓴다.
  for (const button of document.querySelectorAll('[data-lt-theme-icon]')) {
    button.textContent = themeIconGlyph(theme);
    button.setAttribute('aria-label', themeButtonAriaLabel(theme));
    button.title = themeButtonAriaLabel(theme);
  }
  // 2026-11-10: 계정 메뉴의 밤/정원 두 칸.
  for (const button of document.querySelectorAll('[data-set-theme]')) {
    button.setAttribute('aria-checked', String(button.dataset.setTheme === theme));
  }
  paintLoginLinks(theme);
  paintPolicyLinks(document, theme);
}

export function applyTheme(file, theme = readVisitTheme()||readTheme(localStorage)) {
  const applied = applyThemeAttribute(document.documentElement, appliedTheme(theme, themedViewFor(file)));
  // #1598: 교대 로딩 중인 view-next까지 같은 계정 테마로 통일한다.
  for (const frame of document.querySelectorAll('#view, #view-next')) {
    try { applyThemeAttribute(frame.contentDocument?.documentElement, applied); } catch { /* 비어 있는 프레임은 로드 뒤 다시 적용 */ }
  }
  return applied;
}

export function toggleTheme(file) {
  const current = readVisitTheme() || readTheme(localStorage);
  const theme = isVisitMode() ? normalizeTheme(nextTheme(current)) : writeTheme(localStorage, nextTheme(current));
  if (isVisitMode()) setVisitTheme(theme);
  applyTheme(file, theme);
  paintThemeControls(theme);
  return theme;
}
