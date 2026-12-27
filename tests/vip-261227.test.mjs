import test from 'node:test';
import assert from 'node:assert/strict';
import { videoStart, songSecond, countsInRecord } from '../public/v51/vip/song.js';
import { vipLabel, vipLead, VIP_PATH } from '../public/v51/vip/enter.js';

test('같은 노래 초에서 다음 영상의 시작을 정한다', () => {
  assert.equal(videoStart(12.5, -3.2), 9.3);
  assert.equal(videoStart(1, -5), 0);
  assert.equal(songSecond(9.3, -3.2), 12.5);
  assert.equal(songSecond(4, 9), 0);
});

test('알아서 바꾼 자리는 기록에 세지 않는다', () => {
  assert.equal(countsInRecord(true), false);
  assert.equal(countsInRecord(false), true);
});

test('메뉴의 다가가기는 여섯 말이고 이름 있는 주소로 연다', () => {
  const langs = ['ko', 'en', 'ja', 'es', 'pt', 'th'];
  for (const lang of langs) {
    assert.ok(vipLabel(lang).length > 1, lang);
    assert.ok(vipLead(lang).length > 1, lang);
  }
  assert.equal(VIP_PATH, '/v51/vip/?list=1');
  assert.equal(new Set(langs.map(vipLabel)).size, langs.length);
});
