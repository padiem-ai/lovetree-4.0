// #3180 놀이의 편: 서버가 받는 편 번호의 목록. 여기 없는 이름은 받지 않는다.
// 놀이마다 "편 번호:장면 수". 화면 자료(public/v51/limone/packs-index.mjs)와 같아야 하고, 어긋나면 tests/v5-play-packs-3180.test.mjs 가 잡는다.
const LIST = {
  laugh: 'laugh-bts:8 laugh-skz:8 laugh-atz:8 laugh-riize:8 laugh-cortis:6 laugh-svt:8 laugh-aespa:6 laugh-ive:8 ' +
    'laugh-rsc:8 laugh-h2h:6 laugh-illit:8 laugh-twice:8 laugh-nmixx:6 laugh-bp:8 laugh-rm:6 laugh-jin:8 ' +
    'laugh-suga:8 laugh-jhope:8 laugh-jimin:8 laugh-v:8 laugh-jk:8 laugh-men:46 laugh-women:58',
  cup: 'cup-bts:16 cup-skz:16 cup-atz:16 cup-riize:16 cup-cortis:16 cup-svt:16 cup-aespa:16 cup-ive:16 ' +
    'cup-rsc:16 cup-h2h:16 cup-illit:16 cup-twice:16 cup-nmixx:16 cup-bp:12 cup-rm:9 cup-jin:12 ' +
    'cup-suga:11 cup-jhope:10 cup-jimin:11 cup-v:11 cup-jk:11 cup-men:28 cup-women:32 cup-handsome:16 ' +
    'cup-pretty:8',
  v: 'v-bts:12 v-skz:10 v-atz:12 v-riize:9 v-cortis:6 v-svt:10 v-aespa:11 v-ive:10 ' +
    'v-rsc:6 v-h2h:8 v-illit:7 v-twice:9 v-nmixx:8 v-bp:8 v-men:24 v-women:32 ' +
    'scene-bts:13 scene-skz:10 scene-atz:12 scene-riize:9 scene-cortis:6 scene-svt:10 scene-aespa:11 scene-ive:10 ' +
    'scene-rsc:6 scene-h2h:8 scene-illit:7 scene-twice:9 scene-nmixx:8 scene-bp:8 scene-men:24 scene-women:32',
  past: 'past-bts:6 past-skz:6 past-atz:6 past-riize:6 past-svt:6 past-aespa:6 past-ive:6 past-twice:6 ' +
    'past-nmixx:6 past-bp:6',
  stop: 'stop-bts:1 stop-skz:1 stop-atz:1 stop-riize:1 stop-cortis:1 stop-aespa:1 stop-ive:1 stop-rsc:1 ' +
    'stop-h2h:1 stop-svt:1 stop-illit:1 stop-twice:1 stop-nmixx:1 stop-v:1 stop-jimin:1 stop-jk:1 ' +
    'stop-jin:1 stop-rm:1 stop-suga:1 stop-jhope:1',
  yeo: 'yeo-bts:5 yeo-skz:5 yeo-atz:5 yeo-riize:5 yeo-cortis:5 yeo-svt:5 yeo-aespa:5 yeo-ive:5 ' +
    'yeo-rsc:5 yeo-h2h:5 yeo-illit:5 yeo-twice:5 yeo-nmixx:5 yeo-bp:5 yeo-rm:5 yeo-jin:5 ' +
    'yeo-suga:5 yeo-jhope:5 yeo-jimin:5 yeo-v:5 yeo-jk:5',
  binge: 'binge-bts:7 binge-skz:7 binge-atz:6 binge-riize:6 binge-cortis:5 binge-svt:7 binge-aespa:5 binge-ive:6 ' +
    'binge-rsc:6 binge-h2h:5 binge-illit:5 binge-twice:6 binge-nmixx:7 binge-bp:5',
  first: 'first-bts:1 first-skz:1 first-atz:1 first-riize:1 first-cortis:1 first-aespa:1 first-ive:1 first-rsc:1 ' +
    'first-h2h:1 first-svt:1 first-bp:1 first-illit:1 first-twice:1 first-nmixx:1 first-v:1 first-jimin:1 ' +
    'first-jk:1 first-jin:1 first-rm:1 first-suga:1 first-jhope:1'
};
// 11판에서 더한 편(#3376)
const MORE = {
  cup: 'cup-old:16 cup-trot:8 cup-kdrama:16 cup-pov:16 cup-ball:8 cup-pet:10 cup-live:8 cup-film:8 ' +
    'cup-now:16 cup-movie:16 cup-sport:13 cup-g01:16 cup-g02:9 cup-g03:16 cup-g04:16 cup-g05:15 ' +
    'cup-g07:8 cup-g08:16 cup-g09:15 cup-g11:13 cup-g12:14 cup-g13:9 cup-g14:13 cup-g15:16 ' +
    'cup-g16:12 cup-g17:8 cup-g18:10 cup-g19:14 cup-g20:16 cup-g21:16 cup-g22:16 cup-g23:13 ' +
    'cup-g24:16 cup-g25:13 cup-g26:16 cup-g27:12 cup-g28:12 cup-g29:16 cup-g30:10 cup-g31:16 ' +
    'cup-g32:16 cup-g33:16 cup-g34:12 cup-g35:14 cup-g36:15 cup-g37:12 cup-g38:12 cup-g39:11 ' +
    'cup-g40:16 cup-g41:16 cup-g42:14 cup-g43:16 cup-g44:8 cup-g45:12 cup-g46:16 cup-g47:11 ' +
    'cup-g48:11 cup-g49:14 cup-g50:9 cup-g51:16 cup-g52:14 cup-g53:13 cup-g54:9 cup-g57:13 ' +
    'cup-g58:16 cup-g59:12 cup-g60:12 cup-g62:14 cup-g63:10 cup-g64:16 cup-g66:13 cup-g67:9 ' +
    'cup-g69:15 cup-rkm1:15 cup-rkm2:16 cup-rkf1:9 cup-rkf2:16',
  v: 'who-old:18 v-old:24 scene-kdrama:15 who-pov:16 who-2002:4 scene-film:8 scene-now:16 scene-movie:16 ' +
    'song-men:40 song-women:40 song-solo:40 song-trot:24 song-hybe:35 song-sm:35 song-jyp:20',
  past: 'past-old:6',
  binge: 'binge-old:7 binge-idol2:5 binge-trot:7 binge-kdrama:6 binge-pov:7 binge-cook:5 binge-live:7 binge-talk:5 ' +
    'binge-god:5 binge-sport:6 binge-nfl:5 binge-g01:7 binge-g02:7 binge-g03:7 binge-g04:7 binge-g05:7 ' +
    'binge-g06:7 binge-g07:7 binge-g08:7 binge-g09:7 binge-g10:6 binge-g11:7 binge-g12:7 binge-g13:7 ' +
    'binge-g14:7 binge-g15:7 binge-g16:7 binge-g17:7 binge-g18:7 binge-g19:7 binge-g20:7 binge-g21:7 ' +
    'binge-g22:7 binge-g23:7 binge-g24:7 binge-g25:7 binge-g26:7 binge-g27:7 binge-g28:7 binge-g29:7 ' +
    'binge-g30:7 binge-g31:7 binge-g32:7 binge-g33:7 binge-g34:7 binge-g35:7 binge-g36:7 binge-g37:7 ' +
    'binge-g38:7 binge-g39:7 binge-g40:7 binge-g41:7 binge-g42:7 binge-g43:7 binge-g44:7 binge-g45:7 ' +
    'binge-g46:7 binge-g47:7 binge-g48:7 binge-g49:7 binge-g50:7 binge-g51:7 binge-g52:7 binge-g53:7 ' +
    'binge-g54:7 binge-g55:6 binge-g56:6 binge-g57:7 binge-g58:7 binge-g59:7 binge-g60:7 binge-g61:7 ' +
    'binge-g62:7 binge-g63:7 binge-g64:7 binge-g65:7 binge-g66:7 binge-g67:7 binge-g68:6 binge-g69:7 ' +
    'binge-rkm1:10 binge-rkm2:10 binge-rkf1:9 binge-rkf2:10 binge-rkb:5',
  yeo: 'yeo-wooseok:5 yeo-son:5',
  first: 'first-wooseok:1',
  laugh: 'laugh-pet:8'
};
// 그룹별 편(#3376). tools/make-packs-fan51.mjs 가 아래 두 줄 사이를 만든다.
// FAN 시작
const FAN = {
  stop: 'stop-bp:1 stop-g21:1 stop-g20:1 stop-g01:1 stop-g37:1 stop-g25:1 stop-g26:1 stop-g27:1 ' +
    'stop-g28:1 stop-g03:1 stop-h01:1 stop-g29:1 stop-h02:1 stop-h03:1 stop-g04:1 stop-g08:1 ' +
    'stop-g22:1 stop-g23:1 stop-g36:1 stop-g31:1 stop-g32:1 stop-h04:1 stop-h05:1 stop-h06:1 ' +
    'stop-h07:1 stop-h08:1 stop-h09:1 stop-h10:1 stop-h11:1 stop-h12:1 stop-h13:1 stop-h14:1 ' +
    'stop-h15:1 stop-h16:1 stop-h17:1 stop-g15:1 stop-h18:1 stop-g17:1 stop-g18:1 stop-g40:1 ' +
    'stop-g44:1 stop-g02:1 stop-g05:1 stop-g06:1 stop-g07:1 stop-g09:1 stop-g10:1 stop-g11:1 ' +
    'stop-g12:1 stop-g13:1 stop-g14:1 stop-g16:1 stop-g39:1 stop-g24:1 stop-g30:1 stop-g33:1 ' +
    'stop-g34:1 stop-g35:1 stop-g38:1 stop-g65:1 stop-g41:1 stop-h19:1 stop-h20:1 stop-h21:1 ' +
    'stop-h22:1 stop-h23:1 stop-h24:1 stop-h25:1 stop-h26:1 stop-h27:1 stop-h28:1 stop-h29:1 ' +
    'stop-h30:1 stop-h31:1 stop-h32:1 stop-h33:1 stop-h34:1 stop-h35:1 stop-h36:1 stop-h37:1 ' +
    'stop-h38:1 stop-h39:1 stop-h40:1 stop-h41:1 stop-h42:1 stop-h43:1 stop-h44:1 stop-h46:1 ' +
    'stop-h47:1',
  first: 'first-g21:1 first-g20:1 first-g01:1 first-g37:1 first-g25:1 first-g26:1 first-g27:1 first-g28:1 ' +
    'first-g03:1 first-h01:1 first-g29:1 first-h02:1 first-h03:1 first-g04:1 first-g08:1 first-g22:1 ' +
    'first-g23:1 first-g36:1 first-g31:1 first-g32:1 first-h04:1 first-h05:1 first-h06:1 first-h07:1 ' +
    'first-h08:1 first-h09:1 first-h10:1 first-h11:1 first-h12:1 first-h13:1 first-h14:1 first-h15:1 ' +
    'first-h16:1 first-h17:1 first-g15:1 first-h18:1 first-g17:1 first-g18:1 first-g40:1 first-g44:1 ' +
    'first-g02:1 first-g05:1 first-g06:1 first-g07:1 first-g09:1 first-g10:1 first-g11:1 first-g12:1 ' +
    'first-g13:1 first-g14:1 first-g16:1 first-g39:1 first-g24:1 first-g30:1 first-g33:1 first-g34:1 ' +
    'first-g35:1 first-g38:1 first-g65:1 first-g41:1 first-h19:1 first-h20:1 first-h21:1 first-h22:1 ' +
    'first-h23:1 first-h24:1 first-h25:1 first-h26:1 first-h27:1 first-h28:1 first-h29:1 first-h30:1 ' +
    'first-h31:1 first-h32:1 first-h33:1 first-h34:1 first-h35:1 first-h36:1 first-h37:1 first-h38:1 ' +
    'first-h39:1 first-h40:1 first-h41:1 first-h42:1 first-h43:1 first-h44:1 first-h46:1 first-h47:1',
  v: 'v-g21:9 v-g20:10 v-g01:6 v-g37:8 v-g25:6 v-g26:10 v-g27:5 v-g28:10 ' +
    'v-g03:6 v-h01:4 v-g29:9 v-h02:10 v-h03:5 v-g04:4 v-g22:9 v-g23:7 ' +
    'v-g36:6 v-g31:4 v-g32:4 v-h04:8 v-h08:4 v-h14:8 v-h17:4 v-h18:4 ' +
    'v-g16:4 v-g39:4 v-h27:4 v-h45:4',
  past: 'past-g21:6 past-g20:6 past-g37:5 past-g25:6 past-g26:6 past-g28:6 past-g03:6 past-h01:4 ' +
    'past-g29:6 past-h02:6 past-g04:4 past-g22:4 past-g23:4 past-g32:4 past-h04:4 past-h14:6 ' +
    'past-g16:4',
  laugh: 'laugh-g21:8 laugh-g20:8 laugh-g01:8 laugh-g37:8 laugh-g25:8 laugh-g26:8 laugh-g27:8 laugh-g28:7 ' +
    'laugh-g03:8 laugh-h01:8 laugh-h02:5 laugh-h03:8 laugh-g04:7 laugh-g08:7 laugh-g22:8 laugh-g23:8 ' +
    'laugh-g36:8 laugh-g31:8 laugh-g32:8 laugh-h04:6 laugh-h05:8 laugh-h06:7 laugh-h07:6 laugh-h08:7 ' +
    'laugh-h09:8 laugh-h10:8 laugh-h11:8 laugh-h12:8 laugh-h13:6 laugh-h15:8 laugh-h16:8 laugh-h17:8 ' +
    'laugh-g15:8 laugh-h18:8 laugh-g17:8 laugh-g18:8 laugh-g40:8 laugh-g44:7 laugh-g02:8 laugh-g05:8 ' +
    'laugh-g06:8 laugh-g07:8 laugh-g09:8 laugh-g10:8 laugh-g11:8 laugh-g12:8 laugh-g13:8 laugh-g14:8 ' +
    'laugh-g16:8 laugh-g39:8 laugh-g24:8 laugh-g30:8 laugh-g33:8 laugh-g34:8 laugh-g35:8 laugh-g38:8 ' +
    'laugh-g65:8 laugh-g41:8 laugh-h19:8 laugh-h20:8 laugh-h21:8 laugh-h22:8 laugh-h23:8 laugh-h24:8 ' +
    'laugh-h25:8 laugh-h26:8 laugh-h27:8 laugh-h28:8 laugh-h29:8 laugh-h30:8 laugh-h31:8 laugh-h32:8 ' +
    'laugh-h33:8 laugh-h34:7 laugh-h35:8 laugh-h36:8 laugh-h37:8 laugh-h38:7 laugh-h39:8 laugh-h40:8 ' +
    'laugh-h41:8 laugh-h42:8 laugh-h43:6 laugh-h44:8',
  yeo: 'yeo-g21:5 yeo-g20:5 yeo-g01:5 yeo-g37:5 yeo-g25:5 yeo-g26:5 yeo-g27:5 yeo-g28:5 ' +
    'yeo-g03:5 yeo-h01:5 yeo-g29:5 yeo-h02:5 yeo-h03:5 yeo-g04:5 yeo-g08:5 yeo-g22:5 ' +
    'yeo-g23:5 yeo-g36:5 yeo-g31:5 yeo-g32:5 yeo-h04:5 yeo-h05:5 yeo-h06:5 yeo-h07:5 ' +
    'yeo-h08:5 yeo-h11:5 yeo-h12:5 yeo-h16:5 yeo-h17:5 yeo-h18:5 yeo-g07:5 yeo-g09:5 ' +
    'yeo-g10:5 yeo-g11:5 yeo-g12:5 yeo-g16:5 yeo-g39:5 yeo-g24:5 yeo-g30:5 yeo-g33:5 ' +
    'yeo-g38:5 yeo-g41:5 yeo-h20:5 yeo-h23:5 yeo-h24:5 yeo-h25:5 yeo-h27:5 yeo-h28:5 ' +
    'yeo-h32:5 yeo-h33:5 yeo-h37:5 yeo-h38:5 yeo-h43:5',
  cup: 'cup-h01:4 cup-h02:8 cup-h03:4 cup-h04:8 cup-h08:4 cup-h14:8 cup-h17:4 cup-h18:4 ' +
    'cup-h27:4',
  binge: 'binge-h02:7 binge-h03:5 binge-h04:7 binge-h14:7'
};
// FAN 끝
export const V5_PLAY_PACKS = Object.freeze(Object.fromEntries([LIST, MORE, FAN].flatMap((set) => Object.entries(set)).flatMap(([game, list]) => list.split(' ').map((item) => {
  const [id, rows] = item.split(':');
  return [id, Object.freeze({ game, rows: Number(rows) })];
}))));
export const packOf = (id) => (typeof id === 'string' && Object.hasOwn(V5_PLAY_PACKS, id) ? V5_PLAY_PACKS[id] : null);
