// 음악 목록을 고를 때 해당 목록만, 트리를 열 때 그 자료만 받는다.
const root='/v51/music12/',cache=new Map();
async function read(file){
 if(!cache.has(file))cache.set(file,fetch(root+file).then(r=>{if(r.status===404||r.ok&&r.headers.get('content-type')?.includes('text/html'))return null;if(!r.ok)throw Error('music');return r.json()}).catch(e=>{cache.delete(file);throw e}));
 const value=await cache.get(file);if(value===null)cache.delete(file);return value
}
const INDEX=new Set(['stage','cam','show','year','month','us','star','singer']);
export const catalog=async k=>INDEX.has(k)?await read(k+'.json'):null;
const source=async(k,f)=>{const [,b,row]=/^(\d+)\/(\d+(?:-\d+)?)$/.exec(f||'')||[];if(b!==undefined)return (await read(k+'/bundle-'+b+'.json'))?.[row]||null;return /^\d+(?:-\d+)?$/.test(f||'')?await read(k+'/'+f+'.json'):null};
const full=(id,title,note,range)=>({id,momentKey:'w'+id,vertical:false,videoTitle:title,note,memo:'',shape:'',out:false,...(range?{start:range[0],hit:range[1],end:range[2],whole:false}:{start:0,hit:0,end:0,whole:true})});
const dateText=d=>d==='?'?'연도 확인되지 않음':d?d.replace(/-/g,'.'):'';
const stageMoment=(name,[id,title,d])=>full(id,title||name,title+(dateText(d)?' · '+dateText(d):''));
const yearMoment=([y,id,title,artist,n,h,videoTitle])=>full(id,videoTitle||title+' - '+artist,title+' · '+artist+' · '+y+'년 1위 '+n+'번',h>0?[Math.max(0,h-22),h,h+7]:null);
const billMoment=([rank,id,title,artist],range)=>full(id,title+' - '+artist,rank+'위 · '+title+' · '+artist,range);
const span30=(sec,hit)=>{const start=hit>0?Math.max(0,hit-20):Math.min(42,Math.max(0,(sec||200)-40));return [start,hit>0?hit:start+12,start+30]};
const distinct=l=>{const ids=new Set();return l.filter(m=>/^[\w-]{11}$/.test(m.id)&&!ids.has(m.id)&&ids.add(m.id))};
const tree=(key,name,moments,skin)=>{const l=distinct(moments);return l.length?{kind:'basic',name,skin:skin||(l.length>24?'path':'blossom'),key:'',workKey:key,given:'w-'+key,mine:false,who:'',characterId:'phones',open:true,looks:{},loose:[],moments:l}:null};
const selected=async(k,name)=>((await catalog(k))||[]).find(x=>x[0]===name);
const yr=/^\d{4}$/;
export const musicKey=k=>/^(?:stage|cam|show|singer|year|month|us|star|top):/.test(String(k||''));
export async function music(key){
 const [,kind,rest]=/^(stage|cam|show|singer|year|month|us|star|top):(.+)$/.exec(key)||[];
 if(!kind)return null;
 if(kind==='stage'||kind==='show'){
  const x=await selected(kind,rest);if(!x)return null;
  const l=await source(kind,x[6])||[],name=x[0]+(kind==='stage'?' 무대':'');
  return tree(key,name,l.map(r=>stageMoment(name,r)),kind==='show'?'path':null)
 }
 if(kind==='cam'){
  const all=await catalog('cam')||[];
  for(const [g,ms] of all)for(const m of ms)if(g+'/'+m[0]===rest){const l=await source('cam',m[6])||[],name=(g===m[0]?g:g+' '+m[0])+' 직캠';return tree(key,name,l.map(r=>stageMoment(name,r)))}
  return null
 }
 if(kind==='singer'){
  const x=await selected('singer',rest);if(!x)return null;
  const d=await source('singer',x[2]);if(!d)return null;
  const [name,st,won]=d,l=st?await source('stage',st[1])||[]:[];
  return tree(key,(st?.[0]||name)+' 무대',[...won.map(yearMoment),...l.map(r=>stageMoment(name,r))])
 }
 if(kind==='star'){
  const x=await selected('star',rest);if(!x)return null;
  const l=await source('star',x[2])||[];
  return tree(key,rest+' 순위 노래',l.map(([y,r,id,title])=>full(id,title+' - '+rest,title+' · '+y+'년 '+r+'위')),l.length>24?'path':'lp')
 }
 if(kind==='top'){
  const [,which,y]=/^(kr|us):(\d{4})$/.exec(rest)||[];if(!which)return null;
  const rows=await source(which==='us'?'us':'year',y)||[];
  if(which==='us'){const l=rows.filter(r=>r[0]<=10).slice().sort((a,b)=>b[0]-a[0]);return tree(key,y+'년 10위~1위 · 자료 '+l.length+'곡',l.map(r=>billMoment(r,span30(r[4],r[5]))),'lp')}
  const l=rows.slice(0,10).reverse();return tree(key,y+'년 1위 횟수 상위 '+l.length+'곡',l.map(([id,title,name,n,h,videoTitle])=>full(id,videoTitle||title+' - '+name,title+' · '+name+' · 1위 '+n+'번',span30(0,h))),'lp')
 }
 if(!yr.test(rest)&&!(kind==='year'&&/^\d{3}0s$/.test(rest)))return null;
 if(kind==='year'){
  const ten=rest.endsWith('s'),ys=ten?Object.keys(await catalog('year')||{}).filter(y=>y.startsWith(rest.slice(0,3))):[rest];
  let l=(await Promise.all(ys.map(async y=>(await source('year',y)||[]).map(r=>[y,...r])))).flat();
  if(ten)l=l.sort((a,b)=>b[4]-a[4]).slice(0,60).sort((a,b)=>a[0]-b[0]);
  return tree(key,(ten?rest.slice(0,4)+'년대':rest+'년')+' 1위 노래',l.map(yearMoment),'lp')
 }
 if(kind==='month'){
  const l=await source('month',rest)||[],by=new Map();
  for(const [m,id,title,name,n] of l){if(!by.has(id))by.set(id,{id,title,name,months:[],n:[]});const x=by.get(id);x.months.push(+m.slice(5));x.n.push(n)}
  return tree(key,rest+'년, 달마다 1위',[...by.values()].map(x=>full(x.id,x.title+' - '+x.name,x.months.join(' · ')+'월 · '+x.title+' · '+x.name)),'lp')
 }
 if(kind==='us'){
  const l=await source('us',rest)||[];return tree(key,rest+'년 빌보드 연말 순위 · 자료 '+l.length+'곡',l.map(r=>billMoment(r)),'path')
 }
 return null
}
export async function open(key){
 const missing=bad=>({moments:[],workEnd:again=>{LT.toast(T(bad?'listLoadFailed':'cantOpenThisTree'),bad?[T('loadFailedRetry'),again]:undefined);LT.swap('/moments')}});
 try{return await music(key)||missing(false)}catch{return missing(true)}
}
