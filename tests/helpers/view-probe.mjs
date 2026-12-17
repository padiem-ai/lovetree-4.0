// #1375 1단계: '가짜 보기' — 그리는 부분만 갈아 끼워도 공용 동작이 그대로 도는지 보는 시험용 보기.
// 화면 코드는 건드리지 않는다. 문서가 뜨기 전에 공용 등록(view-registry.js)을 먼저 읽히고 가짜 보기를 등록·선택하면,
// 화면은 평소처럼 공용 한 곳에서 보기를 골라 붙인다(기본 보기 대신 가짜 보기가 붙는다).
import { readFileSync } from 'node:fs';

export const REGISTRY_SOURCE = readFileSync(new URL('../../public/v41/views/view-registry.js', import.meta.url), 'utf8');
export const PROBE_VIEW = 'probe';

// 화면 문서 안에서 도는 함수(직렬화해 넣는다). 단추 넷은 ctx의 공용 동작만 부른다.
export function installProbeView(screen, name) {
  const log = { screen, mounted: 0, destroyed: 0, layouts: 0, moves: [], moments: 0, dataKeys: [], actions: [] };
  window.__ltViewProbe = log;
  window.LT41Views.register(screen, name, function createProbe() {
    let box = null;
    let first = null;
    // 입력(순간·트리 데이터)을 받아 적는다. 붙을 때와, 데이터가 바뀌어 layout이 새 ctx로 불릴 때 같은 길이다.
    const take = (ctx) => {
      const moments = Array.isArray(ctx?.data?.moments) ? ctx.data.moments : [];
      // 첫 화면은 둘레 카드(moments)가 비어도 가운데 순간(recent)이 있다.
      first = moments[0] || ctx?.data?.recent || null;
      log.moments = moments.length;
      log.dataKeys = Object.keys(ctx?.data || {});
      log.first = first ? { id: first.id, treeId: first.treeId || '' } : null;
    };
    return {
      mount(ctx, scope) {
        log.mounted += 1;
        take(ctx);
        log.actions = ['open', 'collect', 'add', 'back'].filter((key) => typeof ctx.actions?.[key] === 'function');
        box = document.createElement('div');
        box.setAttribute('data-view-probe', screen);
        box.style.cssText = 'position:fixed;left:8px;top:8px;z-index:2147483000;display:flex;gap:8px;flex-wrap:wrap;max-width:calc(100% - 16px)';
        const run = { open: () => ctx.actions.open(first), collect: () => ctx.actions.collect(), add: () => ctx.actions.add(first), back: () => ctx.actions.back() };
        for (const key of Object.keys(run)) {
          const button = document.createElement('button');
          button.type = 'button';
          button.setAttribute('data-probe', key);
          button.textContent = key;
          button.style.cssText = 'min-width:64px;min-height:44px;font-size:16px';
          scope.on(button, 'click', run[key]);
          box.append(button);
        }
        (ctx.host?.ownerDocument?.body || document.body).append(box);
        scope.track(() => box?.remove());
        // 보기는 첫 그림을 마치면 셸에 알린다(기본 보기들이 하는 것과 같은 길).
        globalThis.LT41_viewPainted?.(ctx.screen, (visible) => visible('[data-view-probe] [data-probe]'));
      },
      layout(ctx) { log.layouts += 1; take(ctx); },
      move(ctx, direction) { log.moves.push(direction); },
      destroy() { log.destroyed += 1; box = null; }
    };
  });
  window.LT41Views.select(screen, name);
}

// page.addInitScript({content}) 로 넣을 글. 화면 프레임에서만 가짜 보기를 고른다(다른 프레임에는 그 화면의 보기를 붙이는 코드가 없다).
export const probeInitScript = (screen, name = PROBE_VIEW) =>
  `${REGISTRY_SOURCE}\n;(${installProbeView})(${JSON.stringify(screen)},${JSON.stringify(name)});`;

// 가짜 보기 단추가 서로·화면 밖과 겹치지 않는지(겹침 0) 화면 문서 안에서 잰다.
export function probeOverlap() {
  const buttons = [...document.querySelectorAll('[data-view-probe] [data-probe]')].map((el) => el.getBoundingClientRect());
  let overlaps = 0;
  for (let i = 0; i < buttons.length; i += 1) {
    const a = buttons[i];
    if (a.left < 0 || a.top < 0 || a.right > innerWidth + 0.5 || a.bottom > innerHeight + 0.5) overlaps += 1;
    for (let j = i + 1; j < buttons.length; j += 1) {
      const b = buttons[j];
      if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) overlaps += 1;
    }
  }
  return { count: buttons.length, overlaps };
}
