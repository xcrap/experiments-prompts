# Promptdeck

A personal library for text, image and video prompts. Save the prompt, the model you used and the files that go with it. Browse by category or label, filter by model, and copy a prompt directly from the grid.

![Promptdeck with a new library](docs/library.png)

## Run locally

Install [Bun](https://bun.sh/), then run these commands.

```sh
git clone https://github.com/xcrap/experiments-prompts.git
cd experiments-prompts
bun install --frozen-lockfile
bun start
```

Open [Promptdeck](http://127.0.0.1:4317). With all five Google settings below unset, Promptdeck runs without a login on the local computer. It accepts direct loopback requests and rejects forwarded requests to the library. Keep this mode off public proxies and tunnels.

Your library starts empty. The server stores prompts, attachments and model names locally and serves its own fonts and icons. Promptdeck never sends prompts to model providers.

## Optional Google sign in

For remote access, configure one Google Workspace account. The server checks both the verified email address and the [Workspace domain in the Google ID token](https://developers.google.com/identity/openid-connect/openid-connect). Other accounts in the same organization cannot open the library. Each session lasts seven days from sign in. Signing out ends the session immediately.

1. Create a dedicated [Google OAuth client for a web application](https://developers.google.com/identity/protocols/oauth2/web-server). Register the exact redirect URI for your domain, such as `https://prompts.example.com/auth/google/callback`.
2. Set all five values in the server environment. Replace the examples below with your own values. Keep credentials outside version control. An incomplete configuration prevents startup.

   ```dotenv
   APP_ORIGIN=https://prompts.example.com
   GOOGLE_CLIENT_ID=your-client-id
   GOOGLE_CLIENT_SECRET=your-client-secret
   GOOGLE_ALLOWED_EMAIL=owner@example.com
   GOOGLE_WORKSPACE_DOMAIN=example.com
   ```

3. Use an HTTPS origin without a path for `APP_ORIGIN`. Set `DATA_DIR` to a dedicated persistent directory, then run `bun start`. Route HTTPS traffic to the loopback port through a proxy or tunnel that preserves the public `Host` header and forwards `X-Forwarded-Proto: https`. Disable caching for `/auth/*`, `/api/*` and `/media/*`.
4. Open the public origin in a private window. Before signing in, check that `/api/session` reports `required: true` and `authenticated: false`, and that `/api/library` returns HTTP 401. Choose **Sign in with Google** to open the library. Use **Settings** → **Sign out** to end the session.

## Using the library

1. Choose a type on the dial, then write your prompt or attach files. A title is optional. The arrow beside **New prompt** opens the dial again. You can also use the up and down arrows and press **Enter**.
2. Use **All**, **Text**, **Image** and **Video** to switch views instantly. **New prompt** and the **N** shortcut start a prompt of the selected type.
3. Select a model or type any name. Create a category from the category picker, and press **Enter** after each label.
4. Drop, paste or browse for multiple images and videos. Select a thumbnail to use it as the cover. Press **⌘ Enter** on macOS or **Ctrl Enter** on other platforms to save.
5. Add optional **Notes** for settings, variations or results. Notes stay separate when you copy a prompt.
6. Use **/** to search across titles, prompts, notes, models, categories, labels and filenames. Switch to list view for a denser layout.
7. Star a prompt to keep it in Favorites. Deleted prompts stay in Trash until you restore or permanently delete them.

Each prompt supports up to 32 attachments. Each save accepts up to 256 MB of new files. Supported formats include JPEG, PNG, GIF, WebP, AVIF, MP4, MOV and WebM. Playback depends on your browser's codecs. You can download the original file from the prompt viewer.

On HTTPS, saves with more than 64 MB of files use 8 MB requests to fit through a reverse proxy. The server keeps partial uploads in memory for up to two minutes of inactivity. Only the session that started an upload can finish it. Your prompt is saved after every part arrives.

## Storage

Bun serves the React interface and manages SQLite through `bun:sqlite`. The database lives at `data/library.sqlite` and attachments live under `data/media/`. Git ignores the data folder. To back up the library, stop the server and copy the entire folder. Restore both the database and its media together.

Set `DATA_DIR` to an absolute path for another storage location, or set `PORT` to choose another local port. The default port is `4317`.

## Development

Keep previews separate from production. A local preview pointed at production data can expose the same prompts and media without requiring Google sign in. Never share that preview. Use an isolated checkout with the Google settings unset and a fresh data directory for each preview.

```sh
preview_data="$(mktemp -d)" && DATA_DIR="$preview_data" PORT=4318 bun run dev
bun run typecheck
bun test
bun run build
preview_data="$(mktemp -d)" && DATA_DIR="$preview_data" PORT=4318 bun run preview
```

The optional browser tests require Node.js and Chrome. Run `bun run test:ui` to exercise a temporary library. Set `TEST_BUILD=1` to test the bundled version. To use WebKit, install it with `bunx playwright install webkit` and run `BROWSER=webkit bun run test:ui`.
