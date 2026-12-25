// #2626 12: 감정 드롭메뉴 한 벌 — 자세한 추가가 쓰는 부품.
// 기본 select는 값 운송과 기존 배선 호환에만 쓰고, 보이는 목록은 트리 고르기처럼 단추+listbox로 그린다.
// 목록 = 기본 감정(EMOTIONS) + 사용자 감정(계정 설정 prefs.customEmotions) + 맨 아래 '＋ 감정 추가'.
import {EMOTIONS, normalizeCustomEmotions} from './domain.mjs';
import {t} from './i18n/index.mjs';

export const EMOTION_ADD_VALUE = '__custom__';
// #2809: 저장 값(감정 이름)은 그대로 두고 보이는 글자만 사전을 따른다. 사전에 없는 사용자 감정은 이름 그대로다.
export const EMOTION_ADD_LABEL = '＋ 감정 추가';
const emotionText = name => t(String(name));
const addLabel = () => { const text = t('emotion.addLabel'); return text && text !== 'emotion.addLabel' ? text : EMOTION_ADD_LABEL; };

// 새로 만들 감정의 잣대 — 순간의 감정 규칙(normalizeEmotion)과 같은 선(12자 이하·제어 문자 없음)에 중복을 더한다.
export function validateCustomEmotion(name, existing = []) {
  const value = String(name ?? '').trim();
  if (!value) return {ok: false, error: t('emotion.errorEmpty')};
  if (value.length > 12) return {ok: false, error: t('emotion.errorLong')};
  if (/[\u0000-\u001f]/.test(value)) return {ok: false, error: t('emotion.errorChars')};
  if (EMOTIONS.includes(value) || (existing || []).includes(value)) return {ok: false, error: t('emotion.errorDup')};
  return {ok: true, value};
}

export function mountEmotionSelect({select, doc = globalThis.document, getCustomEmotions, addCustomEmotion, getValue, setValue, emptyLabel = ''} = {}) {
  const customList = () => normalizeCustomEmotions(typeof getCustomEmotions === 'function' ? getCustomEmotions() : []);
  const readValue = () => {
    const value = typeof getValue === 'function' ? String(getValue() ?? '') : '';
    return value === EMOTION_ADD_VALUE ? '' : value;
  };
  const baseId = select?.id || 'emotion-select';
  let picker = null, trigger = null, valueText = null, list = null;
  let rows = [], activeIndex = 0, listOpen = false;
  let addRow = null, addInput = null, addError = null;

  function syncNative(value, emit = false) {
    if (!select) return;
    select.value = value;
    if (emit) {
      try {
        const EventClass = doc?.defaultView?.Event || globalThis.Event;
        select.dispatchEvent(new EventClass('change', {bubbles: true}));
      } catch { /* 정적 시험 환경에서는 값 호환만 유지한다 */ }
    }
  }
  function closeList({restoreFocus = false} = {}) {
    listOpen = false;
    if (list) list.hidden = true;
    trigger?.setAttribute?.('aria-expanded', 'false');
    if (restoreFocus) try { trigger?.focus?.(); } catch {}
  }
  function ensureAddRow() {
    if (addRow || !select?.parentElement || !doc?.createElement) return;
    addRow = doc.createElement('div');
    addRow.className = 'emotion-add-row';
    addRow.hidden = true;
    addInput = doc.createElement('input');
    addInput.type = 'text';
    addInput.className = 'emotion-add-input';
    addInput.maxLength = 20;
    addInput.setAttribute?.('aria-label', t('emotion.addNameLabel'));
    addInput.placeholder = t('emotion.addNameLabel');
    const addButton = doc.createElement('button');
    addButton.type = 'button';
    addButton.className = 'emotion-add-button';
    addButton.textContent = t('emotion.addButton');
    addError = doc.createElement('p');
    addError.className = 'emotion-add-error';
    addError.setAttribute?.('role', 'alert');
    addError.hidden = true;
    addButton.addEventListener?.('click', submitAdd);
    addInput.addEventListener?.('keydown', (event) => {
      if (event.key === 'Enter') { event.preventDefault?.(); submitAdd(); }
      if (event.key === 'Escape') { event.preventDefault?.(); showAddRow(false); try { trigger?.focus?.(); } catch {} }
    });
    addRow.append(addInput, addButton, addError);
    try { select.parentElement.insertBefore(addRow, select.nextSibling); } catch { /* 붙일 수 없으면 추가 줄 없이 목록만 둔다 */ }
  }
  function showAddRow(on) {
    ensureAddRow();
    closeList();
    if (addRow) addRow.hidden = !on;
    if (on && addInput) { try { addInput.focus(); } catch {} }
    if (!on && addError) { addError.hidden = true; addError.textContent = ''; if (addInput) addInput.value = ''; }
  }
  function isAdding() { return !!addRow && !addRow.hidden; }
  function submitAdd() {
    const verdict = validateCustomEmotion(addInput?.value, customList());
    if (!verdict.ok) {
      if (addError) { addError.textContent = verdict.error; addError.hidden = false; }
      return;
    }
    try {
      if (typeof addCustomEmotion === 'function') addCustomEmotion(verdict.value);
    } catch (error) {
      if (addError) { addError.textContent = error?.message || t('emotion.saveFailed'); addError.hidden = false; }
      return;
    }
    setValue?.(verdict.value);
    showAddRow(false);
    buildOptions();
    syncNative(verdict.value, true);
    try { trigger?.focus?.(); } catch {}
  }
  function paintActive({focus = false} = {}) {
    rows.forEach((row, index) => {
      row.el.tabIndex = index === activeIndex ? 0 : -1;
      row.el.setAttribute?.('aria-selected', String(row.value === readValue()));
    });
    if (focus) try { rows[activeIndex]?.el?.focus?.(); } catch {}
  }
  function moveActive(next) {
    if (!rows.length) return;
    activeIndex = (next + rows.length) % rows.length;
    paintActive({focus: true});
  }
  function choose(index) {
    const row = rows[index];
    if (!row) return;
    if (row.value === EMOTION_ADD_VALUE) {
      closeList();
      showAddRow(true);
      return;
    }
    setValue?.(row.value);
    closeList({restoreFocus: true});
    buildOptions();
    syncNative(row.value, true);
  }
  function openList() {
    if (!list || !rows.length) return;
    listOpen = true;
    list.hidden = false;
    list.dataset.placement = 'bottom';
    trigger?.setAttribute?.('aria-expanded', 'true');
    // 스크롤 칸 아래가 좁으면 위로 펼쳐 목록의 맨 아래 '＋ 감정 추가'까지 닿게 한다.
    const triggerRect = trigger?.getBoundingClientRect?.();
    const clip = trigger?.closest?.('.editor-fields, dialog[open]');
    const clipRect = clip?.getBoundingClientRect?.();
    if (triggerRect && list.getBoundingClientRect) {
      const top = clipRect?.top ?? 0;
      const bottom = clipRect?.bottom ?? doc.documentElement?.clientHeight ?? triggerRect.bottom + list.getBoundingClientRect().height;
      const below = bottom - triggerRect.bottom - 12;
      const above = triggerRect.top - top - 12;
      const height = list.getBoundingClientRect().height;
      list.dataset.placement = below >= height || below >= above ? 'bottom' : 'top';
    }
    const current = readValue();
    activeIndex = Math.max(0, rows.findIndex(row => row.value === current));
    paintActive({focus: true});
  }
  function ensurePicker() {
    if (picker || !select?.parentElement || !doc?.createElement) return;
    picker = doc.createElement('div');
    picker.className = 'emotion-picker';
    trigger = doc.createElement('button');
    trigger.type = 'button';
    trigger.id = `${baseId}-trigger`;
    trigger.className = 'emotion-select-trigger';
    trigger.setAttribute?.('aria-haspopup', 'listbox');
    trigger.setAttribute?.('aria-expanded', 'false');
    valueText = doc.createElement('span');
    valueText.id = `${baseId}-value`;
    valueText.className = 'emotion-select-value';
    const arrow = doc.createElement('span');
    arrow.className = 'emotion-select-arrow';
    arrow.setAttribute?.('aria-hidden', 'true');
    arrow.textContent = '⌄';
    trigger.append(valueText, arrow);
    const labelRef = select.getAttribute?.('aria-labelledby') || `${baseId}-label`;
    trigger.setAttribute?.('aria-labelledby', `${labelRef} ${valueText.id}`);
    list = doc.createElement('div');
    list.id = `${baseId}-listbox`;
    list.className = 'emotion-select-list';
    list.setAttribute?.('role', 'listbox');
    list.setAttribute?.('aria-labelledby', labelRef);
    list.hidden = true;
    trigger.setAttribute?.('aria-controls', list.id);
    picker.append(trigger, list);
    select.parentElement.insertBefore(picker, select);
    select.hidden = true;
    select.tabIndex = -1;
    select.setAttribute?.('aria-hidden', 'true');

    trigger.addEventListener?.('click', () => { if (listOpen) closeList(); else openList(); });
    trigger.addEventListener?.('keydown', (event) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault?.();
        if (!listOpen) openList();
      } else if (event.key === 'Escape' && listOpen) {
        event.preventDefault?.();
        closeList({restoreFocus: true});
      }
    });
    list.addEventListener?.('keydown', (event) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End') {
        event.preventDefault?.();
        if (event.key === 'Home') moveActive(0);
        else if (event.key === 'End') moveActive(rows.length - 1);
        else moveActive(activeIndex + (event.key === 'ArrowDown' ? 1 : -1));
      } else if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault?.();
        choose(activeIndex);
      } else if (event.key === 'Escape') {
        event.preventDefault?.();
        closeList({restoreFocus: true});
      } else if (event.key === 'Tab') closeList();
    });
    list.addEventListener?.('click', (event) => {
      const option = event.target?.closest?.('[role="option"]');
      if (!option || !list.contains(option)) return;
      choose(rows.findIndex(row => row.el === option));
    });
    doc.addEventListener?.('click', (event) => {
      if (!listOpen) return;
      const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
      if (path.length ? !path.includes(picker) : !picker.contains(event.target)) closeList();
    });
  }
  function buildOptions() {
    ensurePicker();
    ensureAddRow();
    if (!doc?.createElement) return;
    const current = readValue();
    const customs = customList();
    const known = [...EMOTIONS, ...customs];
    const values = [];
    const unpicked = typeof emptyLabel === 'function' ? emptyLabel() : emptyLabel;
    if (unpicked) values.push({value: '', label: unpicked});
    for (const name of known) values.push({value: name, label: emotionText(name)});
    // 목록에 없는 값이 이미 골라져 있으면(AI 제안 등) 그 값도 한 줄로 보인다.
    if (current && !known.includes(current)) values.push({value: current, label: emotionText(current)});
    values.push({value: EMOTION_ADD_VALUE, label: addLabel()});
    if (valueText) valueText.textContent = current ? emotionText(current) : unpicked;
    closeList();
    rows = values.map((entry, index) => {
      const el = doc.createElement('div');
      el.id = `${baseId}-option-${index}`;
      el.className = 'emotion-select-option';
      el.setAttribute?.('role', 'option');
      el.setAttribute?.('aria-selected', String(entry.value === current));
      el.tabIndex = -1;
      el.textContent = entry.label;
      return {value: entry.value, el};
    });
    list?.replaceChildren?.(...rows.map(row => row.el));
    activeIndex = Math.max(0, rows.findIndex(row => row.value === current));
    paintActive();
    syncNative(current);
  }
  function refresh() { buildOptions(); }
  buildOptions();
  return {
    refresh,
    setValue(value) {
      setValue?.(value);
      buildOptions();
      syncNative(readValue());
    },
    getValue: readValue,
    isAdding,
  };
}
