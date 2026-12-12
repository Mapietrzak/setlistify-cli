import crypto from 'node:crypto';
import http from 'node:http';
import open from 'open';
import { UserError } from './errors.js';
import { requestJson } from './http.js';

const SCOPES = ['playlist-modify-private', 'playlist-modify-public'];
const LOGIN_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * Log in to Spotify with the Authorization Code + PKCE flow.
 * Only the client ID is needed: no client secret is stored or sent.
 * Returns an access token.
 */
export async function authorize({ clientId, redirectUri }) {
  const verifier = crypto.randomBytes(64).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const state = crypto.randomBytes(16).toString('base64url');

  const authUrl = new URL('https://accounts.spotify.com/authorize');
  authUrl.search = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    scope: SCOPES.join(' '),
    redirect_uri: redirectUri,
    code_challenge_method: 'S256',
    code_challenge: challenge,
    state,
  });

  const code = await waitForCallback(new URL(redirectUri), state, authUrl);

  const token = await requestJson('https://accounts.spotify.com/api/token', {
    service: 'Spotify',
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: clientId,
      code_verifier: verifier,
    }),
  });
  return token.access_token;
}

/** Start a one-shot local server, open the login page, and resolve with the code Spotify sends back. */
function waitForCallback(redirect, expectedState, authUrl) {
  const port = Number(redirect.port) || 80;

  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, redirect.origin);
      if (url.pathname !== redirect.pathname) {
        res.writeHead(404, { Connection: 'close' }).end();
        return;
      }

      const error = url.searchParams.get('error');
      const code = url.searchParams.get('code');
      const ok = !error && code && url.searchParams.get('state') === expectedState;

      res.writeHead(ok ? 200 : 400, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' });
      res.end(
        resultPage(
          ok
            ? 'Logged in to Spotify. You can close this tab and go back to the terminal.'
            : 'Spotify login failed. Check the terminal for details.',
        ),
      );

      if (ok) finish(null, code);
      else if (error === 'access_denied') finish(new UserError('Spotify login was cancelled.'));
      else finish(new UserError(`Spotify login failed${error ? ` (${error})` : ''}. Please try again.`));
    });

    const timer = setTimeout(
      () => finish(new UserError('Timed out after 5 minutes waiting for the Spotify login.')),
      LOGIN_TIMEOUT_MS,
    );

    function finish(err, code) {
      clearTimeout(timer);
      server.close();
      server.closeAllConnections();
      if (err) reject(err);
      else resolve(code);
    }

    server.on('error', (err) => {
      finish(
        err.code === 'EADDRINUSE'
          ? new UserError(`Port ${port} is already in use. Close whatever is using it, or change SPOTIFY_REDIRECT_URI.`)
          : err,
      );
    });

    server.listen(port, redirect.hostname, () => {
      console.log('\nOpening Spotify login in your browser. If it does not open, visit:');
      console.log(authUrl.href + '\n');
      open(authUrl.href).catch(() => {});
    });
  });
}

function resultPage(message) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Setlistify</title>
<style>body{font-family:system-ui,sans-serif;background:#111;color:#eee;display:grid;place-items:center;height:100vh;margin:0}</style>
</head><body><p>${message}</p></body></html>`;
}
