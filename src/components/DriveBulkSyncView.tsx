import { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CloudUpload,
  ExternalLink,
  FolderCog,
  Loader2,
} from 'lucide-react';
import type { MonitoringReport } from '../types';
import {
  formatNumericDate,
  formatRenamedPhotoFilename,
  getReportThumbs,
  isSafeHttpUrl,
} from '../lib/validation';
import { dataUrlToImageFile } from '../lib/googleDrive';

interface DriveBulkSyncViewProps {
  reports: MonitoringReport[];
  gdriveFolderUrl: string;
  onOpenGdriveSettings: () => void;
  onUploadSingleReportToDrive: (
    reportId: string,
    files: File[],
  ) => Promise<{ uploadedCount: number; targetUrl: string; folderUrl: string }>;
  onViewDocumentation: (report: MonitoringReport) => void;
}

type FilterMode = 'unsynced' | 'all' | 'synced';
type RowStatus = 'idle' | 'uploading' | 'done' | 'error';

function isReportSyncedToDrive(report: MonitoringReport): boolean {
  const url = (report.dokumentasiUrl || '').trim().toLowerCase();
  return isSafeHttpUrl(url) && url.includes('drive.google.com');
}

export function DriveBulkSyncView({
  reports,
  gdriveFolderUrl,
  onOpenGdriveSettings,
  onUploadSingleReportToDrive,
  onViewDocumentation,
}: DriveBulkSyncViewProps) {
  const [filter, setFilter] = useState<FilterMode>('unsynced');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [rowStatus, setRowStatus] = useState<Record<string, { state: RowStatus; message?: string }>>({});
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; currentLabel: string }>({
    done: 0,
    total: 0,
    currentLabel: '',
  });
  const [summaryBanner, setSummaryBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const photoReports = useMemo(
    () =>
      reports
        .map((report) => ({
          report,
          thumbs: getReportThumbs(report),
          synced: isReportSyncedToDrive(report),
        }))
        .filter((entry) => entry.thumbs.length > 0),
    [reports],
  );

  const unsyncedEntries = useMemo(
    () => photoReports.filter((entry) => !entry.synced),
    [photoReports],
  );
  const syncedEntries = useMemo(
    () => photoReports.filter((entry) => entry.synced),
    [photoReports],
  );

  const totalUnsyncedPhotos = useMemo(
    () => unsyncedEntries.reduce((sum, e) => sum + e.thumbs.length, 0),
    [unsyncedEntries],
  );

  const visibleEntries = useMemo(() => {
    if (filter === 'unsynced') return unsyncedEntries;
    if (filter === 'synced') return syncedEntries;
    return photoReports;
  }, [filter, unsyncedEntries, syncedEntries, photoReports]);

  const effectiveSelectedEntries = useMemo(() => {
    const idSet = new Set(selectedIds);
    return photoReports.filter((e) => idSet.has(e.report.id));
  }, [photoReports, selectedIds]);

  const selectedPhotoCount = useMemo(
    () => effectiveSelectedEntries.reduce((sum, e) => sum + e.thumbs.length, 0),
    [effectiveSelectedEntries],
  );

  const allVisibleSelected =
    visibleEntries.length > 0 &&
    visibleEntries.every((entry) => selectedIds.includes(entry.report.id));

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      const visibleIdSet = new Set(visibleEntries.map((e) => e.report.id));
      setSelectedIds((prev) => prev.filter((id) => !visibleIdSet.has(id)));
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        visibleEntries.forEach((e) => next.add(e.report.id));
        return Array.from(next);
      });
    }
  };

  const toggleSelectOne = (reportId: string) => {
    setSelectedIds((prev) =>
      prev.includes(reportId) ? prev.filter((id) => id !== reportId) : [...prev, reportId],
    );
  };

  const selectAllUnsyncedAndConfirm = () => {
    const ids = unsyncedEntries.map((e) => e.report.id);
    setSelectedIds(ids);
    if (ids.length > 0) setIsConfirmOpen(true);
  };

  const runBatchUpload = async () => {
    setIsConfirmOpen(false);
    const targets = effectiveSelectedEntries;
    if (targets.length === 0) return;

    const totalPhotos = targets.reduce((sum, e) => sum + e.thumbs.length, 0);
    setIsUploading(true);
    setSummaryBanner(null);
    setProgress({ done: 0, total: totalPhotos, currentLabel: '' });

    let uploadedPhotos = 0;
    let successReports = 0;
    let failedReports = 0;
    let processedPhotos = 0;

    for (const entry of targets) {
      const { report, thumbs } = entry;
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

      setRowStatus((prev) => ({
        ...prev,
        [report.id]: { state: 'uploading' },
      }));
      setProgress({
        done: processedPhotos,
        total: totalPhotos,
        currentLabel: `${report.titikPantau} (${files.length} foto)`,
      });

      if (files.length === 0) {
        failedReports += 1;
        setRowStatus((prev) => ({
          ...prev,
          [report.id]: { state: 'error', message: 'Berkas foto tidak dapat dibaca.' },
        }));
        processedPhotos += thumbs.length;
        continue;
      }

      try {
        const res = await onUploadSingleReportToDrive(report.id, files);
        uploadedPhotos += res.uploadedCount;
        successReports += 1;
        setRowStatus((prev) => ({
          ...prev,
          [report.id]: { state: 'done', message: `${res.uploadedCount} foto terkirim` },
        }));
        setSelectedIds((prev) => prev.filter((id) => id !== report.id));
      } catch (err) {
        failedReports += 1;
        const msg =
          err instanceof Error ? err.message : 'Gagal mengunggah ke Google Drive.';
        setRowStatus((prev) => ({
          ...prev,
          [report.id]: { state: 'error', message: msg },
        }));
        if (msg.toLowerCase().includes('dibatalkan') || msg.toLowerCase().includes('izin')) {
          setSummaryBanner({
            type: 'error',
            text: `Proses dihentikan: ${msg}`,
          });
          setIsUploading(false);
          return;
        }
      } finally {
        processedPhotos += thumbs.length;
        setProgress({
          done: processedPhotos,
          total: totalPhotos,
          currentLabel: `${report.titikPantau}`,
        });
      }
    }

    setIsUploading(false);
    if (failedReports === 0) {
      setSummaryBanner({
        type: 'success',
        text: `Selesai: ${uploadedPhotos} foto dari ${successReports} laporan berhasil diunggah ke Google Drive.`,
      });
    } else {
      setSummaryBanner({
        type: 'error',
        text: `${uploadedPhotos} foto (${successReports} laporan) berhasil diunggah, ${failedReports} laporan gagal.`,
      });
    }
  };

  const progressPct =
    progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 0;

  return (
    <div className="space-y-5">
      {/* Folder Connection Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold text-slate-900 mb-1">
            Folder Google Drive Tujuan (Khusus Admin)
          </div>
          <p className="text-xs font-mono text-slate-600 truncate">
            {gdriveFolderUrl && isSafeHttpUrl(gdriveFolderUrl)
              ? gdriveFolderUrl
              : 'Belum diatur — folder otomatis akan dibuat saat unggah pertama.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {gdriveFolderUrl && isSafeHttpUrl(gdriveFolderUrl) && (
            <a
              href={gdriveFolderUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1254a1] bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 transition-colors"
            >
              Buka Folder GDrive
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          <button
            type="button"
            onClick={onOpenGdriveSettings}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0b3d7a] bg-[#facc15]/25 border border-[#eab308] rounded-md hover:bg-[#facc15]/40 transition-colors cursor-pointer"
          >
            <FolderCog className="w-3.5 h-3.5" />
            Atur / Ganti GDrive
          </button>
        </div>
      </div>

      {/* Compact Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg px-5 py-4">
          <div className="text-[11px] font-medium text-slate-500">Laporan Berfoto</div>
          <div className="mt-1 font-display text-2xl font-bold text-[#0b3d7a] tabular-nums">
            {photoReports.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-5 py-4">
          <div className="text-[11px] font-medium text-slate-500">Belum di Google Drive</div>
          <div className="mt-1 font-display text-2xl font-bold text-amber-700 tabular-nums">
            {unsyncedEntries.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-5 py-4">
          <div className="text-[11px] font-medium text-slate-500">Total Foto Belum Terunggah</div>
          <div className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {totalUnsyncedPhotos}
          </div>
        </div>
      </div>

      {/* Upload Toolbar + Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
            {(
              [
                { id: 'unsynced', label: `Belum Diunggah (${unsyncedEntries.length})` },
                { id: 'all', label: `Semua Berfoto (${photoReports.length})` },
                { id: 'synced', label: `Sudah di GDrive (${syncedEntries.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                disabled={isUploading}
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  filter === tab.id
                    ? 'bg-white text-[#0b3d7a] font-semibold shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedIds.length > 0 ? (
              <button
                type="button"
                disabled={isUploading}
                onClick={() => setIsConfirmOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0b3d7a] rounded-md hover:bg-[#1254a1] disabled:opacity-60 transition-colors cursor-pointer"
              >
                <CloudUpload className="w-4 h-4" />
                Unggah Terpilih ({selectedPhotoCount} foto)
              </button>
            ) : (
              <button
                type="button"
                disabled={isUploading || unsyncedEntries.length === 0}
                onClick={selectAllUnsyncedAndConfirm}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0b3d7a] rounded-md hover:bg-[#1254a1] disabled:opacity-45 transition-colors cursor-pointer"
              >
                <CloudUpload className="w-4 h-4" />
                Unggah Semua Belum Terunggah ({totalUnsyncedPhotos} foto)
              </button>
            )}
          </div>
        </div>

        {/* Live Progress */}
        {isUploading && (
          <div className="px-5 py-3 bg-[#eff4fa] border-b border-blue-200 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs text-[#0b3d7a]">
              <span className="inline-flex items-center gap-2 font-medium">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Mengunggah: {progress.currentLabel}
              </span>
              <span className="font-mono tabular-nums font-semibold">
                {progress.done}/{progress.total} foto ({progressPct}%)
              </span>
            </div>
            <div className="h-2 bg-blue-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#1254a1] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Result Banner */}
        {summaryBanner && !isUploading && (
          <div
            role="status"
            className={`px-5 py-3 text-xs border-b flex items-center gap-2 ${
              summaryBanner.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {summaryBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{summaryBanner.text}</span>
          </div>
        )}

        {/* Table */}
        {visibleEntries.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-1.5">
            <CloudUpload className="w-7 h-7 text-slate-300 mx-auto" />
            <p className="text-sm font-medium text-slate-700">
              {filter === 'unsynced'
                ? 'Semua foto laporan sudah masuk ke Google Drive.'
                : 'Belum ada laporan dengan foto pada filter ini.'}
            </p>
            <p className="text-xs text-slate-500">
              Foto baru yang dikirim Petugas atau Admin akan muncul otomatis di daftar ini.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#0b3d7a] text-white text-[11px] font-semibold uppercase tracking-wide">
                  <th className="py-3 px-4 w-10 text-center">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      disabled={isUploading}
                      onChange={toggleSelectAllVisible}
                      aria-label="Pilih semua laporan yang tampil"
                      className="rounded border-white/50 text-[#eab308] cursor-pointer"
                    />
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap">Tanggal / Pukul</th>
                  <th className="py-3 px-3">Titik Pantau</th>
                  <th className="py-3 px-3 whitespace-nowrap">Pengisi</th>
                  <th className="py-3 px-3 text-center whitespace-nowrap">Dokumentasi</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status Google Drive</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {visibleEntries.map(({ report, thumbs, synced }) => {
                  const status = rowStatus[report.id];
                  const isChecked = selectedIds.includes(report.id);
                  return (
                    <tr
                      key={report.id}
                      className={`hover:bg-slate-50 transition-colors ${
                        isChecked ? 'bg-[#eff4fa]/50' : ''
                      }`}
                    >
                      <td className="py-2.5 px-4 text-center">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          disabled={isUploading}
                          onChange={() => toggleSelectOne(report.id)}
                          aria-label={`Pilih laporan ${report.titikPantau}`}
                          className="rounded border-slate-300 text-[#0b3d7a] cursor-pointer"
                        />
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        <div>{formatNumericDate(report.tanggal)}</div>
                        <div className="text-[11px] text-slate-400">{report.pukul} WIB</div>
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-900">
                        {report.titikPantau}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                        {report.createdByLabel}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => onViewDocumentation(report)}
                          title={`Lihat ${thumbs.length} foto`}
                          className="inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          {thumbs.map((src, i) => (
                            <img
                              key={`${report.id}-t-${i}`}
                              src={src}
                              alt={`Foto ${i + 1}`}
                              className={`${
                                thumbs.length === 1 ? 'w-14 h-10' : 'w-10 h-9'
                              } object-cover rounded border border-slate-200`}
                            />
                          ))}
                        </button>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        {status?.state === 'uploading' ? (
                          <span className="inline-flex items-center gap-1.5 text-[#1254a1] font-medium">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Mengunggah...
                          </span>
                        ) : status?.state === 'done' ? (
                          <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {status.message}
                          </span>
                        ) : status?.state === 'error' ? (
                          <span className="inline-flex items-start gap-1.5 text-red-600 max-w-[300px]">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span className="leading-snug break-words" title={status.message}>
                              {status.message}
                            </span>
                          </span>
                        ) : synced ? (
                          <a
                            href={report.dokumentasiUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-emerald-700 hover:underline font-medium"
                          >
                            Sudah di GDrive
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span className="text-amber-700 font-medium">
                            Belum diunggah ({thumbs.length} foto)
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Explicit Confirmation Dialog */}
      {isConfirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-bulk-drive-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 animate-bd-fade"
          onClick={() => setIsConfirmOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white border border-slate-200 rounded-lg overflow-hidden animate-bd-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-[#0b3d7a] border-b-2 border-[#eab308]">
              <h2
                id="confirm-bulk-drive-title"
                className="font-display text-sm font-bold text-white"
              >
                Konfirmasi Unggah ke Google Drive
              </h2>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-xs text-slate-700 leading-relaxed">
                Anda akan mengunggah{' '}
                <strong>{selectedPhotoCount} foto</strong> dari{' '}
                <strong>{effectiveSelectedEntries.length} laporan</strong> ke folder Google Drive yang terhubung. Nama berkas akan mengikuti format{' '}
                <span className="font-mono text-slate-900">hhbbtttt_nama titik pantau.jpg</span>.
              </p>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsConfirmOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => void runBatchUpload()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0b3d7a] rounded-md hover:bg-[#1254a1] cursor-pointer"
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  Ya, Unggah Sekarang
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
