// Hidden Test Mode (developer-only, shipped in store builds).
//
// Trigger: tap the Settings title in the modal 5 times within 3 seconds
// (wired up in settings.js). While on, the popup renders generated mock
// streams through the SAME render/search/sort path as real streams, the
// badge always shows the TOTAL number of live mock streams (search /
// filter / sort never change it — like the real badge, which always shows
// all live follows), and no Twitch API calls are made. Real auth token /
// cached streams are never touched.
// See AGENTS.md ("Test Mode") for the full description.
//
// This file is intentionally NOT debug-only: it must survive
// build/strip-debug.py. Only the pure mock generator is unit-tested;
// the chrome.* helpers below are runtime-only (guarded).

const TEST_MODE_GAMES = [
  "Just Chatting", "League of Legends", "Minecraft", "Valorant",
  "Elden Ring", "Stardew Valley", "Counter-Strike 2", "Fortnite",
  "World of Warcraft", "Grand Theft Auto V", "Apex Legends",
  "Baldur's Gate 3", "Overwatch 2", "Rocket League",
  "Dead by Daylight", "Kingdom Hearts - Final Mix", "Hades II",
  "The Legend of Zelda: Tears of the Kingdom",
];

const TEST_MODE_CHANNELS = [
  "pixelforge", "cozycatplays", "nordic_ninja", "lunarloop",
  "brunchclub", "quietstormtv", "mapleandmoss", "glitchgarden",
  "slowburnsam", "feralfox", "tinytalia", "wildebeest",
  "paperplanes", "midnightmiso", "couchpotatoe", "runeandrye",
  "velvetvandal", "oatmilk", "dustydruid", "neonnettle",
];

const TEST_MODE_TITLES = [
  "cozy grind + chatting with chat ☕",
  "RANKED GRIND - road to diamond",
  "building a castle until chat says stop",
  "chill vibes only, come say hi",
  "speedrun attempts (pb soon?)",
  "first playthrough - no spoilers please!",
  "late night ranked with viewers",
  "100 days hardcore, day 47",
  "tournament day!! wish me luck",
  "just hanging out + answering questions",
  "new update is WILD, let's try it",
  "viewer games - join the lobby!",
];

// Generate 12-18 random mock streams in the same normalized shape as
// real cached streams (see normalizeStream in util.js), so they flow
// through the identical render/search/sort/context-menu code.
// One stream gets a broken thumbnail URL (exercises the icon fallback)
// and one gets a null thumbnail (exercises the null-guard).
const generateMockStreams = (count) => {
  const total = count || 12 + Math.floor(Math.random() * 7); // 12-18
  const now = Date.now();
  const channels = [...TEST_MODE_CHANNELS].sort(() => Math.random() - 0.5);
  const streams = [];
  for (let i = 0; i < total; i++) {
    const channel = channels[i % channels.length];
    const game = TEST_MODE_GAMES[Math.floor(Math.random() * TEST_MODE_GAMES.length)];
    const title = TEST_MODE_TITLES[Math.floor(Math.random() * TEST_MODE_TITLES.length)];
    const startedAt = new Date(now - Math.floor(Math.random() * 8 * 3600000) - 60000).toISOString();
    let thumbnail = `https://picsum.photos/seed/twitchlive${i}/${"{width}"}/${"{height}"}`;
    if (i === total - 2) thumbnail = "https://example.invalid/twitchlive-broken/{width}/{height}";
    if (i === total - 1) thumbnail = null;
    streams.push({
      gameName: game,
      thumbnail: thumbnail,
      title: title,
      channelName: channel,
      viewerCount: Math.floor(Math.random() * 85000) + 3,
      liveTime: "",
      startedAt: startedAt,
      startedAtDisplay: "",
      startedAtISO: startedAt,
    });
  }
  // Normalize so liveTime / startedAtDisplay are filled like real data.
  return streams.map((s) => (typeof normalizeStream === "function" ? normalizeStream(s) : s));
};

// --- Runtime helpers (chrome.* only, never called at load time) ---

const isTestModeEnabled = async () => {
  try {
    const res = await chrome.storage.local.get({ testMode: false });
    return !!res.testMode;
  } catch (e) {
    return false;
  }
};

// Badge in Test Mode always shows the TOTAL number of live mock streams,
// never the filtered/shown count: search, sort and empty/no-results
// renders must not change it. Called with the total (pre-filter) count
// from enableTestMode() and from the popup render path.
const updateTestModeBadge = async (totalCount) => {
  const count = totalCount || 0;
  try {
    await chrome.storage.local.set({ testBadgeCount: count });
    await chrome.action.setBadgeText({ text: count > 0 ? String(count) : "" });
  } catch (e) { /* badge is best-effort */ }
};

// Notify the background worker so it stops/starts real API refreshes and
// restores the real badge on exit. Fire-and-forget: the popup render path
// below does not depend on the reply.
const notifyTestModeChanged = () => {
  try {
    if (chrome.runtime && chrome.runtime.sendMessage) {
      const p = chrome.runtime.sendMessage({ message: "test-mode-changed" });
      if (p && typeof p.catch === "function") p.catch(() => {});
    }
  } catch (e) { /* ignore */ }
};

const enableTestMode = async () => {
  const mockStreams = generateMockStreams();
  await chrome.storage.local.set({
    testMode: true,
    testStreams: mockStreams,
    testBadgeCount: mockStreams.length,
  });
  await updateTestModeBadge(mockStreams.length);
  notifyTestModeChanged();
  if (typeof showToast === "function") showToast("Test mode enabled - showing mock streams");
  if (typeof loadTwitchContent === "function") await loadTwitchContent();
  return mockStreams.length;
};

const disableTestMode = async () => {
  // Real auth token / cached streams were never touched while testing,
  // so exiting just drops the mock data and re-runs the normal load path.
  await chrome.storage.local.set({
    testMode: false,
    testStreams: null,
    testBadgeCount: 0,
  });
  // Restore the real badge immediately from the stored real count
  // (the background also refreshes it on the test-mode-changed message,
  // but don't depend on that round-trip for the visible badge).
  try {
    const res = await chrome.storage.local.get({ liveChannelsCount: 0 });
    const count = res.liveChannelsCount || 0;
    await chrome.action.setBadgeText({ text: count > 0 ? String(count) : "" });
  } catch (e) { /* badge is best-effort */ }
  notifyTestModeChanged();
  if (typeof showToast === "function") showToast("Test mode disabled");
  // Render from cache only: there is no token to refresh with, and the
  // default refresh path waits up to 8s on the background reply, which
  // left the old mock list on screen long after exiting Test Mode.
  if (typeof loadTwitchContent === "function") await loadTwitchContent({ refresh: false });
};

const toggleTestMode = async () => {
  const enabled = await isTestModeEnabled();
  if (enabled) {
    await disableTestMode();
  } else {
    await enableTestMode();
  }
  // Remember when the toggle fired so the debug build's 5-tap diagnostics
  // trigger (debug.js, stripped from store builds) doesn't also open.
  try { window.__twitchLiveTestModeToggleAt = Date.now(); } catch (e) { /* ignore */ }
  return !enabled;
};
