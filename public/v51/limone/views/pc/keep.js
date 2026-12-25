// 폭 761px 이상의 보기(views/pc)에서 메모를 5.1 의 저장에 잇는다. 줄마다 적힌 초(ticks)는 글이 같은 줄을 따라간다.
const follow=(was,now,ticks)=>{
 const a=String(was||'').split('\n'),b=now.split('\n'),out=[];let from=0;
 for(const k of Array.isArray(ticks)?ticks:[]){const text=a[k.line];if(text===undefined)continue;let i=b.indexOf(text,from);if(i<0&&a.length===b.length)i=k.line;if(i>=0){out.push({...k,line:i});from=i+1}}
 return out
};
export async function memoPut(key,text){
 const t=TreePage.tree,m=TreePage.find(key);if(!t||!m||text===(m.memo||''))return;
 await Memo.put(t,m,text,text?follow(m.memo,text,m.ticks):[]);if(TreePage.tree===t)TreePage.repaint()
}
