import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { formatDisplayDate, titleView } from '../public/v41/book-usability.mjs';
import { localDateOnly } from '../public/v41/local-date.mjs';
import { cardTags } from '../public/v41/tag-model.mjs';
import { displayMoment, dateStyleFromFrame } from '../public/v41/moment-display.mjs';
import { autoTreeTitle, displayTreeTitle, hasAutoTitleSuffix } from '../public/v41/tree-name.mjs';
import { formatRange as domainRange, parseTimecode as domainTime } from '../public/v41/domain.mjs';
import { formatRange as serverRange, parseTimecode as serverTime } from '../src/moment-range.js';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const record = Object.freeze({
  id: 'm1693', title: '내가 정한 제목', note: '한 순간의 이야기',
  mediaMetadata: { title: '영상에서 온 제목' },
  date: '2026-11-10', emotion: '기쁨', keywords: ['artist:BTS', 'song:Spring Day']
});
const surfaces = [
  ['서재', 'public/v41/views/shelf/shelf.js'],
  ['보드', 'public/v41/views/board/board-card-window.js'],
  ['책', 'public/v41/views/book/book.js'],
  ['첫 화면 상세', 'src/views/orbit.js'],
  ['지도', 'public/v41/views/network/network-detail.js'],
  ['트리', 'public/v41/views/tree/tree.js'],
  ['그래프', 'public/v41/views/graph/graph.js']
];

test('#1693 3 date styles x 3 title settings agree with shelf/board/book conventions', () => {
  for (const dateStyle of ['dot', 'dash', 'long']) {
    for (const titleDisplay of ['both', 'mine', 'video']) {
      const result = displayMoment(record, { dateStyle, titleDisplay });
      const title = titleView(record, titleDisplay);
      assert.equal(result.date, formatDisplayDate(record.date, dateStyle));
      assert.equal(result.title, title.main);
      assert.equal(result.sub, title.sub);
      assert.deepEqual(result.tags, cardTags(record.keywords));
      assert.deepEqual(result.tags.map(t => t.raw), cardTags(record.keywords).map(t => t.raw));
      assert.equal(result.rawDate, record.date);
      assert.equal(record.title, '내가 정한 제목', 'display logic never changes source data');
    }
  }
});

test('#1693 missing date falls back to a device-local day via local-date.js', () => {
  const input = { ...record, date: '', createdAt: '2026-11-10T21:30:00.000Z' };
  assert.equal(displayMoment(input, { dateStyle: 'dash' }).date, formatDisplayDate(localDateOnly(input.createdAt), 'dash'));
});

test('#1693 all seven views are wired to the same title and date policies', () => {
  for (const [surface, path] of surfaces) {
    const source = read(path);
    if (['첫 화면 상세', '지도', '트리', '그래프'].includes(surface)) {
      assert.match(source, /displayMoment/, surface + ' central title/date/tags adapter');
    } else if (surface === '서재') {
      assert.match(source, /titleView\(/, 'shelf titles follow titleView');
      assert.match(source, /bookMeta\(/, 'shelf meta follows its existing model');
    } else if (surface === '보드') {
      for (const dateStyle of ['dot', 'dash', 'long']) {
        for (const titleDisplay of ['both', 'mine', 'video']) {
          const expected = displayMoment(record, { dateStyle, titleDisplay });
          const board = {
            window: {
              parent: { LT41: { prefs: { titleDisplay } } },
              LTTitle: { titleView, formatDisplayDate: value => formatDisplayDate(value, dateStyle) },
            },
          };
          runInNewContext(source, board);
          assert.deepEqual([board.titleMain(record), board.titleSub(record), board.dateText(record.date)],
            [expected.title, expected.sub, expected.date]);
        }
      }
    } else {
      assert.match(source, /__BOOK_USABILITY__\?\.titleView/, 'book titles follow titleView');
      assert.match(read('public/v41/views/book/book-extra.js'), /formatDisplayDate\(m\.date,ltDateStyle\(\)\)/, 'book detail dates follow formatDisplayDate');
    }
  }
  assert.match(read('public/v41/views/track56-network.html'), /moment-display\.mjs/, 'classic map receives module adapter');
});

test('#1693 classic and module tree-name share one implementation', () => {
  const script = read('public/v41/tree-name.js');
  const scope = { window: {} };
  runInNewContext(script, scope);
  for (const text of ['테스트, 나의 이야기', '테스트', '테스트, 나의 이야기 더보기', null]) {
    assert.equal(scope.window.LTTreeName.displayTreeTitle(text), displayTreeTitle(text));
    assert.equal(scope.window.LTTreeName.hasAutoTitleSuffix(text), hasAutoTitleSuffix(text));
  }
  assert.equal(scope.window.LTTreeName.autoTreeTitle('테스트'), autoTreeTitle('테스트'));
  assert.match(read('public/v41/tree-name.mjs'), /import '\.\/tree-name\.js'/);
});

test('#1693 timecode validation and formatting use domain.mjs as the single canonical implementation', () => {
  for (const seconds of ['1:30', '1:02:30', '1m35s', 'bogus']) {
    assert.equal(serverTime(seconds), domainTime(seconds));
  }
  assert.equal(serverRange(42, 68), domainRange(42, 68));
  assert.match(read('src/views/orbit.js'), /from '\.\.\/\.\.\/public\/v41\/domain\.mjs'/, 'screen time formatting uses the canonical public domain');
});

test('#1693 home detail follows a changed iframe date style without rereading storage', () => {
  const state = { style: 'dot' };
  const host = { ownerDocument: { documentElement: { getAttribute: (key) => key === 'data-lt-date-style' ? state.style : null } } };
  const observed = [];
  for (const style of ['dot', 'dash', 'long']) {
    state.style = style;
    const current = dateStyleFromFrame(host, 'dot');
    assert.equal(current, style);
    observed.push(displayMoment(record, { dateStyle: current }).date);
    assert.equal(observed.at(-1), formatDisplayDate(record.date, style));
  }
  assert.equal(new Set(observed).size, 3);
  state.style = 'unsupported';
  assert.equal(dateStyleFromFrame(host, 'dash'), 'dash');
  assert.equal(dateStyleFromFrame(null, 'long'), 'long');
});
