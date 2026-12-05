import { useState } from 'react';
import {
  X,
  Brain,
  Mic,
  KeyRound,
  Trash2,
  Plus,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

export default function SettingsModal({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  onSaveApiKey,
  audioDevices,
  selectedDeviceId,
  onSelectDevice,
  micPermission,
  onTestMic,
  remoteControlEnabled,
  onToggleRemoteControl,
  onTestVoice,
  memories,
  onAddMemory,
  onDeleteMemory,
  onClearMemories,
  onClearAllHistory,
  authUser,
  onOpenAuth,
}) {
  const [tab, setTab] = useState('ai');
  const [geminiKey, setGeminiKey] = useState('');
  const [keyStatusMsg, setKeyStatusMsg] = useState('');
  const [newMemKey, setNewMemKey] = useState('');
  const [newMemVal, setNewMemVal] = useState('');

  if (!isOpen) return null;

  const handleSaveKey = async () => {
    if (!geminiKey.trim()) return;
    try {
      await onSaveApiKey({ provider: 'gemini', apiKey: geminiKey.trim() });
      setKeyStatusMsg('Gemini API key saved securely on backend!');
      setGeminiKey('');
      setTimeout(() => setKeyStatusMsg(''), 4000);
    } catch (err) {
      setKeyStatusMsg(`Error: ${err.message}`);
    }
  };

  const handleAddMemorySubmit = async (e) => {
    e.preventDefault();
    if (!newMemKey.trim() || !newMemVal.trim()) return;
    await onAddMemory({ category: 'fact', key: newMemKey.trim(), value: newMemVal.trim(), importance: 8 });
    setNewMemKey('');
    setNewMemVal('');
  };

  const tabs = [
    { id: 'ai', label: 'Gemini AI', icon: KeyRound },
    { id: 'voice', label: 'Voice & Mic', icon: Mic },
    { id: 'memory', label: 'Memory & History', icon: Brain },
  ];

  const cardBg = 'bg-zinc-900/75 border-white/10';
  const inputCls =
    'w-full rounded-xl px-3 py-2 text-sm border outline-none transition bg-black/70 border-white/15 text-zinc-100 focus:border-violet-400';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
    >
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-3xl border backdrop-blur-xl shadow-2xl overflow-hidden bg-zinc-950/95 border-white/12 text-zinc-100">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <h2 className="text-lg font-bold tracking-tight">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-2 rounded-xl hover:bg-white/10 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 px-6 pt-3 pb-2 border-b border-white/10 overflow-x-auto">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium whitespace-nowrap transition cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-md'
                    : 'hover:bg-white/10 opacity-75 hover:opacity-100'
                }`}
              >
                <Icon className="w-4 h-4" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5 custom-scroll">
          {tab === 'ai' && (
            <>
              <div className={`p-4 rounded-2xl border ${cardBg} space-y-3`}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider opacity-70">
                    AI Engine
                  </span>
                  <span className="text-xs px-2.5 py-0.5 rounded-full bg-violet-500/20 text-violet-300 font-medium">
                    Google Gemini (AI + Bilingual Voice)
                  </span>
                </div>
                <div className="space-y-2 pt-1">
                  <label className="block text-xs font-medium opacity-80">Gemini Model</label>
                  <input
                    type="text"
                    value={settings.geminiModel || 'gemini-3.1-flash-lite'}
                    onChange={(e) => onUpdateSettings({ geminiModel: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>

              <div className={`p-4 rounded-2xl border ${cardBg} space-y-3`}>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">Secure Backend Gemini API Key</span>
                  <span className="text-[11px] opacity-65">Stored only on server .env</span>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span>Gemini API Key</span>
                  {settings.apiKeyStatus?.geminiConfigured ? (
                    <span className="text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Configured ({settings.apiKeyStatus.geminiKeyMasked})
                    </span>
                  ) : (
                    <span className="text-amber-400 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" />
                      Not set
                    </span>
                  )}
                </div>
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={geminiKey}
                    onChange={(e) => setGeminiKey(e.target.value)}
                    placeholder="Paste GEMINI_API_KEY…"
                    className={inputCls}
                  />
                  <button
                    type="button"
                    onClick={handleSaveKey}
                    className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold shrink-0 cursor-pointer"
                  >
                    Save
                  </button>
                </div>

                {keyStatusMsg && (
                  <p className="text-xs text-emerald-400 font-medium">{keyStatusMsg}</p>
                )}
              </div>
            </>
          )}

          {tab === 'voice' && (
            <>
              <div className={`p-4 rounded-2xl border ${cardBg} space-y-4`}>
                <div className="flex items-center justify-between text-xs opacity-75">
                  <span>Voice &amp; Language</span>
                  <span>Auto Bilingual (English / Hindi / Hinglish)</span>
                </div>

                <label className="flex items-center justify-between text-sm cursor-pointer">
                  <span>Auto-speak AI replies</span>
                  <input
                    type="checkbox"
                    checked={settings.autoSpeak !== false}
                    onChange={(e) => onUpdateSettings({ autoSpeak: e.target.checked })}
                    className="w-4 h-4 accent-violet-500"
                  />
                </label>

                <label className="flex items-start justify-between gap-3 text-sm cursor-pointer pt-1 border-t border-white/10">
                  <div>
                    <div className="font-medium">Earphone / Bluetooth &amp; Keyboard Remote</div>
                    <p className="text-[11px] opacity-65 mt-0.5 leading-relaxed">
                      Press Spacebar (hold or tap) or your Earphone / Bluetooth Play-Pause button to open/close Speak from a distance. Esc cancels/stops.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(remoteControlEnabled)}
                    onChange={onToggleRemoteControl}
                    className="w-4 h-4 mt-1 accent-violet-500 shrink-0"
                  />
                </label>
              </div>

              <div className={`p-4 rounded-2xl border ${cardBg} space-y-3`}>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">Microphone Settings</span>
                  <span className="text-xs px-2.5 py-0.5 rounded-full bg-violet-500/20 text-violet-300 capitalize">
                    Status: {micPermission}
                  </span>
                </div>
                {audioDevices.length > 0 && (
                  <select
                    value={selectedDeviceId}
                    onChange={(e) => onSelectDevice(e.target.value)}
                    className={inputCls}
                  >
                    <option value="">Default System Microphone</option>
                    {audioDevices.map((d) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label || `Microphone (${d.deviceId.slice(0, 6)})`}
                      </option>
                    ))}
                  </select>
                )}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={onTestMic}
                    className="px-4 py-2 rounded-xl bg-violet-600/80 hover:bg-violet-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    Check / Request Microphone Permission
                  </button>
                  <button
                    type="button"
                    onClick={onTestVoice}
                    className="px-4 py-2 rounded-xl bg-emerald-600/80 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    Test Voice Output
                  </button>
                </div>
              </div>
            </>
          )}

          {tab === 'memory' && (
            <>
              <div className={`p-4 rounded-2xl border ${cardBg} flex items-center justify-between gap-3`}>
                <div>
                  <p className="text-sm font-semibold">Cloud Account Sync</p>
                  <p className="text-xs opacity-65">
                    {authUser
                      ? `Signed in as ${authUser.displayName || authUser.email} (Web & Desktop synced)`
                      : 'Sign in to sync your chat history and memory across Web & Desktop.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold shrink-0 cursor-pointer"
                >
                  {authUser ? 'Account' : 'Sign In'}
                </button>
              </div>

              <div className={`p-4 rounded-2xl border ${cardBg} flex items-center justify-between`}>
                <div>
                  <p className="text-sm font-semibold">Persistent Conversation Memory</p>
                  <p className="text-xs opacity-65">
                    Remember your name, preferred language, and personal details across calls.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.memoryEnabled !== false}
                  onChange={(e) => onUpdateSettings({ memoryEnabled: e.target.checked })}
                  className="w-5 h-5 accent-violet-500 cursor-pointer"
                />
              </div>

              <form onSubmit={handleAddMemorySubmit} className={`p-4 rounded-2xl border ${cardBg} space-y-2.5`}>
                <p className="text-xs font-semibold uppercase tracking-wider opacity-70">Add Memory Manually</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newMemKey}
                    onChange={(e) => setNewMemKey(e.target.value)}
                    placeholder="Key (e.g. favorite_anime)"
                    className={inputCls}
                  />
                  <input
                    type="text"
                    value={newMemVal}
                    onChange={(e) => setNewMemVal(e.target.value)}
                    placeholder="Value (e.g. Your Name)"
                    className={inputCls}
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Save Memory
                </button>
              </form>

              <div className={`p-4 rounded-2xl border ${cardBg} space-y-3`}>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">Stored Memories ({memories.length})</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={onClearMemories}
                      className="text-xs px-3 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-400 cursor-pointer"
                    >
                      Clear Memories
                    </button>
                    <button
                      type="button"
                      onClick={onClearAllHistory}
                      className="text-xs px-3 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-400 cursor-pointer"
                    >
                      Clear All Chats
                    </button>
                  </div>
                </div>

                <div className="space-y-2 max-h-56 overflow-y-auto custom-scroll">
                  {memories.length === 0 ? (
                    <p className="text-xs opacity-60">No memories stored yet.</p>
                  ) : (
                    memories.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-black/20 border border-white/10"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-violet-300 truncate">
                            {m.category}: {m.memory_key}
                          </p>
                          <p className="text-xs opacity-85 break-words">{m.memory_value}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeleteMemory(m.id)}
                          className="p-1.5 rounded-lg hover:bg-rose-500/20 text-rose-400 shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
