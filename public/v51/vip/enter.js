const LABELS = { ko: '다가가기', en: 'Up close', ja: '近づく', es: 'De cerca', pt: 'De perto', th: 'เข้าไปใกล้' };
const LEADS = {
  ko: '멤버를 바꿔도 노래는 이어져요',
  en: 'The song keeps going when you change seats',
  ja: '席を変えても歌はそのまま',
  es: 'La canción sigue al cambiar de asiento',
  pt: 'A música continua quando você troca de lugar',
  th: 'เปลี่ยนที่นั่งแล้วเพลงก็ยังต่อ'
};

export function vipLang() {
  try {
    const q = new URLSearchParams(location.search).get('lang');
    const k = String(q || localStorage.getItem('lt72.lang') || 'ko').slice(0, 2).toLowerCase();
    return LABELS[k] ? k : 'ko';
  } catch { return 'ko'; }
}

export function vipLabel(lang = vipLang()) { return LABELS[lang] || LABELS.ko; }
export function vipLead(lang = vipLang()) { return LEADS[lang] || LEADS.ko; }
export const VIP_PATH = '/v51/vip/?list=1';

export function openVip() {
  try { sessionStorage.setItem('lt72.vipFrom', location.pathname + location.search); } catch { /* 돌아가기 */ }
  location.assign(VIP_PATH);
}
