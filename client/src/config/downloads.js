/**
 * Centralized desktop release configuration & OS detection.
 * Never invents download URLs: only configured http/https URLs are marked ready;
 * unset or invalid entries cleanly show "Coming Soon".
 */
export function isSafeExternalUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSafeDownloadUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (/^\/downloads\/[A-Za-z0-9._-]+$/.test(trimmed)) return true;
  return isSafeExternalUrl(trimmed);
}

export function detectClientOS() {
  if (typeof navigator === 'undefined') return 'unknown';
  const hint = [
    navigator.userAgentData?.platform,
    navigator.platform,
    navigator.userAgent,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (/win/.test(hint)) return 'windows';
  if (/mac|darwin/.test(hint) && !/iphone|ipad|ipod/.test(hint)) return 'macos';
  if (/ubuntu|linux|x11/.test(hint) && !/android/.test(hint)) return 'linux';
  return 'unknown';
}

function makeEnvInstaller({ id, label, format, filename, envUrl }) {
  const valid = isSafeExternalUrl(envUrl);
  return {
    id,
    label,
    format,
    filename,
    available: valid,
    status: valid ? 'ready' : 'coming_soon',
    url: valid ? envUrl.trim() : null,
  };
}

export function getDefaultReleaseManifest() {
  const version = (import.meta.env.VITE_RELEASE_VERSION || '1.0.0').trim();
  const webAppUrl = isSafeExternalUrl(import.meta.env.VITE_WEB_APP_URL)
    ? import.meta.env.VITE_WEB_APP_URL.trim()
    : null;
  const releasesPageUrl = isSafeExternalUrl(import.meta.env.VITE_GITHUB_RELEASES_URL)
    ? import.meta.env.VITE_GITHUB_RELEASES_URL.trim()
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
          makeEnvInstaller({
            id: 'win-exe',
            label: 'Download .exe Installer',
            format: '.exe',
            filename: `AI-Anime-Friend-Setup-${version}.exe`,
            envUrl: import.meta.env.VITE_RELEASE_WIN_URL,
          }),
        ],
      },
      linux: {
        id: 'linux',
        name: 'Ubuntu / Linux',
        subtitle: 'Ubuntu, Debian, Fedora & major distros',
        installers: [
          makeEnvInstaller({
            id: 'linux-deb',
            label: 'Download .deb Installer',
            format: '.deb',
            filename: `AI-Anime-Friend-${version}-amd64.deb`,
            envUrl: import.meta.env.VITE_RELEASE_LINUX_DEB_URL,
          }),
          makeEnvInstaller({
            id: 'linux-appimage',
            label: 'Download AppImage',
            format: '.AppImage',
            filename: `AI-Anime-Friend-${version}-x86_64.AppImage`,
            envUrl: import.meta.env.VITE_RELEASE_LINUX_APPIMAGE_URL,
          }),
        ],
      },
      macos: {
        id: 'macos',
        name: 'macOS',
        subtitle: 'macOS 12+ (Apple Silicon & Intel)',
        installers: [
          makeEnvInstaller({
            id: 'mac-dmg',
            label: 'Download .dmg Installer',
            format: '.dmg',
            filename: `AI-Anime-Friend-${version}.dmg`,
            envUrl: import.meta.env.VITE_RELEASE_MAC_URL,
          }),
        ],
      },
    },
  };
}

/**
 * Merges server /api/downloads manifest cleanly onto client defaults,
 * validating every URL before trusting it.
 */
export function mergeReleaseManifest(serverManifest) {
  const base = getDefaultReleaseManifest();
  if (!serverManifest || typeof serverManifest !== 'object') return base;

  const mergedPlatforms = { ...base.platforms };
  for (const key of ['windows', 'linux', 'macos']) {
    const srvPlat = serverManifest.platforms?.[key];
    if (!srvPlat?.installers) continue;
    mergedPlatforms[key] = {
      ...base.platforms[key],
      ...srvPlat,
      installers: srvPlat.installers.map((inst) => {
        const valid = isSafeDownloadUrl(inst?.url);
        return {
          ...inst,
          available: Boolean(inst?.available && valid),
          status: valid ? 'ready' : 'coming_soon',
          url: valid ? inst.url.trim() : null,
          sizeBytes: Number.isFinite(inst?.sizeBytes) ? inst.sizeBytes : null,
        };
      }),
    };
  }

  return {
    ...base,
    version: serverManifest.version || base.version,
    webAppUrl: isSafeExternalUrl(serverManifest.webAppUrl)
      ? serverManifest.webAppUrl
      : base.webAppUrl,
    releasesPageUrl: isSafeExternalUrl(serverManifest.releasesPageUrl)
      ? serverManifest.releasesPageUrl
      : base.releasesPageUrl,
    platforms: mergedPlatforms,
  };
}
