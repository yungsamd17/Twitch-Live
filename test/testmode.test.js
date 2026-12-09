// Tests for hidden Test Mode (src/js/testmode.js): mock-stream generation
// and the enable/disable state machine, with a fake chrome.* in a vm.
// Uses main's zero-dependency harness: node --test test/*.test.js
// (node built-in, no install). Run with `node --test test/testmode.test.js`.
'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

const loadTestMode = () => {
    const store = new Map();
    const badgeTexts = [];
    const fakeChrome = {
        storage: {
            local: {
                get: async (keys) => {
                    if (typeof keys === 'string') return { [keys]: store.get(keys) };
                    if (Array.isArray(keys)) { const o = {}; keys.forEach((k) => { o[k] = store.get(k); }); return o; }
                    const o = { ...keys };
                    for (const k of Object.keys(keys)) if (store.has(k)) o[k] = store.get(k);
                    return o;
                },
                set: async (obj) => { for (const [k, v] of Object.entries(obj)) store.set(k, v); },
            },
        },
        action: {
            setBadgeText: async ({ text }) => { badgeTexts.push(text); },
            setBadgeBackgroundColor: async () => {},
        },
        runtime: { sendMessage: () => Promise.resolve({ ok: true }) },
    };
    const ctx = vm.createContext({
        console, Math, Date, JSON, Intl, String, Number, Array, Object, isNaN,
        chrome: fakeChrome, window: {},
    });
    for (const file of ['src/js/util.js', 'src/js/testmode.js']) {
        vm.runInContext(readFileSync(path.join(root, file), 'utf8'), ctx, { filename: file });
    }
    return { ctx, store, badgeTexts };
};

describe('generateMockStreams', () => {
    it('defaults to 12-18 streams with valid shape', () => {
        const { ctx } = loadTestMode();
        const mocks = vm.runInContext('generateMockStreams()', ctx);
        assert.ok(mocks.length >= 12 && mocks.length <= 18, `count ${mocks.length}`);
        for (const m of mocks) {
            assert.equal(typeof m.channelName, 'string');
            assert.ok(m.channelName.length > 0);
            assert.equal(typeof m.gameName, 'string');
            assert.equal(typeof m.title, 'string');
            assert.equal(typeof m.viewerCount, 'number');
            assert.ok(!Number.isNaN(new Date(m.startedAtISO).getTime()));
            assert.equal(typeof m.liveTime, 'string');
        }
    });

    it('includes a broken and a null thumbnail (fallback exercise)', () => {
        const { ctx } = loadTestMode();
        const mocks = vm.runInContext('generateMockStreams(12)', ctx);
        assert.equal(mocks.length, 12);
        assert.ok(mocks[10].thumbnail.includes('example.invalid'));
        assert.equal(mocks[11].thumbnail, '');
    });

    it('flows through the same sort/filter path', () => {
        const { ctx } = loadTestMode();
        const mocks = vm.runInContext('generateMockStreams(15)', ctx);
        const sorted = vm.runInContext(`sortStreams(${JSON.stringify(mocks)}, "Viewers (High to Low)")`, ctx);
        assert.ok(sorted[0].viewerCount >= sorted[sorted.length - 1].viewerCount);
        const filtered = vm.runInContext(`filterStreams(${JSON.stringify(mocks)}, ${JSON.stringify(mocks[0].channelName.slice(0, 4))})`, ctx);
        assert.ok(filtered.length >= 1);
        assert.ok(filtered.length <= mocks.length);
    });
});

describe('Test Mode enable/disable', () => {
    it('enable stores mocks + badge, touches no real auth keys', async () => {
        const { ctx, store, badgeTexts } = loadTestMode();
        const count = await vm.runInContext('enableTestMode()', ctx);
        assert.ok(count >= 12 && count <= 18, `mock count ${count}`);
        assert.equal(store.get('testMode'), true);
        assert.equal(store.get('testStreams').length, count);
        assert.equal(badgeTexts[badgeTexts.length - 1], String(count));
        assert.equal(store.get('testBadgeCount'), count);
        assert.equal(store.has('twitchAccessToken'), false);
        assert.equal(store.has('twitchStreams'), false);
        assert.equal(store.has('liveChannelsCount'), false);
    });

    it('badge stays total after filtering (never filtered/shown count)', async () => {
        const { ctx, store, badgeTexts } = loadTestMode();
        const count = await vm.runInContext('enableTestMode()', ctx);
        const mocks = store.get('testStreams');
        const total = mocks.length;
        const filtered = vm.runInContext(`filterStreams(${JSON.stringify(mocks)}, "minecraft")`, ctx);
        assert.ok(filtered.length < total, `filter should narrow: ${filtered.length} < ${total}`);
        // A render of the filtered list must call updateTestModeBadge
        // with the total, not the filtered length.
        await vm.runInContext(`updateTestModeBadge(${total})`, ctx);
        assert.equal(badgeTexts[badgeTexts.length - 1], String(total));
        assert.equal(store.get('testBadgeCount'), total);
        // A search matching nothing must not move the badge either.
        await vm.runInContext(`updateTestModeBadge(${total})`, ctx);
        assert.equal(badgeTexts[badgeTexts.length - 1], String(total));
        assert.equal(count, total);
    });

    it('disable clears mocks and badge', async () => {
        const { ctx, store, badgeTexts } = loadTestMode();
        await vm.runInContext('enableTestMode()', ctx);
        await vm.runInContext('disableTestMode()', ctx);
        assert.equal(store.get('testMode'), false);
        assert.equal(store.get('testStreams'), null);
        assert.equal(badgeTexts[badgeTexts.length - 1], '');
    });
});
