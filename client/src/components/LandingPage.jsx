import { useEffect, useMemo, useState } from 'react';
import {
  Globe,
  Monitor,
  Download,
  ArrowRight,
  Sparkles,
  CheckCircle2,
  Clock,
  ExternalLink,
  X,
  UserCircle2,
} from 'lucide-react';
import { api } from '../services/api.js';
import {
  detectClientOS,
  getDefaultReleaseManifest,
  isSafeExternalUrl,
  mergeReleaseManifest,
} from '../config/downloads.js';

const PLATFORM_TABS = [
  { id: 'windows', label: 'Windows' },
  { id: 'linux', label: 'Ubuntu / Linux' },
  { id: 'macos', label: 'macOS' },
];

export default function LandingPage({
  onOpenWebApp,
  authUser,
  onOpenAuth,
  featuredCharacter,
}) {
  const detectedOS = useMemo(() => detectClientOS(), []);
  const [selectedPlatform, setSelectedPlatform] = useState(() =>
    detectedOS === 'unknown' ? 'windows' : detectedOS
  );
  const [downloadModalOpen, setDownloadModalOpen] = useState(false);
  const [manifest, setManifest] = useState(() => getDefaultReleaseManifest());

  useEffect(() => {
    let active = true;
    api
      .getDownloads()
      .then((res) => {
        if (active && res?.platforms) {
          setManifest(mergeReleaseManifest(res));
        }
      })
      .catch(() => {
        // Keep centralized client release config cleanly if backend is offline
      });
    return () => {
      active = false;
    };
  }, []);

  const handleOpenWebClick = () => {
    if (
      manifest.webAppUrl &&
      isSafeExternalUrl(manifest.webAppUrl) &&
      typeof window !== 'undefined' &&
      new URL(manifest.webAppUrl).origin !== window.location.origin
    ) {
      window.location.href = manifest.webAppUrl;
      return;
    }
    onOpenWebApp();
  };

  const activePlatformData = manifest.platforms[selectedPlatform] || manifest.platforms.windows;

  return (
    <div className="fixed inset-0 h-[100vh] w-full overflow-y-auto overflow-x-hidden bg-black text-zinc-100 selection:bg-violet-500/30">
      {/* Subtle violet radial ambient glows on pure black */}
      <div
        className="pointer-events-none fixed inset-0 overflow-hidden"
        aria-hidden="true"
      >
        <div className="absolute -top-32 left-1/4 w-[520px] h-[520px] rounded-full bg-violet-700/12 blur-[130px]" />
        <div className="absolute bottom-0 right-1/5 w-[440px] h-[440px] rounded-full bg-purple-600/10 blur-[120px]" />
      </div>

      <div className="relative z-10 min-h-full max-w-6xl mx-auto px-5 sm:px-8 py-5 flex flex-col justify-between">
        {/* Clean Minimal Header */}
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-violet-600/20 border border-violet-500/40 flex items-center justify-center shadow-lg shadow-violet-600/20">
              <Sparkles className="w-4 h-4 text-violet-300" />
            </div>
            <div>
              <span className="text-sm sm:text-base font-bold tracking-tight text-white">
                AI Anime Friend
              </span>
              <span className="hidden sm:inline-block ml-2.5 text-[11px] px-2 py-0.5 rounded-full bg-violet-500/15 border border-violet-500/30 text-violet-300">
                v{manifest.version}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenAuth}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-zinc-950/90 hover:bg-zinc-900 border border-white/12 hover:border-violet-400/50 text-xs font-medium text-zinc-200 transition cursor-pointer"
          >
            <UserCircle2 className="w-4 h-4 text-violet-400" />
            <span>{authUser ? authUser.displayName || authUser.email : 'Cloud Sign In'}</span>
          </button>
        </header>

        {/* Main Hero: 2 Prominent Options + 2D Anime Companion */}
        <main className="my-auto py-8 lg:py-4 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-violet-500/10 border border-violet-500/25 text-xs font-medium text-violet-300">
                <span className="w-2 h-2 rounded-full bg-violet-400 animate-pulse" />
                Web Application &amp; Desktop Software · Shared Cloud Memory
              </div>

              <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.12]">
                Your Real-Time{' '}
                <span className="bg-gradient-to-r from-violet-300 via-purple-400 to-fuchsia-300 bg-clip-text text-transparent">
                  AI Anime Friend
                </span>
              </h1>

              <p className="text-sm sm:text-base text-zinc-400 max-w-xl leading-relaxed">
                Talk naturally in English, Hindi, or Hinglish with live 2D companions, expressive
                voice conversations, and synced cloud memory — directly in your browser or on your
                desktop.
              </p>
            </div>

            {/* Two Prominent Product Options */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              {/* Option A: OPEN WEB APP */}
              <div className="group rounded-3xl bg-zinc-950/90 border border-violet-500/35 hover:border-violet-400 p-5 flex flex-col justify-between gap-5 shadow-2xl shadow-violet-950/20 transition">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="w-10 h-10 rounded-2xl bg-violet-600/20 border border-violet-400/30 flex items-center justify-center text-violet-300">
                      <Globe className="w-5 h-5" />
                    </span>
                    <span className="text-[10px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      No Install
                    </span>
                  </div>
                  <h2 className="text-sm font-bold tracking-wider uppercase text-white pt-1">
                    OPEN WEB APP
                  </h2>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    Use AI Anime Friend directly in your browser.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleOpenWebClick}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold shadow-lg shadow-violet-600/30 transition cursor-pointer active:scale-[0.99]"
                >
                  <span>Open Web App</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                </button>
              </div>

              {/* Option B: DOWNLOAD DESKTOP APP */}
              <div className="group rounded-3xl bg-zinc-950/90 border border-white/12 hover:border-violet-400/60 p-5 flex flex-col justify-between gap-5 shadow-2xl transition">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="w-10 h-10 rounded-2xl bg-zinc-900 border border-white/15 flex items-center justify-center text-violet-300">
                      <Monitor className="w-5 h-5" />
                    </span>
                    <span className="text-[10px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-zinc-900 text-zinc-300 border border-white/10">
                      {detectedOS === 'windows'
                        ? 'Windows'
                        : detectedOS === 'macos'
                        ? 'macOS'
                        : detectedOS === 'linux'
                        ? 'Linux'
                        : 'Win · Linux · Mac'}
                    </span>
                  </div>
                  <h2 className="text-sm font-bold tracking-wider uppercase text-white pt-1">
                    DOWNLOAD DESKTOP APP
                  </h2>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    Install AI Anime Friend on your computer.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setDownloadModalOpen(true)}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-white/15 hover:border-violet-400/50 text-white text-sm font-semibold transition cursor-pointer active:scale-[0.99]"
                >
                  <Download className="w-4 h-4 text-violet-400" />
                  <span>Download Desktop App</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right Column: Existing 2D Anime Companion Showcase on Pure Black */}
          <div className="lg:col-span-5 flex items-center justify-center">
            <div className="relative w-full max-w-[340px] sm:max-w-[380px] aspect-[896/1040] flex items-center justify-center">
              <div className="absolute inset-8 rounded-full bg-violet-600/20 blur-3xl animate-pulse" />
              <img
                src={featuredCharacter?.imageUrl || '/characters/maya_2d.png'}
                alt={featuredCharacter?.name || 'Maya — AI Anime Friend'}
                className="relative z-10 w-full h-full object-contain select-none drop-shadow-[0_0_45px_rgba(139,92,246,0.22)] transition-transform duration-700 hover:scale-[1.02]"
                style={{
                  WebkitMaskImage:
                    'radial-gradient(ellipse 88% 92% at 50% 50%, black 72%, transparent 100%)',
                  maskImage:
                    'radial-gradient(ellipse 88% 92% at 50% 50%, black 72%, transparent 100%)',
                }}
              />
            </div>
          </div>
        </main>

        {/* Subtle Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 pt-2 border-t border-white/5">
          <span>AI Anime Friend · Shared AI Brain, Voice &amp; Cloud Sync</span>
          <span>Windows (.exe) · Ubuntu/Linux (.deb, .AppImage) · macOS (.dmg)</span>
        </footer>
      </div>

      {/* Desktop App OS-Detected & Manual Installer Selector Modal */}
      {downloadModalOpen && (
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
                onClick={() => setDownloadModalOpen(false)}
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
                {activePlatformData.installers.map((inst) => (
                  <div
                    key={inst.id}
                    className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-zinc-900/80 border border-white/10"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white flex items-center gap-2">
                        <span>{inst.label}</span>
                        <span className="text-[11px] px-2 py-0.5 rounded-md bg-white/5 text-zinc-300 font-mono">
                          {inst.format}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 truncate mt-0.5">{inst.filename}</p>
                    </div>

                    {inst.available && isSafeExternalUrl(inst.url) ? (
                      <a
                        href={inst.url}
                        target="_blank"
                        rel="noopener noreferrer"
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
                ))}
              </div>

              {/* Official Release Link / Fallback Notice */}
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
      )}
    </div>
  );
}
