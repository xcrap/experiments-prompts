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

Open [Promptdeck](http://127.0.0.1:4317). The server listens on the local computer. Your library starts empty. All data, fonts and icons stay local. Model names are saved as metadata. The app does not contact model providers or require API keys.

## Using the library

1. Choose a type on the dial, then write your prompt or attach files. A title is optional. The arrow beside **New prompt** opens the dial again. You can also use the up and down arrows and press **Enter**.
2. Use **All**, **Text**, **Image** and **Video** to switch views instantly. **New prompt** and the **N** shortcut start a prompt of the selected type.
3. Select a model or type any name. Create a category from the category picker, and press **Enter** after each label.
4. Drop, paste or browse for multiple images and videos. Select a thumbnail to use it as the cover. Press **⌘ Enter** on macOS or **Ctrl Enter** on other platforms to save.
5. Use **/** to search across titles, prompts, models, categories, labels and filenames. Switch to list view for a denser layout.
6. Star a prompt to keep it in Favorites. Deleted prompts stay in Trash until you restore or permanently delete them.

Each prompt supports up to 32 attachments. Each save accepts up to 256 MB of new files. Supported formats include JPEG, PNG, GIF, WebP, AVIF, MP4, MOV and WebM. Playback depends on your browser's codecs. You can download the original file from the prompt viewer.

## Storage

Bun serves the React interface and manages SQLite through `bun:sqlite`. The database lives at `data/library.sqlite` and attachments live under `data/media/`. Git ignores the data folder. To back up the library, stop the server and copy the entire folder. Restore both the database and its media together.

Set `DATA_DIR` to an absolute path for another storage location, or set `PORT` to choose another local port. This is a single user app with no login. Keep the server private.

## Development

```sh
bun run dev
bun run typecheck
bun test
bun run build
bun run preview
```

The optional browser tests require Node.js and Chrome. Run `bun run test:ui` to exercise a temporary library. Set `TEST_BUILD=1` to test the bundled version. To use WebKit, install it with `bunx playwright install webkit` and run `BROWSER=webkit bun run test:ui`.
