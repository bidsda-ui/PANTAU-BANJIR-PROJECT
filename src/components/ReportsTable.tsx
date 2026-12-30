import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Calendar,
  Camera,
  Download,
  Lock,
  Plus,
  Printer,
  Search,
  Trash2,
  Waves,
  X,
} from 'lucide-react';
import { BrandLogos } from './BrandLogos';
import {
  MeasurementUnit,
  type MonitoringReport,
  type RolePermissions,
} from '../types';
import {
  exportReportsToExcel,
  exportReportsToPdf,
  formatMeasurement,
  formatNumericDate,
  formatRetentionMinutes,
  getReportThumbs,
  isDirectImageUrl,
  isSafeHttpUrl,
  normalizeToCm,
} from '../lib/validation';
import { type ReportSortKey, sortReportsClient } from '../lib/firestoreService';

interface ReportsTableProps {
  reports: MonitoringReport[];
  isLoading: boolean;
  permissions: RolePermissions;
  isAdmin: boolean;
  isPetugasView: boolean;
  assignedStationsCount?: number;
  canModifyReport: (report: MonitoringReport) => boolean;
  onSeedSamples: () => Promise<void>;
  onSelectReport: (report: MonitoringReport) => void;
  onViewDocumentation: (report: MonitoringReport) => void;
  onBulkDelete: (reportIds: string[]) => Promise<void>;
  onNewReport: () => void;
  onExportSuccess: (count: number) => void;
}

export function ReportsTable({
  reports,
  isLoading,
  permissions,
  isAdmin,
  isPetugasView,
  assignedStationsCount = 0,
  canModifyReport,
  onSeedSamples,
  onSelectReport,
  onViewDocumentation,
  onBulkDelete,
  onNewReport,
  onExportSuccess,
}: ReportsTableProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [locationFilter, setLocationFilter] = useState<string>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [overflowFilter, setOverflowFilter] = useState<'all' | 'overflow' | 'normal'>('all');
  const [sortKey, setSortKey] = useState<ReportSortKey>('tanggal');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmingBulkDelete, setConfirmingBulkDelete] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const locations = useMemo(() => {
    const set = new Set<string>();
    reports.forEach((r) => {
      if (r.titikPantau.trim()) set.add(r.titikPantau.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [reports]);

  const periodLabel = useMemo(() => {
    if (!startDate && !endDate) return '';
    if (startDate && endDate) {
      const [lo, hi] = startDate <= endDate ? [startDate, endDate] : [endDate, startDate];
      return lo === hi
        ? formatNumericDate(lo)
        : `${formatNumericDate(lo)} – ${formatNumericDate(hi)}`;
    }
    if (startDate) return `Mulai ${formatNumericDate(startDate)}`;
    return `s.d. ${formatNumericDate(endDate)}`;
  }, [startDate, endDate]);

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const [loDate, hiDate] =
      startDate && endDate && startDate > endDate
        ? [endDate, startDate]
        : [startDate, endDate];
    const matched = reports.filter((r) => {
      if (locationFilter !== 'all' && r.titikPantau !== locationFilter) return false;
      if (loDate && r.tanggal < loDate) return false;
      if (hiDate && r.tanggal > hiDate) return false;
      if (overflowFilter === 'overflow' && r.tinggiLimpasan <= 0) return false;
      if (overflowFilter === 'normal' && r.tinggiLimpasan > 0) return false;
      if (!q) return true;
      return (
        r.titikPantau.toLowerCase().includes(q) ||
        r.hari.toLowerCase().includes(q) ||
        r.tanggal.includes(q) ||
        r.pukul.includes(q) ||
        r.createdByLabel.toLowerCase().includes(q) ||
        r.dokumentasiKeterangan.toLowerCase().includes(q)
      );
    });
    return sortReportsClient(matched, sortKey, sortDir);
  }, [reports, searchQuery, locationFilter, startDate, endDate, overflowFilter, sortKey, sortDir]);

  const summary = useMemo(() => {
    let maxTmaCm = 0;
    let maxTmaText = '—';
    let overflowCount = 0;
    const locSet = new Set<string>();
    for (const r of filteredReports) {
      locSet.add(r.titikPantau);
      if (r.tinggiLimpasan > 0) overflowCount += 1;
      const cm = normalizeToCm(r.tinggiMukaAir, r.satuan);
      if (cm >= maxTmaCm) {
        maxTmaCm = cm;
        maxTmaText = formatMeasurement(r.tinggiMukaAir, r.satuan);
      }
    }
    return {
      total: filteredReports.length,
      locationsCount: locSet.size,
      maxTmaText: filteredReports.length > 0 ? maxTmaText : '—',
      overflowCount,
    };
  }, [filteredReports]);

  const editableFilteredReports = useMemo(
    () => filteredReports.filter((r) => canModifyReport(r)),
    [filteredReports, canModifyReport],
  );

  const validSelectedIds = useMemo(() => {
    const editableSet = new Set(
      reports.filter((r) => canModifyReport(r)).map((r) => r.id),
    );
    return selectedIds.filter((id) => editableSet.has(id));
  }, [reports, selectedIds, canModifyReport]);

  const allSelected =
    editableFilteredReports.length > 0 &&
    editableFilteredReports.every((r) => validSelectedIds.includes(r.id));

  const toggleSort = (key: ReportSortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'titikPantau' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (key: ReportSortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="w-3 h-3 text-slate-400" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-blue-700" />
    ) : (
      <ArrowDown className="w-3 h-3 text-blue-700" />
    );
  };

  const handleExportExcel = async (rows: MonitoringReport[]) => {
    if (!permissions.canExportExcel) return;
    await exportReportsToExcel(rows);
    onExportSuccess(rows.length);
  };

  const handleExportPdf = async (rows: MonitoringReport[]) => {
    if (rows.length === 0 || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const filterParts: string[] = [];
      if (locationFilter !== 'all') filterParts.push(`Titik Pantau: ${locationFilter}`);
      if (periodLabel) filterParts.push(`Periode: ${periodLabel}`);
      if (overflowFilter === 'overflow') filterParts.push('Ada Limpasan');
      if (overflowFilter === 'normal') filterParts.push('Normal');
      await exportReportsToPdf(rows, {
        filterLabel: filterParts.length > 0 ? filterParts.join(' · ') : undefined,
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleBulkDeleteConfirm = async () => {
    if (validSelectedIds.length === 0) return;
    await onBulkDelete(validSelectedIds);
    setSelectedIds([]);
    setConfirmingBulkDelete(false);
  };

  return (
    <div className="space-y-5">
      {/* Print-only official heading matching TABEL LAPORAN */}
      <div className="print-only text-center mb-4">
        <div className="flex justify-center mb-2">
          <BrandLogos size="sm" variant="light" />
        </div>
        <p className="text-[10px] font-semibold tracking-wider uppercase text-black">
          PANTAU BANJIR DINAS SUMBER DAYA AIR, BINA MARGA DAN BINA KONSTRUKSI KABUPATEN PASURUAN
        </p>
        <h1 className="text-base font-bold tracking-wide text-black mt-0.5">TABEL LAPORAN</h1>
        <p className="text-[10px] text-slate-700 mt-1">
          {filteredReports.length} baris laporan
          {locationFilter !== 'all' ? ` · Titik Pantau: ${locationFilter}` : ''}
          {periodLabel ? ` · Periode: ${periodLabel}` : ''}
        </p>
      </div>

      {/* 4-column summary KPI strip */}
      <div className="no-print bg-white border border-slate-200 rounded-lg grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="px-5 py-4 border-r border-slate-200 lg:border-r-0">
          <div className="text-xs text-slate-500 mb-1">
            {isPetugasView ? 'Kiriman Saya' : 'Total Laporan'}
          </div>
          <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {isLoading ? '—' : summary.total}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500 mb-1">Titik Pantau</div>
          <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {isLoading ? '—' : summary.locationsCount}
          </div>
        </div>
        <div className="px-5 py-4 border-r border-slate-200 lg:border-r-0">
          <div className="text-xs text-slate-500 mb-1">TMA Tertinggi</div>
          <div className="font-mono text-2xl font-semibold text-blue-700 tabular-nums">
            {isLoading ? '—' : summary.maxTmaText}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500 mb-1">Kejadian Limpasan</div>
          <div
            className={`font-mono text-2xl font-semibold tabular-nums ${
              summary.overflowCount > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {isLoading ? '—' : summary.overflowCount}
          </div>
        </div>
      </div>

      {/* Table Wrapper */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden print-table-wrapper">
        {/* Toolbar */}
        <div className="no-print p-4 border-b border-slate-200 flex flex-col gap-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari titik pantau, hari, tanggal, atau keterangan..."
                aria-label="Cari laporan"
                className="w-full pl-9 pr-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:border-blue-700 transition-colors"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {locations.length > 0 && (
                <select
                  aria-label="Filter titik pantau"
                  value={locationFilter}
                  onChange={(e) => setLocationFilter(e.target.value)}
                  className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md focus:border-blue-700"
                >
                  <option value="all">Semua Titik Pantau</option>
                  {locations.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
              )}

              <div className="inline-flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter periode tanggal">
                <label className="relative inline-flex items-center">
                  <span className="text-[9px] font-medium text-slate-500 bg-white px-1 leading-none absolute -top-1.5 left-2 pointer-events-none select-none">
                    Tanggal Awal
                  </span>
                  <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
                  <input
                    type="date"
                    value={startDate}
                    max={endDate || undefined}
                    onChange={(e) => setStartDate(e.target.value)}
                    aria-label="Tanggal awal"
                    title="Tanggal awal"
                    className="pl-8 pr-2.5 py-2 text-xs font-mono text-slate-700 bg-white border border-slate-300 rounded-md focus:border-blue-700"
                  />
                </label>
                <span className="text-xs font-medium text-slate-400 select-none" aria-hidden="true">-</span>
                <label className="relative inline-flex items-center">
                  <span className="text-[9px] font-medium text-slate-500 bg-white px-1 leading-none absolute -top-1.5 left-2 pointer-events-none select-none">
                    Tanggal Akhir
                  </span>
                  <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
                  <input
                    type="date"
                    value={endDate}
                    min={startDate || undefined}
                    onChange={(e) => setEndDate(e.target.value)}
                    aria-label="Tanggal akhir"
                    title="Tanggal akhir"
                    className="pl-8 pr-2.5 py-2 text-xs font-mono text-slate-700 bg-white border border-slate-300 rounded-md focus:border-blue-700"
                  />
                </label>
                {(startDate || endDate) && (
                  <button
                    type="button"
                    onClick={() => {
                      setStartDate('');
                      setEndDate('');
                    }}
                    title="Hapus filter periode"
                    aria-label="Hapus filter periode"
                    className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {permissions.canExportExcel && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleExportPdf(filteredReports)}
                    disabled={filteredReports.length === 0 || isExportingPdf}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    {isExportingPdf ? 'Membuat PDF...' : 'Cetak Format A4'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportExcel(filteredReports)}
                    disabled={filteredReports.length === 0}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Unduh Excel (.xlsx)
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              {[
                { id: 'all' as const, label: `Semua (${reports.length})` },
                {
                  id: 'overflow' as const,
                  label: `Ada Limpasan (${reports.filter((r) => r.tinggiLimpasan > 0).length})`,
                },
                {
                  id: 'normal' as const,
                  label: `Normal (${reports.filter((r) => r.tinggiLimpasan === 0).length})`,
                },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setOverflowFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    overflowFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {permissions.canEditReports && validSelectedIds.length > 0 && (
              <div className="flex items-center gap-2 text-xs">
                <span className="font-mono tabular-nums text-slate-700">
                  {validSelectedIds.length} dipilih
                </span>
                {permissions.canExportExcel && (
                  <button
                    type="button"
                    onClick={() =>
                      handleExportExcel(reports.filter((r) => validSelectedIds.includes(r.id)))
                    }
                    className="px-2.5 py-1.5 font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                  >
                    Ekspor Terpilih
                  </button>
                )}
                {confirmingBulkDelete ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleBulkDeleteConfirm()}
                      className="px-2.5 py-1.5 font-medium text-white bg-red-600 rounded hover:bg-red-700 whitespace-nowrap cursor-pointer"
                    >
                      Ya, Hapus
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmingBulkDelete(false)}
                      className="px-2.5 py-1.5 font-medium text-slate-600 bg-slate-100 rounded hover:bg-slate-200 whitespace-nowrap cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmingBulkDelete(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 whitespace-nowrap cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Data Grid */}
        {isLoading ? (
          <div className="divide-y divide-slate-100">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="px-4 h-11 flex items-center gap-4 animate-pulse">
                <div className="w-8 h-3.5 bg-slate-200 rounded" />
                <div className="w-24 h-3.5 bg-slate-200 rounded" />
                <div className="w-16 h-3.5 bg-slate-100 rounded" />
                <div className="flex-1 h-3.5 bg-slate-200 rounded max-w-xs" />
                <div className="w-20 h-3.5 bg-slate-200 rounded" />
              </div>
            ))}
          </div>
        ) : reports.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <Waves className="w-7 h-7 text-slate-300 mx-auto mb-3" />
            <h3 className="font-display text-base font-semibold text-slate-900 mb-1.5">
              Belum ada baris pada Tabel Laporan
            </h3>
            <p className="text-sm text-slate-500 max-w-md mx-auto mb-6">
              Isi baris pertama untuk mulai mencatat Tinggi Muka Air dan Tinggi Limpasan/Loberan di setiap titik pantau.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              {permissions.canCreateReports && (
                <button
                  type="button"
                  onClick={onNewReport}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Isi Laporan Pertama
                </button>
              )}
              {isAdmin && (
                <button
                  type="button"
                  disabled={isSeeding}
                  onClick={async () => {
                    setIsSeeding(true);
                    try {
                      await onSeedSamples();
                    } finally {
                      setIsSeeding(false);
                    }
                  }}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
                >
                  {isSeeding ? 'Memuat...' : 'Muat Contoh Data'}
                </button>
              )}
            </div>
          </div>
        ) : filteredReports.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <h3 className="font-display text-sm font-semibold text-slate-900 mb-1">
              Tidak ada laporan yang cocok
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Ubah kata kunci pencarian atau pilih filter titik pantau lainnya.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setLocationFilter('all');
                setStartDate('');
                setEndDate('');
                setOverflowFilter('all');
              }}
              className="px-3.5 py-1.5 text-xs font-medium text-blue-700 border border-blue-200 bg-blue-50 rounded-md hover:bg-blue-100 cursor-pointer"
            >
              Atur Ulang Filter
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            {/* Exact 8 columns mirroring TABEL_LAPORAN_c69b3ed4.pdf */}
            <table className="print-report-table w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                  {permissions.canEditReports && (
                    <th className="no-print w-10 px-3 py-3 text-center">
                      <input
                        type="checkbox"
                        aria-label="Pilih semua laporan yang dapat diubah"
                        disabled={editableFilteredReports.length === 0}
                        checked={allSelected}
                        onChange={() =>
                          setSelectedIds(
                            allSelected ? [] : editableFilteredReports.map((r) => r.id),
                          )
                        }
                        className="rounded border-slate-300 text-blue-700 focus:ring-blue-700 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      />
                    </th>
                  )}
                  <th className="px-3 py-3 text-center whitespace-nowrap w-12">NO</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('tanggal')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                    >
                      TANGGAL {renderSortIcon('tanggal')}
                    </button>
                  </th>
                  <th className="px-3.5 py-3 whitespace-nowrap">HARI</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">PUKUL</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('titikPantau')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                    >
                      TITIK PANTAU {renderSortIcon('titikPantau')}
                    </button>
                  </th>
                  <th className="px-3.5 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('tinggiMukaAir')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                    >
                      TINGGI MUKA AIR {renderSortIcon('tinggiMukaAir')}
                    </button>
                  </th>
                  <th className="px-3.5 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('tinggiLimpasan')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                    >
                      TINGGI LIMPASAN/LOBERAN {renderSortIcon('tinggiLimpasan')}
                    </button>
                  </th>
                  <th className="px-3.5 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('waktuRetensiMenit')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                    >
                      WAKTU RETENSI GENANGAN {renderSortIcon('waktuRetensiMenit')}
                    </button>
                  </th>
                  <th className="px-3.5 py-3 whitespace-nowrap">DOKUMENTASI</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">KETERANGAN</th>
                  {!isPetugasView && (
                    <th className="no-print px-3.5 py-3 whitespace-nowrap">PENGISI</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredReports.map((report, index) => {
                  const rowEditable = canModifyReport(report);
                  const selected = rowEditable && validSelectedIds.includes(report.id);
                  const hasSafeUrl = isSafeHttpUrl(report.dokumentasiUrl);
                  const thumbs = getReportThumbs(report);
                  const displayImgs =
                    thumbs.length > 0
                      ? thumbs
                      : hasSafeUrl && isDirectImageUrl(report.dokumentasiUrl)
                        ? [report.dokumentasiUrl]
                        : [];
                  const hasDoc = displayImgs.length > 0 || hasSafeUrl || report.dokumentasiKeterangan.trim().length > 0;
                  return (
                    <tr
                      key={report.id}
                      className={`h-11 transition-colors ${
                        selected ? 'bg-blue-50/40' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      {permissions.canEditReports && (
                        <td className="no-print px-3 py-2 text-center">
                          {rowEditable ? (
                            <input
                              type="checkbox"
                              aria-label={`Pilih baris ${index + 1}`}
                              checked={selected}
                              onChange={() =>
                                setSelectedIds((prev) =>
                                  prev.includes(report.id)
                                    ? prev.filter((id) => id !== report.id)
                                    : [...prev, report.id],
                                )
                              }
                              className="rounded border-slate-300 text-blue-700 focus:ring-blue-700 cursor-pointer"
                            />
                          ) : (
                            <span
                              title="Di luar titik pantau akses Anda"
                              className="inline-flex items-center justify-center text-slate-300"
                            >
                              <Lock className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </td>
                      )}
                      <td className="px-3 py-2 text-center font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                        {index + 1}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                        {formatNumericDate(report.tanggal)}
                      </td>
                      <td className="px-3.5 py-2 text-slate-700 whitespace-nowrap">
                        {report.hari}
                      </td>
                      <td className="px-3.5 py-2 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                        {report.pukul}
                      </td>
                      <td className="px-3.5 py-2 font-medium text-slate-900 max-w-[240px]">
                        {rowEditable ? (
                          <button
                            type="button"
                            onClick={() => onSelectReport(report)}
                            className="text-left hover:text-blue-700 hover:underline truncate block w-full cursor-pointer"
                          >
                            {report.titikPantau}
                          </button>
                        ) : (
                          <span
                            title={
                              permissions.canEditReports
                                ? 'Hanya dapat diubah oleh Admin atau UPT yang ditugaskan di titik pantau ini'
                                : undefined
                            }
                            className="truncate block"
                          >
                            {report.titikPantau}
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-2 text-right font-mono text-xs tabular-nums font-medium text-slate-900 whitespace-nowrap">
                        {formatMeasurement(report.tinggiMukaAir, report.satuan ?? MeasurementUnit.CM)}
                      </td>
                      <td
                        className={`px-3.5 py-2 text-right font-mono text-xs tabular-nums whitespace-nowrap ${
                          report.tinggiLimpasan > 0
                            ? 'text-amber-700 font-semibold'
                            : 'text-slate-500'
                        }`}
                      >
                        {formatMeasurement(report.tinggiLimpasan, report.satuan ?? MeasurementUnit.CM)}
                      </td>
                      <td
                        className={`px-3.5 py-2 text-right font-mono text-xs tabular-nums whitespace-nowrap ${
                          (report.waktuRetensiMenit ?? 0) > 0
                            ? 'text-[#0b3d7a] font-medium'
                            : 'text-slate-500'
                        }`}
                      >
                        {formatRetentionMinutes(report.waktuRetensiMenit)}
                      </td>
                      <td className="px-3.5 py-2 text-center">
                        {!hasDoc ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onViewDocumentation(report)}
                            title={report.dokumentasiKeterangan || 'Lihat dokumentasi'}
                            aria-label={report.dokumentasiKeterangan || 'Lihat dokumentasi'}
                            className="no-print inline-flex items-center justify-center gap-1 text-blue-700 hover:opacity-85 transition-opacity cursor-pointer"
                          >
                            {displayImgs.length > 0 ? (
                              displayImgs.map((src, i) => (
                                <img
                                  key={`${i}-${src.slice(0, 20)}`}
                                  src={src}
                                  alt={`Foto Dokumentasi ${i + 1}`}
                                  referrerPolicy="no-referrer"
                                  className={`${
                                    displayImgs.length === 1 ? 'w-16 h-11' : 'w-11 h-9'
                                  } object-cover rounded border border-slate-200 shrink-0`}
                                />
                              ))
                            ) : (
                              <span className="w-9 h-9 inline-flex items-center justify-center rounded border border-slate-200 bg-slate-50 text-blue-700 hover:bg-blue-50">
                                <Camera className="w-4 h-4" />
                              </span>
                            )}
                          </button>
                        )}
                        <div className="print-only flex items-center justify-center gap-1">
                          {displayImgs.map((src, i) => (
                            <img
                              key={`p-${i}-${src.slice(0, 20)}`}
                              src={src}
                              alt={`Foto Dokumentasi ${i + 1}`}
                              referrerPolicy="no-referrer"
                              className={`${
                                displayImgs.length === 1 ? 'w-24 h-16' : 'w-14 h-11'
                              } object-cover border border-slate-300`}
                            />
                          ))}
                        </div>
                      </td>
                      <td className="px-3.5 py-2 text-xs text-slate-700 min-w-[160px] max-w-[260px]">
                        {(report.dokumentasiKeterangan || '').trim() || (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      {!isPetugasView && (
                        <td className="no-print px-3.5 py-2 text-xs text-slate-500 whitespace-nowrap">
                          {report.createdByLabel}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {filteredReports.length > 0 && (
          <div className="no-print px-4 py-3 border-t border-slate-200 bg-slate-50/50 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              Menampilkan <span className="font-mono tabular-nums text-slate-700">{filteredReports.length}</span> dari{' '}
              <span className="font-mono tabular-nums text-slate-700">{reports.length}</span> baris laporan
            </span>
            <span>
              {isAdmin
                ? 'Klik nama Titik Pantau untuk mengubah atau menghapus baris'
                : permissions.canEditReports
                  ? assignedStationsCount > 0
                    ? `Akses UPT: Anda hanya dapat mengubah/menghapus data pada ${assignedStationsCount} titik pantau yang ditetapkan Admin`
                    : 'Akses UPT: Belum ada titik pantau yang ditetapkan Admin untuk diubah'
                  : !permissions.canCreateReports
                    ? 'Akses Pimpinan: Mode lihat, cetak & ekspor laporan'
                    : 'Akses Petugas: Anda hanya dapat mengisi laporan baru'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
