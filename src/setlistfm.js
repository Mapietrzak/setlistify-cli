import { HttpError } from './errors.js';
import { requestJson } from './http.js';

const BASE_URL = 'https://api.setlist.fm/rest/1.0';

export function createSetlistClient(apiKey) {
  /** GET an endpoint. setlist.fm answers 404 when a search has no results, so that becomes null. */
  async function get(pathname, params = {}) {
    const url = new URL(BASE_URL + pathname);
    for (const [key, value] of Object.entries(params)) {
      if (value != null) url.searchParams.set(key, String(value));
    }
    try {
      return await requestJson(url, {
        service: 'setlist.fm',
        headers: { 'x-api-key': apiKey, Accept: 'application/json' },
      });
    } catch (err) {
      if (err instanceof HttpError && err.status === 404) return null;
      throw err;
    }
  }

  /** Fetch pages of setlists until `max` usable shows are found or the pages run out. */
  async function collectShows(pathname, params, { max, maxPages, keep }) {
    const shows = [];
    for (let page = 1; page <= maxPages && shows.length < max; page++) {
      const data = await get(pathname, { ...params, p: page });
      for (const raw of data?.setlist ?? []) {
        const show = parseSetlist(raw);
        if (keep(show)) shows.push(show);
      }
      if (!data || page * data.itemsPerPage >= data.total) break;
    }
    return shows.slice(0, max);
  }

  return {
    /** Artists matching a name, most relevant first. */
    async searchArtists(name) {
      const data = await get('/search/artists', { artistName: name, sort: 'relevance' });
      return (data?.artist ?? []).map((a) => ({
        mbid: a.mbid,
        name: a.name,
        disambiguation: a.disambiguation ?? '',
      }));
    },

    /** The artist's most recent past shows that have at least one song listed. */
    getRecentShows(mbid, { max = 20, maxPages = 3 } = {}) {
      const today = localIsoDate();
      return collectShows(`/artist/${mbid}/setlists`, {}, {
        max,
        maxPages,
        keep: (show) => show.songs.length > 0 && show.date <= today,
      });
    },

    /** Setlists from other artists at the same venue on the same date (openers, festival acts). */
    getOtherPerformers(show, { maxPages = 3 } = {}) {
      return collectShows('/search/setlists', { venueId: show.venue.id, date: show.eventDate }, {
        max: Infinity,
        maxPages,
        keep: (other) => other.artist.mbid !== show.artist.mbid && other.songs.length > 0,
      });
    },
  };
}

/**
 * Flatten a setlist.fm setlist into the fields the CLI uses.
 * Tapes (intros or walk-on music played from a recording) and unnamed songs are dropped.
 * Covers keep the original artist so they can be found on Spotify.
 */
function parseSetlist(raw) {
  const [day, month, year] = raw.eventDate.split('-');
  const songs = [];

  for (const set of raw.sets?.set ?? []) {
    for (const song of set.song ?? []) {
      const title = song.name?.trim();
      if (!title || song.tape) continue;
      songs.push({
        title,
        artist: song.cover?.name ?? raw.artist.name,
        performer: raw.artist.name,
        isCover: Boolean(song.cover),
        encore: Boolean(set.encore),
      });
    }
  }

  return {
    id: raw.id,
    url: raw.url,
    eventDate: raw.eventDate,
    date: `${year}-${month}-${day}`,
    artist: { mbid: raw.artist.mbid, name: raw.artist.name },
    venue: {
      id: raw.venue.id,
      name: raw.venue.name,
      city: raw.venue.city?.name ?? '',
      country: raw.venue.city?.country?.name ?? '',
    },
    tour: raw.tour?.name ?? '',
    songs,
  };
}

/** Today's date as YYYY-MM-DD in the local time zone. */
function localIsoDate() {
  return new Date().toLocaleDateString('en-CA');
}
