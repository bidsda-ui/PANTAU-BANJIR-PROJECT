import JSZip from 'jszip';
import { BLUEPRINT_LIMITS, type StationPinInput } from '../types';

export interface KmzParseResult {
  pins: StationPinInput[];
  fileName: string;
  skippedCount: number;
  totalPlacemarks: number;
}

/**
 * Strips any HTML tags from KML <description> content safely without inserting into DOM.
 */
function sanitizeKmlText(raw: string, maxLen: number): string {
  const withoutTags = raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<br\s*\/?>/gi, ' · ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
  return withoutTags.slice(0, maxLen);
}

/**
 * Parses KML coordinates string ("lng,lat[,alt] ...") and returns the first valid [lat, lng] pair.
 * For LineString / Polygon fallbacks, averages vertices to find a representative pin point.
 */
function parseCoordinatesText(raw: string, averageAll = false): { lat: number; lng: number } | null {
  const tokens = raw
    .trim()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const validPoints: Array<{ lat: number; lng: number }> = [];
  for (const token of tokens) {
    const parts = token.split(',');
    if (parts.length < 2) continue;
    const lng = Number(parts[0]);
    const lat = Number(parts[1]);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      continue;
    }
    validPoints.push({ lat, lng });
    if (!averageAll) return validPoints[0];
  }

  if (validPoints.length === 0) return null;
  const sum = validPoints.reduce(
    (acc, pt) => ({ lat: acc.lat + pt.lat, lng: acc.lng + pt.lng }),
    { lat: 0, lng: 0 },
  );
  return {
    lat: sum.lat / validPoints.length,
    lng: sum.lng / validPoints.length,
  };
}

function getDirectChildText(el: Element, localTagName: string): string {
  for (let i = 0; i < el.children.length; i += 1) {
    const child = el.children[i];
    if (child.localName.toLowerCase() === localTagName.toLowerCase()) {
      return child.textContent ?? '';
    }
  }
  return '';
}

function getFirstDescendantByLocalName(el: Element, localTagName: string): Element | null {
  const lower = localTagName.toLowerCase();
  const all = el.getElementsByTagName('*');
  for (let i = 0; i < all.length; i += 1) {
    if (all[i].localName.toLowerCase() === lower) {
      return all[i];
    }
  }
  return null;
}

function extractFolderName(placemark: Element): string {
  let parent = placemark.parentElement;
  while (parent) {
    if (parent.localName.toLowerCase() === 'folder') {
      const folderName = sanitizeKmlText(
        getDirectChildText(parent, 'name'),
        BLUEPRINT_LIMITS.PIN_FOLDER_MAX,
      );
      if (folderName) return folderName;
    }
    parent = parent.parentElement;
  }
  return '';
}

function parseKmlString(kmlText: string, sourceFile: string): KmzParseResult {
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(kmlText, 'text/xml');

  const parseError = xmlDoc.getElementsByTagName('parsererror')[0];
  if (parseError) {
    throw new Error('Struktur XML di dalam file KML/KMZ tidak valid atau rusak.');
  }

  const placemarks: Element[] = [];
  const allEls = xmlDoc.getElementsByTagName('*');
  for (let i = 0; i < allEls.length; i += 1) {
    if (allEls[i].localName.toLowerCase() === 'placemark') {
      placemarks.push(allEls[i]);
    }
  }

  const safeSource = sanitizeKmlText(sourceFile, BLUEPRINT_LIMITS.PIN_SOURCE_MAX) || 'titik.kmz';
  const pins: StationPinInput[] = [];
  let skippedCount = 0;

  placemarks.forEach((pm, idx) => {
    const pointEl = getFirstDescendantByLocalName(pm, 'point');
    const coordElFromPoint = pointEl ? getFirstDescendantByLocalName(pointEl, 'coordinates') : null;

    let coords: { lat: number; lng: number } | null = null;
    if (coordElFromPoint?.textContent) {
      coords = parseCoordinatesText(coordElFromPoint.textContent, false);
    } else {
      // Fallback for LineString/Polygon placemarks
      const fallbackCoord = getFirstDescendantByLocalName(pm, 'coordinates');
      if (fallbackCoord?.textContent) {
        coords = parseCoordinatesText(fallbackCoord.textContent, true);
      }
    }

    if (!coords) {
      skippedCount += 1;
      return;
    }

    const rawName = getDirectChildText(pm, 'name');
    const name =
      sanitizeKmlText(rawName, BLUEPRINT_LIMITS.PIN_NAME_MAX) || `Titik Pantau ${idx + 1}`;
    const rawDesc = getDirectChildText(pm, 'description');
    const description = sanitizeKmlText(rawDesc, BLUEPRINT_LIMITS.PIN_DESC_MAX);
    const folder = extractFolderName(pm);

    pins.push({
      name,
      lat: Number(coords.lat.toFixed(6)),
      lng: Number(coords.lng.toFixed(6)),
      description,
      folder,
      sourceFile: safeSource,
    });
  });

  return {
    pins,
    fileName: safeSource,
    skippedCount,
    totalPlacemarks: placemarks.length,
  };
}

/**
 * Parses an uploaded .kmz (ZIP containing .kml) or plain .kml file entirely in the browser.
 */
export async function parseKmzOrKmlFile(file: File): Promise<KmzParseResult> {
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.kml')) {
    const kmlText = await file.text();
    const res = parseKmlString(kmlText, file.name);
    if (res.pins.length === 0) {
      throw new Error('Tidak ditemukan titik koordinat (Placemark) valid di dalam file KML.');
    }
    return res;
  }

  if (lowerName.endsWith('.kmz')) {
    const buffer = await file.arrayBuffer();
    const zip = await JSZip.loadAsync(buffer);
    const kmlEntries = Object.values(zip.files).filter(
      (entry) => !entry.dir && entry.name.toLowerCase().endsWith('.kml'),
    );

    if (kmlEntries.length === 0) {
      throw new Error('File KMZ tidak berisi dokumen .kml di dalamnya.');
    }

    // Prefer doc.kml if present, otherwise combine all kml entries
    const orderedEntries = [...kmlEntries].sort((a, b) => {
      const aDoc = a.name.toLowerCase().endsWith('doc.kml') ? 0 : 1;
      const bDoc = b.name.toLowerCase().endsWith('doc.kml') ? 0 : 1;
      return aDoc - bDoc;
    });

    const combinedPins: StationPinInput[] = [];
    let skippedCount = 0;
    let totalPlacemarks = 0;

    for (const entry of orderedEntries) {
      const kmlText = await entry.async('string');
      const parsed = parseKmlString(kmlText, file.name);
      combinedPins.push(...parsed.pins);
      skippedCount += parsed.skippedCount;
      totalPlacemarks += parsed.totalPlacemarks;
    }

    if (combinedPins.length === 0) {
      throw new Error('Tidak ditemukan titik koordinat (Placemark) valid di dalam file KMZ.');
    }

    return {
      pins: combinedPins,
      fileName: sanitizeKmlText(file.name, BLUEPRINT_LIMITS.PIN_SOURCE_MAX) || file.name,
      skippedCount,
      totalPlacemarks,
    };
  }

  throw new Error('Format file harus berupa .kmz atau .kml.');
}
