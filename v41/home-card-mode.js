// 첫 화면 가운데 카드(최근 순간 카드)의 모드 — 순수 계산 한 벌(261116 PR 2, 대표 확정).
// 머리글('마지막 순간 · 오늘')을 눌러 마지막·고정·그날·무작위·트리를 고르고, 고른 값은
// 계정 설정(state.prefs.homeMoment)에 저장한다(이미 있는 설정 저장 길 — setPrefs).
// 저장 값의 규칙(normalizeHomeMoment)은 두 벌(src/domain.js·public/v41/domain.mjs)이 맡고,
// 여기서는 골라 보기·머리글 문구·숫자 줄이기만 다룬다. 조건·문구는 시험이 고정한다.
import {normalizeHomeMoment, memoryDayMoment, memoryDayTargetDates} from '../public/v41/domain.mjs';
import {localDateOnly} from '../public/v41/local-date.mjs';
import {t} from '../public/v41/i18n/index.mjs';

export {memoryDayTargetDates};

export {normalizeHomeMoment};

// 기기 미러(셸이 저장·로그인 때 같이 쓴다). 첫 화면 문서는 계정 값을 늦게 알 수 있으므로
// 마지막 값을 기기에도 둔다 — dateStyle(#441 후속)·제목 보기(#481)와 같은 이유다.
export const HOME_MOMENT_KEY = 'lt41.homeMoment';

// 그릴 때 쓰는 값: 계정 설정(셸이 심어 둔 LT41.prefs)을 먼저 보고, 없으면 기기 미러, 없으면 기본(마지막).
export function readHomeMoment({prefs = null, storage = globalThis.localStorage} = {}) {
  let stored = null;
  try { stored = storage?.getItem(HOME_MOMENT_KEY) || null; } catch { stored = null; }
  if (stored) { try { stored = JSON.parse(stored); } catch { stored = null; } }
  return normalizeHomeMoment(prefs?.homeMoment ?? stored ?? undefined);
}

// 1,000↑ 1.2k · 1,000,000↑ 1.2m — 소수 한 자리, 1.0k→1k(261116 PR 2).
// 첫 화면 정보 줄(모아둔·전체·둘러보기·트리)과 트리 목록의 순간 수가 같은 한 벌을 쓴다.
const trimDecimal = x => { const s = x.toFixed(1); return s.endsWith('.0') ? s.slice(0, -2) : s; };
export function formatCount(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 1e6) return trimDecimal(n / 1e6) + 'm';
  if (n >= 1e3) {
    const k = trimDecimal(n / 1e3);
    // 999,999처럼 k로 적으면 1000.0k가 되는 경계는 1m로 읽는다(1,000,000↑ 규칙과 이어지게).
    return k === '1000' ? '1m' : k + 'k';
  }
  return String(Math.round(n));
}

// 머리글 ▾ 목록. 고정한 순간은 걸어 둔 순간이 있을 때만 고를 수 있다(없으면 흐리게).
// trees는 momentListTrees 결과({id,label}) 그대로 — '특정 트리에서'의 아래 목록이 쓴다.
export function homeMomentMenu(value, {trees = []} = {}) {
  const current = normalizeHomeMoment(value);
  return [
    {mode: 'last', label: t('home.modeLast')},
    {mode: 'pin', label: t('home.modePin'), disabled: !current.momentId},
    {mode: 'day', label: t('home.modeDay')},
    {mode: 'random', label: t('settings.homeMomentRandom')},
    {mode: 'tree', label: t('home.modeTree'), trees: (Array.isArray(trees) ? trees : []).map(tree => ({id: tree.id, label: tree.label}))}
  ];
}

// 오늘의 무작위 — 하루 동안은 같은 순간(다시 그려도 바뀌지 않게 오늘 날짜를 씨로 쓴다).
const daySeed = (now = new Date()) => `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
export function dailyIndex(length, seed = daySeed()) {
  if (!Number.isFinite(length) || length <= 0) return 0;
  let hash = 0;
  const text = String(seed);
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return hash % length;
}

// 그날의 순간 — 무대 날짜(m.date)가 1년 전 오늘·한 달 전 오늘인 순간(1년을 먼저 본다).
// 여러 장이면 마음 한마디가 있는 순간을 먼저, 그다음 가장 최근에 담은 순간을 고른다.
// 날짜 경계(2월 29일·월말)와 선택 규칙은 도메인 한 벌이 맡는다. 없으면 null.
export function homeDayMoment(trees, {now = new Date()} = {}) {
  return memoryDayMoment(trees, {now});
}

// #2554: 다시 꺼낸 카드 닫기는 기기에 하루치만 기억한다 — 날짜가 바뀌면 다시 꺼낸다.
export const MEMORY_DAY_DISMISSED_KEY = 'lt41.memoryDayDismissed';
export function memoryDayDismissed(storage = globalThis.localStorage, now = new Date()) {
  try { return storage?.getItem(MEMORY_DAY_DISMISSED_KEY) === localDateOnly(now); } catch { return false; }
}
export function dismissMemoryDay(storage = globalThis.localStorage, now = new Date()) {
  try { storage?.setItem(MEMORY_DAY_DISMISSED_KEY, localDateOnly(now)); } catch { /* 기록을 못 해도 카드 선택은 계속된다 */ }
  return true;
}
export function clearMemoryDayDismissed(storage = globalThis.localStorage) {
  try { storage?.removeItem?.(MEMORY_DAY_DISMISSED_KEY); } catch { /* 무시 */ }
}

// 모드별 카드 순간과 머리글 문구. entries는 momentListEntries 결과(최근 순).
// 고를 수 없으면(걸어 둔 순간이 지워졌다든지) 마지막으로 돌아온다 — 카드가 빈 자리가 되지 않게 한다.
// header가 null이면 '마지막 순간' 기본 문구(궤도가 '· 오늘'을 붙인다)를 쓴다.
export function homeMomentPick(entries, value, {day = null, memoryDay = null, trees = [], seed} = {}) {
  const list = Array.isArray(entries) ? entries : [];
  const current = normalizeHomeMoment(value);
  if (current.mode === 'pin' && current.momentId) {
    const pinned = list.find(entry => entry.treeId === current.treeId && entry.id === current.momentId);
    if (pinned) return {moment: pinned, header: t('home.modePin')};
  }
  if (memoryDay) {
    const picked = list.find(entry => entry.treeId === memoryDay.treeId && entry.id === memoryDay.id);
    if (picked) return {moment: picked, header: memoryDay.kind === 'month' ? t('home.modeMonth') : t('home.modeYear'), memoryDayKind: memoryDay.kind === 'month' ? 'month' : 'year'};
  }
  if (current.mode === 'day' && day) {
    const picked = list.find(entry => entry.treeId === day.treeId && entry.id === day.id);
    if (picked) return {moment: picked, header: day.kind === 'month' ? t('home.modeMonth') : t('home.modeYear')};
  }
  if (current.mode === 'tree' && current.treeId) {
    const picked = list.find(entry => entry.treeId === current.treeId);
    if (picked) {
      const label = (trees.find(tree => tree.id === current.treeId) || {}).label || picked.treeLabel || picked.subject || '';
      return {moment: picked, header: label ? t('home.fromTree', {label}) : t('home.thatTree')};
    }
  }
  if (current.mode === 'random' && list.length) {
    return {moment: list[dailyIndex(list.length, seed)], header: t('home.recentRandom')};
  }
  return {moment: list[0] || null, header: null};
}
