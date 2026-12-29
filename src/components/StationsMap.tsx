import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  ArrowRight,
  Layers,
  MapPin,
  Maximize2,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { type StationPin } from '../types';
import { type FloodStatusInfo, formatNumericDate } from '../lib/validation';

export interface StationReportSummary {
  titikPantau: string;
  count: number;
  latestDate: string;
  latestTime: string;
  latestTmaText: string;
  latestLimpasanText: string;
  maxTmaText: string;
  latestThumb?: string;
  status: FloodStatusInfo;
}

interface StationsMapProps {
  pins: StationPin[];
  reportSummaryByName: Map<string, StationReportSummary>;
  selectedPinId: string | null;
  isAdmin: boolean;
  canCreateReports?: boolean;
  onSelectPin: (pinId: string | null) => void;
  onQuickLogLocation: (titikPantau: string) => void;
  onOpenKmzModal: () => void;
}

type BaseLayerMode = 'osm' | 'satellite';

const PASURUAN_CENTER: [number, number] = [-7.6453, 112.9075];
const PASURUAN_ZOOM = 11;

export function normalizeStationKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function createPinIcon(color: string, selected: boolean, labelNumber: number): L.DivIcon {
  const size = selected ? 38 : 30;
  const stroke = selected ? '#facc15' : '#ffffff';
  const strokeWidth = selected ? 3 : 2;
  const shadow = selected
    ? 'drop-shadow(0 4px 10px rgba(11,61,122,0.5))'
    : 'drop-shadow(0 2px 4px rgba(15,23,42,0.35))';
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size + 8}" viewBox="0 0 36 44" style="filter:${shadow}">
      <path d="M18 2C9.716 2 3 8.716 3 17c0 10.5 15 25 15 25s15-14.5 15-25C33 8.716 26.284 2 18 2z" fill="${color}" stroke="${stroke}" stroke-width="${strokeWidth}" />
      <circle cx="18" cy="17" r="9.5" fill="rgba(255,255,255,0.92)" />
      <text x="18" y="20.8" text-anchor="middle" font-family="system-ui,sans-serif" font-size="10.5" font-weight="700" fill="#0f172a">${labelNumber}</text>
    </svg>
  `;
  return L.divIcon({
    html: svg,
    className: 'pu-osm-pin',
    iconSize: [size, size + 8],
    iconAnchor: [size / 2, size + 6],
    tooltipAnchor: [0, -(size + 2)],
  });
}

export function StationsMap({
  pins,
  reportSummaryByName,
  selectedPinId,
  isAdmin,
  canCreateReports = true,
  onSelectPin,
  onQuickLogLocation,
  onOpenKmzModal,
}: StationsMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const hasFittedOnceRef = useRef(false);
  const onSelectPinRef = useRef(onSelectPin);
  onSelectPinRef.current = onSelectPin;

  const [baseLayer, setBaseLayer] = useState<BaseLayerMode>('osm');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredPins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return pins;
    return pins.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.folder.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q),
    );
  }, [pins, searchQuery]);

  const selectedPin = useMemo(
    () => pins.find((p) => p.id === selectedPinId) ?? null,
    [pins, selectedPinId],
  );

  const selectedSummary = useMemo(() => {
    if (!selectedPin) return null;
    return reportSummaryByName.get(normalizeStationKey(selectedPin.name)) ?? null;
  }, [selectedPin, reportSummaryByName]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: PASURUAN_CENTER,
      zoom: PASURUAN_ZOOM,
      zoomControl: true,
      scrollWheelZoom: true,
    });

    const markersGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    markersLayerRef.current = markersGroup;

    // Ensure proper layout inside flex/tab containers
    window.setTimeout(() => map.invalidateSize(), 120);

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      markersLayerRef.current = null;
      hasFittedOnceRef.current = false;
    };
  }, []);

  // Switch between OpenStreetMap standard and Esri World Imagery (both free, no API key)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    const layer =
      baseLayer === 'satellite'
        ? L.tileLayer(
            'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
            {
              maxZoom: 19,
              attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics',
            },
          )
        : L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; OpenStreetMap contributors',
          });

    layer.addTo(map);
    tileLayerRef.current = layer;
  }, [baseLayer]);

  // Render markers cleanly without raw HTML injection
  useEffect(() => {
    const map = mapRef.current;
    const group = markersLayerRef.current;
    if (!map || !group) return;

    group.clearLayers();

    filteredPins.forEach((pin, idx) => {
      const summary = reportSummaryByName.get(normalizeStationKey(pin.name));
      const color = summary?.status.barColor ?? '#64748b';
      const isSelected = pin.id === selectedPinId;
      const numberLabel = (pin.order ?? idx) + 1;

      const marker = L.marker([pin.lat, pin.lng], {
        icon: createPinIcon(color, isSelected, numberLabel),
        zIndexOffset: isSelected ? 1000 : 0,
      });

      const tooltipText = summary
        ? `${pin.name} · ${summary.status.label} (${summary.latestTmaText})`
        : `${pin.name} · Belum ada laporan`;

      const tooltipEl = document.createElement('span');
      tooltipEl.textContent = tooltipText;
      marker.bindTooltip(tooltipEl, {
        direction: 'top',
        opacity: 0.96,
      });

      marker.on('click', () => {
        onSelectPinRef.current(pin.id);
      });

      marker.addTo(group);
    });

    if (!hasFittedOnceRef.current && filteredPins.length > 0) {
      const bounds = L.latLngBounds(filteredPins.map((p) => [p.lat, p.lng] as [number, number]));
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 });
        hasFittedOnceRef.current = true;
      }
    }
  }, [filteredPins, reportSummaryByName, selectedPinId]);

  // Pan/zoom when a station is selected from the table below
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedPin) return;
    map.flyTo([selectedPin.lat, selectedPin.lng], Math.max(map.getZoom(), 13), {
      duration: 0.45,
    });
  }, [selectedPin]);

  const handleFitAllPins = () => {
    const map = mapRef.current;
    if (!map) return;
    if (filteredPins.length === 0) {
      map.setView(PASURUAN_CENTER, PASURUAN_ZOOM);
      return;
    }
    const bounds = L.latLngBounds(filteredPins.map((p) => [p.lat, p.lng] as [number, number]));
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 });
    }
  };

  const countByStatus = useMemo(() => {
    let awas = 0;
    let siaga = 0;
    let waspada = 0;
    let normal = 0;
    let empty = 0;
    pins.forEach((p) => {
      const s = reportSummaryByName.get(normalizeStationKey(p.name));
      if (!s) empty += 1;
      else if (s.status.level === 'awas') awas += 1;
      else if (s.status.level === 'siaga') siaga += 1;
      else if (s.status.level === 'waspada') waspada += 1;
      else normal += 1;
    });
    return { awas, siaga, waspada, normal, empty };
  }, [pins, reportSummaryByName]);

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <MapPin className="w-4 h-4 text-[#0b3d7a] shrink-0" />
            <h2 className="font-display text-sm sm:text-base font-semibold text-slate-900">
              Peta Titik Pantau Banjir (OpenStreetMap)
            </h2>
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              {pins.length} pin tetap
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Posisi pin tetap dari file KMZ/KML; warna & keterangan otomatis mengikuti laporan terbaru.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-52">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter nama titik..."
              className="w-full h-9 pl-8 pr-7 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#1254a1]"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Hapus filter"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setBaseLayer((prev) => (prev === 'osm' ? 'satellite' : 'osm'))}
            title="Ganti lapisan peta"
            className="h-9 px-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-[#0b3d7a]" />
            {baseLayer === 'osm' ? 'Satelit' : 'Peta Jalan'}
          </button>

          <button
            type="button"
            onClick={handleFitAllPins}
            title="Tampilkan seluruh titik"
            aria-label="Tampilkan seluruh titik"
            className="h-9 w-9 inline-flex items-center justify-center text-slate-600 bg-white border border-slate-300 hover:bg-slate-50 rounded-md shrink-0 cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={onOpenKmzModal}
              className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-[#0b3d7a] hover:bg-[#1254a1] rounded-md whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Unggah KMZ
            </button>
          )}
        </div>
      </div>

      <div className="relative h-[460px] w-full bg-slate-100">
        <div ref={containerRef} className="w-full h-full z-0" />

        {/* Empty state hint when no KMZ uploaded yet */}
        {pins.length === 0 && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[450] max-w-md w-[calc(100%-2rem)] bg-white/95 backdrop-blur border border-slate-200 rounded-lg px-4 py-3 shadow-md flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#0b3d7a]">
                Belum ada titik pin KMZ yang diunggah
              </div>
              <div className="text-[11px] text-slate-600 mt-0.5">
                {isAdmin
                  ? 'Unggah file .kmz atau .kml berisi titik pantau (mis. 57 pos) untuk menampilkannya permanen.'
                  : 'Admin belum mengunggah file KMZ titik pantau.'}
              </div>
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={onOpenKmzModal}
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-[#0b3d7a] hover:bg-[#1254a1] rounded-md cursor-pointer"
              >
                <Upload className="w-3 h-3" />
                Unggah
              </button>
            )}
          </div>
        )}

        {/* Selected pin interactive React detail card (100% XSS-safe, live report data) */}
        {selectedPin && (
          <div className="absolute bottom-3 left-3 right-3 sm:right-auto sm:w-[320px] z-[500] bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden animate-bd-modal">
            <div className="px-3.5 py-2.5 bg-[#0b3d7a] text-white flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold leading-snug break-words">
                  {selectedPin.name}
                </div>
                {selectedPin.folder && (
                  <div className="text-[10px] text-[#facc15] truncate mt-0.5">
                    {selectedPin.folder}
                  </div>
                )}
              </div>
              <button
                type="button"
                aria-label="Tutup detail pin"
                onClick={() => onSelectPin(null)}
                className="p-1 text-white/80 hover:text-white hover:bg-white/15 rounded cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-3.5 space-y-2.5 text-xs">
              {selectedPin.description && (
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  {selectedPin.description}
                </p>
              )}

              {selectedSummary ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded border ${selectedSummary.status.badgeClass}`}
                    >
                      Status: {selectedSummary.status.label}
                    </span>
                    <span className="text-[10px] font-mono tabular-nums text-slate-500">
                      {formatNumericDate(selectedSummary.latestDate)} · {selectedSummary.latestTime}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 bg-slate-50 border border-slate-200 rounded p-2">
                    <div>
                      <div className="text-[10px] text-slate-500">TMA Terakhir</div>
                      <div className="font-mono font-semibold text-slate-900">
                        {selectedSummary.latestTmaText}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Limpasan Terakhir</div>
                      <div className="font-mono font-semibold text-slate-900">
                        {selectedSummary.latestLimpasanText}
                      </div>
                    </div>
                    <div className="col-span-2 pt-1.5 border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-500">
                      <span>TMA Tertinggi: <strong className="text-[#0b3d7a] font-mono">{selectedSummary.maxTmaText}</strong></span>
                      <span className="font-mono">{selectedSummary.count} laporan</span>
                    </div>
                  </div>

                  {selectedSummary.latestThumb && (
                    <img
                      src={selectedSummary.latestThumb}
                      alt={`Dokumentasi ${selectedPin.name}`}
                      className="w-full h-24 object-cover rounded border border-slate-200"
                    />
                  )}
                </div>
              ) : (
                <div className="bg-slate-50 border border-slate-200 rounded p-2.5 text-[11px] text-slate-500">
                  Belum ada laporan masuk untuk titik ini.
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-[10px] font-mono text-slate-400">
                  {selectedPin.lat.toFixed(5)}, {selectedPin.lng.toFixed(5)}
                </span>
                {canCreateReports && (
                  <button
                    type="button"
                    onClick={() => onQuickLogLocation(selectedPin.name)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-white bg-[#0b3d7a] hover:bg-[#1254a1] px-2.5 py-1.5 rounded-md cursor-pointer"
                  >
                    Isi Laporan
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="px-5 py-2.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#0f766e]" />
            Normal ({countByStatus.normal})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#1254a1]" />
            Waspada ({countByStatus.waspada})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#d97706]" />
            Siaga ({countByStatus.siaga})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#dc2626]" />
            Awas ({countByStatus.awas})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#64748b]" />
            Belum Dilapor ({countByStatus.empty})
          </span>
        </div>
        {searchQuery && (
          <span className="font-mono tabular-nums text-slate-500">
            Menampilkan {filteredPins.length} dari {pins.length}
          </span>
        )}
      </div>
    </div>
  );
}
