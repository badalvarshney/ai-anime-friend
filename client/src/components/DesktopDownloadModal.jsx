import { useEffect, useState } from 'react';
import {
  Download,
  CheckCircle2,
  Clock,
  ExternalLink,
  X,
  Terminal,
} from 'lucide-react';
import {
  isSafeDownloadUrl,
  isSafeExternalUrl,
} from '../config/downloads.js';

const PLATFORM_TABS = [
  { id: 'windows', label: 'Windows' },
  { id: 'linux', label: 'Ubuntu / Linux' },
  { id: 'macos', label: 'macOS' },
];

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

export default function DesktopDownloadModal({
  isOpen,
  onClose,
  manifest,
  detectedOS,
}) {
  const [selectedPlatform, setSelectedPlatform] = useState(() =>
    detectedOS === 'unknown' ? 'windows' : detectedOS
  );

  useEffect(() => {
    if (isOpen && detectedOS && detectedOS !== 'unknown') {
      setSelectedPlatform(detectedOS);
    }
  }, [isOpen, detectedOS]);

  if (!isOpen || !manifest) return null;

  const activePlatformData =
    manifest.platforms?.[selectedPlatform] || manifest.platforms?.windows;

  const hasReadyLinux =
    selectedPlatform === 'linux' &&
    activePlatformData?.installers?.some((inst) => inst.available);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Download Desktop App"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md"
    >
      <div className="w-full max-w-lg rounded-3xl bg-zinc-950 border border-white/12 shadow-2xl overflow-hidden text-zinc-100">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="text-base font-bold text-white">Download Desktop Software</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              {detectedOS !== 'unknown'
                ? `Detected OS: ${
                    detectedOS === 'windows'
                      ? 'Windows'
                      : detectedOS === 'macos'
                      ? 'macOS'
                      : 'Ubuntu / Linux'
                  } · Release v${manifest.version}`
                : `Select your operating system · Release v${manifest.version}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close download modal"
            className="p-2 rounded-xl hover:bg-white/10 text-zinc-400 hover:text-white transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Manual Platform Tabs */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-black border border-white/10">
            {PLATFORM_TABS.map((plat) => {
              const active = selectedPlatform === plat.id;
              const isDetected = detectedOS === plat.id;
              return (
                <button
                  key={plat.id}
                  type="button"
                  onClick={() => setSelectedPlatform(plat.id)}
                  className={`py-2 px-2 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                    active
                      ? 'bg-violet-600 text-white shadow'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900'
                  }`}
                >
                  <span>{plat.label}</span>
                  {isDetected && (
                    <span
                      className={`text-[9px] px-1.5 py-0.2 rounded-full ${
                        active ? 'bg-white/20 text-white' : 'bg-violet-500/20 text-violet-300'
                      }`}
                    >
                      Auto
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Active Platform Installers */}
          <div className="space-y-3">
            <div className="text-xs text-zinc-400">{activePlatformData.subtitle}</div>
            {activePlatformData.installers.map((inst) => {
              const sizeLabel = formatBytes(inst.sizeBytes);
              const isLocalDownload = typeof inst.url === 'string' && inst.url.startsWith('/downloads/');
              return (
                <div
                  key={inst.id}
                  className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-zinc-900/80 border border-white/10"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white flex items-center gap-2 flex-wrap">
                      <span>{inst.label}</span>
                      <span className="text-[11px] px-2 py-0.5 rounded-md bg-white/5 text-zinc-300 font-mono">
                        {inst.format}
                      </span>
                      {sizeLabel && (
                        <span className="text-[11px] text-zinc-400 font-normal">
                          {sizeLabel}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-400 truncate mt-0.5">{inst.filename}</p>
                  </div>

                  {inst.available && isSafeDownloadUrl(inst.url) ? (
                    <a
                      href={inst.url}
                      download={isLocalDownload ? inst.filename : undefined}
                      target={isLocalDownload ? undefined : '_blank'}
                      rel={isLocalDownload ? undefined : 'noopener noreferrer'}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold shrink-0 transition"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-semibold shrink-0">
                      <Clock className="w-3.5 h-3.5" />
                      <span>Coming Soon</span>
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {hasReadyLinux && (
            <div className="rounded-2xl bg-violet-950/25 border border-violet-500/20 px-3.5 py-2.5 text-[11px] text-zinc-300 flex items-start gap-2">
              <Terminal className="w-3.5 h-3.5 text-violet-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-medium text-violet-200">Ubuntu / Laptop Quick Install:</p>
                <p className="text-zinc-400">
                  <span className="font-mono text-zinc-300">.deb</span>: double-click or{' '}
                  <code className="text-zinc-200">sudo apt install ./AI-Anime-Friend-*.deb</code>
                  {' · '}
                  <span className="font-mono text-zinc-300">.AppImage</span>:{' '}
                  <code className="text-zinc-200">chmod +x *.AppImage &amp;&amp; ./*.AppImage</code>
                </p>
              </div>
            </div>
          )}

          {/* Official Release Link / Shared Brain Notice */}
          <div className="rounded-2xl bg-zinc-900/50 border border-white/8 p-3.5 flex items-center justify-between gap-3 text-xs text-zinc-400">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-violet-400 shrink-0" />
              <span>
                Uses your same AI brain, voice &amp; cloud-synced memory as the Web App.
              </span>
            </div>
            {manifest.releasesPageUrl && isSafeExternalUrl(manifest.releasesPageUrl) && (
              <a
                href={manifest.releasesPageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-violet-300 hover:text-violet-200 font-medium shrink-0"
              >
                <span>Releases</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
