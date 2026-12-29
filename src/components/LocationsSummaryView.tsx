import { useMemo, useState } from 'react';
import { ArrowRight, MapPin, Trash2, Upload } from 'lucide-react';
import { type MonitoringReport, type StationPin, type StationPinInput } from '../types';
import {
  formatMeasurement,
  formatNumericDate,
  getFloodStatus,
  getReportThumbs,
  normalizeToCm,
} from '../lib/validation';
import {
  normalizeStationKey,
  StationsMap,
  type StationReportSummary,
} from './StationsMap';
import { KmzUploadModal } from './KmzUploadModal';

interface LocationsSummaryViewProps {
  reports: MonitoringReport[];
  stationPins: StationPin[];
  isAdmin: boolean;
  canCreateReports?: boolean;
  onQuickLogLocation: (titikPantau: string) => void;
  onReplacePins: (pins: StationPinInput[]) => Promise<number>;
  onMergePins: (pins: StationPinInput[]) => Promise<{ added: number; updated: number }>;
  onClearAllPins: () => Promise<void>;
  onDeletePin: (pinId: string) => Promise<void>;
}

interface CombinedRow {
  key: string;
  pinId: string | null;
  titikPantau: string;
  folder: string;
  lat: number | null;
  lng: number | null;
  summary: StationReportSummary | null;
}

export function LocationsSummaryView({
  reports,
  stationPins,
  isAdmin,
  canCreateReports = true,
  onQuickLogLocation,
  onReplacePins,
  onMergePins,
  onClearAllPins,
  onDeletePin,
}: LocationsSummaryViewProps) {
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [isKmzModalOpen, setIsKmzModalOpen] = useState(false);

  const reportSummaryByName = useMemo<Map<string, StationReportSummary>>(() => {
    const grouped = new Map<string, MonitoringReport[]>();
    for (const r of reports) {
      const key = normalizeStationKey(r.titikPantau);
      if (!key) continue;
      const arr = grouped.get(key) ?? [];
      arr.push(r);
      grouped.set(key, arr);
    }

    const result = new Map<string, StationReportSummary>();
    grouped.forEach((items, key) => {
      const sorted = [...items].sort((a, b) => {
        const cmp = b.tanggal.localeCompare(a.tanggal);
        return cmp !== 0 ? cmp : b.pukul.localeCompare(a.pukul);
      });
      const latest = sorted[0];

      let maxTma = items[0];
      for (const item of items) {
        if (
          normalizeToCm(item.tinggiMukaAir, item.satuan) >
          normalizeToCm(maxTma.tinggiMukaAir, maxTma.satuan)
        ) {
          maxTma = item;
        }
      }

      const latestTmaCm = normalizeToCm(latest.tinggiMukaAir, latest.satuan);
      const latestLimpCm = normalizeToCm(latest.tinggiLimpasan, latest.satuan);
      const latestThumb = sorted.map((i) => getReportThumbs(i)[0]).find(Boolean);

      result.set(key, {
        titikPantau: latest.titikPantau.trim(),
        count: items.length,
        latestDate: latest.tanggal,
        latestTime: latest.pukul,
        latestTmaText: formatMeasurement(latest.tinggiMukaAir, latest.satuan),
        latestLimpasanText: formatMeasurement(latest.tinggiLimpasan, latest.satuan),
        maxTmaText: formatMeasurement(maxTma.tinggiMukaAir, maxTma.satuan),
        latestThumb: latestThumb || undefined,
        status: getFloodStatus(latestTmaCm, latestLimpCm),
      });
    });

    return result;
  }, [reports]);

  const rows = useMemo<CombinedRow[]>(() => {
    const seenKeys = new Set<string>();
    const combined: CombinedRow[] = [];

    for (const pin of stationPins) {
      const key = normalizeStationKey(pin.name);
      seenKeys.add(key);
      combined.push({
        key: pin.id,
        pinId: pin.id,
        titikPantau: pin.name,
        folder: pin.folder,
        lat: pin.lat,
        lng: pin.lng,
        summary: reportSummaryByName.get(key) ?? null,
      });
    }

    // Also list report locations that don't have a KMZ pin yet
    reportSummaryByName.forEach((summary, key) => {
      if (seenKeys.has(key)) return;
      combined.push({
        key: `rpt_${key}`,
        pinId: null,
        titikPantau: summary.titikPantau,
        folder: '',
        lat: null,
        lng: null,
        summary,
      });
    });

    return combined;
  }, [stationPins, reportSummaryByName]);

  return (
    <div className="space-y-5">
      <StationsMap
        pins={stationPins}
        reportSummaryByName={reportSummaryByName}
        selectedPinId={selectedPinId}
        isAdmin={isAdmin}
        canCreateReports={canCreateReports}
        onSelectPin={setSelectedPinId}
        onQuickLogLocation={onQuickLogLocation}
        onOpenKmzModal={() => setIsKmzModalOpen(true)}
      />

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Daftar Titik Pantau &amp; Status Terbaru
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {stationPins.length > 0
                ? 'Klik baris titik untuk memusatkan pin pada peta OpenStreetMap di atas.'
                : isAdmin
                  ? 'Unggah file KMZ/KML agar seluruh titik pantau tampil pada peta.'
                  : 'Daftar titik pantau dikelola oleh Admin.'}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
              {rows.length} lokasi
            </span>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setIsKmzModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0b3d7a] bg-[#eff4fa] border border-[#1254a1]/30 hover:bg-[#e1ecf8] rounded-md cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Kelola KMZ
              </button>
            )}
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <MapPin className="w-7 h-7 text-slate-300 mx-auto mb-3" />
            <h3 className="font-display text-base font-semibold text-slate-900 mb-1">
              Belum ada titik pantau terdaftar
            </h3>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              {isAdmin
                ? 'Klik tombol "Unggah KMZ" untuk memasukkan seluruh koordinat pos pantau dari file KMZ/KML.'
                : 'Admin belum mengunggah daftar titik pantau dan belum ada laporan yang masuk.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                  <th className="px-5 py-3 w-12 text-center whitespace-nowrap">NO</th>
                  <th className="px-4 py-3 whitespace-nowrap">TITIK PANTAU</th>
                  <th className="px-4 py-3 whitespace-nowrap">STATUS</th>
                  <th className="px-4 py-3 whitespace-nowrap">PANTAUAN TERAKHIR</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">TMA TERAKHIR</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">LIMPASAN</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">KOORDINAT</th>
                  <th className="px-5 py-3 text-right whitespace-nowrap">AKSI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row, idx) => {
                  const isSelected = Boolean(row.pinId && selectedPinId === row.pinId);
                  return (
                    <tr
                      key={row.key}
                      onClick={() => {
                        if (row.pinId) {
                          setSelectedPinId(row.pinId);
                        }
                      }}
                      className={`h-12 transition-colors ${
                        row.pinId ? 'cursor-pointer' : ''
                      } ${isSelected ? 'bg-[#eff4fa]' : 'hover:bg-slate-50/80'}`}
                    >
                      <td className="px-5 py-2.5 text-center font-mono text-xs tabular-nums text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <MapPin
                            className={`w-3.5 h-3.5 shrink-0 ${
                              row.pinId
                                ? isSelected
                                  ? 'text-[#0b3d7a]'
                                  : 'text-slate-400'
                                : 'text-slate-200'
                            }`}
                          />
                          <div>
                            <div className="font-medium text-slate-900">{row.titikPantau}</div>
                            {row.folder && (
                              <div className="text-[11px] text-slate-400">{row.folder}</div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        {row.summary ? (
                          <span
                            className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded border ${row.summary.status.badgeClass}`}
                          >
                            {row.summary.status.label}
                          </span>
                        ) : (
                          <span className="inline-block text-[11px] font-medium px-2 py-0.5 rounded border border-slate-200 bg-slate-50 text-slate-500">
                            Belum Dilapor
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                        {row.summary
                          ? `${formatNumericDate(row.summary.latestDate)} · ${row.summary.latestTime}`
                          : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums font-medium text-slate-900 whitespace-nowrap">
                        {row.summary ? row.summary.latestTmaText : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                        {row.summary ? row.summary.latestLimpasanText : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[11px] tabular-nums text-slate-500 whitespace-nowrap">
                        {row.lat !== null && row.lng !== null
                          ? `${row.lat.toFixed(5)}, ${row.lng.toFixed(5)}`
                          : 'Belum ada pin'}
                      </td>
                      <td className="px-5 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3">
                          {row.pinId && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedPinId(row.pinId);
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                              }}
                              className="text-xs font-medium text-slate-600 hover:text-[#0b3d7a] cursor-pointer"
                            >
                              Peta
                            </button>
                          )}
                          {canCreateReports && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onQuickLogLocation(row.titikPantau);
                              }}
                              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer"
                            >
                              Isi Laporan
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isAdmin && row.pinId && (
                            <button
                              type="button"
                              title="Hapus pin ini"
                              aria-label={`Hapus pin ${row.titikPantau}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (selectedPinId === row.pinId) setSelectedPinId(null);
                                void onDeletePin(row.pinId!);
                              }}
                              className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {isAdmin && (
        <KmzUploadModal
          isOpen={isKmzModalOpen}
          existingPins={stationPins}
          onClose={() => setIsKmzModalOpen(false)}
          onReplacePins={onReplacePins}
          onMergePins={onMergePins}
          onClearAllPins={onClearAllPins}
        />
      )}
    </div>
  );
}
