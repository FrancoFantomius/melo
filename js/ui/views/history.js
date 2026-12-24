import { getTranslation } from '../../i18n.js';
import { renderTrackRowHTML, bindTrackRows } from './common.js';
import { registerTracksFavoriteStatus } from '../../player/likes.js';
import { getPlaybackHistory, removePlaybackHistoryEntry, initPlaybackHistory, isPlaybackHistoryLoaded } from '../../player/history.js';
import { getItemCached, getArtworkUrl } from '../../jellyfin/client.js';

// How many rows get their cover art enriched from the Jellyfin item cache.
// History can hold up to 500 entries; enriching all of them on every visit
// would flood the network, so only the most recent ones are resolved.
const ENRICH_LIMIT = 100;
const ENRICH_CONCURRENCY = 4;

// Same formatting as the shared track-row renderer (ticks -> h:mm:ss / m:ss).
function formatDurationFromTicks(ticks) {
  const durationSec = Math.floor((Number(ticks) || 0) / 10000000);
  const hours = Math.floor(durationSec / 3600);
  const mins = Math.floor((durationSec % 3600) / 60);
  const secs = durationSec % 60;
  return hours > 0
    ? `${hours}:${mins < 10 ? '0' : ''}${mins}:${secs < 10 ? '0' : ''}${secs}`
    : `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

// History entries only store basic metadata, so covers can't be resolved from
// them directly (getArtworkUrl needs image tags) and older entries predate the
// persisted RunTimeTicks. Resolve the full items from the Jellyfin cache
// (stale-while-revalidate) and patch the rows in place as they arrive.
async function enrichHistoryRows(container, entries) {
  const rows = Array.from(container.querySelectorAll('.track-row.history-row')).slice(0, ENRICH_LIMIT);
  let next = 0;

  async function worker() {
    while (next < rows.length) {
      const idx = next++;
      const row = rows[idx];
      const entry = entries[idx];
      if (!entry || !row.isConnected) continue;
      // Podcast episodes are not Jellyfin items; their cover comes from the feed.
      if (entry.isPodcastEpisode || entry.enclosureUrl) continue;
      try {
        const item = await getItemCached(entry.id);
        if (!item || !row.isConnected) continue;

        const img = row.querySelector('.track-cover');
        if (img) img.src = getArtworkUrl(item, 'Primary', 100, 'song');

        // Fill the duration for entries recorded before RunTimeTicks was stored.
        const ticks = Number(item.RunTimeTicks) || 0;
        const durEl = row.querySelector('.track-duration');
        if (durEl && ticks > 0 && !(Number(entry.RunTimeTicks) > 0)) {
          durEl.textContent = formatDurationFromTicks(ticks);
        }
      } catch (err) {
        // Keep the placeholder cover / stored duration when an item can't be resolved.
      }
    }
  }

  await Promise.all(Array.from({ length: ENRICH_CONCURRENCY }, () => worker()));
}

// Maps a history entry back to something the shared track-row renderer and
// the audio engine understand. Podcast episodes are not Jellyfin items, so
// they carry the fields needed to play them straight from the enclosure URL.
function entryToTrack(entry) {
  const isPodcast = Boolean(entry.isPodcastEpisode || entry.enclosureUrl);
  const durationSec = isPodcast ? (Number(entry.duration) || 0) : 0;

  return {
    Id: entry.id,
    Name: entry.Name || entry.name || '',
    Artists: Array.isArray(entry.Artists) ? entry.Artists : [],
    Album: isPodcast ? (entry.showTitle || '') : (entry.Album || ''),
    RunTimeTicks: isPodcast ? durationSec * 10000000 : (Number(entry.RunTimeTicks) || 0),
    ...(isPodcast ? {
      isPodcastEpisode: true,
      enclosureUrl: entry.enclosureUrl || '',
      image: entry.image || '',
      showTitle: entry.showTitle || '',
      duration: durationSec
    } : {})
  };
}

function renderEmptyStateHTML() {
  return `
    <div style="display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 40px 16px; text-align: center; color: var(--text-secondary);">
      <md-icon name="history" size="48" style="opacity: 0.4;" aria-hidden="true"></md-icon>
      <div data-i18n>No playback history yet.</div>
      <div style="font-size: 13px; color: var(--text-muted);" data-i18n>Songs and podcast episodes you play will appear here.</div>
    </div>
  `;
}

// Adds the extra per-row control that only history needs: a button that
// removes this song/episode from the playback history.
function attachHistoryRemoveButton(row, entry) {
  const removeBtn = document.createElement('md-icon-button');
  removeBtn.className = 'btn-history-remove';
  removeBtn.setAttribute('variant', 'standard');
  removeBtn.setAttribute('icon', 'delete');
  removeBtn.setAttribute('aria-label', getTranslation('Remove from history'));
  removeBtn.setAttribute('data-i18n-aria-label', 'Remove from history');
  removeBtn.addEventListener('click', async (event) => {
    event.stopPropagation();
    event.preventDefault();
    await removePlaybackHistoryEntry(entry.id);
    updateHistoryUI();
  });

  const removeCell = document.createElement('div');
  removeCell.className = 'track-action-remove';
  removeCell.setAttribute('style', 'display: flex; justify-content: center; align-items: center;');
  removeCell.appendChild(removeBtn);
  row.appendChild(removeCell);
}

function updateHistoryUI() {
  const container = document.getElementById('history-list');
  if (!container) return;

  const entries = getPlaybackHistory();
  if (!entries.length) {
    container.innerHTML = renderEmptyStateHTML();
    return;
  }

  const tracks = entries.map(entryToTrack);
  container.innerHTML = tracks.map((track, index) => renderTrackRowHTML(track, index)).join('');

  registerTracksFavoriteStatus(tracks);
  bindTrackRows(container, tracks);

  container.querySelectorAll('.track-row').forEach((row, index) => {
    const entry = entries[index];
    if (!entry) return;

    // Distinct grid template (see .track-row.history-row in views.css).
    row.classList.add('history-row');

    // Podcast covers come from RSS feeds, not Jellyfin: point the row image
    // straight at the feed artwork (the img onerror still falls back).
    if (entry.isPodcastEpisode || entry.enclosureUrl) {
      const cover = row.querySelector('.track-cover');
      const imageUrl = String(entry.image || '').trim();
      if (cover && imageUrl) cover.src = imageUrl;
    }

    attachHistoryRemoveButton(row, entry);
  });

  enrichHistoryRows(container, entries);
}

// The history store can change while this view is open (e.g. a track played
// from the list itself). Bind the refresh listener once; updateHistoryUI is a
// no-op whenever the list is not in the DOM.
let historyChangedListenerBound = false;
function ensureHistoryChangedListener() {
  if (historyChangedListenerBound) return;
  historyChangedListenerBound = true;
  window.addEventListener('melo_history_changed', () => updateHistoryUI());
}

export function renderHistoryView(container) {
  container.innerHTML = `
    <div class="view-section">
      <div class="history-header">
        <h2 class="section-title" data-i18n>History</h2>
      </div>
      <div id="history-list" class="tracks-list"></div>
    </div>
  `;

  updateHistoryUI();
  ensureHistoryChangedListener();

  // The history store loads asynchronously after the view renders; refresh
  // once it resolves so a direct page load does not stay stuck on the empty state.
  if (!isPlaybackHistoryLoaded()) {
    initPlaybackHistory().then(() => updateHistoryUI());
  }
}