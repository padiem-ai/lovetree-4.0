// 넓은 화면에서 기록이 적을 때 보이는 트리 요약 및 최근 순간 안내.
(() => {
  const screen = document.documentElement.dataset.v41Screen;
  // 첫 배치 전에 클래스를 붙인다(보드 첫 배치가 이 클래스로 판 배경·여백을 정한다).
  if (innerWidth >= 1200) {
    const firstData = globalThis.LTDEMO?.moments || [];
    document.documentElement.classList.add('lt1359-wide');
    document.documentElement.classList.toggle('lt1359-sparse', firstData.length <= 8);
  }
  // #2165 ②: 남의 트리(공유·방문·예시)에서는 판 제목을 '내 트리'가 아니라 '이 트리'로 쓴다.
  // 소유 판정은 보드 도구 줄과 같은 한 벌(parent LT41의 source·writable·demoData)이며, 사전 키(map.widePanel*)가 붙으면 그 값을 쓰고 아니면 같은 한국어 문장을 쓴다.
  const ownTree = () => {
    try {
      const lt41 = globalThis.parent?.LT41 || globalThis.LT41 || null;
      return !!(lt41 && lt41.source === 'server' && lt41.writable === true && lt41.tree && !lt41.tree.demoData);
    } catch { return false; }
  };
  const tx = (key, vars, fallback) => { const s = globalThis.LT41_I18N?.t?.(key, vars); return s && s !== key ? s : fallback; };
  const panelTitle = () => {
    const key = ownTree() ? 'map.widePanelMine' : 'map.widePanelOther';
    const text = globalThis.LT41_I18N?.t?.(key);
    return text && text !== key ? text : (ownTree() ? '내 트리 한눈에' : '이 트리 한눈에');
  };
  const mount = () => {
    const app = document.querySelector('.app');
    if (!app || app.querySelector('.lt1359-info')) return;
    const data = globalThis.LTDEMO?.moments || [];
    const panel = document.createElement('aside');
    panel.className = 'lt1359-info';
    panel.setAttribute('aria-label', tx('map.wideAria', null, '트리와 최근 순간 안내'));
    const header = document.createElement('h2');
    header.textContent = panelTitle();
    header.dataset.ltWideTitle = '1';
    const count = document.createElement('p');
    count.textContent = tx('map.wideCount', { count: data.length }, '기록한 순간 ' + data.length + '개');
    const heading = document.createElement('h3');
    heading.textContent = tx('map.wideRecent', null, '최근 순간');
    const list = document.createElement('ol');
    [...data].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.createdAt || '').localeCompare(String(a.createdAt || ''))).slice(0, 3).forEach((moment) => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.momentId = moment.id;
      button.textContent = String(moment.title || moment.name || tx('board.untitledMoment', null, '이름 없는 순간'));
      button.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
      });
      button.addEventListener('click', e => {
        e.stopPropagation();
        dispatchEvent(new CustomEvent('lt-wide-open-moment', { detail: { id: moment.id } }));
      });
      item.append(button);
      list.append(item);
    });
    const hintText = document.createElement('p');
    hintText.className = 'lt1359-next';
    hintText.textContent = screen === 'board'
      ? '새 순간을 더하고 보드에서 관계를 이어 보세요.'
      : tx('map.wideHint', null, '순간을 연결하면 기억의 길이 지도에 펼쳐집니다.');
    panel.append(header, count, heading, list, hintText);
    app.append(panel);
  };
  // #2535 D9: 예비 프레임(#view-next)은 숨은 채 불러와 너비가 0이다 — 처음 한 번으로 끝내면 판이 영영 안 붙는다.
  // 그래서 너비 판정은 붙일 때마다 하고, 불러오기 완료·창 크기 바뀔 때 다시 붙인다(중복이면 떼고 다시 그린다).
  const tryMount = () => {
    if (innerWidth < 1200) return;
    const data = globalThis.LTDEMO?.moments || [];
    const sparse = data.length <= 8;
    document.documentElement.classList.add('lt1359-wide');
    document.documentElement.classList.toggle('lt1359-sparse', sparse);
    document.querySelector('.lt1359-info')?.remove();
    if (!sparse) return;
    mount();
  };
  // 사전 모듈이 늦게 붙거나 언어가 바뀌면 제목만 다시 쓴다(지도 안내 줄 repaintHero와 같은 결).
  const retitle = () => {
    const panel = document.querySelector('.lt1359-info');
    if (!panel) return;
    const h = panel.querySelector('h2[data-lt-wide-title]');
    if (h) h.textContent = panelTitle();
    panel.setAttribute('aria-label', tx('map.wideAria', null, '트리와 최근 순간 안내'));
    const countEl = panel.querySelector('p');
    if (countEl) countEl.textContent = tx('map.wideCount', { count: (globalThis.LTDEMO?.moments || []).length }, '기록한 순간 ' + (globalThis.LTDEMO?.moments || []).length + '개');
    const headingEl = panel.querySelector('h3');
    if (headingEl) headingEl.textContent = tx('map.wideRecent', null, '최근 순간');
    if (screen !== 'board') {
      const hintEl = panel.querySelector('.lt1359-next');
      if (hintEl) hintEl.textContent = tx('map.wideHint', null, '순간을 연결하면 기억의 길이 지도에 펼쳐집니다.');
    }
  };
  addEventListener('resize', tryMount);
  addEventListener('load', () => { tryMount(); retitle(); globalThis.LT41_I18N?.onLangChange?.(retitle); }, { once: true });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', tryMount, { once: true });
  else tryMount();
})();
