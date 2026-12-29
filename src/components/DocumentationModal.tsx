import { CloudUpload, ExternalLink, ImageOff, Pencil, Save, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { BLUEPRINT_LIMITS, type MonitoringReport } from '../types';
import {
  formatMeasurement,
  formatNumericDate,
  formatRenamedPhotoFilename,
  getReportThumbs,
  isDirectImageUrl,
  isSafeHttpUrl,
} from '../lib/validation';
import { dataUrlToImageFile } from '../lib/googleDrive';

interface DocumentationModalProps {
  report: MonitoringReport | null;
  isAdmin: boolean;
  onClose: () => void;
  onUpdateDocumentationUrl: (reportId: string, nextUrl: string) => Promise<void>;
  onUploadReportPhotosToDrive?: (reportId: string, files: File[]) => Promise<unknown>;
}

export function DocumentationModal({
  report,
  isAdmin,
  onClose,
  onUpdateDocumentationUrl,
  onUploadReportPhotosToDrive,
}: DocumentationModalProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [isEditingUrl, setIsEditingUrl] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [isSavingUrl, setIsSavingUrl] = useState(false);
  const [isUploadingDrive, setIsUploadingDrive] = useState(false);
  const [driveSyncMsg, setDriveSyncMsg] = useState<string | null>(null);

  useEffect(() => {
    setImgFailed(false);
    setActivePhotoIdx(0);
    setIsEditingUrl(false);
    setUrlInput(report?.dokumentasiUrl ?? '');
    setUrlError(null);
    setDriveSyncMsg(null);
  }, [report]);

  if (!report) return null;

  const hasSafeUrl = isSafeHttpUrl(report.dokumentasiUrl);
  const thumbs = getReportThumbs(report);
  const gallerySources =
    thumbs.length > 0
      ? thumbs
      : hasSafeUrl && isDirectImageUrl(report.dokumentasiUrl) && !imgFailed
        ? [report.dokumentasiUrl]
        : [];
  const safeIdx = Math.min(activePhotoIdx, Math.max(0, gallerySources.length - 1));
  const previewSrc = gallerySources[safeIdx] ?? '';
  const canPreviewImage = Boolean(previewSrc);

  const handleSaveUrl = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (trimmed.length > BLUEPRINT_LIMITS.DOK_URL_MAX) {
      setUrlError(`Tautan maksimal ${BLUEPRINT_LIMITS.DOK_URL_MAX} karakter.`);
      return;
    }
    if (trimmed.length > 0 && !isSafeHttpUrl(trimmed)) {
      setUrlError('Tautan harus diawali https:// atau http://.');
      return;
    }
    setIsSavingUrl(true);
    setUrlError(null);
    try {
      await onUpdateDocumentationUrl(report.id, trimmed);
      setIsEditingUrl(false);
    } catch {
      setUrlError('Gagal memperbarui tautan Google Drive.');
    } finally {
      setIsSavingUrl(false);
    }
  };

  const handleUploadToDrive = async () => {
    if (!report || !onUploadReportPhotosToDrive || thumbs.length === 0) return;
    setUrlError(null);
    setDriveSyncMsg(null);
    const files = thumbs
      .map((src, idx) => {
        const filename = formatRenamedPhotoFilename(
          report.tanggal,
          report.titikPantau,
          'photo.jpg',
          thumbs.length > 1 ? idx + 1 : undefined,
        );
        return dataUrlToImageFile(src, filename);
      })
      .filter((f): f is File => f !== null);

    if (files.length === 0) {
      setUrlError('Tidak ada berkas foto yang dapat diunggah ke Google Drive.');
      return;
    }
    setIsUploadingDrive(true);
    try {
      await onUploadReportPhotosToDrive(report.id, files);
      setDriveSyncMsg(`${files.length} foto berhasil diunggah ke Google Drive.`);
    } catch (err) {
      setUrlError(
        err instanceof Error
          ? err.message
          : 'Gagal mengunggah foto ke Google Drive.',
      );
    } finally {
      setIsUploadingDrive(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="dok-modal-title"
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 animate-bd-fade"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white border border-slate-200 rounded-lg overflow-hidden animate-bd-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 id="dok-modal-title" className="font-display text-sm font-semibold text-slate-900 truncate">
              Dokumentasi — {report.titikPantau}
            </h2>
            <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
              {report.hari}, {formatNumericDate(report.tanggal)} · {report.pukul} WIB · TMA{' '}
              {formatMeasurement(report.tinggiMukaAir, report.satuan)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pratinjau dokumentasi"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {canPreviewImage ? (
            <div className="space-y-2.5">
              <div className="rounded-md overflow-hidden border border-slate-200 bg-slate-50 relative">
                <img
                  src={previewSrc}
                  alt={`Dokumentasi ${report.titikPantau} (${safeIdx + 1}/${gallerySources.length})`}
                  referrerPolicy="no-referrer"
                  onError={() => {
                    if (previewSrc === report.dokumentasiUrl) setImgFailed(true);
                  }}
                  className="w-full max-h-[360px] object-contain"
                />
                {gallerySources.length > 1 && (
                  <span className="absolute top-2 right-2 px-2 py-0.5 text-[11px] font-mono font-semibold bg-slate-900/70 text-white rounded">
                    {safeIdx + 1}/{gallerySources.length}
                  </span>
                )}
              </div>
              {gallerySources.length > 1 && (
                <div className="grid grid-cols-3 gap-2">
                  {gallerySources.map((src, i) => (
                    <button
                      key={`${i}-${src.slice(0, 24)}`}
                      type="button"
                      onClick={() => setActivePhotoIdx(i)}
                      className={`rounded-md overflow-hidden border-2 transition-colors cursor-pointer bg-slate-50 ${
                        i === safeIdx
                          ? 'border-[#0b3d7a]'
                          : 'border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      <img
                        src={src}
                        alt={`Foto ${i + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-20 object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : hasSafeUrl && isAdmin ? (
            <div className="rounded-md border border-slate-200 bg-slate-50 px-5 py-8 text-center">
              <ImageOff className="w-6 h-6 text-slate-400 mx-auto mb-2" />
              <p className="text-xs text-slate-600 mb-3">
                Pratinjau gambar langsung tidak tersedia untuk tautan ini (misalnya tautan berkas/folder Google Drive).
              </p>
              <a
                href={report.dokumentasiUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0b3d7a] rounded-md hover:bg-[#1254a1] transition-colors"
              >
                Buka Tautan Google Drive
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          ) : (
            <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 px-5 py-6 text-center text-xs text-slate-500">
              Pratinjau foto belum tersedia untuk laporan ini.
            </div>
          )}

          {report.dokumentasiKeterangan && (
            <div>
              <div className="text-[11px] font-medium text-slate-500 mb-1">
                Nama Berkas / Keterangan
              </div>
              <p className="text-sm font-mono text-slate-800 break-words leading-relaxed">
                {report.dokumentasiKeterangan}
              </p>
            </div>
          )}

          {isAdmin && (
            <div className="pt-3 border-t border-slate-200 space-y-2.5">
              {!isEditingUrl ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-mono text-slate-500 truncate max-w-[320px]">
                    {hasSafeUrl ? report.dokumentasiUrl : 'Tautan GDrive belum diatur'}
                  </span>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {hasSafeUrl && (
                      <a
                        href={report.dokumentasiUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#1254a1] hover:text-[#0b3d7a]"
                      >
                        Buka
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                    {onUploadReportPhotosToDrive && thumbs.length > 0 && (
                      <button
                        type="button"
                        disabled={isUploadingDrive}
                        onClick={() => void handleUploadToDrive()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#1254a1] rounded-md hover:bg-[#0b3d7a] disabled:opacity-60 cursor-pointer"
                      >
                        <CloudUpload className="w-3.5 h-3.5" />
                        {isUploadingDrive
                          ? 'Mengunggah...'
                          : `Upload ke GDrive (${thumbs.length})`}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setUrlInput(report.dokumentasiUrl || '');
                        setUrlError(null);
                        setIsEditingUrl(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0b3d7a] bg-[#facc15]/25 border border-[#eab308] rounded-md hover:bg-[#facc15]/40 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Ganti Tautan GDrive
                    </button>
                  </div>
                  {driveSyncMsg && (
                    <p className="w-full text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-2.5 py-1.5">
                      {driveSyncMsg}
                    </p>
                  )}
                  {urlError && !isEditingUrl && (
                    <p className="w-full text-[11px] text-red-600">{urlError}</p>
                  )}
                </div>
              ) : (
                <form onSubmit={handleSaveUrl} noValidate className="space-y-2.5">
                  <label htmlFor="modal-gdrive-url" className="block text-xs font-semibold text-slate-700">
                    Tautan Google Drive Foto (Khusus Admin)
                  </label>
                  <input
                    id="modal-gdrive-url"
                    type="url"
                    value={urlInput}
                    onChange={(e) => {
                      setUrlInput(e.target.value);
                      setUrlError(null);
                    }}
                    placeholder="https://drive.google.com/..."
                    className="w-full px-3 py-2 text-xs font-mono text-slate-900 bg-white border border-slate-300 rounded-md focus:border-[#1254a1]"
                  />
                  {urlError && (
                    <p className="text-[11px] text-red-600">{urlError}</p>
                  )}
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setIsEditingUrl(false)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={isSavingUrl}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0b3d7a] rounded-md hover:bg-[#1254a1] disabled:opacity-60 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {isSavingUrl ? 'Menyimpan...' : 'Simpan GDrive'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {!isAdmin && hasSafeUrl && (
            <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-400">
              Tautan berkas dikelola oleh Admin.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
