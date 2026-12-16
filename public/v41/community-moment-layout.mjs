import {t} from './i18n/index.mjs';
import {SVG_NS,moveKeepingFocus} from './community-moment-dom.mjs';
import {playableMomentVideoId} from './community-moments-media.mjs';
export const BAND_PX=52;

export function createMomentLayout({current,media,stage,posterFallback,poster,sizeButton,cardTree,rail,card,stillCountdown,bandMode}){
 function portraitVideo(){const item=current();return !!item&&!!playableMomentVideoId(item)&&media.dataset.orientation!=='landscape';}
 const SIZE_ICON={large:['M13 11 20 4','M14 4h6v6','M11 13 4 20','M4 14v6h6'],small:['M20 4l-7 7','M13 5v6h6','M4 20l7-7','M11 19v-6H5']};
 function paintSizeButton(fit){
  sizeButton.hidden=!fit;
  const want=fit==='large'?'small':'large';
  if(sizeButton.dataset.ltSize===want)return;
  sizeButton.dataset.ltSize=want;
  const label=want==='small'?t('explore.shrinkMoment'):t('explore.enlargeMoment');
  const svg=document.createElementNS(SVG_NS,'svg');
  for(const [key,value] of Object.entries({viewBox:'0 0 24 24',width:'22',height:'22',fill:'none',stroke:'currentColor','stroke-width':'1.8','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value);
  for(const d of SIZE_ICON[want]){const path=document.createElementNS(SVG_NS,'path');path.setAttribute('d',d);svg.append(path);}
  sizeButton.replaceChildren(svg);
  sizeButton.setAttribute('aria-label',label);sizeButton.title=label;
 }
 // 틀 비율(너비/높이): 세로 영상 9:16, 가로 영상 16:9, 사진은 사진 비율 그대로, 글 카드는 위아래 띠를 뺀 자리 전부.
 // 어느 경우든 틀은 예전에 그 그림이 카드 안에 그려지던 크기와 같다(카드에 맞춰 넣은 크기).
 function frameAspect(width,height){
  const item=current();
  // #1963: 아직 순간을 받기 전(첫 그림)에는 쇼츠의 기본인 세로 영상 9:16 틀로 자리를 잡는다(CSS 기본값과 같다).
  // 글 카드 비율로 먼저 그리면 순간이 오는 순간 영상 판이 한 번 더 내려가 CLS가 0.34까지 났다.
  if(!item)return 9/16;
  if(playableMomentVideoId(item))return media.dataset.orientation==='landscape'?16/9:9/16;
  if(posterFallback.hidden&&!poster.hidden&&poster.naturalWidth>0&&poster.naturalHeight>0)return poster.naturalWidth/poster.naturalHeight;
  return width/Math.max(1,height-BAND_PX*2);
 }
 function paintBands(){
  const {mode,toast,fit}=bandMode();
  if((stage.dataset.ltMomentsBands||'')!==mode)stage.dataset.ltMomentsBands=mode;
  if((stage.dataset.ltMomentsToast||'')!==toast)stage.dataset.ltMomentsToast=toast;
  if((stage.dataset.ltMomentsFit||'')!==fit)stage.dataset.ltMomentsFit=fit;
  paintSizeButton(fit);
  // 알약은 합친 줄일 때만 단추 줄 맨 앞, 사진·글의 남은 시간은 단추 줄이 영상 밖에 있을 때 그 줄 끝으로 옮긴다.
  moveKeepingFocus(cardTree,mode==='joined'?rail:card,mode==='joined');
  moveKeepingFocus(stillCountdown,mode==='split'||mode==='joined'?rail:card,false);
 }
 return {portraitVideo,frameAspect,paintBands};
}
