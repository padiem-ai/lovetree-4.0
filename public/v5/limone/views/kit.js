// 모양과 놀이가 함께 쓰는 그림 조각
const icons={
 down:"M12 4v16m-7-7 7 7 7-7",up:"M12 20V4m-7 7 7-7 7 7",
 right:"M9 5l7 7-7 7",left:"M15 5l-7 7 7 7",plus:"M5 12h14M12 5v14",
 pause:"M9 6v12M15 6v12",play:"M7 5l11 7-11 7z",close:"M6 6l12 12M6 18 18 6",
 sun:"M8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1",
 moon:"M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z",
 stack:"M2 8l10-5 10 5-10 5ZM2 12l10 5 10-5M2 16l10 5 10-5",
 out:"M6 18 18 6M7 6h11v11",plant:"M12 21v-8C11 5 21 5 21 5c0 6-4 8-9 8Zm0 3C5 17 3 13 3 9c5 0 9 2 9 7Z",
 pen:"M4 20l1-5L16 4l4 4L9 19ZM13 7l4 4",check:"M4 13l5 5L20 6",share:"M12 16V3M6 9l6-6 6 6M4 15v5h16v-5"
};
export const icon=k=>`<i aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${k==='pause'?3:1.85}" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[k]}"/></svg></i>`;
export const esc=t=>String(t??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");

export const lemon=i=>'<span class="lemon" aria-hidden="true" style="--x:'+((Number(i)||0)%3)*50+'%;--y:'+((Number(i)||0)<3?0:100)+'%"></span>';
// 그림은 유튜브 주소 그대로. big 이면 큰 그림을 먼저 찾고, 없으면 작은 것으로 바꾼다.
export const big=m=>'https://i.ytimg.com/vi/'+String(m.id).replace(/[^\w-]/g,'')+'/hq720.jpg';
window.smallPic=img=>{if(!img.dataset.small){img.dataset.small=1;img.src=img.src.replace(/[^/]+$/,'mqdefault.jpg')}};
export function photo(m,big=false){
 const id=String(m.id).replace(/[^\w-]/g,'');
 return '<span class="frame"><img src="https://i.ytimg.com/vi/'+id+'/'+(big?'hq720':'mqdefault')+'.jpg"'+(big?' onerror="smallPic(this)" onload="this.naturalWidth<=120&&smallPic(this)"':'')+' draggable="false" alt=""></span>'
}
