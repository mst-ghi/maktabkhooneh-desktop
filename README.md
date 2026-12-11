# Maktabkhooneh Desktop (unofficial)

A small Linux desktop shell for the official Maktabkhooneh website. It uses Electron/Chromium and a persistent isolated browser session so users can sign in through the website itself and watch courses they are authorized to access.

## Status

This is an initial scaffold (0.1.0), not a verified production player. Actual login, course navigation, codec playback, fullscreen, and any DRM/Widevine requirements must be tested on the target Ubuntu/Debian system and with an authorized account.

## Requirements

- Ubuntu/Debian with a graphical desktop
- Node.js 20. or newer and npm
- Build dependencies required by Electron on Linux

## Run in development

```bash
npm install
npm start
```

## Build packages

```bash
npm run dist
```

Artifacts are written to `dist/` as AppImage and DEB packages.

## Design and security notes

- Login is performed on `https://maktabkhooneh.org/`; the app does not collect or store passwords itself.
- Browser cookies are stored in Electron's persistent `persist:maktabkhooneh` partition.
- Renderer Node.js integration is disabled and context isolation is enabled.
- Only HTTPS pages on `maktabkhooneh.org` and its subdomains are embedded. Other HTTP(S) links open in the system browser. If the site's legitimate authentication flow redirects to a third-party identity provider, that flow may need a narrowly scoped allowlist after testing.
- The app does not bypass DRM, download protected streams, or extract course media.

## Known limitations in this scaffold

- The first version embeds the official site in a dedicated content view; the custom UI currently provides navigation and a branded launch screen.
- Playback controls, picture-in-picture, resume tracking, and native notifications are not implemented yet.
- Electron's bundled Chromium codec/DRM capabilities vary by release and platform. Do not assume Widevine support.
