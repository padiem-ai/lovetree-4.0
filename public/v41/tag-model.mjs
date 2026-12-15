// #627 PR B: 꼬리표를 화면에 붙이는 규칙의 한 벌(계산만 — DOM은 tag-line.mjs, 저장은 기존 경로).
// 저장 형식·검사·제안은 tags.mjs 한 벌을 그대로 쓴다(새 규칙을 만들지 않는다). 서버·저장 경로는 바꾸지 않는다.
// 저장은 기존 순간 수정 경로로 keywords만 바꾼다 — 여기서는 '어떤 순간의 keywords가 어떻게 바뀌는지'를
// 순수 계산으로만 답하고, 실제 저장 호출은 셸(shell/tag-save.mjs)이 한다.
import { parseTag, makeTag, normalizeTags, tagKey, suggestTagsFromTitle, TAG_MAX_LENGTH } from './tags.mjs';
import { t } from './i18n/index.mjs';

// #2608: 갈래 이름은 화면 언어를 따른다(저장되는 '가수:' 접두는 그대로 한국어다 — 데이터 규칙이다).
const KIND_LABEL_KEY = { artist: 'tag.kindArtist', song: 'tag.kindSong', member: 'tag.kindMember', era: 'tag.kindEra', stage: 'tag.kindStage', emotion: 'tag.kindEmotion' };
export function kindLabel(kindId, fallback = '') {
  const key = KIND_LABEL_KEY[kindId];
  if (!key) return fallback;
  const text = t(key);
  return text && text !== key ? text : fallback;
}

// 카드에 보일 순서: 가수 → 노래 → 멤버 → 무대가 먼저(#627 2차 요구), 그 뒤는 활동기·감정·종류 없는
// 옛 꼬리표가 저장된 순서대로 이어진다. 종류 없는 옛 keywords도 확정된 꼬리표다(데이터를 잃지 않는다).
const KIND_ORDER = { artist: 0, song: 1, member: 2, stage: 3, era: 4, emotion: 5, plain: 6 };
const kindRank = (t) => KIND_ORDER[t.kindId ?? 'plain'] ?? KIND_ORDER.plain;

const listOf = (keywords) => (Array.isArray(keywords) ? keywords : []).map(parseTag).filter(Boolean);

// 칩 글자: 종류가 있으면 '노래 · 값', 없으면(옛 꼬리표) '#값' — 카드·상세·정리 화면이 같은 모양을 쓴다.
export function chipText(tag) {
  const label = tag.label ? kindLabel(tag.kindId, tag.label) : '';
  return label ? `${label} · ${tag.value}` : `#${tag.value}`;
}

// 카드(보드·책)에 보일 확정 꼬리표 — 최대 max개(기본 3개), 노래 → 멤버 → 무대 순서.
// #856: 값이 실질적으로 빈 꼬리표('가수: .'처럼 tagKey가 ''가 되는 값)는 지도 그래프와 같은 판정으로
// 칩에도 보이지 않게 한다 — 이름 없는 묶음을 만든 값이 카드에서는 '.'로 남았다. 데이터(keywords)는 그대로 둔다.
export function cardTags(keywords, max = 3) {
  return listOf(keywords)
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => !!tagKey(t.value))
    .sort((a, b) => (kindRank(a.t) - kindRank(b.t)) || (a.i - b.i))
    .slice(0, Math.max(0, max) || 3)
    .map(({ t }) => ({ kindId: t.kindId, label: t.label, value: t.value, raw: t.raw }));
}

// 상세의 꼬리표 줄 한 벌: 확정(진한 칩)·제안(흐린 칩)을 한 번에 정한다.
// 제안은 재사용이 먼저다(tags.mjs suggestTagsFromTitle의 순서를 그대로 따른다). 이미 확정한 값은
// 다시 제안하지 않고(같은 값을 두 번 권하지 않는다). 24자를 넘어 붙일 수 없는 후보는 제안에
// 보이지 않는다(#678 회차 지적 — 회색 '24자를 넘어요' 칩은 누를 수 없는 소음이었다). tags.mjs가
// 돌려주는 tooLong 표시는 계약으로 남는다(너무 길다는 사실을 조용히 버리지 않는다).
export function tagLineChips({ keywords, title, knownTags, dismissedTagSuggestions } = {}) {
  // #856: 값이 실질적으로 빈 확정 꼬리표(tagKey '')는 상세 판 꼬리표 줄에도 보이지 않게 한다(지도 그래프와
  // 같은 판정). 보이지 않는다고 지워지는 것은 아니다 — state.keywords는 그대로라 저장 값이 유지된다.
  const all = listOf(keywords);
  const confirmed = all.filter((t) => !!tagKey(t.value))
    .map((t) => ({ state: 'confirmed', kindId: t.kindId, label: t.label, value: t.value, raw: t.raw }));
  // 같은 값 제안 거름은 빈 값 꼬리표까지 포함한 전체 목록으로 본다 — 숨긴다고 제안이 새로 생기지 않게.
  const seen = new Set(all.map((t) => tagKey(t.value)));
  // #2548: 이 순간에서 지운 제안은 다시 제안하지 않는다(순간별 기억 — dismissedTagSuggestions).
  const dismissedKeys = new Set((Array.isArray(dismissedTagSuggestions) ? dismissedTagSuggestions : [])
    .map((raw) => { const p = parseTag(raw); return p ? `${p.kindId || 'plain'}|${tagKey(p.value)}` : ''; }).filter(Boolean));
  const { proposals } = suggestTagsFromTitle(title ?? '', { knownTags: Array.isArray(knownTags) ? knownTags : [] });
  const suggested = [];
  for (const p of proposals) {
    if (p.tooLong) continue;
    const key = tagKey(p.value);
    if (seen.has(key)) continue;
    if (dismissedKeys.has(`${p.kindId || 'plain'}|${key}`)) continue;
    seen.add(key);
    suggested.push({ state: 'proposal', kindId: p.kindId, label: p.label, value: p.value, raw: p.raw || '' });
  }
  return { confirmed, proposals: suggested };
}

// 값 하나의 열쇠 — 종류까지 본다(#1922 38: 값이 같아도 종류가 다르면 다른 꼬리표다).
// 종류 없는 옛 꼬리표는 'plain'으로 묶어 예전처럼 표기 차이만 같은 값으로 본다.
const valueKeyOf = (raw) => { const p = parseTag(raw); return `${p?.kindId || 'plain'}|${tagKey(p?.value ?? raw)}`; };

// 제안·확정 칩을 눌렀을 때: 확정하지 않았으면 더하고(확정), 이미 확정했으면 뺀다(해제).
// 결과는 항상 서버 규칙(normalizeTags)으로 정리한다 — 20개·24자·중복 규칙을 여기서도 지킨다.
export function toggledKeywords(keywords, raw) {
  const list = Array.isArray(keywords) ? keywords : [];
  const key = valueKeyOf(raw);
  if (!key) return normalizeTags(list).tags;
  const has = list.some((k) => valueKeyOf(k) === key);
  const next = has ? list.filter((k) => valueKeyOf(k) !== key) : [...list, raw];
  return normalizeTags(next).tags;
}

// #2548: 지운 제안 기억 — 해제(확정 목록에서 빠짐)한 꼬리표는 이 순간에서 다시 제안하지 않고,
// 다시 붙이면 기억에서 빠진다. 기억은 순간 문서(dismissedTagSuggestions)에만 둔다(다른 순간과 무관).
// 열쇠는 valueKeyOf 한 벌 — 표기 차이(대소문자·띄어쓰기)는 같은 꼬리표로 본다.
export function dismissedTagKeys(list) {
  return new Set((Array.isArray(list) ? list : []).map((raw) => valueKeyOf(raw)).filter((k) => k && k !== 'plain|'));
}
export function nextDismissedTagSuggestions(prevDismissed, prevKeywords, nextKeywords) {
  const prev = Array.isArray(prevKeywords) ? prevKeywords : [];
  const next = Array.isArray(nextKeywords) ? nextKeywords : [];
  const nextKeys = new Set(next.map((k) => valueKeyOf(k)));
  const prevKeys = new Set(prev.map((k) => valueKeyOf(k)));
  const kept = [];
  const seen = new Set();
  for (const raw of Array.isArray(prevDismissed) ? prevDismissed : []) {
    const key = valueKeyOf(raw);
    if (!key || nextKeys.has(key) || seen.has(key)) continue;
    seen.add(key);
    kept.push(raw);
  }
  for (const raw of prev) {
    const key = valueKeyOf(raw);
    if (!key || nextKeys.has(key) || seen.has(key)) continue;
    if (prevKeys.has(key) && nextKeys.has(key)) continue;
    seen.add(key);
    kept.push(raw);
  }
  return normalizeTags(kept).tags.filter((raw) => parseTag(raw)).slice(0, 100);
}

// 직접 입력: 종류를 고르고 값을 적어 붙인다. 24자를 넘거나 비면 만들지 않고 이유를 돌려준다
// (조용히 잘라 내지 않는다 — tags.mjs makeTag와 같은 원칙).
export function inputTag(kindId, value) {
  const v = String(value ?? '').trim();
  if (!v) return { ok: false, reason: 'empty' };
  const raw = kindId ? makeTag(kindId, v) : (v.length <= TAG_MAX_LENGTH ? v.replace(/\s+/g, ' ') : null);
  return raw ? { ok: true, raw } : { ok: false, reason: 'long' };
}

// ── 꼬리표 정리 화면(트리 메뉴의 '정리' 옆) ────────────────────────────────────────────

// 이 트리에서 쓴 꼬리표 목록과 개수. 표기 차이(대소문자·띄어쓰기·따옴표·마침표)는 tagKey로 묶어
// 하나로 센다 — 묶음의 이름은 처음 본 저장값(대표 raw)으로 보여 주고, 묶음의 모든 표기를 함께 바꾼다.
export function tagInventory(tree) {
  const groups = new Map();
  for (const moment of tree?.moments || []) {
    for (const raw of Array.isArray(moment.keywords) ? moment.keywords : []) {
      const p = parseTag(raw);
      if (!p) continue;
      const key = `${p.kindId || 'plain'}|${tagKey(p.value)}`;
      let g = groups.get(key);
      if (!g) {
        g = { key, raw: p.raw, label: p.label, value: p.value, kindId: p.kindId, raws: new Set(), momentIds: [], count: 0 };
        groups.set(key, g);
      }
      g.raws.add(p.raw);
      if (!g.momentIds.includes(moment.id)) { g.momentIds.push(moment.id); g.count += 1; }
    }
  }
  return [...groups.values()].sort((a, b) => (b.count - a.count) || a.raw.localeCompare(b.raw));
}

// (내부) 묶음의 모든 표기를 새 raw로 바꾼 moments 배열. 그 꼬리표가 없는 순간은 같은 객체로 돌려
// '바뀌는 것은 이 꼬리표뿐'을 드러낸다. 옛 keywords(종류 표시 없는 것 포함)는 그대로 보존된다.
function replaceGroup(tree, group, raw) {
  return (tree?.moments || []).map((m) => {
    const kws = Array.isArray(m.keywords) ? m.keywords : [];
    if (!kws.some((k) => group.raws.has(k))) return m;
    return { ...m, keywords: normalizeTags([...kws.filter((k) => !group.raws.has(k)), raw]).tags };
  });
}

// 이름 바꾸기: 이 꼬리표를 모든 순간에서 새 값으로 바꾼다. 종류는 묶음의 종류를 유지하고
// (종류 없는 옛 꼬리표는 종류 없이), 24자를 넘거나 비었으면 바꾸지 않고 이유를 돌려준다.
export function renamedMoments(tree, group, newValue) {
  if (!group) return { error: 'empty' };
  const v = String(newValue ?? '').trim();
  if (!v) return { error: 'empty' };
  const raw = group.kindId ? makeTag(group.kindId, v) : (v.length <= TAG_MAX_LENGTH ? v.replace(/\s+/g, ' ') : null);
  if (!raw) return { error: 'long' };
  const made = parseTag(raw);
  if (made && valueKeyOf(made.raw) === group.key) return { error: 'same' };
  return { raw, moments: replaceGroup(tree, group, raw) };
}

// 합치기: 한 꼬리표(묶음)를 다른 꼬리표로 바꿔 모든 순간에 반영한다. 같은 꼬리표면 하지 않는다.
export function mergedMoments(tree, sourceGroup, targetGroup) {
  if (!sourceGroup || !targetGroup) return { error: 'empty' };
  if (sourceGroup.key === targetGroup.key) return { error: 'same' };
  return { raw: targetGroup.raw, moments: replaceGroup(tree, sourceGroup, targetGroup.raw) };
}

// 지정한 순간들의 keywords만 바꾼 새 moments 배열(나머지 순간은 같은 객체 — 옛 keywords 보존).
// 저장은 이 배열을 기존 워크스페이스 저장 경로로 넘기는 것뿐이다(셸 tag-save.mjs).
export function momentsWithKeywords(tree, changes) {
  const map = new Map((Array.isArray(changes) ? changes : []).map((c) => [c.momentId, normalizeTags(c.keywords).tags]));
  return (tree?.moments || []).map((m) => (map.has(m.id) ? { ...m, keywords: map.get(m.id) } : m));
}

// 꼬리표 없는 순간들에 제목 해석 제안을 한 번에 모은다. 제안일 뿐이다 — 사용자가 확인하기 전에는
// 저장하지 않는다(저장은 momentsWithAddedTags로 확인한 것만 넘긴다).
export function suggestForTree(tree) {
  const known = [];
  for (const m of tree?.moments || []) {
    for (const k of Array.isArray(m.keywords) ? m.keywords : []) if (!known.includes(k)) known.push(k);
  }
  const out = [];
  for (const moment of tree?.moments || []) {
    if ((Array.isArray(moment.keywords) ? moment.keywords : []).length) continue;
    const { proposals } = suggestTagsFromTitle(moment.title || '', { knownTags: known });
    // 붙일 수 없는(24자를 넘는) 후보는 제안 줄에도 보이지 않는다 — 전부 너무 길면 그 순간은 줄 자체가 없다.
    // #2548: 이 순간에서 지운 제안은 정리 제안에서도 다시 내지 않는다.
    const dismissed = dismissedTagKeys(moment.dismissedTagSuggestions);
    const usable = proposals.filter((p) => !p.tooLong && !dismissed.has(`${p.kindId || 'plain'}|${tagKey(p.value)}`));
    if (usable.length) out.push({ momentId: moment.id, title: moment.title || '', proposals: usable });
  }
  return out;
}

// 확인한 제안만 붙인다 — 선택하지 않은 순간·제안은 한 글자도 바뀌지 않는다.
export function momentsWithAddedTags(tree, picks) {
  const byMoment = new Map();
  for (const p of Array.isArray(picks) ? picks : []) {
    if (!p?.momentId || !p.raw) continue;
    if (!byMoment.has(p.momentId)) byMoment.set(p.momentId, []);
    byMoment.get(p.momentId).push(p.raw);
  }
  return (tree?.moments || []).map((m) => {
    const add = byMoment.get(m.id);
    if (!add?.length) return m;
    return { ...m, keywords: normalizeTags([...(Array.isArray(m.keywords) ? m.keywords : []), ...add]).tags };
  });
}
