// 작품 목록과 트리는 필요한 갈래 또는 작품을 열 때에만 읽는다.
const base='/v51/halls/',loaded=new Map();
const kinds=['ai','tv','film','bl'];
export const era=w=>!w[2]?'':w[2]<1990?'80':w[2]<2000?'90':String(Math.floor(w[2]/10)*10);
async function read(file){
 if(!loaded.has(file))loaded.set(file,fetch(base+file).then(r=>{
  if(r.status===404||r.ok&&r.headers.get('content-type')?.includes('text/html'))return null;
  if(!r.ok)throw Error('works');return r.json()
 }).catch(e=>{loaded.delete(file);throw e}));
 return loaded.get(file)
}
export const catalog=async kind=>kinds.includes(kind)?(await read(kind+'.json')||[]):[];
const moment=([id,videoTitle,note,hit])=>({id,momentKey:'w'+id,vertical:false,videoTitle,note,memo:'',shape:'',out:false,...(hit?{start:Math.max(0,hit-15),hit,end:hit+8,whole:false}:{start:0,hit:0,end:0,whole:true})});
export async function work(key){
 const by=/^era:(tv|film):(80|90|2000|2010|2020)$/.exec(key);
 let name='',rows=[];
 if(by){
  const [,kind,y]=by;
  name=(y==='80'?'80년대까지':y+'년대')+' '+(kind==='tv'?'드라마':'영화');
  rows=(await catalog(kind)).filter(w=>era(w)===y&&!/예고/.test(w[3][0]||'')).sort((a,b)=>b[6]-a[6]).slice(0,60).map(w=>w[9])
 }else{
  const kind=/^(ai|tv|film|bl)-[\w-]{1,100}$/.exec(key)?.[1];if(!kind)return null;
  const data=await read(kind+'/'+key+'.json');if(!Array.isArray(data)||!Array.isArray(data[1]))return null;
  [name,rows]=data
 }
 const seen=new Set(),moments=rows.filter(v=>Array.isArray(v)&&/^[\w-]{11}$/.test(v[0])&&!seen.has(v[0])&&seen.add(v[0])).map(moment);
 return moments.length?{kind:'basic',name,skin:moments.length>24?'path':'blossom',key:'',workKey:key,given:'w-'+key,mine:false,who:'',characterId:'heart',open:true,looks:{},loose:[],moments}:null
}

export async function open(key){
 const missing=bad=>({moments:[],workEnd:again=>{LT.toast(T(bad?'listLoadFailed':'cantOpenThisTree'),bad?[T('loadFailedRetry'),again]:undefined);LT.swap('/moments')}});
 try{const t=await work(key);return t||missing(false)}catch{return missing(true)}
}
