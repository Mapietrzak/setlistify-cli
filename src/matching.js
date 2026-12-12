/**
 * Lowercase, strip accents and punctuation, and collapse spaces, so
 * "Don't Stop Me Now - Remastered 2011" and "dont stop me now" can be compared.
 * Letters and digits from any script are kept.
 */
export function normalize(text) {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[-:–—()[\]/]/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Find a Spotify track for one setlist song, or null. Covers fall back to the band's own recording. */
export async function findTrack(spotify, song) {
  const track = await findTrackBy(spotify, song.title, song.artist);
  if (track || !song.isCover) return track;
  return findTrackBy(spotify, song.title, song.performer);
}

/**
 * Search from most to least specific query. A result counts only if one of its
 * artists matches and its title matches exactly or contains the wanted title
 * (or the other way round). Exact titles win over partial ones.
 */
async function findTrackBy(spotify, title, artist) {
  const wantedTitle = normalize(title);
  const wantedArtist = normalize(artist);
  if (!wantedTitle) return null;

  const queries = [`track:${title} artist:${artist}`, `${title} ${artist}`, title];

  for (const query of queries) {
    const items = await spotify.searchTracks(query);
    let partial = null;

    for (const item of items) {
      if (!item.artists.some((a) => normalize(a.name) === wantedArtist)) continue;

      const itemTitle = normalize(item.name);
      if (itemTitle === wantedTitle) return item;
      if (!partial && itemTitle && (itemTitle.includes(wantedTitle) || wantedTitle.includes(itemTitle))) {
        partial = item;
      }
    }
    if (partial) return partial;
  }
  return null;
}

/** Match every song, a few searches at a time. Results keep the input order. */
export async function matchSongs(spotify, songs, { concurrency = 4, onProgress } = {}) {
  const results = new Array(songs.length);
  let next = 0;
  let done = 0;

  async function worker() {
    while (next < songs.length) {
      const index = next++;
      results[index] = { song: songs[index], track: await findTrack(spotify, songs[index]) };
      onProgress?.(++done, songs.length);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, songs.length) }, worker));
  return results;
}
