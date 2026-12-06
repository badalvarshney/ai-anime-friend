import fs from 'node:fs';
import path from 'node:path';
import { SERVER_ROOT } from './env.js';

export const RELEASE_DIR = path.resolve(SERVER_ROOT, '../release');
export const SAFE_INSTALLER_NAME_RE = /^AI-Anime-Friend-[A-Za-z0-9._-]+\.(exe|deb|AppImage|dmg)$/;
const MIN_INSTALLER_BYTES = 10 * 1024 * 1024; // 10 MB guard prevents serving incomplete build stubs

/**
 * Centralized release and desktop installer configuration.
 * Only validates and serves real configured release URLs or verified locally built installers.
 * When an installer URL is empty/unset and no built file exists on disk, shows "Coming Soon".
 */
export function isValidDownloadUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (/^\/downloads\/AI-Anime-Friend-[A-Za-z0-9._-]+\.(exe|deb|AppImage|dmg)$/.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function findLocalRelease(filename) {
  if (!filename || !SAFE_INSTALLER_NAME_RE.test(filename)) return null;
  const candidate = path.resolve(RELEASE_DIR, filename);
  if (!candidate.startsWith(`${RELEASE_DIR}${path.sep}`)) return null;
  try {
    const stat = fs.statSync(candidate);
    if (stat.isFile() && stat.size >= MIN_INSTALLER_BYTES) {
      return {
        url: `/downloads/${filename}`,
        sizeBytes: stat.size,
      };
    }
  } catch {
    // Release file not built on disk yet
  }
  return null;
}

function buildInstallerEntry({ id, label, format, filename, rawUrl }) {
  const hasExplicitEnv = typeof rawUrl === 'string' && rawUrl.trim().length > 0;
  if (hasExplicitEnv) {
    const valid = isValidDownloadUrl(rawUrl);
    return {
      id,
      label,
      format,
      filename,
      available: valid,
      status: valid ? 'ready' : 'coming_soon',
      url: valid ? rawUrl.trim() : null,
      sizeBytes: null,
    };
  }

  const localBuild = findLocalRelease(filename);
  if (localBuild) {
    return {
      id,
      label,
      format,
      filename,
      available: true,
      status: 'ready',
      url: localBuild.url,
      sizeBytes: localBuild.sizeBytes,
    };
  }

  return {
    id,
    label,
    format,
    filename,
    available: false,
    status: 'coming_soon',
    url: null,
    sizeBytes: null,
  };
}

export function getReleaseManifest() {
  const version = (process.env.RELEASE_VERSION || '1.0.0').trim();
  const webAppUrl = isValidDownloadUrl(process.env.WEB_APP_URL)
    ? process.env.WEB_APP_URL.trim()
    : null;
  const releasesPageUrl = isValidDownloadUrl(process.env.GITHUB_RELEASES_URL)
    ? process.env.GITHUB_RELEASES_URL.trim()
    : null;

  return {
    productName: 'AI Anime Friend',
    version,
    webAppUrl,
    releasesPageUrl,
    platforms: {
      windows: {
        id: 'windows',
        name: 'Windows',
        subtitle: 'Windows 10 / 11 (64-bit)',
        installers: [
          buildInstallerEntry({
            id: 'win-exe',
            label: 'Download .exe Installer',
            format: '.exe',
            filename: `AI-Anime-Friend-Setup-${version}.exe`,
            rawUrl: process.env.RELEASE_WIN_URL,
          }),
        ],
      },
      linux: {
        id: 'linux',
        name: 'Ubuntu / Linux',
        subtitle: 'Ubuntu, Debian, Fedora & major distros',
        installers: [
          buildInstallerEntry({
            id: 'linux-deb',
            label: 'Download .deb Installer',
            format: '.deb',
            filename: `AI-Anime-Friend-${version}-amd64.deb`,
            rawUrl: process.env.RELEASE_LINUX_DEB_URL,
          }),
          buildInstallerEntry({
            id: 'linux-appimage',
            label: 'Download AppImage',
            format: '.AppImage',
            filename: `AI-Anime-Friend-${version}-x86_64.AppImage`,
            rawUrl: process.env.RELEASE_LINUX_APPIMAGE_URL,
          }),
        ],
      },
      macos: {
        id: 'macos',
        name: 'macOS',
        subtitle: 'macOS 12+ (Apple Silicon & Intel)',
        installers: [
          buildInstallerEntry({
            id: 'mac-dmg',
            label: 'Download .dmg Installer',
            format: '.dmg',
            filename: `AI-Anime-Friend-${version}.dmg`,
            rawUrl: process.env.RELEASE_MAC_URL,
          }),
        ],
      },
    },
  };
}
