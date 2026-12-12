import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { UserError } from './errors.js';

const DEFAULT_REDIRECT_URI = 'http://127.0.0.1:8888/callback';

/** Load .env from the current folder, or failing that from the install folder. */
function loadEnvFile() {
  const candidates = [
    path.resolve('.env'),
    fileURLToPath(new URL('../.env', import.meta.url)),
  ];
  const file = candidates.find((f) => fs.existsSync(f));
  if (file) process.loadEnvFile(file);
}

export function loadConfig() {
  loadEnvFile();

  const env = (key) => process.env[key]?.trim() || '';
  const missing = ['SPOTIFY_CLIENT_ID', 'SETLISTFM_API_KEY'].filter((key) => !env(key));
  if (missing.length) {
    throw new UserError(
      `Missing ${missing.join(' and ')}.\n` +
        'Copy .env.example to .env and fill it in (see the README for where to get each key).',
    );
  }

  const redirectUri = env('SPOTIFY_REDIRECT_URI') || DEFAULT_REDIRECT_URI;
  let redirect;
  try {
    redirect = new URL(redirectUri);
  } catch {
    throw new UserError(`SPOTIFY_REDIRECT_URI is not a valid URL: ${redirectUri}`);
  }
  if (redirect.protocol !== 'http:') {
    throw new UserError('SPOTIFY_REDIRECT_URI must be a local http:// address, e.g. ' + DEFAULT_REDIRECT_URI);
  }

  return {
    spotifyClientId: env('SPOTIFY_CLIENT_ID'),
    setlistfmApiKey: env('SETLISTFM_API_KEY'),
    redirectUri,
  };
}
