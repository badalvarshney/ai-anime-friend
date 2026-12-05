# Maya & Aiko — AI Anime Friend Web Application

A full-stack real-time AI Anime Companion web application featuring animated 2D anime characters on a sleek pure-black (`#000000`) interface, real-time Hindi/English/Hinglish voice conversation, lip-sync mouth animation, blinking, expressions, and persistent SQLite conversation memory.

## Tech Stack

- **Frontend:** React (Vite), Tailwind CSS v4, Lucide Icons, animated SVG/CSS 2D facial rig
- **Backend:** Node.js + Express, built-in `node:sqlite`, Multer (custom portrait upload)
- **AI Provider:** Google Gemini API only (with an offline multilingual fallback when unconfigured)
- **Voice:** Unified Gemini neural voice (`Aoede` via `gemini-2.5-flash-preview-tts`, with natural Hindi Devanagari + English Hinglish pronunciation) and waveform-driven lip-sync

## Quick Start

### 1. Install Dependencies

```bash
npm run install:all
```

### 2. Configure API Key (Backend Only)

Copy `.env.example` to `.env` in the project root and add your Gemini API key:

```env
GEMINI_API_KEY=your_actual_gemini_api_key_here
GEMINI_MODEL=gemini-flash-lite-latest
GEMINI_TTS_MODEL=gemini-2.5-flash-preview-tts
GEMINI_VOICE_NAME=Aoede
```

> **Security:** The Gemini API key is stored only on the backend (`.env` / `process.env`) and is never exposed to the frontend bundle or API responses. You can also configure it through **Settings → Gemini AI**.

### 3. Run Development Servers

```bash
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:5000`

### 4. Run Backend Tests & Production Build

```bash
npm run test:server
npm run build
```

## 2D Anime Characters

- **Maya** (`/characters/maya_2d.png`) — Wavy jet-black hair, bright blue eyes, silver hoop earrings, and a light-blue denim jacket over a white tee (default).
- **Aiko** (`/characters/aiko_2d.png`) — Midnight-violet hair, starry violet-blue eyes, and a dark modern hoodie with violet trim.
- Custom 2D anime portraits (`.png`, `.jpg`, `.webp`) can be uploaded in **Character → Upload Custom 2D Anime Portrait**.
