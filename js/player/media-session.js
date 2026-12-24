import { getCurrentTrack } from './queue.js';
import { getArtworkUrl, resolveTrackArtworkUrl, trackHasImageTags } from '../jellyfin/client.js';
import { audio, state } from './state.js';

export function setupMediaSessionMetadata(track) {
  if ('mediaSession' in navigator && track) {
    // Declare the real MIME type instead of hardcoding image/png: feed covers
    // are usually JPEG and a wrong hint can make platforms reject the artwork.
    const artworkTypeFor = (url) => /\.(png)(\?|#|$)/i.test(url) ? 'image/png'
      : /\.(webp)(\?|#|$)/i.test(url) ? 'image/webp'
      : /\.(gif)(\?|#|$)/i.test(url) ? 'image/gif'
      : 'image/jpeg';

    const applyMetadata = (artworkUrl) => {
      const artworkType = artworkTypeFor(artworkUrl);
      const artistName = track.Artists && track.Artists.length > 0
        ? track.Artists.join(', ')
        : (track.AlbumArtist || track.artist || track.showTitle || track.podcastTitle || 'Melo');
      const albumName = track.Album || track.album || track.podcastTitle || track.showTitle || 'Melo';

      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.Name || track.title || 'Unknown Title',
        artist: artistName,
        album: albumName,
        artwork: [
          { src: artworkUrl, sizes: '512x512', type: artworkType },
          { src: artworkUrl, sizes: '256x256', type: artworkType },
          { src: artworkUrl, sizes: '192x192', type: artworkType },
          { src: artworkUrl, sizes: '128x128', type: artworkType },
          { src: artworkUrl, sizes: '96x96', type: artworkType }
        ]
      });
    };

    // RSS podcast episodes carry their cover in `image` (absolute feed URL);
    // Jellyfin items use artwork/imageUrl or resolve via getArtworkUrl.
    let artworkUrl = track.artwork || track.imageUrl || '';
    if (!artworkUrl && track.image) {
      try {
        // Resolve to an absolute URL: the system media-notification fetcher
        // cannot reliably handle relative URLs.
        artworkUrl = new URL(track.image, window.location.href).href;
      } catch {
        artworkUrl = track.image;
      }
    }

    const isPodcast = Boolean(track.isPodcastEpisode || track.enclosureUrl);
    const needsAsyncResolve = !artworkUrl && !isPodcast && (track.Id || track.id) && !trackHasImageTags(track);

    if (!artworkUrl) {
      artworkUrl = getArtworkUrl(track, 'Primary', 512) || './img/icons/icon_512x.png';
    }
    applyMetadata(artworkUrl);
    updateMediaSessionPositionState();

    // Tracks without image tags (e.g. played from playback history) resolve to
    // a placeholder above; fetch the real artwork and refresh the metadata once
    // it arrives, as long as this track is still the one playing.
    if (needsAsyncResolve) {
      resolveTrackArtworkUrl(track, 'Primary', 512).then((url) => {
        if (!url) return;
        const current = getCurrentTrack();
        if (current && String(current.Id || current.id) === String(track.Id || track.id)) {
          applyMetadata(url);
        }
      });
    }
  }
}

export function updateMediaSessionState() {
  if ('mediaSession' in navigator) {
    navigator.mediaSession.playbackState = state.isPlaying ? 'playing' : 'paused';
    updateMediaSessionPositionState();
  }
}

export function updateMediaSessionPositionState() {
  if ('mediaSession' in navigator && 'setPositionState' in navigator.mediaSession) {
    const track = getCurrentTrack();
    let effectiveDuration = 0;
    if (track && track.RunTimeTicks) {
      effectiveDuration = track.RunTimeTicks / 10000000;
    } else if (isFinite(audio.duration) && audio.duration > 0) {
      effectiveDuration = audio.duration + state.seekOffset;
    }

    const realCurrentTime = state.seekOffset + (isFinite(audio.currentTime) ? audio.currentTime : 0);

    if (isFinite(effectiveDuration) && effectiveDuration > 0 && isFinite(realCurrentTime) && realCurrentTime >= 0) {
      try {
        const safePosition = Math.min(realCurrentTime, effectiveDuration);
        navigator.mediaSession.setPositionState({
          duration: effectiveDuration,
          playbackRate: audio.playbackRate || 1.0,
          position: safePosition
        });
      } catch (err) {
        console.warn('[Audio Engine] mediaSession.setPositionState error:', err);
      }
    }
  }
}

// Handlers are injected by the engine to avoid an import cycle (the actions
// need to call audio.js primitives like seekTo/playNextTrack).
export function setupMediaSessionHandlers(handlers) {
  if (!('mediaSession' in navigator)) return;

  const actions = {
    play: () => handlers.togglePlayPause(),
    pause: () => handlers.togglePlayPause(),
    previoustrack: () => handlers.playPrevTrack(),
    nexttrack: () => handlers.playNextTrack(),
    seekbackward: (details) => {
      const skipTime = (details && details.seekOffset) || 10;
      const realPosition = state.seekOffset + (isFinite(audio.currentTime) ? audio.currentTime : 0);
      handlers.seekTo(Math.max(0, realPosition - skipTime));
    },
    seekforward: (details) => {
      const skipTime = (details && details.seekOffset) || 10;
      const realPosition = state.seekOffset + (isFinite(audio.currentTime) ? audio.currentTime : 0);
      handlers.seekTo(realPosition + skipTime);
    },
    seekto: (details) => {
      if (details && details.seekTime !== undefined && details.seekTime !== null) {
        handlers.seekTo(details.seekTime);
      }
    },
    stop: () => {
      audio.pause();
      audio.currentTime = 0;
      state.isPlaying = false;
      handlers.notifyUI();
    }
  };

  for (const [action, handler] of Object.entries(actions)) {
    try {
      navigator.mediaSession.setActionHandler(action, handler);
    } catch (err) {
      console.warn(`[Audio Engine] MediaSession action '${action}' not supported:`, err);
    }
  }
}