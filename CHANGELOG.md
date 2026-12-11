# Changelog

All notable changes to Sam's Twitch Live will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Opt-in "Player extras" setting (off by default): channel name in `player.twitch.tv` tab title, copy-channel button on the player (Alt+T, also works on `www.twitch.tv` pages), chat-popout button on the player — see `docs/PLAYER-EXTRAS-SCRIPTS.md`
- Icons now work offline and load instantly — a small subset of Font Awesome with only the icons used is bundled with the extension instead of loading from a CDN

### Bug Fixes

- Prevent the chat popout button from appearing on regular Twitch channel pages; it remains available on player-only pages.
- Stay logged in through temporary Twitch errors — only signs out when Twitch rejects the token
- Popup no longer shows stale streams or a blank screen when a refresh fails, and the badge no longer comes back after logging out
- Toolbar badge always shows the total number of live channels, even while searching or sorting
- Hidden Test Mode banner is now visible below the toolbar, with a working Exit button
- Exiting Test Mode now returns straight to the login screen instead of leaving the old mock list on screen
- Toggling Test Mode no longer opens a stray GitHub releases tab
- Badge count is now correct when you follow more than 100 live channels
- Search and sorting no longer hit the Twitch API on every keystroke, and the search box accepts longer queries
- Streams with a missing game, title or thumbnail no longer blank the whole list
- Fixed several small display and sorting issues (player link, category links, uptime sort)
- Broken or missing stream thumbnails now show the extension icon centred in the same preview box
- The last stream in the list is now fully visible when you scroll to the bottom
- Settings modal no longer clips the version label at the bottom of the popup
- Settings modal now opens below the main toolbar instead of covering it
- Settings header, dropdown caret and input widths are now aligned
- Settings options are compact again, as before
- More space between the last setting and the GitHub/Donate buttons
- Test Mode now toggles by tapping the Settings title 5 times, instead of the version link
- Settings modal, toolbar, tooltips and footer buttons no longer clip, wrap badly or scroll sideways on small screens
- Popup adapts to narrow screens and can open in a full tab (extension options), so it is usable on mobile browsers
- Scrollbar sits on top of the stream list again, instead of in its own column beside it
- Popup adapts to narrow screens and can open in a full tab (extension options), so it is usable on mobile browsers
- Settings modal, toolbar, tooltips and footer buttons no longer clip, wrap badly or scroll sideways on small screens
- Test Mode now toggles by tapping the Settings title 5 times, instead of the version link

### Miscellaneous

- Hidden Test Mode for developers: tap the version label in Settings 5 times to test the popup with mock streams, no Twitch login needed
- CI now asserts the hidden Test Mode file survives the store build (debug stripping), so a strip-debug regression can't silently drop it
- More unit tests for the stream helpers (`node --test test/*.test.js`, also run in CI)
- Tidied punctuation in popup text (em dashes replaced with hyphens)



## [1.3.4] - 2026-09-04

### Bug Fixes

- Fix popup sometimes opening completely blank (no login screen) on some browsers
- Fix badge count resetting to 0 and other small badge update races
- Fix stream uptime sorting for non-US locales
- Fix misleading "No matching Search results" message when nobody you follow is live — now shows "No live channels" with a Browse Following link
- Fix broken thumbnails showing as broken images (falls back to the extension icon)
- Stay logged in through temporary Twitch errors — only signs out when Twitch rejects the token

### Enhancements

- Remember the selected sort filter between popup opens
- Clearer local-install guide with exact Client ID steps and troubleshooting

### Miscellaneous

- A lot of HTML/CSS and JS cleanup
- Internal test tooling (manual debug builds, on-device diagnostics) — not included in the store version

## [1.3.3] - 2024-02-22

### Enhancements

- Updated viewers count style
  - Now it is on right side of stream container and has red "eye" icon
- Updated the scrollbar, so now it will show right away on load without the need to hover over streams

### Miscellaneous

- A lot of HTML/CSS and JS cleanup

## [1.3.2] - 2024-02-14

### Enhancements

- Close settings modal by just clicking outside of the modal content
- Update stream refresh interval when popup is open from 60s to 30s

### Bug Fixes

- Fix navbar "Twitch Live Following" link tooltip getting outlined when focusing the button with tab
- Filter dropdown will only close now with `mousedown` when clicked outside of it, and with `mouseup` when clicked on filter option

### Miscellaneous

- Tweak animation durations

## [1.3.1] - 2024-01-31

### Added

- Added the "Simple view" streams layout option, which hides stream thumbnail images and uptime. You can toggle this setting in the extension's options
- Added the "Copy raid command" button. Adds a copy button next to channel name

### Enhancements

- The navbar is now always visible, even when users are not logged in
- The logout button will hide when the user is not logged in
- Updated search results — now shows link to "Search on Twitch" when showing "No matching Search results found" message
- Updated the uptime tooltip, so now it shows "Live since [date], [time]"

### Bug Fixes

- Pressing 'F' key will now close the settings modal. However, this action will only trigger if you are not focused on an input field within the modal

### Miscellaneous

- Added a link to the release notes for the extension version in the settings
- Made small styling tweaks and cleaned up the code for improved readability

## [1.3.0] - 2024-01-18

### Added

- Added right-click context menu for streams
- Added background stream refresh interval customization (same 5 minute interval by default as before)

### Enhancements

- Updated "Open in new window" settings option — now it will open streams only in normal window instead of old popup it used to open, unless opening stream in player (this applies both when opening normally with player settings option on and from context menu)
- Display extension version in settings
- Added and tweaked animations, for sorting dropdown, context menu and settings modal
- You can now also close settings modal with F key
- Many styling and code changes/tweaks across the whole extension

### Bug Fixes

- Prevent creation of separate elements for titles with HTML-like tags

## [1.2.1] - 2024-01-11

### Fixed

- Fix wrong app token

## [1.2] - 2024-01-10

### Added

- Version 1.2 release — see [compare v1.1...v1.2](https://github.com/yungsamd17/Twitch-Live/compare/v1.1...v1.2)

## [1.1] - 2024-01-04

### Added

- Added option to set badge custom color
- Updated settings options names
- Added info icon with link for player option (example)

[Unreleased]: https://github.com/yungsamd17/Twitch-Live/compare/v1.3.4...HEAD
[1.3.4]: https://github.com/yungsamd17/Twitch-Live/compare/v1.3.3...v1.3.4
[1.3.3]: https://github.com/yungsamd17/Twitch-Live/compare/v1.3.2...v1.3.3
[1.3.2]: https://github.com/yungsamd17/Twitch-Live/compare/v1.3.1...v1.3.2
[1.3.1]: https://github.com/yungsamd17/Twitch-Live/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/yungsamd17/Twitch-Live/compare/v1.2.1...v1.3.0
[1.2.1]: https://github.com/yungsamd17/Twitch-Live/compare/v1.2...v1.2.1
[1.2]: https://github.com/yungsamd17/Twitch-Live/compare/v1.1...v1.2
[1.1]: https://github.com/yungsamd17/Twitch-Live/releases/tag/v1.1
