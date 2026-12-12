// #1316 1단계: 긴 영상의 장면 후보 줄 — '다른 팬들이 담은 장면'(사람 수만)과 '영상 챕터'(원래 순서 그대로).
// 담기 확인 창(shell/scout-draft.mjs)과 자세한 추가의 구간 칸(segment-capture.mjs)이 같은 한 벌을 쓴다.
// - 후보를 누르면 시작 칸은 그 초로 채운다(#2620). 챕터면 끝 칸에 다음 챕터의 시작을 넣고 마지막 챕터는 끝을 비운다.
//   팬 장면은 끝 칸을 건드리지 않는다. 넣은 뒤에도 끝 칸을 고칠 수 있고 다른 챕터를 다시 고르면 둘 다 새 값으로 바뀐다.
// - 실패·빈 결과·짧은 영상(서버가 빈 목록)이면 줄을 조용히 숨긴다 — 담기 흐름은 막지 않는다.
// - 영상(재생기) 위에는 아무것도 올리지 않는다. 줄은 칸 목록 안에만 둔다.
import { formatTimecode } from './domain.mjs';
import { t } from './i18n/index.mjs';

export const SCENE_PICKS_PATH = '/api/youtube/scene-candidates';
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const MAX_FAN_SCENES = 5;
const MAX_CHAPTERS = 30;
const MAX_TITLE = 120;
// #2620: 이 수를 넘는 챕터만 휴대폰 폭에서 접힘/펼침 단추를 단다(넓은 화면에서는 단추를 숨기고 전부 보인다).
export const CHAPTER_COLLAPSE_MIN = 9;

const empty = () => ({ fanScenes: [], chapters: [], chaptersTruncated: false });

/** 서버 응답에서 쓸 칸만 남긴다(팬 장면: 시작 초·사람 수, 챕터: 시작 초·제목). */
export function cleanScenePicks(data) {
  const fanScenes = (Array.isArray(data?.fanScenes) ? data.fanScenes : [])
    .filter((scene) => Number.isSafeInteger(scene?.startSeconds) && scene.startSeconds > 0 && Number.isSafeInteger(scene?.fanCount) && scene.fanCount > 0)
    .slice(0, MAX_FAN_SCENES)
    .map((scene) => ({ startSeconds: scene.startSeconds, fanCount: scene.fanCount }));
  const chapters = (Array.isArray(data?.chapters) ? data.chapters : [])
    .filter((chapter) => Number.isSafeInteger(chapter?.startSeconds) && chapter.startSeconds >= 0 && typeof chapter?.title === 'string' && chapter.title.trim())
    .slice(0, MAX_CHAPTERS)
    .map((chapter) => ({ startSeconds: chapter.startSeconds, title: chapter.title.trim().slice(0, MAX_TITLE) }));
  // #2620: 서버가 상한으로 잘랐다고 표시한 경우만 참으로 남긴다(없거나 다른 값이면 거짓).
  return { fanScenes, chapters, chaptersTruncated: data?.chaptersTruncated === true };
}

/** 쇼츠 주소는 긴 영상이 아니므로 묻지 않는다. */
export function isShortsUrl(url) {
  return /^https?:\/\/(?:www\.|m\.)?youtube\.com\/shorts\//i.test(String(url ?? '').trim());
}

/** 같은 출처 GET 한 번. 어떤 실패든 빈 후보로 끝난다. */
export async function fetchScenePicks(videoId, fetchImpl = (...args) => globalThis.fetch(...args)) {
  const id = String(videoId ?? '').trim();
  if (!VIDEO_ID.test(id)) return empty();
  try {
    const answer = await fetchImpl(`${SCENE_PICKS_PATH}?v=${encodeURIComponent(id)}`, { headers: { accept: 'application/json' }, credentials: 'same-origin' });
    if (!answer?.ok) return empty();
    return cleanScenePicks(await answer.json());
  } catch {
    return empty();
  }
}

export function fanSceneLabel(scene) {
  return t('scenes.fanItem', { count: scene.fanCount, time: formatTimecode(scene.startSeconds) });
}

export function chapterLabel(chapter) {
  return t('scenes.chapterItem', { time: formatTimecode(chapter.startSeconds), title: chapter.title });
}

/**
 * host 안에 두 묶음(팬 장면 → 챕터)을 그린다. 보인 후보 수를 돌려주고, 0이면 host를 숨긴다.
 * onPick(startSeconds, kind, nextSeconds)는 후보를 눌렀을 때 한 번 불린다(#2620).
 * 챕터면 nextSeconds는 다음 챕터의 시작 초이고 마지막 챕터는 null이다. 팬 장면이면 undefined라 끝 칸을 건드리지 않는다.
 */
export function renderScenePicks(host, picks, { doc = host?.ownerDocument || globalThis.document, onPick = () => {}, signal } = {}) {
  if (!host) return 0;
  host.replaceChildren?.();
  const clean = cleanScenePicks(picks);
  const groups = [
    { kind: 'fan', items: clean.fanScenes, title: t('scenes.fanTitle'), label: fanSceneLabel },
    { kind: 'chapter', items: clean.chapters, title: t('scenes.chapterTitle'), label: chapterLabel }
  ];
  let shown = 0;
  if (doc?.createElement) {
    for (const group of groups) {
      if (!group.items.length) continue;
      const box = doc.createElement('div');
      box.className = 'scene-picks-group';
      box.dataset.scenePicks = group.kind;
      const heading = doc.createElement('p');
      heading.className = 'scene-picks-title';
      heading.textContent = group.title;
      const list = doc.createElement('div');
      list.className = 'scene-picks-list';
      let toggle = null;
      group.items.forEach((item, index) => {
        const button = doc.createElement('button');
        button.type = 'button';
        button.className = 'scene-pick';
        button.dataset.sceneStart = String(item.startSeconds);
        button.textContent = group.label(item);
        button.addEventListener('click', () => {
          const nextSeconds = group.kind === 'chapter' ? (group.items[index + 1]?.startSeconds ?? null) : undefined;
          onPick(item.startSeconds, group.kind, nextSeconds);
        }, signal ? { signal } : undefined);
        list.append(button);
        shown += 1;
      });
      // #2620: 챕터가 많으면 접힘/펼침 단추를 단다. 팬 장면 줄은 접지 않는다.
      // 보이는지(휴대폰 폭에서 처음 몇 줄만)는 CSS가 맡고, 넓은 화면에서는 단추를 숨겨 전부 보인다.
      if (group.kind === 'chapter' && group.items.length > CHAPTER_COLLAPSE_MIN) {
        let expanded = false;
        toggle = doc.createElement('button');
        toggle.type = 'button';
        toggle.className = 'scene-picks-toggle';
        toggle.dataset.sceneToggle = 'chapter';
        const paintToggle = () => {
          toggle.textContent = expanded ? t('scenes.chaptersCollapse') : t('scenes.chaptersShowAll', { count: group.items.length });
          toggle.setAttribute('aria-expanded', String(expanded));
          list.classList.toggle('is-collapsed', !expanded);
        };
        paintToggle();
        toggle.addEventListener('click', () => { expanded = !expanded; paintToggle(); }, signal ? { signal } : undefined);
      }
      const parts = [heading];
      // #2620: 설명 챕터가 상한을 넘으면 머리줄 바로 아래에 잘림을 알린다(접힌 상태에서도 보인다).
      if (group.kind === 'chapter' && clean.chaptersTruncated) {
        const notice = doc.createElement('p');
        notice.className = 'scene-picks-notice';
        notice.textContent = t('scenes.chaptersTruncated', { count: group.items.length });
        parts.push(notice);
      }
      parts.push(list);
      if (toggle) parts.push(toggle);
      box.append(...parts);
      host.append(box);
    }
  }
  host.hidden = shown === 0;
  return shown;
}

/**
 * 창 하나의 후보 줄. load(url, videoId)마다 앞 요청의 늦은 답을 버리고, 고르면 시작 칸을 채운다(#2620).
 * 끝 칸(endField)을 주면 챕터 선택 때 다음 챕터 시작을 끝 칸에 넣고 마지막 챕터는 끝 칸을 비운다.
 * clear()는 줄을 비우고 기다리던 답도 버린다(창을 닫거나 주소가 바뀔 때).
 */
export function createScenePicks({ host, startField, endField = null, doc, fetchImpl, onPicked = () => {} } = {}) {
  let token = 0;
  function clear() {
    token += 1;
    if (!host) return;
    host.replaceChildren?.();
    host.hidden = true;
  }
  async function load(url, videoId) {
    clear();
    const mine = token;
    if (!host || !startField || !VIDEO_ID.test(String(videoId ?? '')) || isShortsUrl(url)) return 0;
    const picks = await fetchScenePicks(videoId, fetchImpl);
    if (mine !== token) return 0;
    return renderScenePicks(host, picks, {
      doc,
      onPick: (seconds, kind, nextSeconds) => {
        startField.value = formatTimecode(seconds);
        if (kind === 'chapter' && endField) {
          endField.value = nextSeconds === null || nextSeconds === undefined ? '' : formatTimecode(nextSeconds);
        }
        onPicked(seconds, kind);
      }
    });
  }
  return { load, clear };
}
