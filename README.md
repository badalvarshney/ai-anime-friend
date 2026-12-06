# AI Anime Friend — Web Application & Desktop Software

A full-stack, real-time **AI Anime Companion** product built with one shared React UI, Node.js AI brain, and cloud-synced memory — available seamlessly both as a **Web Application** (Landing Page + browser app) and as native **Desktop Software** for **Windows**, **Ubuntu / Linux**, and **macOS**.

---

## Key Features

### Dual-Platform Product (Shared Brain & Cloud Memory)
- **Product Landing Page (`/`):** Pure-black (`#000000`) showcase with subtle purple accents, interactive character preview, **Open Web App** button, and **Download Desktop App** flow with automatic OS detection (Windows, Ubuntu/Linux, macOS) + manual platform selector.
- **Web Application (`/app`):** Runs directly in modern desktop and mobile browsers with zero installation required.
- **Electron Desktop Software ([`desktop/`](desktop/)):** Packages the shared React frontend cleanly inside a hardened Electron shell (`Windows .exe`, `Ubuntu/Linux .deb` & `.AppImage`, `macOS .dmg`) with microphone permission support and single-instance management.
- **Cloud Account Sync:** Register or sign in (`scrypt` password hashing + token sessions in SQLite) to synchronize conversations, AI memory, active companion, and preferences across Web and Desktop devices.

### Real-Time 2D Stage & Voice Experience
- **Locked `100vh` Cinema Stage:** Pure `#000000` background, flush bottom character framing, smooth **Stage Loading Screen** (`img.decode()` + first WebGL frame synchronization) for zero pop-in on reload or character switches, and always-on **4-layer voice-reactive Ambient Light** tuned per character palette.
- **60fps 2D Rig ([`AnimeCharacter2D.jsx`](client/src/components/AnimeCharacter2D.jsx)):** WebGL hair-breeze shaders, natural blinking, subtle pointer-reactive eye shimmer, breathing/idle sway, emotion badges (`Thinking…`, `❗`, `✦`), and real-time audio-amplitude lip-sync.
- **Three Interaction Modes:** Clean bottom control bar switching smoothly between **Text** (live quick input), **Speak** (press/hold-to-talk voice turns), and **Call** (continuous hands-free voice conversation), plus Spacebar and Bluetooth earphone Play/Pause remote controls.
- **Bilingual Hindi, English & Hinglish AI + Voice:** Powered by Google Gemini (`gemini-3.1-flash-lite` default, configurable via backend `.env`) paired with natural per-character neural female voices (`Aoede`, `Leda`, `Despina`, `Zephyr`, with `MsEdgeTTS` `hi-IN-SwaraNeural` neural streaming support).
- **Edge Drawers:** Hover or swipe from the left edge for **Companion Selection, Inline Rename (`Edit Name`), Cloud History & Desktop Download**; hover or swipe from the right edge for **Voice Controls, Mute, Test Voice Output, Earphone/Key Remote & Settings**.

---

## 2D Anime Companions

| ID | Name | Portrait | Style & Voice Profile |
| :--- | :--- | :--- | :--- |
| `maya-2d` | **Maya** *(Default)* | `/characters/maya_2d.png` | Wavy jet-black hair, bright blue eyes, silver hoops, denim jacket (`Aoede`) |
| `aiko-2d` | **Aiko** | `/characters/aiko_2d.png` | Midnight-violet hair, starry eyes, dark modern jacket (`Leda`) |
| `hana-2d` | **Hana** | `/characters/hana_2d.png` | Chestnut hair, warm amber eyes, pink-gem earrings (`Despina`) |
| `sora-2d` | **Sora** | `/characters/sora_2d.png` | Beige cap, black headphones, wavy brown hair, cozy cream sweatshirt (`Zephyr`) |

Users can rename any companion inline from the Left Sidebar or upload custom 2D portraits (`.png`, `.jpg`, `.webp` via Multer).

---

## Architecture & Repository Layout

```text
├── client/                         # Shared React + Vite + Tailwind CSS v4 frontend
│   ├── public/                     # Character artwork + favicon.ico / PNG / apple-touch-icon assets
│   └── src/
│       ├── components/             # AnimeCharacter2D, LandingPage, DesktopDownloadModal, AuthModal, Drawers, SettingsModal
│       ├── config/downloads.js     # OS detection + safe release manifest merging
│       ├── hooks/useLiveCall.js    # Microphone capture, MediaSession remote & viseme playback
│       └── services/api.js         # Auth-aware REST client (VITE_API_URL / loopback desktop bridge)
├── server/                         # Node.js + Express + node:sqlite backend API
│   ├── src/
│   │   ├── config/                 # Environment loader (.env) & centralized release manifest
│   │   ├── db/database.js          # SQLite schema & character/settings seeding
│   │   ├── middleware/             # Auth guard, error handler, input validation
│   │   ├── routes/                 # auth, chat/call, speech, characters, memories, settings
│   │   └── services/               # aiService, speechService, authService, memoryService, conversationService
│   └── tests/api.test.js           # Automated API test suite (13 tests via node:test)
├── desktop/                        # Electron desktop wrapper & electron-builder targets
│   ├── main.cjs                    # Hardened BrowserWindow, loopback renderer, mic permissions & smoke test
│   ├── preload.cjs                 # Strict contextBridge exposing desktopApp metadata
│   ├── build/                      # Desktop application icons (512x512 icon.png & multi-res Linux icons)
│   └── package.json                # Windows (nsis .exe), Linux (.deb, .AppImage), macOS (.dmg) config
├── .github/workflows/
│   └── desktop-release.yml         # Multi-OS CI build & GitHub Releases publisher
├── vercel.json                     # Frontend Vercel build & SPA rewrite configuration
└── .env.example                    # Backend & release environment variable template
```

---

## Quick Start (Local Development)

### 1. Install All Dependencies

```bash
npm run install:all
```

### 2. Configure Environment Variables (Backend Only)

Copy `.env.example` to `.env` in the repository root:

```bash
cp .env.example .env
```

Set your Gemini API key inside `.env` (never committed or exposed to frontend code):

```env
PORT=5000
CLIENT_ORIGIN=http://localhost:5173
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.1-flash-lite
```

### 3. Run Frontend & Backend Together

```bash
npm run dev
```

- **Landing Page:** `http://localhost:5173/`
- **Web App:** `http://localhost:5173/app`
- **Backend API:** `http://localhost:5000/api`

### 4. Run Tests & Production Frontend Build

```bash
npm run test:server   # Runs all 13 backend integration tests (node --test)
npm run build         # Builds client/dist via Vite
```

---

## Desktop Application (Electron)

### Development Mode

With `npm run dev` running, launch Electron pointing to the live Vite dev server:

```bash
npm run desktop:dev
```

### Local Production Package Builds

Ensure `npm run build` has generated `client/dist`, or use the combined root scripts:

```bash
npm run desktop:build:linux   # Builds .deb & .AppImage into release/ (on Linux)
npm run desktop:build:win     # Builds Setup .exe into release/ (on Windows or Linux with Wine)
npm run desktop:build:mac     # Builds .dmg into release/ (on macOS)
```

### Automated Cross-Platform Releases (GitHub Actions)

[`.github/workflows/desktop-release.yml`](.github/workflows/desktop-release.yml) builds all platforms in parallel on `windows-latest`, `ubuntu-latest`, and `macos-latest` and publishes the installers to **GitHub Releases**:
- Trigger automatically by pushing a tag (`git tag v1.0.0 && git push origin v1.0.0`), or
- Trigger manually via GitHub **Actions → Desktop Release (Windows, Linux, macOS) → Run workflow**.

---

## Production Deployment (Vercel + Backend Host)

1. **Backend (`server/`):** Deploy on Render, Railway, or a Linux VPS with `npm --prefix server start`. Configure:
   - `GEMINI_API_KEY`, `CLIENT_ORIGIN` (note: `*.vercel.app` origins are also allowed automatically)
   - `RELEASE_VERSION`, `RELEASE_WIN_URL`, `RELEASE_LINUX_DEB_URL`, `RELEASE_LINUX_APPIMAGE_URL`, `RELEASE_MAC_URL`, `GITHUB_RELEASES_URL` (leave installer URLs empty if unavailable — the UI validates URLs safely and shows `Coming Soon`).
2. **Frontend (`client/` on Vercel):** Import the repository on Vercel with root directory `.`. [`vercel.json`](vercel.json) automatically installs and builds `client/dist` and handles `/app` SPA rewrites cleanly. Set Vercel environment variables:
   - `VITE_API_URL` → your deployed backend base URL (e.g. `https://your-backend.onrender.com`)
   - Optional release link mirrors: `VITE_RELEASE_VERSION`, `VITE_RELEASE_WIN_URL`, `VITE_RELEASE_LINUX_DEB_URL`, `VITE_RELEASE_LINUX_APPIMAGE_URL`, `VITE_RELEASE_MAC_URL`, `VITE_GITHUB_RELEASES_URL`.

---

## Security Practices

- **No Secrets in Client Code:** API keys stay strictly on the Node.js backend; `GET /api/settings` masks secrets cleanly.
- **Hardened Electron Renderer:** `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`, `webSecurity: true`, external navigation blocked except validated `https:` links via `shell.openExternal`, and origin-scoped microphone permission checks.
- **Validated Release Links:** Installer URLs are strictly validated (`http:`/`https:` or verified `/downloads/` release artifacts) before rendering active download buttons.
- **Password & Session Hygiene:** Passwords are salted and hashed with `crypto.scryptSync` + constant-time `crypto.timingSafeEqual` verification, backed by expiring bearer session tokens.
