// Pure-helper tests for the helpers extracted into src/js/util.js.
// Uses main's zero-dependency harness: node --test test/*.test.js
// (node built-in, no install). Run with `node --test test/util-helpers.test.js`.
// getTimePassed / getStartedAtTime are covered more thoroughly in
// test/util.test.js; the two checks here pin the relative-time behaviour
// the popup relies on.
'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
    escapeHTML, formatViewerCount, getTimePassed, getStartedAtTime,
    normalizeStream, sortStreams, filterStreams, slugifyCategory,
} = require('../src/js/util.js');

describe('escapeHTML', () => {
    it('escapes &, <, >, " and \'', () => {
        assert.equal(escapeHTML(`<a href="x">&' >`), '&lt;a href=&quot;x&quot;&gt;&amp;&#039; &gt;');
        assert.equal(escapeHTML('plain'), 'plain');
    });

    it('handles non-strings', () => {
        assert.equal(escapeHTML(null), '');
        assert.equal(escapeHTML(undefined), '');
        assert.equal(escapeHTML(123), '');
    });
});

describe('formatViewerCount', () => {
    it('groups thousands and guards null', () => {
        assert.equal(formatViewerCount(1234567), '1,234,567');
        assert.equal(formatViewerCount(42), '42');
        assert.equal(formatViewerCount(null), '0');
        assert.equal(formatViewerCount(undefined), '0');
    });
});

describe('getTimePassed / getStartedAtTime', () => {
    it('formats 1h01m01s', () => {
        assert.equal(getTimePassed(new Date(Date.now() - 3661000).toISOString()), '1:01:01');
    });

    it('getStartedAtTime returns a string with the current year', () => {
        const s = getStartedAtTime(new Date().toISOString());
        assert.equal(typeof s, 'string');
        assert.ok(s.includes(String(new Date().getFullYear())));
    });
});

describe('normalizeStream', () => {
    it('guards null API fields', () => {
        const n = normalizeStream({ game_name: null, thumbnail_url: null, title: null, user_name: null, viewer_count: null, started_at: null });
        assert.equal(n.gameName, '');
        assert.equal(n.thumbnail, '');
        assert.equal(n.title, '');
        assert.equal(n.channelName, '');
        assert.equal(n.viewerCount, 0);
        assert.equal(n.startedAt, null);
        assert.equal(n.liveTime, '');
    });

    it('maps Helix snake_case fields', () => {
        const started = new Date(Date.now() - 60000).toISOString();
        const n = normalizeStream({ game_name: 'Chess', thumbnail_url: 'u/{width}/{height}', title: 'hi', user_name: 'bob', viewer_count: 5, started_at: started });
        assert.equal(n.gameName, 'Chess');
        assert.equal(n.thumbnail, 'u/{width}/{height}');
        assert.equal(n.startedAtISO, started);
    });
});

describe('sortStreams', () => {
    const sample = [
        { channelName: 'zeta', gameName: 'Minecraft', viewerCount: 10, startedAtISO: new Date(Date.now() - 3600000).toISOString() },
        { channelName: 'alpha', gameName: 'Chess', viewerCount: 500, startedAtISO: new Date(Date.now() - 60000).toISOString() },
        { channelName: 'alpha', gameName: 'Chess', viewerCount: 50, startedAtISO: new Date(Date.now() - 7200000).toISOString() },
    ];

    it('sorts Viewers High to Low', () => {
        assert.deepEqual(sortStreams(sample, 'Viewers (High to Low)').map((s) => s.viewerCount), [500, 50, 10]);
    });

    it('sorts Viewers Low to High', () => {
        assert.deepEqual(sortStreams(sample, 'Viewers (Low to High)').map((s) => s.viewerCount), [10, 50, 500]);
    });

    it('sorts Broadcaster with localeCompare (equal = 0, stable)', () => {
        const sorted = sortStreams(sample, 'Broadcaster');
        assert.deepEqual(sorted.map((s) => s.channelName), ['alpha', 'alpha', 'zeta']);
        assert.equal('alpha'.localeCompare('alpha'), 0);
    });

    it('sorts Category', () => {
        assert.deepEqual(sortStreams(sample, 'Category').map((s) => s.gameName), ['Chess', 'Chess', 'Minecraft']);
    });

    it('sorts Recently Started / Longest Running', () => {
        assert.equal(sortStreams(sample, 'Recently Started')[0].viewerCount, 500);
        assert.equal(sortStreams(sample, 'Longest Running')[0].viewerCount, 50);
    });

    it('unknown filter keeps order and does not mutate input', () => {
        const before = sample.map((s) => s.viewerCount);
        assert.deepEqual(sortStreams(sample, 'Nope').map((s) => s.viewerCount), before);
        assert.deepEqual(sample.map((s) => s.viewerCount), before);
    });
});

describe('filterStreams', () => {
    it('matches channel/title/game, case-insensitive, null-safe', () => {
        const rows = [
            { channelName: 'Bob', title: null, gameName: 'Chess' },
            { channelName: 'alice', title: 'CHESS night', gameName: null },
            { channelName: 'carol', title: 'cooking', gameName: 'Just Chatting' },
        ];
        assert.equal(filterStreams(rows, 'chess').length, 2);
        assert.equal(filterStreams(rows, 'BOB').length, 1);
        assert.equal(filterStreams(rows, 'zzz').length, 0);
        assert.equal(filterStreams(rows, '').length, 3);
    });
});

describe('slugifyCategory', () => {
    it('slugifies category names', () => {
        assert.equal(slugifyCategory('Counter-Strike 2'), 'counter-strike-2');
        assert.equal(slugifyCategory('Pokémon'), 'pokemon');
        assert.equal(slugifyCategory('Kingdom Hearts - Final Mix'), 'kingdom-hearts-final-mix');
        assert.equal(slugifyCategory('Just Chatting'), 'just-chatting');
        assert.equal(slugifyCategory(''), '');
    });
});
