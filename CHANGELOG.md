# Changelog

## [1.2.0] - 2026-12-24

### Added
- **Playback History**: local playback history store (`js/player/history.js`) recording every successful track start in IndexedDB (up to 500 entries, debounced persistence) with metadata, play counts and timestamps — powering recommendations even for offline/locally played tracks.
- **History Page**: new `history.html` view with day-grouped rows ("Today" / "Yesterday" / locale-aware dates), play-count badges, capped cover-art enrichment from the Jellyfin item cache, and a clear-history confirmation dialog (`md-dialog`); reachable from the account menu overview slot.
- **History-Based Recommendations**: "because you listened to X" recommender on Home — recent history tracks act as seeds, candidates scored by artist match plus Jaccard overlap of genres/tags, with recency-weighted seeds, repeat-play bonus, recently-played exclusion (7 days), play-age penalties, per-artist diversity cap, and classic-scorer top-up so the section never ends up sparse.
- **Tag-Aware Song Pool**: `getSongsWithTagsCached` fetches Home song candidates with Genres/Tags for similarity matching, with graceful fallback to the plain query.
- **Settings Modal Redesign (M3)**: migrated settings controls to Material components — theme selection as `md-segmented-button-set` (icons hidden on mobile), WiFi/mobile streaming quality as `md-radio-group`, force-transcode and podcast-search toggles as `md-switch`, plus a new language picker modal (`md-radio-group`) opened from an outlined button showing the active language.

### Fixed
- **Self-Recommendation Gap**: seed tracks are now excluded from history-based candidates and the filler pool, so a track can never recommend itself once it ages past the recent-play exclusion window.
- **Play-Age Penalty Discontinuity**: replaced the step-function penalty (×0.4 inside 30 days, ×0.9 outside) with a smoothstep ramp between `recentPlayPenalty` and `oldPlayPenalty`, removing the ranking cliff at the window edge.
- **Client Version Drift**: `APP_VERSION` in the Jellyfin client was stale at `1.0.3`; now synced with the release version.
- **Missing History Translation Key**: the history empty-state string referenced in code was absent from all locale files; added and synchronized across all 8 supported languages.

### Changed
- **Translations**: added 8 History-related keys and synchronized them across all 8 supported languages (`de`, `en`, `es`, `fr`, `it`, `ja`, `pt`, `zh`).
- **Mobile Modals**: modals now render full-screen on mobile with safe-area padding so content stays clear of the status bar / home indicator.
- **Mini Player Progress Bar**: thin progress line at the bottom of the mini player, shown on mobile where the full timeline is hidden and synced with playback position.
- **Mini Player Tap Handling**: tapping the mini player bar or its left area only opens the expanded player when the target isn't an interactive control; custom elements (`md-icon-button`, `md-button`, `md-segmented-button`) and the timeline are explicitly excluded.
- **Account Menu Stacking**: header is lifted above the player and bottom nav while the account menu overlay is open on mobile.
- Version bumped to `1.2.0`.
- Service worker cache upgraded to `melo-v1.2.0`.

## [1.1.0] - 2026-11-07

### Added
- **Local SVG Icons System**: Migrated icon system from webfont subsets to standalone local SVG icons in `public/img/M3icons/` with an optimized runtime caching helper (`js/ui/icons.js`) and icon downloader script (`scripts/download-m3-icons.js`).
- **Playlist Management & Admin Controls**: Redesigned playlist creation and editing modals adhering to Material Design 3 guidelines:
  - Added support for playlist cover image upload and live preview.
  - Added playlist public sharing toggles with administrator privilege checks and fallback indicators.
  - Added playlist details editing with input validation.
  - Expanded Jellyfin client API with `updatePlaylist` and `uploadPlaylistImage`.

### Changed
- **Account Menu**: Refactored the sign-out button to use standard Material Design components for consistency.
- **Player & Modals UI**: Enhanced player layout, queue controls, podcast views, and modal styling using `@francofantomius/material-components`.
- **Translations**: Added and synchronized missing translation keys for playlist management and administrator permission notices across all 8 supported languages (`de`, `en`, `es`, `fr`, `it`, `ja`, `pt`, `zh`).
- Version bumped to `1.1.0`.
- Service worker cache upgraded to `melo-v1.1.0`.
- Fixed timescroll sinusoid.

## [1.0.4] - 2026-09-25

### Changed
- **Keyboard Shortcuts**: Added modifier key checks (`Ctrl`, `Meta`, `Alt`) to avoid triggering the global spacebar play/pause shortcut when modifier combinations are pressed.
- **Dependencies & Components**:
  - Updated `@francofantomius/material-components` to `^1.3.0`.
  - Updated `vite` to `^8.3.0`.
  - Updated `hls.js` to `^1.7.3`.
  - Updated `@fontsource-variable/material-symbols-outlined` to `^5.3.6`.
  - Updated Material Symbols icon subsetting tracking for `leading` and `trailing` glyphs.
- Version bumped to `1.0.4`.
- Service worker cache upgraded to `melo-v1.0.4`.

## [1.0.3] - 2026-09-10

### Added
- **Jellyfin SDK Integration**: Migrated Jellyfin backend integration to the official `@francofantomius/jellyfin` SDK (`^0.4.1`), adding full dual-compatibility for Jellyfin v10.x.x and v12.
  - Replaced bespoke client requests, caching, and storage modules with `JellyfinClient`, `IndexedDBCacheAdapter`, `LocalStorageAdapter`, and `OfflineStorageManager`.
  - Moved podcast sync logic to `js/podcasts/sync.js`.
- **Marquee Track Title Scrolling**: Implemented smooth horizontal marquee animation for overflowing song titles in both the mini player and expanded player views.
- **Account Navigation**: Added a dedicated Account navigation item to both the sidebar and mobile bottom navigation.
- **Icon Glyphs Tracking**: Added `fonts/icons.txt` tracking and enhanced `scripts/subset-icons.js` for Material Symbols font subsetting.

### Changed
- **Rewind Duration**: Replaced the 15-second skip back with a 10-second rewind control (`replay_10`), updating tooltips, button labels, and localized translations across all 8 supported languages.
- **Player State & Queue Persistence**: Hardened queue and playback state caching using IndexedDB with automated storage clearance upon user re-authentication.
- **Playback & Audio Streaming**: Improved stream error handling and audio lifecycle management in `js/player/stream.js`.
- **Filter Chips Layout**: Unified filter pills to display and scroll on a single horizontal row across home and browse views.
- Version bumped to `1.0.3`.
- Service worker cache upgraded to `melo-v1.0.3`.

## [1.0.2] - 2026-09-02

### Security
- **XSS Sanitization**: comprehensive HTML escaping and safe DOM construction across search results, recent search history, quick-search dropdown, album details, artist details, and podcast discovery views to prevent cross-site scripting vulnerabilities.
- **Cryptographic Device ID Generation**: replaced pseudo-random `Math.random()` device identifier generation with cryptographically secure random values via Web Crypto API (`crypto.getRandomValues`).
- **Session Expiration & Unauthorized Handling**: added automated session clearance and redirect handling (`handleUnauthorized`) on Jellyfin HTTP 401 responses, notifying users and prompting for re-authentication on `login.html?expired=1`.
- **Authentication Guard Hardening**: strengthened route authentication checks in `auth-guard.js` to strictly verify valid `accessToken` presence alongside login status.
- **Safe Logging & Error Formatting**: replaced unescaped template string interpolations in console warning outputs with parameterized logging arguments to prevent potential log injection and accidental object disclosure.

### Changed
- Version bumped to `1.0.2`.
- Service worker cache upgraded to `melo-v1.0.2`.

## [1.0.1] - 2026-09-01

### Added
- **HLS Audio Streaming**: integrated `hls.js` for adaptive bitrate audio streaming with Jellyfin HLS endpoints (`master.m3u8`), automatic error recovery, and direct stream fallback.

### Changed
- **Audio Engine & Playback Stability**: unified persistent single `<audio>` element across the session to prevent mobile browsers from revoking background playback exemptions during track transitions.
- **Podcast Episodes & Queue Handling**: fixed podcast episode selection and improved queue operations for podcast feeds.
- **Theme & Header Styling**: enhanced theme switching with dynamic `<meta name="theme-color">` synchronization, dark/light root document classes, and inline initialization to prevent theme flickering on page load.
- Version bumped to `1.0.1`.

## [1.0.0] - 2026-08-26

### Added
- **Material Design 3 migration**: overhauled application layout, navigation, and components using `@francofantomius/material-components` and Material Design 3 tokens.
  - Rebuilt top app bar, navigation drawer, navigation rail, and bottom navigation bar with MD3 component standards.
  - Implemented responsive transitions between navigation rails on desktop/tablet and bottom navigation on mobile.
- **Material Symbols font subsetting**: introduced a custom build step (`scripts/subset-icons.js` and `npm run optimize`) that scans the codebase for used Material Symbols and subsets the font to only include referenced glyphs, drastically reducing font asset payload size.
- **PWA storage persistence**: integrated the Persistent Storage API (`navigator.storage.persist`) to protect downloaded audio tracks, podcast episodes, and IndexedDB caches from browser eviction.
- **Screen Wake Lock**: integrated the Screen Wake Lock API (`navigator.wakeLock`) to keep the display active during playback and lyrics display when desired.
- **Enhanced Web App Manifest**: expanded `manifest.json` with app shortcuts (Search, Downloads, Podcasts, Favorites), share target support, and high-resolution icons (192x192, 512x512, SVG).
- **Theme & asset placeholders**: added a complete suite of theme-aware (light/dark) SVG and PNG placeholder assets for albums, artists, explore, favorites, podcasts, radio, and songs (`js/ui/placeholders.js`).
- **Translation verification tool**: added `npm run check:i18n` (`scripts/check-translations.js`) to scan the codebase for translation keys and verify parity across all 8 supported languages.
- **Revamped legal pages**: redesigned Privacy Policy (`privacy.html`) and Terms of Service (`terms.html`) with dedicated Material styling (`css/legal.css`).
- **Typography update**: integrated `@fontsource-variable/roboto-flex` variable font for modern typography rendering across all views.

### Changed
- **Player & queue overhaul**:
  - Rebuilt mini-player and expanded player controls using Material Design 3 components, accessible button labels, and responsive sliders.
  - Queue drawer redesign with smooth reordering, clear/remove actions, active track indicators, and optimized memoized rendering.
  - Hardened background audio playback and state persistence against mobile suspension and lock-screen interruptions.
- **Podcast discovery & browsing**: refreshed podcast carousels, responsive episode lists, year filters, and discovery page layouts.
- **Service worker caching**: optimized `sw.js` cache strategies to pre-cache font subsets, multi-language bundles, and handle offline routing reliably.
- Version bumped to `1.0.0`.

## [0.8.0] - 2026-08-15

### Added
- **Track actions**: added dedicated "Add to Queue" and "Add to Playlist" buttons directly on track rows with temporary checkmark feedback when queued.
- **Batch playlist addition**: added an "Add to Playlist" button to the multi-track selection toolbar in album and playlist views.
- **Dynamic lyrics visibility**: the player dynamically checks track lyrics availability via the Jellyfin API and only shows the lyrics button when lyrics exist, caching results to minimize requests.
- **Keyboard shortcuts**: press the `Space` bar anywhere (outside input fields) to toggle play and pause.
- **Synchronous offline stream resolution**: added offline cache pre-warming (`warmOfflineCache`) and synchronous download checks (`isTrackDownloadedSync`, `getDownloadedBlobUrlSync`) to eliminate delay when initiating playback of downloaded tracks.
- **Offline lyrics persistence**: saved offline tracks now preserve the `hasLyrics` flag for offline lyrics handling.
- **Clean script**: added `npm run clean` (`git clean -fdX`) to wipe all `.gitignore`-matched build artifacts and dependencies.
- **i18n**: added translations for "Add to Queue" across all 8 supported languages.

### Changed
- **Audio engine simplifications**: removed the complex `AudioContext` destination bridge and forced cross-origin attribute on the `<audio>` element, preventing CORS-related playback failures with third-party podcast streams while retaining resilient visibility-change playback recovery.
- **Queue drawer performance**: added signature-based memoization to queue drawer rendering to eliminate unnecessary DOM rebuilds and UI stutter during progress updates.
- **SPA search navigation**: global search submissions and dropdown search result selections now utilize smooth client-side history routing (`pushState`) without triggering unnecessary full page reloads.
- **Seeking UI**: fixed progress timer display jitter while actively dragging playback sliders.
- **Track row responsive layout**: refined desktop and mobile grid definitions for track rows to cleanly accommodate queue and playlist actions.
- Version bumped to `0.8.0`.

## [0.7.0] - 2026-08-12

### Added
- **Long-press track selection**: long-press a track row on mobile to enter selection mode.
  Single taps toggle selection instead of playing, and a toolbar appears with select-all,
  clear, add-to-queue, and remove-from-playlist actions.
- **Add to queue**: selected tracks are appended to the end of the current playback queue.
- **Delete playlist from editor**: a "Delete Playlist" button is now available directly
  inside the playlist edit modal.
- **Refresh Discover Daily**: manually regenerate the day's picks with a refresh button
  (label hidden on mobile).
- **Background playback keepalive**: the audio element is attached to a persistent
  `AudioContext` so the tab isn't suspended when the screen locks and auto-advancing
  tracks can call `play()` without tripping autoplay restrictions.
- **i18n**: new strings for "Play" and "Refresh" across all 8 supported languages.

### Changed
- **Player refactor**: `js/player/audio.js` split into focused modules (`state`, `stream`,
  `progress`, `persistence`, `media-session`, `likes`, `background`, `queue`).
- **Modal refactor**: the monolithic `js/ui/modals.js` was split into dedicated modules
  under `js/ui/modals/`.
- **View refactors**: album and podcast views split into small focused modules under
  `js/ui/views/albums/` and `js/ui/views/podcasts/`.
- **Track rows**: removed the per-row "Add to playlist" button in favor of long-press
  selection; mobile layout simplified (fewer columns, check icon for selected rows,
  artist links play the song on touch devices).
- **Discover Daily**: recommendations now accept an optional seed so a refresh produces
  different picks; home page artist limit reduced from 30 to 10.
- **Cache**: added `deleteCachedApiData` and a `force` refresh option for the songs cache.
- **Jellyfin capabilities**: updated the reported supported commands
  (`PlayNext`, `SetRepeatMode`, `SetShuffleQueue`).
- Version bumped to `0.7.0`.

## [0.6.1] - 2026-08-10

### Added
- **Offline downloads**: download tracks and podcast episodes for offline playback.
  - New `Downloads` page (`downloads.html`) with content grouped by album/playlist.
  - Download buttons in the player and on podcast episodes.
  - Batch download of entire albums and playlists with progress reporting.
  - Audio stored in IndexedDB (`MeloOfflineAudio`) and played back from local blobs when offline.
  - The audio engine now resolves downloaded blobs first when a track is available locally.
- **Podcast year filters**: filter a podcast's episode list by publication year via year pills.
- **i18n**: new translations for download-related strings across all 8 supported languages.
- **CI**: build pipeline now runs on Node.js 24.

### Changed
- **Jellyfin client refactor**: the monolithic `js/jellyfin/client.js` was split into focused modules
  (`auth`, `cached`, `favorites`, `http`, `library`, `lyrics`, `media`, `offline`, `playback`,
  `playlists`, `podcasts`) with a thin re-exporting facade in `client.js`.
- **Service worker**: cross-origin requests (Jellyfin API, iTunes discovery, RSS feeds, remote
  artwork) are now bypassed entirely, preventing stale-cache mismatches on dynamic queries.
- **Player**: seeking and session restore now handle downloaded tracks natively; `play()` failures
  are handled gracefully instead of rejecting.
- **README**: fully rewritten with a table of contents, expanded feature list, and page index.
- Version bumped to `0.6.1`.

## [0.6.0] - 2026-08-10

### Added
- **Discover Daily** virtual playlist alongside **Liked Songs**.
- **Home recommendation algorithm** that ranks content by recency, favorites, play count,
  completion, and diversity.
- **Playlist creation and management**: create, rename, set cover art (upload), delete, and
  add/remove tracks directly from the UI.
- **Virtual playlist covers**: dedicated image assets (`discover-daily.svg`, `liked-songs.svg`).

### Changed
- **Internationalization rework**: `i18n.js` rewritten for automatic browser-language detection
  with manual override, a mutation-observer-based translation application, and expanded coverage.
- Refined page titles and descriptions.
- SVG cover artwork adjustments.

## [0.5.3] - 2026-08-09

### Changed
- SVG artwork and asset adjustments.
- Version bumped to `0.5.3`.

## [0.5.2] - 2026-08-09

### Changed
- Refined page titles and descriptions.

## [0.5.1] - 2026-08-09

### Added
- **Internationalization**: initial `i18n` engine with 8 languages and browser-language detection.

### Changed
- **PWA fixes**: manifest and service-worker hardening, version-synced cache naming.
- **Jellyfin API version sync** and Vite major version bump.

## [0.5.0] - 2026-08-09

### Added
- Initial release of Melo: a Jellyfin-powered music player PWA.
  - Jellyfin integration (auth, streaming, library browsing).
  - Audio playback engine with queue, shuffle/repeat, Media Session, synced lyrics, and likes.
  - Albums, Artists, Playlists, Podcasts, Search, and Login views.
  - Podcast & RSS reader with Apple Podcasts directory search and episode progress tracking.
  - Installable PWA with offline support for cached resources and theme switching.
