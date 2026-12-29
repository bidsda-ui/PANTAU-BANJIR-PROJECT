import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from 'react';
import { ArrowRight, Camera, Check, CloudUpload, Download, ExternalLink, FolderCog, Lock, Plus, RotateCcw, X } from 'lucide-react';
import {
  BLUEPRINT_LIMITS,
  HARI_INDONESIA,
  type HariIndonesia,
  MeasurementUnit,
  type MonitoringReport,
  type ReportDraftInput,
} from '../types';
import {
  compressImageToThumbnail,
  downloadRenamedFile,
  formatMeasurement,
  formatNumericDate,
  formatRetentionMinutes,
  getCurrentTimeHHMM,
  getHariFromIsoDate,
  getTodayIsoDate,
  isDirectImageUrl,
  isSafeHttpUrl,
  renameImageFile,
  type ReportValidationErrors,
  validateReportInput,
} from '../lib/validation';

interface ReportFormProps {
  reports: MonitoringReport[];
  knownLocations: string[];
  assignedStation?: string;
  assignedStations?: string[];
  isAdmin: boolean;
  isGoogleUser: boolean;
  gdriveFolderUrl: string;
  onOpenGdriveSettings: () => void;
  onUploadPhotosToDrive?: (files: File[]) => Promise<{
    uploadedCount: number;
    folderUrl: string;
    firstFileUrl: string;
    fallbackUsed: boolean;
  }>;
  prefillDraft: ReportDraftInput | null;
  onClearPrefill: () => void;
  onSubmit: (input: ReportDraftInput) => Promise<void>;
  onSelectRecent: (report: MonitoringReport) => void;
  onGoToTable: () => void;
}

function buildInitialDraft(defaultLocation = ''): ReportDraftInput {
  const tanggal = getTodayIsoDate();
  return {
    tanggal,
    hari: getHariFromIsoDate(tanggal),
    pukul: getCurrentTimeHHMM(),
    titikPantau: defaultLocation,
    tinggiMukaAir: 0,
    tinggiLimpasan: 0,
    waktuRetensiMenit: 0,
    satuan: MeasurementUnit.CM,
    dokumentasiUrl: '',
    dokumentasiKeterangan: '',
  };
}

export function ReportForm({
  reports,
  knownLocations,
  assignedStation = '',
  assignedStations,
  isAdmin,
  isGoogleUser,
  gdriveFolderUrl,
  onOpenGdriveSettings,
  onUploadPhotosToDrive,
  prefillDraft,
  onClearPrefill,
  onSubmit,
  onSelectRecent,
  onGoToTable,
}: ReportFormProps) {
  const effectiveAssignedStations = useMemo(() => {
    const raw =
      Array.isArray(assignedStations) && assignedStations.length > 0
        ? assignedStations
        : assignedStation.trim()
          ? [assignedStation.trim()]
          : [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const s of raw) {
      const clean = s.trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(clean);
    }
    return out;
  }, [assignedStation, assignedStations]);

  const [draft, setDraft] = useState<ReportDraftInput>(() =>
    buildInitialDraft(effectiveAssignedStations[0] ?? ''),
  );
  const [tmaText, setTmaText] = useState('');
  const [limpasanText, setLimpasanText] = useState('');
  const [retensiText, setRetensiText] = useState('');
  const [keepLocation, setKeepLocation] = useState(true);
  const [errors, setErrors] = useState<ReportValidationErrors>({});
  const [isSaving, setIsSaving] = useState(false);
  const [autoUploadDrive, setAutoUploadDrive] = useState(true);
  const [driveUploadError, setDriveUploadError] = useState<string | null>(null);
  const [driveUploading, setDriveUploading] = useState(false);
  const [justSavedMsg, setJustSavedMsg] = useState<string | null>(null);
  const [photos, setPhotos] = useState<
    { id: string; rawFile: File; previewUrl: string; thumb: string }[]
  >([]);
  const photosRef = useRef(photos);
  photosRef.current = photos;
  const userEditedKetRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Keep live date/day/time locked to current time for non-admin users
  useEffect(() => {
    if (isAdmin) return;
    const syncClock = () => {
      const today = getTodayIsoDate();
      setDraft((prev) => ({
        ...prev,
        tanggal: today,
        hari: getHariFromIsoDate(today),
        pukul: getCurrentTimeHHMM(),
      }));
    };
    syncClock();
    const timer = window.setInterval(syncClock, 30_000);
    return () => window.clearInterval(timer);
  }, [isAdmin]);

  const primaryAssignedStation = effectiveAssignedStations[0] ?? '';
  useEffect(() => {
    if (!primaryAssignedStation) return;
    setDraft((prev) =>
      prev.titikPantau.trim() ? prev : { ...prev, titikPantau: primaryAssignedStation },
    );
  }, [primaryAssignedStation]);

  const renamedPhotos = useMemo(
    () =>
      photos.map((item, idx) => ({
        ...item,
        renamedFile: renameImageFile(
          item.rawFile,
          draft.tanggal,
          draft.titikPantau,
          photos.length > 1 ? idx + 1 : undefined,
        ),
      })),
    [photos, draft.tanggal, draft.titikPantau],
  );

  // Auto-fill keterangan with filenames only while user hasn't typed custom text
  useEffect(() => {
    if (renamedPhotos.length === 0 || userEditedKetRef.current) return;
    const joined = renamedPhotos
      .map((p) => p.renamedFile.name)
      .join(', ')
      .slice(0, BLUEPRINT_LIMITS.DOK_KET_MAX);
    setDraft((prev) =>
      prev.dokumentasiKeterangan === joined ? prev : { ...prev, dokumentasiKeterangan: joined },
    );
  }, [renamedPhotos]);

  useEffect(() => {
    return () => {
      photosRef.current.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    };
  }, []);

  const handlePhotoChange = (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (fileList.length === 0) return;

    const remaining = BLUEPRINT_LIMITS.DOK_PHOTOS_MAX - photos.length;
    if (remaining <= 0) return;

    const accepted = fileList.slice(0, remaining);
    const additions = accepted.map((file, idx) => ({
      id: `${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 8)}`,
      rawFile: file,
      previewUrl: URL.createObjectURL(file),
      thumb: '',
    }));

    setPhotos((prev) => [...prev, ...additions].slice(0, BLUEPRINT_LIMITS.DOK_PHOTOS_MAX));

    additions.forEach((entry) => {
      void compressImageToThumbnail(entry.rawFile).then((thumb) => {
        setPhotos((prev) =>
          prev.map((item) => (item.id === entry.id ? { ...item, thumb } : item)),
        );
      });
    });
  };

  const removePhoto = (photoId: string) => {
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === photoId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      const next = prev.filter((p) => p.id !== photoId);
      if (next.length === 0 && !userEditedKetRef.current) {
        setDraft((d) => ({ ...d, dokumentasiKeterangan: '' }));
      }
      return next;
    });
  };

  const clearAllPhotos = () => {
    photos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    setPhotos([]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  useEffect(() => {
    if (!prefillDraft) return;
    if (isAdmin) {
      setDraft(prefillDraft);
    } else {
      const today = getTodayIsoDate();
      setDraft({
        ...prefillDraft,
        tanggal: today,
        hari: getHariFromIsoDate(today),
        pukul: getCurrentTimeHHMM(),
      });
    }
    setTmaText(prefillDraft.tinggiMukaAir > 0 ? String(prefillDraft.tinggiMukaAir) : '');
    setLimpasanText(prefillDraft.tinggiLimpasan > 0 ? String(prefillDraft.tinggiLimpasan) : '');
    setRetensiText(prefillDraft.waktuRetensiMenit > 0 ? String(prefillDraft.waktuRetensiMenit) : '');
    setErrors({});
  }, [prefillDraft, isAdmin]);

  const handleDateChange = (newDate: string) => {
    setDraft((prev) => ({
      ...prev,
      tanggal: newDate,
      hari: getHariFromIsoDate(newDate),
    }));
    if (errors.tanggal) setErrors((p) => ({ ...p, tanggal: undefined }));
  };

  const handleReset = () => {
    onClearPrefill();
    clearAllPhotos();
    userEditedKetRef.current = false;
    setDraft(buildInitialDraft(keepLocation ? draft.titikPantau : ''));
    setTmaText('');
    setLimpasanText('');
    setRetensiText('');
    setErrors({});
    setDriveUploadError(null);
    setJustSavedMsg(null);
  };

  const executeSubmit = async () => {
    const parsedTma = tmaText.trim() === '' ? -1 : Number(tmaText.replace(',', '.'));
    const parsedLimpasan =
      limpasanText.trim() === '' ? 0 : Number(limpasanText.replace(',', '.'));
    const parsedRetensi =
      retensiText.trim() === '' ? 0 : Number(retensiText.replace(',', '.'));

    const lockedToday = getTodayIsoDate();
    const resolvedThumbs = (
      await Promise.all(
        photos
          .slice(0, BLUEPRINT_LIMITS.DOK_PHOTOS_MAX)
          .map(async (p) => p.thumb || (await compressImageToThumbnail(p.rawFile))),
      )
    ).filter(Boolean);

    const candidate: ReportDraftInput = {
      ...draft,
      tanggal: isAdmin ? draft.tanggal : lockedToday,
      hari: isAdmin ? draft.hari : getHariFromIsoDate(lockedToday),
      pukul: isAdmin ? draft.pukul : getCurrentTimeHHMM(),
      tinggiMukaAir: Number.isFinite(parsedTma) ? parsedTma : -1,
      tinggiLimpasan: Number.isFinite(parsedLimpasan) ? parsedLimpasan : -1,
      waktuRetensiMenit: Number.isFinite(parsedRetensi) ? parsedRetensi : -1,
      dokumentasiThumb: resolvedThumbs[0] ?? '',
      dokumentasiThumbs: resolvedThumbs,
    };

    const result = validateReportInput(candidate);
    if (tmaText.trim() === '') {
      result.valid = false;
      result.errors.tinggiMukaAir = 'Tinggi muka air wajib diisi (isi 0 jika kering).';
    }
    if (!result.valid) {
      setErrors(result.errors);
      return;
    }

    setIsSaving(true);
    setErrors({});
    setDriveUploadError(null);
    try {
      let nextDokumentasiUrl = candidate.dokumentasiUrl.trim();
      if (
        isGoogleUser &&
        autoUploadDrive &&
        onUploadPhotosToDrive &&
        renamedPhotos.length > 0
      ) {
        setDriveUploading(true);
        try {
          const uploadRes = await onUploadPhotosToDrive(
            renamedPhotos.map((p) => p.renamedFile),
          );
          if (!nextDokumentasiUrl) {
            nextDokumentasiUrl =
              uploadRes.uploadedCount > 1
                ? uploadRes.folderUrl
                : uploadRes.firstFileUrl || uploadRes.folderUrl;
          }
        } catch (err) {
          const message =
            err instanceof Error
              ? err.message
              : 'Gagal mengunggah foto ke Google Drive.';
          setDriveUploadError(
            `${message} Anda dapat mencoba simpan lagi atau matikan centang "Otomatis unggah ke Google Drive" untuk menyimpan laporan saja.`,
          );
          return;
        } finally {
          setDriveUploading(false);
        }
      }

      await onSubmit({ ...candidate, dokumentasiUrl: nextDokumentasiUrl });
      setJustSavedMsg(`${candidate.titikPantau.trim()} · ${candidate.pukul}`);
      onClearPrefill();
      setDraft({
        ...buildInitialDraft(keepLocation ? candidate.titikPantau : ''),
        tanggal: isAdmin ? candidate.tanggal : getTodayIsoDate(),
        hari: isAdmin ? candidate.hari : getHariFromIsoDate(getTodayIsoDate()),
        satuan: candidate.satuan,
      });
      setTmaText('');
      setLimpasanText('');
      setRetensiText('');
      userEditedKetRef.current = false;
      clearAllPhotos();
    } finally {
      setDriveUploading(false);
      setIsSaving(false);
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void executeSubmit();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      void executeSubmit();
    }
  };

  const previewTma = Number(tmaText.replace(',', '.'));
  const previewLimpasan = limpasanText.trim() === '' ? 0 : Number(limpasanText.replace(',', '.'));
  const previewRetensi = retensiText.trim() === '' ? 0 : Number(retensiText.replace(',', '.'));
  const recentReports = reports.slice(0, 6);
  const nextNo = reports.length + 1;
  const showImagePreview = isSafeHttpUrl(draft.dokumentasiUrl) && isDirectImageUrl(draft.dokumentasiUrl);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Main Form */}
      <form
        onSubmit={handleFormSubmit}
        onKeyDown={handleKeyDown}
        noValidate
        className="xl:col-span-8 bg-white border border-slate-200 rounded-lg"
      >
        <div className="px-6 py-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Formulir Baris Tabel Laporan
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Nomor urut otomatis: <span className="font-mono font-medium text-slate-700 tabular-nums">#{nextNo}</span> · Tekan{' '}
              <kbd className="font-mono px-1.5 py-0.5 text-[11px] bg-slate-100 border border-slate-200 rounded">
                Ctrl+Enter
              </kbd>{' '}
              untuk simpan cepat.
            </p>
          </div>
          {justSavedMsg && (
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
              <Check className="w-3.5 h-3.5" />
              Tersimpan: {justSavedMsg}
            </div>
          )}
        </div>

        <div className="p-6 space-y-6">
          {/* Row 1: Tanggal, Hari, Pukul (Locked for non-admin) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="rpt-tanggal" className="text-xs font-medium text-slate-700">
                  TANGGAL <span className="text-red-600">*</span>
                </label>
                {!isAdmin && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500">
                    <Lock className="w-3 h-3" />
                    Terkunci
                  </span>
                )}
              </div>
              <input
                id="rpt-tanggal"
                type="date"
                value={draft.tanggal}
                disabled={!isAdmin}
                readOnly={!isAdmin}
                onChange={(e) => {
                  if (isAdmin) handleDateChange(e.target.value);
                }}
                className={`w-full px-3 py-2 text-sm font-mono border rounded-md transition-colors ${
                  !isAdmin
                    ? 'bg-slate-100 text-slate-600 border-slate-200 cursor-not-allowed'
                    : errors.tanggal
                      ? 'border-red-400 bg-red-50/30 text-slate-900'
                      : 'border-slate-300 bg-white text-slate-900 focus:border-blue-700'
                }`}
              />
              {errors.tanggal && <p className="text-xs text-red-600 mt-1">{errors.tanggal}</p>}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="rpt-hari" className="text-xs font-medium text-slate-700">
                  HARI <span className="text-slate-400 font-normal">(otomatis)</span>
                </label>
                {!isAdmin && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500">
                    <Lock className="w-3 h-3" />
                    Terkunci
                  </span>
                )}
              </div>
              <select
                id="rpt-hari"
                value={draft.hari}
                disabled={!isAdmin}
                onChange={(e) => {
                  if (isAdmin) setDraft((prev) => ({ ...prev, hari: e.target.value as HariIndonesia }));
                }}
                className={`w-full px-3 py-2 text-sm border rounded-md transition-colors ${
                  !isAdmin
                    ? 'bg-slate-100 text-slate-600 border-slate-200 cursor-not-allowed'
                    : 'text-slate-900 bg-white border-slate-300 focus:border-blue-700'
                }`}
              >
                {HARI_INDONESIA.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="rpt-pukul" className="text-xs font-medium text-slate-700">
                  PUKUL <span className="text-red-600">*</span>
                </label>
                {isAdmin ? (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({ ...prev, pukul: getCurrentTimeHHMM() }))
                    }
                    className="text-[11px] font-medium text-blue-700 hover:text-blue-800 cursor-pointer"
                  >
                    Sekarang
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500">
                    <Lock className="w-3 h-3" />
                    Terkunci
                  </span>
                )}
              </div>
              <input
                id="rpt-pukul"
                type="time"
                value={draft.pukul}
                disabled={!isAdmin}
                readOnly={!isAdmin}
                onChange={(e) => {
                  if (!isAdmin) return;
                  setDraft((prev) => ({ ...prev, pukul: e.target.value }));
                  if (errors.pukul) setErrors((p) => ({ ...p, pukul: undefined }));
                }}
                className={`w-full px-3 py-2 text-sm font-mono border rounded-md transition-colors ${
                  !isAdmin
                    ? 'bg-slate-100 text-slate-600 border-slate-200 cursor-not-allowed'
                    : errors.pukul
                      ? 'border-red-400 bg-red-50/30 text-slate-900'
                      : 'border-slate-300 bg-white text-slate-900 focus:border-blue-700'
                }`}
              />
              {errors.pukul && <p className="text-xs text-red-600 mt-1">{errors.pukul}</p>}
            </div>
          </div>

          {/* Row 2: Titik Pantau */}
          <div>
            <label htmlFor="rpt-titik" className="block text-xs font-medium text-slate-700 mb-1.5">
              TITIK PANTAU <span className="text-red-600">*</span>
            </label>
            <input
              id="rpt-titik"
              type="text"
              list="titik-pantau-list"
              maxLength={BLUEPRINT_LIMITS.TITIK_PANTAU_MAX}
              value={draft.titikPantau}
              onChange={(e) => {
                setDraft((prev) => ({ ...prev, titikPantau: e.target.value }));
                if (errors.titikPantau) setErrors((p) => ({ ...p, titikPantau: undefined }));
              }}
              placeholder="Contoh: Bendung Utama Utara, Pos Pantau Jembatan Tengah..."
              className={`w-full px-3 py-2 text-sm text-slate-900 bg-white border rounded-md transition-colors ${
                errors.titikPantau ? 'border-red-400 bg-red-50/30' : 'border-slate-300 focus:border-blue-700'
              }`}
            />
            <datalist id="titik-pantau-list">
              {Array.from(new Set([...effectiveAssignedStations, ...knownLocations])).map((loc) => (
                <option key={loc} value={loc} />
              ))}
            </datalist>
            {effectiveAssignedStations.length > 1 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-slate-500 mr-0.5">Titik tugas Anda:</span>
                {effectiveAssignedStations.map((st) => {
                  const isActive =
                    draft.titikPantau.trim().toLowerCase() === st.toLowerCase();
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => {
                        setDraft((prev) => ({ ...prev, titikPantau: st }));
                        if (errors.titikPantau) setErrors((p) => ({ ...p, titikPantau: undefined }));
                      }}
                      className={`px-2 py-0.5 text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#eff4fa] text-[#0b3d7a] border-[#1254a1]/50'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'
                      }`}
                    >
                      {st}
                    </button>
                  );
                })}
              </div>
            )}
            {errors.titikPantau && (
              <p className="text-xs text-red-600 mt-1">{errors.titikPantau}</p>
            )}
          </div>

          {/* Row 3: Tinggi Muka Air, Limpasan, Satuan */}
          <div className="pt-5 border-t border-slate-100 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900">
                Hasil Pengukuran Ketinggian Air
              </span>
              <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                {[MeasurementUnit.CM, MeasurementUnit.M].map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, satuan: u }))}
                    className={`px-3 py-1 text-xs font-mono font-medium rounded transition-colors cursor-pointer ${
                      draft.satuan === u
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {u}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="rpt-tma" className="text-xs font-medium text-slate-700">
                    TINGGI MUKA AIR <span className="text-red-600">*</span>
                  </label>
                  {tmaText.trim() !== '' && Number.isFinite(previewTma) && previewTma >= 0 && (
                    <span className="text-[11px] font-mono tabular-nums text-slate-500">
                      {formatMeasurement(previewTma, draft.satuan)}
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="rpt-tma"
                    type="number"
                    min={0}
                    max={BLUEPRINT_LIMITS.MEASUREMENT_MAX}
                    step="any"
                    inputMode="decimal"
                    value={tmaText}
                    onChange={(e) => {
                      setTmaText(e.target.value);
                      if (errors.tinggiMukaAir) setErrors((p) => ({ ...p, tinggiMukaAir: undefined }));
                    }}
                    placeholder="0"
                    className={`w-full pl-3 pr-12 py-2.5 text-sm font-mono tabular-nums text-slate-900 bg-white border rounded-md transition-colors ${
                      errors.tinggiMukaAir ? 'border-red-400 bg-red-50/30' : 'border-slate-300 focus:border-blue-700'
                    }`}
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-500 pointer-events-none">
                    {draft.satuan}
                  </span>
                </div>
                {errors.tinggiMukaAir && (
                  <p className="text-xs text-red-600 mt-1">{errors.tinggiMukaAir}</p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="rpt-limpasan" className="text-xs font-medium text-slate-700">
                    TINGGI LIMPASAN / LOBERAN
                  </label>
                  {Number.isFinite(previewLimpasan) && previewLimpasan > 0 && (
                    <span className="text-[11px] font-medium text-amber-700">
                      Ada limpasan
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="rpt-limpasan"
                    type="number"
                    min={0}
                    max={BLUEPRINT_LIMITS.MEASUREMENT_MAX}
                    step="any"
                    inputMode="decimal"
                    value={limpasanText}
                    onChange={(e) => {
                      setLimpasanText(e.target.value);
                      if (errors.tinggiLimpasan) setErrors((p) => ({ ...p, tinggiLimpasan: undefined }));
                    }}
                    placeholder="0 (jika tidak melimpas)"
                    className={`w-full pl-3 pr-12 py-2.5 text-sm font-mono tabular-nums text-slate-900 bg-white border rounded-md transition-colors ${
                      errors.tinggiLimpasan ? 'border-red-400 bg-red-50/30' : 'border-slate-300 focus:border-blue-700'
                    }`}
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-500 pointer-events-none">
                    {draft.satuan}
                  </span>
                </div>
                {errors.tinggiLimpasan && (
                  <p className="text-xs text-red-600 mt-1">{errors.tinggiLimpasan}</p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="rpt-retensi" className="text-xs font-medium text-slate-700">
                    WAKTU RETENSI GENANGAN
                  </label>
                  {Number.isFinite(previewRetensi) && previewRetensi > 0 && (
                    <span className="text-[11px] font-mono tabular-nums text-[#1254a1]">
                      {formatRetentionMinutes(previewRetensi)}
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="rpt-retensi"
                    type="number"
                    min={0}
                    max={BLUEPRINT_LIMITS.MEASUREMENT_MAX}
                    step="any"
                    inputMode="decimal"
                    value={retensiText}
                    onChange={(e) => {
                      setRetensiText(e.target.value);
                      if (errors.waktuRetensiMenit) {
                        setErrors((p) => ({ ...p, waktuRetensiMenit: undefined }));
                      }
                    }}
                    placeholder="0 (durasi genangan)"
                    className={`w-full pl-3 pr-14 py-2.5 text-sm font-mono tabular-nums text-slate-900 bg-white border rounded-md transition-colors ${
                      errors.waktuRetensiMenit ? 'border-red-400 bg-red-50/30' : 'border-slate-300 focus:border-blue-700'
                    }`}
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-500 pointer-events-none">
                    menit
                  </span>
                </div>
                {errors.waktuRetensiMenit && (
                  <p className="text-xs text-red-600 mt-1">{errors.waktuRetensiMenit}</p>
                )}
              </div>
            </div>
          </div>

          {/* Row 4: Dokumentasi */}
          <div className="pt-5 border-t border-slate-100 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-900">
                DOKUMENTASI
              </h3>
              {isAdmin && (
                <div className="flex flex-wrap items-center gap-2">
                  {gdriveFolderUrl && isSafeHttpUrl(gdriveFolderUrl) && (
                    <a
                      href={gdriveFolderUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-[#1254a1] bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 transition-colors"
                    >
                      Buka Folder GDrive
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={onOpenGdriveSettings}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-[#0b3d7a] bg-[#facc15]/25 border border-[#eab308] rounded-md hover:bg-[#facc15]/40 transition-colors cursor-pointer"
                  >
                    <FolderCog className="w-3.5 h-3.5" />
                    {gdriveFolderUrl ? 'Ganti GDrive' : 'Atur GDrive'}
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handlePhotoChange}
                className="sr-only"
                aria-label="Pilih foto dokumentasi (maksimal 3 foto)"
              />

              <div className="flex flex-wrap items-center gap-2">
                {renamedPhotos.length === 0 ? (
                  <>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0b3d7a] bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      Pilih Foto
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      title="Tambah foto (maksimal 3 foto)"
                      aria-label="Tambah foto dokumentasi"
                      className="inline-flex items-center justify-center w-8 h-8 text-[#0b3d7a] bg-[#eff4fa] border border-[#1254a1]/40 rounded-md hover:bg-[#e1ecf8] transition-colors cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                    <span className="text-[11px] text-slate-500">
                      Maksimal {BLUEPRINT_LIMITS.DOK_PHOTOS_MAX} foto · otomatis dinamai{' '}
                      <span className="font-mono text-slate-700">hhbbtttt_nama titik pantau.jpg</span>
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500 mr-0.5">
                      {renamedPhotos.length}/{BLUEPRINT_LIMITS.DOK_PHOTOS_MAX} foto
                    </span>

                    {renamedPhotos.length < BLUEPRINT_LIMITS.DOK_PHOTOS_MAX && (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        title={`Tambah foto (${BLUEPRINT_LIMITS.DOK_PHOTOS_MAX - renamedPhotos.length} slot tersisa)`}
                        aria-label="Tambah foto lain"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#0b3d7a] bg-[#eff4fa] border border-[#1254a1]/40 rounded-md hover:bg-[#e1ecf8] transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Tambah Foto
                      </button>
                    )}
                  </>
                )}
              </div>

              {renamedPhotos.length > 0 && (
                <div className="space-y-2">
                  {renamedPhotos.map((item, idx) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 text-xs bg-blue-50 border border-blue-200 rounded-md text-[#0b3d7a]"
                    >
                      <div className="inline-flex items-center gap-2 min-w-0">
                        <span className="text-[10px] font-mono font-semibold text-[#1254a1] shrink-0">
                          #{idx + 1}
                        </span>
                        <img
                          src={item.previewUrl}
                          alt={`Pratinjau foto ${idx + 1}`}
                          className="w-8 h-8 rounded object-cover border border-blue-200 shrink-0"
                        />
                        <span className="font-mono text-[11px] truncate max-w-[240px] sm:max-w-[340px]">
                          {item.renamedFile.name}
                        </span>
                      </div>
                      <div className="inline-flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => downloadRenamedFile(item.renamedFile)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#1254a1] rounded hover:bg-[#0b3d7a] transition-colors cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          Unduh
                        </button>
                        <button
                          type="button"
                          onClick={() => removePhoto(item.id)}
                          aria-label={`Hapus foto ${idx + 1}`}
                          className="p-1 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {renamedPhotos.length > 0 && isGoogleUser && (
                <label className="flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer select-none pt-0.5">
                  <input
                    type="checkbox"
                    checked={autoUploadDrive}
                    onChange={(e) => {
                      setAutoUploadDrive(e.target.checked);
                      setDriveUploadError(null);
                    }}
                    className="rounded border-slate-300 text-[#0b3d7a] focus:ring-[#0b3d7a]"
                  />
                  <CloudUpload className="w-3.5 h-3.5 text-[#1254a1] shrink-0" />
                  <span>
                    Otomatis unggah {renamedPhotos.length} foto ke folder Google Drive saat menyimpan
                  </span>
                </label>
              )}

              {renamedPhotos.length > 0 && !isGoogleUser && (
                <p className="text-[11px] text-slate-500 leading-relaxed pt-0.5">
                  Foto tersimpan otomatis di tabel laporan. Admin dapat mengirim foto ini ke Google Drive dari pratinjau Dokumentasi, atau gunakan tombol <strong>Unduh</strong> untuk unggah manual.
                </p>
              )}

              {driveUploadError && (
                <p
                  role="alert"
                  className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2 leading-relaxed"
                >
                  {driveUploadError}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="rpt-dok-url" className="block text-xs font-medium text-slate-700 mb-1.5">
                Tautan Foto Dokumentasi (opsional)
              </label>
              <input
                id="rpt-dok-url"
                type="url"
                maxLength={BLUEPRINT_LIMITS.DOK_URL_MAX}
                value={draft.dokumentasiUrl}
                onChange={(e) => {
                  setDraft((prev) => ({ ...prev, dokumentasiUrl: e.target.value }));
                  if (errors.dokumentasiUrl) setErrors((p) => ({ ...p, dokumentasiUrl: undefined }));
                }}
                placeholder="https://drive.google.com/... atau tautan gambar (.jpg / .png)"
                className={`w-full px-3 py-2 text-sm text-slate-900 bg-white border rounded-md transition-colors ${
                  errors.dokumentasiUrl ? 'border-red-400 bg-red-50/30' : 'border-slate-300 focus:border-blue-700'
                }`}
              />
              {errors.dokumentasiUrl && (
                <p className="text-xs text-red-600 mt-1">{errors.dokumentasiUrl}</p>
              )}
              {showImagePreview && (
                <div className="mt-2.5 inline-flex items-center gap-3 p-2 border border-slate-200 rounded-md bg-slate-50">
                  <img
                    src={draft.dokumentasiUrl}
                    alt="Pratinjau foto dokumentasi"
                    referrerPolicy="no-referrer"
                    className="w-16 h-12 object-cover rounded border border-slate-200"
                  />
                  <span className="text-xs text-slate-600">Pratinjau foto terdeteksi</span>
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="rpt-dok-ket" className="text-xs font-medium text-slate-700">
                  Keterangan Dokumentasi / Kondisi Lapangan (opsional)
                </label>
                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                  {draft.dokumentasiKeterangan.length}/{BLUEPRINT_LIMITS.DOK_KET_MAX}
                </span>
              </div>
              <textarea
                id="rpt-dok-ket"
                rows={2}
                maxLength={BLUEPRINT_LIMITS.DOK_KET_MAX}
                value={draft.dokumentasiKeterangan}
                onChange={(e) => {
                  userEditedKetRef.current = e.target.value.trim().length > 0;
                  setDraft((prev) => ({ ...prev, dokumentasiKeterangan: e.target.value }));
                }}
                placeholder="Contoh: Aliran lancar, cuaca cerah, foto diambil dari sisi hilir..."
                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:border-blue-700 transition-colors"
              />
              {errors.dokumentasiKeterangan && (
                <p className="text-xs text-red-600 mt-1">{errors.dokumentasiKeterangan}</p>
              )}
            </div>
          </div>
        </div>

        <div className="px-6 py-4 bg-slate-50/70 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4 rounded-b-lg">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={keepLocation}
              onChange={(e) => setKeepLocation(e.target.checked)}
              className="rounded border-slate-300 text-blue-700 focus:ring-blue-700"
            />
            Pertahankan titik pantau setelah simpan
          </label>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {driveUploading
                ? 'Mengunggah ke GDrive...'
                : isSaving
                  ? 'Menyimpan...'
                  : 'Simpan ke Tabel'}
            </button>
          </div>
        </div>
      </form>

      {/* Right Column: Live Row Preview + Recent Reports */}
      <aside className="xl:col-span-4 space-y-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900 mb-3">
            Pratinjau Baris Laporan
          </h3>
          <dl className="space-y-2 text-xs">
            <div className="flex justify-between gap-3 py-1 border-b border-slate-100">
              <dt className="text-slate-500">Tanggal / Hari</dt>
              <dd className="font-mono tabular-nums text-slate-900 text-right">
                {formatNumericDate(draft.tanggal)} · {draft.hari}
              </dd>
            </div>
            <div className="flex justify-between gap-3 py-1 border-b border-slate-100">
              <dt className="text-slate-500">Pukul</dt>
              <dd className="font-mono tabular-nums text-slate-900">{draft.pukul || '—'}</dd>
            </div>
            <div className="flex justify-between gap-3 py-1 border-b border-slate-100">
              <dt className="text-slate-500">Titik Pantau</dt>
              <dd className="font-medium text-slate-900 text-right truncate max-w-[190px]">
                {draft.titikPantau.trim() || '—'}
              </dd>
            </div>
            <div className="flex justify-between gap-3 py-1 border-b border-slate-100">
              <dt className="text-slate-500">Tinggi Muka Air</dt>
              <dd className="font-mono tabular-nums font-medium text-slate-900">
                {tmaText.trim() !== '' && Number.isFinite(previewTma)
                  ? formatMeasurement(previewTma, draft.satuan)
                  : '—'}
              </dd>
            </div>
            <div className="flex justify-between gap-3 py-1 border-b border-slate-100">
              <dt className="text-slate-500">Limpasan / Loberan</dt>
              <dd
                className={`font-mono tabular-nums font-medium ${
                  previewLimpasan > 0 ? 'text-amber-700' : 'text-slate-900'
                }`}
              >
                {Number.isFinite(previewLimpasan)
                  ? formatMeasurement(previewLimpasan, draft.satuan)
                  : '0 ' + draft.satuan}
              </dd>
            </div>
            <div className="flex justify-between gap-3 py-1">
              <dt className="text-slate-500">Waktu Retensi Genangan</dt>
              <dd className="font-mono tabular-nums font-medium text-slate-900">
                {formatRetentionMinutes(Number.isFinite(previewRetensi) ? previewRetensi : 0)}
              </dd>
            </div>
          </dl>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Laporan Terbaru
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {reports.length} baris
            </span>
          </div>

          {recentReports.length === 0 ? (
            <div className="px-5 py-7 text-center">
              <p className="text-xs text-slate-500">
                Laporan yang baru disimpan akan muncul langsung di sini.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {recentReports.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onSelectRecent(item)}
                    className="w-full text-left px-5 py-3 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span className="text-sm font-medium text-slate-900 truncate">
                        {item.titikPantau}
                      </span>
                      <span
                        className={`text-[11px] font-mono tabular-nums shrink-0 ${
                          item.tinggiLimpasan > 0
                            ? 'text-amber-700 font-medium'
                            : 'text-slate-500'
                        }`}
                      >
                        {item.tinggiLimpasan > 0
                          ? `Limpas ${formatMeasurement(item.tinggiLimpasan, item.satuan)}`
                          : 'Normal'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
                      <span>{formatNumericDate(item.tanggal)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.pukul}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-slate-700">
                        TMA {formatMeasurement(item.tinggiMukaAir, item.satuan)}
                      </span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/70">
            <button
              type="button"
              onClick={onGoToTable}
              className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer"
            >
              Lihat Tabel Laporan Lengkap
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
