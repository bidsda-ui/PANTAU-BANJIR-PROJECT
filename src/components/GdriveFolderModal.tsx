import { useEffect, useState, type FormEvent } from 'react';
import { ExternalLink, FolderPlus, FolderUp, Trash2, X } from 'lucide-react';
import { BLUEPRINT_LIMITS } from '../types';
import { isSafeHttpUrl } from '../lib/validation';

interface GdriveFolderModalProps {
  isOpen: boolean;
  currentUrl: string;
  onClose: () => void;
  onSave: (url: string) => Promise<void>;
  onCreateAutoFolder?: () => Promise<string>;
}

export function GdriveFolderModal({
  isOpen,
  currentUrl,
  onClose,
  onSave,
  onCreateAutoFolder,
}: GdriveFolderModalProps) {
  const [urlInput, setUrlInput] = useState(currentUrl);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isCreatingAuto, setIsCreatingAuto] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setUrlInput(currentUrl);
      setError(null);
    }
  }, [isOpen, currentUrl]);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (trimmed.length > BLUEPRINT_LIMITS.DOK_URL_MAX) {
      setError(`Tautan maksimal ${BLUEPRINT_LIMITS.DOK_URL_MAX} karakter.`);
      return;
    }
    if (trimmed.length > 0 && !isSafeHttpUrl(trimmed)) {
      setError('Masukkan tautan Google Drive yang valid (diawali https://).');
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      await onSave(trimmed);
      onClose();
    } catch {
      setError('Gagal menyimpan tautan folder Google Drive. Pastikan Anda masuk sebagai Admin.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gdrive-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 animate-bd-fade"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white border border-slate-200 rounded-lg overflow-hidden animate-bd-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 bg-[#0b3d7a] border-b-2 border-[#eab308] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <FolderUp className="w-4 h-4 text-[#facc15] shrink-0" />
            <h2 id="gdrive-modal-title" className="font-display text-sm font-bold text-white truncate">
              Atur Folder Google Drive Upload Foto
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="p-1.5 text-white/80 hover:bg-white/15 rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            Hanya <strong>Admin</strong> yang dapat mengubah folder Google Drive ini. Gunakan tombol otomatis di bawah agar aplikasi dapat mengunggah foto langsung ke folder tersebut dengan izin Anda.
          </p>

          {onCreateAutoFolder && (
            <button
              type="button"
              disabled={isCreatingAuto || isSaving}
              onClick={() => {
                setIsCreatingAuto(true);
                setError(null);
                void onCreateAutoFolder()
                  .then((folderUrl) => {
                    setUrlInput(folderUrl);
                    onClose();
                  })
                  .catch((err) => {
                    setError(
                      err instanceof Error
                        ? err.message
                        : 'Gagal membuat folder otomatis di Google Drive.',
                    );
                  })
                  .finally(() => setIsCreatingAuto(false));
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#0b3d7a] bg-[#eff4fa] border border-[#1254a1]/40 rounded-md hover:bg-[#e1ecf8] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <FolderPlus className="w-4 h-4" />
              {isCreatingAuto
                ? 'Menghubungkan ke Google Drive...'
                : 'Buat & Hubungkan Folder Otomatis'}
            </button>
          )}

          <div>
            <label htmlFor="gdrive-folder-url" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Tautan Folder Google Drive
            </label>
            <input
              id="gdrive-folder-url"
              type="url"
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                setError(null);
              }}
              placeholder="https://drive.google.com/drive/folders/..."
              className="w-full px-3 py-2 text-xs font-mono text-slate-900 bg-white border border-slate-300 rounded-md focus:border-[#1254a1]"
            />
          </div>

          {currentUrl && isSafeHttpUrl(currentUrl) && (
            <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-md px-3 py-2 text-xs">
              <a
                href={currentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-medium text-[#1254a1] hover:text-[#0b3d7a]"
              >
                Buka folder aktif saat ini
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <button
                type="button"
                onClick={() => setUrlInput('')}
                className="inline-flex items-center gap-1 text-red-600 hover:text-red-700 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Kosongkan
              </button>
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0b3d7a] rounded-md hover:bg-[#1254a1] disabled:opacity-60 cursor-pointer"
            >
              {isSaving ? 'Menyimpan...' : 'Simpan Folder GDrive'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
