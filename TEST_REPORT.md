# Test Report

**Release under test:** 0.4.0
**Date:** 2026-12-11
**Environment:** Debian GNU/Linux 13 (trixie), x86_64, GNOME Wayland session, kernel 6.12, Node.js 24.13.0, pnpm 12.3.4, Electron 45.7.0 (Chromium 156, Node 24.23.0 in Electron).

All automated results below were produced by running the commands in this environment after the TypeScript 7 migration, the Biome migration, and the 0.4.0 UI/updater changes. The GitHub Actions `CI` and `Package Linux` workflows passed on `main`. The `v0.3.0` release workflow passed and its published artifacts were independently verified; the `v0.4.0` release is built and verified below after publication.

## Automated checks

| Check                          | Command             | Result                               |
| ------------------------------ | ------------------- | ------------------------------------ |
| Formatting                     | `pnpm format:check` | PASS, exit 0                         |
| Lint                           | `pnpm lint`         | PASS, exit 0, zero warnings          |
| TypeScript main/preload/shared | `pnpm typecheck`    | PASS, exit 0                         |
| TypeScript renderer            | `pnpm typecheck`    | PASS, exit 0                         |
| Production build               | `pnpm build`        | PASS, `tsc` + Vite exit 0            |
| Unit tests                     | `pnpm test:unit`    | PASS, 8/8                            |
| Codec/player tests             | `pnpm test:codecs`  | PASS, 14/14                          |
| Desktop smoke tests            | `pnpm test:smoke`   | PASS, 22 passed, 1 skipped, 0 failed |

### Unit tests (8/8)

Settings and history validation, including:

- Trusted-URL allowlist accepts `https://maktabkhooneh.org` and subdomains.
- Rejects `http`, lookalike hosts, embedded credentials, `javascript:`, and `file:` URLs.
- Settings patches ignore unknown keys, clamp zoom to 0.5–2, and reject untrusted `lastUrl`.
- Settings persist atomically with mode `0600` and recover from corrupt JSON.
- History classification for course, lesson, panel, and certificate URLs.
- History deduplication, title update, last-lesson tracking, removal, and persistence.
- History cap of 80 entries and rejection of malformed persisted data.

### Codec/player tests (14/14)

The test generates a 6-second 640×360 H.264 + AAC MP4 and a Persian WebVTT subtitle file with `ffmpeg`, serves them from a local HTTP server with Range support, launches the real Electron application, and drives the embedded site view through CDP.

Verified:

- Chromium reports H.264 Base/High and AAC as “probably” supported.
- Video metadata and duration load correctly.
- Playback advances and decoded video/audio bytes increase.
- Two Persian caption cues are exposed.
- Playback rate 1.5× changes the playback clock correctly.
- Seeking to 4.5 seconds works.
- HTML fullscreen enters native fullscreen at 1920×1080 and Escape restores the previous 1280×840 window.
- No Widevine/EME, HLS, or DASH dependency is required for this media path.

### Desktop smoke tests (22 passed, 1 skipped)

The test launches an isolated Electron instance with a temporary profile and drives both the shell and the embedded site view.

Verified:

- Shell window opens with the Persian title.
- All five sidebar destinations exist.
- Preload bridge returns state; version is 0.4.0.
- Documented chrome geometry is enforced: titlebar 38, topbar 56, statusbar 26, sidebar 76.
- One `WebContentsView` fills the content region at the expected bounds.
- The sidebar is icon-only at 76 px and keeps Persian tooltips/accessibility labels.
- Scrollbars are visually hidden while settings and overlays remain scrollable.
- The auto-update setting and manual-check UI are present; in a development
  build the updater correctly reports that AppImage auto-update is unsupported.
- Settings overlay opens and closes.
- Light theme applies to both the shell and Electron `nativeTheme`.
- Zoom 1.2 applies to the site view and shows the Persian toast.
- Window maximizes and restores through the custom titlebar button.
- Programmatic resize to 1120×760 updates the embedded view to 1044×640.
- Window minimizes through the custom titlebar button and restores.
- An unreachable trusted host shows the custom Persian error state with the Chromium error code.
- Settings remain reachable during an error, and the error returns when settings close.
- Continue Learning shows real history or a clear empty state.
- About lists Electron, Chromium, and Node versions.
- Preferences persist to `settings.json` (theme, zoom, bounds, last URL) with mode `0600`.
- Preferences restore after a full application restart.
- No renderer or main-process exceptions were logged.

Skipped:

- Live Maktabkhooneh homepage load. The origin returned `ERR_SSL_PROTOCOL_ERROR` (server-side TLS failure observed intermittently during this project). The application displayed the correct Persian TLS error state. A skipped live check is not counted as a pass.

## Packaging verification

`pnpm package:linux` completed with exit 0:

| Artifact                                              | Size   |
| ----------------------------------------------------- | ------ |
| `release/Maktabkhooneh-Desktop-0.4.0-x86_64.AppImage` | 121 MB |
| `release/Maktabkhooneh-Desktop-0.4.0-amd64.deb`       | 98 MB  |
| `release/latest-linux.yml`                            | 576 B  |

The generated `latest-linux.yml` reports version 0.4.0, SHA-512 and size for
both packages, and an embedded AppImage block map (133,307 bytes). No separate
block-map sidecar is produced by this electron-builder configuration.

### AppImage

- Launched with an isolated profile and remote debugging.
- Loaded the live Maktabkhooneh homepage when the origin was reachable.
- Reported version 0.4.0, Electron 45.7.0, chrome geometry 38/56/26/76, `online: true`.
- The sidebar rendered as a 76 px icon rail with the expected Persian tooltips.
- Titlebar measured 1280×38: identity at x=14 on the left, controls spanning x=1180–1274 on the right, `direction: ltr`.
- Maximize and restore through the preload API changed native state to `true` then `false`.
- The packaged auto-update check reached GitHub and returned the expected pre-release 404 for
  `v0.3.0/latest-linux.yml`. This confirms `electron-updater` is packaged and its feed path is active;
  the post-publication not-available check is recorded below.
- Screenshot: `/tmp/opencode/appimage-shell.png` (not committed; captured during the 0.3.0 run).

### DEB

- `dpkg-deb --info` verified package name, version 0.4.0, amd64, maintainer, dependencies, and description.
- Desktop entry verified: Persian and English names/comments, `Categories=Education;Network;`, `StartupWMClass=maktabkhooneh-desktop`, `Icon=maktabkhooneh-desktop`.
- Hicolor icons 48–512 verified in the package.
- Installed system-wide from the published DEB using
  `pkexec apt-get install /tmp/opencode/release-040/Maktabkhooneh-Desktop-0.4.0-amd64.deb`;
  the polkit dialog supplied authorization without exposing a password to the application or chat.
- The installed `/usr/bin/maktabkhooneh-desktop` launched on CDP 9235 and reported version 0.4.0,
  chrome 38/56/26/76, `autoUpdate: true`, and update phase `unsupported` (correct for a DEB install).
- The extracted 0.4.0 payload in `/tmp/opencode/deb-040-root` also launched successfully on CDP 9234.
- On a subsequent load the live site hit the known server TLS error; the app displayed the Persian error state and did not crash.

### Published release artifacts

- Downloaded `Maktabkhooneh-Desktop-0.4.0-x86_64.AppImage` (126,785,682 B),
  `Maktabkhooneh-Desktop-0.4.0-amd64.deb` (101,873,224 B),
  `latest-linux.yml` (576 B), and `SHA256SUMS.txt` (297 B) back from the GitHub `v0.4.0` release.
- `sha256sum -c SHA256SUMS.txt` reported `OK` for the AppImage, DEB, and update metadata.
- The downloaded AppImage launched successfully and reported version 0.4.0, Electron 45.7.0,
  chrome geometry 38/56/26/76, and the icon-only sidebar.
- After `v0.4.0` was published with `latest-linux.yml`, the packaged AppImage's automatic updater
  check completed with phase `not-available` and the Persian message «برنامه به‌روز است.».
  A real download/install path still requires a release newer than the installed version.
- The published DEB was installed system-wide and launched successfully as described above.
- Historical `v0.3.0` assets were also downloaded and verified earlier; both packages passed SHA256.

## Manual verification status

| Area                                                   | Status     | Notes                                                                                                                                          |
| ------------------------------------------------------ | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Application startup (dev + AppImage + installed DEB)   | PASS       | See above                                                                                                                                      |
| Custom titlebar layout and controls                    | PASS       | Click-tested minimize/maximize/restore; identity/controls positions measured                                                                   |
| Window dragging by pointer                             | PENDING    | `-webkit-app-region: drag` is configured; CDP synthetic mouse events do not initiate a Wayland window move, so this needs a human pointer test |
| Window resizing by WM edge drag                        | PENDING    | Layout response verified programmatically; WM edge-drag behavior is desktop-environment-specific                                               |
| Keyboard shortcuts                                     | PARTIAL    | Back/forward, home, reload, zoom, fullscreen, settings, and close handlers implemented; not all were exercised manually on Wayland             |
| OTP login                                              | PENDING    | Requires the account owner to receive the SMS code; no credentials were requested or stored                                                    |
| Logout                                                 | PENDING    | Requires an authenticated session                                                                                                              |
| Session persistence across restart with a real account | PENDING    | Requires login first                                                                                                                           |
| Purchased course access                                | PENDING    | Requires login                                                                                                                                 |
| Real course video playback                             | PENDING    | Codec path verified with generated H.264/AAC; real lesson needs an authenticated account                                                       |
| DEB system installation                                | PASS       | Installed with `pkexec apt-get`; `/usr/bin/maktabkhooneh-desktop` launched; DEB update unsupported by design                                       |
| AppImage updater check                                 | PASS       | Published 0.4.0 AppImage reports `not-available`; actual download needs a newer release                                                         |
| KDE/X11/other window managers                          | NOT TESTED | Only GNOME Wayland is available here                                                                                                           |

## Video technology findings

- The official player is Vidstack-based with custom elements for quality, speed, and captions.
- Media is progressive MP4 (H.264 video, AAC audio) from `cdn.maktabkhooneh.org` with signed query parameters.
- No Widevine, EME, HLS manifest, DASH manifest, Shaka, or hls.js reference was found in the fetched player chunks.
- Electron 45's bundled Chromium decodes the generated test media, changes rate, seeks, renders WebVTT captions, and hands HTML fullscreen to the native window.
- No media extraction, download bypass, or DRM circumvention is implemented.

## Known limitations and caveats

- The Maktabkhooneh origin intermittently returns a server-side TLS/502 failure. Live checks must be repeated when the site is reachable.
- `typescript-eslint` does not support TypeScript 7.0; Biome 2.6.10 now performs linting and formatting, independent of the TypeScript compiler. `tsc` performs type checking.
- The renderer typecheck uses `strict: false` for the migrated legacy shell; the main/preload/shared layers run with `strict: true` and `noUnusedLocals`.
- CI desktop tests run under Xvfb with Openbox; bare Xvfb has no window manager and cannot exercise maximize/minimize. Real desktop environments may still differ.
- Auto-update is AppImage-only. DEB builds use the package manager. A real update download cannot be exercised until a release newer than the installed AppImage exists.
- Test artifacts are written to `test-artifacts/`, which is intentionally untracked.

## Reproducing

```bash
corepack enable
corepack prepare pnpm@12.3.4 --activate
pnpm install --frozen-lockfile
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm test:smoke
pnpm package:linux
```

For the codec and smoke tests, a graphical session or Xvfb with a 1920×1080 screen is required.
