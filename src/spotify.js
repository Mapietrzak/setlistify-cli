import { HttpError } from './errors.js';
import { requestJson } from './http.js';

const API_URL = 'https://api.spotify.com/v1';
const MAX_TRACKS_PER_REQUEST = 100;

export function createSpotifyClient(accessToken) {
  function call(pathname, { body, ...init } = {}) {
    return requestJson(API_URL + pathname, {
      service: 'Spotify',
      ...init,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  return {
    async searchTracks(query, limit = 5) {
      const params = new URLSearchParams({ q: query, type: 'track', limit: String(limit) });
      const data = await call(`/search?${params}`);
      return data?.tracks?.items ?? [];
    },

    /**
     * Create a playlist for the logged-in user.
     * Uses POST /me/playlists (the only option for Spotify apps created after Feb 2026),
     * falling back to the older /users/{id}/playlists if this app does not have it.
     */
    async createPlaylist({ name, description, isPublic }) {
      const body = { name, description, public: isPublic };
      try {
        return await call('/me/playlists', { method: 'POST', body });
      } catch (err) {
        if (!isUnavailableEndpoint(err)) throw err;
        const me = await call('/me');
        return call(`/users/${encodeURIComponent(me.id)}/playlists`, { method: 'POST', body });
      }
    },

    /**
     * Add tracks in batches of 100 (Spotify's per-request limit).
     * Uses /playlists/{id}/items, falling back to the older /tracks path.
     */
    async addTracks(playlistId, uris) {
      for (let i = 0; i < uris.length; i += MAX_TRACKS_PER_REQUEST) {
        const body = { uris: uris.slice(i, i + MAX_TRACKS_PER_REQUEST) };
        try {
          await call(`/playlists/${playlistId}/items`, { method: 'POST', body });
        } catch (err) {
          if (!isUnavailableEndpoint(err)) throw err;
          await call(`/playlists/${playlistId}/tracks`, { method: 'POST', body });
        }
      }
    },
  };
}

function isUnavailableEndpoint(err) {
  return err instanceof HttpError && (err.status === 403 || err.status === 404);
}
