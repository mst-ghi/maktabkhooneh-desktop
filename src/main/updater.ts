import { app } from 'electron';
import { autoUpdater } from 'electron-updater';

import type { UpdateStatus } from '../shared/types';

interface UpdaterOptions {
  currentVersion: string;
  isEnabled: () => boolean;
  onStatus: (status: UpdateStatus) => void;
  onDownloaded: (version: string) => void;
}

export interface AppUpdater {
  getStatus: () => UpdateStatus;
  check: (manual?: boolean) => Promise<UpdateStatus>;
  install: () => void;
  scheduleAutomaticCheck: () => void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Linux updates are supported only for the AppImage build. electron-updater
 * consumes `latest-linux.yml` from the public GitHub release, which carries
 * the SHA-512 of the new artifact. DEB installs are updated by the package
 * manager, so the updater reports them as unsupported instead of pretending.
 */
export function createUpdater(options: UpdaterOptions): AppUpdater {
  const supported = app.isPackaged && process.platform === 'linux' && Boolean(process.env.APPIMAGE);
  let status: UpdateStatus = {
    phase: supported ? 'idle' : 'unsupported',
    currentVersion: options.currentVersion,
    version: '',
    percent: 0,
    message: supported ? '' : 'بروزرسانی خودکار فقط برای نسخهٔ AppImage در دسترس است.',
    manual: false,
  };
  let activeCheck: Promise<UpdateStatus> | null = null;

  const setStatus = (patch: Partial<UpdateStatus>): UpdateStatus => {
    status = { ...status, ...patch };
    options.onStatus(status);
    return status;
  };

  if (supported) {
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.allowPrerelease = false;

    autoUpdater.on('checking-for-update', () => {
      setStatus({ phase: 'checking', percent: 0, message: '' });
    });
    autoUpdater.on('update-available', (info) => {
      setStatus({
        phase: 'available',
        version: info.version,
        message: `نسخهٔ ${info.version} در دسترس است و دانلود می‌شود.`,
      });
    });
    autoUpdater.on('download-progress', (progress) => {
      setStatus({
        phase: 'downloading',
        percent: Math.max(0, Math.min(100, Math.round(progress.percent))),
        message: 'در حال دانلود بروزرسانی…',
      });
    });
    autoUpdater.on('update-downloaded', (info) => {
      setStatus({
        phase: 'downloaded',
        version: info.version,
        percent: 100,
        message: `نسخهٔ ${info.version} آمادهٔ نصب است.`,
      });
      options.onDownloaded(info.version);
    });
    autoUpdater.on('update-not-available', (info) => {
      setStatus({
        phase: 'not-available',
        version: info.version,
        percent: 0,
        message: 'برنامه به‌روز است.',
      });
    });
    autoUpdater.on('error', (error) => {
      setStatus({
        phase: 'error',
        percent: 0,
        message: errorMessage(error),
      });
    });
  }

  const check = (manual = false): Promise<UpdateStatus> => {
    if (!supported) {
      status = { ...status, manual };
      options.onStatus(status);
      return Promise.resolve(status);
    }
    if (activeCheck) return activeCheck;

    status = { ...status, manual, phase: 'checking', percent: 0, message: '' };
    options.onStatus(status);

    activeCheck = autoUpdater
      .checkForUpdates()
      .then(() => status)
      .catch((error: unknown) => {
        setStatus({ phase: 'error', percent: 0, message: errorMessage(error) });
        return status;
      })
      .finally(() => {
        activeCheck = null;
      });

    return activeCheck;
  };

  const install = (): void => {
    if (status.phase !== 'downloaded') return;
    setImmediate(() => {
      autoUpdater.quitAndInstall(false, true);
    });
  };

  const scheduleAutomaticCheck = (): void => {
    if (!supported || !options.isEnabled()) return;
    const timer = setTimeout(() => {
      if (options.isEnabled()) void check(false);
    }, 15_000);
    timer.unref?.();
  };

  return {
    getStatus: () => status,
    check,
    install,
    scheduleAutomaticCheck,
  };
}
