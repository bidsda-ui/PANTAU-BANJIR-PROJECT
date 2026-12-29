import { useMemo, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  Calendar,
  Image as ImageIcon,
  Lock,
  Plus,
  RotateCcw,
  Trash2,
  Waves,
} from 'lucide-react';
import {
  MeasurementUnit,
  type MonitoringReport,
  type ReportDraftInput,
  type RolePermissions,
} from '../types';
import {
  type FloodStatusLevel,
  formatMeasurement,
  formatNumericDate,
  formatRetentionMinutes,
  formatShortIndoDate,
  getFloodStatus,
  getHariFromIsoDate,
  getReportThumbs,
  getTodayIsoDate,
  isDirectImageUrl,
  isSafeHttpUrl,
  normalizeToCm,
} from '../lib/validation';
import { LiveClockWeatherPanel } from './LiveClockWeatherPanel';
import { ProbolinggoTidePanel } from './ProbolinggoTidePanel';

interface WaterDashboardProps {
  reports: MonitoringReport[];
  stationPins?: { name: string }[];
  assignedStation?: string;
  assignedStations?: string[];
  isLoading: boolean;
  permissions: RolePermissions;
  isAdmin: boolean;
  isPetugasView: boolean;
  canModifyReport?: (report: MonitoringReport) => boolean;
  slotLabel: string;
  gdriveFolderUrl: string;
  onOpenGdriveSettings: () => void;
  onCreateReport: (input: ReportDraftInput) => Promise<void>;
  onDeleteReport: (reportId: string) => Promise<void>;
  onViewDocumentation: (report: MonitoringReport) => void;
  onQuickLogLocation: (titikPantau: string) => void;
  onSeedSamples: () => Promise<void>;
  onGoToTable: () => void;
}

type TimeRange = 'today' | '7d' | '30d' | 'all' | 'custom';
type StatusFilter = 'all' | FloodStatusLevel;
type ChartView = 'trend' | 'stations' | 'daily';

export const OFFICIAL_TITLE =
  'PANTAU BANJIR DINAS SUMBER DAYA AIR, BINA MARGA DAN BINA KONSTRUKSI KABUPATEN PASURUAN';

const PU_COLORS = {
  navy: '#0b3d7a',
  blue: '#1254a1',
  sky: '#2b7ac7',
  gold: '#d99b06',
  normal: '#0f766e',
  waspada: '#1254a1',
  siaga: '#d97706',
  awas: '#dc2626',
};

function formatInUnit(cmValue: number, unit: MeasurementUnit): string {
  const converted = unit === MeasurementUnit.M ? cmValue / 100 : cmValue;
  const formatted = new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: unit === MeasurementUnit.M ? 2 : converted % 1 === 0 ? 0 : 1,
  }).format(converted);
  return `${formatted} ${unit}`;
}

function toUnitNumber(cmValue: number, unit: MeasurementUnit): number {
  const val = unit === MeasurementUnit.M ? cmValue / 100 : cmValue;
  return Number(val.toFixed(2));
}

function getCutoffIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function PuEmblem({ className = 'w-11 h-11' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`${className} rounded-md bg-[#facc15] border border-[#eab308] flex items-center justify-center shrink-0`}
    >
      <svg viewBox="0 0 36 36" className="w-7 h-7" fill="none">
        <path d="M5 10L18 4L31 10V15H5V10Z" fill="#0b3d7a" />
        <rect x="8" y="16" width="4" height="5" rx="0.8" fill="#0b3d7a" />
        <rect x="16" y="16" width="4" height="5" rx="0.8" fill="#0b3d7a" />
        <rect x="24" y="16" width="4" height="5" rx="0.8" fill="#0b3d7a" />
        <path
          d="M4 25C7 22.5 10 22.5 13 25C16 27.5 20 27.5 23 25C26 22.5 29 22.5 32 25"
          stroke="#0b3d7a"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M4 30C7 27.8 10 27.8 13 30C16 32.2 20 32.2 23 30C26 27.8 29 27.8 32 30"
          stroke="#1254a1"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

export function WaterDashboard({
  reports,
  isLoading,
  permissions,
  isAdmin,
  isPetugasView,
  canModifyReport,
  slotLabel,
  onDeleteReport,
  onViewDocumentation,
  onQuickLogLocation,
  onSeedSamples,
  onGoToTable,
}: WaterDashboardProps) {
  const [timeRange, setTimeRange] = useState<TimeRange>('all');
  const [customStartDate, setCustomStartDate] = useState<string>(() => getCutoffIso(14));
  const [customEndDate, setCustomEndDate] = useState<string>(() => getTodayIsoDate());
  const [selectedLocation, setSelectedLocation] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [displayUnit, setDisplayUnit] = useState<MeasurementUnit>(MeasurementUnit.CM);
  const [chartView, setChartView] = useState<ChartView>('trend');
  const [isSeeding, setIsSeeding] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filterLocations = useMemo(() => {
    const set = new Set<string>();
    reports.forEach((r) => {
      if (r.titikPantau.trim()) set.add(r.titikPantau.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [reports]);

  const timeFiltered = useMemo(() => {
    if (timeRange === 'all') return reports;
    if (timeRange === 'today') {
      const today = getTodayIsoDate();
      return reports.filter((r) => r.tanggal === today);
    }
    if (timeRange === 'custom') {
      const rawA = customStartDate || getCutoffIso(14);
      const rawB = customEndDate || getTodayIsoDate();
      const [lo, hi] = rawA <= rawB ? [rawA, rawB] : [rawB, rawA];
      return reports.filter((r) => r.tanggal >= lo && r.tanggal <= hi);
    }
    const cutoff = getCutoffIso(timeRange === '7d' ? 7 : 30);
    return reports.filter((r) => r.tanggal >= cutoff);
  }, [reports, timeRange, customStartDate, customEndDate]);

  const scopedReports = useMemo(() => {
    return timeFiltered.filter((r) => {
      if (selectedLocation !== 'all' && r.titikPantau !== selectedLocation) return false;
      if (statusFilter !== 'all') {
        const st = getFloodStatus(
          normalizeToCm(r.tinggiMukaAir, r.satuan),
          normalizeToCm(r.tinggiLimpasan, r.satuan),
        );
        if (st.level !== statusFilter) return false;
      }
      return true;
    });
  }, [timeFiltered, selectedLocation, statusFilter]);

  const metrics = useMemo(() => {
    if (scopedReports.length === 0) {
      return {
        total: 0,
        activeLocations: 0,
        avgTmaCm: 0,
        maxTmaCm: 0,
        maxTmaLocation: '—',
        maxTmaDate: '',
        overflowCount: 0,
        maxOverflowCm: 0,
      };
    }

    let sumTmaCm = 0;
    let maxTmaCm = -1;
    let maxTmaLocation = '';
    let maxTmaDate = '';
    let overflowCount = 0;
    let maxOverflowCm = 0;
    const locSet = new Set<string>();

    for (const r of scopedReports) {
      locSet.add(r.titikPantau);
      const tmaCm = normalizeToCm(r.tinggiMukaAir, r.satuan);
      const limpCm = normalizeToCm(r.tinggiLimpasan, r.satuan);
      sumTmaCm += tmaCm;

      if (tmaCm > maxTmaCm) {
        maxTmaCm = tmaCm;
        maxTmaLocation = r.titikPantau;
        maxTmaDate = r.tanggal;
      }
      if (limpCm > 0) {
        overflowCount += 1;
        if (limpCm > maxOverflowCm) maxOverflowCm = limpCm;
      }
    }

    return {
      total: scopedReports.length,
      activeLocations: locSet.size,
      avgTmaCm: sumTmaCm / scopedReports.length,
      maxTmaCm: Math.max(0, maxTmaCm),
      maxTmaLocation,
      maxTmaDate,
      overflowCount,
      maxOverflowCm,
    };
  }, [scopedReports]);

  const statusCountsForDonut = useMemo(() => {
    const base =
      selectedLocation === 'all'
        ? timeFiltered
        : timeFiltered.filter((r) => r.titikPantau === selectedLocation);
    let normal = 0;
    let waspada = 0;
    let siaga = 0;
    let awas = 0;
    for (const r of base) {
      const st = getFloodStatus(
        normalizeToCm(r.tinggiMukaAir, r.satuan),
        normalizeToCm(r.tinggiLimpasan, r.satuan),
      );
      if (st.level === 'awas') awas += 1;
      else if (st.level === 'siaga') siaga += 1;
      else if (st.level === 'waspada') waspada += 1;
      else normal += 1;
    }
    return { total: base.length, normal, waspada, siaga, awas };
  }, [timeFiltered, selectedLocation]);

  const trendData = useMemo(() => {
    const ordered = [...scopedReports].sort((a, b) => {
      const cmp = a.tanggal.localeCompare(b.tanggal);
      return cmp !== 0 ? cmp : a.pukul.localeCompare(b.pukul);
    });
    return ordered.map((r) => {
      const tmaCm = normalizeToCm(r.tinggiMukaAir, r.satuan);
      const limpCm = normalizeToCm(r.tinggiLimpasan, r.satuan);
      const [, m, d] = r.tanggal.split('-');
      return {
        label: `${d}/${m} ${r.pukul}`,
        tanggalFormatted: formatNumericDate(r.tanggal),
        hari: r.hari,
        pukul: r.pukul,
        titikPantau: r.titikPantau,
        pengisi: r.createdByLabel,
        tma: toUnitNumber(tmaCm, displayUnit),
        limpasan: toUnitNumber(limpCm, displayUnit),
        statusLabel: getFloodStatus(tmaCm, limpCm).label,
      };
    });
  }, [scopedReports, displayUnit]);

  const stationSummaries = useMemo(() => {
    const grouped = new Map<string, MonitoringReport[]>();
    for (const r of timeFiltered) {
      const key = r.titikPantau.trim();
      if (!key) continue;
      const list = grouped.get(key) ?? [];
      list.push(r);
      grouped.set(key, list);
    }

    return Array.from(grouped.entries())
      .map(([titikPantau, list]) => {
        const sorted = [...list].sort((a, b) => {
          const cmp = b.tanggal.localeCompare(a.tanggal);
          return cmp !== 0 ? cmp : b.pukul.localeCompare(a.pukul);
        });
        const latest = sorted[0];
        let sum = 0;
        let peakTmaCm = 0;
        for (const r of list) {
          const t = normalizeToCm(r.tinggiMukaAir, r.satuan);
          sum += t;
          if (t > peakTmaCm) peakTmaCm = t;
        }
        const latestTmaCm = normalizeToCm(latest.tinggiMukaAir, latest.satuan);
        const latestLimpCm = normalizeToCm(latest.tinggiLimpasan, latest.satuan);
        return {
          titikPantau,
          shortName: titikPantau.length > 22 ? `${titikPantau.slice(0, 20)}…` : titikPantau,
          count: list.length,
          latestDate: latest.tanggal,
          latestTime: latest.pukul,
          latestTmaCm,
          latestLimpCm,
          status: getFloodStatus(latestTmaCm, latestLimpCm),
          avgTma: toUnitNumber(sum / list.length, displayUnit),
          peakTma: toUnitNumber(peakTmaCm, displayUnit),
          peakTmaCm,
        };
      })
      .sort((a, b) => b.latestTmaCm - a.latestTmaCm);
  }, [timeFiltered, displayUnit]);

  const dailySummaryData = useMemo(() => {
    const byDate = new Map<string, { normal: number; limpasan: number }>();
    for (const r of scopedReports) {
      const existing = byDate.get(r.tanggal) ?? { normal: 0, limpasan: 0 };
      if (r.tinggiLimpasan > 0) existing.limpasan += 1;
      else existing.normal += 1;
      byDate.set(r.tanggal, existing);
    }
    return Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([tanggal, counts]) => {
        const [, m, d] = tanggal.split('-');
        return {
          label: `${d}/${m}`,
          tanggalFormatted: formatNumericDate(tanggal),
          hari: getHariFromIsoDate(tanggal),
          normal: counts.normal,
          limpasan: counts.limpasan,
        };
      });
  }, [scopedReports]);

  // Dedicated flood event series (Waspada / Siaga / Awas) across the active time range
  const floodEventSeries = useMemo(() => {
    interface Bucket {
      waspada: number;
      siaga: number;
      awas: number;
      totalReports: number;
      maxLimpasanCm: number;
    }
    const byDate = new Map<string, Bucket>();
    for (const r of scopedReports) {
      const tmaCm = normalizeToCm(r.tinggiMukaAir, r.satuan);
      const limpCm = normalizeToCm(r.tinggiLimpasan, r.satuan);
      const st = getFloodStatus(tmaCm, limpCm);
      const cur = byDate.get(r.tanggal) ?? {
        waspada: 0,
        siaga: 0,
        awas: 0,
        totalReports: 0,
        maxLimpasanCm: 0,
      };
      cur.totalReports += 1;
      if (limpCm > cur.maxLimpasanCm) cur.maxLimpasanCm = limpCm;
      if (st.level === 'awas') cur.awas += 1;
      else if (st.level === 'siaga') cur.siaga += 1;
      else if (st.level === 'waspada') cur.waspada += 1;
      byDate.set(r.tanggal, cur);
    }

    const toIso = (dt: Date) => {
      const y = dt.getFullYear();
      const m = String(dt.getMonth() + 1).padStart(2, '0');
      const d = String(dt.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    };

    // Determine ordered date list (fill empty days up to 45 days for continuous time-range chart)
    const dateKeys: string[] = [];
    let rangeStart = '';
    let rangeEnd = '';

    if (timeRange === 'today') {
      rangeStart = getTodayIsoDate();
      rangeEnd = rangeStart;
    } else if (timeRange === '7d') {
      rangeStart = getCutoffIso(6);
      rangeEnd = getTodayIsoDate();
    } else if (timeRange === '30d') {
      rangeStart = getCutoffIso(29);
      rangeEnd = getTodayIsoDate();
    } else if (timeRange === 'custom') {
      const rawA = customStartDate || getCutoffIso(14);
      const rawB = customEndDate || getTodayIsoDate();
      [rangeStart, rangeEnd] = rawA <= rawB ? [rawA, rawB] : [rawB, rawA];
    } else if (byDate.size > 0) {
      const sorted = Array.from(byDate.keys()).sort();
      rangeStart = sorted[0];
      rangeEnd = sorted[sorted.length - 1];
    } else {
      rangeStart = getCutoffIso(6);
      rangeEnd = getTodayIsoDate();
    }

    const [sy, sm, sd] = rangeStart.split('-').map(Number);
    const [ey, em, ed] = rangeEnd.split('-').map(Number);
    const startObj = new Date(sy, (sm || 1) - 1, sd || 1);
    const endObj = new Date(ey, (em || 1) - 1, ed || 1);
    const diffDays = Math.round((endObj.getTime() - startObj.getTime()) / 86_400_000);

    if (Number.isFinite(diffDays) && diffDays >= 0 && diffDays <= 45) {
      const cursor = new Date(startObj);
      for (let i = 0; i <= diffDays; i += 1) {
        dateKeys.push(toIso(cursor));
        cursor.setDate(cursor.getDate() + 1);
      }
    } else {
      dateKeys.push(...Array.from(byDate.keys()).sort());
    }

    let totalIncidents = 0;
    let totalWaspada = 0;
    let totalSiaga = 0;
    let totalAwas = 0;

    const points = dateKeys.map((tanggal) => {
      const b = byDate.get(tanggal) ?? {
        waspada: 0,
        siaga: 0,
        awas: 0,
        totalReports: 0,
        maxLimpasanCm: 0,
      };
      totalWaspada += b.waspada;
      totalSiaga += b.siaga;
      totalAwas += b.awas;
      totalIncidents += b.waspada + b.siaga + b.awas;
      const [, m, d] = tanggal.split('-');
      return {
        tanggal,
        label: `${d}/${m}`,
        tanggalFormatted: formatNumericDate(tanggal),
        hari: getHariFromIsoDate(tanggal),
        waspada: b.waspada,
        siaga: b.siaga,
        awas: b.awas,
        totalKejadian: b.waspada + b.siaga + b.awas,
        totalReports: b.totalReports,
        maxLimpasan: toUnitNumber(b.maxLimpasanCm, displayUnit),
      };
    });

    const rangeLabel =
      rangeStart === rangeEnd
        ? formatNumericDate(rangeStart)
        : `${formatNumericDate(rangeStart)} – ${formatNumericDate(rangeEnd)}`;

    return {
      points,
      totalIncidents,
      totalWaspada,
      totalSiaga,
      totalAwas,
      rangeLabel,
    };
  }, [scopedReports, timeRange, customStartDate, customEndDate, displayUnit]);

  const globalPeakCm = useMemo(() => {
    let peak = 0;
    for (const s of stationSummaries) {
      if (s.peakTmaCm > peak) peak = s.peakTmaCm;
    }
    return peak || 1;
  }, [stationSummaries]);

  const pieData = useMemo(
    () =>
      [
        { id: 'normal' as StatusFilter, name: 'Normal', value: statusCountsForDonut.normal, color: PU_COLORS.normal },
        { id: 'waspada' as StatusFilter, name: 'Waspada', value: statusCountsForDonut.waspada, color: PU_COLORS.waspada },
        { id: 'siaga' as StatusFilter, name: 'Siaga', value: statusCountsForDonut.siaga, color: PU_COLORS.siaga },
        { id: 'awas' as StatusFilter, name: 'Awas', value: statusCountsForDonut.awas, color: PU_COLORS.awas },
      ].filter((d) => d.value > 0),
    [statusCountsForDonut],
  );

  const avgLineValue = toUnitNumber(metrics.avgTmaCm, displayUnit);
  const hasActiveFilter =
    selectedLocation !== 'all' || timeRange !== 'all' || statusFilter !== 'all';

  const heroBanner = (
    <div className="bg-[#0b3d7a] border border-[#082d5a] rounded-lg overflow-hidden">
      <div className="h-1 bg-[#eab308]" aria-hidden="true" />
      <div className="relative px-5 sm:px-6 py-5 overflow-hidden">
        <svg
          aria-hidden="true"
          viewBox="0 0 1200 180"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          <path
            d="M0,130 C240,78 460,162 720,108 C940,62 1080,140 1200,98 L1200,180 L0,180 Z"
            fill="#1254a1"
            opacity="0.45"
          />
          <path
            d="M0,152 C280,112 520,174 790,132 C990,98 1110,156 1200,126 L1200,180 L0,180 Z"
            fill="#1d6bc2"
            opacity="0.32"
          />
        </svg>

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <PuEmblem className="w-11 h-11 mt-0.5 hidden sm:flex" />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold tracking-wider text-[#facc15] uppercase mb-1">
                {isPetugasView || !permissions.canCreateReports
                  ? `SISTEM PEMANTAUAN BANJIR · ${slotLabel}`
                  : 'SISTEM PEMANTAUAN BANJIR'}
              </p>
              <h1 className="font-display text-lg sm:text-xl lg:text-[21px] font-bold text-white tracking-tight leading-snug">
                {OFFICIAL_TITLE}
              </h1>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  // Main cohesive Live Clock, Weather (Today & Tomorrow), and Rekapitulasi Card
  const entryAndRecapCard = (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <LiveClockWeatherPanel />

      {/* Divider + Rekapitulasi Pemantauan Lapangan Table */}
      <div className="border-t border-slate-200 px-5 sm:px-6 py-4 bg-[#fafcfe]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3.5">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Rekapitulasi Pemantauan Lapangan ({scopedReports.length} data)
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter titik pantau rekapitulasi"
              value={selectedLocation}
              onChange={(e) => setSelectedLocation(e.target.value)}
              className="h-9 px-3 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md focus:border-[#1254a1]"
            >
              <option value="all">Semua Titik Pantau</option>
              {filterLocations.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  setSelectedLocation('all');
                  setTimeRange('all');
                  setStatusFilter('all');
                }}
                className="inline-flex items-center gap-1 h-9 px-2.5 text-xs font-medium text-[#0b3d7a] bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {scopedReports.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <p className="text-sm text-slate-500 mb-3">
                {reports.length === 0
                  ? 'Belum ada laporan pantau banjir tersimpan.'
                  : 'Tidak ada data sesuai filter titik pantau / status saat ini.'}
              </p>
              {reports.length === 0 && isAdmin && (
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
                  className="px-4 py-1.5 text-xs font-semibold text-[#0b3d7a] bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 disabled:opacity-60 cursor-pointer"
                >
                  {isSeeding ? 'Memuat...' : 'Muat Contoh Data Pasuruan'}
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[360px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <tr>
                    <th className="px-3.5 py-2.5 whitespace-nowrap">TANGGAL</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">PUKUL</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">TITIK PANTAU</th>
                    <th className="px-3 py-2.5 text-right whitespace-nowrap">TMA</th>
                    <th className="px-3 py-2.5 text-right whitespace-nowrap">LIMPASAN</th>
                    <th className="px-3 py-2.5 text-right whitespace-nowrap">RETENSI</th>
                    <th className="px-3 py-2.5 text-center whitespace-nowrap">STATUS</th>
                    <th className="px-3 py-2.5 text-center whitespace-nowrap">DOKUMENTASI</th>
                    {permissions.canEditReports && (
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">AKSI</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {scopedReports.slice(0, 20).map((r) => {
                    const st = getFloodStatus(
                      normalizeToCm(r.tinggiMukaAir, r.satuan),
                      normalizeToCm(r.tinggiLimpasan, r.satuan),
                    );
                    const hasSafeUrl = isSafeHttpUrl(r.dokumentasiUrl);
                    const thumbs = getReportThumbs(r);
                    const displayImgs =
                      thumbs.length > 0
                        ? thumbs
                        : hasSafeUrl && isDirectImageUrl(r.dokumentasiUrl)
                          ? [r.dokumentasiUrl]
                          : [];
                    const hasDoc =
                      displayImgs.length > 0 ||
                      hasSafeUrl ||
                      r.dokumentasiKeterangan.trim().length > 0;
                    return (
                      <tr key={r.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="px-3.5 py-3 whitespace-nowrap">
                          <div className="font-semibold text-slate-900 font-mono tabular-nums">
                            {formatShortIndoDate(r.tanggal)}
                          </div>
                          <div className="text-[11px] text-slate-500">{r.hari}</div>
                        </td>
                        <td className="px-3 py-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {r.pukul} WIB
                        </td>
                        <td className="px-3 py-3 font-semibold text-slate-900 min-w-[160px] max-w-[230px]">
                          {r.titikPantau}
                        </td>
                        <td className="px-3 py-3 font-mono tabular-nums text-right font-semibold text-[#0b3d7a] whitespace-nowrap">
                          {formatMeasurement(r.tinggiMukaAir, r.satuan)}
                        </td>
                        <td
                          className={`px-3 py-3 font-mono tabular-nums text-right whitespace-nowrap ${
                            r.tinggiLimpasan > 0 ? 'text-amber-700 font-semibold' : 'text-slate-600'
                          }`}
                        >
                          {formatMeasurement(r.tinggiLimpasan, r.satuan)}
                        </td>
                        <td
                          className={`px-3 py-3 font-mono tabular-nums text-right whitespace-nowrap ${
                            (r.waktuRetensiMenit ?? 0) > 0
                              ? 'text-[#0b3d7a] font-medium'
                              : 'text-slate-600'
                          }`}
                        >
                          {formatRetentionMinutes(r.waktuRetensiMenit)}
                        </td>
                        <td className="px-3 py-3 text-center whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 text-[11px] font-semibold rounded-full border ${st.badgeClass}`}
                          >
                            {st.label}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-center">
                          {hasDoc ? (
                            <button
                              type="button"
                              onClick={() => onViewDocumentation(r)}
                              title={r.dokumentasiKeterangan || 'Lihat dokumentasi'}
                              aria-label={r.dokumentasiKeterangan || 'Lihat dokumentasi'}
                              className="inline-flex items-center justify-center gap-1 hover:opacity-85 transition-opacity cursor-pointer"
                            >
                              {displayImgs.length > 0 ? (
                                displayImgs.map((src, i) => (
                                  <img
                                    key={`${i}-${src.slice(0, 20)}`}
                                    src={src}
                                    alt={`Foto Dokumentasi ${i + 1}`}
                                    referrerPolicy="no-referrer"
                                    className={`${
                                      displayImgs.length === 1 ? 'w-14 h-10' : 'w-9 h-8'
                                    } object-cover rounded border border-slate-200 shrink-0`}
                                  />
                                ))
                              ) : (
                                <span className="w-8 h-8 inline-flex items-center justify-center rounded border border-slate-200 bg-slate-50 text-[#1254a1] hover:bg-blue-50">
                                  <ImageIcon className="w-4 h-4" />
                                </span>
                              )}
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">—</span>
                          )}
                        </td>
                        {permissions.canEditReports && (
                          <td className="px-3 py-3 text-right whitespace-nowrap">
                            {!(canModifyReport ? canModifyReport(r) : permissions.canEditReports) ? (
                              <span
                                title="Di luar titik pantau akses Anda"
                                className="inline-flex items-center justify-center p-1.5 text-slate-300"
                              >
                                <Lock className="w-3.5 h-3.5" />
                              </span>
                            ) : confirmDeleteId === r.id ? (
                              <span className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await onDeleteReport(r.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="px-2 py-1 text-[11px] font-medium text-white bg-red-600 rounded hover:bg-red-700 cursor-pointer"
                                >
                                  Hapus
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-slate-100 rounded hover:bg-slate-200 cursor-pointer"
                                >
                                  Batal
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(r.id)}
                                aria-label={`Hapus laporan ${r.titikPantau}`}
                                className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  if (isLoading) {
    return (
      <div className="space-y-5">
        {heroBanner}
        <div className="h-72 bg-white border border-slate-200 rounded-lg animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-lg animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {heroBanner}

      {entryAndRecapCard}

      <ProbolinggoTidePanel />

      {/* Analytics Time Range Filter Bar + KPI + Grafik Kejadian Banjir */}
      <div className="bg-white border border-slate-200 rounded-lg px-5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex flex-wrap items-center gap-0.5 p-0.5 bg-slate-100 rounded-md">
            {[
              { id: 'today' as TimeRange, label: 'Hari Ini' },
              { id: '7d' as TimeRange, label: '7 Hari' },
              { id: '30d' as TimeRange, label: '30 Hari' },
              { id: 'all' as TimeRange, label: 'Semua' },
              { id: 'custom' as TimeRange, label: 'Rentang Tanggal' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTimeRange(t.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  timeRange === t.id
                    ? 'bg-[#0b3d7a] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {timeRange === 'custom' && (
            <div className="inline-flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
              <Calendar className="w-3.5 h-3.5 text-[#1254a1] shrink-0" />
              <input
                type="date"
                aria-label="Tanggal mulai rentang waktu"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="h-8 px-2 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:border-[#1254a1]"
              />
              <span className="text-slate-400">s/d</span>
              <input
                type="date"
                aria-label="Tanggal akhir rentang waktu"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="h-8 px-2 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:border-[#1254a1]"
              />
            </div>
          )}

          <select
            aria-label="Filter status aliran grafik"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md focus:border-[#1254a1]"
          >
            <option value="all">Semua Status</option>
            <option value="normal">Normal</option>
            <option value="waspada">Waspada</option>
            <option value="siaga">Siaga</option>
            <option value="awas">Awas</option>
          </select>
        </div>

        <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-md">
          {[MeasurementUnit.CM, MeasurementUnit.M].map((u) => (
            <button
              key={u}
              type="button"
              onClick={() => setDisplayUnit(u)}
              className={`px-2.5 py-1 text-xs font-mono font-medium rounded transition-colors cursor-pointer ${
                displayUnit === u
                  ? 'bg-white text-[#0b3d7a] shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {u}
            </button>
          ))}
        </div>
      </div>

      {/* Dedicated Flood Events Timeline Chart (Always visible on dashboard) */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#0b3d7a]">
              Grafik Kejadian Banjir
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Rentang waktu: <span className="font-mono text-slate-700">{floodEventSeries.rangeLabel}</span> · Menampilkan laporan berstatus Waspada, Siaga/Limpasan, dan Awas.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 text-slate-700">
              <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: PU_COLORS.waspada }} />
              Waspada <strong className="font-mono tabular-nums text-slate-900">{floodEventSeries.totalWaspada}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-700">
              <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: PU_COLORS.siaga }} />
              Siaga/Limpasan <strong className="font-mono tabular-nums text-slate-900">{floodEventSeries.totalSiaga}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-700">
              <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: PU_COLORS.awas }} />
              Awas <strong className="font-mono tabular-nums text-slate-900">{floodEventSeries.totalAwas}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-md bg-slate-100 text-[#0b3d7a] font-mono font-semibold tabular-nums">
              Total: {floodEventSeries.totalIncidents} kejadian
            </span>
          </div>
        </div>

        {floodEventSeries.points.length === 0 ? (
          <div className="h-[240px] flex items-center justify-center text-sm text-slate-500 bg-slate-50/70 border border-dashed border-slate-200 rounded-md">
            Tidak ada data kejadian banjir pada rentang tanggal ini.
          </div>
        ) : (
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={floodEventSeries.points} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#475569' }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                  minTickGap={16}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  width={42}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0].payload as (typeof floodEventSeries.points)[number];
                    return (
                      <div className="bg-white border border-slate-200 rounded-md shadow-sm px-3.5 py-2.5 text-xs space-y-1">
                        <div className="font-semibold text-[#0b3d7a]">
                          {row.hari}, {row.tanggalFormatted}
                        </div>
                        <div className="font-mono tabular-nums pt-1 border-t border-slate-100 space-y-0.5">
                          <div className="text-[#1254a1]">Waspada: {row.waspada} kejadian</div>
                          <div className="text-amber-700">Siaga/Limpasan: {row.siaga} kejadian</div>
                          <div className="text-red-700">Awas: {row.awas} kejadian</div>
                        </div>
                        <div className="text-[11px] text-slate-500 pt-0.5 border-t border-slate-100">
                          Total {row.totalKejadian} kejadian dari {row.totalReports} laporan
                          {row.maxLimpasan > 0 ? ` · Puncak limpasan ${row.maxLimpasan} ${displayUnit}` : ''}
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="waspada" stackId="kejadian" name="Waspada" fill={PU_COLORS.waspada} maxBarSize={36} />
                <Bar dataKey="siaga" stackId="kejadian" name="Siaga/Limpasan" fill={PU_COLORS.siaga} maxBarSize={36} />
                <Bar
                  dataKey="awas"
                  stackId="kejadian"
                  name="Awas"
                  fill={PU_COLORS.awas}
                  radius={[3, 3, 0, 0]}
                  maxBarSize={36}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {reports.length > 0 && (
        <>
          {/* 4-Column Hydrological KPI Strip */}
          <div className="bg-white border border-slate-200 rounded-lg grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
            <div className="px-5 py-4 border-r border-slate-200 lg:border-r-0">
              <div className="text-xs text-slate-500 mb-1">Total Laporan</div>
              <div className="font-mono text-2xl font-semibold text-[#0b3d7a] tabular-nums">
                {metrics.total}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {metrics.activeLocations} pos pantau aktif
              </div>
            </div>

            <div className="px-5 py-4">
              <div className="text-xs text-slate-500 mb-1">TMA Rata-Rata</div>
              <div className="font-mono text-2xl font-semibold text-[#1254a1] tabular-nums">
                {metrics.total > 0 ? formatInUnit(metrics.avgTmaCm, displayUnit) : '—'}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Tinggi muka air terhitung
              </div>
            </div>

            <div className="px-5 py-4 border-r border-slate-200 lg:border-r-0">
              <div className="text-xs text-slate-500 mb-1">TMA Tertinggi</div>
              <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {metrics.total > 0 ? formatInUnit(metrics.maxTmaCm, displayUnit) : '—'}
              </div>
              <div className="text-[11px] text-slate-500 mt-1 truncate">
                {metrics.total > 0
                  ? `${metrics.maxTmaLocation} · ${formatNumericDate(metrics.maxTmaDate)}`
                  : 'Belum ada data'}
              </div>
            </div>

            <div className="px-5 py-4">
              <div className="text-xs text-slate-500 mb-1">Kejadian Limpasan</div>
              <div
                className={`font-mono text-2xl font-semibold tabular-nums ${
                  metrics.overflowCount > 0 ? 'text-amber-700' : 'text-teal-700'
                }`}
              >
                {metrics.overflowCount}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {metrics.overflowCount > 0
                  ? `Puncak ${formatInUnit(metrics.maxOverflowCm, displayUnit)}`
                  : 'Seluruh aliran normal'}
              </div>
            </div>
          </div>

          {/* Primary Interactive Chart Panel */}
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  {chartView === 'trend'
                    ? 'Tren Tinggi Muka Air & Limpasan/Loberan'
                    : chartView === 'stations'
                      ? 'Perbandingan Tinggi Muka Air per Titik Pantau'
                      : 'Rekapitulasi Laporan Harian'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {chartView === 'trend'
                    ? `Satuan dalam ${displayUnit} · Garis putus-putus menandakan rata-rata (${avgLineValue} ${displayUnit}).`
                    : chartView === 'stations'
                      ? 'Klik salah satu batang lokasi untuk memfilter seluruh dashboard ke pos tersebut.'
                      : 'Jumlah laporan normal dibandingkan kejadian limpasan per tanggal.'}
                </p>
              </div>

              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md">
                {[
                  { id: 'trend' as ChartView, label: 'Tren Waktu' },
                  { id: 'stations' as ChartView, label: 'Per Titik Pantau' },
                  { id: 'daily' as ChartView, label: 'Rekap Harian' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setChartView(tab.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                      chartView === tab.id
                        ? 'bg-[#0b3d7a] text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {scopedReports.length === 0 ? (
              <div className="h-[260px] flex items-center justify-center text-sm text-slate-500">
                Tidak ada data sesuai filter saat ini.
              </div>
            ) : chartView === 'trend' ? (
              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={trendData} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                    <defs>
                      <linearGradient id="puTmaGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={PU_COLORS.blue} stopOpacity={0.3} />
                        <stop offset="100%" stopColor={PU_COLORS.blue} stopOpacity={0.03} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={{ stroke: '#cbd5e1' }}
                      tickLine={false}
                      minTickGap={24}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                      unit={` ${displayUnit}`}
                      width={60}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const row = payload[0].payload as (typeof trendData)[number];
                        return (
                          <div className="bg-white border border-slate-200 rounded-md shadow-sm px-3.5 py-2.5 text-xs space-y-1">
                            <div className="font-semibold text-[#0b3d7a]">{row.titikPantau}</div>
                            <div className="font-mono text-slate-500">
                              {row.hari}, {row.tanggalFormatted} · {row.pukul} WIB
                            </div>
                            <div className="pt-1 border-t border-slate-100 space-y-0.5 font-mono tabular-nums">
                              <div className="text-[#1254a1] font-medium">
                                TMA: {row.tma} {displayUnit}
                              </div>
                              <div className={row.limpasan > 0 ? 'text-amber-700 font-medium' : 'text-slate-600'}>
                                Limpasan: {row.limpasan} {displayUnit}
                              </div>
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {row.statusLabel} · Pengisi: {row.pengisi}
                            </div>
                          </div>
                        );
                      }}
                    />
                    <ReferenceLine
                      y={avgLineValue}
                      stroke={PU_COLORS.normal}
                      strokeDasharray="4 4"
                      strokeWidth={1.5}
                    />
                    <Bar
                      dataKey="limpasan"
                      name="Limpasan/Loberan"
                      fill={PU_COLORS.gold}
                      radius={[3, 3, 0, 0]}
                      barSize={18}
                    />
                    <Area
                      type="monotone"
                      dataKey="tma"
                      name="Tinggi Muka Air"
                      stroke={PU_COLORS.navy}
                      strokeWidth={2.4}
                      fill="url(#puTmaGradient)"
                      activeDot={{ r: 5, fill: PU_COLORS.navy, stroke: '#facc15', strokeWidth: 2 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            ) : chartView === 'stations' ? (
              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stationSummaries} margin={{ top: 10, right: 16, left: 0, bottom: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="shortName"
                      tick={{ fontSize: 11, fill: '#475569' }}
                      axisLine={{ stroke: '#cbd5e1' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                      unit={` ${displayUnit}`}
                      width={60}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const row = payload[0].payload as (typeof stationSummaries)[number];
                        return (
                          <div className="bg-white border border-slate-200 rounded-md shadow-sm px-3.5 py-2.5 text-xs space-y-1">
                            <div className="font-semibold text-[#0b3d7a]">{row.titikPantau}</div>
                            <div className="text-slate-500">{row.count} pengamatan</div>
                            <div className="font-mono tabular-nums pt-1 border-t border-slate-100 space-y-0.5">
                              <div className="text-[#1254a1]">Rata-rata: {row.avgTma} {displayUnit}</div>
                              <div className="text-[#0b3d7a] font-semibold">Tertinggi: {row.peakTma} {displayUnit}</div>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Bar
                      dataKey="avgTma"
                      name="TMA Rata-Rata"
                      fill={PU_COLORS.sky}
                      radius={[3, 3, 0, 0]}
                      cursor="pointer"
                      onClick={(data) => {
                        const station = (data?.payload as { titikPantau?: string } | undefined)?.titikPantau;
                        if (station) setSelectedLocation((prev) => (prev === station ? 'all' : station));
                      }}
                    />
                    <Bar
                      dataKey="peakTma"
                      name="TMA Tertinggi"
                      fill={PU_COLORS.navy}
                      radius={[3, 3, 0, 0]}
                      cursor="pointer"
                      onClick={(data) => {
                        const station = (data?.payload as { titikPantau?: string } | undefined)?.titikPantau;
                        if (station) setSelectedLocation((prev) => (prev === station ? 'all' : station));
                      }}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dailySummaryData} margin={{ top: 10, right: 16, left: 0, bottom: 12 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#475569' }}
                      axisLine={{ stroke: '#cbd5e1' }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                      width={42}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const row = payload[0].payload as (typeof dailySummaryData)[number];
                        return (
                          <div className="bg-white border border-slate-200 rounded-md shadow-sm px-3.5 py-2.5 text-xs space-y-1">
                            <div className="font-semibold text-[#0b3d7a]">
                              {row.hari}, {row.tanggalFormatted}
                            </div>
                            <div className="font-mono tabular-nums space-y-0.5 pt-1 border-t border-slate-100">
                              <div className="text-[#1254a1]">Normal: {row.normal} laporan</div>
                              <div className="text-amber-700">Limpasan: {row.limpasan} laporan</div>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Bar dataKey="normal" stackId="a" name="Normal" fill={PU_COLORS.blue} />
                    <Bar dataKey="limpasan" stackId="a" name="Limpasan" fill={PU_COLORS.gold} radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Bottom 12-Col Split: Status Distribution + Station Water Gauge Board */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
              <div className="mb-3">
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Distribusi Status Pantau
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Klik status untuk memfilter seluruh dashboard.
                </p>
              </div>

              {pieData.length === 0 ? (
                <div className="flex-1 flex items-center justify-center text-sm text-slate-500 py-10">
                  Belum ada data pada rentang ini.
                </div>
              ) : (
                <div className="flex-1 flex flex-col justify-center">
                  <div className="h-[190px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={pieData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={52}
                          outerRadius={78}
                          paddingAngle={2}
                          cursor="pointer"
                          onClick={(entry) => {
                            const id = (entry as { id?: StatusFilter })?.id;
                            if (id) setStatusFilter((prev) => (prev === id ? 'all' : id));
                          }}
                        >
                          {pieData.map((entry) => (
                            <Cell
                              key={entry.name}
                              fill={entry.color}
                              stroke="#ffffff"
                              strokeWidth={2}
                              opacity={statusFilter === 'all' || statusFilter === entry.id ? 1 : 0.35}
                            />
                          ))}
                        </Pie>
                        <Tooltip formatter={(val) => [`${val} laporan`, 'Jumlah']} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  <ul className="mt-3 pt-3 border-t border-slate-100 space-y-1 text-xs">
                    {[
                      { id: 'normal' as StatusFilter, label: 'Normal', count: statusCountsForDonut.normal, color: PU_COLORS.normal },
                      { id: 'waspada' as StatusFilter, label: 'Waspada', count: statusCountsForDonut.waspada, color: PU_COLORS.waspada },
                      { id: 'siaga' as StatusFilter, label: 'Siaga', count: statusCountsForDonut.siaga, color: PU_COLORS.siaga },
                      { id: 'awas' as StatusFilter, label: 'Awas', count: statusCountsForDonut.awas, color: PU_COLORS.awas },
                    ].map((item) => {
                      const pct =
                        statusCountsForDonut.total > 0
                          ? Math.round((item.count / statusCountsForDonut.total) * 100)
                          : 0;
                      const active = statusFilter === item.id;
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => setStatusFilter((prev) => (prev === item.id ? 'all' : item.id))}
                            className={`w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-md transition-colors cursor-pointer ${
                              active ? 'bg-blue-50 text-[#0b3d7a] font-semibold' : 'hover:bg-slate-50 text-slate-700'
                            }`}
                          >
                            <span className="inline-flex items-center gap-2">
                              <span
                                className="w-2.5 h-2.5 rounded-xs shrink-0"
                                style={{ backgroundColor: item.color }}
                                aria-hidden="true"
                              />
                              {item.label}
                            </span>
                            <span className="font-mono tabular-nums text-slate-900 font-medium">
                              {item.count} <span className="text-slate-400 font-normal">({pct}%)</span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>

            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    Status Terkini per Pos Pantau
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {permissions.canCreateReports
                      ? 'Klik pos untuk memfilter, atau "+ Lapor" untuk mengisi data baru.'
                      : 'Klik pos untuk memfilter seluruh diagram dan rekapitulasi dashboard.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onGoToTable}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1254a1] hover:text-[#0b3d7a] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Tabel Lengkap
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex-1 divide-y divide-slate-100">
                {stationSummaries.slice(0, 6).map((st) => {
                  const barPct = Math.min(100, Math.max(4, Math.round((st.latestTmaCm / globalPeakCm) * 100)));
                  const isActive = selectedLocation === st.titikPantau;
                  return (
                    <div
                      key={st.titikPantau}
                      className={`px-5 py-3.5 transition-colors ${
                        isActive ? 'bg-blue-50/70' : 'hover:bg-slate-50/70'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedLocation((prev) =>
                              prev === st.titikPantau ? 'all' : st.titikPantau,
                            )
                          }
                          className="text-sm font-semibold text-slate-900 hover:text-[#1254a1] text-left truncate max-w-[260px] cursor-pointer"
                        >
                          {st.titikPantau}
                        </button>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="font-mono text-xs tabular-nums font-semibold text-[#0b3d7a]">
                            {formatInUnit(st.latestTmaCm, displayUnit)}
                          </span>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 text-[10px] font-semibold rounded-full border ${st.status.badgeClass}`}
                          >
                            {st.status.label}
                          </span>
                          {permissions.canCreateReports && (
                            <button
                              type="button"
                              onClick={() => onQuickLogLocation(st.titikPantau)}
                              className="text-[11px] font-semibold text-[#1254a1] hover:text-[#0b3d7a] cursor-pointer"
                            >
                              + Lapor
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${barPct}%`,
                              backgroundColor: st.status.barColor,
                            }}
                          />
                        </div>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {formatNumericDate(st.latestDate)} · {st.latestTime} WIB
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
