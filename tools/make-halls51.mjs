import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
// Usage: node tools/make-halls51.mjs <design drama directory> <empty output directory>
// Only allowlisted public work/video metadata; no notes, channels, people or source files.
const [source,output]=process.argv.slice(2);
if(!source||!output)throw Error('input and output required');
const root=resolve(output);await mkdir(root,{recursive:true});
const read=async f=>JSON.parse((await readFile(join(source,f),'utf8')).replace(/^\uFEFF/,''));
const write=async(f,v)=>writeFile(join(root,f),JSON.stringify(v)+'\n');
const hot=await read('hot.json'),valid=id=>/^[A-Za-z0-9_-]{11}$/.test(id||'');
const clean=s=>String(s||'').replace(/#\S+/g,'').replace(/\[[^\]]*\]|\([^)]*\)/g,' ').split(/\s[|｜ㅣ]\s?|\| /)[0].replace(/_?\d+$|_\d+/g,'').replace(/\s+/g,' ').trim().slice(0,58);
const indexes={tv:[],film:[],ai:[],bl:[]},counts={};
for(const [file,type] of [['hall.json','ai'],['screen.json',''],['data.json','bl']]){
 for(const w of await read(file)){
  const kind=type||w.관;if(!Object.hasOwn(indexes,kind)||!/^[\w-]+$/.test(w.key))continue;
  const name=String(w.작품||'').trim();if(!name)continue;
  const rows=g=>(w[g]||[]).filter(v=>valid(v.id)&&!v.밖);
  const all=['본편','몰아보기','그밖'].flatMap(rows),usable=all.length?all:rows('예고');if(!usable.length)continue;
  const short=usable.filter(v=>!(String(v.길이).split(':').length>2&&+String(v.길이).split(':')[0]>=2));
  const seen=new Set,video=(short.length>2?short:usable).sort((a,b)=>(a.화||999)-(b.화||999)).filter(v=>!seen.has(v.id)&&seen.add(v.id)).slice(0,60).map(v=>{
   const h=Number(hot[v.id])||0,note=(v.화?v.화+(kind==='ai'||kind==='bl'?'화 ':'회 '):'')+(clean(v.제목).replace(/^\d+[회화]$/,'')||name);
   return [v.id,String(v.제목||name),note,h>0?h:0]
  });
  const key=kind+'-'+w.key,cover=valid(w.표지)?w.표지:video[0][0],row=[key,name,+w.해||0,kind==='bl'?['BL']:Array.isArray(w.장르)?w.장르.map(String):[],cover,video.length,Number(w.조회||w.속도)||0,w.새?1:0,String(w.나라||'한국'),video[0]];
  indexes[kind].push(row);await mkdir(join(root,kind),{recursive:true});await write(kind+'/'+key+'.json',[name,video]);
  counts[kind]=(counts[kind]||0)+1;
 }
}
for(const [kind,rows] of Object.entries(indexes)){await write(kind+'.json',rows)}
console.log(JSON.stringify(counts));
