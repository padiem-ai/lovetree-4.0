// 무대 날짜 칸의 저장값과 날짜 고르기는 input[type=date]에 그대로 두고,
// 눈에 보이는 날짜만 앱의 날짜 표기 설정(formatDisplayDate)으로 맞춘다.
import {formatDisplayDate} from './book-usability.mjs';

export function mountStageDateInput(input, {doc = globalThis.document, getDateStyle = () => 'dot'} = {}) {
  if (!input?.parentElement || !doc?.createElement) return {sync() {}};
  const control = doc.createElement('span');
  control.className = 'stage-date-control';
  input.parentElement.insertBefore(control, input);
  control.append(input);
  input.classList.add('stage-date-native');
  const display = doc.createElement('span');
  display.className = 'stage-date-display';
  display.setAttribute?.('aria-hidden', 'true');
  control.append(display);
  function sync() {
    let dateStyle = 'dot';
    try { dateStyle = typeof getDateStyle === 'function' ? getDateStyle() : 'dot'; } catch {}
    display.textContent = formatDisplayDate(input.value, dateStyle);
    control.classList.toggle('is-empty', !display.textContent);
  }
  input.addEventListener?.('input', sync);
  input.addEventListener?.('change', sync);
  sync();
  return {sync};
}
