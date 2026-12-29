import { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  Clock,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Droplets,
  MapPin,
  RefreshCw,
  Sun,
  Wind,
} from 'lucide-react';
import { HARI_INDONESIA } from '../types';

interface DailyWeatherInfo {
  dateIso: string;
  weatherCode: number;
  tempMin: number;
  tempMax: number;
  precipProb: number;
}

interface WeatherSnapshot {
  currentTemp: number;
  currentHumidity: number;
  currentWindKmh: number;
  currentCode: number;
  today: DailyWeatherInfo;
  tomorrow: DailyWeatherInfo;
  updatedAtLabel: string;
}

interface WmoInfo {
  label: string;
  icon: typeof Sun;
  toneClass: string;
  bgClass: string;
}

const BULAN_INDONESIA = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

// Default coordinate: Kabupaten Pasuruan (Pusat Kota / Dinas SDA, BM & BK)
const PASURUAN_LAT = -7.6453;
const PASURUAN_LNG = 112.9075;

function describeWmoCode(code: number): WmoInfo {
  if (code === 0) {
    return {
      label: 'Cerah',
      icon: Sun,
      toneClass: 'text-amber-600',
      bgClass: 'bg-amber-50 border-amber-200',
    };
  }
  if (code === 1 || code === 2) {
    return {
      label: 'Cerah Berawan',
      icon: CloudSun,
      toneClass: 'text-sky-600',
      bgClass: 'bg-sky-50 border-sky-200',
    };
  }
  if (code === 3) {
    return {
      label: 'Berawan',
      icon: Cloud,
      toneClass: 'text-slate-600',
      bgClass: 'bg-slate-100 border-slate-200',
    };
  }
  if (code === 45 || code === 48) {
    return {
      label: 'Berkabut',
      icon: CloudFog,
      toneClass: 'text-slate-600',
      bgClass: 'bg-slate-100 border-slate-200',
    };
  }
  if (code >= 51 && code <= 57) {
    return {
      label: 'Gerimis',
      icon: CloudDrizzle,
      toneClass: 'text-[#1254a1]',
      bgClass: 'bg-blue-50 border-blue-200',
    };
  }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    const heavy = code === 65 || code === 67 || code === 82;
    return {
      label: heavy ? 'Hujan Lebat' : 'Hujan',
      icon: CloudRain,
      toneClass: heavy ? 'text-[#0b3d7a]' : 'text-[#1254a1]',
      bgClass: heavy ? 'bg-blue-100 border-blue-300' : 'bg-blue-50 border-blue-200',
    };
  }
  if (code >= 95 && code <= 99) {
    return {
      label: 'Hujan Petir',
      icon: CloudLightning,
      toneClass: 'text-indigo-700',
      bgClass: 'bg-indigo-50 border-indigo-200',
    };
  }
  return {
    label: 'Berawan',
    icon: Cloud,
    toneClass: 'text-slate-600',
    bgClass: 'bg-slate-100 border-slate-200',
  };
}

function getWibClockParts(now: Date) {
  try {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      weekday: 'short',
      hour12: false,
    });
    const parts = formatter.formatToParts(now);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    const weekdayMap: Record<string, string> = {
      Sun: 'Minggu',
      Mon: 'Senin',
      Tue: 'Selasa',
      Wed: 'Rabu',
      Thu: 'Kamis',
      Fri: 'Jumat',
      Sat: 'Sabtu',
    };
    const monthNum = Number(get('month'));
    const hourRaw = get('hour');
    const hour = hourRaw === '24' ? '00' : hourRaw;
    return {
      pukul: `${hour}:${get('minute')}:${get('second')}`,
      hari: weekdayMap[get('weekday')] ?? HARI_INDONESIA[now.getDay()],
      tanggal: String(Number(get('day')) || now.getDate()).padStart(2, '0'),
      bulan: BULAN_INDONESIA[(monthNum || 1) - 1] ?? BULAN_INDONESIA[now.getMonth()],
      tahun: get('year') || String(now.getFullYear()),
    };
  } catch {
    return {
      pukul: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`,
      hari: HARI_INDONESIA[now.getDay()],
      tanggal: String(now.getDate()).padStart(2, '0'),
      bulan: BULAN_INDONESIA[now.getMonth()],
      tahun: String(now.getFullYear()),
    };
  }
}

function formatDayMonthIndo(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || !parts[1] || !parts[2]) return isoDate;
  const bulan = BULAN_INDONESIA[parts[1] - 1] ?? '';
  return `${parts[2]} ${bulan}`;
}

export function LiveClockWeatherPanel({ stacked = false }: { stacked?: boolean } = {}) {
  const [now, setNow] = useState<Date>(() => new Date());
  const [weather, setWeather] = useState<WeatherSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const fetchWeather = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const url = new URL('https://api.open-meteo.com/v1/forecast');
      url.searchParams.set('latitude', String(PASURUAN_LAT));
      url.searchParams.set('longitude', String(PASURUAN_LNG));
      url.searchParams.set(
        'current',
        'temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code',
      );
      url.searchParams.set(
        'daily',
        'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
      );
      url.searchParams.set('timezone', 'Asia/Jakarta');
      url.searchParams.set('forecast_days', '2');

      const res = await fetch(url.toString());
      if (!res.ok) throw new Error('HTTP error');
      const data = await res.json();

      const cur = data?.current;
      const daily = data?.daily;
      if (!cur || !daily || !Array.isArray(daily.time) || daily.time.length < 2) {
        throw new Error('Data cuaca tidak lengkap');
      }

      const clockNow = getWibClockParts(new Date());
      setWeather({
        currentTemp: Math.round(Number(cur.temperature_2m ?? 0)),
        currentHumidity: Math.round(Number(cur.relative_humidity_2m ?? 0)),
        currentWindKmh: Math.round(Number(cur.wind_speed_10m ?? 0)),
        currentCode: Number(cur.weather_code ?? 3),
        today: {
          dateIso: String(daily.time[0]),
          weatherCode: Number(daily.weather_code?.[0] ?? cur.weather_code ?? 3),
          tempMin: Math.round(Number(daily.temperature_2m_min?.[0] ?? cur.temperature_2m ?? 0)),
          tempMax: Math.round(Number(daily.temperature_2m_max?.[0] ?? cur.temperature_2m ?? 0)),
          precipProb: Math.round(Number(daily.precipitation_probability_max?.[0] ?? 0)),
        },
        tomorrow: {
          dateIso: String(daily.time[1]),
          weatherCode: Number(daily.weather_code?.[1] ?? 3),
          tempMin: Math.round(Number(daily.temperature_2m_min?.[1] ?? 0)),
          tempMax: Math.round(Number(daily.temperature_2m_max?.[1] ?? 0)),
          precipProb: Math.round(Number(daily.precipitation_probability_max?.[1] ?? 0)),
        },
        updatedAtLabel: clockNow.pukul.slice(0, 5),
      });
    } catch {
      setError('Gagal memuat prakiraan cuaca.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchWeather();
    const interval = window.setInterval(() => {
      void fetchWeather();
    }, 30 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [fetchWeather]);

  const clock = getWibClockParts(now);
  const todayInfo = weather ? describeWmoCode(weather.currentCode) : null;
  const tomorrowInfo = weather ? describeWmoCode(weather.tomorrow.weatherCode) : null;
  const TodayIcon = todayInfo?.icon ?? Cloud;
  const TomorrowIcon = tomorrowInfo?.icon ?? Cloud;

  return (
    <div className={stacked ? 'p-4 sm:p-5 bg-white' : 'p-5 sm:p-6 bg-white'}>
      <div
        className={
          stacked
            ? 'grid grid-cols-1 gap-4 items-stretch'
            : 'grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch'
        }
      >
        {/* Live Clock & Date Card (Pukul, Hari, Tanggal, Bulan, Tahun) */}
        <div
          className={`${
            stacked ? '' : 'xl:col-span-5'
          } rounded-lg border border-slate-200 bg-[#f8fafc] p-4 sm:p-5 flex flex-col justify-between gap-4`}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#1254a1] mb-1">
                <Clock className="w-3.5 h-3.5" />
                Waktu Sekarang (WIB)
              </div>
              <div className="font-mono tabular-nums text-3xl sm:text-4xl font-bold tracking-tight text-[#0b3d7a] leading-none">
                {clock.pukul}
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 bg-white border border-slate-200 rounded-md px-2 py-1 shrink-0">
              <MapPin className="w-3 h-3 text-[#1254a1]" />
              Kab. Pasuruan
            </span>
          </div>

          <div className="grid grid-cols-4 gap-2 pt-3 border-t border-slate-200/80">
            <div className="bg-white border border-slate-200/80 rounded-md px-2.5 py-2">
              <div className="flex items-center gap-1 text-[10px] font-medium text-slate-500 uppercase tracking-wide">
                <Calendar className="w-2.5 h-2.5 text-slate-400" />
                Hari
              </div>
              <div className="text-xs sm:text-sm font-semibold text-slate-900 mt-0.5 truncate">
                {clock.hari}
              </div>
            </div>
            <div className="bg-white border border-slate-200/80 rounded-md px-2.5 py-2">
              <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wide">
                Tanggal
              </div>
              <div className="font-mono tabular-nums text-xs sm:text-sm font-semibold text-slate-900 mt-0.5">
                {clock.tanggal}
              </div>
            </div>
            <div className="bg-white border border-slate-200/80 rounded-md px-2.5 py-2">
              <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wide">
                Bulan
              </div>
              <div className="text-xs sm:text-sm font-semibold text-slate-900 mt-0.5 truncate">
                {clock.bulan}
              </div>
            </div>
            <div className="bg-white border border-slate-200/80 rounded-md px-2.5 py-2">
              <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wide">
                Tahun
              </div>
              <div className="font-mono tabular-nums text-xs sm:text-sm font-semibold text-slate-900 mt-0.5">
                {clock.tahun}
              </div>
            </div>
          </div>
        </div>

        {/* Weather Cards: Hari Ini & Besok */}
        <div className={`${stacked ? '' : 'xl:col-span-7'} grid grid-cols-1 sm:grid-cols-2 gap-4`}>
          {/* Today */}
          <div className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5 flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Cuaca Hari Ini
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {weather ? formatDayMonthIndo(weather.today.dateIso) : `${clock.tanggal} ${clock.bulan}`}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void fetchWeather()}
                disabled={loading}
                title="Perbarui prakiraan cuaca"
                aria-label="Perbarui prakiraan cuaca"
                className="p-1.5 text-slate-400 hover:text-[#0b3d7a] hover:bg-slate-100 rounded-md transition-colors disabled:opacity-40 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {loading && !weather ? (
              <div className="animate-pulse space-y-2 py-2">
                <div className="h-8 w-28 bg-slate-200 rounded" />
                <div className="h-3.5 w-40 bg-slate-100 rounded" />
              </div>
            ) : error && !weather ? (
              <div className="py-2 space-y-2">
                <p className="text-xs text-slate-500">{error}</p>
                <button
                  type="button"
                  onClick={() => void fetchWeather()}
                  className="text-xs font-semibold text-[#1254a1] hover:text-[#0b3d7a] cursor-pointer"
                >
                  Coba lagi
                </button>
              </div>
            ) : weather && todayInfo ? (
              <>
                <div className="flex items-center gap-3.5">
                  <div
                    className={`w-12 h-12 rounded-lg border flex items-center justify-center shrink-0 ${todayInfo.bgClass}`}
                  >
                    <TodayIcon className={`w-6 h-6 ${todayInfo.toneClass}`} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2">
                      <span className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#0b3d7a] leading-none">
                        {weather.currentTemp}°C
                      </span>
                      <span className="font-mono tabular-nums text-[11px] text-slate-500">
                        {weather.today.tempMin}°–{weather.today.tempMax}°
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-slate-800 mt-1 truncate">
                      {todayInfo.label}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2.5 border-t border-slate-100 text-[11px] text-slate-600">
                  <span className="inline-flex items-center gap-1 font-medium">
                    <CloudRain className="w-3.5 h-3.5 text-[#1254a1]" />
                    Hujan <strong className="font-mono tabular-nums text-slate-900">{weather.today.precipProb}%</strong>
                  </span>
                  <span className="inline-flex items-center gap-1 font-medium">
                    <Droplets className="w-3.5 h-3.5 text-sky-600" />
                    <strong className="font-mono tabular-nums text-slate-900">{weather.currentHumidity}%</strong>
                  </span>
                  <span className="inline-flex items-center gap-1 font-medium">
                    <Wind className="w-3.5 h-3.5 text-slate-500" />
                    <strong className="font-mono tabular-nums text-slate-900">{weather.currentWindKmh}</strong> km/j
                  </span>
                </div>
              </>
            ) : null}
          </div>

          {/* Tomorrow */}
          <div className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5 flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Cuaca Besok
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {weather ? formatDayMonthIndo(weather.tomorrow.dateIso) : 'Prakiraan harian'}
                </div>
              </div>
              {weather && (
                <span className="text-[10px] font-mono text-slate-400">
                  Update {weather.updatedAtLabel}
                </span>
              )}
            </div>

            {loading && !weather ? (
              <div className="animate-pulse space-y-2 py-2">
                <div className="h-8 w-28 bg-slate-200 rounded" />
                <div className="h-3.5 w-36 bg-slate-100 rounded" />
              </div>
            ) : error && !weather ? (
              <div className="py-2">
                <p className="text-xs text-slate-500">Prakiraan besok belum tersedia.</p>
              </div>
            ) : weather && tomorrowInfo ? (
              <>
                <div className="flex items-center gap-3.5">
                  <div
                    className={`w-12 h-12 rounded-lg border flex items-center justify-center shrink-0 ${tomorrowInfo.bgClass}`}
                  >
                    <TomorrowIcon className={`w-6 h-6 ${tomorrowInfo.toneClass}`} />
                  </div>
                  <div className="min-w-0">
                    <div className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#0b3d7a] leading-none">
                      {weather.tomorrow.tempMin}°–{weather.tomorrow.tempMax}°C
                    </div>
                    <div className="text-sm font-semibold text-slate-800 mt-1 truncate">
                      {tomorrowInfo.label}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100 text-[11px] text-slate-600">
                  <span className="inline-flex items-center gap-1 font-medium">
                    <CloudRain className="w-3.5 h-3.5 text-[#1254a1]" />
                    Peluang hujan{' '}
                    <strong className="font-mono tabular-nums text-slate-900">
                      {weather.tomorrow.precipProb}%
                    </strong>
                  </span>
                  <span className="text-[10px] text-slate-400">Open-Meteo</span>
                </div>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
