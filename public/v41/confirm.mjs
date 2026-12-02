// options: {title, okLabel, cancelLabel} — 제목이 있으면 창 이름은 제목이고 글은 설명이다(#1940).
export function askAppConfirm(message, options) {
  const ask = globalThis.LT41Confirm?.ask;
  return typeof ask === 'function' ? ask(message, options) : Promise.resolve(false);
}
