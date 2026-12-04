export {embedSrc,YT_ORIGIN,command};

const EMBED='https://www.youtube-nocookie.com/embed/';

// 구간 재생: 시작·끝 초가 있으면 기존 구간 재생 규칙(start·end)대로 주소에 넣는다.
const embedSrc=(id,item={},{autoplay=true,resumeAt=null,noFullscreen=false}={})=>{
 const params=[autoplay?'autoplay=1':'autoplay=0','mute=1','playsinline=1','controls=1','rel=0','enablejsapi=1'];
 // #1935 대표 결정: 짧은 화면의 세로 영상은 우리 '크게 보기'만 쓴다 — 유튜브 재생기 자체의 전체 화면 단추는 처음 부를 때 끈다(fs=0).
 if(noFullscreen)params.push('fs=0');
 const start=Number(item.startSeconds),end=Number(item.endSeconds);
 const playbackStart=resumeAt===null?start:Math.max(start||0,Math.floor(resumeAt));
 if(Number.isSafeInteger(playbackStart)&&playbackStart>0)params.push('start='+playbackStart);
 if(Number.isSafeInteger(end)&&end>start)params.push('end='+end);
 params.push('origin='+encodeURIComponent(location.origin));
 return `${EMBED}${encodeURIComponent(id)}?${params.join('&')}`;
};

 // #1305: 유튜브 API 명령은 postMessage 목표가 주소의 origin과 같아야 닿는다.
 const YT_ORIGIN='https://www.youtube-nocookie.com';
 const command=(frame,func,args=[])=>{
  if(!frame?.contentWindow)return false;
  try{frame.contentWindow.postMessage(JSON.stringify({event:'command',func,args}),YT_ORIGIN);return true;}catch{return false;}
 };
