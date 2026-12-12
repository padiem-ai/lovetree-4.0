// #2626 12: 감정 드롭메뉴 한 벌 — 자세한 추가와 확인 창(scout)이 같은 부품을 쓴다.
// 목록 = 기본 감정(EMOTIONS) + 사용자 감정(계정 설정 prefs.customEmotions) + 맨 아래 '＋ 감정 추가'.
// 값의 읽고 쓰기는 넘겨받은 getValue/setValue가 맡는다(편집기는 히든 칸, 확인 창은 select 자체).
import {EMOTIONS, normalizeCustomEmotions} from '../domain.mjs';

export const EMOTION_ADD_VALUE = '__custom__';
export const EMOTION_ADD_LABEL = '＋ 감정 추가';

// 새로 만들 감정의 잣대 — 순간의 감정 규칙(normalizeEmotion)과 같은 선(12자 이하·제어 문자 없음)에 중복을 더한다.
export function validateCustomEmotion(name, existing = []) {
  const value = String(name ?? '').trim();
  if (!value) return {ok: false, error: '감정 이름을 입력해 주세요.'};
  if (value.length > 12) return {ok: false, error: '감정은 12자 이하로 적어 주세요.'};
  if (/[\u0000-\u001f]/.test(value)) return {ok: false, error: '감정에 쓸 수 없는 글자가 있어요.'};
  if (EMOTIONS.includes(value) || (existing || []).includes(value)) return {ok: false, error: '이미 있는 감정이에요.'};
  return {ok: true, value};
}

export function mountEmotionSelect({select, doc = globalThis.document, getCustomEmotions, addCustomEmotion, getValue, setValue, emptyLabel = ''} = {}) {
  const customList = () => normalizeCustomEmotions(typeof getCustomEmotions === 'function' ? getCustomEmotions() : []);
  const readValue = () => {
    const value = typeof getValue === 'function' ? String(getValue() ?? '') : '';
    return value === EMOTION_ADD_VALUE ? '' : value;
  };
  let addRow = null, addInput = null, addError = null;
  function ensureAddRow() {
    if (addRow || !select?.parentElement || !doc?.createElement) return;
    addRow = doc.createElement('div');
    addRow.className = 'emotion-add-row';
    addRow.hidden = true;
    addInput = doc.createElement('input');
    addInput.type = 'text';
    addInput.className = 'emotion-add-input';
    addInput.maxLength = 20;
    addInput.setAttribute?.('aria-label', '새 감정 이름');
    addInput.placeholder = '새 감정 이름';
    const addButton = doc.createElement('button');
    addButton.type = 'button';
    addButton.className = 'emotion-add-button';
    addButton.textContent = '추가';
    addError = doc.createElement('p');
    addError.className = 'emotion-add-error';
    addError.setAttribute?.('role', 'alert');
    addError.hidden = true;
    addButton.addEventListener?.('click', submitAdd);
    addInput.addEventListener?.('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault?.(); submitAdd(); } });
    addRow.append(addInput, addButton, addError);
    try { select.parentElement.insertBefore(addRow, select.nextSibling); } catch { /* 붙일 수 없으면 추가 줄 없이 목록만 둔다 */ }
  }
  function showAddRow(on) {
    ensureAddRow();
    if (addRow) addRow.hidden = !on;
    if (on && addInput) { try { addInput.focus(); } catch {} }
    if (!on && addError) { addError.hidden = true; addError.textContent = ''; if (addInput) addInput.value = ''; }
  }
  function submitAdd() {
    const verdict = validateCustomEmotion(addInput?.value, customList());
    if (!verdict.ok) {
      if (addError) { addError.textContent = verdict.error; addError.hidden = false; }
      return;
    }
    try {
      if (typeof addCustomEmotion === 'function') addCustomEmotion(verdict.value);
    } catch (error) {
      if (addError) { addError.textContent = error?.message || '감정을 저장하지 못했어요.'; addError.hidden = false; }
      return;
    }
    refresh();
    setValue?.(verdict.value);
    showAddRow(false);
    try { select.focus(); } catch {}
  }
  function buildOptions() {
    if (!select?.replaceChildren || !doc?.createElement) return;
    const current = readValue();
    const customs = customList();
    const known = [...EMOTIONS, ...customs];
    const make = (value, label) => {
      const option = doc.createElement('option');
      option.value = value;
      option.textContent = label;
      return option;
    };
    const options = [];
    if (emptyLabel) options.push(make('', emptyLabel));
    for (const name of known) options.push(make(name, name));
    // 목록에 없는 값이 이미 골라져 있으면(AI 제안 등) 그 값도 한 줄로 보인다 — 저장값이 사라진 것처럼 보이지 않게.
    if (current && !known.includes(current)) options.push(make(current, current));
    options.push(make(EMOTION_ADD_VALUE, EMOTION_ADD_LABEL));
    select.replaceChildren(...options);
    select.value = current;
  }
  function refresh() { buildOptions(); }
  try {
    select?.addEventListener?.('change', () => {
      const next = select.value;
      if (next === EMOTION_ADD_VALUE) {
        select.value = readValue();
        showAddRow(true);
        return;
      }
      showAddRow(false);
      setValue?.(next);
    });
  } catch { /* 귀를 붙이지 못하면 정적 목록만 둔다 */ }
  buildOptions();
  return {
    refresh,
    setValue(value) {
      setValue?.(value);
      buildOptions();
    },
    getValue: readValue,
    isAdding: () => !!addRow && !addRow.hidden,
  };
}
