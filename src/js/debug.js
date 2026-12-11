// Popup diagnostics for Sam's Twitch Live.
//
// Captures console output, init steps, uncaught errors and rejected promises,
// then builds a copyable report (app version, background reachability, safe
// storage snapshot, log) shown in an on-screen panel. The panel opens
// automatically if the popup content is still empty 4s after load
// (blank-screen detector), or manually by tapping the extension version in
// the settings modal 5 times.
//
// Safety: every entry point is guarded so this file can never break the
// popup itself. Secrets are never logged (access token is presence-only).
(() => {
    const MAX_ENTRIES = 300;
    const BLANK_DETECT_MS = 4000;
    const PING_TIMEOUT_MS = 5000;
    const t0 = Date.now();
    const entries = [];

    const elapsed = () => Date.now() - t0;

    const push = (level, args) => {
        try {
            const msg = args.map((a) => {
                if (a instanceof Error) {
                    return `${a.name}: ${a.message}${a.stack ? `\n${a.stack}` : ""}`;
                }
                if (typeof a === "object" && a !== null) {
                    try {
                        return JSON.stringify(a);
                    } catch (e) {
                        return String(a);
                    }
                }
                return String(a);
            }).join(" ");
            entries.push(`[t+${elapsed()}ms] [${level}] ${msg}`);
            if (entries.length > MAX_ENTRIES) entries.splice(0, entries.length - MAX_ENTRIES);
        } catch (e) { /* never break the popup */ }
    };

    const hookConsole = () => {
        try {
            ["log", "info", "warn", "error", "debug"].forEach((method) => {
                let orig = null;
                try {
                    orig = console[method] ? console[method].bind(console) : null;
                } catch (e) { orig = null; }
                console[method] = (...args) => {
                    push(method, args);
                    if (orig) {
                        try {
                            orig(...args);
                        } catch (e) { /* ignore */ }
                    }
                };
            });
        } catch (e) { /* ignore */ }
    };

    try {
        window.addEventListener("error", (e) => {
            // Resource load errors (img/script) have no message.
            if (e.target && e.target !== window && (e.target.src || e.target.href)) {
                push("error", [`resource failed: ${e.target.tagName} ${e.target.src || e.target.href}`]);
                return;
            }
            push("error", [`window.onerror: ${e.message} @ ${e.filename}:${e.lineno}:${e.colno}`]);
        }, true);
        // Click trail, so a copied report shows the exact steps that
        // led to a bug. Id/text only, never input values.
        document.addEventListener("click", (e) => {
            try {
                const el = e.target && e.target.closest ? e.target.closest("button, a, input, select, .stream-container") : null;
                if (!el || el.closest("#debug-overlay, #debug-fab")) return;
                const label = el.id || (el.textContent || "").trim().slice(0, 40) || el.className;
                push("click", [label]);
            } catch (err) { /* ignore */ }
        }, true);
        // Fetch log: method, host+path, status, duration. No headers,
        // so no tokens ever land in the report.
        if (window.fetch) {
            const origFetch = window.fetch.bind(window);
            window.fetch = async (...args) => {
                const started = Date.now();
                let where = "?";
                try { where = new URL(typeof args[0] === "string" ? args[0] : args[0].url).host + new URL(typeof args[0] === "string" ? args[0] : args[0].url).pathname; } catch (e) { /* ignore */ }
                try {
                    const res = await origFetch(...args);
                    push(res.ok ? "fetch" : "error", [`${where} -> ${res.status} in ${Date.now() - started}ms`]);
                    return res;
                } catch (err) {
                    push("error", [`fetch ${where} failed: ${(err && err.message) || String(err)}`]);
                    throw err;
                }
            };
        }
        // Storage changes: keys only, values redacted for the token.
        if (chrome && chrome.storage && chrome.storage.onChanged) {
            chrome.storage.onChanged.addListener((changes) => {
                try {
                    Object.keys(changes).forEach((key) => {
                        const v = changes[key].newValue;
                        push("storage", [`${key} = ${key === "twitchAccessToken" ? (v ? "set (redacted)" : "unset") : JSON.stringify(v)?.slice(0, 120)}`]);
                    });
                } catch (err) { /* ignore */ }
            });
        }
        window.addEventListener("unhandledrejection", (e) => {
            const reason = e.reason instanceof Error ? e.reason.stack || e.reason.message : String(e.reason);
            push("error", [`unhandledrejection: ${reason}`]);
        });
    } catch (e) { /* ignore */ }

    const pingBackground = () => new Promise((resolve) => {
        const started = Date.now();
        let done = false;
        const timer = setTimeout(() => finish("TIMEOUT after 5000ms (service worker unreachable?)"), PING_TIMEOUT_MS);
        const finish = (text) => {
            if (!done) {
                done = true;
                clearTimeout(timer);
                resolve(text);
            }
        };
        try {
            const send = chrome && chrome.runtime && chrome.runtime.sendMessage;
            if (!send) {
                finish("FAILED: chrome.runtime unavailable");
                return;
            }
            const p = send.call(chrome.runtime, { message: "debug-ping" });
            if (p && typeof p.then === "function") {
                p.then(
                    (res) => finish(`ok in ${Date.now() - started}ms (${JSON.stringify(res)})`),
                    (err) => finish(`FAILED: ${(err && err.message) || String(err)}`)
                );
            } else {
                finish("FAILED: sendMessage returned no promise");
            }
        } catch (err) {
            finish(`FAILED: ${(err && err.message) || String(err)}`);
        }
    });

    const snapshotStorage = async () => {
        const lines = [];
        try {
            const get = chrome && chrome.storage && chrome.storage.local && chrome.storage.local.get;
            if (!get) {
                return ["  (chrome.storage unavailable)"];
            }
            const all = await get.call(chrome.storage.local, null);
            Object.keys(all).sort().forEach((key) => {
                let value = all[key];
                if (key === "twitchAccessToken") {
                    value = value ? `set (${String(value).length} chars, redacted)` : "unset";
                } else if (key === "twitchStreams" && Array.isArray(value)) {
                    value = `array[${value.length}]`;
                } else {
                    try {
                        value = JSON.stringify(value);
                    } catch (e) {
                        value = String(value);
                    }
                }
                lines.push(`  ${key} = ${value}`);
            });
        } catch (err) {
            lines.push(`  (storage read failed: ${(err && err.message) || String(err)})`);
        }
        return lines;
    };

    const buildReport = async (note) => {
        let manifest = {};
        try {
            manifest = chrome.runtime.getManifest();
        } catch (e) { manifest = {}; }
        let badge = "?";
        try { badge = JSON.stringify(await chrome.action.getBadgeText({})); } catch (e) { /* ignore */ }
        const toggleState = (id) => {
            const el = document.getElementById(id);
            return el ? (el.checked ? "on" : "off") : "?";
        };
        const lines = [
            "=== Sam's Twitch Live diagnostics ===",
            `time: ${new Date().toISOString()} (${Intl.DateTimeFormat().resolvedOptions().timeZone || "?"})`,
            `app: ${manifest.name || "?"} v${manifest.version || "?"}`,
            `extension id: ${(chrome && chrome.runtime && chrome.runtime.id) || "?"}`,
            `url: ${location.href}`,
            `ua: ${navigator.userAgent}`,
            `viewport: ${window.innerWidth}x${window.innerHeight} @${window.devicePixelRatio || 1}x, screen ${screen.width}x${screen.height}`,
            `language: ${navigator.language}, online: ${navigator.onLine}`,
            `identity API: ${!!(chrome && chrome.identity && chrome.identity.launchWebAuthFlow)}`,
            `badge text: ${badge}`,
            `settings: simpleView=${toggleState("simpleViewToggle")} raid=${toggleState("showRaidButtonToggle")} player=${toggleState("openInPlayerToggle")} newWindow=${toggleState("openInNewWindowToggle")} playerExtras=${toggleState("playerExtrasToggle")}`,
            `content children: ${(document.getElementById("content") || {}).childElementCount ?? "?"}`,
            `errors in log: ${entries.filter((e) => e.includes("[error]")).length} of ${entries.length} entries`,
            `background ping: ${await pingBackground()}`,
            "storage:",
            ...(await snapshotStorage()),
            "--- popup log (steps, clicks, fetch, storage, errors) ---",
            ...entries,
            "=== end ===",
        ];
        if (note) lines.splice(1, 0, `note: ${note}`);
        return lines.join("\n");
    };

    let panelOpen = false;

    // Sample data for the "Sample streams" preview (same shape as cached streams).
    const mockStreams = () => {
        const now = Date.now();
        return [
            {
                channelName: "preview_channel",
                title: "Debug preview - sample stream one",
                gameName: "Preview Category",
                viewerCount: 1234,
                thumbnail: "https://picsum.photos/seed/twitchlive1/{width}/{height}",
                startedAtISO: new Date(now - 42 * 60000).toISOString(),
                startedAtDisplay: "preview",
            },
            {
                channelName: "another_channel",
                title: "Second sample with a much longer title to check wrapping behavior",
                gameName: "Just Chatting",
                viewerCount: 56789,
                thumbnail: "https://picsum.photos/seed/twitchlive2/{width}/{height}",
                startedAtISO: new Date(now - 5 * 60000).toISOString(),
                startedAtDisplay: "preview",
            },
        ];
    };

    // Call a main.js render function defensively (main.js loads after this
    // file; bare identifiers resolve at call time). No eval — CSP forbids it.
    const callMain = (label, getFn, ...args) => {
        try {
            const fn = getFn();
            if (typeof fn !== "function") {
                push("error", [`preview failed: ${label} is not available`]);
                return false;
            }
            const result = fn(...args);
            if (result && typeof result.catch === "function") {
                result.catch((err) => push("error", [`preview failed (${label}): ${(err && err.message) || String(err)}`]));
            }
            return true;
        } catch (err) {
            push("error", [`preview failed (${label}): ${(err && err.message) || String(err)}`]);
            return false;
        }
    };

    const clearContent = () => {
        try {
            document.getElementById("content").replaceChildren();
            return true;
        } catch (err) {
            push("error", [`preview failed (clear content): ${(err && err.message) || String(err)}`]);
            return false;
        }
    };

    const toggleStates = () => {
        try {
            const simple = document.getElementById("simpleViewToggle");
            const raid = document.getElementById("showRaidButtonToggle");
            return [simple ? simple.checked : false, raid ? raid.checked : true];
        } catch (err) {
            return [false, true];
        }
    };

    const showLogout = () => {
        try {
            document.getElementById("logoutBtn").style.display = "block";
        } catch (err) { /* ignore */ }
    };

    // Test Logout button toggle: force the Settings footer Logout
    // button visible so its spacing next to GitHub/Donate can be
    // checked without a real Twitch login (it is hidden when logged
    // out and in Test Mode). Re-applied on an interval because the
    // popup poll re-renders and resets its display. Debug-only,
    // stripped from store builds with the rest of this file.
    let logoutPreviewOn = false;
    let logoutPreviewTimer = null;
    const toggleLogoutPreview = () => {
        logoutPreviewOn = !logoutPreviewOn;
        if (logoutPreviewOn) {
            showLogout();
            logoutPreviewTimer = setInterval(showLogout, 500);
            push("step", ["preview: Logout button forced visible (logged-in look)"]);
        } else {
            clearInterval(logoutPreviewTimer);
            logoutPreviewTimer = null;
            try {
                document.getElementById("logoutBtn").style.display = "none";
            } catch (err) { /* ignore */ }
            push("step", ["preview: Logout button hidden again"]);
        }
        return true;
    };

    // Grouped debug actions. Visual states close the panel so the
    // result is visible; toggles keep it open and highlight while on.
    const renderMocks = (count) => {
        if (!clearContent()) return false;
        const [simple, raid] = toggleStates();
        let streams;
        try {
            streams = typeof generateMockStreams === "function" ? generateMockStreams(count) : mockStreams();
        } catch (e) {
            streams = mockStreams();
        }
        const ok = callMain("renderStreamList", () => renderStreamList, streams, simple, raid);
        if (ok) push("step", [`preview: ${streams.length} mock streams`]);
        return ok;
    };
    const flipToggle = (id, label) => {
        const el = document.getElementById(id);
        if (!el) return false;
        el.checked = !el.checked;
        el.dispatchEvent(new Event("change", { bubbles: true }));
        push("step", [`toggle: ${label} -> ${el.checked ? "on" : "off"}`]);
        return true;
    };
    const debugSections = [
        ["States", [
            ["Nobody live", () => {
                if (!clearContent()) return false;
                const ok = callMain("renderEmptyState", () => renderEmptyState);
                if (ok) push("step", ["preview: empty state (nobody live)"]);
                return ok;
            }, true],
            ["Sample streams", () => { showLogout(); return renderMocks(2); }, true],
            ["Many streams", () => { showLogout(); return renderMocks(18); }, true],
            ["One stream", () => renderMocks(1), true],
            ["No results", () => {
                if (!clearContent()) return false;
                const ok = callMain("renderNoResults", () => renderNoResults, "zzzz-preview");
                if (ok) push("step", ["preview: no search results"]);
                return ok;
            }, true],
            ["Load error", () => {
                if (!clearContent()) return false;
                const ok = callMain("renderLoadError", () => renderLoadError);
                if (ok) push("step", ["preview: load error"]);
                return ok;
            }, true],
            ["Auth screen", () => {
                if (!clearContent()) return false;
                const ok = callMain("authScreen", () => authScreen);
                if (ok) push("step", ["preview: auth screen (login button is live)"]);
                return ok;
            }, true],
            ["Context menu", () => {
                try {
                    currentChannelName = "preview_channel";
                    currentCategoryName = "Preview Category";
                    hideContextMenu();
                    showContextMenu(Math.floor(window.innerWidth / 2), Math.floor(window.innerHeight / 3));
                    push("step", ["preview: context menu"]);
                    return true;
                } catch (err) {
                    push("error", [`preview failed (context menu): ${(err && err.message) || String(err)}`]);
                    return false;
                }
            }, true],
            ["Toast", () => {
                const ok = callMain("showToast", () => showToast, "Debug toast preview");
                if (ok) push("step", ["preview: toast"]);
                return ok;
            }, true],
            ["\u21A9 Restore", () => {
                const ok = callMain("loadTwitchContent", () => loadTwitchContent);
                if (ok) push("step", ["preview restored: live view reloading"]);
                return ok;
            }, true],
        ]],
        ["Toggles", [
            ["Test Mode", async () => {
                const ok = callMain("toggleTestMode", () => toggleTestMode);
                if (ok) push("step", ["toggle: Test Mode"]);
                return ok;
            }, true],
            ["Logout btn", () => toggleLogoutPreview(), false, () => logoutPreviewOn],
            ["Simple view", () => flipToggle("simpleViewToggle", "Simple view"), false,
                () => document.getElementById("simpleViewToggle")?.checked],
            ["Raid button", () => flipToggle("showRaidButtonToggle", "Raid button"), false,
                () => document.getElementById("showRaidButtonToggle")?.checked],
            ["Settings", () => {
                document.getElementById("settingsBtn")?.click();
                push("step", ["preview: settings modal"]);
                return true;
            }, true],
            ["Sort menu", () => {
                document.getElementById("filterButton")?.click();
                push("step", ["preview: sort menu"]);
                return true;
            }, true],
        ]],
        ["Data & errors", [
            ["Badge 99", async () => {
                try { await chrome.action.setBadgeText({ text: "99" }); } catch (e) { /* ignore */ }
                push("step", ["badge forced to 99"]);
                return true;
            }, false],
            ["Badge clear", async () => {
                try { await chrome.action.setBadgeText({ text: "" }); } catch (e) { /* ignore */ }
                push("step", ["badge cleared"]);
                return true;
            }, false],
            ["Throw error", () => {
                push("step", ["throwing a test error on purpose"]);
                setTimeout(() => { throw new Error("Debug test error (intentional)"); }, 0);
                return true;
            }, false],
            ["Clear log", () => {
                entries.length = 0;
                push("step", ["log cleared"]);
                return true;
            }, false],
            ["Reset storage", async () => {
                if (!window.confirm("Clear ALL extension storage? This logs you out and resets settings.")) {
                    push("step", ["reset storage cancelled"]);
                    return false;
                }
                try {
                    await chrome.storage.local.clear();
                    push("step", ["storage cleared, reloading popup"]);
                    setTimeout(() => location.reload(), 300);
                    return true;
                } catch (err) {
                    push("error", [`reset storage failed: ${(err && err.message) || String(err)}`]);
                    return false;
                }
            }, false],
        ]],
    ];

    const showPanel = async (note) => {
        if (panelOpen) return;
        panelOpen = true;
        try {
            push("step", ["diagnostics panel opened"]);
            const overlay = document.createElement("div");
            overlay.id = "debug-overlay";
            const bar = document.createElement("div");
            bar.id = "debug-bar";
            const title = document.createElement("span");
            title.id = "debug-title";
            title.textContent = "\uD83D\uDC1B Debug";
            const copyBtn = document.createElement("button");
            copyBtn.id = "debug-copy-btn";
            copyBtn.textContent = "Copy report";
            const closeBtn = document.createElement("button");
            closeBtn.id = "debug-close-btn";
            closeBtn.textContent = "Close";
            const pre = document.createElement("pre");
            pre.id = "debug-report";
            const refreshReport = async (label) => {
                try {
                    pre.textContent = await buildReport(label);
                    pre.scrollTop = pre.scrollHeight;
                } catch (e) { /* keep stale report */ }
            };
            const closePanel = () => {
                overlay.remove();
                panelOpen = false;
            };
            copyBtn.addEventListener("click", async () => {
                await refreshReport("copied report");
                const liveReport = pre.textContent;
                try {
                    if (navigator.clipboard && navigator.clipboard.writeText) {
                        await navigator.clipboard.writeText(liveReport);
                    } else {
                        throw new Error("no clipboard API");
                    }
                    copyBtn.textContent = "Copied!";
                } catch (e) {
                    const ta = document.createElement("textarea");
                    ta.value = liveReport;
                    document.body.appendChild(ta);
                    ta.select();
                    try {
                        document.execCommand("copy");
                        copyBtn.textContent = "Copied!";
                    } catch (copyErr) {
                        copyBtn.textContent = "Copy failed";
                    }
                    document.body.removeChild(ta);
                }
                setTimeout(() => { copyBtn.textContent = "Copy report"; }, 2000);
            });
            closeBtn.addEventListener("click", closePanel);
            bar.append(title, copyBtn, closeBtn);

            // Compact controls: one dropdown per section instead of
            // 21 buttons, so the log gets most of the panel.
            const sectionsWrap = document.createElement("div");
            sectionsWrap.id = "debug-sections";
            debugSections.forEach(([sectionLabel, actions]) => {
                const row = document.createElement("div");
                row.className = "debug-row";
                const label = document.createElement("label");
                label.className = "debug-row-label";
                label.textContent = sectionLabel;
                const select = document.createElement("select");
                select.className = "debug-select";
                const paintOptions = () => {
                    actions.forEach(([actionLabel, , , isOn], i) => {
                        let on = false;
                        try { on = !!(isOn && isOn()); } catch (e) { /* ignore */ }
                        select.options[i].textContent = on ? `\u25CF ${actionLabel}` : actionLabel;
                    });
                };
                actions.forEach(([actionLabel]) => {
                    const opt = document.createElement("option");
                    opt.textContent = actionLabel;
                    select.appendChild(opt);
                });
                paintOptions();
                const runBtn = document.createElement("button");
                runBtn.className = "debug-run";
                runBtn.textContent = "Run";
                runBtn.addEventListener("click", async () => {
                    const [actionLabel, action, closeAfter] = actions[select.selectedIndex];
                    let ok = false;
                    try {
                        ok = await action();
                    } catch (e) {
                        push("error", [`preview failed (${actionLabel}): ${(e && e.message) || String(e)}`]);
                    }
                    paintOptions();
                    if (ok && closeAfter) {
                        closePanel();
                        return;
                    }
                    await refreshReport(ok ? `preview: ${actionLabel}` : `preview failed: ${actionLabel}`);
                });
                row.append(label, select, runBtn);
                sectionsWrap.appendChild(row);
            });

            overlay.append(bar, sectionsWrap, pre);
            document.body.appendChild(overlay);
            await refreshReport(note);
        } catch (e) {
            panelOpen = false;
        }
    };

    // Auto-open when the popup renders nothing (blank-screen detector).
    const armBlankDetector = () => {
        const check = () => {
            try {
                const content = document.getElementById("content");
                if (content && content.childElementCount === 0) {
                    showPanel("popup content still empty 4s after load (blank-screen detector)");
                }
            } catch (e) { /* ignore */ }
        };
        try {
            if (document.readyState === "loading") {
                document.addEventListener("DOMContentLoaded", () => setTimeout(check, BLANK_DETECT_MS));
            } else {
                setTimeout(check, BLANK_DETECT_MS);
            }
        } catch (e) { /* ignore */ }
    };

    // Manual trigger: tap the version in the settings modal 5 times.
    // Hidden Test Mode (settings.js) uses the same 5-tap gesture: when
    // it just fired, skip the panel (and reset the counter) so one
    // gesture doesn't open both.
    const armManualTrigger = () => {
        let taps = 0;
        let timer = null;
        let lastTapAt = 0;
        try {
            document.addEventListener("click", (e) => {
                try {
                    if (Date.now() - (window.__twitchLiveTestModeToggleAt || 0) < 1000) {
                        taps = 0;
                        return;
                    }
                    if (e.target && e.target.closest && e.target.closest("#extensionVersion")) {
                        const now = Date.now();
                        // A pause between taps means a new gesture: a
                        // lone single click from a second ago must not
                        // carry over and fire the panel on the 4th tap
                        // of a Test Mode gesture (whose 5th tap is the
                        // one that sets __twitchLiveTestModeToggleAt).
                        if (now - lastTapAt > 600) taps = 0;
                        lastTapAt = now;
                        taps += 1;
                        clearTimeout(timer);
                        timer = setTimeout(() => { taps = 0; }, 1500);
                        if (taps >= 5) {
                            taps = 0;
                            showPanel("opened manually (5x version tap)");
                        }
                    }
                } catch (inner) { /* ignore */ }
            });
        } catch (e) { /* ignore */ }
    };

    // Floating action button (bottom-right) that opens the diagnostics panel.
    const addFab = () => {
        try {
            if (document.getElementById("debug-fab")) return;
            const btn = document.createElement("button");
            btn.id = "debug-fab";
            btn.title = "Open diagnostics";
            btn.setAttribute("aria-label", "Open diagnostics");
            const icon = document.createElement("i");
            icon.className = "fa-solid fa-bug";
            btn.appendChild(icon);
            btn.addEventListener("click", () => showPanel("opened via debug button"));
            const mount = () => {
                try {
                    document.body.appendChild(btn);
                } catch (e) { /* ignore */ }
            };
            if (document.readyState === "loading") {
                document.addEventListener("DOMContentLoaded", mount);
            } else {
                mount();
            }
        } catch (e) { /* ignore */ }
    };

    window.DebugLog = {
        step: (msg) => push("step", [msg]),
        show: (note) => showPanel(note),
    };
    hookConsole();
    push("step", ["debug.js loaded"]);
    armBlankDetector();
    armManualTrigger();
    addFab();
})();
