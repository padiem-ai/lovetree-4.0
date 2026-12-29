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
// #3115: 유튜브가 아닌 순간도 그림 자리가 비거나 깨지지 않게 종류별 그림을 고른다.
export const mediaKind=m=>m?.kind||((m?.id&&/^[\w-]{11}$/.test(String(m.id)))?'youtube':'text');
const safeMedia=u=>typeof u==='string'&&(/^https?:\/\//i.test(u)||u.startsWith('/api/media/'))?u:'';
const MEDIA_ICON={video:'<path d="M9 7l8 5-8 5Z"/>',photo:'<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><path d="M5 17l5-4 3 2 3-3 3 3"/>',link:'<path d="M9 15l6-6M10 8h6v6"/>',tiktok:'<path d="M9 15l6-6M10 8h6v6"/>',vimeo:'<path d="M9 15l6-6M10 8h6v6"/>',text:'<rect x="5" y="4" width="14" height="16" rx="2"/><path d="M8 9h8M8 12h8M8 15h5"/>'};
export const mediaPlaceholder=kind=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180"><rect width="320" height="180" fill="#f4efe6"/><g transform="translate(136 66)" fill="none" stroke="#8a7566" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">'+(MEDIA_ICON[kind]||MEDIA_ICON.text)+'</g></svg>');
export const mediaSrc=(m,big=false)=>{
 const kind=mediaKind(m);
 if(kind==='youtube'){const gid=globalThis.Gone51?.gray?.(m?.id);if(gid)return globalThis.Gone51.ART;return 'https://i.ytimg.com/vi/'+String(m?.id||'').replace(/[^\w-]/g,'')+'/'+(big?'hq720':'mqdefault')+'.jpg'}
 if(kind==='photo'){const src=safeMedia(m?.url);if(src)return src}
 const poster=safeMedia(m?.poster)||safeMedia(m?.mediaMetadata?.thumbnail);if(poster)return poster;
 return mediaPlaceholder(kind);
};
export const big=m=>mediaSrc(m,true);
window.smallPic=img=>{if(!img.dataset.small){img.dataset.small=1;img.src=img.src.replace(/[^/]+$/,'mqdefault.jpg')}};
export function photo(m,big=false){
 const kind=mediaKind(m);
 if(kind==='youtube'){
  const id=String(m?.id||'').replace(/[^\w-]/g,'');
  if(globalThis.Gone51?.gray?.(m?.id))return '<span class="frame"><img src="'+esc(globalThis.Gone51.ART)+'" draggable="false" alt=""></span>'
  return '<span class="frame"><img src="https://i.ytimg.com/vi/'+id+'/'+(big?'hq720':'mqdefault')+'.jpg"'+(big?' onerror="smallPic(this)" onload="this.naturalWidth<=120&&smallPic(this)"':'')+' draggable="false" alt=""></span>'
 }
 const src=mediaSrc(m,big),fb=mediaPlaceholder(kind);
 if(kind==='tiktok'&&window.mendTik)return '<span class="frame media-tiktok"><img src="'+esc(src)+'" data-fb="'+esc(fb)+'" data-tik="'+esc(m.videoId||'1')+'" data-url="'+esc(m.url||'')+'" onerror="mendTik(this)" draggable="false" alt=""></span>';      // #791: 5.1 에서만 끊긴 그림을 다시 묻는다
 return '<span class="frame media-'+esc(kind)+'"><img src="'+esc(src)+'" data-fb="'+esc(fb)+'" onerror="this.onerror=null;this.src=this.dataset.fb" draggable="false" alt=""></span>'
}
