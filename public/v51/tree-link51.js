// 번호가 고정된 추천·작품 트리는 열 때 자료와 공유 길을 함께 준비한다.
export async function read(g){
 if(g==='ex')return (await import('/v51/learn/practice.js')).tree();
 if(/^s\d{4,}$/.test(g))return (await import('/v51/crew51.js')).open(g);
 if(typeof Data51==='object')await Data51.full(g);
 return Store.given(g)
}
export async function work(key){return (await (/^(?:stage|cam|show|singer|year|month|us|star|top):/.test(key)?import('/v51/music12-data.js'):import('/v51/work51.js'))).open(key)}
export async function send(t){
 const url=location.origin+'/v51/tree?'+(t.workKey?'w='+encodeURIComponent(t.workKey):'g='+encodeURIComponent(t.given));
 if(matchMedia('(pointer:coarse)').matches&&typeof navigator.share==='function')try{await navigator.share({title:t.name,url});return}catch(e){if(e?.name==='AbortError')return}
 try{await navigator.clipboard.writeText(url);LT.toast(T('linkCopied'))}catch{LT.toast(T('pleaseTryAgain'))}
}
