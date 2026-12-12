import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLyrics, activeLine } from '../apps/music-player/package/js/lyrics.js';

test('LRC offsets, repeated lines, translations and reverse seeking', () => {
  const lines = parseLyrics('[offset:-250]\n[00:01.25][00:03.25]first\n[00:01.25]译文');
  assert.deepEqual(lines, [{ time: 1, text: 'first\n译文' }, { time: 3, text: 'first' }]);
  assert.equal(activeLine(lines, 3), 1);
  assert.equal(activeLine(lines, 1.5), 0);
  assert.equal(activeLine(lines, 0), -1);
});

test('incomplete timestamps preserve plain text in its original order', () => {
  const lines = parseLyrics({ lines: [{ time: 2, text: 'first' }, { text: 'second' }] });
  assert.deepEqual(lines, parseLyrics('first\nsecond'));
  assert.equal(activeLine(lines, 5), -1);
});
