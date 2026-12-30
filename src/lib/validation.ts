import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  BLUEPRINT_LIMITS,
  HARI_INDONESIA,
  INTERNAL_AUTH_DOMAIN,
  type HariIndonesia,
  MeasurementUnit,
  type MonitoringReport,
  type ReportDraftInput,
} from '../types';

export function emailToKey(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .replace(/@/g, '_at_')
    .replace(/\./g, '_dot_')
    .replace(/[^a-z0-9_]/g, '_');
}

export function isValidEmailFormat(email: string): boolean {
  const trimmed = email.trim().toLowerCase();
  return (
    trimmed.length >= BLUEPRINT_LIMITS.EMAIL_MIN &&
    trimmed.length <= BLUEPRINT_LIMITS.EMAIL_MAX &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)
  );
}

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, '');
}

export function isValidUsername(username: string): boolean {
  const clean = normalizeUsername(username);
  return (
    clean.length >= BLUEPRINT_LIMITS.USERNAME_MIN &&
    clean.length <= BLUEPRINT_LIMITS.USERNAME_MAX &&
    BLUEPRINT_LIMITS.USERNAME_PATTERN.test(clean)
  );
}

export function isInternalAuthEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith(`@${INTERNAL_AUTH_DOMAIN}`);
}

export function usernameToInternalEmail(username: string): string {
  return `${normalizeUsername(username)}@${INTERNAL_AUTH_DOMAIN}`;
}

export function extractUsernameFromEmail(email: string): string {
  const clean = email.trim().toLowerCase();
  if (isInternalAuthEmail(clean)) {
    return clean.slice(0, -(INTERNAL_AUTH_DOMAIN.length + 1));
  }
  return clean;
}

export interface PasswordStrength {
  valid: boolean;
  score: 0 | 1 | 2 | 3;
  label: 'Terlalu Lemah' | 'Lemah' | 'Cukup' | 'Kuat';
  reason?: string;
}

const WEAK_PASSWORD_FRAGMENTS = [
  '123456',
  '12345',
  '1234abcd',
  'abcdef',
  'qwerty',
  'password',
  'pass123',
  'admin123',
  'petugas123',
  'pasuruan',
  'banjir',
  'abc123',
  '000000',
  '111111',
  'letmein',
];

export function validateStrongPassword(password: string, username = ''): PasswordStrength {
  const hasMin = password.length >= BLUEPRINT_LIMITS.PASSWORD_MIN;
  const hasMax = password.length <= BLUEPRINT_LIMITS.PASSWORD_MAX;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSymbol = /[^a-zA-Z0-9]/.test(password);
  const lowerPw = password.toLowerCase();
  const cleanUser = normalizeUsername(username);

  if (!hasMin) {
    return {
      valid: false,
      score: 0,
      label: 'Terlalu Lemah',
      reason: `Password minimal ${BLUEPRINT_LIMITS.PASSWORD_MIN} karakter.`,
    };
  }
  if (!hasMax) {
    return {
      valid: false,
      score: 0,
      label: 'Terlalu Lemah',
      reason: `Password maksimal ${BLUEPRINT_LIMITS.PASSWORD_MAX} karakter.`,
    };
  }
  if (!hasUpper || !hasLower || !hasDigit) {
    return {
      valid: false,
      score: 1,
      label: 'Lemah',
      reason: 'Password wajib memuat huruf besar, huruf kecil, dan angka.',
    };
  }
  if (cleanUser.length >= 3 && lowerPw.includes(cleanUser)) {
    return {
      valid: false,
      score: 1,
      label: 'Lemah',
      reason: 'Password tidak boleh memuat username akun.',
    };
  }
  if (WEAK_PASSWORD_FRAGMENTS.some((frag) => lowerPw.includes(frag))) {
    return {
      valid: false,
      score: 1,
      label: 'Lemah',
      reason: 'Password mengandung pola umum yang mudah ditebak. Gunakan kombinasi yang lebih acak.',
    };
  }
  const strong = password.length >= 12 && hasUpper && hasLower && hasDigit && (hasSymbol || password.length >= 14);
  return {
    valid: true,
    score: strong ? 3 : 2,
    label: strong ? 'Kuat' : 'Cukup',
  };
}

function secureRandomInt(max: number): number {
  if (typeof crypto === 'undefined' || typeof crypto.getRandomValues !== 'function') {
    throw new Error('Browser tidak mendukung generator acak aman (Web Crypto API).');
  }
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  do {
    crypto.getRandomValues(buf);
  } while (buf[0] >= limit);
  return buf[0] % max;
}

export function generateStrongPassword(length = 14): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*_-';
  const all = upper + lower + digits + symbols;
  const pick = (pool: string): string => pool[secureRandomInt(pool.length)];
  const targetLen = Math.max(12, Math.min(32, length));
  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols), pick(upper), pick(lower)];
  for (let i = chars.length; i < targetLen; i += 1) {
    chars.push(pick(all));
  }
  // Fisher-Yates shuffle using CSPRNG rejection sampling
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = secureRandomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

/**
 * Formats an uploaded image filename as: hhbbtttt_nama titik pantau.ext
 * Example: date "2026-12-27", titikPantau "Sungai Welang - Kraton", file "IMG_001.JPG"
 *   -> "27122026_Sungai Welang - Kraton.jpg"
 */
export function formatRenamedPhotoFilename(
  isoDate: string,
  titikPantau: string,
  originalFileName: string,
  photoIndex?: number,
): string {
  const datePart = BLUEPRINT_LIMITS.DATE_PATTERN.test(isoDate)
    ? (() => {
        const [y, m, d] = isoDate.split('-');
        return `${d}${m}${y}`;
      })()
    : (() => {
        const now = new Date();
        return `${String(now.getDate()).padStart(2, '0')}${String(now.getMonth() + 1).padStart(2, '0')}${now.getFullYear()}`;
      })();

  const safeLocation = (titikPantau || 'Titik Pantau')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120) || 'Titik Pantau';

  const dotIdx = originalFileName.lastIndexOf('.');
  const rawExt = dotIdx >= 0 ? originalFileName.slice(dotIdx).toLowerCase() : '.jpg';
  const safeExt = /^\.(jpe?g|png|webp|gif|avif|heic)$/.test(rawExt) ? rawExt : '.jpg';
  const suffix = photoIndex && photoIndex > 1 ? `_${photoIndex}` : '';

  return `${datePart}_${safeLocation}${suffix}${safeExt}`.slice(0, 200);
}

export function renameImageFile(
  file: File,
  isoDate: string,
  titikPantau: string,
  photoIndex?: number,
): File {
  const renamedName = formatRenamedPhotoFilename(isoDate, titikPantau, file.name, photoIndex);
  return new File([file], renamedName, {
    type: file.type || 'image/jpeg',
    lastModified: file.lastModified,
  });
}

export function getReportThumbs(
  report: Pick<MonitoringReport, 'dokumentasiThumb' | 'dokumentasiThumbs'>,
): string[] {
  const list = Array.isArray(report.dokumentasiThumbs)
    ? report.dokumentasiThumbs
        .filter((s): s is string => typeof s === 'string')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
  if (list.length > 0) return list.slice(0, BLUEPRINT_LIMITS.DOK_PHOTOS_MAX);
  const single = (report.dokumentasiThumb || '').trim();
  return single ? [single] : [];
}

export function downloadRenamedFile(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Compresses an uploaded image file to a lightweight JPEG data URI suitable for
 * Firestore report documents, A4 print tables, and embedded Excel exports.
 */
export function compressImageToThumbnail(
  file: File,
  maxWidth = 360,
  quality = 0.62,
): Promise<string> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxWidth / Math.max(1, img.width));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve('');
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length > BLUEPRINT_LIMITS.DOK_THUMB_MAX) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.42);
        }
        if (dataUrl.length > BLUEPRINT_LIMITS.DOK_THUMB_MAX) {
          const smallCanvas = document.createElement('canvas');
          const s2 = Math.min(1, 220 / Math.max(1, img.width));
          smallCanvas.width = Math.max(1, Math.round(img.width * s2));
          smallCanvas.height = Math.max(1, Math.round(img.height * s2));
          const ctx2 = smallCanvas.getContext('2d');
          if (ctx2) {
            ctx2.fillStyle = '#ffffff';
            ctx2.fillRect(0, 0, smallCanvas.width, smallCanvas.height);
            ctx2.drawImage(img, 0, 0, smallCanvas.width, smallCanvas.height);
            dataUrl = smallCanvas.toDataURL('image/jpeg', 0.4);
          }
        }
        resolve(dataUrl.length <= BLUEPRINT_LIMITS.DOK_THUMB_MAX ? dataUrl : '');
      } catch {
        resolve('');
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve('');
    };
    img.src = objectUrl;
  });
}

export function compressImageToAvatar(
  file: File,
  size = 180,
): Promise<string> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const minSide = Math.max(1, Math.min(img.width, img.height));
        const sx = Math.floor((img.width - minSide) / 2);
        const sy = Math.floor((img.height - minSide) / 2);
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve('');
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        let dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        if (dataUrl.length > BLUEPRINT_LIMITS.AVATAR_THUMB_MAX) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.62);
        }
        if (dataUrl.length > BLUEPRINT_LIMITS.AVATAR_THUMB_MAX) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.42);
        }
        resolve(dataUrl.length <= BLUEPRINT_LIMITS.AVATAR_THUMB_MAX ? dataUrl : '');
      } catch {
        resolve('');
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve('');
    };
    img.src = objectUrl;
  });
}

export function getAppShareUrl(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}${window.location.pathname}`;
}

export function generateSafeId(prefix = 'rpt'): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'rpt';
  let rand = '';
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    rand = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  } else if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    rand = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  } else {
    throw new Error('Browser tidak mendukung generator ID aman (Web Crypto API).');
  }
  const ts = Date.now().toString(36);
  return `${cleanPrefix}_${ts}_${rand}`.slice(0, BLUEPRINT_LIMITS.ID_MAX);
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDaysAgoIsoDate(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getCurrentTimeHHMM(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function getHariFromIsoDate(isoDate: string): HariIndonesia {
  if (!BLUEPRINT_LIMITS.DATE_PATTERN.test(isoDate)) return HARI_INDONESIA[new Date().getDay()];
  const [y, m, d] = isoDate.split('-').map(Number);
  const dateObj = new Date(y, (m || 1) - 1, d || 1);
  return HARI_INDONESIA[dateObj.getDay()] ?? 'Senin';
}

export function formatNumericDate(isoDate: string): string {
  if (!BLUEPRINT_LIMITS.DATE_PATTERN.test(isoDate)) return isoDate || '—';
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

const BULAN_PENDEK = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

export function formatShortIndoDate(isoDate: string): string {
  if (!BLUEPRINT_LIMITS.DATE_PATTERN.test(isoDate)) return isoDate || '—';
  const [y, m, d] = isoDate.split('-').map(Number);
  const bulan = BULAN_PENDEK[(m || 1) - 1] ?? 'Jan';
  return `${d} ${bulan} ${y}`;
}

export type FloodStatusLevel = 'normal' | 'waspada' | 'siaga' | 'awas';

export interface FloodStatusInfo {
  level: FloodStatusLevel;
  label: 'Normal' | 'Waspada' | 'Siaga' | 'Awas';
  badgeClass: string;
  barColor: string;
}

export function getFloodStatus(tmaCm: number, limpasanCm: number): FloodStatusInfo {
  if (limpasanCm >= 20 || tmaCm >= 250) {
    return {
      level: 'awas',
      label: 'Awas',
      badgeClass: 'text-red-700 bg-red-50 border-red-200',
      barColor: '#dc2626',
    };
  }
  if (limpasanCm > 0 || tmaCm >= 180) {
    return {
      level: 'siaga',
      label: 'Siaga',
      badgeClass: 'text-amber-800 bg-amber-50 border-amber-300',
      barColor: '#d97706',
    };
  }
  if (tmaCm >= 120) {
    return {
      level: 'waspada',
      label: 'Waspada',
      badgeClass: 'text-[#0b3d7a] bg-blue-50 border-blue-200',
      barColor: '#1254a1',
    };
  }
  return {
    level: 'normal',
    label: 'Normal',
    badgeClass: 'text-emerald-700 bg-emerald-50 border-emerald-200',
    barColor: '#0f766e',
  };
}

export function toMeters(value: number, unit: MeasurementUnit): number {
  const safe = Number.isFinite(value) ? value : 0;
  return unit === MeasurementUnit.CM ? safe / 100 : safe;
}

export function sanitizeCommaDecimalInput(raw: string): string {
  // Replace typed dots with commas and keep only digits + at most one comma
  const replaced = raw.replace(/\./g, ',').replace(/[^0-9,]/g, '');
  const firstComma = replaced.indexOf(',');
  if (firstComma === -1) return replaced;
  const intPart = replaced.slice(0, firstComma);
  const decPart = replaced.slice(firstComma + 1).replace(/,/g, '');
  return `${intPart},${decPart}`;
}

export function parseCommaDecimal(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return Number.NaN;
  if (!/^\d+(,\d*)?$/.test(cleaned) && !/^,\d+$/.test(cleaned)) {
    // Allow dot fallback only if programmatic string has a single dot and no comma
    if (/^\d+(\.\d+)?$/.test(cleaned)) {
      return Number(cleaned);
    }
    return Number.NaN;
  }
  const normalized = cleaned.endsWith(',') ? cleaned.slice(0, -1) : cleaned.replace(',', '.');
  const num = Number(normalized);
  return Number.isFinite(num) ? num : Number.NaN;
}

export function formatCommaDecimal(value: number, maxFractionDigits = 2): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: safe % 1 === 0 ? 0 : maxFractionDigits,
  }).format(safe);
}

export function formatMeasurement(value: number, unit: MeasurementUnit): string {
  const meters = toMeters(value, unit);
  return `${formatCommaDecimal(meters, 2)} m`;
}

export function formatRetentionMinutes(value?: number): string {
  const safeVal = typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
  const formatted = new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: safeVal % 1 === 0 ? 0 : 1,
  }).format(safeVal);
  return `${formatted} menit`;
}

export function normalizeToCm(value: number, unit: MeasurementUnit): number {
  const safe = Number.isFinite(value) ? value : 0;
  return unit === MeasurementUnit.M ? safe * 100 : safe;
}

export function clampMeasurement(raw: string | number): number {
  const parsed = typeof raw === 'number' ? raw : parseCommaDecimal(String(raw));
  if (!Number.isFinite(parsed) || parsed < BLUEPRINT_LIMITS.MEASUREMENT_MIN) return 0;
  if (parsed > BLUEPRINT_LIMITS.MEASUREMENT_MAX) return BLUEPRINT_LIMITS.MEASUREMENT_MAX;
  return parsed;
}

export function isSafeHttpUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (parsed.username || parsed.password) return false;
    return Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function safeExcelText(raw: string): string {
  const text = (raw || '').trim();
  if (!text) return '';
  if (/^[=+\-@\t\r]/.test(text)) {
    return `'${text}`;
  }
  return text;
}

export function isDirectImageUrl(url: string): boolean {
  if (!isSafeHttpUrl(url)) return false;
  const clean = url.split('?')[0].split('#')[0].toLowerCase();
  return /\.(png|jpe?g|webp|gif|bmp|avif)$/.test(clean);
}

export interface ReportValidationErrors {
  tanggal?: string;
  pukul?: string;
  titikPantau?: string;
  tinggiMukaAir?: string;
  tinggiLimpasan?: string;
  waktuRetensiMenit?: string;
  dokumentasiUrl?: string;
  dokumentasiKeterangan?: string;
}

export function validateReportInput(
  input: ReportDraftInput,
): { valid: boolean; errors: ReportValidationErrors } {
  const errors: ReportValidationErrors = {};

  if (!BLUEPRINT_LIMITS.DATE_PATTERN.test(input.tanggal)) {
    errors.tanggal = 'Format tanggal harus YYYY-MM-DD.';
  }
  if (!BLUEPRINT_LIMITS.TIME_PATTERN.test(input.pukul)) {
    errors.pukul = 'Format pukul harus JJ:MM (contoh: 07:30).';
  }
  const titik = input.titikPantau.trim();
  if (titik.length < BLUEPRINT_LIMITS.TITIK_PANTAU_MIN || titik.length > BLUEPRINT_LIMITS.TITIK_PANTAU_MAX) {
    errors.titikPantau = `Titik pantau wajib diisi (1–${BLUEPRINT_LIMITS.TITIK_PANTAU_MAX} karakter).`;
  }
  if (
    !Number.isFinite(input.tinggiMukaAir) ||
    input.tinggiMukaAir < BLUEPRINT_LIMITS.MEASUREMENT_MIN ||
    input.tinggiMukaAir > BLUEPRINT_LIMITS.MEASUREMENT_MAX
  ) {
    errors.tinggiMukaAir = 'Tinggi muka air harus berupa angka 0 atau lebih.';
  }
  if (
    !Number.isFinite(input.tinggiLimpasan) ||
    input.tinggiLimpasan < BLUEPRINT_LIMITS.MEASUREMENT_MIN ||
    input.tinggiLimpasan > BLUEPRINT_LIMITS.MEASUREMENT_MAX
  ) {
    errors.tinggiLimpasan = 'Tinggi limpasan/loberan harus berupa angka 0 atau lebih.';
  }
  if (
    !Number.isFinite(input.waktuRetensiMenit) ||
    input.waktuRetensiMenit < BLUEPRINT_LIMITS.MEASUREMENT_MIN ||
    input.waktuRetensiMenit > BLUEPRINT_LIMITS.MEASUREMENT_MAX
  ) {
    errors.waktuRetensiMenit = 'Waktu retensi genangan harus berupa angka 0 atau lebih (menit).';
  }
  const url = input.dokumentasiUrl.trim();
  if (url.length > BLUEPRINT_LIMITS.DOK_URL_MAX) {
    errors.dokumentasiUrl = `Tautan dokumentasi maksimal ${BLUEPRINT_LIMITS.DOK_URL_MAX} karakter.`;
  } else if (url.length > 0 && !isSafeHttpUrl(url)) {
    errors.dokumentasiUrl = 'Tautan dokumentasi harus diawali https:// atau http://.';
  }
  if (input.dokumentasiKeterangan.trim().length > BLUEPRINT_LIMITS.DOK_KET_MAX) {
    errors.dokumentasiKeterangan = `Keterangan dokumentasi maksimal ${BLUEPRINT_LIMITS.DOK_KET_MAX} karakter.`;
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

function loadImageDimensions(
  dataUrl: string,
): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve({ width: img.naturalWidth, height: img.naturalHeight });
      } else {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

function getEmbeddedImageFormat(dataUrl: string): 'JPEG' | 'PNG' | 'WEBP' | null {
  const match = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,/i);
  if (!match) return null;
  const sub = match[1].toLowerCase();
  if (sub === 'png') return 'PNG';
  if (sub === 'webp') return 'WEBP';
  return 'JPEG';
}

function fitSizeInBox(
  srcW: number,
  srcH: number,
  maxW: number,
  maxH: number,
): { width: number; height: number } {
  if (srcW <= 0 || srcH <= 0) return { width: maxW, height: maxH };
  const scale = Math.min(maxW / srcW, maxH / srcH);
  return {
    width: srcW * scale,
    height: srcH * scale,
  };
}

export async function exportReportsToExcel(reports: MonitoringReport[]): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Pantau Banjir Dinas SDA, BM & BK Kab. Pasuruan';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('TABEL LAPORAN', {
    pageSetup: {
      orientation: 'landscape',
      paperSize: 9, // A4
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  // Official title header rows
  sheet.mergeCells('A1:K1');
  const titleCell = sheet.getCell('A1');
  titleCell.value =
    'PANTAU BANJIR DINAS SUMBER DAYA AIR, BINA MARGA DAN BINA KONSTRUKSI KABUPATEN PASURUAN';
  titleCell.font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B3D7A' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(1).height = 26;

  sheet.mergeCells('A2:K2');
  const subCell = sheet.getCell('A2');
  subCell.value = `TABEL LAPORAN · Dicetak ${formatNumericDate(getTodayIsoDate())} (${reports.length} baris)`;
  subCell.font = { bold: true, size: 10, color: { argb: 'FF0B3D7A' } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFACC15' } };
  subCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(2).height = 20;

  const headers = [
    'NO',
    'TANGGAL',
    'HARI',
    'PUKUL',
    'TITIK PANTAU',
    'TINGGI MUKA AIR',
    'TINGGI LIMPASAN/LOBERAN',
    'WAKTU RETENSI GENANGAN',
    'DOKUMENTASI',
    'KETERANGAN',
    'PENGISI',
  ];

  const headerRow = sheet.addRow(headers);
  headerRow.height = 26;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1254A1' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF0B3D7A' } },
      bottom: { style: 'thin', color: { argb: 'FF0B3D7A' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });

  sheet.columns = [
    { key: 'no', width: 6 },
    { key: 'tanggal', width: 13 },
    { key: 'hari', width: 11 },
    { key: 'pukul', width: 9 },
    { key: 'titik', width: 26 },
    { key: 'tma', width: 16 },
    { key: 'limpasan', width: 20 },
    { key: 'retensi', width: 20 },
    { key: 'dok', width: 22 },
    { key: 'keterangan', width: 30 },
    { key: 'pengisi', width: 15 },
  ];

  // Preload up to 3 image dimensions per report so photos sit side-by-side in DOKUMENTASI
  const imageMetaList = await Promise.all(
    reports.map(async (r) => {
      const thumbs = getReportThumbs(r);
      const loaded = await Promise.all(
        thumbs.map(async (thumb) => {
          const fmt = getEmbeddedImageFormat(thumb);
          if (!fmt) return null;
          const dims = await loadImageDimensions(thumb);
          return { thumb, fmt, dims };
        }),
      );
      return loaded.filter(
        (x): x is { thumb: string; fmt: 'JPEG' | 'PNG' | 'WEBP'; dims: { width: number; height: number } | null } =>
          x !== null,
      );
    }),
  );

  const maxPhotosInAnyRow = imageMetaList.reduce((max, arr) => Math.max(max, arr.length), 0);
  const docColWidth = maxPhotosInAnyRow >= 3 ? 34 : maxPhotosInAnyRow === 2 ? 28 : 22;
  const dokCol = sheet.getColumn(9);
  dokCol.width = docColWidth;

  // Approx pixel size of column I (~7.2px per Excel char unit) and row height (62pt ~ 82px)
  const docColPx = Math.round(docColWidth * 7.2);
  const docRowPt = 62;
  const docRowPx = Math.round(docRowPt * (96 / 72));

  reports.forEach((r, index) => {
    const row = sheet.addRow([
      index + 1,
      formatNumericDate(r.tanggal),
      r.hari,
      r.pukul,
      safeExcelText(r.titikPantau),
      formatMeasurement(r.tinggiMukaAir, r.satuan),
      formatMeasurement(r.tinggiLimpasan, r.satuan),
      formatRetentionMinutes(r.waktuRetensiMenit),
      '', // DOKUMENTASI column contains image(s) only — no text
      safeExcelText(r.dokumentasiKeterangan || ''),
      safeExcelText(r.createdByLabel),
    ]);

    const metas = imageMetaList[index];
    row.height = metas.length > 0 ? docRowPt : 22;

    row.eachCell((cell, colNum) => {
      cell.font = { size: 9.5, color: { argb: 'FF0F172A' } };
      cell.alignment = {
        horizontal:
          colNum === 1 || colNum === 2 || colNum === 4 || colNum === 9
            ? 'center'
            : colNum === 6 || colNum === 7 || colNum === 8
              ? 'right'
              : 'left',
        vertical: 'middle',
        wrapText: true,
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    });

    if (metas.length > 0) {
      const count = metas.length;
      const gapPx = 6;
      const padPx = 8;
      const slotW = (docColPx - padPx * 2 - gapPx * (count - 1)) / count;
      const slotH = docRowPx - 12;
      const excelRowIdx = row.number - 1;

      metas.forEach((meta, i) => {
        const ext = meta.fmt === 'PNG' ? 'png' : 'jpeg';
        try {
          const imageId = workbook.addImage({
            base64: meta.thumb,
            extension: ext,
          });
          const fitted = meta.dims
            ? fitSizeInBox(meta.dims.width, meta.dims.height, slotW, slotH)
            : { width: Math.min(slotW, 96), height: Math.min(slotH, 64) };
          const slotStartX = padPx + i * (slotW + gapPx);
          const xPx = slotStartX + (slotW - fitted.width) / 2;
          const yPx = (docRowPx - fitted.height) / 2;
          sheet.addImage(imageId, {
            tl: {
              col: 8 + Math.max(0.02, xPx / docColPx),
              row: excelRowIdx + Math.max(0.04, yPx / docRowPx),
            },
            ext: { width: Math.round(fitted.width), height: Math.round(fitted.height) },
            editAs: 'oneCell',
          });
        } catch {
          // Skip broken image gracefully
        }
      });
    }
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `tabel-laporan-${getTodayIsoDate()}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportReportsToPdf(
  reports: MonitoringReport[],
  options?: { filterLabel?: string },
): Promise<void> {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 297 mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 210 mm
  const marginX = 10;
  const contentW = pageWidth - marginX * 2; // 277 mm

  // Preload up to 3 embedded documentation images per row and their natural dimensions
  const imageMetaList = await Promise.all(
    reports.map(async (r) => {
      const thumbs = getReportThumbs(r);
      const loaded = await Promise.all(
        thumbs.map(async (thumb) => {
          const fmt = getEmbeddedImageFormat(thumb);
          if (!fmt) return null;
          const dims = await loadImageDimensions(thumb);
          return { thumb, fmt, dims };
        }),
      );
      return loaded.filter(
        (x): x is { thumb: string; fmt: 'JPEG' | 'PNG' | 'WEBP'; dims: { width: number; height: number } | null } =>
          x !== null,
      );
    }),
  );

  // Official PU Navy header bar
  doc.setFillColor(11, 61, 122);
  doc.rect(marginX, 10, contentW, 11, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(
    'PANTAU BANJIR DINAS SUMBER DAYA AIR, BINA MARGA DAN BINA KONSTRUKSI KABUPATEN PASURUAN',
    pageWidth / 2,
    17,
    { align: 'center' },
  );

  // Gold subtitle bar
  doc.setFillColor(250, 204, 21);
  doc.rect(marginX, 21, contentW, 7, 'F');
  doc.setTextColor(11, 61, 122);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  const subtitleParts = [
    'TABEL LAPORAN (FORMAT A4)',
    `Dicetak ${formatNumericDate(getTodayIsoDate())}`,
    `${reports.length} baris`,
  ];
  if (options?.filterLabel?.trim()) {
    subtitleParts.push(options.filterLabel.trim());
  }
  doc.text(subtitleParts.join('  ·  '), pageWidth / 2, 25.8, { align: 'center' });

  const body = reports.map((r, index) => [
    String(index + 1),
    formatNumericDate(r.tanggal),
    r.hari,
    r.pukul,
    r.titikPantau,
    formatMeasurement(r.tinggiMukaAir, r.satuan),
    formatMeasurement(r.tinggiLimpasan, r.satuan),
    formatRetentionMinutes(r.waktuRetensiMenit),
    '', // DOKUMENTASI column contains image only — no text
    (r.dokumentasiKeterangan || '').trim(),
    r.createdByLabel,
  ]);

  autoTable(doc, {
    startY: 31,
    margin: { left: marginX, right: marginX, top: 14, bottom: 14 },
    head: [
      [
        'NO',
        'TANGGAL',
        'HARI',
        'PUKUL',
        'TITIK PANTAU',
        'TINGGI MUKA AIR',
        'TINGGI LIMPASAN / LOBERAN',
        'WAKTU RETENSI GENANGAN',
        'DOKUMENTASI',
        'KETERANGAN',
        'PENGISI',
      ],
    ],
    body,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      cellPadding: { top: 2, right: 1.8, bottom: 2, left: 1.8 },
      valign: 'middle',
    },
    headStyles: {
      fillColor: [18, 84, 161],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7,
      halign: 'center',
      valign: 'middle',
      lineColor: [11, 61, 122],
      lineWidth: 0.2,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 19, halign: 'center' },
      2: { cellWidth: 15, halign: 'left' },
      3: { cellWidth: 12, halign: 'center' },
      4: { cellWidth: 44, halign: 'left' },
      5: { cellWidth: 20, halign: 'right' },
      6: { cellWidth: 23, halign: 'right' },
      7: { cellWidth: 23, halign: 'right' },
      8: { cellWidth: 47, halign: 'center' },
      9: { cellWidth: 44, halign: 'left' },
      10: { cellWidth: 22, halign: 'left' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && imageMetaList[data.row.index]?.length > 0) {
        data.cell.styles.minCellHeight = 20;
      }
    },
    didDrawCell: (data) => {
      if (data.section !== 'body' || data.column.index !== 8) return;
      const metas = imageMetaList[data.row.index];
      if (!metas || metas.length === 0) return;
      const count = metas.length;
      const padX = 1.6;
      const padY = 1.5;
      const gap = count > 1 ? 1.2 : 0;
      const innerW = Math.max(4, data.cell.width - padX * 2);
      const slotW = (innerW - gap * (count - 1)) / count;
      const slotH = Math.max(4, data.cell.height - padY * 2);
      metas.forEach((meta, i) => {
        try {
          const fitted = meta.dims
            ? fitSizeInBox(meta.dims.width, meta.dims.height, slotW, slotH)
            : fitSizeInBox(4, 3, slotW, slotH);
          const slotStartX = data.cell.x + padX + i * (slotW + gap);
          const x = slotStartX + (slotW - fitted.width) / 2;
          const y = data.cell.y + (data.cell.height - fitted.height) / 2;
          doc.addImage(meta.thumb, meta.fmt, x, y, fitted.width, fitted.height, undefined, 'FAST');
        } catch {
          // Ignore broken image gracefully without printing text
        }
      });
    },
  });

  // Footer with page numbers on every page
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'Pantau Banjir — Dinas SDA, Bina Marga dan Bina Konstruksi Kabupaten Pasuruan',
      marginX,
      pageHeight - 6,
    );
    doc.text(
      `Halaman ${i} dari ${totalPages}`,
      pageWidth - marginX,
      pageHeight - 6,
      { align: 'right' },
    );
  }

  doc.save(`tabel-laporan-A4-${getTodayIsoDate()}.pdf`);
}
