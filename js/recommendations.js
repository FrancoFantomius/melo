import { getPlaceholder } from './ui/placeholders.js';

const RECENCY_HALF_LIFE_DAYS = 45;
const MIN_DATE_MS = Date.parse('1970-01-01T00:00:00Z');

export const HOME_LIMITS = {
  albums: 12,
  artists: 10,
  playlists: 12,
  tracks: 10,
  discoverDailyTracks: 20
};

export const LIKED_SONGS_PLAYLIST = {
  Id: 'liked-songs',
  Name: 'Liked Songs',
  Type: 'LikedSongs',
  IsLikedSongs: true,
  get CoverUrl() {
    return getPlaceholder('favorite');
  }
};

export const DISCOVER_DAILY_PLAYLIST = {
  Id: 'discover-daily',
  Name: 'Discover Daily',
  Type: 'DiscoverDaily',
  IsDiscoverDaily: true,
  get CoverUrl() {
    return getPlaceholder('explore');
  }
};

function getItemDateMs(item, keys) {
  for (const key of keys) {
    const value = key.split('.').reduce((obj, part) => obj?.[part], item);
    const ms = Date.parse(value || '');
    if (!Number.isNaN(ms)) return ms;
  }
  return 0;
}

function getRecencyScore(item, now = Date.now()) {
  const lastActivityMs = getItemDateMs(item, ['UserData.LastPlayedDate', 'DateLastMediaAdded', 'DateCreated', 'PremiereDate']);
  if (!lastActivityMs || lastActivityMs <= MIN_DATE_MS) return 0;

  const ageDays = Math.max(0, (now - lastActivityMs) / 86400000);
  return Math.pow(0.5, ageDays / RECENCY_HALF_LIFE_DAYS);
}

function getFavoriteScore(item) {
  return item?.UserData?.IsFavorite ? 1 : 0;
}

function getPlayScore(item) {
  const playCount = Number(item?.UserData?.PlayCount || 0);
  return Math.min(1, Math.log1p(playCount) / Math.log1p(25));
}

function getCompletionScore(item) {
  const playedPct = Number(item?.UserData?.PlayedPercentage || 0);
  if (!Number.isFinite(playedPct) || playedPct <= 0) return 0;
  return Math.min(1, playedPct / 100);
}

function stableHash(input = '') {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) / 4294967295;
}

function getHomeScore(item, type, now = Date.now(), seed = null) {
  const weights = {
    album: { favorite: 0.25, recency: 0.45, plays: 0.2, completion: 0, discovery: 0.1 },
    artist: { favorite: 0.3, recency: 0.3, plays: 0.25, completion: 0, discovery: 0.15 },
    playlist: { favorite: 0.15, recency: 0.5, plays: 0.2, completion: 0, discovery: 0.15 },
    track: { favorite: 0.3, recency: 0.25, plays: 0.2, completion: 0.15, discovery: 0.1 },
    discoverTrack: { favorite: 0.12, recency: 0.15, plays: -0.15, completion: -0.08, discovery: 0.96 }
  }[type];

  const seedKey = seed !== null && seed !== undefined ? seed : new Date(now).toISOString().slice(0, 10);
  const hashInput = `${item?.Id || item?.Name || ''}:${seedKey}`;
  return (
    weights.favorite * getFavoriteScore(item) +
    weights.recency * getRecencyScore(item, now) +
    weights.plays * getPlayScore(item) +
    weights.completion * getCompletionScore(item) +
    weights.discovery * stableHash(hashInput)
  );
}

export function pickDiverseItems(items = [], { type, limit, groupBy, seed } = {}) {
  const now = Date.now();
  const ranked = [...items]
    .map(item => ({ item, score: getHomeScore(item, type, now, seed) }))
    .sort((a, b) => b.score - a.score || String(a.item.Name || '').localeCompare(String(b.item.Name || '')));

  const selected = [];
  const groupCounts = new Map();
  const maxPerGroup = type === 'track' || type === 'discoverTrack' ? 2 : 1;

  for (const entry of ranked) {
    const group = groupBy ? groupBy(entry.item) : entry.item.Id;
    const count = groupCounts.get(group) || 0;
    if (group && count >= maxPerGroup) continue;

    selected.push(entry.item);
    if (group) groupCounts.set(group, count + 1);
    if (selected.length >= limit) return selected;
  }

  for (const entry of ranked) {
    if (!selected.includes(entry.item)) selected.push(entry.item);
    if (selected.length >= limit) break;
  }

  return selected;
}

export function getRecommendedTracks(songs = [], limit = HOME_LIMITS.tracks, type = 'track', seed = null) {
  return pickDiverseItems(songs, {
    type,
    limit,
    seed,
    groupBy: song => song.AlbumArtist || song.Artists?.[0] || song.AlbumId || song.Id
  });
}

export function buildHomeRecommendations({ albumsRes, artistsRes, playlistsRes, songsRes }) {
  return {
    albums: { ...albumsRes, Items: pickDiverseItems(albumsRes?.Items, { type: 'album', limit: HOME_LIMITS.albums, groupBy: album => album.AlbumArtist || album.AlbumArtists?.[0]?.Name || album.ArtistItems?.[0]?.Name || album.Id }) },
    artists: { ...artistsRes, Items: pickDiverseItems(artistsRes?.Items, { type: 'artist', limit: HOME_LIMITS.artists }) },
    playlists: { ...playlistsRes, Items: pickDiverseItems(playlistsRes?.Items, { type: 'playlist', limit: HOME_LIMITS.playlists }) },
    songs: { ...songsRes, Items: getRecommendedTracks(songsRes?.Items, HOME_LIMITS.tracks) }
  };
}

// ---------------------------------------------------------------------------
// History-based recommendations
//
// "Because you listened to song A" logic: recent tracks from the local
// playback history act as seeds, and candidate songs are scored by how
// similar they are to those seeds — same artist/album-artist and overlapping
// genres/tags (Jellyfin exposes both on audio items). Songs played very
// recently are excluded so recommendations stay fresh, and seed tracks
// themselves are never recommended (a track's similarity to itself is
// maximal, which would otherwise let a seed dominate its own list even
// once it falls outside the recent-play exclusion window).
// ---------------------------------------------------------------------------

export const HISTORY_RECOMMENDATIONS = {
  seedLimit: 8,                 // max unique recent tracks used as seeds
  recencyHalfLifeDays: 10,      // seed weight decays with this half-life
  repeatPlayBonusCap: 0.5,      // max extra weight for frequently repeated plays
  excludeRecentlyPlayedDays: 7, // candidates played within this window are skipped
  penaltyWindowDays: 30,        // age at which the play-age penalty reaches its mild level
  oldPlayPenalty: 0.9,          // mild penalty for plays older than the ramp window
  recentPlayPenalty: 0.4,       // strong penalty right after the exclusion window
  artistWeight: 1.0,
  tagWeight: 1.3,
  maxPerArtist: 2
};

function getTagUniverse(item) {
  const set = new Set();
  for (const source of [item?.Genres, item?.Tags]) {
    if (Array.isArray(source)) {
      for (const raw of source) {
        const tag = String(raw || '').trim().toLowerCase();
        if (tag) set.add(tag);
      }
    } else if (typeof source === 'string') {
      for (const raw of source.split(/[;,]/)) {
        const tag = raw.trim().toLowerCase();
        if (tag) set.add(tag);
      }
    }
  }
  return set;
}

function getArtistUniverse(item) {
  const set = new Set();
  const add = (value) => {
    const name = String(value || '').trim().toLowerCase();
    if (name) set.add(name);
  };
  if (Array.isArray(item?.Artists)) item.Artists.forEach(add);
  add(item?.AlbumArtist);
  if (Array.isArray(item?.ArtistItems)) item.ArtistItems.forEach(artistItem => add(artistItem?.Name));
  return set;
}

function jaccardSimilarity(setA, setB) {
  if (!setA.size || !setB.size) return 0;
  let intersection = 0;
  for (const value of setA) {
    if (setB.has(value)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

// Similarity between a seed track and a candidate track.
// Returns { artistMatch, tagSimilarity, score } where score combines an
// exact artist match with the Jaccard overlap of genres+tags.
export function getTrackSimilarity(seed, candidate) {
  const seedArtists = getArtistUniverse(seed);
  let artistMatch = 0;
  if (seedArtists.size > 0) {
    const candidateArtists = getArtistUniverse(candidate);
    for (const artist of seedArtists) {
      if (candidateArtists.has(artist)) {
        artistMatch = 1;
        break;
      }
    }
  }

  const tagSimilarity = jaccardSimilarity(getTagUniverse(seed), getTagUniverse(candidate));
  const { artistWeight, tagWeight } = HISTORY_RECOMMENDATIONS;

  return {
    artistMatch,
    tagSimilarity,
    score: artistMatch * artistWeight + tagSimilarity * tagWeight
  };
}

function getSeedWeight(entry, now) {
  const { recencyHalfLifeDays, repeatPlayBonusCap } = HISTORY_RECOMMENDATIONS;
  const playedAt = Number(entry.playedAt) || now;
  const ageDays = Math.max(0, (now - playedAt) / 86400000);
  const recency = Math.pow(0.5, ageDays / recencyHalfLifeDays);
  const playCount = Math.max(1, Number(entry.playCount) || 1);
  const repeatBonus = 1 + Math.min(repeatPlayBonusCap, (playCount - 1) * 0.1);
  return recency * repeatBonus;
}

// Play-age penalty for candidates that were played before but are old enough
// to be considered again. Instead of jumping between two fixed values at the
// window edge (which made a track played 31 days ago outrank one played 29
// days ago), the penalty ramps smoothly from `recentPlayPenalty` just past
// the exclusion window to `oldPlayPenalty` at `penaltyWindowDays`, using a
// smoothstep curve so both ends are C¹-continuous. Beyond the ramp window it
// stays flat at `oldPlayPenalty`.
export function getPlayAgePenalty(lastPlayedAt, now = Date.now()) {
  const { excludeRecentlyPlayedDays, penaltyWindowDays, recentPlayPenalty, oldPlayPenalty } = HISTORY_RECOMMENDATIONS;
  const ageDays = Math.max(0, (now - Number(lastPlayedAt || now)) / 86400000);

  if (ageDays <= excludeRecentlyPlayedDays) return recentPlayPenalty;
  if (ageDays >= penaltyWindowDays) return oldPlayPenalty;

  const t = (ageDays - excludeRecentlyPlayedDays) / (penaltyWindowDays - excludeRecentlyPlayedDays);
  const smooth = t * t * (3 - 2 * t); // smoothstep: 3t² - 2t³
  return recentPlayPenalty + (oldPlayPenalty - recentPlayPenalty) * smooth;
}

// Builds the "Recommended Songs" list from the local playback history.
// `history` comes from player/history.js, `candidates` is the fetched song
// pool (with Genres/Tags). Returns up to `limit` tracks; if no seeds are
// available the result is empty so callers can fall back to the classic
// scoring. Otherwise the list is always topped up with the legacy scorer so
// the section never ends up sparse.
export function buildHistoryRecommendations({ history = [], candidates = [], limit = HOME_LIMITS.tracks, now = Date.now() } = {}) {
  if (!Array.isArray(candidates) || candidates.length === 0) return [];

  const { seedLimit, excludeRecentlyPlayedDays, maxPerArtist } = HISTORY_RECOMMENDATIONS;

  // Seeds: unique tracks from the history, most recent first.
  const seeds = [];
  const seenSeedIds = new Set();
  for (const entry of history) {
    if (!entry?.id || seenSeedIds.has(entry.id)) continue;
    seenSeedIds.add(entry.id);
    seeds.push({ entry, weight: getSeedWeight(entry, now) });
    if (seeds.length >= seedLimit) break;
  }
  if (seeds.length === 0) return [];

  // Map candidates by id so seeds can borrow fresh metadata from the pool.
  const candidateById = new Map();
  for (const candidate of candidates) {
    const id = candidate?.Id || candidate?.id;
    if (id) candidateById.set(String(id), candidate);
  }

  // Last-played timestamp per track id (history is most-recent-first).
  const lastPlayedById = new Map();
  for (const entry of history) {
    if (entry?.id && !lastPlayedById.has(entry.id)) {
      lastPlayedById.set(entry.id, Number(entry.playedAt) || 0);
    }
  }

  const excludeBefore = now - excludeRecentlyPlayedDays * 86400000;

  // Tracks played inside the exclusion window never appear in history-based
  // recommendations, neither through similarity nor through the filler.
  const recentlyPlayedIds = new Set();
  for (const [id, lastPlayedAt] of lastPlayedById) {
    if (lastPlayedAt >= excludeBefore) recentlyPlayedIds.add(id);
  }

  const scored = [];
  for (const candidate of candidates) {
    const candidateId = String(candidate?.Id || candidate?.id || '');
    if (!candidateId) continue;

    // Skip seed tracks: they are the query side of the similarity match, so
    // recommending one would mean suggesting a song the user just heard.
    if (seenSeedIds.has(candidateId)) continue;

    const lastPlayedAt = lastPlayedById.get(candidateId);
    if (recentlyPlayedIds.has(candidateId)) continue;

    let score = 0;
    for (const { entry, weight } of seeds) {
      // Prefer fresh pool metadata for the seed itself when available.
      const seedMeta = candidateById.get(entry.id) || entry;
      const similarity = getTrackSimilarity(seedMeta, candidate);
      if (similarity.score > 0) score += weight * similarity.score;
    }
    if (score <= 0) continue;

    if (lastPlayedAt !== undefined) {
      score *= getPlayAgePenalty(lastPlayedAt, now);
    }

    scored.push({ candidate, score });
  }

  scored.sort((a, b) => b.score - a.score
    || String(a.candidate.Name || '').localeCompare(String(b.candidate.Name || '')));

  // Diversity: at most `maxPerArtist` tracks from the same artist.
  const selected = [];
  const groupCounts = new Map();
  for (const { candidate } of scored) {
    const group = candidate.AlbumArtist || candidate.Artists?.[0] || candidate.AlbumId || candidate.Id;
    const count = groupCounts.get(group) || 0;
    if (count >= maxPerArtist) continue;
    selected.push(candidate);
    groupCounts.set(group, count + 1);
    if (selected.length >= limit) return selected;
  }

  // Top up with the classic home scoring so the section stays full,
  // skipping tracks already selected or played too recently.
  const selectedIds = new Set(selected.map(track => String(track.Id || track.id)));
  const fillerPool = candidates.filter(candidate => {
    const id = String(candidate?.Id || candidate?.id || '');
    return !selectedIds.has(id) && !recentlyPlayedIds.has(id) && !seenSeedIds.has(id);
  });
  const filler = getRecommendedTracks(fillerPool, limit - selected.length);

  return [...selected, ...filler];
}
