# Contributing

Thanks for improving Maktabkhooneh Desktop. This project is a Linux Electron client that embeds the official Maktabkhooneh website. Keep changes focused on the desktop shell, Linux integration, security, and testability; do not add fake course APIs or bypass authentication, DRM, or subscriptions.

## Prerequisites

- Node.js >= 22.12 (CI uses Node 24)
- pnpm 12.3.4 via Corepack
- Debian/Ubuntu x64 for packaging
- `ffmpeg`/`ffprobe` for codec tests
- `xvfb` for headless desktop tests on Linux CI

```bash
corepack enable
corepack prepare pnpm@12.3.4 --activate
pnpm install --frozen-lockfile
```

## Development workflow

```bash
pnpm dev          # build and launch
pnpm typecheck
pnpm lint
pnpm format
pnpm test
pnpm test:smoke
```

Do not mix package managers. `pnpm-lock.yaml` is the only committed lockfile.

## Architecture rules

- Keep the main process responsible for windows, sessions, IPC, native integration, settings, and security decisions.
- Keep the preload bridge small and typed. Expose named methods only; never expose `ipcRenderer`, `require`, `process`, or raw Electron objects.
- Keep the shell renderer and the embedded website isolated. Do not inject application scripts into the Maktabkhooneh page.
- All new IPC channels must validate the sender and their payloads.
- Navigation allowlists live in the main process. External links go through the system browser only after an `http`/`https` check.
- Do not disable `contextIsolation`, sandboxing, `webSecurity`, or TLS verification.
- Do not add media extraction, download bypasses, or DRM circumvention.

## TypeScript and linting

TypeScript 7.0.2 is the compiler, and Biome 2.6.10 handles linting and formatting. `tsc` is the source of truth for type errors; do not weaken types to silence lint. Biome parses TypeScript independently of the compiler, so it works with TypeScript 7 without a Babel parser. Prefer real types over `any` when touching code.

## Tests

- Unit tests cover settings validation, URL allowlists, and history behavior.
- `test:codecs` generates a local H.264/AAC MP4 and WebVTT file and verifies real Electron playback, rate, seek, captions, and fullscreen.
- `test:smoke` drives the packaged shell through CDP and covers navigation, overlays, settings, themes, zoom, errors, persistence, and restart.
- Live-network checks are allowed to skip when Maktabkhooneh is unreachable because of its intermittent server-side TLS failure. A skip is not a pass; record it accurately.

Never report a test as passing without running it. If a test requires an account, state that it is manual and pending.

## Commits and pull requests

Use logical, reviewable commits with conventional prefixes, for example:

```
feat: add custom frameless titlebar
fix: validate settings patch before applying zoom
test: cover restart persistence
docs: document Linux packaging
ci: pin release workflow actions
```

Pull requests should include:

- What changed and why
- Commands run and their results
- Screenshots for visual changes
- Security implications for IPC, navigation, session, or preload changes
- Known limitations or follow-up work

Do not force-push shared branches. Do not commit credentials, profiles, generated packages, or test artifacts.
