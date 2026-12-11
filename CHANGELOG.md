# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and the project follows [Semantic Versioning](https://semver.org/).

## [0.4.0] - 2026-12-11

### Added

- Biome 2.6.10 as the single linting and formatting toolchain, replacing
  ESLint, Prettier, and the Babel parser workaround.
- Compact 76 px icon-only sidebar with native tooltips and accessible labels.
- Scrollbars are hidden while all scroll areas remain keyboard- and wheel-scrollable.
- AppImage auto-update through the public GitHub Releases feed, backed by
  `electron-updater` 6.8.11 and `latest-linux.yml` SHA-512/size verification.
- Settings controls for automatic update checks, manual checks, progress,
  and restart-to-install, with native notifications when a download completes.
- `latest-linux.yml` is generated, checksummed, uploaded, and attached by the
  packaging and release workflows.
- Unit coverage for the `autoUpdate` default and settings sanitization.

### Changed

- Sidebar width and main-process chrome geometry changed from 236 px to 76 px.
- Smoke tests now assert the compact sidebar and the wider embedded site view.
- CI keeps the existing `lint`/`format:check` script names but executes Biome.

### Security

- Updates are accepted only from this repository's GitHub release feed.
- The updater verifies SHA-512 and file size from release metadata before install.
- No GitHub token is required or embedded; TLS verification remains enabled.
- DEB installs are updated through the system package manager, not the updater.

### Added

- TypeScript 7.0.2 migration for the main process, preload bridge, shared contracts,
  and renderer shell, compiled with `tsc` and bundled with Vite 8.
- Typed preload API (`window.maktabApp`) covering window controls, navigation,
  settings, history, overlays, downloads, session clearing, and event subscriptions.
- Custom `app://shell` protocol with explicit MIME types, path-traversal protection,
  and a strict Content Security Policy.
- Custom frameless titlebar layout: identity and current page on the left,
  connection status in the center, and custom minimize / maximize / close controls
  on the right, with drag, double-click maximize, tooltips, and focus styles.
- Light, dark, and system themes driven by centralized design tokens.
- Persian RTL desktop shell with Home, My Courses, Continue Learning,
  Recently Viewed, and Settings sections.
- Native Linux integration: desktop entry, hicolor icon set, single-instance
  behavior, optional tray, saved window bounds, download dialog, and notifications.
- ESLint 10 configuration using the Babel TypeScript parser because
  `typescript-eslint` does not yet support TypeScript 7.
- GitHub Actions workflows for CI, Linux packaging, and tagged releases, with
  pinned action commit SHAs and least-privilege permissions.
- `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md`, and `TEST_REPORT.md`.
- AppImage and DEB packaging with verified metadata and desktop integration.

### Changed

- Dependency management moved from npm to pnpm 12.3.4 with a committed lockfile
  and `packageManager` pinning.
- Electron upgraded to 45.7.0 and electron-builder to 26.18.0.
- Test scripts run against the compiled `dist/` output; smoke and codec tests
  exercise the real Electron application over the Chrome DevTools Protocol.
- Settings and history storage kept their validation and atomic `0600` writes
  while gaining shared TypeScript contracts.

### Fixed

- Smoke-test shutdown no longer fails when the shell closes before the IPC promise
  resolves.
- Zoom verification targets the embedded site view instead of `file://` or `app://`
  documents.
- Electron-builder desktop filename warning resolved with explicit
  `desktopName`/`syncDesktopName` configuration.
- Nullability and error-handling issues found by strict TypeScript checking in the
  main process.

### Security

- Renderer isolation remains enforced: `contextIsolation`, sandboxed preloads,
  disabled Node integration, sender-validated IPC, restricted navigation, and
  external links opened only after scheme validation.
- The application never stores passwords and never disables TLS verification.
- No DRM or access-control bypass was added.

### Known limitations

- Real OTP login, logout, authenticated session persistence, and purchased-course
  playback require manual verification with an account.
- The DEB package was payload-tested from an extracted directory; a system install
  was not performed in the development environment.
- The site can be intermittently unreachable because of server-side TLS failures.
- Frameless-window behavior was verified on GNOME Wayland only.

## [0.2.0] - 2026-12-11

### Added

- First working desktop shell with a persistent Maktabkhooneh session partition.
- Back, forward, reload, home, fullscreen, login, and open-in-browser controls.
- Recently viewed course/lesson history and continue-learning view.
- Settings overlay with theme, zoom, notification, tray, close-to-tray,
  clear-session, clear-history, data-folder, and download-folder controls.
- Persian error states, loading progress, overlaid settings/history panels, and
  keyboard shortcuts.
- Initial assets: brand mark, application icons, and bundled Vazirmatn font.

### Changed

- Replaced the original minimal scaffold with a modular main/preload/renderer
  architecture and an isolated `WebContentsView` for the website.

## [0.1.0] - 2026-12-11

### Added

- Initial Electron scaffold that loaded the Maktabkhooneh website in an embedded
  view with a local toolbar.
