// #3000 묶음 E: 나라 고르기(2판 world.js 의 나라 목록만 옮겼다). 나라는 사용자가 고른 것만 쓰고 어디서도 짐작하지 않는다.
// 나라 이름은 브라우저가 아는 이름(Intl.DisplayNames)으로 쓴다.
export const LANDS = new Map('KR JP TW CN HK MN PH VN TH MY SG ID IN PK BD NP LK KZ UZ SA AE TR IL EG MA NG KE ZA RU UA PL DE NL BE FR ES PT IT GB IE SE NO FI DK AT CH CZ HU RO GR US CA MX GT CU DO CO VE EC PE BO BR PY CL AR UY AU NZ'.split(' ').map(c => [c, c]));
export const landName = code => { try { return new Intl.DisplayNames([document.documentElement.lang || 'ko'], { type: 'region' }).of(code) || code; } catch { return code; } };
// 나라 고르기: 이름 차례. 고르지 않아도 된다.
export const landOptions = (now = '') => '<option value="">' + T('country') + '</option>' + [...LANDS.keys()].map(c => [c, landName(c)]).sort((a, b) => a[1].localeCompare(b[1], document.documentElement.lang || 'ko')).map(([c, n]) => '<option value="' + c + '"' + (c === now ? ' selected' : '') + '>' + n + '</option>').join('');
