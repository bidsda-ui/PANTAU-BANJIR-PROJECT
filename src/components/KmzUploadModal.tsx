import { useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileUp,
  Loader2,
  MapPin,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { type StationPin, type StationPinInput } from '../types';
import { type KmzParseResult, parseKmzOrKmlFile } from '../lib/kmzParser';

interface KmzUploadModalProps {
  isOpen: boolean;
  existingPins: StationPin[];
  onClose: () => void;
  onReplacePins: (pins: StationPinInput[]) => Promise<number>;
  onMergePins: (pins: StationPinInput[]) => Promise<{ added: number; updated: number }>;
  onClearAllPins: () => Promise<void>;
}

export function KmzUploadModal({
  isOpen,
  existingPins,
  onClose,
  onReplacePins,
  onMergePins,
  onClearAllPins,
}: KmzUploadModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [parseResult, setParseResult] = useState<KmzParseResult | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveMode, setSaveMode] = useState<'replace' | 'merge'>('replace');
  const [confirmClear, setConfirmClear] = useState(false);

  if (!isOpen) return null;

  const resetAndClose = () => {
    setParseResult(null);
    setParseError(null);
    setConfirmClear(false);
    setSaveMode('replace');
    if (fileInputRef.current) fileInputRef.current.value = '';
    onClose();
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseError(null);
    setParseResult(null);
    setIsParsing(true);
    try {
      const result = await parseKmzOrKmlFile(file);
      setParseResult(result);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Gagal membaca file KMZ/KML.');
    } finally {
      setIsParsing(false);
    }
  };

  const handleSave = async () => {
    if (!parseResult || parseResult.pins.length === 0) return;
    setIsSaving(true);
    setParseError(null);
    try {
      if (saveMode === 'replace') {
        await onReplacePins(parseResult.pins);
      } else {
        await onMergePins(parseResult.pins);
      }
      resetAndClose();
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Gagal menyimpan titik pin ke database.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleClearAll = async () => {
    setIsSaving(true);
    setParseError(null);
    try {
      await onClearAllPins();
      resetAndClose();
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Gagal menghapus titik pin.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-[1000] bg-slate-900/50 flex items-center justify-center p-4 animate-bd-fade"
      onClick={resetAndClose}
    >
      <div
        className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden animate-bd-modal max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 bg-[#0b3d7a] border-b-2 border-[#eab308] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 text-white min-w-0">
            <Upload className="w-5 h-5 text-[#facc15] shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold leading-tight truncate">
                Unggah Titik Pantau KMZ / KML
              </h2>
              <p className="text-[11px] text-white/80 truncate">
                Khusus Admin · Koordinat tersimpan permanen di database & tampil untuk semua pengguna
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Tutup modal unggah KMZ"
            onClick={resetAndClose}
            className="p-1.5 text-white/80 hover:text-white hover:bg-white/15 rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {/* File drop / selector */}
          <div className="border-2 border-dashed border-slate-300 hover:border-[#1254a1] bg-slate-50/70 rounded-lg p-6 text-center transition-colors">
            <input
              ref={fileInputRef}
              type="file"
              accept=".kmz,.kml"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
            {isParsing ? (
              <div className="flex flex-col items-center gap-2 text-[#0b3d7a]">
                <Loader2 className="w-7 h-7 animate-spin" />
                <span className="text-sm font-medium">Membaca isi file KMZ/KML...</span>
              </div>
            ) : (
              <div className="space-y-2">
                <FileUp className="w-8 h-8 text-[#1254a1] mx-auto" />
                <div className="text-sm font-semibold text-slate-900">
                  Pilih file <span className="font-mono">.kmz</span> atau{' '}
                  <span className="font-mono">.kml</span>
                </div>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  File akan dibaca langsung di perangkat Anda untuk mengambil nama lokasi, koordinat lintang/bujur, folder, dan keterangan setiap titik Placemark.
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0b3d7a] hover:bg-[#1254a1] rounded-md cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Pilih File KMZ / KML
                  </button>
                </div>
              </div>
            )}
          </div>

          {parseError && (
            <div className="flex items-start gap-2.5 p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{parseError}</span>
            </div>
          )}

          {/* Parsed preview */}
          {parseResult && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg">
                <div className="flex items-center gap-2.5 text-emerald-900">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <div className="text-xs">
                    <span className="font-semibold">{parseResult.pins.length} titik koordinat</span>{' '}
                    berhasil dibaca dari <span className="font-mono">{parseResult.fileName}</span>
                    {parseResult.skippedCount > 0 && (
                      <span className="text-emerald-700">
                        {' '}
                        ({parseResult.skippedCount} objek tanpa koordinat dilewati)
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Save mode selector */}
              <div className="grid sm:grid-cols-2 gap-3">
                <label
                  className={`flex items-start gap-2.5 p-3 border rounded-lg cursor-pointer transition-colors ${
                    saveMode === 'replace'
                      ? 'border-[#0b3d7a] bg-[#eff4fa]'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="kmzSaveMode"
                    checked={saveMode === 'replace'}
                    onChange={() => setSaveMode('replace')}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      Ganti Semua Pin ({existingPins.length} → {parseResult.pins.length})
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Hapus pin lama dan simpan seluruh daftar baru dari file ini.
                    </div>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-2.5 p-3 border rounded-lg cursor-pointer transition-colors ${
                    saveMode === 'merge'
                      ? 'border-[#0b3d7a] bg-[#eff4fa]'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="kmzSaveMode"
                    checked={saveMode === 'merge'}
                    onChange={() => setSaveMode('merge')}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      Gabungkan / Perbarui Pin
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Perbarui pin yang namanya sama dan tambahkan titik baru tanpa menghapus yang lama.
                    </div>
                  </div>
                </label>
              </div>

              {/* Preview table */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 flex items-center justify-between">
                  <span>Pratinjau Titik dari File</span>
                  <span className="font-mono tabular-nums">{parseResult.pins.length} titik</span>
                </div>
                <div className="max-h-56 overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50/70 sticky top-0 border-b border-slate-200 text-[10px] font-semibold text-slate-500">
                      <tr>
                        <th className="px-3 py-2 w-10 text-center">NO</th>
                        <th className="px-3 py-2">NAMA TITIK</th>
                        <th className="px-3 py-2">FOLDER</th>
                        <th className="px-3 py-2 text-right">KOORDINAT</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {parseResult.pins.map((pin, idx) => (
                        <tr key={`${pin.name}-${idx}`} className="hover:bg-slate-50/70">
                          <td className="px-3 py-1.5 text-center font-mono text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-1.5 font-medium text-slate-900">{pin.name}</td>
                          <td className="px-3 py-1.5 text-slate-500">{pin.folder || '—'}</td>
                          <td className="px-3 py-1.5 text-right font-mono text-[11px] text-slate-600 whitespace-nowrap">
                            {pin.lat.toFixed(5)}, {pin.lng.toFixed(5)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Danger zone to clear existing pins */}
          {!parseResult && existingPins.length > 0 && (
            <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <MapPin className="w-4 h-4 text-[#0b3d7a]" />
                <span>
                  Saat ini tersimpan <strong>{existingPins.length}</strong> titik pin aktif.
                </span>
              </div>
              {confirmClear ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => setConfirmClear(false)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void handleClearAll()}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-md cursor-pointer inline-flex items-center gap-1.5"
                  >
                    {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Ya, Hapus Semua Pin
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-md cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus Semua Pin
                </button>
              )}
            </div>
          )}
        </div>

        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            disabled={isSaving}
            onClick={resetAndClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
          >
            Tutup
          </button>
          {parseResult && (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSave()}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0b3d7a] hover:bg-[#1254a1] disabled:opacity-50 rounded-md inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Menyimpan...
                </>
              ) : saveMode === 'replace' ? (
                `Simpan & Ganti (${parseResult.pins.length} Pin)`
              ) : (
                `Simpan & Gabungkan (${parseResult.pins.length} Pin)`
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
