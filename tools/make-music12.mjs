import {readFile,mkdir,writeFile,readdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
// 공개 영상의 번호·제목, 가수/방송 이름, 자료의 순위 및 날짜만 작품처럼 묶는다.
// 사용: node tools/make-music12.mjs <원본 자료 폴더> <빈 결과 폴더>
const [source,output]=process.argv.slice(2);
if(!source||!output)throw Error('input and empty output required');
const out=resolve(output);await mkdir(out,{recursive:true});if((await readdir(out)).length)throw Error('output must be empty');
const read=async f=>JSON.parse((await readFile(join(source,f),'utf8')).replace(/^\uFEFF/,''));
let files=0,bytes=0,trimmed=0;
const put=async(f,x)=>{const p=join(out,f),b=JSON.stringify(x)+'\n';await mkdir(resolve(p,'..'),{recursive:true});await writeFile(p,b);files++;bytes+=Buffer.byteLength(b)};
// 작은 목록은 묶어 파일 수를 줄인다. 한 큰 목록은 다른 목록과 묶지 않는다.
const bundles=new Map(),limit=24576;
const flush=async k=>{const b=bundles.get(k);if(b&&Object.keys(b.rows).length){await put(k+'/bundle-'+b.n+'.json',b.rows);bundles.set(k,{n:b.n+1,rows:{},size:2})}};
const part=async(k,id,rows)=>{
 let b=bundles.get(k)||{n:0,rows:{},size:2};
 bundles.set(k,b);const size=Buffer.byteLength(JSON.stringify(rows))+Buffer.byteLength(id)+4;
 if(Object.keys(b.rows).length&&b.size+size>limit){await flush(k);b=bundles.get(k)}
 b.rows[id]=rows;b.size+=size;return b.n+'/'+id
};
const id=s=>/^[\w-]{11}$/.test(s||'');
const text=s=>{const x=String(s||''),v=x.replace(/https?:\/\/\S+|[\w.%+-]+@[\w.-]+\.[A-Za-z]{2,}/gi,'').trim();if(v!==x.trim())trimmed++;return v};
const num=n=>Number.isFinite(+n)?Math.max(0,+n):0;
const unknown=new Set(['YA1IK2HzmGw','Wzvdczfh7sk','KxTi3QrQ3vM']);
const date=r=>unknown.has(r[0])&&r[2]==='2027'?'?':/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(String(r[2]))?String(r[2]):'';
const videos=rows=>{const used=new Set,l=rows.filter(r=>id(r[0])&&!used.has(r[0])&&used.add(r[0])).map(r=>[r[0],text(r[1]),date(r)]);return [...l.filter(r=>r[2]!=='?'),...l.filter(r=>r[2]==='?')]};
const card=(name,l,file)=>{const years=l.map(r=>r[2]).filter(d=>d&&d!=='?').sort(),last=years.at(-1)||'';return [text(name),l.length,years[0]?.slice(0,4)||'',last.slice(0,4),l[0][0],last,file]};
const stage=[],cam=[],show=[],counts={stage:0,cam:0,show:0,year:0,month:0,us:0,star:0};
const originalStage=(await read('stage.json')).가수;
for(const [i,row] of originalStage.entries()){const l=videos(await read('stage/'+i+'.json'));if(!l.length)continue;stage.push(card(row[0],l,await part('stage',String(i),l)));counts.stage+=l.length}
await flush('stage');await put('stage.json',stage);
for(const [i,[name,members]] of (await read('cam.json')).팀.entries()){
 const raw=await read('cam/'+i+'.json'),m=[];
 for(const [j,row] of members.entries()){const l=videos(raw[row[0]]||[]);if(!l.length)continue;const file=i+'-'+j;m.push(card(row[0],l,await part('cam',file,l)));counts.cam+=l.length}
 if(m.length)cam.push([text(name),m])
}
await flush('cam');await put('cam.json',cam);
for(const [i,row] of (await read('show.json')).방송.entries()){const l=videos(await read('show/'+i+'.json'));if(!l.length)continue;show.push(card(row[0],l,String(i)));counts.show+=l.length;await put('show/'+i+'.json',l)}
await put('show.json',show);
const songs=await read('songs.json'),monthly=await read('chart-month.json'),bill=await read('chart-us.json'),stars=await read('chart-star.json');
const allSongs={},bySinger=new Map(),yearIndex={},monthIndex={},monthYears={},usIndex={},starIndex={};
for(const [y,rows] of Object.entries(songs)){
 if(!/^\d{4}$/.test(y))continue;
 const l=rows.filter(r=>id(r[0])).map(r=>[r[0],text(r[1]),text(r[2]),num(r[3]),num(r[4]),text(r[5])]);if(!l.length)continue;
 allSongs[y]=l;counts.year+=l.length;
 for(const x of l){const name=x[2];if(!bySinger.has(name))bySinger.set(name,[]);bySinger.get(name).push([y,...x])}
 await put('year/'+y+'.json',l)
}
for(const rows of Object.values(monthly)){const max=Math.max(0,...rows.map(x=>num(x[3])));for(const x of rows)if(num(x[3])===max){const name=text(x[2]);if(!bySinger.has(name))bySinger.set(name,[])}}
const flat=s=>text(s).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const stages=new Map();for(const x of stage){const k=flat(x[0]);if(!stages.has(k))stages.set(k,x);else stages.set(k,null)}
let i=0;const singerIndex=[];
for(const [name,l] of [...bySinger].sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0)){
 const st=stages.get(flat(name)),n=l.length+(st?.[1]||0),file=String(i++);if(n<=1)continue;
 singerIndex.push([name,n,await part('singer',file,[name,st?[st[0],st[6]]:null,l])])
}
await flush('singer');await put('singer.json',singerIndex);const singable=new Set(singerIndex.map(x=>x[0]));
for(const [y,l] of Object.entries(allSongs))yearIndex[y]=l.map(x=>[...x.slice(0,4),singable.has(x[2])?1:0]);await put('year.json',yearIndex);
for(const [m,rows] of Object.entries(monthly)){
 if(!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(m)||!rows.length)continue;
 const max=Math.max(...rows.map(x=>num(x[3]))),l=rows.filter(x=>id(x[0])&&num(x[3])===max).map(x=>[m,x[0],text(x[1]),text(x[2]),max]);
 (monthYears[m.slice(0,4)]??=[]).push(...l);counts.month+=l.length
}
for(const [y,l] of Object.entries(monthYears)){await put('month/'+y+'.json',l);monthIndex[y]=l.map(x=>[...x,singable.has(x[3])?1:0])}await put('month.json',monthIndex);
const cleanBill=r=>[num(r[0]),r[1],text(r[2]),text(r[3]),num(r[4]),num(r[5])];
const starNames=new Set(Object.keys(stars));const starOf=n=>n.split(/\s+(?:featuring|feat\.?|with|duet with)\s+/i)[0];
for(const [y,v] of Object.entries(bill)){
 if(!/^\d{4}$/.test(y))continue;
 const l=(await read('chart/us-'+y+'.json')).filter(r=>id(r[1])).map(cleanBill);if(!l.length)continue;
 counts.us+=l.length;await put('us/'+y+'.json',l);
 usIndex[y]=[l.length,v[1].filter(r=>id(r[1])).map(r=>[...cleanBill(r).slice(0,4),starNames.has(starOf(r[3]))?1:0])]
}
await put('us.json',usIndex);
i=0;const si=[];
for(const [name,rows] of Object.entries(stars)){
 const l=rows.filter(r=>id(r[2])).map(r=>[num(r[0]),num(r[1]),r[2],text(r[3]),num(r[4]),num(r[5])]);if(!l.length)continue;
 const file=String(i++);si.push([text(name),l.length,await part('star',file,l)]);counts.star+=l.length
}
await flush('star');await put('star.json',si);
console.log(JSON.stringify({files,bytes,counts,stage:stage.length,cam:cam.length,camMembers:cam.reduce((n,x)=>n+x[1].length,0),show:show.length,year:Object.keys(yearIndex).length,month:Object.keys(monthIndex).length,us:Object.keys(usIndex).length,stars:si.length,singers:singerIndex.length,trimmed}));
