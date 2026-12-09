// Shared UI animations for popup (deduplicated from main.js + settings.js)
function animatePopup(element, targetState) {
    if (!element) return;
    if (targetState === true) {
        element.style.visibility = 'visible';
        element.classList.remove('popup-anim-out');
        element.classList.add('popup-anim-in');
    } else {
        element.classList.remove('popup-anim-in');
        element.classList.add('popup-anim-out');
    }
}

function animateSettingsBackground(element, targetState) {
    if (!element) return;
    if (targetState === true) {
        element.style.visibility = 'visible';
        element.classList.remove('settings-background-anim-out');
        element.classList.add('settings-background-anim-in');
    } else {
        element.classList.remove('settings-background-anim-in');
        element.classList.add('settings-background-anim-out');
    }
}

// Show a short-lived toast (uses the existing .timed-alert styling).
// Removes any previous toast first; safe to call before DOM is ready.
function showToast(message) {
    try {
        const existing = document.querySelector('.timed-alert');
        if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
        const toast = document.createElement("div");
        toast.classList.add("timed-alert");
        toast.textContent = message;
        document.body.appendChild(toast);
        setTimeout(() => {
            if (document.body.contains(toast)) document.body.removeChild(toast);
        }, 2500);
    } catch (e) { /* never break the popup */ }
}
