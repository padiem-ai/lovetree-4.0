// 내 자료 내려받기에만 넣는다. 되가져올 때는 읽지 않는다.
export async function ownCover(expected){
 const r=await fetch('/api/v5/cover?export=1',{credentials:'same-origin',headers:{accept:'application/json'}});
 if(r.status===404||r.status===503)return null;if(!r.ok)throw Error('cover');const d=await r.json();if(!expected||d.subject!==expected)throw Error('session');return d.cover||null;
}
