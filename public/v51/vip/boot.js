import { videoStart, songSecond, countsInRecord } from './song.js';

const WORDS = {
  ko: { title: 'VIP · 가장 가까운 자리', lead: '멤버를 바꿔도 노래는 이어져.', sortNew: '최신순', sortAbc: '가나다순', sortMine: '내가 간 공연', tear: '끊고 들어가기', wallet: '티켓 지갑' },
  en: { title: 'VIP · the closest seat', lead: 'The song keeps going.', sortNew: 'Newest', sortAbc: 'A to Z', sortMine: 'Shows I entered', tear: 'Tear and enter', wallet: 'Ticket wallet' },
  ja: { title: 'VIP · いちばん近い席', lead: '席を変えても歌はそのまま。', sortNew: '新しい順', sortAbc: '名前順', sortMine: '行った公演', tear: '切って入る', wallet: 'チケット入れ' },
  es: { title: 'VIP · el asiento más cerca', lead: 'La canción sigue.', sortNew: 'Recientes', sortAbc: 'Alfabético', sortMine: 'Shows a los que fui', tear: 'Romper y entrar', wallet: 'Billetera' },
  pt: { title: 'VIP · o lugar mais perto', lead: 'A música continua.', sortNew: 'Recentes', sortAbc: 'Alfabético', sortMine: 'Shows que entrei', tear: 'Rasgar e entrar', wallet: 'Carteira' },
  th: { title: 'VIP · ที่นั่งที่ใกล้ที่สุด', lead: 'เปลี่ยนที่นั่งแล้วเพลงก็ยังต่อ', sortNew: 'ใหม่สุด', sortAbc: 'ตามชื่อ', sortMine: 'โชว์ที่เคยเข้า', tear: 'ฉีกแล้วเข้า', wallet: 'กระเป๋าตั๋ว' }
};

function lang() {
  try {
    const q = new URLSearchParams(location.search).get('lang');
    const k = String(q || localStorage.getItem('lt72.lang') || 'ko').slice(0, 2).toLowerCase();
    return WORDS[k] ? k : 'ko';
  } catch { return 'ko'; }
}

window.VW = (key, ko) => (WORDS[lang()] && WORDS[lang()][key]) || ko || WORDS.ko[key] || key;
window.VipSong = { videoStart, songSecond, countsInRecord };

let job = null;
window.VipKeep = {
  soon(fresh) {
    const run = () => import('/v51/keep11.js').then((m) => m.sync(!!fresh)).catch(() => {});
    job = (job || Promise.resolve()).then(run, run);
    return job;
  }
};

const KEYS = ['vip1633.stubs', 'vip1633.moments', 'vip1633.seats'];
addEventListener('lt:left', () => { for (const k of KEYS) try { localStorage.removeItem(k); } catch { /* 이미 없음 */ } });
window.VipKeep.soon(false);

const pack = WORDS[lang()];
document.title = pack.title;
const lead = document.querySelector('.th p');
if (lead && lang() !== 'ko') lead.textContent = pack.lead;

for (const src of ['bridge.js', 'scene.js', 'record.js', 'check.js', 'ticket.js', 'app.js', 'calm9.js']) {
  await new Promise((ok, bad) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => ok();
    s.onerror = () => bad(new Error(src));
    document.body.append(s);
  });
}
