import '@francofantomius/material-components/dialog';

import { getPlaybackHistory, clearPlaybackHistory } from '../../player/history.js';
import { getItemCached, getArtworkUrl } from '../../jellyfin/client.js';
import { bindTrackRows } from './common.js';
import { getTranslation, getActiveLanguageCode } from '../../i18n.js';
import { getPlaceholder } from '../placeholders.js';

// How many rows get their cover art enriched from the Jellyfin item cache.
// History can hold up to 500 entries; enriching all of them on every visit
// would flood the network, so only the most recent ones are resolved.
const ENRICH_LIMIT = 100;
const ENRICH_CONCURRENCY = 4;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatPlayedTime(timestamp) {
  try {
    return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch (err) {
    return '';
  }
}

function dayKey(timestamp) {
  const d = new Date(timestamp);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

// Human-readable label for a day group: "Today", "Yesterday" or a
// locale-aware date (with year when it differs from the current one).
function formatDayLabel(timestamp) {
  const d = new Date(timestamp);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfDay = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfDay) / 86400000);

  if (diffDays === 0) return getTranslation('Today');
  if (diffDays === 1) return getTranslation('Yesterday');

  const lang = getActiveLanguageCode() || 'en';
  const options = d.getFullYear() !== now.getFullYear()
    ? { day: 'numeric', month: 'long', year: 'numeric' }
    : { day: 'numeric', month: 'long' };
  try {
    return new Intl.DateTimeFormat(lang, options).format(d);
  } catch (err) {
    return d.toLocaleDateString();
  }
}

function entryToTrack(entry) {
  return {
    Id: entry.id,
    Name: entry.Name,
    Artists: Array.isArray(entry.Artists) ? entry.Artists : [],
    Album: entry.Album || '',
    AlbumId: entry.AlbumId || ''
  };
}

function renderHistoryRowHTML(entry, index) {
  const artists = (entry.Artists || []).join(', ') || entry.AlbumArtist || '';
  const playCount = Number(entry.playCount) || 0;
  const playCountHTML = playCount > 1
    ? `<div class="history-playcount-cell"><span class="history-playcount" title="${escapeHtml(getTranslation('Played'))}: ${playCount}">&times;${playCount}</span></div>`
    : '<div class="history-playcount-cell"></div>';

  return `
    <div class="track-row history-row" data-track-id="${entry.id}" data-index="${index}">
      <span class="track-num"></span>
      <div class="track-info">
        <img src="${getPlaceholder('song')}" onerror="this.onerror=null; this.src=window.getPlaceholder ? window.getPlaceholder('song') : '${getPlaceholder('song')}';" data-placeholder-type="song" class="track-cover" alt="Cover">
      </div>
      <div class="track-main" style="overflow: hidden;">
        <div style="font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(entry.Name || 'Unknown')}</div>
        <div style="font-size: 12px; color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(artists)}</div>
      </div>
      <div class="track-album" style="color: var(--text-secondary); font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(entry.Album || '')}</div>
      ${playCountHTML}
      <div class="track-duration history-time">${formatPlayedTime(entry.playedAt)}</div>
    </div>
  `;
}

function renderHistoryListHTML(entries) {
  const tracks = entries.map(entryToTrack);
  let currentKey = null;
  const parts = [];

  entries.forEach((entry, index) => {
    const key = dayKey(entry.playedAt || Date.now());
    if (key !== currentKey) {
      currentKey = key;
      parts.push(`<div class="history-day-header">${escapeHtml(formatDayLabel(entry.playedAt))}</div>`);
    }
    parts.push(renderHistoryRowHTML(entry, index));
  });

  return { html: parts.join(''), tracks };
}

// Resolves cover artwork for the most recent rows from the Jellyfin item
// cache (stale-while-revalidate), updating rows in place as items arrive.
async function enrichHistoryRows(container, entries) {
  const rows = Array.from(container.querySelectorAll('.history-row')).slice(0, ENRICH_LIMIT);
  let next = 0;

  async function worker() {
    while (next < rows.length) {
      const idx = next++;
      const row = rows[idx];
      const entry = entries[idx];
      if (!entry || !row.isConnected) continue;
      try {
        const item = await getItemCached(entry.id);
        if (!item || !row.isConnected) continue;
        const img = row.querySelector('.track-cover');
        if (img) {
          img.src = getArtworkUrl(item, 'Primary', 100, 'song');
        }
      } catch (err) {
        // Keep the placeholder cover when an item can't be resolved.
      }
    }
  }

  await Promise.all(Array.from({ length: ENRICH_CONCURRENCY }, () => worker()));
}

function bindClearHistory(container) {
  const clearBtn = container.querySelector('#btn-clear-history');
  const dialog = container.querySelector('#history-clear-dialog');
  if (!clearBtn || !dialog) return;

  dialog.headline = getTranslation('Clear playback history?');

  clearBtn.addEventListener('click', () => {
    dialog.open = true;
  });

  dialog.querySelector('.history-dialog-cancel')?.addEventListener('click', () => {
    dialog.open = false;
  });

  dialog.querySelector('.history-dialog-confirm')?.addEventListener('click', async () => {
    await clearPlaybackHistory();
    dialog.open = false;
    renderHistoryView(container);
  });
}

export function renderHistoryView(container) {
  const entries = getPlaybackHistory();
  const { html: listHTML, tracks } = entries.length > 0 ? renderHistoryListHTML(entries) : { html: '', tracks: [] };

  container.innerHTML = `
    <div class="view-section">
      <div class="history-header">
        <h2 class="section-title" data-i18n>History</h2>
        ${entries.length > 0 ? `<md-icon-button id="btn-clear-history" variant="standard" icon="delete_sweep" aria-label="${escapeHtml(getTranslation('Clear history'))}" tooltip-position="bottom"></md-icon-button>` : ''}
      </div>
      <div id="history-list" class="tracks-list">
        ${entries.length > 0 ? listHTML : `
          <div style="display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 40px 16px; text-align: center; color: var(--text-secondary);">
            <md-icon name="history" size="48" style="opacity: 0.4;"></md-icon>
            <div data-i18n>No playback history yet.</div>
            <div style="font-size: 13px; color: var(--text-muted);" data-i18n>Songs you play will appear here with the dates you listened to them.</div>
          </div>
        `}
      </div>
    </div>

    <md-dialog id="history-clear-dialog" icon="delete_sweep">
      <span data-i18n>This will remove all songs from your playback history. This action cannot be undone.</span>
      <div slot="actions">
        <md-button variant="text" class="history-dialog-cancel"><span data-i18n>Cancel</span></md-button>
        <md-button variant="filled" class="history-dialog-confirm"><span data-i18n>Clear history</span></md-button>
      </div>
    </md-dialog>
  `;

  if (entries.length === 0) return;

  const listEl = container.querySelector('#history-list');
  bindTrackRows(listEl, tracks);
  bindClearHistory(container);
  enrichHistoryRows(container, entries);
}