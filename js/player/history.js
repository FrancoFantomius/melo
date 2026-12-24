import { IndexedDBCacheAdapter } from '@francofantomius/jellyfin';

// Local playback history store.
//
// Every successful track start is recorded here (in addition to the Jellyfin
// server-side playback report) so that recommendations can be built from what
// the user actually listens to, even for offline/played-locally tracks.
//
// Entries are kept in a dedicated IndexedDB database and mirrored in memory
// for synchronous reads during rendering. Writes are debounced.

const HISTORY_DB_NAME = 'MeloPlaybackHistory';
const HISTORY_STORE_NAME = 'history';
const HISTORY_KEY = 'entries';
const MAX_HISTORY_ENTRIES = 500;
const SAVE_DEBOUNCE_MS = 1500;

const historyAdapter = new IndexedDBCacheAdapter(HISTORY_DB_NAME, 1, HISTORY_STORE_NAME);

// Most recent first. Each entry:
// { id, Name, Artists, AlbumArtist, Album, AlbumId, Genres, Tags, playedAt, playCount }
let historyEntries = [];
let loaded = false;
let saveTimer = null;

function normalizeTagList(value) {
  if (!value) return [];
  const list = Array.isArray(value) ? value : String(value).split(/[;,]/);
  const out = [];
  const seen = new Set();
  for (const raw of list) {
    const tag = String(raw || '').trim().toLowerCase();
    if (tag && !seen.has(tag)) {
      seen.add(tag);
      out.push(tag);
    }
  }
  return out;
}

function extractTrackMetadata(track) {
  const artists = Array.isArray(track.Artists)
    ? track.Artists
    : (track.Artist ? [track.Artist] : []);

  return {
    Name: track.Name || track.title || '',
    Artists: artists.map(a => String(a || '').trim()).filter(Boolean),
    AlbumArtist: track.AlbumArtist || '',
    Album: track.Album || '',
    AlbumId: track.AlbumId || '',
    RunTimeTicks: Number(track.RunTimeTicks) || 0,
    Genres: normalizeTagList(track.Genres),
    Tags: normalizeTagList(track.Tags)
  };
}

async function loadHistory() {
  try {
    const stored = await historyAdapter.get(HISTORY_KEY);
    if (Array.isArray(stored)) {
      historyEntries = stored.filter(entry => entry && entry.id);
    }
  } catch (err) {
    console.warn('[PlaybackHistory] Failed to load history:', err);
  } finally {
    loaded = true;
  }
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    historyAdapter.set(HISTORY_KEY, historyEntries).catch((err) => {
      console.warn('[PlaybackHistory] Failed to persist history:', err);
    });
  }, SAVE_DEBOUNCE_MS);
}

// Loads the persisted history. Safe to call multiple times; non-blocking.
export function initPlaybackHistory() {
  if (loaded) return Promise.resolve();
  return loadHistory();
}

// True once the persisted history has been loaded into memory.
export function isPlaybackHistoryLoaded() {
  return loaded;
}

// Flush a pending debounced save when the page unloads (e.g. navigating to
// another HTML page right after a play) so the entry isn't lost.
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
      historyAdapter.set(HISTORY_KEY, historyEntries).catch(() => {});
    }
  });
}

// Records a play start for a track or podcast episode. Fire-and-forget:
// never throws, never blocks.
export function recordPlay(track) {
  try {
    if (!track || typeof track !== 'object') return;
    const id = track.Id || track.id;
    if (!id) return;

    const idStr = String(id);
    const now = Date.now();
    const isPodcast = Boolean(track.isPodcastEpisode || track.enclosureUrl);
    const existingIndex = historyEntries.findIndex(entry => entry.id === idStr);

    if (existingIndex >= 0) {
      const existing = historyEntries[existingIndex];
      existing.playedAt = now;
      existing.playCount = (Number(existing.playCount) || 1) + 1;

      // Refresh metadata when the track object carries more info than before.
      const meta = extractTrackMetadata(track);
      if (meta.Name) existing.Name = meta.Name;
      if (meta.Artists.length > 0) existing.Artists = meta.Artists;
      if (meta.AlbumArtist) existing.AlbumArtist = meta.AlbumArtist;
      if (meta.Album) existing.Album = meta.Album;
      if (meta.AlbumId) existing.AlbumId = meta.AlbumId;
      if (meta.RunTimeTicks > 0) existing.RunTimeTicks = meta.RunTimeTicks;
      if (meta.Genres.length > 0) existing.Genres = meta.Genres;
      if (meta.Tags.length > 0) existing.Tags = meta.Tags;
      if (isPodcast) applyPodcastMetadata(existing, track);

      // Move to front (most recently played first).
      historyEntries.splice(existingIndex, 1);
      historyEntries.unshift(existing);
    } else {
      const entry = {
        id: idStr,
        ...extractTrackMetadata(track),
        playedAt: now,
        playCount: 1
      };
      if (isPodcast) applyPodcastMetadata(entry, track);
      historyEntries.unshift(entry);
    }

    if (historyEntries.length > MAX_HISTORY_ENTRIES) {
      historyEntries.length = MAX_HISTORY_ENTRIES;
    }

    scheduleSave();
    notifyHistoryChanged();
  } catch (err) {
    console.warn('[PlaybackHistory] Failed to record play:', err);
  }
}

// Podcast episodes are not Jellyfin items, so they carry the fields the audio
// engine needs to resolve and play them straight from the enclosure URL.
function applyPodcastMetadata(entry, track) {
  entry.isPodcastEpisode = true;
  entry.enclosureUrl = String(track.enclosureUrl || entry.enclosureUrl || '');
  entry.showTitle = String(track.showTitle || entry.showTitle || '');
  entry.image = String(track.image || entry.image || '');
  entry.duration = Number(track.duration) || entry.duration || 0;
}

// Removes a single song/episode from the history and persists the change.
export async function removePlaybackHistoryEntry(id) {
  const key = String(id || '');
  if (!key) return;
  historyEntries = historyEntries.filter(entry => entry.id !== key);
  scheduleSave();
  notifyHistoryChanged();
}

function notifyHistoryChanged() {
  try {
    window.dispatchEvent(new CustomEvent('melo_history_changed'));
  } catch (err) {
    // ignore
  }
}

// Returns a shallow copy of the history, most recent first.
export function getPlaybackHistory() {
  return [...historyEntries];
}

// Returns the set of track ids played within the last `days` days.
export function getRecentlyPlayedIds(days = 7) {
  const cutoff = Date.now() - days * 86400000;
  const ids = new Set();
  for (const entry of historyEntries) {
    if ((entry.playedAt || 0) >= cutoff) ids.add(entry.id);
  }
  return ids;
}

export async function clearPlaybackHistory() {
  historyEntries = [];
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  try {
    await historyAdapter.delete(HISTORY_KEY);
    notifyHistoryChanged();
  } catch (err) {
    console.warn('[PlaybackHistory] Failed to clear history:', err);
  }
}