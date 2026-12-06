import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Send,
  Square,
  Volume2,
  VolumeX,
  Headphones,
  MessageSquare,
  Phone,
  RotateCcw,
  Loader2,
  AlertTriangle,
  Download,
  X,
} from 'lucide-react';
import { api, getStoredAuthToken, setStoredAuthToken } from './services/api.js';
import {
  detectClientOS,
  getDefaultReleaseManifest,
  mergeReleaseManifest,
} from './config/downloads.js';
import AnimeCharacter2D from './components/AnimeCharacter2D.jsx';
import LandingPage from './components/LandingPage.jsx';
import DesktopDownloadModal from './components/DesktopDownloadModal.jsx';
import AuthModal from './components/AuthModal.jsx';
import LeftEdgeDrawer from './components/LeftEdgeDrawer.jsx';
import RightEdgeDrawer from './components/RightEdgeDrawer.jsx';
import SettingsModal from './components/SettingsModal.jsx';
import { useLiveCall } from './hooks/useLiveCall.js';

function resolveInitialView() {
  if (typeof window === 'undefined') return 'landing';
  if (window.desktopApp?.isElectron) return 'app';
  const { pathname, hash, search } = window.location;
  const params = new URLSearchParams(search);
  if (
    pathname === '/app' ||
    pathname.startsWith('/app/') ||
    hash === '#/app' ||
    params.get('app') === '1'
  ) {
    return 'app';
  }
  return 'landing';
}

const CHAR_CACHE_KEY = 'ai_anime_active_character_v1';

function readCachedCharacter() {
  try {
    const raw = localStorage.getItem(CHAR_CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveCachedCharacter(char) {
  if (!char?.id) return;
  try {
    localStorage.setItem(
      CHAR_CACHE_KEY,
      JSON.stringify({
        id: char.id,
        name: char.name,
        type: char.type || '2d',
        imageUrl: char.imageUrl || char.vrmUrl,
      })
    );
  } catch {
    // ignore storage quota errors
  }
}

export default function App() {
  const [cachedChar] = useState(() => readCachedCharacter());
  const [initialHydrated, setInitialHydrated] = useState(false);
  const [characterStageReady, setCharacterStageReady] = useState(false);
  const [settings, setSettings] = useState({
    aiProvider: 'gemini',
    language: 'auto',
    autoSpeak: true,
    continuousListening: true,
    memoryEnabled: true,
    theme: 'dark',
    activeCharacterId: cachedChar?.id || 'maya-2d',
    companionName: cachedChar?.name || 'Maya',
  });
  const [characters, setCharacters] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [activeConversationId, setActiveConversationId] = useState('default');
  const [messages, setMessages] = useState([]);
  const [memories, setMemories] = useState([]);
  const [emotion, setEmotion] = useState('happy');
  const [isThinking, setIsThinking] = useState(false);
  const [statusBanner, setStatusBanner] = useState('');

  const isDesktopApp = Boolean(typeof window !== 'undefined' && window.desktopApp?.isElectron);
  const [activeView, setActiveView] = useState(() => resolveInitialView());
  const [authUser, setAuthUser] = useState(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [leftOpen, setLeftOpen] = useState(false);
  const [rightOpen, setRightOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [downloadModalOpen, setDownloadModalOpen] = useState(false);
  const detectedOS = useMemo(() => detectClientOS(), []);
  const [downloadManifest, setDownloadManifest] = useState(() =>
    getDefaultReleaseManifest()
  );
  const [activeMode, setActiveMode] = useState(null); // null -> 3 options (text | speak | call)
  const [quickTextInput, setQuickTextInput] = useState('');

  const leftCloseTimerRef = useRef(null);
  const rightCloseTimerRef = useRef(null);
  const touchStartRef = useRef(null);
  const pressStartRef = useRef(0);
  const startedFromIdleRef = useRef(false);
  const suppressNextClickRef = useRef(false);

  useEffect(() => {
    document.documentElement.classList.add('dark');
  }, []);

  const loadInitialData = useCallback(async () => {
    try {
      const token = getStoredAuthToken();
      const [meRes, settingsRes, charsRes, convsRes, memRes, dlRes] = await Promise.all([
        token ? api.getMe().catch(() => ({ user: null })) : Promise.resolve({ user: null }),
        api.getSettings(),
        api.getCharacters(),
        api.getConversations(),
        api.getMemories(),
        api.getDownloads().catch(() => null),
      ]);
      if (dlRes?.platforms) {
        setDownloadManifest(mergeReleaseManifest(dlRes));
      }
      if (token && !meRes?.user) {
        setStoredAuthToken('');
      }
      setAuthUser(meRes?.user || null);
      setSettings(settingsRes.settings);
      setCharacters(charsRes.characters);
      setConversations(convsRes.conversations);
      setMemories(memRes.memories);
      const resolvedChar =
        charsRes.characters.find((c) => c.id === settingsRes.settings?.activeCharacterId) ||
        charsRes.characters[0];
      if (resolvedChar) saveCachedCharacter(resolvedChar);
      setInitialHydrated(true);

      const firstConvId = convsRes.conversations[0]?.id || 'default';
      setActiveConversationId(firstConvId);
      const convDetail = await api.getConversation(firstConvId);
      setMessages(convDetail.conversation?.messages || []);
    } catch (err) {
      setStatusBanner(`Unable to connect to backend: ${err.message}`);
      setInitialHydrated(true);
    }
  }, []);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  useEffect(() => {
    if (typeof window === 'undefined' || isDesktopApp) return undefined;
    const onPopState = () => {
      setActiveView(resolveInitialView());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [isDesktopApp]);

  const openWebAppView = useCallback(() => {
    if (typeof window !== 'undefined' && !isDesktopApp && window.location.pathname !== '/app') {
      try {
        window.history.pushState({ view: 'app' }, '', '/app');
      } catch {
        // ignore history error
      }
    }
    setActiveView('app');
  }, [isDesktopApp]);

  const openLandingView = useCallback(() => {
    if (isDesktopApp) return;
    setLeftOpen(false);
    setRightOpen(false);
    setSettingsOpen(false);
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      try {
        window.history.pushState({ view: 'landing' }, '', '/');
      } catch {
        // ignore
      }
    }
    setActiveView('landing');
  }, [isDesktopApp]);

  const activeCharacter = useMemo(
    () =>
      characters.find((c) => c.id === settings.activeCharacterId) ||
      characters[0] ||
      cachedChar ||
      null,
    [characters, settings.activeCharacterId, cachedChar]
  );

  const isStageLoading = !initialHydrated || !activeCharacter || !characterStageReady;

  // Background-warm sibling companion portraits after initial load for faster switches
  useEffect(() => {
    if (!initialHydrated || !characterStageReady || characters.length === 0) return;
    characters.forEach((c) => {
      const url = c?.imageUrl || c?.vrmUrl;
      if (!url || url === (activeCharacter?.imageUrl || activeCharacter?.vrmUrl)) return;
      const preload = new Image();
      preload.crossOrigin = 'anonymous';
      preload.src = url;
    });
  }, [initialHydrated, characterStageReady, characters, activeCharacter]);

  useEffect(() => {
    if (activeView === 'landing') {
      document.title = 'AI Anime Friend — Web & Desktop Companion';
      return;
    }
    if (activeCharacter?.name) {
      document.title = `${activeCharacter.name} — AI Anime Friend`;
    }
  }, [activeView, activeCharacter?.name]);

  const handleSendMessage = useCallback(
    async (text, { includeAudio = true } = {}) => {
      const trimmed = text.trim();
      if (!trimmed) return null;

      const optimisticId = `temp-${Date.now()}`;
      setMessages((prev) => [
        ...prev,
        { id: optimisticId, role: 'user', content: trimmed, emotion: 'neutral' },
      ]);
      setIsThinking(true);
      setEmotion('thinking');

      try {
        const res = await api.sendMessage({
          conversationId: activeConversationId,
          message: trimmed,
          language: settings.language,
          includeAudio,
        });

        setMessages((prev) => [
          ...prev.filter((m) => m.id !== optimisticId),
          res.userMessage,
          res.assistantMessage,
        ]);
        setEmotion(res.emotion || 'happy');

        api.getMemories().then((r) => setMemories(r.memories)).catch(() => {});
        api.getConversations().then((r) => setConversations(r.conversations)).catch(() => {});

        return res;
      } catch (err) {
        setEmotion('sad');
        setStatusBanner(`Connection error: ${err.message}`);
        return null;
      } finally {
        setIsThinking(false);
      }
    },
    [activeConversationId, settings.language]
  );

  const handleCallGreeting = useCallback(async () => {
    setEmotion('happy');
    try {
      const res = await api.greetCall({
        conversationId: activeConversationId,
        language: settings.language,
        includeAudio: true,
      });
      if (res?.assistantMessage) {
        setMessages((prev) => [...prev, res.assistantMessage]);
      }
      return res;
    } catch {
      return null;
    }
  }, [activeConversationId, settings.language]);

  const handleVoiceAudioTurn = useCallback(
    async (audioBlob) => {
      setIsThinking(true);
      setEmotion('thinking');
      try {
        const form = new FormData();
        form.append('audio', audioBlob, 'speech.webm');
        form.append('conversationId', activeConversationId);
        form.append('language', settings.language || 'auto');

        const res = await api.sendVoiceTurn(form);
        if (res?.ignored) {
          setEmotion('neutral');
          return res;
        }
        if (res?.userMessage && res?.assistantMessage) {
          setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
          setEmotion(res.emotion || 'happy');
          api.getMemories().then((r) => setMemories(r.memories)).catch(() => {});
          api.getConversations().then((r) => setConversations(r.conversations)).catch(() => {});
        }
        return res;
      } catch (err) {
        setEmotion('sad');
        setStatusBanner(`Voice turn error: ${err.message}`);
        return null;
      } finally {
        setIsThinking(false);
      }
    },
    [activeConversationId, settings.language]
  );

  const voice = useLiveCall({
    settings,
    characterId: activeCharacter?.id || settings.activeCharacterId,
    companionName: activeCharacter?.name || 'Maya',
    onVoiceAudioTurn: handleVoiceAudioTurn,
    onInterrupt: () => {
      setIsThinking(false);
      setEmotion('neutral');
    },
    onRemoteOpenSpeak: () => {
      setActiveMode((prev) => (prev === 'call' ? 'call' : 'speak'));
    },
  });

  const latestAssistantReply = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i]?.role === 'assistant' && messages[i]?.content) return messages[i];
    }
    return null;
  }, [messages]);

  const handleOpenMode = async (mode) => {
    setActiveMode(mode);
    if (mode === 'call') {
      await voice.startCall();
    }
  };

  const handleCloseActiveMode = () => {
    if (voice.isCallActive) voice.endCall();
    if (voice.isRecording) voice.cancelRecording();
    voice.interruptSpeech();
    setIsThinking(false);
    setEmotion('neutral');
    setActiveMode(null);
  };

  // Keyboard & Hardware Earphone / Media-Key Hold-or-Tap control (works hands-free from a distance)
  const keyPressStartRef = useRef(0);
  const keyStartedFromIdleRef = useRef(false);

  useEffect(() => {
    const isTypingTarget = (el) => {
      if (!el) return false;
      const tag = el.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
    };

    const onKeyDown = (e) => {
      if (activeView !== 'app' || settingsOpen || authOpen) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const mediaToggleKeys = new Set([
        'MediaPlayPause',
        'MediaTrackNext',
        'MediaTrackPrevious',
        'HeadsetHook',
        'F8',
      ]);
      if (voice.remoteControlEnabled && (mediaToggleKeys.has(e.code) || mediaToggleKeys.has(e.key))) {
        e.preventDefault();
        if (!e.repeat) voice.triggerRemoteSpeakToggle();
        return;
      }
      if (voice.remoteControlEnabled && (e.code === 'MediaStop' || e.key === 'MediaStop')) {
        e.preventDefault();
        if (voice.isRecording) voice.cancelRecording();
        else if (voice.isSpeaking) voice.interruptSpeech();
        return;
      }

      if (e.key === 'Escape') {
        if (voice.isRecording) {
          e.preventDefault();
          voice.cancelRecording();
        } else if (voice.isSpeaking) {
          e.preventDefault();
          voice.interruptSpeech();
          setIsThinking(false);
          setEmotion('neutral');
        }
        return;
      }

      if (!voice.remoteControlEnabled) return;
      if (isTypingTarget(document.activeElement)) return;
      if (activeMode === 'text' || activeMode === 'call') return;

      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        if (e.repeat) return;
        if (!voice.isRecording) {
          setActiveMode('speak');
          keyPressStartRef.current = Date.now();
          keyStartedFromIdleRef.current = true;
          voice.startRecording();
        } else {
          keyStartedFromIdleRef.current = false;
        }
      }
    };

    const onKeyUp = (e) => {
      if (activeView !== 'app' || !voice.remoteControlEnabled || settingsOpen || authOpen) return;
      if (isTypingTarget(document.activeElement)) return;
      if (activeMode === 'text' || activeMode === 'call') return;

      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        if (keyStartedFromIdleRef.current) {
          const heldMs = Date.now() - keyPressStartRef.current;
          keyStartedFromIdleRef.current = false;
          if (heldMs >= 350) {
            voice.stopAndSendRecording();
          }
        } else if (voice.isRecording) {
          voice.stopAndSendRecording();
        }
      }
    };

    const onWindowBlur = () => {
      keyStartedFromIdleRef.current = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [
    activeView,
    settingsOpen,
    authOpen,
    activeMode,
    voice.remoteControlEnabled,
    voice.isRecording,
    voice.isSpeaking,
    voice.startRecording,
    voice.stopAndSendRecording,
    voice.cancelRecording,
    voice.interruptSpeech,
    voice.triggerRemoteSpeakToggle,
  ]);

  const handleTextChatSend = async (text) => {
    const res = await handleSendMessage(text, { includeAudio: !voice.isMuted });
    if (res?.assistantMessage?.content && !voice.isMuted) {
      const inlineAudio = res.audioBase64
        ? {
            base64: res.audioBase64,
            mimeType: res.audioMimeType,
            firstChunkText: res.audioFirstChunkText,
          }
        : null;
      voice.speak(res.assistantMessage.content, res.language, res.emotion, inlineAudio);
    }
  };

  const handleQuickTextSubmit = async (e) => {
    e.preventDefault();
    const trimmed = quickTextInput.trim();
    if (!trimmed || isThinking) return;
    setQuickTextInput('');
    await handleTextChatSend(trimmed);
  };

  const handleMicPointerDown = (e) => {
    if (e.button !== 0) return;
    suppressNextClickRef.current = false;
    if (!voice.isRecording) {
      pressStartRef.current = Date.now();
      startedFromIdleRef.current = true;
      voice.startRecording();
    } else {
      startedFromIdleRef.current = false;
    }
  };

  const handleMicPointerUp = () => {
    if (!startedFromIdleRef.current) return;
    const heldMs = Date.now() - pressStartRef.current;
    startedFromIdleRef.current = false;
    if (heldMs >= 350) {
      // Hold-to-talk release: stop recording & send immediately
      suppressNextClickRef.current = true;
      voice.stopAndSendRecording();
    } else {
      // Quick tap: stay open so user can speak comfortably, then tap again to send
      suppressNextClickRef.current = true;
    }
  };

  const handleMicClick = () => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    if (voice.isRecording) {
      voice.stopAndSendRecording();
    } else {
      voice.startRecording();
    }
  };

  // Edge hover proximity detection (desktop) + swipe gestures (mobile)
  const openLeft = useCallback(() => {
    if (leftCloseTimerRef.current) clearTimeout(leftCloseTimerRef.current);
    setLeftOpen(true);
  }, []);

  const scheduleCloseLeft = useCallback(() => {
    if (leftCloseTimerRef.current) clearTimeout(leftCloseTimerRef.current);
    leftCloseTimerRef.current = setTimeout(() => setLeftOpen(false), 240);
  }, []);

  const openRight = useCallback(() => {
    if (rightCloseTimerRef.current) clearTimeout(rightCloseTimerRef.current);
    setRightOpen(true);
  }, []);

  const scheduleCloseRight = useCallback(() => {
    if (rightCloseTimerRef.current) clearTimeout(rightCloseTimerRef.current);
    rightCloseTimerRef.current = setTimeout(() => setRightOpen(false), 240);
  }, []);

  useEffect(() => {
    const onMouseMove = (e) => {
      if (settingsOpen) return;
      const edgeZone = 26;
      if (e.clientX <= edgeZone) {
        openLeft();
      } else if (e.clientX >= window.innerWidth - edgeZone) {
        openRight();
      }
    };

    const onTouchStart = (e) => {
      const t = e.touches?.[0];
      if (!t) return;
      touchStartRef.current = { x: t.clientX, y: t.clientY };
    };

    const onTouchEnd = (e) => {
      const start = touchStartRef.current;
      const t = e.changedTouches?.[0];
      touchStartRef.current = null;
      if (!start || !t) return;
      const dx = t.clientX - start.x;
      const dy = Math.abs(t.clientY - start.y);
      if (dy > 70) return;

      if (start.x < 50 && dx > 55) {
        setLeftOpen(true);
      } else if (leftOpen && dx < -55) {
        setLeftOpen(false);
      } else if (start.x > window.innerWidth - 50 && dx < -55) {
        setRightOpen(true);
      } else if (rightOpen && dx > 55) {
        setRightOpen(false);
      }
    };

    window.addEventListener('mousemove', onMouseMove, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
    };
  }, [settingsOpen, leftOpen, rightOpen, openLeft, openRight]);

  const handleSelectConversation = async (id) => {
    setActiveConversationId(id);
    const conv = await api.getConversation(id);
    setMessages(conv.conversation?.messages || []);
  };

  const handleNewConversation = async () => {
    const res = await api.createConversation(`Call with ${activeCharacter?.name || 'Maya'}`);
    setConversations((prev) => [res.conversation, ...prev]);
    setActiveConversationId(res.conversation.id);
    setMessages([]);
  };

  const handleDeleteConversation = async (id) => {
    await api.deleteConversation(id);
    const convs = await api.getConversations();
    setConversations(convs.conversations);
    const nextId = convs.conversations[0]?.id || 'default';
    setActiveConversationId(nextId);
    const conv = await api.getConversation(nextId);
    setMessages(conv.conversation?.messages || []);
  };

  const handleUpdateSettings = async (patch) => {
    const res = await api.updateSettings(patch);
    setSettings(res.settings);
  };

  const handleSelectCharacter = async (char) => {
    if (!char || char.id === settings.activeCharacterId) return;
    voice.interruptSpeech();
    setCharacterStageReady(false);
    saveCachedCharacter(char);
    setSettings((prev) => ({
      ...prev,
      activeCharacterId: char.id,
      companionName: char.name,
    }));
    await handleUpdateSettings({
      activeCharacterId: char.id,
      companionName: char.name,
    });
  };

  const handleRenameCharacter = async (id, name) => {
    const res = await api.updateCharacterAppearance(id, { name });
    setCharacters((prev) => prev.map((c) => (c.id === id ? res.character : c)));
    if (id === settings.activeCharacterId) {
      saveCachedCharacter(res.character);
      await handleUpdateSettings({ companionName: res.character.name });
    }
  };

  const activeError = voice.callError || statusBanner;

  if (activeView === 'landing' && !isDesktopApp) {
    return (
      <>
        <LandingPage
          onOpenWebApp={openWebAppView}
          authUser={authUser}
          onOpenAuth={() => setAuthOpen(true)}
          featuredCharacter={activeCharacter}
          manifest={downloadManifest}
        />
        <AuthModal
          isOpen={authOpen}
          onClose={() => setAuthOpen(false)}
          user={authUser}
          onAuthSuccess={async (user) => {
            setAuthUser(user);
            await loadInitialData();
          }}
          onLogout={async () => {
            await api.logout().catch(() => {});
            setStoredAuthToken('');
            setAuthUser(null);
            await loadInitialData();
          }}
        />
      </>
    );
  }

  return (
    <div className="fixed inset-0 w-full h-[100vh] max-h-[100vh] overflow-hidden select-none pure-black-bg text-zinc-100">
      {/* Fullscreen 2D Anime Companion — Clean pure-black stage (always-on Ambient Light + zero-jank load reveal) */}
      {initialHydrated && activeCharacter && (
        <AnimeCharacter2D
          character={activeCharacter}
          emotion={emotion}
          isSpeaking={voice.isSpeaking}
          isListening={voice.isRecording}
          isThinking={isThinking && !voice.isRecording}
          visemeRef={voice.visemeRef}
          onReadyChange={setCharacterStageReady}
        />
      )}

      {/* Stage Loading Screen (snaps on instantly when switching/loading, fades out smoothly once ready) */}
      <div
        role="status"
        aria-live="polite"
        aria-hidden={!isStageLoading}
        className={`fixed inset-0 z-30 flex flex-col items-center justify-center bg-black ${
          isStageLoading
            ? 'opacity-100 pointer-events-auto transition-none'
            : 'opacity-0 pointer-events-none transition-opacity duration-500 ease-out'
        }`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute w-[340px] h-[340px] rounded-full blur-3xl bg-violet-600/20 animate-pulse"
        />
        <div className="relative flex flex-col items-center gap-4 px-6">
          <div className="relative w-14 h-14 flex items-center justify-center">
            <div className="absolute inset-0 rounded-full border-2 border-violet-500/20" />
            <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-violet-400 border-r-fuchsia-400 animate-spin" />
            <div className="w-3 h-3 rounded-full bg-violet-400 shadow-[0_0_16px_rgba(167,139,250,0.85)] animate-pulse" />
          </div>
          <div className="flex flex-col items-center gap-1 text-center">
            <span className="text-sm font-semibold tracking-wide text-zinc-100">
              {`Loading ${activeCharacter?.name || cachedChar?.name || 'companion'}…`}
            </span>
            <span className="text-[11px] text-zinc-400">
              Preparing character &amp; ambient stage
            </span>
          </div>
        </div>
      </div>

      {/* Top-right subtle Download Software pill (Web browser only, hidden in Desktop App) */}
      {!isDesktopApp && !isStageLoading && (
        <button
          type="button"
          onClick={() => setDownloadModalOpen(true)}
          aria-label="Download Desktop App"
          className="fixed top-4 right-5 z-20 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-zinc-950/85 hover:bg-zinc-900 border border-white/12 hover:border-violet-400/60 text-zinc-200 hover:text-white text-xs font-semibold shadow-lg shadow-black/70 backdrop-blur-xl transition cursor-pointer active:scale-95"
        >
          <Download className="w-3.5 h-3.5 text-violet-400 shrink-0" />
          <span>Download App</span>
        </button>
      )}

      {/* Bottom Interaction Bar: 3 Initial Options (Text | Speak | Call) -> Active Mode + Right-Side Close (X) */}
      <div
        className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2.5 w-full max-w-3xl px-3 sm:px-6 pointer-events-none transition-opacity duration-500 ${
          isStageLoading ? 'opacity-0' : 'opacity-100'
        }`}
      >
        {/* Default 3-Option Selector */}
        {activeMode === null && (
          <div className="pointer-events-auto flex items-center gap-2.5 sm:gap-3 px-3 py-2 rounded-full bg-zinc-950/90 border border-white/12 shadow-2xl shadow-black/90 backdrop-blur-xl">
            <button
              type="button"
              onClick={() => handleOpenMode('text')}
              aria-label="Open Text mode"
              className="flex items-center gap-2 px-5 sm:px-6 py-3 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-white/10 hover:border-violet-400/60 text-zinc-100 text-sm sm:text-base font-semibold transition cursor-pointer active:scale-95"
            >
              <MessageSquare className="w-4 h-4 text-violet-400 shrink-0" />
              <span>Text</span>
            </button>

            <button
              type="button"
              onClick={() => handleOpenMode('speak')}
              aria-label="Open Speak mode"
              className="flex items-center gap-2 px-5 sm:px-6 py-3 rounded-full bg-violet-600 hover:bg-violet-500 text-white text-sm sm:text-base font-semibold shadow-lg shadow-violet-600/35 transition cursor-pointer active:scale-95"
            >
              <Mic className="w-4 h-4 shrink-0" />
              <span>Speak</span>
            </button>

            <button
              type="button"
              onClick={() => handleOpenMode('call')}
              aria-label="Open Call mode"
              className="flex items-center gap-2 px-5 sm:px-6 py-3 rounded-full bg-emerald-600/90 hover:bg-emerald-500 text-white text-sm sm:text-base font-semibold shadow-lg shadow-emerald-600/30 transition cursor-pointer active:scale-95"
            >
              <Phone className="w-4 h-4 shrink-0" />
              <span>Call</span>
            </button>
          </div>
        )}

        {/* Active Mode 1: Text Chat + Right-Side Close */}
        {activeMode === 'text' && (
          <div className="pointer-events-auto w-full flex flex-col items-center gap-2.5">
            {latestAssistantReply && (
              <div className="w-full max-w-2xl rounded-2xl bg-zinc-950/88 border border-white/10 px-4 py-2.5 text-xs sm:text-sm text-zinc-100 shadow-2xl backdrop-blur-xl max-h-32 overflow-y-auto custom-scroll">
                <span className="text-[11px] font-semibold text-violet-300 mr-1.5">
                  {activeCharacter?.name || 'Maya'}:
                </span>
                <span className="text-zinc-200 leading-relaxed">{latestAssistantReply.content}</span>
              </div>
            )}

            <div className="w-full max-w-2xl flex items-center gap-2 sm:gap-2.5 flex-nowrap">
              <button
                type="button"
                onClick={voice.toggleMute}
                aria-label={voice.isMuted ? 'Unmute Speaker' : 'Mute Speaker'}
                title={voice.isMuted ? 'Speaker Muted — Click to Enable' : 'Speaker On — Click to Mute'}
                className={`flex items-center justify-center w-11 h-11 sm:w-12 sm:h-12 rounded-full border backdrop-blur-xl shadow-xl transition cursor-pointer shrink-0 ${
                  voice.isMuted
                    ? 'bg-rose-500/20 border-rose-500/50 text-rose-300 hover:bg-rose-500/30'
                    : voice.isSpeaking
                    ? 'bg-violet-600/30 border-violet-400 text-violet-200 animate-pulse'
                    : 'bg-zinc-900/90 border-white/15 text-zinc-100 hover:border-violet-400'
                }`}
              >
                {voice.isMuted ? <VolumeX className="w-4 h-4 sm:w-5 sm:h-5" /> : <Volume2 className="w-4 h-4 sm:w-5 sm:h-5" />}
              </button>

              <form
                onSubmit={handleQuickTextSubmit}
                className="flex-1 min-w-0 flex items-center gap-2 p-1.5 rounded-full bg-zinc-950/92 border border-white/15 shadow-2xl backdrop-blur-xl"
              >
                <input
                  type="text"
                  value={quickTextInput}
                  onChange={(e) => setQuickTextInput(e.target.value)}
                  placeholder={`Message ${activeCharacter?.name || 'Maya'}…`}
                  aria-label="Text message input"
                  autoFocus
                  className="flex-1 min-w-0 bg-transparent px-4 py-2.5 text-sm sm:text-base text-zinc-100 placeholder-zinc-500 outline-none"
                />
                {voice.isSpeaking && (
                  <button
                    type="button"
                    onClick={voice.interruptSpeech}
                    aria-label="Stop AI speaking"
                    title="Stop AI voice"
                    className="p-2.5 rounded-full bg-rose-600/25 hover:bg-rose-600/45 border border-rose-500/40 text-rose-200 transition cursor-pointer shrink-0"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                  </button>
                )}
                <button
                  type="submit"
                  disabled={!quickTextInput.trim() || isThinking}
                  aria-label="Send message"
                  className="flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white transition cursor-pointer shrink-0"
                >
                  {isThinking ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                </button>
              </form>

              <button
                type="button"
                onClick={handleCloseActiveMode}
                aria-label="Close Text mode"
                title="Close & show options"
                className="flex items-center justify-center w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-zinc-900/95 hover:bg-zinc-800 border border-white/15 hover:border-white/30 text-zinc-200 shadow-xl backdrop-blur-xl transition cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
        )}

        {/* Active Mode 2: Hold-or-Tap to Speak + Right-Side Close */}
        {activeMode === 'speak' && (
          <div className="pointer-events-auto w-full flex flex-col items-center gap-1.5">
            <div className="flex items-center justify-center gap-2 sm:gap-3 flex-nowrap max-w-full">
              {/* Speaker On / Mute Toggle */}
              <button
                type="button"
                onClick={voice.toggleMute}
                aria-label={voice.isMuted ? 'Unmute Speaker' : 'Mute Speaker'}
                title={voice.isMuted ? 'Speaker Muted — Click to Enable' : 'Speaker On — Click to Mute'}
                className={`flex items-center justify-center w-10 h-10 sm:w-12 sm:h-12 rounded-full border backdrop-blur-xl shadow-xl transition cursor-pointer shrink-0 ${
                  voice.isMuted
                    ? 'bg-rose-500/20 border-rose-500/50 text-rose-300 hover:bg-rose-500/30'
                    : voice.isSpeaking
                    ? 'bg-violet-600/30 border-violet-400 text-violet-200 animate-pulse'
                    : 'bg-zinc-900/90 border-white/15 text-zinc-100 hover:border-violet-400'
                }`}
              >
                {voice.isMuted ? <VolumeX className="w-4 h-4 sm:w-5 sm:h-5" /> : <Volume2 className="w-4 h-4 sm:w-5 sm:h-5" />}
              </button>

              {/* Big Prominent Hold-or-Tap to Speak & Send Button */}
              <button
                type="button"
                onPointerDown={handleMicPointerDown}
                onPointerUp={handleMicPointerUp}
                onPointerCancel={() => {
                  startedFromIdleRef.current = false;
                }}
                onClick={handleMicClick}
                className={`flex items-center gap-2 sm:gap-3 px-4 sm:px-8 py-3 sm:py-3.5 rounded-full text-xs sm:text-base font-semibold whitespace-nowrap shadow-2xl transition transform active:scale-95 cursor-pointer select-none shrink-0 ${
                  voice.isRecording
                    ? 'bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-zinc-950 shadow-emerald-500/40 ring-4 ring-emerald-400/30'
                    : voice.isSpeaking
                    ? 'bg-amber-500 hover:bg-amber-400 text-zinc-950 shadow-amber-500/40 ring-2 ring-amber-300/40'
                    : 'bg-violet-600 hover:bg-violet-500 text-white shadow-violet-600/40 hover:scale-[1.03]'
                }`}
              >
                {voice.isRecording ? (
                  <>
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-ping shrink-0" />
                    <span>
                      {`0:${String(voice.recordingSeconds % 60).padStart(2, '0')} · Tap / Release to Send`}
                    </span>
                    <Send className="w-4 h-4 shrink-0" />
                  </>
                ) : voice.isSpeaking ? (
                  <>
                    <Mic className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                    <span>Tap to Interrupt &amp; Speak</span>
                  </>
                ) : isThinking ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>Thinking… Tap to Speak</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                    <span>Hold or Tap to Speak</span>
                  </>
                )}
              </button>

              {/* Earphone / Bluetooth / Spacebar Remote Mode Toggle */}
              <button
                type="button"
                onClick={voice.toggleRemoteControl}
                aria-label={
                  voice.remoteControlEnabled
                    ? 'Disable Earphone & Spacebar Remote Speak'
                    : 'Enable Earphone & Spacebar Remote Speak'
                }
                aria-pressed={voice.remoteControlEnabled}
                title={
                  voice.remoteControlEnabled
                    ? 'Earphone / Bluetooth & Spacebar Remote ON'
                    : 'Earphone / Bluetooth & Spacebar Remote OFF'
                }
                className={`flex items-center justify-center w-10 h-10 sm:w-12 sm:h-12 rounded-full border backdrop-blur-xl shadow-xl transition cursor-pointer shrink-0 ${
                  voice.remoteControlEnabled
                    ? 'bg-violet-600/25 border-violet-400/60 text-violet-200 hover:bg-violet-600/35'
                    : 'bg-zinc-900/90 border-white/15 text-zinc-500 hover:text-zinc-300 hover:border-white/30'
                }`}
              >
                <Headphones className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>

              {/* Stop AI Speaking button ONLY while AI is speaking */}
              {voice.isSpeaking && !voice.isRecording && (
                <button
                  type="button"
                  onClick={voice.interruptSpeech}
                  aria-label="Stop AI speaking"
                  title="Stop AI voice"
                  className="flex items-center justify-center w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-rose-600/25 hover:bg-rose-600/45 border border-rose-500/50 text-rose-200 shadow-xl backdrop-blur-xl transition cursor-pointer shrink-0"
                >
                  <Square className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current" />
                </button>
              )}

              {/* Discard Recording button ONLY while recording */}
              {voice.isRecording && (
                <button
                  type="button"
                  onClick={voice.cancelRecording}
                  aria-label="Cancel voice recording"
                  title="Discard recording"
                  className="flex items-center justify-center w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-zinc-900/90 hover:bg-rose-600/30 border border-white/15 hover:border-rose-500/50 text-zinc-300 hover:text-rose-200 shadow-xl backdrop-blur-xl transition cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}

              {/* Right-Side Close Icon -> Returns to Text / Speak / Call */}
              <button
                type="button"
                onClick={handleCloseActiveMode}
                aria-label="Close Speak mode"
                title="Close & show options"
                className="flex items-center justify-center w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-zinc-900/95 hover:bg-zinc-800 border border-white/15 hover:border-white/30 text-zinc-200 shadow-xl backdrop-blur-xl transition cursor-pointer shrink-0"
              >
                <X className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            </div>

            {voice.remoteControlEnabled && (
              <span className="text-[10px] tracking-wide text-zinc-500 hidden sm:inline">
                Spacebar (Hold/Tap) · Earphone / Bluetooth Play-Pause · Esc to Stop
              </span>
            )}
          </div>
        )}

        {/* Active Mode 3: Live Hands-Free Call + Right-Side Close */}
        {activeMode === 'call' && (
          <div className="pointer-events-auto flex items-center justify-center gap-2 sm:gap-3 flex-nowrap">
            {/* Speaker Mute Toggle */}
            <button
              type="button"
              onClick={voice.toggleMute}
              aria-label={voice.isMuted ? 'Unmute Speaker' : 'Mute Speaker'}
              title={voice.isMuted ? 'Speaker Muted — Click to Enable' : 'Speaker On — Click to Mute'}
              className={`flex items-center justify-center w-10 h-10 sm:w-12 sm:h-12 rounded-full border backdrop-blur-xl shadow-xl transition cursor-pointer shrink-0 ${
                voice.isMuted
                  ? 'bg-rose-500/20 border-rose-500/50 text-rose-300 hover:bg-rose-500/30'
                  : 'bg-zinc-900/90 border-white/15 text-zinc-100 hover:border-violet-400'
              }`}
            >
              {voice.isMuted ? <VolumeX className="w-4 h-4 sm:w-5 sm:h-5" /> : <Volume2 className="w-4 h-4 sm:w-5 sm:h-5" />}
            </button>

            {/* Call Mic Mute Toggle */}
            <button
              type="button"
              onClick={voice.toggleCallMicMute}
              aria-label={voice.isCallMicMuted ? 'Unmute call mic' : 'Mute call mic'}
              title={voice.isCallMicMuted ? 'Call Mic Muted' : 'Call Mic Live'}
              className={`flex items-center justify-center w-10 h-10 sm:w-12 sm:h-12 rounded-full border backdrop-blur-xl shadow-xl transition cursor-pointer shrink-0 ${
                voice.isCallMicMuted
                  ? 'bg-rose-500/20 border-rose-500/50 text-rose-300 hover:bg-rose-500/30'
                  : 'bg-emerald-600/25 border-emerald-400/50 text-emerald-200 hover:bg-emerald-600/35'
              }`}
            >
              {voice.isCallMicMuted ? <MicOff className="w-4 h-4 sm:w-5 sm:h-5" /> : <Mic className="w-4 h-4 sm:w-5 sm:h-5" />}
            </button>

            {/* Live Call Status Pill (Tap while speaking to interrupt immediately) */}
            <button
              type="button"
              onClick={() => {
                if (voice.isSpeaking) {
                  voice.interruptSpeech();
                  setIsThinking(false);
                } else if (!voice.isCallActive) {
                  voice.startCall();
                }
              }}
              className={`flex items-center gap-2 sm:gap-2.5 px-5 sm:px-7 py-3 sm:py-3.5 rounded-full text-xs sm:text-base font-semibold whitespace-nowrap shadow-2xl border backdrop-blur-xl transition cursor-pointer shrink-0 ${
                voice.isCallSpeechDetected
                  ? 'bg-emerald-500 text-zinc-950 border-emerald-300 ring-4 ring-emerald-400/30'
                  : voice.isSpeaking
                  ? 'bg-amber-500 hover:bg-amber-400 text-zinc-950 border-amber-300'
                  : isThinking
                  ? 'bg-violet-600/80 text-white border-violet-400/50'
                  : 'bg-zinc-900/95 text-emerald-200 border-emerald-500/40'
              }`}
            >
              {voice.isCallSpeechDetected ? (
                <>
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-ping shrink-0" />
                  <span>Listening to You…</span>
                </>
              ) : isThinking ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Thinking…</span>
                </>
              ) : voice.isSpeaking ? (
                <>
                  <Square className="w-4 h-4 fill-current shrink-0" />
                  <span>Tap to Interrupt</span>
                </>
              ) : voice.isCallMicMuted ? (
                <>
                  <MicOff className="w-4 h-4 shrink-0" />
                  <span>Call Mic Muted</span>
                </>
              ) : voice.isCallActive ? (
                <>
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                  <span>Call Active · Speak Anytime</span>
                </>
              ) : (
                <>
                  <Phone className="w-4 h-4 shrink-0" />
                  <span>Reconnect Call</span>
                </>
              )}
            </button>

            {/* Right-Side Close Icon -> Ends Call & Returns to Text / Speak / Call */}
            <button
              type="button"
              onClick={handleCloseActiveMode}
              aria-label="Close Call mode"
              title="End Call & show options"
              className="flex items-center justify-center w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-rose-600/85 hover:bg-rose-500 text-white shadow-xl shadow-rose-600/30 transition cursor-pointer shrink-0"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>
        )}
      </div>

      {/* Dismissible error pill ONLY if mic permission or network fails */}
      {activeError && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-30 max-w-md w-[calc(100vw-2rem)]">
          <div className="flex items-start gap-2.5 px-4 py-2.5 rounded-2xl bg-zinc-900/95 border border-rose-500/40 text-rose-100 text-xs shadow-xl backdrop-blur-xl">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <p className="flex-1 leading-relaxed">{activeError}</p>
            <button
              type="button"
              onClick={() => {
                voice.clearCallError();
                setStatusBanner('');
              }}
              className="p-0.5 hover:bg-white/10 rounded cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Invisible Left & Right Hover / Edge-Tap Hit Zones */}
      <div
        onMouseEnter={openLeft}
        onClick={openLeft}
        className="fixed left-0 top-0 bottom-0 w-5 z-30"
        aria-hidden="true"
      />
      <div
        onMouseEnter={openRight}
        onClick={openRight}
        className="fixed right-0 top-0 bottom-0 w-5 z-30"
        aria-hidden="true"
      />

      {/* Left Edge Slide-Out Panel (Hidden by default) */}
      <LeftEdgeDrawer
        isOpen={leftOpen}
        onClose={() => setLeftOpen(false)}
        onMouseEnter={openLeft}
        onMouseLeave={scheduleCloseLeft}
        conversations={conversations}
        activeConversationId={activeConversationId}
        messages={messages}
        onSelectConversation={handleSelectConversation}
        onNewConversation={handleNewConversation}
        onDeleteConversation={handleDeleteConversation}
        characters={characters}
        activeCharacterId={settings.activeCharacterId}
        onSelectCharacter={handleSelectCharacter}
        onRenameCharacter={handleRenameCharacter}
        companionName={activeCharacter?.name || 'Maya'}
        showLandingLink={!isDesktopApp}
        onOpenLanding={() => {
          handleCloseActiveMode();
          openLandingView();
        }}
        showDownloadOption={!isDesktopApp}
        onOpenDownload={() => {
          setLeftOpen(false);
          setDownloadModalOpen(true);
        }}
      />

      {/* Right Edge Slide-Out Panel (Hidden by default) */}
      <RightEdgeDrawer
        isOpen={rightOpen}
        onClose={() => setRightOpen(false)}
        onMouseEnter={openRight}
        onMouseLeave={scheduleCloseRight}
        isMuted={voice.isMuted}
        isSpeaking={voice.isSpeaking}
        isThinking={isThinking}
        onToggleMute={voice.toggleMute}
        remoteControlEnabled={voice.remoteControlEnabled}
        onToggleRemoteControl={voice.toggleRemoteControl}
        onSendText={handleTextChatSend}
        onOpenSettings={() => {
          setRightOpen(false);
          setSettingsOpen(true);
        }}
        onTestVoice={() =>
          voice.speak(
            `Hey! मैं ${activeCharacter?.name || 'Maya'} बोल रही हूँ... क्या आपको मेरी आवाज़ मीठी और clear लग रही है?`,
            settings.language || 'hinglish'
          )
        }
      />

      {/* Settings Modal */}
      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
        onSaveApiKey={async (payload) => {
          const res = await api.saveApiKey(payload);
          setSettings(res.settings);
        }}
        audioDevices={voice.audioDevices}
        selectedDeviceId={voice.selectedDeviceId}
        onSelectDevice={voice.setSelectedDeviceId}
        micPermission={voice.micPermission}
        onTestMic={voice.requestMicPermission}
        remoteControlEnabled={voice.remoteControlEnabled}
        onToggleRemoteControl={voice.toggleRemoteControl}
        onTestVoice={() =>
          voice.speak(
            `Hey! मैं ${activeCharacter?.name || 'Maya'} बोल रही हूँ... क्या आपको मेरी आवाज़ मीठी और clear लग रही है?`,
            settings.language || 'hinglish'
          )
        }
        memories={memories}
        onAddMemory={async (payload) => {
          await api.addMemory(payload);
          const res = await api.getMemories();
          setMemories(res.memories);
        }}
        onDeleteMemory={async (id) => {
          await api.deleteMemory(id);
          setMemories((prev) => prev.filter((m) => m.id !== id));
        }}
        onClearMemories={async () => {
          await api.clearMemories();
          setMemories([]);
        }}
        onClearAllHistory={async () => {
          await api.clearConversations();
          const convs = await api.getConversations();
          setConversations(convs.conversations);
          setActiveConversationId('default');
          setMessages([]);
        }}
        authUser={authUser}
        onOpenAuth={() => {
          setSettingsOpen(false);
          setAuthOpen(true);
        }}
      />

      <AuthModal
        isOpen={authOpen}
        onClose={() => setAuthOpen(false)}
        user={authUser}
        onAuthSuccess={async (user) => {
          setAuthUser(user);
          await loadInitialData();
        }}
        onLogout={async () => {
          await api.logout().catch(() => {});
          setStoredAuthToken('');
          setAuthUser(null);
          await loadInitialData();
        }}
      />

      {/* Desktop Software Installer Modal (accessible from /app top-right or Left Drawer) */}
      <DesktopDownloadModal
        isOpen={downloadModalOpen}
        onClose={() => setDownloadModalOpen(false)}
        manifest={downloadManifest}
        detectedOS={detectedOS}
      />
    </div>
  );
}
