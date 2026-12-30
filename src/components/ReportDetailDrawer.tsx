import { useEffect, useState, type FormEvent } from 'react';
import { Copy, Lock, Trash2, X } from 'lucide-react';
import {
  BLUEPRINT_LIMITS,
  HARI_INDONESIA,
  type HariIndonesia,
  MeasurementUnit,
  type MonitoringReport,
  type ReportDraftInput,
} from '../types';
import {
  formatCommaDecimal,
  formatNumericDate,
  getHariFromIsoDate,
  parseCommaDecimal,
  type ReportValidationErrors,
  sanitizeCommaDecimalInput,
  toMeters,
  validateReportInput,
} from '../lib/validation';

interface ReportDetailDrawerProps {
  report: MonitoringReport | null;
  knownLocations: string[];
  allowedStations?: string[];
  isAdmin: boolean;
  onClose: () => void;
  onUpdate: (reportId: string, input: ReportDraftInput) => Promise<void>;
  onDelete: (reportId: string) => Promise<void>;
  onDuplicate: (input: ReportDraftInput) => void;
}

export function ReportDetailDrawer({
  report,
  knownLocations,
  allowedStations,
  isAdmin,
  onClose,
  onUpdate,
  onDelete,
  onDuplicate,
}: ReportDetailDrawerProps) {
  const [draft, setDraft] = useState<ReportDraftInput | null>(null);
  const [tmaText, setTmaText] = useState('');
  const [limpasanText, setLimpasanText] = useState('');
  const [retensiText, setRetensiText] = useState('');
  const [errors, setErrors] = useState<ReportValidationErrors>({});
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!report) {
      setDraft(null);
      setConfirmDelete(false);
      return;
    }
    const tmaMeters = toMeters(report.tinggiMukaAir, report.satuan);
    const limpMeters = toMeters(report.tinggiLimpasan, report.satuan);
    const retensiVal = report.waktuRetensiMenit ?? 0;
    setDraft({
      tanggal: report.tanggal,
      hari: report.hari,
      pukul: report.pukul,
      titikPantau: report.titikPantau,
      tinggiMukaAir: tmaMeters,
      tinggiLimpasan: limpMeters,
      waktuRetensiMenit: retensiVal,
      satuan: MeasurementUnit.M,
      dokumentasiUrl: report.dokumentasiUrl,
      dokumentasiKeterangan: report.dokumentasiKeterangan,
    });
    setTmaText(formatCommaDecimal(tmaMeters, 4));
    setLimpasanText(formatCommaDecimal(limpMeters, 4));
    setRetensiText(formatCommaDecimal(retensiVal, 2));
    setErrors({});
    setConfirmDelete(false);
  }, [report]);

  if (!report || !draft) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const parsedTma = tmaText.trim() === '' ? -1 : parseCommaDecimal(tmaText);
    const parsedLimpasan = limpasanText.trim() === '' ? 0 : parseCommaDecimal(limpasanText);
    const parsedRetensi = retensiText.trim() === '' ? 0 : parseCommaDecimal(retensiText);
    const candidate: ReportDraftInput = {
      ...draft,
      satuan: MeasurementUnit.M,
      tinggiMukaAir: Number.isFinite(parsedTma) ? parsedTma : -1,
      tinggiLimpasan: Number.isFinite(parsedLimpasan) ? parsedLimpasan : -1,
      waktuRetensiMenit: Number.isFinite(parsedRetensi) ? parsedRetensi : -1,
    };

    const result = validateReportInput(candidate);
    if (!result.valid) {
      setErrors(result.errors);
      return;
    }

    setIsSaving(true);
    setErrors({});
    try {
      await onUpdate(report.id, candidate);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    setIsSaving(true);
    try {
      await onDelete(report.id);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-rpt-title"
      className="no-print fixed inset-0 z-50 flex justify-end bg-slate-900/35 animate-bd-fade"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white h-full border-l border-slate-200 flex flex-col animate-bd-drawer"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs font-mono tabular-nums text-slate-500">
              {report.hari}, {formatNumericDate(report.tanggal)} · {report.pukul}
            </div>
            <h2 id="drawer-rpt-title" className="font-display text-base font-semibold text-slate-900 truncate">
              Ubah Baris Laporan
            </h2>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                onDuplicate({
                  ...draft,
                  satuan: MeasurementUnit.M,
                  tinggiMukaAir: parseCommaDecimal(tmaText) || 0,
                  tinggiLimpasan: parseCommaDecimal(limpasanText) || 0,
                  waktuRetensiMenit: parseCommaDecimal(retensiText) || 0,
                });
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              Duplikasi
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup panel"
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} noValidate className="flex-1 overflow-y-auto flex flex-col">
          <div className="p-6 space-y-5 flex-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="dr-tanggal" className="block text-xs font-medium text-slate-700 mb-1.5">
                  TANGGAL
                </label>
                <input
                  id="dr-tanggal"
                  type="date"
                  value={draft.tanggal}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      tanggal: e.target.value,
                      hari: getHariFromIsoDate(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono text-slate-900 border border-slate-300 rounded-md focus:border-blue-700"
                />
                {errors.tanggal && <p className="text-xs text-red-600 mt-1">{errors.tanggal}</p>}
              </div>

              <div>
                <label htmlFor="dr-hari" className="block text-xs font-medium text-slate-700 mb-1.5">
                  HARI
                </label>
                <select
                  id="dr-hari"
                  value={draft.hari}
                  onChange={(e) => setDraft({ ...draft, hari: e.target.value as HariIndonesia })}
                  className="w-full px-3 py-2 text-sm text-slate-900 border border-slate-300 rounded-md focus:border-blue-700"
                >
                  {HARI_INDONESIA.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="dr-pukul" className="block text-xs font-medium text-slate-700 mb-1.5">
                  PUKUL
                </label>
                <input
                  id="dr-pukul"
                  type="time"
                  value={draft.pukul}
                  onChange={(e) => setDraft({ ...draft, pukul: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono text-slate-900 border border-slate-300 rounded-md focus:border-blue-700"
                />
                {errors.pukul && <p className="text-xs text-red-600 mt-1">{errors.pukul}</p>}
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-700 mb-1.5">
                  Satuan
                </span>
                <div className="w-full px-3 py-2 text-sm font-mono text-slate-600 bg-slate-100 border border-slate-200 rounded-md">
                  m (Meter)
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label htmlFor="dr-titik" className="block text-xs font-medium text-slate-700">
                  TITIK PANTAU
                </label>
                {allowedStations && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500">
                    <Lock className="w-3 h-3" />
                    Sesuai akses titik pantau
                  </span>
                )}
              </div>
              {allowedStations ? (
                allowedStations.length <= 1 ? (
                  <input
                    id="dr-titik"
                    type="text"
                    disabled
                    readOnly
                    value={draft.titikPantau}
                    className="w-full px-3 py-2 text-sm text-slate-600 bg-slate-100 border border-slate-200 rounded-md cursor-not-allowed"
                  />
                ) : (
                  <select
                    id="dr-titik"
                    value={draft.titikPantau}
                    onChange={(e) => setDraft({ ...draft, titikPantau: e.target.value })}
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:border-blue-700"
                  >
                    {allowedStations.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                )
              ) : (
                <>
                  <input
                    id="dr-titik"
                    type="text"
                    list="dr-titik-list"
                    maxLength={BLUEPRINT_LIMITS.TITIK_PANTAU_MAX}
                    value={draft.titikPantau}
                    onChange={(e) => setDraft({ ...draft, titikPantau: e.target.value })}
                    className="w-full px-3 py-2 text-sm text-slate-900 border border-slate-300 rounded-md focus:border-blue-700"
                  />
                  <datalist id="dr-titik-list">
                    {knownLocations.map((loc) => (
                      <option key={loc} value={loc} />
                    ))}
                  </datalist>
                </>
              )}
              {errors.titikPantau && (
                <p className="text-xs text-red-600 mt-1">{errors.titikPantau}</p>
              )}
            </div>

            <div className="space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="dr-tma" className="block text-xs font-medium text-slate-700 mb-1.5">
                    TINGGI MUKA AIR (m)
                  </label>
                  <input
                    id="dr-tma"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={tmaText}
                    onChange={(e) => setTmaText(sanitizeCommaDecimalInput(e.target.value))}
                    placeholder="0 (contoh: 1,45)"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 border border-slate-300 rounded-md focus:border-blue-700"
                  />
                  {errors.tinggiMukaAir && (
                    <p className="text-xs text-red-600 mt-1">{errors.tinggiMukaAir}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="dr-limp" className="block text-xs font-medium text-slate-700 mb-1.5">
                    LIMPASAN / LOBERAN (m)
                  </label>
                  <input
                    id="dr-limp"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={limpasanText}
                    onChange={(e) => setLimpasanText(sanitizeCommaDecimalInput(e.target.value))}
                    placeholder="0 (contoh: 0,15)"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 border border-slate-300 rounded-md focus:border-blue-700"
                  />
                  {errors.tinggiLimpasan && (
                    <p className="text-xs text-red-600 mt-1">{errors.tinggiLimpasan}</p>
                  )}
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                Satuan meter (m). Gunakan tanda koma (<span className="font-mono font-semibold text-slate-700">,</span>) untuk nilai desimal.
              </p>
            </div>

            <div>
              <label htmlFor="dr-retensi" className="block text-xs font-medium text-slate-700 mb-1.5">
                WAKTU RETENSI GENANGAN (menit)
              </label>
              <div className="relative">
                <input
                  id="dr-retensi"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={retensiText}
                  onChange={(e) => setRetensiText(sanitizeCommaDecimalInput(e.target.value))}
                  className="w-full pl-3 pr-14 py-2 text-sm font-mono tabular-nums text-slate-900 border border-slate-300 rounded-md focus:border-blue-700"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-500 pointer-events-none">
                  menit
                </span>
              </div>
              {errors.waktuRetensiMenit && (
                <p className="text-xs text-red-600 mt-1">{errors.waktuRetensiMenit}</p>
              )}
            </div>

            <div className="pt-4 border-t border-slate-200 space-y-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label htmlFor="dr-dok-url" className="block text-xs font-medium text-slate-700">
                    Tautan Google Drive / Foto Dokumentasi
                  </label>
                  {!isAdmin && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500">
                      <Lock className="w-3 h-3" />
                      Khusus Admin
                    </span>
                  )}
                </div>
                <input
                  id="dr-dok-url"
                  type="url"
                  disabled={!isAdmin}
                  readOnly={!isAdmin}
                  maxLength={BLUEPRINT_LIMITS.DOK_URL_MAX}
                  value={draft.dokumentasiUrl}
                  onChange={(e) => {
                    if (!isAdmin) return;
                    setDraft({ ...draft, dokumentasiUrl: e.target.value });
                  }}
                  placeholder={isAdmin ? 'https://drive.google.com/...' : 'Hanya dapat diubah oleh Admin'}
                  className={`w-full px-3 py-2 text-sm border rounded-md ${
                    !isAdmin
                      ? 'bg-slate-100 text-slate-600 border-slate-200 cursor-not-allowed'
                      : 'text-slate-900 border-slate-300 focus:border-blue-700'
                  }`}
                />
                {errors.dokumentasiUrl && (
                  <p className="text-xs text-red-600 mt-1">{errors.dokumentasiUrl}</p>
                )}
              </div>

              <div>
                <label htmlFor="dr-dok-ket" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Keterangan Dokumentasi
                </label>
                <textarea
                  id="dr-dok-ket"
                  rows={3}
                  maxLength={BLUEPRINT_LIMITS.DOK_KET_MAX}
                  value={draft.dokumentasiKeterangan}
                  onChange={(e) => setDraft({ ...draft, dokumentasiKeterangan: e.target.value })}
                  className="w-full px-3 py-2 text-sm text-slate-900 border border-slate-300 rounded-md focus:border-blue-700"
                />
                {errors.dokumentasiKeterangan && (
                  <p className="text-xs text-red-600 mt-1">{errors.dokumentasiKeterangan}</p>
                )}
              </div>
            </div>
          </div>

          <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
            {confirmDelete ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleDelete()}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 rounded-md hover:bg-red-700 cursor-pointer"
                >
                  Hapus Permanen
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 hover:text-red-800 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Hapus Baris
              </button>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                Tutup
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
              >
                {isSaving ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
