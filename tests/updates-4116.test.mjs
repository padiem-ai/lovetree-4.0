import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compareVersions, latestEntry, markSeen, readSeen, renderUpdates } from '../public/v41/updates.mjs';
const releases=JSON.parse(readFileSync(new URL('../public/v41/updates.json',import.meta.url),'utf8'));
const expected=[{"kind":"new","text":"둘러보기: 짧은 순간을 위아래로 넘기며 마음·댓글을 남기고, 새 반응은 '내 소식'에서 확인해요.","source":"team","issue":"#1025·#1098"},{"kind":"new","text":"첫 화면·트리: 첫 화면에서 메모와 이어진 순간을 자세히 보고, 트리에서는 가지를 따라 순간을 살펴볼 수 있어요.","source":"team","issue":"#777·#1449"},{"kind":"new","text":"서재: 선반·회전 보기로 책을 고르고, 미리보기나 바로 펼치기를 선택할 수 있어요.","source":"team","issue":"#1093·#1366·#1631"},{"kind":"new","text":"순간 정리: 카드로 순간을 골라 다른 트리로 옮기거나 여러 트리에 복사하고, 잘못했으면 되돌릴 수 있어요.","source":"team","issue":"#1439·#1440"},{"kind":"new","text":"공유: 트리 관리에서 '공유 링크'를 바로 열고, '더 보기'로 지난 주소를 찾아 취소할 수 있어요.","source":"user","issue":"#1671·#1674"},{"kind":"fix","text":"지도: 순간이 많아도 점이 겹치지 않게 놓이고, 긴 제목도 화면에 맞춰 보여요.","source":"team","issue":"#1574·#1640"},{"kind":"fix","text":"설정: 고른 테마가 다른 기기에도 이어지고, 다른 창을 열어 둔 채 저장해도 새로 고른 설정이 지워지지 않아요.","source":"team","issue":"#1558·#1644"},{"kind":"fix","text":"저장이 잠시 몰리면 기다렸다가 다시 저장하고, 그동안 고친 내용은 이 기기에 보관해요. 저장과 공유도 더 안전해졌어요.","source":"team","issue":"#1652·#1663"}];
test('4.1.16 확정 문구 여덟 줄과 출처·이슈를 한 글자도 바꾸지 않는다',()=>{
 const entry=releases.find(e=>e.version==='4.1.16');
 assert.ok(entry,'4.1.16 판이 있다');
 assert.equal(entry.date,'2026.11.29');
 assert.deepEqual(entry.items.map(({ textEn, ...item }) => item), expected);
 assert.ok(entry.items.every(item => typeof item.textEn === 'string' && item.textEn.trim() && !/[\uAC00-\uD7A3]/.test(item.textEn) && !item.textEn.includes('\n')), '영어 문구가 항목마다 있다');
 assert.equal(releases.find(e=>e.version==='4.1.15')?.version,'4.1.15');
 assert.equal(new Set(releases.map(e=>e.version)).size,releases.length);
});
test('4.1.15까지 본 사람에게 새 소식 점이 다시 뜨고 최신 판을 보면 사라진다',()=>{
 const m=new Map(),storage={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v))};
 markSeen(storage,'4.1.15');
 assert.equal(compareVersions(latestEntry(releases).version,readSeen(storage)),1);
 const html=renderUpdates(releases,'4.1.16');
 assert.ok(html.includes('data-updates-version="4.1.16"'));
 assert.match(html,/data-active="true"/);
 assert.ok(html.includes('러브트리 4.1.16'));
 markSeen(storage,latestEntry(releases).version);
 assert.equal(compareVersions(latestEntry(releases).version,readSeen(storage)),0);
});
