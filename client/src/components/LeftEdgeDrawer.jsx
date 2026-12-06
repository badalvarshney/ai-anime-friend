import { useEffect, useState } from 'react';
import {
  History,
  MessageSquarePlus,
  Trash2,
  Sparkles,
  Pencil,
  Check,
  Download,
  X,
} from 'lucide-react';

const EMOTION_EMOJI = {
  happy: '✨',
  playful: '💫',
  thinking: '💭',
  surprised: '❗',
  sad: '💙',
  neutral: '🌙',
};

export default function LeftEdgeDrawer({
  isOpen,
  onClose,
  onMouseEnter,
  onMouseLeave,
  conversations,
  activeConversationId,
  messages,
  onSelectConversation,
  onNewConversation,
  onDeleteConversation,
  characters,
  activeCharacterId,
  onSelectCharacter,
  onRenameCharacter,
  companionName,
  onOpenLanding,
  showLandingLink = false,
  onOpenDownload,
  showDownloadOption = false,
}) {
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [savingName, setSavingName] = useState(false);

  const activeChar = characters.find((c) => c.id === activeCharacterId) || characters[0];

  useEffect(() => {
    if (!isOpen) setEditingName(false);
  }, [isOpen]);

  const startRename = () => {
    setNameDraft(activeChar?.name || companionName || '');
    setEditingName(true);
  };

  const handleSaveRename = async (e) => {
    e.preventDefault();
    const trimmed = nameDraft.trim();
    if (!trimmed || !activeChar || savingName) return;
    setSavingName(true);
    try {
      await onRenameCharacter(activeChar.id, trimmed);
      setEditingName(false);
    } finally {
      setSavingName(false);
    }
  };
  return (
    <aside
      aria-label="Conversation History & Character Panel"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className={`fixed left-0 top-0 bottom-0 z-40 w-[86vw] max-w-88 bg-zinc-950/94 border-r border-white/10 backdrop-blur-2xl text-zinc-100 shadow-2xl shadow-black/90 flex flex-col transition-transform duration-300 ease-out ${
        isOpen ? 'translate-x-0 pointer-events-auto' : '-translate-x-full pointer-events-none'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-violet-400" />
          <span className="text-sm font-bold tracking-tight">History & Companion</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close left panel"
          className="p-1.5 rounded-xl hover:bg-white/10 text-zinc-400 hover:text-white transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5 custom-scroll">
        {/* Character Options */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-violet-400" />
              Character
            </span>
            {activeChar && !editingName && (
              <button
                type="button"
                onClick={startRename}
                aria-label="Edit character name"
                className="inline-flex items-center gap-1 text-[11px] text-violet-400 hover:text-violet-300 font-medium cursor-pointer"
              >
                <Pencil className="w-3 h-3" />
                Edit Name
              </button>
            )}
          </div>

          {editingName && activeChar && (
            <form onSubmit={handleSaveRename} className="flex items-center gap-1.5">
              <input
                type="text"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                maxLength={40}
                placeholder="Character name…"
                aria-label="Character name input"
                autoFocus
                className="flex-1 min-w-0 rounded-xl px-2.5 py-1.5 text-xs bg-zinc-900 border border-violet-500/60 text-zinc-100 outline-none focus:border-violet-400"
              />
              <button
                type="submit"
                disabled={!nameDraft.trim() || savingName}
                aria-label="Save character name"
                className="p-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white transition cursor-pointer shrink-0"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setEditingName(false)}
                aria-label="Cancel rename"
                className="p-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </form>
          )}
          <div className="grid grid-cols-2 gap-2">
            {characters.map((char) => {
              const selected = char.id === activeCharacterId;
              return (
                <button
                  key={char.id}
                  type="button"
                  onClick={() => onSelectCharacter(char)}
                  className={`flex items-center gap-2.5 p-2 rounded-2xl border text-left transition cursor-pointer ${
                    selected
                      ? 'border-violet-500 bg-violet-600/20 text-white'
                      : 'border-white/10 bg-zinc-900/70 hover:bg-zinc-900 text-zinc-300'
                  }`}
                >
                  <img
                    src={char.imageUrl}
                    alt={char.name}
                    className="w-9 h-10 object-cover rounded-xl bg-black shrink-0"
                  />
                  <span className="text-xs font-semibold truncate">{char.name}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Previous Conversations */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Previous Conversations
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onNewConversation}
                title="New conversation"
                className="p-1.5 rounded-lg hover:bg-violet-500/20 text-violet-400 transition cursor-pointer"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDeleteConversation(activeConversationId)}
                title="Delete current conversation"
                className="p-1.5 rounded-lg hover:bg-rose-500/20 text-rose-400 transition cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="space-y-1.5 max-h-36 overflow-y-auto custom-scroll pr-1">
            {conversations.map((conv) => {
              const active = conv.id === activeConversationId;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => onSelectConversation(conv.id)}
                  className={`w-full text-left px-3 py-2 rounded-xl text-xs transition border cursor-pointer ${
                    active
                      ? 'bg-violet-600/20 border-violet-500/50 text-white'
                      : 'bg-zinc-900/60 border-white/5 text-zinc-300 hover:bg-zinc-900'
                  }`}
                >
                  <p className="font-semibold truncate">{conv.title}</p>
                  {conv.last_message && (
                    <p className="text-[11px] text-zinc-400 truncate mt-0.5">{conv.last_message}</p>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Conversation History Messages */}
        <section className="space-y-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Conversation History ({messages.length})
          </span>
          <div className="space-y-2.5 max-h-72 overflow-y-auto custom-scroll pr-1">
            {messages.length === 0 ? (
              <p className="text-xs text-zinc-500 py-4 text-center">
                No messages in this conversation yet.
              </p>
            ) : (
              messages.map((msg) => {
                const isUser = msg.role === 'user';
                const emoji = EMOTION_EMOJI[msg.emotion] || '🌙';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[90%] rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                        isUser
                          ? 'bg-violet-600 text-white rounded-br-sm'
                          : 'bg-zinc-900 border border-white/10 text-zinc-200 rounded-bl-sm'
                      }`}
                    >
                      {msg.content}
                    </div>
                    {!isUser && (
                      <span className="text-[10px] text-zinc-500 mt-0.5 px-1">
                        {emoji} {companionName}
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      {(showLandingLink || showDownloadOption) && (
        <div className="px-4 py-3 border-t border-white/10 space-y-2">
          {showDownloadOption && onOpenDownload && (
            <button
              type="button"
              onClick={onOpenDownload}
              className="w-full py-2 px-3 rounded-xl bg-violet-600/20 hover:bg-violet-600/30 border border-violet-400/35 text-xs font-semibold text-violet-200 hover:text-white transition cursor-pointer flex items-center justify-center gap-2"
            >
              <Download className="w-3.5 h-3.5 text-violet-300" />
              <span>Download Desktop App</span>
            </button>
          )}
          {showLandingLink && onOpenLanding && (
            <button
              type="button"
              onClick={onOpenLanding}
              className="w-full py-2 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-medium text-zinc-300 hover:text-white transition cursor-pointer text-center"
            >
              ← Web &amp; Desktop Home
            </button>
          )}
        </div>
      )}
    </aside>
  );
}
