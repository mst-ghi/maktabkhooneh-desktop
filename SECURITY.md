# Security Policy

## Supported versions

Security fixes target the latest release on the `main` branch. Pre-release builds and older versions may not receive fixes.

## Reporting a vulnerability

Please do not open a public issue for a suspected vulnerability. Use GitHub's private vulnerability reporting:

<https://github.com/mst-ghi/maktabkhooneh-desktop/security/advisories/new>

Include:

- A description of the issue and its impact
- Steps to reproduce, including the Electron and distribution versions
- Whether the issue affects the desktop shell, the preload bridge, IPC, session handling, navigation, or packaging
- Any suggested mitigation

Do not include real account credentials, OTP codes, or private session data. The maintainers will acknowledge a report as soon as possible and coordinate disclosure after a fix is available.

## Security model

The application has three trust zones:

1. **Main process** — full Node.js and Electron privileges. Owns windows, session partitions, IPC, navigation policy, filesystem access, and native integration.
2. **Preload bridge** — a sandboxed, context-isolated bridge exposing a fixed `window.maktabApp` API. No raw `ipcRenderer`, `require`, or Node objects are exposed.
3. **Renderers** — the local `app://shell` UI and the remote Maktabkhooneh website. Both run with `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`; the remote site is never given application privileges.

### Controls

- IPC handlers require `event.sender === mainWindow.webContents`.
- Settings patches are allowlisted and clamped; generated files are written atomically with mode `0600`.
- The application stores no passwords. Authentication uses the official website session in the `persist:maktabkhooneh` partition.
- Navigation is restricted to `https://maktabkhooneh.org` and subdomains. Google OAuth is restricted to `accounts.google.com` in a hardened child window. Other destinations open in the system browser only for validated `http`/`https` URLs.
- The shell uses a strict CSP with no inline scripts, no remote scripts, and no network `connect-src`.
- The custom `app://` protocol serves only files under `dist/renderer` and rejects path traversal.
- TLS verification is not disabled.
- Auto-update is AppImage-only and reads only this repository's public GitHub
  release feed. `electron-updater` verifies the SHA-512 and size published in
  `latest-linux.yml` before installing. No GitHub token is embedded, and update
  checks do not weaken TLS or certificate validation. DEB installs are updated
  through the system package manager.
- Permissions are denied by default. Only fullscreen, clipboard write, and user-enabled notifications are granted.
- No DRM circumvention, protected-media extraction, or account-access bypass is implemented.

### Out of scope

- Vulnerabilities in the Maktabkhooneh website, its APIs, CDN, or account system. Report those to Maktabkhooneh.
- Vulnerabilities in Electron or Chromium that are already fixed in a newer supported release.
- Attacks that require the user to run an untrusted modified build or expose their own session files.
- Content access disputes, subscription enforcement, or DRM policy questions.

## Hardening checklist for contributors

Before merging security-sensitive changes, verify:

- No new `nodeIntegration: true`, `contextIsolation: false`, `sandbox: false`, or `webSecurity: false`.
- Every new IPC channel validates its sender and payload.
- No credentials, OTP codes, tokens, or session cookies are logged or committed.
- New navigation paths remain inside the allowlist or open externally.
- The strict CSP remains compatible with the built renderer.
- Settings/history files keep restrictive permissions and validation.
