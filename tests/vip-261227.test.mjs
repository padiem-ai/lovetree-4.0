import test from 'node:test';
import assert from 'node:assert/strict';
import { videoStart, songSecond, countsInRecord } from '../public/v51/vip/song.js';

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
