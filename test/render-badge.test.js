// True call-site test for the badge-total rule (B2): renderStreamList
// itself must call updateTestModeBadge with streams.length, not
// filteredStreams.length. The helper test in test/testmode.test.js only
// calls updateTestModeBadge directly, so flipping that one argument in
// main.js would have passed it. This loads main.js in a vm with a fake
// document/chrome and renders a 3-stream list while searching for a term
// matching 1 row. Uses main's zero-dependency harness:
// node --test test/*.test.js (node built-in, no install).
'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

class FakeEl {
    constructor(tag = 'div') {
        this.tagName = String(tag).toUpperCase();
        this.children = [];
        this.attributes = {};
        this.style = {};
        this._class = new Set();
        this.classList = {
            add: (...c) => c.forEach((x) => this._class.add(x)),
            remove: (...c) => c.forEach((x) => this._class.delete(x)),
            contains: (c) => this._class.has(c),
            toggle: (c, f) => {
                if (f === undefined) f = !this._class.has(c);
                if (f) this._class.add(c); else this._class.delete(c);
                return f;
            },
        };
        this.value = '';
        this.checked = false;
        this.textContent = '';
        this.innerHTML = '';
    }
    setAttribute(k, v) {
        this.attributes[k] = String(v);
        if (k === 'class') this._class = new Set(String(v).split(/\s+/).filter(Boolean));
    }
    getAttribute(k) { return this.attributes[k]; }
    appendChild(c) { this.children.push(c); return c; }
    replaceChildren(...cs) { this.children = cs; }
    addEventListener() {}
    remove() {}
    querySelector() { return null; }
    querySelectorAll() { return []; }
    contains() { return false; }
    getBoundingClientRect() { return { width: 0, height: 0 }; }
    closest() { return null; }
}

const loadRender = () => {
    const elementsById = new Map();
    const elFor = (id) => {
        if (!elementsById.has(id)) elementsById.set(id, new FakeEl());
        return elementsById.get(id);
    };
    const renderBadgeTexts = [];
    const renderStore = new Map();
    const fakeChrome = {
        storage: {
            local: {
                get: async (keys) => {
                    if (typeof keys === 'string') return { [keys]: renderStore.get(keys) };
                    if (Array.isArray(keys)) { const o = {}; keys.forEach((k) => { o[k] = renderStore.get(k); }); return o; }
                    const o = { ...keys };
                    for (const k of Object.keys(keys)) if (renderStore.has(k)) o[k] = renderStore.get(k);
                    return o;
                },
                set: async (obj) => { for (const [k, v] of Object.entries(obj)) renderStore.set(k, v); },
            },
            onChanged: { addListener: () => {} },
        },
        action: {
            setBadgeText: async ({ text }) => { renderBadgeTexts.push(text); },
            setBadgeBackgroundColor: async () => {},
        },
        runtime: {
            sendMessage: async () => ({}),
            onMessage: { addListener: () => {} },
        },
        tabs: { create: async () => {} },
        windows: { create: async () => {} },
    };
    const fakeDocument = {
        getElementById: (id) => elFor(id),
        createElement: (tag) => new FakeEl(tag),
        querySelectorAll: () => [],
        querySelector: () => null,
        addEventListener: () => {},
        body: new FakeEl('body'),
    };
    const fakeWindow = {
        addEventListener: () => {},
        setInterval, clearInterval,
        innerWidth: 430, innerHeight: 600,
    };
    const ctx = vm.createContext({
        console, Math, Date, JSON, Intl, String, Number, Array, Object, isNaN,
        setTimeout, clearTimeout, setInterval, clearInterval,
        addEventListener: () => {},
        document: fakeDocument, window: fakeWindow, chrome: fakeChrome,
        navigator: {},
    });
    for (const file of ['src/js/util.js', 'src/js/testmode.js', 'src/js/main.js']) {
        vm.runInContext(readFileSync(path.join(root, file), 'utf8'), ctx, { filename: file });
    }
    return { ctx, elFor, renderBadgeTexts, renderStore };
};

const tick = () => new Promise((r) => setTimeout(r, 10));

describe('renderStreamList badge stays total', () => {
    const started = new Date(Date.now() - 3600000).toISOString();
    const renderStreams = [
        { channelName: 'minecrafter', gameName: 'Minecraft', title: 'building', viewerCount: 10, startedAtISO: started, startedAt: started, startedAtDisplay: started, liveTime: '1:00:00', thumbnail: '' },
        { channelName: 'alpha', gameName: 'Chess', title: 'chess night', viewerCount: 500, startedAtISO: started, startedAt: started, startedAtDisplay: started, liveTime: '1:00:00', thumbnail: '' },
        { channelName: 'beta', gameName: 'Valorant', title: 'ranked', viewerCount: 50, startedAtISO: started, startedAt: started, startedAtDisplay: started, liveTime: '1:00:00', thumbnail: '' },
    ];

    it('badge stays total (3) when search matches 1 of 3 rows', async () => {
        const { ctx, elFor, renderBadgeTexts } = loadRender();
        vm.runInContext('testModeActive = true; filterInput.value = "minecraft";', ctx);
        vm.runInContext(`renderStreamList(${JSON.stringify(renderStreams)}, false, false)`, ctx);
        await tick();
        assert.equal(renderBadgeTexts[renderBadgeTexts.length - 1], '3',
            `badge after filtering to 1 row must be total 3, got ${renderBadgeTexts[renderBadgeTexts.length - 1]}`);
        assert.equal(elFor('content').children.length, 1, 'filtered render shows 1 row');
    });

    it('badge stays total (3) on no-results search', async () => {
        const { ctx, renderBadgeTexts, renderStore } = loadRender();
        vm.runInContext('testModeActive = true; filterInput.value = "zzz";', ctx);
        vm.runInContext(`renderStreamList(${JSON.stringify(renderStreams)}, false, false)`, ctx);
        await tick();
        assert.equal(renderBadgeTexts[renderBadgeTexts.length - 1], '3',
            `badge after no-results search must stay 3, got ${renderBadgeTexts[renderBadgeTexts.length - 1]}`);
        assert.equal(renderStore.get('testBadgeCount'), 3);
    });
});
