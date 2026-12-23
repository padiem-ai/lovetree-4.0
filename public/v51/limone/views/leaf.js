// #3063: 그림책 · 서재 · LP 가 함께 쓰는 것(디자인 v7.3). 셋 다 넘기기와 틀기가 따로다 — 넘길 때는 순간만 옮기고, 사진이나 [이 순간] · ▶ 를 눌러야 영상이 나온다.
export const calm=()=>matchMedia('(prefers-reduced-motion:reduce)').matches;
export const idOf=m=>String(m?.id||'').replace(/[^\w-]/g,'');
export const stamp=t=>cutTime(Math.max(0,Math.floor(t||0)));
export const day=ms=>{if(!ms)return '';const d=new Date(ms);return d.getFullYear()+'.'+String(d.getMonth()+1).padStart(2,'0')+'.'+String(d.getDate()).padStart(2,'0')};
export const nameOf=(m,i)=>m.label||m.videoTitle||T('nthMoment',i+1);
// 틀지 않고 그 순간으로 간다(틀던 영상은 멈춘다).
export const show=m=>TreePage.show(m.momentKey);
export const focused=host=>host.contains(host.getRootNode().activeElement);
// 움직임을 줄인 화면에서는 부모부터 한 박자씩 늦게 보인다 — 그 사이 다른 데로 가지 않았으면 들어갈 때까지 몇 번 더 본다.
export const put=el=>{
 if(!el)return;const root=el.getRootNode(),was=root.activeElement;let left=8;
 const go=()=>{if(!el.isConnected||root.activeElement&&root.activeElement!==was)return;el.focus({preventScroll:true});if(root.activeElement!==el&&left--)requestAnimationFrame(go)};go()
};
// 글을 쓰는 중이거나 가운데 창이 떠 있으면 글쇠를 듣지 않는다.
export const busyKeys=e=>!!e.target.closest?.('input,textarea,[contenteditable=true]')||document.documentElement.classList.contains('popOn')||!!document.querySelector('dialog[open]');
export const PLAY='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.500v15l13-7.500z"/></svg>',STOP='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>',
 PREV='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h2.500v14H6zM19 5v14L9 12z"/></svg>',NEXT='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M15.500 5H18v14h-2.500zM5 5v14l10-7z"/></svg>';
