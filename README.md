# Maktabkhooneh Desktop

[![CI](https://github.com/mst-ghi/maktabkhooneh-desktop/actions/workflows/ci.yml/badge.svg)](https://github.com/mst-ghi/maktabkhooneh-desktop/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/mst-ghi/maktabkhooneh-desktop)](https://github.com/mst-ghi/maktabkhooneh-desktop/releases/latest)

A Linux desktop client for [Maktabkhooneh](https://maktabkhooneh.org/), built with Electron, TypeScript 7, and Vite. The application embeds the official website in an isolated, persistent session so authentication, purchased courses, and the official video player work exactly as they do on the web, inside a native-feeling desktop shell.

> This is an independent community client. It is not affiliated with or endorsed by Maktabkhooneh. It does not bypass authentication, subscriptions, DRM, or access controls.

Download the latest AppImage or DEB from the [releases page](https://github.com/mst-ghi/maktabkhooneh-desktop/releases/latest).

## Status

| Area                                                 | Status                                                                                                                        |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Custom frameless window and titlebar                 | Implemented and tested on GNOME Wayland                                                                                       |
| Sidebar, navigation, overlays, settings              | Implemented; compact icon-only sidebar covered by smoke tests                                                                 |
| Official login page and persistent session partition | Implemented; real OTP login pending manual verification                                                                       |
| Purchased course access                              | Uses the official authenticated website; pending account verification                                                         |
| Video playback                                       | Progressive H.264/AAC MP4 through the official player; codec, speed, seek, captions, and fullscreen verified with local media |
| AppImage                                             | Built and launched                                                                                                            |
| DEB                                                  | Built, installed system-wide from the published package, and launched                                                          |
| TypeScript 7 / pnpm / Biome / CI / release workflows | Implemented                                                                                                                   |
| AppImage auto-update                                 | Implemented through GitHub Releases; actual update installation awaits the next release                                       |

See [TEST_REPORT.md](TEST_REPORT.md) for exact commands, counts, and unverified items.

## Features

- Frameless Linux window with a custom titlebar: logo and page context on the left, connection state in the center, and custom minimize / maximize / close controls on the right.
- Drag the titlebar to move the window; double-click it to maximize or restore.
- Right-to-left Persian interface with Vazirmatn, plus light and dark themes (system, light, dark).
- Sidebar destinations with Persian tooltips: Home, My Courses, Continue Learning, Recently Viewed, and Settings. The sidebar is a compact 76 px icon rail; labels stay accessible through `title` and `aria-label`.
- Scroll areas remain fully usable with scrollbars hidden for a cleaner desktop look.
- AppImage auto-update through the public GitHub Releases feed: automatic checks (toggleable), manual check, download progress, and restart-to-install. DEB installs update through the package manager instead.
- Back, forward, reload, home, stop, and fullscreen controls for the embedded site.
- Persistent login through an isolated `persist:maktabkhooneh` session partition.
- Recently viewed course and lesson history stored locally with `0600` permissions.
- Continue-learning hero based on the last visited lesson.
- Loading progress, Persian error states for DNS/TLS/offline failures, retry, and open-in-browser fallback.
- Keyboard shortcuts for navigation, zoom, fullscreen, reload, and settings.
- Native save dialog for downloads, native notifications, and an optional system tray.
- Single-instance behavior with window-state restoration.
- No Node.js or raw Electron APIs exposed to the shell renderer or the website.

## Architecture

```
src/
  main/
    index.ts       Electron lifecycle, windows, session, IPC, tray, shortcuts
    settings.ts    Validated, atomic JSON settings store
    history.ts     Validated recent-course/lesson history store
    updater.ts     AppImage updater over the public GitHub release feed
  preload/
    index.ts       contextBridge API (window.maktabApp)
  renderer/
    index.html     Persian RTL app shell
    main.ts        Vite entry
    app.ts         Shell behavior and rendering
    styles.css     Design tokens, light/dark themes, RTL layout
    assets/        Bundled logo and Vazirmatn
  shared/
    types.ts       Shared contracts for main, preload, and renderer
assets/            Packaging icons, brand mark, font license
scripts/           Unit, codec, and smoke tests
.github/workflows/ CI, Linux packaging, and release pipelines
```

The desktop shell is a local `app://shell/index.html` document served by a custom Electron protocol. The Maktabkhooneh website is loaded in a separate `WebContentsView` using the `persist:maktabkhooneh` partition. The site view is hidden when a local overlay or error screen is open. This separation keeps the website's DOM and JavaScript isolated from the application shell.

### Security model

- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, and `webSecurity: true` for every renderer.
- IPC handlers accept messages only from the shell window (`event.sender === mainWindow.webContents`).
- Navigation is restricted to `https://maktabkhooneh.org` and its subdomains. Google account pages are allowed only for OAuth. All other destinations open in the system browser after an `http`/`https` check.
- A strict Content Security Policy is applied to the shell: no inline scripts, no remote scripts, no `connect-src`.
- Settings and history files are validated, written atomically, and use mode `0600`. Passwords are never stored by the application.
- Updates are accepted only from the project's public GitHub Releases feed. `electron-updater` verifies the SHA-512 and size from the signed release metadata (`latest-linux.yml`) before installing; TLS verification is never disabled.
- The application does not disable TLS verification and does not implement DRM circumvention.

## Requirements

- Node.js **>= 22.12**
- pnpm **12.3.4** (declared through `packageManager`)
- Debian/Ubuntu x64 for the packaged targets
- For video codec verification: `ffmpeg` and `ffprobe`
- For CI desktop tests: Xvfb

Corepack is the recommended way to get the pinned pnpm version:

```bash
corepack enable
corepack prepare pnpm@12.3.4 --activate
pnpm --version
```

## Development

```bash
pnpm install --frozen-lockfile
pnpm dev
```

`pnpm dev` compiles the main process and renderer, then starts Electron.

Useful commands:

| Command                                      | Purpose                                                           |
| -------------------------------------------- | ----------------------------------------------------------------- |
| `pnpm dev`                                   | Build and run the application                                     |
| `pnpm build`                                 | Compile main/preload with `tsc` and bundle the renderer with Vite |
| `pnpm typecheck`                             | Typecheck main, preload, shared, and renderer                     |
| `pnpm lint`                                  | Biome lint                                                        |
| `pnpm format` / `pnpm format:check`          | Biome format write / verify                                       |
| `pnpm test`                                  | Unit tests plus codec/player integration tests                    |
| `pnpm test:unit`                             | Settings, history, and URL-validation tests                       |
| `pnpm test:codecs`                           | Real Electron playback test with generated H.264/AAC media        |
| `pnpm test:smoke`                            | End-to-end desktop shell smoke test                               |
| `pnpm package:linux`                         | Build AppImage and DEB into `release/`                            |
| `pnpm package:appimage` / `pnpm package:deb` | Build one target                                                  |

The smoke and codec tests drive the real Electron application through the Chrome DevTools Protocol. They create isolated profiles under the system temporary directory and do not touch a normal user profile.

### Test environment variables

| Variable                | Effect                                                      |
| ----------------------- | ----------------------------------------------------------- |
| `MK_USER_DATA_DIR`      | Override the application data directory (used by tests)     |
| `MK_ALLOW_MULTIPLE=1`   | Bypass the single-instance lock (used by tests)             |
| `MK_DISABLE_TRAY=1`     | Disable tray creation (used by tests)                       |
| `MK_DEVTOOLS=1`         | Allow `Ctrl+Shift+I`                                        |
| `MK_TEST_ALLOW_LOCAL=1` | Allow `http://localhost` navigation for playback tests only |

## TypeScript 7 and Biome

The project compiles with the stable **TypeScript 7.0.2** release. Linting and formatting are handled by **Biome 2.6.10**, which parses TypeScript independently of the compiler and therefore works with TypeScript 7. `tsc` remains the source of truth for type checking. Biome also replaces the previous ESLint + Prettier setup; there is no TypeScript 5 fallback.

## Packaging

```bash
pnpm package:linux
```

Artifacts are written to `release/`:

- `Maktabkhooneh-Desktop-0.4.0-x86_64.AppImage`
- `Maktabkhooneh-Desktop-0.4.0-amd64.deb`
- `latest-linux.yml` (auto-update metadata for AppImage clients)

The DEB installs to `/opt/Maktabkhooneh Desktop`, adds a desktop entry with `StartupWMClass=maktabkhooneh-desktop`, and installs hicolor icons. The AppImage is self-contained. Auto-update applies to AppImage builds; DEB users receive updates through their package manager.

## CI and releases

- `.github/workflows/ci.yml` runs formatting, lint, typecheck, unit tests, build, and Xvfb/Openbox desktop integration tests, then uploads the build output.
- `.github/workflows/package-linux.yml` builds and verifies AppImage + DEB plus `latest-linux.yml` on `main` and manual dispatch.
- `.github/workflows/release.yml` runs on `v*` tags, validates that the tag matches `package.json`, reruns checks, builds packages, writes `SHA256SUMS.txt`, uploads `latest-linux.yml` for the updater, and publishes a GitHub Release.

The released `v0.3.0` artifacts were downloaded back from GitHub and their SHA256 checksums verified locally. All third-party actions are pinned to immutable commit SHAs, and workflows use least-privilege permissions. Releases are never published when required checks fail.

## Video playback

The Maktabkhooneh player is Vidstack-based and uses progressive MP4 media (H.264 video, AAC audio) served from `cdn.maktabkhooneh.org` with signed query parameters. The investigation found no Widevine, EME, HLS, or DASH usage for course playback.

Electron's bundled Chromium supports the required codecs on Linux. The codec test verifies:

- H.264 High/Base and AAC decode capability
- Metadata, playback progress, and decoded video/audio bytes
- WebVTT Persian captions
- Playback rate changes and seeking
- HTML fullscreen handoff to the native window and restore

Real purchased-course playback still requires an authenticated account and is listed as a pending manual verification in the test report. No downloading or media extraction is implemented.

## Known limitations

- Real OTP login, logout, session persistence across restart with a live account, and playback of a purchased lesson are **not yet manually verified**; they need the account owner to complete the SMS challenge.
- The published DEB was installed system-wide with `pkexec apt-get install` (polkit authorization) and the installed `/usr/bin/maktabkhooneh-desktop` was launched and verified.
- Tested on GNOME Wayland. KDE, X11-only sessions, and other window managers are untested for frameless-window resizing and dragging.
- The Maktabkhooneh server intermittently returns a TLS/502 failure. The application shows a Persian error state; live-network smoke checks are skipped when this happens.
- The renderer is currently framework-free TypeScript. React was intentionally not introduced because it would rewrite a tested imperative shell without a functional benefit.
- Auto-update is implemented for AppImage builds through GitHub Releases. DEB builds do not self-update; use `apt`/`dpkg` with a newer package. A live update download cannot be exercised until a release newer than the installed version exists.
- No license file has been selected for redistribution; add one before redistributing modified binaries.

## Documentation

- [CHANGELOG.md](CHANGELOG.md)
- [CONTRIBUTING.md](CONTRIBUTING.md)
- [SECURITY.md](SECURITY.md)
- [TEST_REPORT.md](TEST_REPORT.md)
