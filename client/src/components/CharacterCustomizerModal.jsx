import { useEffect, useState } from 'react';
import { X, Upload, Sparkles, Trash2, Check, Link2, Save } from 'lucide-react';

export default function CharacterCustomizerModal({
  isOpen,
  onClose,
  characters,
  activeCharacterId,
  onSelectCharacter,
  onUpdateAppearance,
  onUploadCharacterImage,
  onAddCharacterImageUrl,
  onDeleteCharacter,
}) {
  const [imageFile, setImageFile] = useState(null);
  const [charName, setCharName] = useState('');
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [imageUrlName, setImageUrlName] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  const activeChar = characters.find((c) => c.id === activeCharacterId) || characters[0];
  const [editName, setEditName] = useState(activeChar?.name || '');
  const [editPrompt, setEditPrompt] = useState(activeChar?.personalityPrompt || '');
  const [savedNotice, setSavedNotice] = useState('');

  useEffect(() => {
    if (activeChar) {
      setEditName(activeChar.name || '');
      setEditPrompt(activeChar.personalityPrompt || '');
    }
  }, [activeChar]);

  if (!isOpen) return null;

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!imageFile) return;
    setUploading(true);
    setUploadError('');
    try {
      const form = new FormData();
      form.append('image', imageFile);
      form.append('name', charName.trim() || imageFile.name.replace(/\.[^.]+$/, ''));
      await onUploadCharacterImage(form);
      setImageFile(null);
      setCharName('');
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleAddUrl = async (e) => {
    e.preventDefault();
    if (!imageUrlInput.trim() || !imageUrlName.trim()) return;
    setUploading(true);
    setUploadError('');
    try {
      await onAddCharacterImageUrl({ name: imageUrlName.trim(), imageUrl: imageUrlInput.trim() });
      setImageUrlInput('');
      setImageUrlName('');
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleSavePersona = async (e) => {
    e.preventDefault();
    if (!activeChar) return;
    await onUpdateAppearance(activeChar.id, {
      name: editName.trim() || activeChar.name,
      personalityPrompt: editPrompt.trim(),
    });
    setSavedNotice('Companion persona updated!');
    setTimeout(() => setSavedNotice(''), 3000);
  };

  const inputCls =
    'w-full rounded-xl px-3 py-2 text-sm border outline-none bg-black/70 border-white/15 text-zinc-100 focus:border-violet-400';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Character Studio"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
    >
      <div className="w-full max-w-xl max-h-[88vh] flex flex-col rounded-3xl border backdrop-blur-xl shadow-2xl overflow-hidden bg-zinc-950/95 border-white/12 text-zinc-100">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-violet-400" />
            <h2 className="text-lg font-bold">2D Anime Character Studio</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close character studio"
            className="p-2 rounded-xl hover:bg-white/10 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scroll">
          {/* Character Roster */}
          <div className="space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-wider opacity-70">
              Select 2D Anime Companion
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {characters.map((char) => {
                const selected = char.id === activeCharacterId;
                return (
                  <div
                    key={char.id}
                    onClick={() => onSelectCharacter(char)}
                    className={`relative flex items-center gap-3 p-3 rounded-2xl border cursor-pointer transition ${
                      selected
                        ? 'border-violet-500 bg-violet-600/20 shadow-md'
                        : 'border-white/10 bg-zinc-900/70 hover:bg-zinc-900'
                    }`}
                  >
                    <img
                      src={char.imageUrl || char.vrmUrl}
                      alt={char.name}
                      className="w-12 h-14 object-cover rounded-xl bg-black shrink-0 border border-white/10"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-sm truncate">{char.name}</span>
                        <div className="flex items-center gap-1">
                          {selected && <Check className="w-4 h-4 text-violet-400" />}
                          {!char.isDefault && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteCharacter(char.id);
                              }}
                              className="p-1 rounded-lg hover:bg-rose-500/20 text-rose-400"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-xs opacity-65 mt-0.5 line-clamp-2">{char.description}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Personality & Name Editor */}
          {activeChar && (
            <form onSubmit={handleSavePersona} className="p-4 rounded-2xl border border-white/10 bg-zinc-900/60 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider opacity-70">
                Companion Name & Personality
              </p>
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder="Companion Name"
                className={inputCls}
              />
              <textarea
                rows={2}
                value={editPrompt}
                onChange={(e) => setEditPrompt(e.target.value)}
                placeholder="Personality prompt..."
                className={inputCls}
              />
              <div className="flex items-center justify-between">
                <span className="text-xs text-emerald-400">{savedNotice}</span>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" /> Save Persona
                </button>
              </div>
            </form>
          )}

          {/* Upload Custom 2D Portrait */}
          <form onSubmit={handleUpload} className="p-4 rounded-2xl border border-white/10 bg-zinc-900/60 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider opacity-70">
              Upload Custom 2D Anime Portrait
            </p>
            <input
              type="text"
              value={charName}
              onChange={(e) => setCharName(e.target.value)}
              placeholder="Character Name (e.g. Yuki)"
              className={inputCls}
            />
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => setImageFile(e.target.files?.[0] || null)}
                className="flex-1 text-xs file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:bg-violet-600 file:text-white file:cursor-pointer"
              />
              <button
                type="submit"
                disabled={!imageFile || uploading}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {uploading ? 'Uploading…' : 'Upload Portrait'}
              </button>
            </div>
          </form>

          {/* Add External 2D Image URL */}
          <form onSubmit={handleAddUrl} className="p-4 rounded-2xl border border-white/10 bg-zinc-900/60 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider opacity-70">
              Or Import Portrait URL
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={imageUrlName}
                onChange={(e) => setImageUrlName(e.target.value)}
                placeholder="Name"
                className={inputCls}
              />
              <input
                type="url"
                value={imageUrlInput}
                onChange={(e) => setImageUrlInput(e.target.value)}
                placeholder="https://.../portrait.png"
                className={`sm:col-span-2 ${inputCls}`}
              />
            </div>
            <button
              type="submit"
              disabled={!imageUrlInput.trim() || !imageUrlName.trim() || uploading}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-white/10 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" /> Import Image URL
            </button>
          </form>

          {uploadError && <p className="text-xs text-rose-400">{uploadError}</p>}
        </div>
      </div>
    </div>
  );
}
