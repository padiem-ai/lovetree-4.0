// #3000 묶음 E: 나라 고르기(2판 world.js 의 나라 목록만 옮겼다). 나라는 사용자가 고른 것만 쓰고 어디서도 짐작하지 않는다.
// #3021 5번: 국가·지역 전체 목록(ISO 3166-1 alpha-2 + Intl 이 아는 지역)을 화면 언어의 Intl.DisplayNames 로 보여 주고 검색한다.
// 나라 이름은 사전에 넣지 않고 브라우저가 아는 이름(Intl.DisplayNames)만 쓴다.
const GROUPS = new Set(['EU', 'EZ', 'QO', 'UN', 'XA', 'XB', 'ZZ']);
const cache = { lang: '', list: null, names: null };
const h = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const langNow = () => document.documentElement.lang || 'ko';
function regionNames(lang) {
  try { return new Intl.DisplayNames([lang], { type: 'region', fallback: 'none' }); } catch { return null; }
}
function load() {
  const lang = langNow();
  if (cache.lang === lang && cache.list) return cache;
  const names = regionNames(lang), en = regionNames('en');
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const list = [];
  for (const a of alphabet) for (const b of alphabet) {
    const code = a + b;
    if (GROUPS.has(code)) continue;
    let name = '';
    try { name = names?.of(code) || ''; } catch {}
    let region = '';
    try { region = new Intl.Locale('und-' + code).region; } catch {}
    if (!name || region !== code) continue;
    let enName = '';
    try { enName = en?.of(code) || ''; } catch {}
    list.push({ code: code.toLowerCase(), name, en: enName });
  }
  list.sort((x, y) => x.name.localeCompare(y.name, lang));
  cache.lang = lang; cache.list = list; cache.names = names;
  return cache;
}
// 화면 언어의 나라 이름. 모르는 코드면 코드를 그대로 보여 준다.
export const landName = code => {
  const raw = String(code || '');
  if (!raw) return '';
  const upper = raw.toUpperCase();
  try {
    const names = load().names || regionNames(langNow());
    const name = names?.of(upper);
    if (name) return name;
  } catch {}
  return upper;
};
export function countryList() { return load().list; }
export function searchCountries(query) {
  const q = String(query || '').trim().toLowerCase();
  const list = countryList();
  if (!q) return list;
  return list.filter(c => c.code === q || c.name.toLowerCase().includes(q) || (c.en && c.en.toLowerCase().includes(q)));
}
// 고르기 칸 안의 <option> 들. value 가 없으면 빈칸(고르지 않음)이고, 고른 값은 검색 결과에 없어도 남긴다.
export function paintCountrySelect(select, value = '', query = '') {
  const sel = String(value || '').toLowerCase();
  const matches = searchCountries(query);
  const current = sel && !matches.some(c => c.code === sel) ? countryList().find(c => c.code === sel) : null;
  const rows = current ? [current, ...matches] : matches;
  select.innerHTML = '<option value="">' + h(T('discoverCountryNone')) + '</option>' +
    rows.map(c => '<option value="' + c.code + '"' + (c.code === sel ? ' selected' : '') + '>' + h(c.name) + '</option>').join('');
  select.value = sel && rows.some(c => c.code === sel) ? sel : '';
  return { count: matches.length, query: String(query || '').trim() };
}
export const countryOptionsHtml = (value = '', query = '') => {
  const sel = String(value || '').toLowerCase();
  const matches = searchCountries(query);
  const current = sel && !matches.some(c => c.code === sel) ? countryList().find(c => c.code === sel) : null;
  const rows = current ? [current, ...matches] : matches;
  return '<option value="">' + h(T('discoverCountryNone')) + '</option>' +
    rows.map(c => '<option value="' + c.code + '"' + (c.code === sel ? ' selected' : '') + '>' + h(c.name) + '</option>').join('');
};
// 나라 고르기: 이름 차례. 고르지 않아도 된다.
export const landOptions = (now = '') => countryOptionsHtml(now);
