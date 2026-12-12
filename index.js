#!/usr/bin/env node

import { readFileSync } from 'node:fs';
import { parseArgs, styleText } from 'node:util';
import { checkbox, input, select } from '@inquirer/prompts';
import { loadConfig } from './src/config.js';
import { UserError } from './src/errors.js';
import { matchSongs, normalize } from './src/matching.js';
import { createSetlistClient } from './src/setlistfm.js';
import { authorize } from './src/spotify-auth.js';
import { createSpotifyClient } from './src/spotify.js';

const HELP = `
Usage: setlistify [artist] [options]

Build a Spotify playlist from a real concert setlist on setlist.fm.
Anything not given as an option is asked for interactively.

Options:
  -n, --name <name>   Playlist name
      --latest        Use the most recent show and skip all prompts,
                      using defaults for anything not given
      --openers       Include every other performer from the same night
      --no-openers    Include only the main artist
      --public        Make the playlist public (default: private)
  -h, --help          Show this help
  -v, --version       Show the version

Examples:
  setlistify
  setlistify "Arctic Monkeys"
  setlistify "Arctic Monkeys" --latest --no-openers --name "AM Live"
`;

const dim = (text) => styleText('dim', text);
const bold = (text) => styleText('bold', text);
const green = (text) => styleText('green', text);
const yellow = (text) => styleText('yellow', text);

async function main() {
  const { values: options, positionals } = parseArgs({
    allowPositionals: true,
    allowNegative: true,
    options: {
      name: { type: 'string', short: 'n' },
      latest: { type: 'boolean' },
      openers: { type: 'boolean' },
      public: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  });

  if (options.help) return console.log(HELP);
  if (options.version) {
    const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
    return console.log(pkg.version);
  }

  const config = loadConfig();
  const setlistfm = createSetlistClient(config.setlistfmApiKey);

  // 1. Artist
  const query =
    positionals.join(' ').trim() ||
    (await input({ message: 'Artist or band:', validate: (v) => (v.trim() ? true : 'Enter a name.') }));
  const artist = await chooseArtist(setlistfm, query.trim(), options);

  // 2. Show
  const shows = await setlistfm.getRecentShows(artist.mbid);
  if (!shows.length) throw new UserError(`No past setlists with songs found for ${artist.name}.`);
  const show = options.latest ? shows[0] : await chooseShow(shows);
  printSetlist(show);

  // 3. Openers and other performers
  const others = await setlistfm.getOtherPerformers(show);
  const included = [show, ...(await chooseOthers(others, options))];
  const songs = included.flatMap((s) => s.songs);

  // 4. Playlist name
  const defaultName = `${show.artist.name} @ ${show.venue.name} (${show.date})`;
  const name =
    options.name?.trim() ||
    (options.latest ? defaultName : (await input({ message: 'Playlist name:', default: defaultName })).trim()) ||
    defaultName;

  // 5. Spotify
  const token = await authorize({ clientId: config.spotifyClientId, redirectUri: config.redirectUri });
  const spotify = createSpotifyClient(token);

  const results = await matchSongs(spotify, songs, { onProgress: printProgress });
  process.stdout.write('\n');

  const seen = new Set();
  const uris = [];
  const missing = [];
  const duplicates = [];
  for (const { song, track } of results) {
    if (!track) missing.push(song);
    else if (seen.has(track.uri)) duplicates.push(song);
    else {
      seen.add(track.uri);
      uris.push(track.uri);
    }
  }
  if (!uris.length) throw new UserError('None of the songs could be found on Spotify, so no playlist was created.');

  const playlist = await spotify.createPlaylist({
    name,
    description: describe(included),
    isPublic: Boolean(options.public),
  });
  await spotify.addTracks(playlist.id, uris);

  printSummary({ name, playlist, added: uris.length, missing, duplicates });
}

async function chooseArtist(setlistfm, query, options) {
  const artists = await setlistfm.searchArtists(query);
  if (!artists.length) throw new UserError(`No artist called "${query}" found on setlist.fm.`);

  const exact = artists.filter((a) => normalize(a.name) === normalize(query));
  if (exact.length === 1) return exact[0];
  if (options.latest) return exact[0] ?? artists[0];

  const ordered = [...exact, ...artists.filter((a) => !exact.includes(a))].slice(0, 15);
  return select({
    message: 'Which artist?',
    choices: ordered.map((a) => ({
      name: a.disambiguation ? `${a.name} ${dim(`(${a.disambiguation})`)}` : a.name,
      value: a,
      short: a.name,
    })),
  });
}

function chooseShow(shows) {
  return select({
    message: 'Which show?',
    pageSize: 12,
    choices: shows.map((s) => ({
      name: `${s.date}  ${s.venue.name}, ${s.venue.city}`,
      value: s,
      description: [`${s.songs.length} songs`, s.tour].filter(Boolean).join(' · '),
      short: `${s.venue.name} (${s.date})`,
    })),
  });
}

async function chooseOthers(others, options) {
  if (!others.length || options.openers === false) return [];
  if (options.openers) return others;
  if (options.latest) return [];

  return checkbox({
    message: 'Also include songs from other performers that night?',
    choices: others.map((o) => ({ name: `${o.artist.name} ${dim(`(${o.songs.length} songs)`)}`, value: o })),
  });
}

function printSetlist(show) {
  console.log(`\n${bold(show.artist.name)} at ${show.venue.name}, ${show.venue.city} on ${show.date}`);
  if (show.tour) console.log(dim(show.tour));
  let inEncore = false;
  show.songs.forEach((song, i) => {
    if (song.encore && !inEncore) {
      inEncore = true;
      console.log(dim('  Encore'));
    }
    const cover = song.isCover ? dim(` (${song.artist} cover)`) : '';
    console.log(`  ${dim(String(i + 1).padStart(2))}  ${song.title}${cover}`);
  });
  console.log();
}

function printProgress(done, total) {
  if (!process.stdout.isTTY) return;
  process.stdout.write(`\rFinding songs on Spotify… ${done}/${total}`);
}

function describe(shows) {
  const [main, ...others] = shows;
  const withOthers = others.length ? ` with ${others.map((o) => o.artist.name).join(', ')}` : '';
  const text = `${main.artist.name} live at ${main.venue.name}, ${main.venue.city} on ${main.date}${withOthers}. Setlist data from setlist.fm.`;
  return text.length > 300 ? text.slice(0, 297) + '...' : text;
}

function printSummary({ name, playlist, added, missing, duplicates }) {
  console.log(`\n${green('✔')} Created ${bold(name)} with ${added} songs`);
  console.log(`  ${playlist.external_urls?.spotify ?? `https://open.spotify.com/playlist/${playlist.id}`}`);

  if (missing.length) {
    console.log(`\n${yellow(`Not found on Spotify (${missing.length}):`)}`);
    for (const s of missing) console.log(`  - ${s.title} ${dim(`(${s.artist})`)}`);
  }
  if (duplicates.length) {
    console.log(dim(`\nSkipped ${duplicates.length} repeated song(s): ${duplicates.map((s) => s.title).join(', ')}`));
  }
}

main().catch((err) => {
  if (err?.name === 'ExitPromptError') {
    console.log('\nCancelled.');
    process.exitCode = 130;
  } else if (err instanceof UserError) {
    console.error(`\n${styleText('red', '✖')} ${err.message}`);
    process.exitCode = 1;
  } else if (err?.name === 'HttpError') {
    console.error(`\n${styleText('red', '✖')} ${friendlyHttpError(err)}`);
    process.exitCode = 1;
  } else if (err?.code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION' || err?.code === 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE') {
    console.error(`${err.message}\nRun "setlistify --help" for usage.`);
    process.exitCode = 1;
  } else {
    console.error(err);
    process.exitCode = 1;
  }
});

function friendlyHttpError(err) {
  if (err.service === 'setlist.fm') {
    if (err.status === 403 || err.status === 401) return 'setlist.fm rejected the API key. Check SETLISTFM_API_KEY in .env.';
    if (err.status === 429) return 'setlist.fm is rate-limiting requests. Wait a minute and try again.';
  }
  if (err.service === 'Spotify') {
    if (err.status === 400 && /redirect/i.test(err.message)) {
      return 'Spotify says the redirect URI does not match. Add SPOTIFY_REDIRECT_URI exactly as written to your app in the Spotify Developer Dashboard.';
    }
    if (err.status === 401) return 'Spotify login expired or was rejected. Please run the command again.';
    if (err.status === 403) {
      return `${err.message}\nMake sure your Spotify account is added under "User Management" in your app's dashboard.`;
    }
    if (err.status === 429) return 'Spotify is rate-limiting requests. Wait a little and try again.';
  }
  return err.message;
}
