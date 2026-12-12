// #2521 앞부분: 트리 점검 규칙 검사 — 태그 없는 순간, 같은 노래가 다른 가지에 흩어진 곳,
// 너무 긴 가지, 같은 영상·같은 구간을 두 번 담은 순간, 다 괜찮은 트리.
import test from 'node:test';
import assert from 'node:assert/strict';
import {checkTreeMoments, BRANCH_LIMIT} from '../public/v41/assist/tree-check.mjs';

const at = (min) => '2026-01-01T00:' + String(min).padStart(2, '0') + ':00.000Z';
const moment = (id, parentId, extra = {}) => ({
  id, parentId, title: '순간 ' + id, date: '2026-01-01', createdAt: at(0),
  url: '', keywords: [], ...extra
});
const video = (id) => 'https://www.youtube.com/watch?v=' + id;

test('#2521 점검 1번: 태그 없는 순간을 센다', () => {
  const tree = {id: 't1', moments: [
    moment('root', null, {keywords: ['가수:에이']}),
    moment('a', 'root'),
    moment('b', 'root', {keywords: ['무대:첫 소절']}),
    moment('c', 'root')
  ]};
  const findings = checkTreeMoments(tree);
  const untagged = findings.find((f) => f.kind === 'untagged');
  assert.ok(untagged, '태그 없음 카드가 있다');
  assert.deepEqual([...untagged.momentIds].sort(), ['a', 'c']);
  assert.equal(untagged.count, 2);
});

test('#2521 점검 2번: 같은 노래 자동 태그 순간이 다른 가지에 있으면 흩어진 곳으로 짚는다', () => {
  const songTags = {
    vidA0000001: [{key: 'song:h0123456789', type: 'song', label: 'Spring Day'}],
    vidB0000002: [{key: 'song:h0123456789', type: 'song', label: 'Spring Day'}],
    vidC0000003: [{key: 'song:h0123456789', type: 'song', label: 'Spring Day'}]
  };
  const autoTagsFor = (videoId) => songTags[videoId] || null;
  const tree = {id: 't1', moments: [
    moment('root', null, {keywords: ['가수:에이']}),
    moment('br1', 'root', {url: video('vidA0000001'), mediaMetadata: {title: 'Spring Day official MV'}, keywords: ['노래:봄날']}),
    moment('br1sub', 'br1', {url: video('vidC0000003'), mediaMetadata: {title: 'Spring Day live stage'}, keywords: ['노래:봄날']}),
    moment('br2', 'root', {url: video('vidB0000002'), mediaMetadata: {title: 'Spring Day music video'}, keywords: ['노래:봄날']})
  ]};
  const findings = checkTreeMoments(tree, {autoTagsFor});
  const scattered = findings.filter((f) => f.kind === 'scattered');
  assert.equal(scattered.length, 1, '흩어진 노래 카드 하나: ' + JSON.stringify(findings));
  assert.deepEqual([...scattered[0].momentIds].sort(), ['br1', 'br1sub', 'br2']);
  assert.deepEqual([...scattered[0].branchMomentIds].sort(), ['br1', 'br2']);
  assert.equal(scattered[0].songLabel, 'Spring Day');
  assert.equal(scattered[0].count, 3);
});

test('#2521 점검 2번 보완: 같은 가지 안에만 있으면 흩어진 것으로 보지 않는다', () => {
  const autoTagsFor = () => [{key: 'song:h0123456789', type: 'song', label: 'Spring Day'}];
  const tree = {id: 't1', moments: [
    moment('root', null, {keywords: ['가수:에이']}),
    moment('only', 'root', {url: video('vidA0000001'), mediaMetadata: {title: 'Spring Day MV'}, keywords: ['노래:봄날']}),
    moment('onlysub', 'only', {url: video('vidB0000002'), mediaMetadata: {title: 'Spring Day live'}, keywords: ['노래:봄날']})
  ]};
  const findings = checkTreeMoments(tree, {autoTagsFor});
  assert.equal(findings.some((f) => f.kind === 'scattered'), false, '한 가지 안이라 카드 없음');
});

test('#2521 점검 3번: 기준을 넘는 긴 가지를 짚는다', () => {
  const chain = [moment('root', null, {keywords: ['가수:에이']})];
  let parent = 'root';
  for (let i = 0; i < BRANCH_LIMIT + 2; i++) {
    chain.push(moment('long' + i, parent, {keywords: ['노래:x']}));
    parent = 'long' + i;
  }
  chain.push(moment('short', 'root', {keywords: ['노래:y']}));
  const findings = checkTreeMoments({id: 't1', moments: chain});
  const long = findings.filter((f) => f.kind === 'longBranch');
  assert.equal(long.length, 1, '긴 가지 카드 하나: ' + JSON.stringify(findings));
  assert.equal(long[0].branchMomentId, 'long0');
  assert.equal(long[0].count, BRANCH_LIMIT + 2);
});

test('#2521 점검 4번: 같은 영상에 시작 시간이 ±3초 안인 순간을 두 번 담은 것으로 짚는다', () => {
  const tree = {id: 't1', moments: [
    moment('root', null, {keywords: ['가수:에이']}),
    moment('dup1', 'root', {url: video('vidA0000001'), startSeconds: 30, endSeconds: 40, keywords: ['노래:x']}),
    moment('dup2', 'root', {url: video('vidA0000001'), startSeconds: 32, endSeconds: 44, keywords: ['노래:x']}),
    moment('far', 'root', {url: video('vidA0000001'), startSeconds: 90, endSeconds: 100, keywords: ['노래:x']}),
    moment('other', 'root', {url: video('vidB0000002'), startSeconds: 31, endSeconds: 41, keywords: ['노래:y']})
  ]};
  const findings = checkTreeMoments(tree);
  const dups = findings.filter((f) => f.kind === 'duplicate');
  assert.equal(dups.length, 1, '중복 카드 하나: ' + JSON.stringify(findings));
  assert.deepEqual([...dups[0].momentIds].sort(), ['dup1', 'dup2']);
  assert.equal(dups[0].videoId, 'vidA0000001');
});

test('#2521 점검 5번: 다 괜찮으면 빈 결과(정리가 잘 되어 있어요)다', () => {
  const tree = {id: 't1', moments: [
    moment('root', null, {keywords: ['가수:에이']}),
    moment('a', 'root', {url: video('vidA0000001'), startSeconds: 10, keywords: ['노래:x']}),
    moment('b', 'root', {url: video('vidB0000002'), startSeconds: 20, keywords: ['노래:y']})
  ]};
  assert.deepEqual(checkTreeMoments(tree), []);
  assert.deepEqual(checkTreeMoments({id: 't1', moments: []}), []);
  assert.deepEqual(checkTreeMoments(null), []);
});

test('#2521 점검: 순간 500개 트리에서도 계산이 빠르다', () => {
  const moments = [moment('root', null, {keywords: ['가수:에이']})];
  let parent = 'root';
  for (let i = 0; i < 499; i++) {
    moments.push(moment('m' + i, parent, {
      url: video('vid' + String(i % 50).padStart(7, '0')),
      startSeconds: i * 7 % 600,
      endSeconds: (i * 7 % 600) + 5,
      keywords: i % 5 === 0 ? [] : ['노래:x']
    }));
    parent = 'm' + i;
  }
  const started = Date.now();
  const findings = checkTreeMoments({id: 't1', moments});
  const elapsed = Date.now() - started;
  assert.ok(findings.length > 0, '긴 가지·태그 없음이 잡힌다');
  assert.ok(elapsed < 200, '500개 계산이 200ms 안이다: ' + elapsed + 'ms');
});
