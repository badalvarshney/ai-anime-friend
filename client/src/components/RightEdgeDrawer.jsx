import { useState } from 'react';
import {
  Settings,
  Send,
  Volume2,
  VolumeX,
  MessageSquare,
  Sliders,
  Headphones,
  X,
} from 'lucide-react';

export default function RightEdgeDrawer({
  isOpen,
  onClose,
  onMouseEnter,
  onMouseLeave,
  isMuted,
  isSpeaking,
  isThinking,
  onToggleMute,
  remoteControlEnabled,
  onToggleRemoteControl,
  onSendText,
  onOpenSettings,
  onTestVoice,
}) {
  const [textInput, setTextInput] = useState('');

  const handleSend = (e) => {
    e.preventDefault();
    const trimmed = textInput.trim();
    if (!trimmed || isThinking) return;
    onSendText(trimmed);
    setTextInput('');
  };

  return (
    <aside
      aria-label="Call Controls & Settings Panel"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className={`fixed right-0 top-0 bottom-0 z-40 w-[86vw] max-w-88 bg-zinc-950/94 border-l border-white/10 backdrop-blur-2xl text-zinc-100 shadow-2xl shadow-black/90 flex flex-col transition-transform duration-300 ease-out ${
        isOpen ? 'translate-x-0 pointer-events-auto' : 'translate-x-full pointer-events-none'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-violet-400" />
          <span className="text-sm font-bold tracking-tight">Call &amp; Voice Controls</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close right panel"
          className="p-1.5 rounded-xl hover:bg-white/10 text-zinc-400 hover:text-white transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5 custom-scroll">
        {/* Text Chat */}
        <section className="p-3.5 rounded-2xl bg-zinc-900/75 border border-white/10 space-y-2.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
            <MessageSquare className="w-3.5 h-3.5 text-violet-400" />
            Text Chat
          </span>
          <form onSubmit={handleSend} className="flex gap-2">
            <input
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder="Type a message…"
              className="flex-1 rounded-xl px-3 py-2 text-xs bg-black/70 border border-white/12 text-zinc-100 outline-none focus:border-violet-500"
            />
            <button
              type="submit"
              disabled={!textInput.trim() || isThinking}
              aria-label="Send text message"
              className="p-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white transition cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </section>

        {/* Simplified Single-Voice Audio Controls (No voice/speed customization clutter) */}
        <section className="p-3.5 rounded-2xl bg-zinc-900/75 border border-white/10 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Gemini Voice
            </span>
            <button
              type="button"
              onClick={onToggleMute}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                isMuted
                  ? 'bg-rose-500/20 text-rose-300'
                  : 'bg-emerald-500/20 text-emerald-300'
              }`}
            >
              {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              {isMuted ? 'Muted' : isSpeaking ? 'Speaking' : 'Audio On'}
            </button>
          </div>

          <button
            type="button"
            onClick={onTestVoice}
            className="w-full py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-white/10 text-xs font-semibold text-zinc-200 transition cursor-pointer"
          >
            Test Voice Output
          </button>

          <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-zinc-200 flex items-center gap-1.5">
                <Headphones className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                <span>Earphone / Key Remote</span>
              </div>
              <p className="text-[10px] text-zinc-400 truncate">
                Spacebar · Bluetooth Play/Pause
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleRemoteControl}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer shrink-0 ${
                remoteControlEnabled
                  ? 'bg-violet-600/30 text-violet-200 border border-violet-400/40'
                  : 'bg-zinc-800 text-zinc-400 border border-white/10'
              }`}
            >
              {remoteControlEnabled ? 'On' : 'Off'}
            </button>
          </div>
        </section>

        {/* Full Settings Button */}
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex items-center justify-center gap-2 w-full py-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-100 transition cursor-pointer"
        >
          <Settings className="w-4 h-4 text-violet-400" />
          Settings (Gemini Key, Memory &amp; Mic)
        </button>
      </div>
    </aside>
  );
}
