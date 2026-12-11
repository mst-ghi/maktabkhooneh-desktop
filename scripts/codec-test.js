'use strict';

/**
 * Codec / playback integration test.
 *
 * Serves a locally generated H.264 + AAC MP4 over HTTP, then loads it in the
 * same WebContentsView that renders Maktabkhooneh. The local test page is only
 * reachable when MK_TEST_ALLOW_LOCAL=1 (test builds), never in production.
 *
 * Verifies: metadata, actual playback progress, audio decoding, subtitle track,
 * playback rate, seek support, and HTML fullscreen hand-off to the main process.
 *
 * Run: pnpm test:codecs
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { _electron: electron, chromium } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const ARTIFACTS = path.join(ROOT, 'test-artifacts');
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'mk-codec-'));
const MP4 = path.join(WORK, 'test.mp4');
const DEBUG_PORT = 9334;
const results = [];
const report = { startedAt: new Date().toISOString(), checks: results };

function check(name, passed, detail) {
  results.push({ name, passed: Boolean(passed), detail });
  console.log(
    `${passed ? 'PASS' : 'FAIL'}  ${name}${detail !== undefined ? `  ${JSON.stringify(detail)}` : ''}`,
  );
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildVideo() {
  execFileSync(
    'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=640x360:rate=30',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:sample_rate=48000',
      '-t',
      '6',
      '-c:v',
      'libx264',
      '-profile:v',
      'high',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-movflags',
      '+faststart',
      MP4,
    ],
    { stdio: 'inherit' },
  );
  const probe = JSON.parse(
    execFileSync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_name,codec_type,width,height,sample_rate',
      '-of',
      'json',
      MP4,
    ]).toString(),
  );
  report.media = probe.streams;
}

const PAGE = `<!doctype html>
<html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>MK codec test</title>
<style>
 body{font-family:sans-serif;background:#111;color:#eee;margin:0;padding:24px}
 video{width:640px;max-width:90vw;background:#000;border-radius:8px}
 button{margin:12px 4px;padding:8px 14px}
</style></head><body>
<h1>MK codec test</h1>
<video id="v" controls preload="auto" playsinline src="/test.mp4">
  <track id="track" kind="captions" src="/test.vtt" srclang="fa" label="فارسی" default>
</video>
<div>
  <button id="play">Play</button>
  <button id="fs">Fullscreen</button>
</div>
<script>
  const v = document.getElementById('v');
  window.__state = { events: [] };
  for (const name of ['loadedmetadata','canplay','playing','pause','error','ended']) {
    v.addEventListener(name, () => window.__state.events.push(name));
  }
  document.getElementById('play').addEventListener('click', () => v.play());
  document.getElementById('fs').addEventListener('click', () => v.requestFullscreen());
</script>
</body></html>`;

const VTT =
  'WEBVTT\n\n00:00:00.000 --> 00:00:03.000\nسلام از مکتب‌خونه\n\n00:00:03.000 --> 00:00:06.000\nآزمایش زیرنویس فارسی\n';

function startServer() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(PAGE);
      return;
    }
    if (url.pathname === '/test.vtt') {
      res.writeHead(200, { 'Content-Type': 'text/vtt; charset=utf-8' });
      res.end(VTT);
      return;
    }
    if (url.pathname === '/test.mp4') {
      const stat = fs.statSync(MP4);
      const range = req.headers.range;
      if (range) {
        const match = /bytes=(\d+)-(\d*)/.exec(range);
        const start = match ? Number(match[1]) : 0;
        const end = match && match[2] ? Number(match[2]) : stat.size - 1;
        res.writeHead(206, {
          'Content-Type': 'video/mp4',
          'Accept-Ranges': 'bytes',
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Content-Length': end - start + 1,
        });
        fs.createReadStream(MP4, { start, end }).pipe(res);
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'video/mp4',
        'Accept-Ranges': 'bytes',
        'Content-Length': stat.size,
      });
      fs.createReadStream(MP4).pipe(res);
      return;
    }
    res.writeHead(404).end('not found');
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

async function findSitePage(browser, prefix, timeoutMs = 25000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const pages = browser.contexts().flatMap((context) => context.pages());
    const page = pages.find((candidate) => candidate.url().startsWith(prefix));
    if (page) return page;
    await wait(250);
  }
  const urls = browser.contexts().flatMap((context) => context.pages().map((page) => page.url()));
  throw new Error(`Site page ${prefix} not found. Open pages: ${urls.join(', ')}`);
}

async function main() {
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  buildVideo();
  const { server, port } = await startServer();
  const localBase = `http://127.0.0.1:${port}/`;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mk-codec-profile-'));

  const app = await electron.launch({
    args: ['.', `--remote-debugging-port=${DEBUG_PORT}`],
    cwd: ROOT,
    env: {
      ...process.env,
      MK_USER_DATA_DIR: profile,
      MK_DISABLE_TRAY: '1',
      MK_ALLOW_MULTIPLE: '1',
      MK_TEST_ALLOW_LOCAL: '1',
    },
  });

  try {
    const shell = await app.firstWindow();
    await shell.waitForSelector('.nav-item', { timeout: 15000 });
    report.shell = { title: await shell.title(), url: shell.url() };

    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${DEBUG_PORT}`);
    await shell.evaluate((url) => window.maktabApp.go(url), localBase);
    const site = await findSitePage(browser, localBase);

    await site.waitForSelector('#v', { timeout: 15000 });
    await site.waitForFunction(() => document.querySelector('#v')?.readyState >= 1, null, {
      timeout: 20000,
    });

    const capabilities = await site.evaluate(() => {
      const probe = document.createElement('video');
      const can = (type) => probe.canPlayType(type);
      return {
        h264Base: can('video/mp4; codecs="avc1.42E01E"'),
        h264High: can('video/mp4; codecs="avc1.64001F"'),
        aac: can('audio/mp4; codecs="mp4a.40.2"'),
        hlsNative: can('application/vnd.apple.mpegurl'),
        dashMse: window.MediaSource
          ? MediaSource.isTypeSupported('video/mp4; codecs="avc1.64001F"')
          : false,
      };
    });
    report.capabilities = capabilities;
    check(
      'Chromium reports H.264/AVC support',
      capabilities.h264Base !== '' && capabilities.h264High !== '',
      capabilities,
    );
    check('Chromium reports AAC support', capabilities.aac !== '', capabilities.aac);

    const metadata = await site.evaluate(() => {
      const video = document.querySelector('#v');
      return {
        duration: video.duration,
        width: video.videoWidth,
        height: video.videoHeight,
        readyState: video.readyState,
        error: video.error ? { code: video.error.code, message: video.error.message } : null,
      };
    });
    report.metadata = metadata;
    check('MP4 metadata parsed', metadata.readyState >= 1 && !metadata.error, metadata);
    check(
      'Video dimensions are 640x360',
      metadata.width === 640 && metadata.height === 360,
      metadata,
    );
    check(
      'Duration is about 6 seconds',
      metadata.duration > 5.4 && metadata.duration < 7,
      metadata.duration,
    );

    await site.click('#play');
    await wait(2000);
    const playback = await site.evaluate(async () => {
      const video = document.querySelector('#v');
      const track = video.textTracks[0];
      if (track) track.mode = 'showing';
      await new Promise((resolve) => setTimeout(resolve, 400));
      return {
        paused: video.paused,
        currentTime: video.currentTime,
        readyState: video.readyState,
        audioBytes:
          typeof video.webkitAudioDecodedByteCount === 'number'
            ? video.webkitAudioDecodedByteCount
            : null,
        videoBytes:
          typeof video.webkitVideoDecodedByteCount === 'number'
            ? video.webkitVideoDecodedByteCount
            : null,
        cues: track?.cues ? track.cues.length : null,
        failedCues: track?.cues ? Array.from(track.cues).map((cue) => cue.text) : [],
        events: window.__state.events,
      };
    });
    report.playback = playback;
    check('Playback started', playback.paused === false && playback.currentTime > 1, playback);
    check(
      'H.264 frames decoded',
      playback.videoBytes === null || playback.videoBytes > 0,
      playback.videoBytes,
    );
    check(
      'AAC audio decoded',
      playback.audioBytes === null || playback.audioBytes > 0,
      playback.audioBytes,
    );
    check(
      'WebVTT subtitle cues available',
      playback.cues === null || playback.cues >= 1,
      playback.cues,
    );

    const rate = await site.evaluate(async () => {
      const video = document.querySelector('#v');
      video.playbackRate = 1.5;
      const before = video.currentTime;
      await new Promise((resolve) => setTimeout(resolve, 1300));
      const after = video.currentTime;
      video.playbackRate = 1;
      return { before, after, delta: after - before, rate: video.playbackRate };
    });
    report.playbackRate = rate;
    check('Playback speed 1.5x takes effect', rate.delta > 1.2, rate);

    const seek = await site.evaluate(async () => {
      const video = document.querySelector('#v');
      video.currentTime = 4.5;
      await new Promise((resolve) => {
        const done = () => resolve();
        video.addEventListener('seeked', done, { once: true });
        setTimeout(done, 2500);
      });
      return {
        currentTime: video.currentTime,
        seeking: video.seeking,
        readyState: video.readyState,
      };
    });
    report.seek = seek;
    check('Seeking works', Math.abs(seek.currentTime - 4.5) < 0.8 && seek.readyState >= 2, seek);

    await site.screenshot({ path: path.join(ARTIFACTS, 'codec-video.png') });

    await site.click('#fs');
    await wait(1400);
    const fullscreenPage = await site.evaluate(() => ({
      fullscreenElement: document.fullscreenElement?.id || null,
      videoRect: document.querySelector('#v')?.getBoundingClientRect().toJSON(),
    }));
    const fullscreenWindow = await app.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows()[0];
      return { isFullScreen: window?.isFullScreen(), bounds: window?.getContentBounds() };
    });
    report.fullscreen = { ...fullscreenPage, ...fullscreenWindow };
    check('HTML video enters fullscreen', fullscreenPage.fullscreenElement === 'v', fullscreenPage);
    check(
      'Main process receives fullscreen hand-off',
      fullscreenWindow.isFullScreen === true,
      fullscreenWindow,
    );

    await site.screenshot({ path: path.join(ARTIFACTS, 'codec-fullscreen.png') });

    await site.keyboard.press('Escape');
    await wait(1200);
    const afterExit = await site
      .evaluate(() => Boolean(document.fullscreenElement))
      .catch(() => false);
    if (afterExit) {
      await site.evaluate(() => document.exitFullscreen()).catch(() => {});
      await wait(700);
    }
    const windowAfterExit = await app.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows()[0];
      return { isFullScreen: window?.isFullScreen(), bounds: window?.getContentBounds() };
    });
    report.fullscreenExit = windowAfterExit;
    check(
      'Leaving fullscreen restores the window',
      windowAfterExit.isFullScreen === false,
      windowAfterExit,
    );

    await shell.screenshot({ path: path.join(ARTIFACTS, 'shell.png') });
    report.finishedAt = new Date().toISOString();
    report.passed = results.every((entry) => entry.passed);
  } catch (error) {
    report.error = String(error?.stack || error);
    check('Test run completed without exceptions', false, String(error?.message || error));
  } finally {
    fs.writeFileSync(
      path.join(ARTIFACTS, 'codec-report.json'),
      `${JSON.stringify(report, null, 2)}\n`,
    );
    await app.close().catch(() => {});
    server.close();
  }

  if (!report.passed) process.exitCode = 1;
  console.log(`\nReport: ${path.join(ARTIFACTS, 'codec-report.json')}`);
}

main();
