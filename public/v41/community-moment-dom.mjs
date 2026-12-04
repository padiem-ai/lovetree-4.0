export {el,SVG_NS,treeIcon,soundIcon,bubbleIcon,modalFocus,moveKeepingFocus};

const el=(tag,className,text)=>{const node=document.createElement(tag);if(className)node.className=className;if(text!=null)node.textContent=text;return node;};
const SVG_NS='http://www.w3.org/2000/svg';
// 나무 모양 선 아이콘 — 다른 단추와 같은 currentColor·같은 선 굵기(#1025 2단계).
function treeIcon(){
 const svg=document.createElementNS(SVG_NS,'svg');
 for(const [key,value] of Object.entries({viewBox:'0 0 24 24',width:'24',height:'24',fill:'none',stroke:'currentColor','stroke-width':'1.6','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value);
 const crown=document.createElementNS(SVG_NS,'path');crown.setAttribute('d','M12 3 5 13h4l-4 5h14l-4-5h4L12 3z');
 const trunk=document.createElementNS(SVG_NS,'path');trunk.setAttribute('d','M12 18v3');
 svg.append(crown,trunk);
 return svg;
}

// #1098 2단계: 댓글 단추 아이콘 — 나무 선 아이콘과 같은 선 굵기·currentColor 한 벌.
function soundIcon(muted){
 const svg=document.createElementNS(SVG_NS,'svg');for(const [key,value] of Object.entries({viewBox:'0 0 24 24',width:'24',height:'24',fill:'none',stroke:'currentColor','stroke-width':'1.6','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value);
 const body=document.createElementNS(SVG_NS,'path');body.setAttribute('d','M4 9h4l5-4v14l-5-4H4z');svg.append(body);
 const wave=document.createElementNS(SVG_NS,'path');wave.setAttribute('d','M16 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12');svg.append(wave);
 return svg;
}
function bubbleIcon(){
 const svg=document.createElementNS(SVG_NS,'svg');
 for(const [key,value] of Object.entries({viewBox:'0 0 24 24',width:'24',height:'24',fill:'none',stroke:'currentColor','stroke-width':'1.6','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value);
 const bubble=document.createElementNS(SVG_NS,'path');bubble.setAttribute('d','M4 5h16v11H10l-6 4V5z');
 svg.append(bubble);
 return svg;
}

 // #1918 22번: 댓글·담기 창은 모달로 알리므로(aria-modal) 연 단추에서 창 안으로 초점을 옮기고, Tab은 창 안에서 돌고,
 // Esc로 닫고, 닫으면 연 단추로 초점을 돌려준다.
 function modalFocus(box,dismiss){
  let opener=null;
  const focusables=()=>[...box.querySelectorAll('button,a[href],textarea,input,select')].filter(node=>!node.disabled&&!node.hidden&&node.getClientRects().length);
  box.addEventListener('keydown',event=>{
   if(event.key==='Escape'){event.preventDefault();event.stopPropagation();dismiss();return;}
   if(event.key!=='Tab')return;
   const list=focusables();if(!list.length)return;
   const first=list[0],last=list[list.length-1];
   if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
   else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
  });
  return {
   opened(target){const active=document.activeElement;opener=active&&active!==document.body&&!box.contains(active)?active:opener;(target||focusables()[0])?.focus({preventScroll:true});},
   // 숨기기 전에 부른다 — 창 안에 초점이 있었을 때만 연 단추(없으면 대신 단추)로 돌려준다.
   closing(fallback){const inside=box.contains(document.activeElement);const target=opener?.isConnected&&opener.getClientRects().length?opener:fallback;opener=null;return ()=>{if(inside||document.activeElement===document.body)target?.focus({preventScroll:true});};}
  };
 }

 function moveKeepingFocus(node,host,first){
  const inside=node.contains(document.activeElement);
  if(node.parentNode===host&&(first?host.firstChild===node:true))return;
  if(first)host.prepend(node);else host.append(node);
  if(inside)node.focus({preventScroll:true});
 }
