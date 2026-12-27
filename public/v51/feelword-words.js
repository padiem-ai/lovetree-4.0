// [다른 마음] 창에서만 쓰는 말. 창을 열 때 함께 온다. 다른 말은 아직 번역을 기다린다.
for (const [k, s] of Object.entries({
 fw_ask: '어떤 마음이었어?', fw_mine: '내가 적은 마음', fw_free: '없으면 직접 적기', fw_go: '이 마음으로'
})) (globalThis.LT_LANG_FALLBACK?.ko || LANG)[k] ??= s;
