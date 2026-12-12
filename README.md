# Setlistify CLI

> **Archived.** This is v1.0.0, the final version of the Setlistify CLI, kept for historical reference. It still works, but it's no longer maintained. Setlistify continues as a web app: [Mapietrzak/setlistify](https://github.com/Mapietrzak/setlistify).

Build a Spotify playlist from a real concert setlist. Search for an artist, pick a recent show from [setlist.fm](https://www.setlist.fm), optionally add the openers, and get a playlist in your Spotify account.

```
$ setlistify "Arctic Monkeys"
? Which show? 2023-10-19  3Arena, Dublin

Arctic Monkeys at 3Arena, Dublin on 2023-10-19
The Car Tour
   1  Sculptures of Anything Goes
   2  Brianstorm
   3  Snap Out of It
  ...

? Also include songs from other performers that night? Miles Kane (10 songs)
? Playlist name: Arctic Monkeys @ 3Arena (2023-10-19)

Opening Spotify login in your browser...
Finding songs on Spotify… 31/31

✔ Created Arctic Monkeys @ 3Arena (2023-10-19) with 30 songs
  https://open.spotify.com/playlist/...
```

## Features

- **Pick the right artist:** when several artists share a name, choose from a list with descriptions ("Genesis (English rock band)").
- **Recent shows:** the 20 most recent past shows that have a setlist, with tour names and song counts.
- **Openers and other acts:** choose which other performers from the same night to include.
- **Smart matching:**
  - Covers are searched under the original artist, falling back to the band's own recording.
  - Tapes (intros or walk-on music played from a recording) are skipped.
  - Repeated songs are only added once.
- **Clear results:** a summary of what was added and which songs couldn't be found on Spotify.
- **Scriptable:** command-line options skip the prompts.
- **No client secret:** Spotify login uses PKCE, so only your app's client ID is stored.

## Requirements

- Node.js 22.22+ or 24.15+
- A Spotify account. Spotify requires Premium for the owner of a developer app.
- A setlist.fm account, for the API key

## Setup

### 1. Install

```bash
git clone https://github.com/Mapietrzak/setlistify-cli.git
cd setlistify-cli
npm install
```

To use the `setlistify` command from anywhere, also run `npm link`. Otherwise, use `npm start --` or `node index.js` in place of `setlistify` below.

### 2. Create a Spotify app

1. Open the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and create an app.
2. Under **Redirect URIs**, add exactly:
   ```
   http://127.0.0.1:8888/callback
   ```
   Spotify does not accept `localhost`, so use `127.0.0.1`.
3. Select **Web API** when asked which APIs the app uses.
4. Copy the **Client ID**. You don't need the client secret.

### 3. Get a setlist.fm API key

Log in to setlist.fm and [apply for an API key](https://www.setlist.fm/settings/api). It's free for non-commercial use.

### 4. Add your keys

```bash
cp .env.example .env
```

```env
SPOTIFY_CLIENT_ID=your_spotify_client_id
SPOTIFY_REDIRECT_URI=http://127.0.0.1:8888/callback
SETLISTFM_API_KEY=your_setlistfm_api_key
```

`.env` is read from the folder you run the command in, or from the install folder.

## Usage

```
setlistify [artist] [options]

  -n, --name <name>   Playlist name
      --latest        Use the most recent show and skip all prompts,
                      using defaults for anything not given
      --openers       Include every other performer from the same night
      --no-openers    Include only the main artist
      --public        Make the playlist public (default: private)
  -h, --help          Show help
  -v, --version       Show the version
```

Examples:

```bash
setlistify                                    # fully interactive
setlistify "Foo Fighters"                     # start with an artist
setlistify "Foo Fighters" --latest --openers  # newest show plus openers, no prompts
setlistify "Foo Fighters" --latest -n "FF Live" --public
```

Each run opens a Spotify login page in your browser. After you approve it, you can close the tab.

## Troubleshooting

| Problem | Fix |
|---|---|
| `INVALID_CLIENT: Invalid redirect URI` | The URI in `.env` must match one in your Spotify app exactly, including `127.0.0.1` and the port. |
| Spotify returns 403 | Add your Spotify account under **User Management** in the app's dashboard. |
| `Port 8888 is already in use` | Close whatever is using it, or change the port in both `.env` and the Spotify dashboard. |
| setlist.fm rejected the API key | Check `SETLISTFM_API_KEY` in `.env`. |
| Songs not found | Listed at the end of each run. Usually they're unreleased songs, or titles written differently on setlist.fm. |

## Project structure

```
index.js             CLI entry point: options, prompts, output
src/config.js        Loads and checks .env
src/setlistfm.js     setlist.fm client and setlist parsing
src/spotify-auth.js  Spotify login (Authorization Code + PKCE)
src/spotify.js       Spotify client: search, create playlist, add tracks
src/matching.js      Matching setlist songs to Spotify tracks
src/http.js          fetch helper with retries for rate limits
src/errors.js        Error types
```

## License

[MIT](LICENSE)

## Attribution

Setlist data comes from [setlist.fm](https://www.setlist.fm) through its [API](https://api.setlist.fm/docs/1.0/index.html). If you adapt this project, follow the setlist.fm [terms of service](https://www.setlist.fm/help/terms).
