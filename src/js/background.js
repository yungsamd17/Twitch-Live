importScripts('util.js');

// Set up listeners and alarms
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    // DEBUG-START
    // Diagnostics ping (used by the popup debug report). Answered
    // synchronously so it also works while the worker is waking up.
    if (request.message === "debug-ping") {
        sendResponse({ pong: true, time: new Date().toISOString() });
        return false;
    }
    // DEBUG-END
    (async () => {
        try {
            if (request.message === "fetch-twitch-auth-token") {
                const result = await getTwitchAuth();
                if (result === true && request.popup === true) {
                    await getLiveTwitchStreams();
                    chrome.runtime.sendMessage({ message: "popup-auth-success" }).catch(() => {});
                }
            } else if (request.message === "refresh-twitch-streams") {
                console.log("Refreshing Twitch streams...");
                await getLiveTwitchStreams();
            } else if (request.message === "test-mode-changed") {
                // Test Mode toggled in the popup: when on, stop real API
                // work and show the mock count; when off, resume the
                // normal refresh so the real badge comes back.
                if (await isTestMode()) {
                    await updateBadge();
                } else {
                    await validateTwitchToken();
                    await getLiveTwitchStreams();
                    await updateBadge();
                }
            }
        } finally {
            // Always reply: without this, senders awaiting this message hang
            // forever (blank popup) on browsers that keep the port open.
            try {
                sendResponse({ ok: true });
            } catch (e) { /* port already closed */ }
        }
    })();
    return true;
});

chrome.alarms.create("validateTwitchTokenAlarm", { periodInMinutes: 60 });

let lastUpdate = new Date();

chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === "validateTwitchTokenAlarm") {
        validateTwitchToken();
    } else if (alarm.name === "updateStreamsAlarm") {
        const updateTime = new Date();
        const diff = Math.abs(updateTime - lastUpdate);
        const diffSeconds = diff / 1000;

        console.log(`Stream update alarm at ${updateTime.toTimeString().slice(0,8)} :: difference to previous: ${lastUpdate.toTimeString().slice(0,8)} (${diffSeconds} seconds)`);

        lastUpdate = updateTime;

        updateStreamsPeriodically();
    }
});

const createUpdateStreamsAlarm = async (updateRateMin) => {
    await chrome.alarms.clear("updateStreamsAlarm");
    await chrome.alarms.create("updateStreamsAlarm", { periodInMinutes: updateRateMin });
};

chrome.storage.local.get({ backgroundUpdateRateMin: 5 }, (data) => {
    const value = data.backgroundUpdateRateMin;
    console.log(`[startup] Background update rate: ${value} minutes`);
    createUpdateStreamsAlarm(value);
});

chrome.storage.onChanged.addListener((changes) => {
    if (changes.backgroundUpdateRateMin !== undefined) {
        const newValue = changes.backgroundUpdateRateMin.newValue;
        console.log(`[config] Background update rate changed: ${newValue} minutes`)
        createUpdateStreamsAlarm(newValue);
    }
});

// Whether hidden Test Mode is on. While on, the background worker must
// not touch the Twitch API or the real badge count.
const isTestMode = async () => {
    try {
        const res = await chrome.storage.local.get({ testMode: false });
        return !!res.testMode;
    } catch (e) {
        return false;
    }
};

// Set up message listeners and refresh data on browser startup and extension reload (dev/unpacked)
const launch = async () => {
    // In Test Mode, never validate the token or fetch real streams —
    // just keep the mock badge count visible.
    if (await isTestMode()) {
        try { await updateBadge(); } catch (e) { console.error("[launch] updateBadge failed:", e); }
        return;
    }
    // NOTE: it is necessary to await these, otherwise the functions would run in parallel, before the streams are fetched.
    // Each step is guarded so one failure can't silently abort the rest (errors stay visible on chrome://extensions).
    try {
        await validateTwitchToken();
    } catch (e) {
        console.error("[launch] validateTwitchToken failed:", e);
    }
    try {
        await getLiveTwitchStreams();
    } catch (e) {
        console.error("[launch] getLiveTwitchStreams failed:", e);
    }
    try {
        await updateBadge();
    } catch (e) {
        console.error("[launch] updateBadge failed:", e);
    }
}
chrome.runtime.onStartup.addListener(async () => launch());
chrome.runtime.onInstalled.addListener(async () => launch());

// Store the number of live channels
// In Manifest V3, we have to use storage for this, as the service worker is not persistent
// Initial value is set only on install; fallback to 0 otherwise (avoid clobber on every SW wake)

// Function that returns the number of live channels
const getLiveChannelsCount = async () => {
    let result = await chrome.storage.local.get({ liveChannelsCount: 0 });
    return result.liveChannelsCount;
};

// Function to update the badge text and color. In Test Mode the badge
// always shows the TOTAL live mock count, read from testBadgeCount
// (set by enableTestMode() / the popup render path with the total,
// never with a filtered count).
const updateBadge = async () => {
    let liveChannelsCount;
    if (await isTestMode()) {
        const res = await chrome.storage.local.get({ testBadgeCount: 0 });
        liveChannelsCount = res.testBadgeCount || 0;
    } else {
        liveChannelsCount = await getLiveChannelsCount();
    }
    const badgeText = liveChannelsCount > 0 ? liveChannelsCount.toString() : "";
    const result = await chrome.storage.local.get({ customBadgeColor: "#666666" });
    const badgeColor = result.customBadgeColor || "#666666";
    await chrome.action.setBadgeText({ text: badgeText });
    await chrome.action.setBadgeBackgroundColor({ color: badgeColor });
};

// Twitch app token
const TWITCH_APP_TOKEN = "veho7ytn25l8a9dpgfkk79sqgey43j";
const redirectURL = chrome.identity.getRedirectURL();

// Function to handle Twitch unauthorized state. Also clears the stored
// live count, otherwise the next service-worker wake reads the stale
// count from storage and resurrects the badge after logout.
const handleTwitchUnauthorized = async () => {
    await chrome.storage.local.set({
        twitchAccessToken: null,
        twitchIsValidated: false,
        twitchUserId: null,
        twitchStreams: null,
        liveChannelsCount: 0,
    });
};

// Function to store the Twitch access token
const storeTwitchToken = async (url) => {
    if (!url) {
        console.error("URL is undefined");
        return false;
    }
    try {
        const hash = new URL(url).hash.slice(1);
        const token = new URLSearchParams(hash).get("access_token");
        if (token) {
            // Await the write: validateTwitchToken() reads the token back
            // from storage, and an unawaited set could make it read the
            // old / absent value.
            await chrome.storage.local.set({ twitchAccessToken: token });
            await validateTwitchToken();
            return true;
        }
        console.error("Token parameter not found in the URL");
    } catch (e) {
        console.error(e);
    }
    return false;
};

// Function to initiate Twitch authentication. Returns whether a token
// was actually stored — false when the user cancels or extraction fails
// (previously it returned true even then).
const getTwitchAuth = async () => {
    const authPage =
        `https://id.twitch.tv/oauth2/authorize` +
        `?client_id=${TWITCH_APP_TOKEN}` +
        `&response_type=token` +
        `&redirect_uri=${redirectURL}` +
        "&scope=user:read:follows&force_verify=true";

    try {
        const result = await chrome.identity.launchWebAuthFlow({ interactive: true, url: authPage });
        if (!result) return false;
        return await storeTwitchToken(result);
    } catch (error) {
        console.error(error);
    }

    return false;
};

// Function to validate the Twitch access token
const validateTwitchToken = async () => {
    if (await isTestMode()) return;
    const res = await chrome.storage.local.get("twitchAccessToken");

    const accessToken = res.twitchAccessToken;
    if (!accessToken) return;

    try {
        let response = await fetch("https://id.twitch.tv/oauth2/validate", {
            headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (response.status !== 200) {
            throw new Error('validate failed: ' + response.status);
        }
        response = await response.json();

        if (response.expires_in === 0) {
            await handleTwitchUnauthorized();
            throw new Error("Token expiry was 0.");
        } else {
            await chrome.storage.local.set({
                twitchIsValidated: true,
                twitchUserId: response["user_id"],
            });
        }
    } catch (error) {
        const msg = String(error && error.message || '');
        if (msg.includes('401') || msg.includes('403') || msg.includes('Token expiry')) {
            await handleTwitchUnauthorized();
        }
        console.error(error);
    }
};

// Function to get live Twitch streams. Follows the pagination cursor so
// more than 100 live follows are not silently truncated (Helix returns
// at most 100 per page). Returns true on success, false on failure.
const getLiveTwitchStreams = async () => {
    if (await isTestMode()) return false;

    const storageItems = [
        "twitchIsValidated",
        "twitchAccessToken",
        "twitchUserId",
    ];

    const res = await chrome.storage.local.get(storageItems);
    if (!res.twitchIsValidated) return false;

    try {
        let allStreams = [];
        let cursor = null;
        // Cap pages so a runaway cursor can never loop forever.
        for (let page = 0; page < 5; page++) {
            const followUrl = "https://api.twitch.tv/helix/streams/followed"
                + `?first=100&user_id=${res.twitchUserId}`
                + (cursor ? `&after=${encodeURIComponent(cursor)}` : "");
            const response = await fetch(followUrl, {
                headers: {
                    Authorization: `Bearer ${res.twitchAccessToken}`,
                    "Client-ID": TWITCH_APP_TOKEN,
                },
            });

            if (response.status !== 200) {
                throw new Error("Response status: " + response.status);
            }

            const body = await response.json();
            allStreams.push(...(body.data || []));
            cursor = body.pagination && body.pagination.cursor ? body.pagination.cursor : null;
            if (!cursor) break;
        }

        await chrome.storage.local.set({
            twitchStreams: allStreams.map((stream) => normalizeStream(stream)),
        });

        await chrome.storage.local.set({ liveChannelsCount: allStreams.length }); // Store live channels count
        await updateBadge(); // Update badge
        return true;
    } catch (error) {
        // Only auth failures (401/403) clear the login. Transient errors
        // (network failure, 429, 500, bad JSON) keep the token and the
        // cached streams so the user is not randomly logged out.
        const msg = String(error && error.message || '');
        if (msg.includes('401') || msg.includes('403')) {
            await handleTwitchUnauthorized();
        }
        console.error(error);
        return false;
    }
};

// Function to handle the periodic update of streams
const updateStreamsPeriodically = async () => {
    if (await isTestMode()) {
        // No API calls while testing — just keep the mock badge count.
        await updateBadge();
        return;
    }
    await getLiveTwitchStreams();
    await updateBadge();
};
