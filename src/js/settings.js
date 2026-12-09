// Function to set the toggle switch status
const setToggleSwitchStatus = (toggleId, status) => {
    const toggleSwitch = document.getElementById(toggleId);
    if (toggleSwitch) {
        toggleSwitch.checked = status;
        chrome.storage.local.set({
            [toggleId]: status
        });
    }
};

// Function to fetch the extension version from manifest.json
const getExtensionVersion = () => {
    const manifestData = chrome.runtime.getManifest();
    return manifestData.version;
};

// Retrieve the stored settings on popup load
chrome.storage.local.get(
    [
        "simpleViewToggle",
        "openInPlayerToggle",
        "openInNewWindowToggle",
        "showRaidButtonToggle",
        "playerExtrasToggle",
        "customBadgeColor",
        "extensionVersion",
        "backgroundUpdateRateMin",
        "twitchAccessToken"
    ],
    (result) => {
        setToggleSwitchStatus(
            "simpleViewToggle",
            result.simpleViewToggle !== undefined ? result.simpleViewToggle : false
        );
        setToggleSwitchStatus(
            "openInPlayerToggle",
            result.openInPlayerToggle !== undefined ? result.openInPlayerToggle : false
        );
        setToggleSwitchStatus(
            "openInNewWindowToggle",
            result.openInNewWindowToggle !== undefined ? result.openInNewWindowToggle : false
        );
        setToggleSwitchStatus(
            "showRaidButtonToggle",
            result.showRaidButtonToggle !== undefined ? result.showRaidButtonToggle : false
        );
        setToggleSwitchStatus(
            "playerExtrasToggle",
            result.playerExtrasToggle !== undefined ? result.playerExtrasToggle : false
        );
        document.getElementById("colorInput").value = result.customBadgeColor || "";

        backgroundRefreshSelect.value = result.backgroundUpdateRateMin || 5;

        // Display the extension version in the settings modal
        const versionElement = document.getElementById("extensionVersion");
        if (versionElement) {
            versionElement.textContent = `v${getExtensionVersion()}`;
        }
        // console.log(`%cSam's Twitch Live v${getExtensionVersion()}`, "color: #a855f7");

        // Check if the user is logged in
        if (result.twitchAccessToken) {
            // User is logged in
            return
        } else {
            // User is not logged in, hide the button
            document.getElementById("logoutBtn").style.display = "none";
        }
    }
);

// Hidden Test Mode trigger (developer-only, shipped in store builds):
// tap the version label in Settings 5 times within 3 seconds to toggle
// Test Mode on/off (see src/js/testmode.js). Capture phase so it runs
// before the debug build's 5-tap diagnostics trigger (debug.js) on the
// same clicks. Navigation is ALWAYS suppressed up front: a genuine
// single click opens the release-notes link only after a 500ms delay
// with no second tap (via chrome.tabs.create, so the delay is not
// blocked as a popup), and 5 quick taps toggle Test Mode with NO tab
// opened at all. The 500ms window (not 300ms) is deliberate: taps
// slower than that would otherwise fire the single-click navigation
// mid-gesture and reset the count. Previously only taps 2-5 suppressed
// navigation, so tap 1 opened a stray releases tab on every toggle.
(() => {
    const versionElement = document.getElementById("extensionVersion");
    if (!versionElement) return;
    let taps = 0;
    let windowTimer = null;
    let navTimer = null;
    versionElement.addEventListener("click", (event) => {
        event.preventDefault();
        taps += 1;
        clearTimeout(windowTimer);
        clearTimeout(navTimer);
        windowTimer = setTimeout(() => { taps = 0; }, 3000);
        if (taps >= 5) {
            taps = 0;
            // Flag synchronously so the debug diagnostics trigger (which
            // runs later in the same click's bubble phase) skips opening.
            try { window.__twitchLiveTestModeToggleAt = Date.now(); } catch (e) { /* ignore */ }
            if (typeof toggleTestMode === "function") toggleTestMode();
            return;
        }
        // Single click: open the link after 500ms, unless another tap
        // arrives first (in which case this timer is cleared above and
        // the tap counts toward the 5-tap Test Mode gesture instead).
        navTimer = setTimeout(() => {
            taps = 0;
            const url = versionElement.href;
            try {
                if (chrome.tabs && chrome.tabs.create) chrome.tabs.create({ url });
                else window.open(url, "_blank");
            } catch (e) {
                try { window.open(url, "_blank"); } catch (e2) { /* ignore */ }
            }
        }, 500);
    }, true);
})();

// Listen for changes in the toggle switches and store the settings
document.getElementById("simpleViewToggle").addEventListener("change", function() {
    setToggleSwitchStatus("simpleViewToggle", this.checked);
    // Re-render from cache only — toggling the layout must not hit the API
    if (typeof renderCachedContent === "function") renderCachedContent();
});

document.getElementById("openInPlayerToggle").addEventListener("change", function() {
    setToggleSwitchStatus("openInPlayerToggle", this.checked);
});

document.getElementById("openInNewWindowToggle").addEventListener("change", function() {
    setToggleSwitchStatus("openInNewWindowToggle", this.checked);
});

document.getElementById("showRaidButtonToggle").addEventListener("change", function() {
    setToggleSwitchStatus("showRaidButtonToggle", this.checked);
});

document.getElementById("playerExtrasToggle").addEventListener("change", function() {
    setToggleSwitchStatus("playerExtrasToggle", this.checked);
});

// Listen for changes in storage and update the toggle switches accordingly
// (update DOM directly to avoid triggering another storage write loop)
chrome.storage.onChanged.addListener((changes) => {
    if (changes.openInPlayerToggle !== undefined) {
        const el = document.getElementById("openInPlayerToggle");
        if (el) el.checked = changes.openInPlayerToggle.newValue;
    }
    if (changes.openInNewWindowToggle !== undefined) {
        const el = document.getElementById("openInNewWindowToggle");
        if (el) el.checked = changes.openInNewWindowToggle.newValue;
    }
    if (changes.showRaidButtonToggle !== undefined) {
        const el = document.getElementById("showRaidButtonToggle");
        if (el) el.checked = changes.showRaidButtonToggle.newValue;
    }
    if (changes.playerExtrasToggle !== undefined) {
        const el = document.getElementById("playerExtrasToggle");
        if (el) el.checked = changes.playerExtrasToggle.newValue;
    }
    if (changes.simpleViewToggle !== undefined) {
        const el = document.getElementById("simpleViewToggle");
        if (el) el.checked = changes.simpleViewToggle.newValue;
    }
    if (changes.backgroundUpdateRateMin !== undefined) {
        backgroundRefreshSelect.value = changes.backgroundUpdateRateMin.newValue;
    }
});

// Log the toggle switch statuses
const openInPlayerToggle = document.getElementById("openInPlayerToggle");
const openInNewWindowToggle = document.getElementById("openInNewWindowToggle");
const colorInput = document.getElementById("colorInput");
// console.log("Toggle Switch Status - Open in Player:", openInPlayerToggle.checked);
// console.log("Toggle Switch Status - Open in New Window:", openInNewWindowToggle.checked);

// Custom color badge input
colorInput.addEventListener("focus", function() {
    this.addEventListener("input", handleColorInput);
});

colorInput.addEventListener("blur", function() {
    this.removeEventListener("input", handleColorInput);
});

function handleColorInput() {
    const color = this.value.trim();

    // Check if the entered color is a valid HEX format and starts with "#"
    if (/^#[0-9A-Fa-f]{6}$/.test(color) && color.startsWith("#") && color.length >= 7) {
        // Clear any existing timeout
        clearTimeout(this.timeoutId);

        // Schedule the update after a delay (e.g., 100 milliseconds)
        this.timeoutId = setTimeout(() => {
            chrome.storage.local.set({ customBadgeColor: color }, () => {
                // Update the badge color
                chrome.action.setBadgeBackgroundColor({ color });
            });
        }, 100);
    } else if (color.length === 0) {
        // If the input is empty, set to default color
        chrome.storage.local.set({ customBadgeColor: "" }, () => {
            chrome.action.setBadgeBackgroundColor({ color: "#666666" });
        });
    }
}

// Function to handle the logout button click. Clears the stored live
// count too, otherwise the next service-worker wake reads the stale
// count and resurrects the badge. Also exits hidden Test Mode, if on.
const handleLogoutButtonClick = async () => {
    await chrome.storage.local.set({
        twitchAccessToken: null,
        twitchIsValidated: false,
        twitchUserId: null,
        twitchStreams: null,
        liveChannelsCount: 0,
        testMode: false,
        testStreams: null,
        testBadgeCount: 0,
    });

    // Remove the extension badge, and close the popup
    await chrome.action.setBadgeText({ text: "" });
    try {
        const p = chrome.runtime.sendMessage({ message: "test-mode-changed" });
        if (p && typeof p.catch === "function") p.catch(() => {});
    } catch (e) { /* ignore */ }
    window.close();
};

// Event listener for the logout button
const logoutButton = document.getElementById("logoutBtn");
if (logoutButton) {
    logoutButton.addEventListener("click", handleLogoutButtonClick);
}

// Filter dropdown
var dropdown = document.getElementById("filterDropdown");
var filterBtn = document.getElementById("filterButton");
var filterLabel = document.querySelector('[filter-label]');

filterBtn.onclick = function(event) {
    let isFilterLabelHidden = filterLabel.classList.contains('filter-label-hidden');

    if (isFilterLabelHidden) {
        filterLabel.classList.remove('filter-label-hidden');
    } else {
        filterLabel.classList.add('filter-label-hidden');
    }

    let dropdownVisibility = window.getComputedStyle(dropdown).visibility === "visible";
    animatePopup(dropdown, !dropdownVisibility);

    event.stopPropagation();
};

// Event listener to reset the filter label visibility on hover
filterBtn.addEventListener('mouseenter', function() {
    filterLabel.classList.remove('filter-label-hidden');
});

window.addEventListener('mousedown', function(event) {
    const filterButton = document.getElementById('filterButton');
    const isFilterDropdownVisible = dropdown.style.visibility === "visible";

    // Check if the clicked target is not within the filter dropdown or its buttons
    if (!event.target.matches('.dropdown-content') &&
        !event.target.matches('.filter-button') &&
        !filterButton.contains(event.target) &&
        isFilterDropdownVisible) {
        animatePopup(dropdown, false);
    }
});

window.addEventListener('mouseup', function(event) {
    const filterButton = document.getElementById('filterButton');
    const isFilterDropdownVisible = dropdown.style.visibility === "visible";

    // Check if the clicked target is one of the filter buttons and the dropdown is visible
    if (event.target.matches('.filter-button') && isFilterDropdownVisible) {
        animatePopup(dropdown, false);
    }
});

// Background update refresh dropdown
var backgroundRefreshSelect = document.getElementById("backgroundRefreshSelect");
backgroundRefreshSelect.addEventListener("change", function(value) {
    chrome.storage.local.set({ backgroundUpdateRateMin: parseInt(value.target.value) });
});

// Settings Modal
var modal = document.getElementById("settingsModal");
var modalContent = document.getElementById("settingsModalContent");
var settingsBtn = document.getElementById("settingsBtn");
var settingsCloseBtn = document.getElementsByClassName("settings-close-btn")[0];
var settingsLabel = document.querySelector("[settings-label]");

settingsBtn.addEventListener("mousedown", function() {
    // Hide the settings-label on mousedown
    settingsLabel.classList.add("hidden-label");
});

settingsBtn.onclick = function() {
    animateSettingsBackground(modal, true);
    animatePopup(modalContent, true);
};

// Function to close the modal
function closeModal() {
    // Restore the settings-label when the modal is closed
    settingsLabel.classList.remove("hidden-label");
    animateSettingsBackground(modal, false);
    animatePopup(modalContent, false);
}

// Close modal when the close button is clicked
settingsCloseBtn.onclick = closeModal;
// Close modal when the 'f' key is pressed, but not in an input field
document.addEventListener('keydown', function(event) {
    if (event.key.toLowerCase() === 'f') {
        // Check if the event target is an input element, and if not close the modal
        if (document.activeElement.tagName.toLowerCase() !== 'input') {
            closeModal();
        }
    }
});

// Close modal when clicking outside of modal content
modal.addEventListener("click", function(event) {
    if (event.target === modal) {
        closeModal();
    }
});