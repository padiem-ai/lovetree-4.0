// #2626 1: 찾아서 추가에서 고른 영상의 작은 미리보기와 행동 자리.
// 검색 결과는 shell/youtube-search.mjs가, 트리 선택·담기·저장은 shell/quick-add.mjs가 그대로 맡는다.
import {t} from '../i18n/index.mjs';
import {formatVideoDuration} from '../youtube-search.mjs';

export function createFindAddPanel({document: doc = globalThis.document, host, onOtherResults} = {}) {
  if (!host?.append || !doc?.createElement) return null;
  const root = doc.createElement('div');
  root.id = 'find-picked';
  root.className = 'find-picked';
  root.hidden = true;

  const other = doc.createElement('button');
  other.type = 'button';
  other.id = 'find-other-results';
  other.className = 'find-other-results';
  other.textContent = t('findAdd.otherResults');
  other.addEventListener?.('click', () => onOtherResults?.());

  const summary = doc.createElement('div');
  summary.className = 'find-picked-summary';
  const image = doc.createElement('img');
  image.className = 'find-picked-thumb';
  image.alt = '';
  image.hidden = true;
  image.referrerPolicy = 'no-referrer';
  image.addEventListener?.('error', () => { image.hidden = true; image.removeAttribute('src'); });
  const meta = doc.createElement('div');
  meta.className = 'find-picked-meta';
  const title = doc.createElement('p');
  title.className = 'find-picked-title';
  const sub = doc.createElement('p');
  sub.className = 'find-picked-sub';
  // #2672: 고른 영상의 주소를 이 탭에서 바로 볼 수 있게 한다(쉬운 추가 탭의 숨은 칸에만 채워지면 고른 뒤에도 주소 안내가 안 보인다).
  const pickedUrl = doc.createElement('p');
  pickedUrl.className = 'find-picked-url';
  meta.append(title, sub, pickedUrl);
  summary.append(image, meta);

  // 쉬운 추가의 실제 트리 행·안내 행·담기 단추를 이 박스로 옮긴다.
  // 복제하지 않기 때문에 #2629의 ★ 목록과 quickAdd 저장 인자가 한 벌로 유지된다.
  const actions = doc.createElement('div');
  actions.className = 'find-picked-actions';
  root.append(other, summary, actions);
  host.append(root);

  return {
    root,
    actions,
    show(item = {}) {
      const url = String(item.url || '');
      pickedUrl.textContent = url;
      pickedUrl.hidden = !url;
      title.textContent = item.title || url;
      sub.textContent = [item.channelTitle || item.channel || '', formatVideoDuration(item.durationSeconds)].filter(Boolean).join(' · ');
      const src = String(item.thumbnailUrl || item.thumbnail || '');
      if (src) { image.src = src; image.hidden = false; } else { image.hidden = true; image.removeAttribute('src'); }
      root.hidden = false;
    },
    hide() { root.hidden = true; },
  };
}
