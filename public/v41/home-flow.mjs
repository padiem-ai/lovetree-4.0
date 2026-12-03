// #2014 시제품: 넓은 화면(1440 이상) 첫 화면의 왼쪽 빈자리에 '오늘 다른 팬들이 반한 순간' 열을 둔다.
// - 가운데 열은 건드리지 않는다. 열은 문서 흐름 밖(고정 배치)이고 스타일은 이 열의 그림자 안에만 둔다
//   (첫 화면 문서에 스타일시트를 늘리면 궤도 끌기가 느려진다 — home.html 주석, #586).
// - 공개 순간만 쓴다. 둘러보기 순간과 같은 공개 API(/api/public/moments)와 같은 순간 공감 숫자(same-moment)만 부른다.
//   나만 보기·회수·운영자 숨김은 서버가 주지 않고, 보는 사람의 숨김(트리·순간·기록자)은 둘러보기와 같은 규칙(viewerHide)으로 뺀다.
// - 영상은 틀지 않는다. 썸네일 그림만 쓰고 iframe을 만들지 않는다.
// - 흐름은 CSS 애니메이션이다(JS가 프레임마다 그리지 않는다). 마우스를 올리거나 초점이 들어오면, 탭이 가려지면 멈춘다.
//   동작 줄이기에서는 흐르지 않는 목록으로 보인다.
// 이 파일은 번들에 넣지 않는다. 첫 화면(home.js)이 1440 이상일 때만 /v41/home-flow.mjs 로 직접 불러온다 —
// 번들 안에서 동적으로 불러오면 묶음이 다시 나뉘어 좁은 화면에서도 요청이 1건 늘었다. API 객체는 첫 화면이 가진 것을 넘겨받는다.
import { createViewerHide, ensureViewerHideMember } from './community-viewer-hide.mjs';
import { HOME_FLOW_MIN_WIDTH, HOME_FLOW_FEED_LIMIT, HOME_FLOW_CARD_LIMIT, pickFlowCandidates, orderFlowItems, flowCountText, flowHref, flowPreviewAllowed } from './home-flow-order.mjs';

const TITLE = '오늘 다른 팬들이 반한 순간';
// PR 미리보기에서 예시 자료로 보일 때만 제목 아래에 적는다(자리를 처음부터 잡아 둔다 — 나중에 끼우면 열 안쪽이 밀린다).
const PREVIEW_NOTE = '미리보기용 예시 자료예요';
// 가운데 열 폭은 432px(반은 216px)이다. 열은 그 왼쪽 빈자리 한가운데에 둔다.
// 쌓임 순서 12: 궤도 사진(.world 3)·가운데 흐림막(10)보다 위, 가운데 열(22)·위 줄(70)·크게 보기(82)보다 아래다.
const CSS = `
:host{--flow-w:clamp(248px,20vw,320px);position:fixed;z-index:12;top:20px;bottom:20px;left:calc((50vw - 216px - var(--flow-w))/2);width:var(--flow-w);display:block;contain:layout paint style;font-family:var(--lt-ui,system-ui,sans-serif);color:var(--lt-pearl,#f4eee5)}
/* 공개 순간이 없거나 못 받았으면 열을 통째로 숨긴다 — 빈 판이 궤도 사진을 가리지 않게. */
:host([hidden]){display:none}
@media(max-width:${HOME_FLOW_MIN_WIDTH - 0.02}px){:host{display:none}}
.flow{box-sizing:border-box;display:flex;flex-direction:column;height:100%;margin:0;padding:14px 12px 0;border:1px solid var(--lt-line,rgba(255,255,255,.16));border-radius:18px;background:var(--lt-glass-strong,rgba(12,10,18,.86));overflow:hidden}
.flow-title{flex:none;margin:0 2px 12px;font-size:13px;font-weight:700;letter-spacing:.02em;line-height:1.4;color:var(--lt-gold,#ffd98a)}
.flow-note{flex:none;margin:-8px 2px 10px;font-size:11px;line-height:1.4;opacity:.72}
.flow-window{flex:1 1 auto;min-height:0;overflow:hidden;border-radius:12px}
.flow-track{display:block}
.flow-list{display:grid;gap:14px;margin:0;padding:0 0 14px;list-style:none}
.home-flow-card{display:block;border-radius:14px;color:inherit;text-decoration:none;outline-offset:2px}
.home-flow-card:focus-visible{outline:2px solid var(--lt-gold,#ffd98a)}
.flow-thumb{display:block;aspect-ratio:4/5;border-radius:14px;overflow:hidden;background:linear-gradient(160deg,rgba(120,96,160,.35),rgba(184,92,122,.28))}
.flow-thumb img{display:block;width:100%;height:100%;object-fit:cover}
.flow-name{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;margin:8px 2px 0;font-size:14px;font-weight:600;line-height:1.35;word-break:keep-all}
.flow-count{display:block;margin:3px 2px 0;font-size:12px;line-height:1.4;color:var(--lt-gold,#ffd98a)}
.home-flow-card:hover .flow-name{text-decoration:underline}
@keyframes home-flow-up{from{transform:translateY(0)}to{transform:translateY(-50%)}}
.flow.is-flowing .flow-track{animation:home-flow-up var(--flow-time,168s) linear infinite;will-change:transform}
.flow.is-flowing .flow-window:hover .flow-track,.flow.is-flowing:focus-within .flow-track,:host([data-paused]) .flow-track{animation-play-state:paused}
@media(prefers-reduced-motion:reduce){
 .flow.is-flowing .flow-track{animation:none;will-change:auto}
 .flow-clone{display:none}
 .flow-window{overflow-y:auto}
}
`;

const parentDocument = win => { try { return win.parent && win.parent !== win ? win.parent.document : win.document; } catch { return win.document; } };
const parentLocation = win => { try { return win.parent && win.parent !== win ? win.parent.location : win.location; } catch { return win.location; } };
// 셸이 로그인 확인을 끝낼 때까지(최대 4초) 기다린다 — 회원이면 서버에 둔 숨김 목록을 먼저 받아야 한다.
function authSettled(win, limit = 4000) {
  const root = parentDocument(win).documentElement;
  if (!root || root.dataset.ltAuthPhase !== 'pending' || typeof win.MutationObserver !== 'function') return Promise.resolve();
  return new Promise(resolve => {
    const done = () => { observer.disconnect(); win.clearTimeout(timer); resolve(); };
    const observer = new win.MutationObserver(() => { if (root.dataset.ltAuthPhase !== 'pending') done(); });
    observer.observe(root, { attributes: true, attributeFilter: ['data-lt-auth-phase'] });
    const timer = win.setTimeout(done, limit);
  });
}

// 공감 숫자: 순간마다 한 번씩, 한꺼번에 셋까지만 묻는다. 실패한 순간은 0명으로 둔다.
async function readCounts(api, items) {
  const counts = new Map();
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const item = items[next++];
      try {
        const value = await api.sameMoment(item.shareId, item.id);
        if (value?.ok) counts.set(item.shareId + '/' + item.id, Number(value.peopleCount) || 0);
      } catch { /* 숫자 없이 보인다 */ }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return counts;
}

function cardNode(doc, { item, people }, { clone = false, onOpen }) {
  const li = doc.createElement('li');
  const link = doc.createElement('a');
  link.className = 'home-flow-card';
  link.href = flowHref(item);
  link.dataset.shareId = item.shareId;
  link.dataset.momentId = item.id;
  link.addEventListener('click', event => { event.preventDefault(); onOpen(item); });
  const thumb = doc.createElement('span');
  thumb.className = 'flow-thumb';
  const img = doc.createElement('img');
  img.alt = '';
  img.loading = 'lazy';
  img.decoding = 'async';
  img.referrerPolicy = 'no-referrer';
  img.width = 288; img.height = 360;
  img.addEventListener('error', () => { img.hidden = true; }, { once: true });
  img.src = item.thumbnail;
  thumb.append(img);
  const name = doc.createElement('span');
  name.className = 'flow-name';
  name.textContent = item.title.trim();
  link.append(thumb, name);
  const text = flowCountText(people);
  if (text) { const count = doc.createElement('span'); count.className = 'flow-count'; count.textContent = text; link.append(count); }
  if (clone) { li.setAttribute('aria-hidden', 'true'); link.tabIndex = -1; }
  li.append(link);
  return li;
}

export function mountHomeFlow({ win = window, doc = document, api } = {}) {
  if (!api || doc.querySelector('.home-flow')) return null;
  const host = doc.createElement('aside');
  host.className = 'home-flow';
  host.setAttribute('aria-label', TITLE);
  const root = host.attachShadow({ mode: 'open' });
  const style = doc.createElement('style');
  style.textContent = CSS;
  const box = doc.createElement('div');
  box.className = 'flow';
  const title = doc.createElement('h2');
  title.className = 'flow-title';
  title.textContent = TITLE;
  const windowBox = doc.createElement('div');
  windowBox.className = 'flow-window';
  const track = doc.createElement('div');
  track.className = 'flow-track';
  windowBox.append(track);
  // PR 미리보기 전용: 주소에 ltflow=1 이 있으면 API를 부르지 않고 예시 자료를 놓는다(운영 주소에서는 무시한다).
  const where = parentLocation(win);
  const example = flowPreviewAllowed(where.hostname, where.search);
  const note = doc.createElement('p');
  note.className = 'flow-note';
  note.textContent = PREVIEW_NOTE;
  box.append(title, ...(example ? [note] : []), windowBox);
  root.append(style, box);
  doc.body.append(host);

  const onVisibility = () => host.toggleAttribute('data-paused', doc.hidden === true);
  doc.addEventListener('visibilitychange', onVisibility);
  onVisibility();
  const onOpen = item => { try { win.parent.location.hash = flowHref(item); } catch { win.location.hash = flowHref(item); } };

  // 열에 놓을 줄(순간과 공감 숫자). 공개 순간이 없거나 못 받았으면 null.
  const loadRows = async () => {
    await authSettled(win);
    const member = parentDocument(win).body?.dataset?.member === 'in';
    const viewerHide = createViewerHide(undefined, { api });
    if (member) await ensureViewerHideMember(api).catch(() => false);
    const answer = await api.publicMoments({ limit: HOME_FLOW_FEED_LIMIT }).catch(() => null);
    if (!answer?.ok || !Array.isArray(answer.items)) return null;
    viewerHide.refresh?.();
    const candidates = pickFlowCandidates(answer.items, { hidden: item => viewerHide.hidesMoment(item, 'all'), limit: HOME_FLOW_CARD_LIMIT });
    if (!candidates.length) return null;
    return orderFlowItems(candidates, await readCounts(api, candidates));
  };
  const loadExample = async () => {
    const sample = await import('./home-flow-preview.mjs');
    return orderFlowItems(sample.PREVIEW_FLOW_ITEMS, new Map(sample.PREVIEW_FLOW_COUNTS));
  };

  const ready = (async () => {
    const rows = await (example ? loadExample() : loadRows());
    if (!rows) { host.hidden = true; return 0; }
    const list = clone => { const ul = doc.createElement('ul'); ul.className = 'flow-list' + (clone ? ' flow-clone' : ''); ul.append(...rows.map(row => cardNode(doc, row, { clone, onOpen }))); return ul; };
    // 카드가 셋 이상일 때만 흐른다(목록을 한 벌 더 이어 끊김 없이 돈다). 그보다 적으면 멈춘 목록이다.
    const flowing = rows.length >= 3;
    track.replaceChildren(list(false), ...(flowing ? [list(true)] : []));
    // 카드 한 장이 지나가는 데 14초(초당 약 27px) — 읽고 누를 수 있게 천천히 흐른다.
    box.style.setProperty('--flow-time', rows.length * 14 + 's');
    box.classList.toggle('is-flowing', flowing);
    host.dataset.ltFlowCards = String(rows.length);
    return rows.length;
  })().catch(() => { host.hidden = true; return 0; });

  return { host, ready, destroy() { doc.removeEventListener('visibilitychange', onVisibility); host.remove(); } };
}
