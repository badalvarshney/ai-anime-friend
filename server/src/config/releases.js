/**
 * Centralized release and desktop installer configuration.
 * Only validates and serves real configured release URLs (never invents fake download links).
 * When an installer URL is empty or unset, marks it unavailable so the UI shows "Coming Soon".
 */
export function isValidDownloadUrl(rawUrl) {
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

function buildInstallerEntry({ id, label, format, filename, rawUrl }) {
  const valid = isValidDownloadUrl(rawUrl);
  return {
    id,
    label,
    format,
    filename,
    available: valid,
    status: valid ? 'ready' : 'coming_soon',
    url: valid ? rawUrl.trim() : null,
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
