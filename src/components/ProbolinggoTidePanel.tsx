import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  ExternalLink,
  Minus,
  RefreshCw,
  Waves,
} from 'lucide-react';

interface TidePoint {
  iso: string;
  dayKey: string;
  hourLabel: string;
  axisLabel: string;
  dateLabel: string;
  seaLevelM: number;
  waveHeightM: number;
}

interface TideExtreme {
  type: 'pasang' | 'surut';
  iso: string;
  hourLabel: string;
  dateLabel: string;
  seaLevelM: number;
}

interface TideSnapshot {
  currentSeaLevelM: number;
  currentWaveHeightM: number;
  currentTimeIso: string;
  trend: 'naik' | 'turun' | 'stabil';
  points: TidePoint[];
  todayKey: string;
  tomorrowKey: string;
  updatedAtLabel: string;
}

type TideViewRange = 'today' | 'tomorrow' | '48h';

// Stasiun Probolinggo / Pelabuhan Tanjung Tembaga (Selat Madura)
const PROBOLINGGO_LAT = -7.734;
const PROBOLINGGO_LNG = 113.216;
const BMKG_MARITIM_URL = 'https://maritim.bmkg.go.id/';

const BULAN_PENDEK = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
] as const;

function formatShortDate(dayKey: string): string {
  const parts = dayKey.split('-').map(Number);
  if (parts.length !== 3 || !parts[1] || !parts[2]) return dayKey;
  return `${parts[2]} ${BULAN_PENDEK[parts[1] - 1] ?? ''}`;
}

function formatMeterSigned(value: number): string {
  const rounded = Number(value.toFixed(2));
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rounded)} m`;
}

function formatMeter(value: number): string {
  return `${new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)} m`;
}

function getWibNowHourIso(): { dayKey: string; hourIsoPrefix: string; hhmm: string } {
  const now = new Date();
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    const hourRaw = get('hour');
    const hh = hourRaw === '24' ? '00' : hourRaw;
    const dayKey = `${get('year')}-${get('month')}-${get('day')}`;
    return {
      dayKey,
      hourIsoPrefix: `${dayKey}T${hh}:00`,
      hhmm: `${hh}:${get('minute')}`,
    };
  } catch {
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const dayKey = `${y}-${m}-${d}`;
    return { dayKey, hourIsoPrefix: `${dayKey}T${hh}:00`, hhmm: `${hh}:${mm}` };
  }
}

function detectTideExtremes(points: TidePoint[]): TideExtreme[] {
  if (points.length < 3) return [];
  const extremes: TideExtreme[] = [];
  for (let i = 1; i < points.length - 1; i += 1) {
    const prev = points[i - 1].seaLevelM;
    const cur = points[i].seaLevelM;
    const next = points[i + 1].seaLevelM;
    if (cur >= prev && cur > next) {
      extremes.push({
        type: 'pasang',
        iso: points[i].iso,
        hourLabel: points[i].hourLabel,
        dateLabel: points[i].dateLabel,
        seaLevelM: cur,
      });
    } else if (cur <= prev && cur < next) {
      extremes.push({
        type: 'surut',
        iso: points[i].iso,
        hourLabel: points[i].hourLabel,
        dateLabel: points[i].dateLabel,
        seaLevelM: cur,
      });
    }
  }
  return extremes;
}

export function ProbolinggoTidePanel() {
  const [data, setData] = useState<TideSnapshot | null>(null);
  const [range, setRange] = useState<TideViewRange>('today');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchTides = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const url = new URL('https://marine-api.open-meteo.com/v1/marine');
      url.searchParams.set('latitude', String(PROBOLINGGO_LAT));
      url.searchParams.set('longitude', String(PROBOLINGGO_LNG));
      url.searchParams.set('current', 'sea_level_height_msl,wave_height');
      url.searchParams.set('hourly', 'sea_level_height_msl,wave_height');
      url.searchParams.set('timezone', 'Asia/Jakarta');
      url.searchParams.set('forecast_days', '2');

      const res = await fetch(url.toString());
      if (!res.ok) throw new Error('HTTP error');
      const json = await res.json();

      const times: unknown = json?.hourly?.time;
      const levels: unknown = json?.hourly?.sea_level_height_msl;
      const waves: unknown = json?.hourly?.wave_height;

      if (!Array.isArray(times) || !Array.isArray(levels) || times.length < 24) {
        throw new Error('Data pasang surut tidak lengkap');
      }

      const points: TidePoint[] = [];
      for (let i = 0; i < times.length; i += 1) {
        const iso = String(times[i]);
        const lvl = Number(levels[i]);
        if (!Number.isFinite(lvl)) continue;
        const wv = Array.isArray(waves) && Number.isFinite(Number(waves[i])) ? Number(waves[i]) : 0;
        const [dayKey, timePart = '00:00'] = iso.split('T');
        const hourLabel = timePart.slice(0, 5);
        const dateShort = formatShortDate(dayKey);
        const [, mm = '', dd = ''] = dayKey.split('-');
        points.push({
          iso,
          dayKey,
          hourLabel,
          axisLabel: `${dd}/${mm} ${hourLabel}`,
          dateLabel: dateShort,
          seaLevelM: Number(lvl.toFixed(2)),
          waveHeightM: Number(wv.toFixed(2)),
        });
      }

      if (points.length === 0) throw new Error('Data kosong');

      const wibNow = getWibNowHourIso();
      const dayKeys = Array.from(new Set(points.map((p) => p.dayKey))).sort();
      const todayKey = dayKeys[0] ?? wibNow.dayKey;
      const tomorrowKey = dayKeys[1] ?? todayKey;

      const curIdx = points.findIndex((p) => p.iso >= wibNow.hourIsoPrefix);
      const safeIdx = curIdx >= 0 ? curIdx : 0;
      const nextIdx = Math.min(points.length - 1, safeIdx + 1);
      const prevIdx = Math.max(0, safeIdx - 1);
      const delta = points[nextIdx].seaLevelM - points[prevIdx].seaLevelM;
      const trend: TideSnapshot['trend'] =
        delta > 0.03 ? 'naik' : delta < -0.03 ? 'turun' : 'stabil';

      const curLvl = Number.isFinite(Number(json?.current?.sea_level_height_msl))
        ? Number(Number(json.current.sea_level_height_msl).toFixed(2))
        : points[safeIdx].seaLevelM;
      const curWave = Number.isFinite(Number(json?.current?.wave_height))
        ? Number(Number(json.current.wave_height).toFixed(2))
        : points[safeIdx].waveHeightM;

      setData({
        currentSeaLevelM: curLvl,
        currentWaveHeightM: curWave,
        currentTimeIso: wibNow.hourIsoPrefix,
        trend,
        points,
        todayKey,
        tomorrowKey,
        updatedAtLabel: wibNow.hhmm,
      });
    } catch {
      setError('Gagal memuat prakiraan pasang surut Stasiun Probolinggo.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchTides();
    const timer = window.setInterval(() => {
      void fetchTides();
    }, 30 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [fetchTides]);

  const visiblePoints = useMemo(() => {
    if (!data) return [];
    if (range === 'today') return data.points.filter((p) => p.dayKey === data.todayKey);
    if (range === 'tomorrow') return data.points.filter((p) => p.dayKey === data.tomorrowKey);
    return data.points;
  }, [data, range]);

  const extremes = useMemo(() => detectTideExtremes(visiblePoints), [visiblePoints]);

  const stats = useMemo(() => {
    if (visiblePoints.length === 0) return null;
    let maxPt = visiblePoints[0];
    let minPt = visiblePoints[0];
    for (const p of visiblePoints) {
      if (p.seaLevelM > maxPt.seaLevelM) maxPt = p;
      if (p.seaLevelM < minPt.seaLevelM) minPt = p;
    }
    const maxAbs = Math.max(Math.abs(maxPt.seaLevelM), Math.abs(minPt.seaLevelM), 1);
    const pad = Math.ceil(maxAbs * 1.2 * 10) / 10;
    return { maxPt, minPt, yMin: -pad, yMax: pad };
  }, [visiblePoints]);

  const currentMarkerLabel = useMemo(() => {
    if (!data || range === 'tomorrow') return null;
    const match = visiblePoints.find((p) => p.iso === data.currentTimeIso);
    if (!match) return null;
    return range === '48h' ? match.axisLabel : match.hourLabel;
  }, [data, range, visiblePoints]);

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-md bg-[#eff4fa] border border-[#1254a1]/25 flex items-center justify-center shrink-0">
            <Waves className="w-4 h-4 text-[#0b3d7a]" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-semibold text-[#0b3d7a] leading-snug">
              Prakiraan Pasang Surut Laut — Stasiun Probolinggo
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Selat Madura / Pelabuhan Probolinggo (<span className="font-mono">-7.734, 113.216</span>)
              {data ? ` · Update ${data.updatedAtLabel} WIB` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-md">
            {(
              [
                { id: 'today', label: 'Hari Ini' },
                { id: 'tomorrow', label: 'Besok' },
                { id: '48h', label: '48 Jam' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                  range === opt.id
                    ? 'bg-[#0b3d7a] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void fetchTides()}
            disabled={loading}
            title="Perbarui prakiraan pasang surut"
            aria-label="Perbarui prakiraan pasang surut"
            className="p-1.5 text-slate-500 hover:text-[#0b3d7a] bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <a
            href={BMKG_MARITIM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0b3d7a] bg-[#facc15]/25 border border-[#eab308] rounded-md hover:bg-[#facc15]/40 transition-colors whitespace-nowrap"
          >
            Pasang Surut BMKG
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* Body */}
      <div className="p-5 space-y-4">
        {loading && !data ? (
          <div className="space-y-3 animate-pulse">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div key={idx} className="h-16 bg-slate-100 rounded-md" />
              ))}
            </div>
            <div className="h-[220px] bg-slate-100 rounded-md" />
          </div>
        ) : error && !data ? (
          <div className="py-8 text-center space-y-2.5">
            <p className="text-sm text-slate-600">{error}</p>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => void fetchTides()}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0b3d7a] rounded-md hover:bg-[#1254a1] cursor-pointer"
              >
                Coba Lagi
              </button>
              <a
                href={BMKG_MARITIM_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#1254a1] hover:text-[#0b3d7a]"
              >
                Buka Portal BMKG Maritim
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        ) : data && stats ? (
          <>
            {/* Compact KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-md border border-slate-200 bg-[#f8fafc] px-3.5 py-2.5">
                <div className="text-[11px] font-medium text-slate-500">Elevasi Saat Ini</div>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="font-mono tabular-nums text-lg font-bold text-[#0b3d7a]">
                    {formatMeterSigned(data.currentSeaLevelM)}
                  </span>
                  <span
                    className={`inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                      data.trend === 'naik'
                        ? 'text-amber-800 bg-amber-50 border-amber-200'
                        : data.trend === 'turun'
                          ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                          : 'text-slate-600 bg-slate-100 border-slate-200'
                    }`}
                  >
                    {data.trend === 'naik' ? (
                      <>
                        <ArrowUpRight className="w-3 h-3" />
                        Pasang
                      </>
                    ) : data.trend === 'turun' ? (
                      <>
                        <ArrowDownRight className="w-3 h-3" />
                        Surut
                      </>
                    ) : (
                      <>
                        <Minus className="w-3 h-3" />
                        Stabil
                      </>
                    )}
                  </span>
                </div>
              </div>

              <div className="rounded-md border border-slate-200 bg-white px-3.5 py-2.5">
                <div className="text-[11px] font-medium text-slate-500">Pasang Tertinggi</div>
                <div className="font-mono tabular-nums text-lg font-bold text-[#1254a1] mt-0.5">
                  {formatMeterSigned(stats.maxPt.seaLevelM)}
                </div>
                <div className="text-[11px] font-mono text-slate-500">
                  {stats.maxPt.dateLabel} · {stats.maxPt.hourLabel} WIB
                </div>
              </div>

              <div className="rounded-md border border-slate-200 bg-white px-3.5 py-2.5">
                <div className="text-[11px] font-medium text-slate-500">Surut Terendah</div>
                <div className="font-mono tabular-nums text-lg font-bold text-teal-700 mt-0.5">
                  {formatMeterSigned(stats.minPt.seaLevelM)}
                </div>
                <div className="text-[11px] font-mono text-slate-500">
                  {stats.minPt.dateLabel} · {stats.minPt.hourLabel} WIB
                </div>
              </div>

              <div className="rounded-md border border-slate-200 bg-white px-3.5 py-2.5">
                <div className="text-[11px] font-medium text-slate-500">Tinggi Gelombang</div>
                <div className="font-mono tabular-nums text-lg font-bold text-slate-900 mt-0.5">
                  {formatMeter(data.currentWaveHeightM)}
                </div>
                <div className="text-[11px] text-slate-500">Relatif MSL (Mean Sea Level)</div>
              </div>
            </div>

            {/* Tidal Curve Chart */}
            <div className="h-[225px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={visiblePoints}
                  margin={{ top: 10, right: 14, left: 0, bottom: 4 }}
                >
                  <defs>
                    <linearGradient id="tideCurveGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#1254a1" stopOpacity={0.32} />
                      <stop offset="65%" stopColor="#2b7ac7" stopOpacity={0.1} />
                      <stop offset="100%" stopColor="#0f766e" stopOpacity={0.04} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey={range === '48h' ? 'axisLabel' : 'hourLabel'}
                    tick={{ fontSize: 10.5, fill: '#475569' }}
                    axisLine={{ stroke: '#cbd5e1' }}
                    tickLine={false}
                    minTickGap={range === '48h' ? 32 : 20}
                  />
                  <YAxis
                    domain={[stats.yMin, stats.yMax]}
                    tick={{ fontSize: 10.5, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    width={46}
                    tickFormatter={(v) => `${Number(v).toFixed(1)}m`}
                  />
                  <ReferenceLine
                    y={0}
                    stroke="#94a3b8"
                    strokeDasharray="4 4"
                    strokeWidth={1.2}
                  />
                  {currentMarkerLabel && (
                    <ReferenceLine
                      x={currentMarkerLabel}
                      stroke="#eab308"
                      strokeWidth={2}
                      label={{
                        value: 'Sekarang',
                        position: 'insideTopRight',
                        fill: '#92400e',
                        fontSize: 10,
                        fontWeight: 600,
                      }}
                    />
                  )}
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const pt = payload[0].payload as TidePoint;
                      return (
                        <div className="bg-white border border-slate-200 rounded-md shadow-sm px-3 py-2 text-xs space-y-0.5">
                          <div className="font-semibold text-[#0b3d7a] font-mono">
                            {pt.dateLabel} · {pt.hourLabel} WIB
                          </div>
                          <div className="font-mono tabular-nums text-[#1254a1] font-semibold">
                            Pasang Surut: {formatMeterSigned(pt.seaLevelM)} MSL
                          </div>
                          <div className="font-mono tabular-nums text-slate-600">
                            Gelombang: {formatMeter(pt.waveHeightM)}
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="seaLevelM"
                    name="Elevasi Air Laut (MSL)"
                    stroke="#0b3d7a"
                    strokeWidth={2.2}
                    fill="url(#tideCurveGradient)"
                    dot={false}
                    activeDot={{ r: 4, fill: '#eab308', stroke: '#0b3d7a', strokeWidth: 1.5 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            {/* Detected High/Low Tide Schedule + Provenance Note */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-3 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-500 font-medium mr-1">Titik Puncak:</span>
                {extremes.length === 0 ? (
                  <span className="text-slate-400">Tidak ada puncak dalam rentang ini</span>
                ) : (
                  extremes.slice(0, 8).map((ex) => (
                    <span
                      key={`${ex.type}-${ex.iso}`}
                      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border font-mono tabular-nums text-[11px] ${
                        ex.type === 'pasang'
                          ? 'bg-blue-50 text-[#0b3d7a] border-blue-200'
                          : 'bg-teal-50 text-teal-800 border-teal-200'
                      }`}
                    >
                      <span className="font-sans font-semibold">
                        {ex.type === 'pasang' ? 'Pasang' : 'Surut'}
                      </span>
                      <span>
                        {range === '48h' ? `${ex.dateLabel} ` : ''}
                        {ex.hourLabel} ({formatMeterSigned(ex.seaLevelM)})
                      </span>
                    </span>
                  ))
                )}
              </div>

              <p className="text-[10.5px] text-slate-400 leading-snug lg:text-right max-w-md">
                Data kurva live dari Open-Meteo Marine (koordinat Stasiun Probolinggo, karena server
                BMKG membatasi akses CORS/Cloudflare langsung dari browser). Gunakan tombol{' '}
                <strong className="text-slate-500">Pasang Surut BMKG</strong> untuk rujukan resmi.
              </p>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
