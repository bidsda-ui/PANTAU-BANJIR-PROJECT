import type { Timestamp } from 'firebase/firestore';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export enum MeasurementUnit {
  CM = 'cm',
  M = 'm',
}

export enum UserRole {
  ADMIN = 'admin',
  PIMPINAN = 'pimpinan',
  UPT = 'upt',
  PETUGAS = 'petugas',
}

export type WorkspaceTab = 'dashboard' | 'input' | 'driveSync' | 'table' | 'locations' | 'access';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'bidsda.pasuruankab@gmail.com';
export const INTERNAL_AUTH_DOMAIN = 'sda-internal.app';

export const HARI_INDONESIA = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
] as const;

export type HariIndonesia = (typeof HARI_INDONESIA)[number];

// Synced verbatim with firebase-blueprint.json
export const BLUEPRINT_LIMITS = {
  ID_MAX: 128,
  ID_PATTERN: /^[a-zA-Z0-9_\-]+$/,
  DISPLAY_NAME_MAX: 100,
  EMAIL_MIN: 3,
  EMAIL_MAX: 200,
  USERNAME_MIN: 3,
  USERNAME_MAX: 40,
  USERNAME_PATTERN: /^[a-z0-9._\-]+$/,
  PASSWORD_MIN: 10,
  PASSWORD_MAX: 128,
  PHOTO_URL_MAX: 500,
  SLOT_ID_MAX: 40,
  SLOT_LABEL_MAX: 60,
  OFFICER_NAME_MAX: 80,
  DATE_PATTERN: /^\d{4}-\d{2}-\d{2}$/,
  TIME_PATTERN: /^([01]\d|2[0-3]):[0-5]\d$/,
  TITIK_PANTAU_MIN: 1,
  TITIK_PANTAU_MAX: 120,
  MEASUREMENT_MIN: 0,
  MEASUREMENT_MAX: 100000,
  DOK_URL_MAX: 500,
  DOK_URL_PATTERN: /^(|https?:\/\/.*)$/,
  DOK_KET_MAX: 500,
  DOK_THUMB_MAX: 120000,
  DOK_PHOTOS_MAX: 3,
  AVATAR_THUMB_MAX: 60000,
  PIN_NAME_MAX: 120,
  PIN_DESC_MAX: 300,
  PIN_FOLDER_MAX: 80,
  PIN_SOURCE_MAX: 120,
  PIN_ORDER_MAX: 5000,
} as const;

export interface RolePermissions {
  canGrantLogin: boolean;
  canEditReports: boolean;
  canCreateReports: boolean;
  canExportExcel: boolean;
}

export const ROLE_PERMISSION_MATRIX: Record<UserRole, RolePermissions> = {
  [UserRole.ADMIN]: {
    canGrantLogin: true,
    canEditReports: true,
    canCreateReports: true,
    canExportExcel: true,
  },
  [UserRole.PIMPINAN]: {
    canGrantLogin: false,
    canEditReports: false,
    canCreateReports: false,
    canExportExcel: true,
  },
  [UserRole.UPT]: {
    canGrantLogin: false,
    canEditReports: true,
    canCreateReports: true,
    canExportExcel: true,
  },
  [UserRole.PETUGAS]: {
    canGrantLogin: false,
    canEditReports: false,
    canCreateReports: true,
    canExportExcel: false,
  },
};

export const ROLE_LABELS: Record<UserRole, string> = {
  [UserRole.ADMIN]: 'Admin',
  [UserRole.PIMPINAN]: 'Pimpinan',
  [UserRole.UPT]: 'UPT',
  [UserRole.PETUGAS]: 'Petugas',
};

export interface AccessSlot {
  slotId: string;
  slotLabel: string;
  defaultUsername: string;
  role: UserRole;
  group: 'admin' | 'pimpinan' | 'upt' | 'petugas';
}

// 63 accounts: 1 ADMIN, 1 PIMPINAN, 4 UPT, and 57 PETUGAS matching TABEL AKSES APLIKASI
export const ACCESS_SLOTS: AccessSlot[] = [
  { slotId: 'admin', slotLabel: 'ADMIN', defaultUsername: 'admin', role: UserRole.ADMIN, group: 'admin' },
  { slotId: 'pimpinan', slotLabel: 'PIMPINAN', defaultUsername: 'pimpinan', role: UserRole.PIMPINAN, group: 'pimpinan' },
  { slotId: 'upt_purwosari', slotLabel: 'UPT PURWOSARI', defaultUsername: 'upt.purwosari', role: UserRole.UPT, group: 'upt' },
  { slotId: 'upt_pandaan', slotLabel: 'UPT PANDAAN', defaultUsername: 'upt.pandaan', role: UserRole.UPT, group: 'upt' },
  { slotId: 'upt_kejayan', slotLabel: 'UPT KEJAYAN', defaultUsername: 'upt.kejayan', role: UserRole.UPT, group: 'upt' },
  { slotId: 'upt_grati', slotLabel: 'UPT GRATI', defaultUsername: 'upt.grati', role: UserRole.UPT, group: 'upt' },
  ...Array.from({ length: 57 }, (_, i) => {
    const num = i + 1;
    return {
      slotId: `petugas_${num}`,
      slotLabel: `PETUGAS ${num}`,
      defaultUsername: `petugas${num}`,
      role: UserRole.PETUGAS,
      group: 'petugas' as const,
    };
  }),
];

export interface AccessGrant extends RolePermissions {
  id: string; // emailKey
  email: string;
  username: string;
  slotId: string;
  slotLabel: string;
  officerName?: string;
  role: UserRole;
  assignedStation?: string;
  assignedStations?: string[];
  avatarThumb?: string;
  active: boolean;
  assignedBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface MonitoringReport {
  id: string;
  createdByUid: string;
  createdByLabel: string;
  tanggal: string; // YYYY-MM-DD
  hari: HariIndonesia;
  pukul: string; // HH:MM
  titikPantau: string;
  tinggiMukaAir: number;
  tinggiLimpasan: number;
  waktuRetensiMenit?: number;
  satuan: MeasurementUnit;
  dokumentasiUrl: string;
  dokumentasiKeterangan: string;
  dokumentasiThumb?: string;
  dokumentasiThumbs?: string[];
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ReportDraftInput {
  tanggal: string;
  hari: HariIndonesia;
  pukul: string;
  titikPantau: string;
  tinggiMukaAir: number;
  tinggiLimpasan: number;
  waktuRetensiMenit: number;
  satuan: MeasurementUnit;
  dokumentasiUrl: string;
  dokumentasiKeterangan: string;
  dokumentasiThumb?: string;
  dokumentasiThumbs?: string[];
}

export interface AppConfig {
  gdriveFolderUrl: string;
  updatedBy: string;
  updatedAt?: Timestamp | null;
}

export interface StationPin {
  id: string;
  name: string;
  lat: number;
  lng: number;
  description: string;
  folder: string;
  sourceFile: string;
  order: number;
  updatedBy: string;
  updatedAt?: Timestamp | null;
}

export interface StationPinInput {
  name: string;
  lat: number;
  lng: number;
  description: string;
  folder: string;
  sourceFile: string;
}

export const DEFAULT_PASURUAN_STATIONS: string[] = [
  'Sungai Welang - Kraton',
  'Sungai Rejoso - Winongan',
  'Sungai Kedunglarangan - Bangil',
  'Sungai Petung - Pasuruan',
  'Sungai Gembong - Pasuruan',
  'Bendung Utama Purwosari',
  'Pos Pantau Pandaan',
  'Saluran Kejayan Selatan',
  'Pintu Air Grati',
];

export interface SampleReportSeed {
  daysAgo: number;
  pukul: string;
  titikPantau: string;
  tinggiMukaAir: number;
  tinggiLimpasan: number;
  waktuRetensiMenit: number;
  satuan: MeasurementUnit;
  dokumentasiUrl: string;
  dokumentasiKeterangan: string;
}

export const SAMPLE_REPORTS: SampleReportSeed[] = [
  {
    daysAgo: 2,
    pukul: '06:30',
    titikPantau: 'Bendung Utama Purwosari',
    tinggiMukaAir: 1.45,
    tinggiLimpasan: 0,
    waktuRetensiMenit: 0,
    satuan: MeasurementUnit.M,
    dokumentasiUrl: '',
    dokumentasiKeterangan: 'Aliran normal, pintu air terbuka sebagian',
  },
  {
    daysAgo: 1,
    pukul: '07:00',
    titikPantau: 'Pos Pantau Pandaan',
    tinggiMukaAir: 1.85,
    tinggiLimpasan: 0.12,
    waktuRetensiMenit: 45,
    satuan: MeasurementUnit.M,
    dokumentasiUrl: '',
    dokumentasiKeterangan: 'Limpasan tipis di sisi timur setelah hujan malam',
  },
  {
    daysAgo: 1,
    pukul: '14:15',
    titikPantau: 'Bendung Utama Purwosari',
    tinggiMukaAir: 1.62,
    tinggiLimpasan: 0.05,
    waktuRetensiMenit: 25,
    satuan: MeasurementUnit.M,
    dokumentasiUrl: '',
    dokumentasiKeterangan: 'Debit mulai surut menjelang sore',
  },
  {
    daysAgo: 0,
    pukul: '07:00',
    titikPantau: 'Saluran Kejayan Selatan',
    tinggiMukaAir: 1.18,
    tinggiLimpasan: 0,
    waktuRetensiMenit: 0,
    satuan: MeasurementUnit.M,
    dokumentasiUrl: '',
    dokumentasiKeterangan: 'Kondisi aman dan lancar',
  },
  {
    daysAgo: 0,
    pukul: '09:30',
    titikPantau: 'Pintu Air Grati',
    tinggiMukaAir: 2.1,
    tinggiLimpasan: 0.25,
    waktuRetensiMenit: 90,
    satuan: MeasurementUnit.M,
    dokumentasiUrl: '',
    dokumentasiKeterangan: 'Perlu pemantauan berkala, terdokumentasi di lapangan',
  },
];
