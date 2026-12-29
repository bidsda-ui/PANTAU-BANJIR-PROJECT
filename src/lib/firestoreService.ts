import type { User } from 'firebase/auth';
import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  type AccessGrant,
  type AccessSlot,
  BLUEPRINT_LIMITS,
  BOOTSTRAPPED_ADMIN_EMAIL,
  type MonitoringReport,
  OperationType,
  ROLE_PERMISSION_MATRIX,
  type ReportDraftInput,
  SAMPLE_REPORTS,
  type StationPin,
  type StationPinInput,
  UserRole,
} from '../types';
import { db, handleFirestoreError, provisionUsernameAuthAccount } from './firebase';
import {
  clampMeasurement,
  emailToKey,
  extractUsernameFromEmail,
  generateSafeId,
  getDaysAgoIsoDate,
  getHariFromIsoDate,
  isSafeHttpUrl,
  normalizeUsername,
} from './validation';

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    const fallbackName = extractUsernameFromEmail(user.email || '') || 'Pengguna';
    const displayName = (user.displayName || fallbackName)
      .trim()
      .slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX);
    const email = (user.email || '').trim().slice(0, BLUEPRINT_LIMITS.EMAIL_MAX);
    const photoURL = (user.photoURL || '').trim().slice(0, BLUEPRINT_LIMITS.PHOTO_URL_MAX);

    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        email,
        photoURL,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data();
      if (
        existing.displayName !== displayName ||
        existing.email !== email ||
        existing.photoURL !== photoURL
      ) {
        await updateDoc(ref, {
          displayName,
          email,
          photoURL,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function ensureBootstrappedAdminGrant(user: User): Promise<void> {
  const email = (user.email || '').trim().toLowerCase();
  if (email !== BOOTSTRAPPED_ADMIN_EMAIL) return;
  const key = emailToKey(email);
  const path = `accessGrants/${key}`;
  try {
    const ref = doc(db, 'accessGrants', key);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const perms = ROLE_PERMISSION_MATRIX[UserRole.ADMIN];
      await setDoc(ref, {
        email,
        username: '',
        slotId: 'admin',
        slotLabel: 'ADMIN',
        role: UserRole.ADMIN,
        ...perms,
        active: true,
        assignedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data();
      if (typeof existing.username !== 'string') {
        await updateDoc(ref, {
          username: '',
          assignedBy: user.uid,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function sanitizeStationList(raw: string | string[] | undefined): string[] {
  const arr = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of arr) {
    const clean = item.trim().slice(0, BLUEPRINT_LIMITS.TITIK_PANTAU_MAX);
    if (!clean) continue;
    const key = clean.toLowerCase().replace(/\s+/g, ' ');
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
    if (result.length >= 60) break;
  }
  return result;
}

export function sanitizeOfficerName(raw?: string): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ').slice(0, BLUEPRINT_LIMITS.OFFICER_NAME_MAX);
}

export async function createUsernameAccountForSlot(
  adminUid: string,
  slot: AccessSlot,
  rawUsername: string,
  password: string,
  active: boolean,
  previousGrantForSlot?: AccessGrant | null,
  assignedStations: string[] | string = [],
  rawOfficerName?: string,
  rawAvatarThumb?: string,
): Promise<{ username: string; email: string }> {
  const username = normalizeUsername(rawUsername);
  // Provision Auth user FIRST via secondary Firebase App so Admin session stays intact.
  // Password is NEVER persisted in Firestore.
  const internalEmail = await provisionUsernameAuthAccount(username, password);
  const key = emailToKey(internalEmail);
  const path = `accessGrants/${key}`;
  const perms = ROLE_PERMISSION_MATRIX[slot.role];
  const stationList = sanitizeStationList(assignedStations);
  const primaryStation = stationList[0] ?? '';
  const hasOfficerName = rawOfficerName !== undefined;
  const cleanOfficerName = sanitizeOfficerName(rawOfficerName);
  const hasAvatarUpdate = rawAvatarThumb !== undefined;
  const cleanAvatar = hasAvatarUpdate ? sanitizeAvatarThumb(rawAvatarThumb) : '';
  if (hasAvatarUpdate && rawAvatarThumb.trim() && !cleanAvatar) {
    throw new Error('Format atau ukuran foto profil tidak valid. Gunakan gambar JPG/PNG/WebP yang lebih kecil.');
  }

  try {
    if (
      previousGrantForSlot &&
      previousGrantForSlot.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL
    ) {
      throw new Error('Akun Admin Utama tidak dapat diganti atau dihapus.');
    }
    if (previousGrantForSlot && previousGrantForSlot.id !== key) {
      await deleteDoc(doc(db, 'accessGrants', previousGrantForSlot.id));
    }

    const ref = doc(db, 'accessGrants', key);
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        username,
        slotId: slot.slotId,
        slotLabel: slot.slotLabel,
        ...(hasOfficerName ? { officerName: cleanOfficerName } : {}),
        role: slot.role,
        assignedStation: primaryStation,
        assignedStations: stationList,
        ...(hasAvatarUpdate ? { avatarThumb: cleanAvatar } : {}),
        ...perms,
        active,
        assignedBy: adminUid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        email: internalEmail,
        username,
        slotId: slot.slotId,
        slotLabel: slot.slotLabel,
        officerName: cleanOfficerName,
        role: slot.role,
        assignedStation: primaryStation,
        assignedStations: stationList,
        avatarThumb: cleanAvatar,
        ...perms,
        active,
        assignedBy: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return { username, email: internalEmail };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function assignEmailToSlot(
  adminUid: string,
  slot: AccessSlot,
  rawEmail: string,
  active: boolean,
  previousGrantForSlot?: AccessGrant | null,
  assignedStations: string[] | string = [],
): Promise<void> {
  const email = rawEmail.trim().toLowerCase();
  const key = emailToKey(email);
  const path = `accessGrants/${key}`;
  const perms = ROLE_PERMISSION_MATRIX[slot.role];
  const stationList = sanitizeStationList(assignedStations);
  const primaryStation = stationList[0] ?? '';

  try {
    if (
      previousGrantForSlot &&
      previousGrantForSlot.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL &&
      email !== BOOTSTRAPPED_ADMIN_EMAIL
    ) {
      throw new Error('Akun Admin Utama tidak dapat diganti atau dihapus.');
    }
    if (previousGrantForSlot && previousGrantForSlot.id !== key) {
      await deleteDoc(doc(db, 'accessGrants', previousGrantForSlot.id));
    }

    const ref = doc(db, 'accessGrants', key);
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        username: '',
        slotId: slot.slotId,
        slotLabel: slot.slotLabel,
        role: slot.role,
        assignedStation: primaryStation,
        assignedStations: stationList,
        ...perms,
        active,
        assignedBy: adminUid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        email,
        username: '',
        slotId: slot.slotId,
        slotLabel: slot.slotLabel,
        role: slot.role,
        assignedStation: primaryStation,
        assignedStations: stationList,
        ...perms,
        active,
        assignedBy: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function toggleAccessGrantActive(
  adminUid: string,
  grant: AccessGrant,
  nextActive: boolean,
): Promise<void> {
  const path = `accessGrants/${grant.id}`;
  try {
    await updateDoc(doc(db, 'accessGrants', grant.id), {
      username: typeof grant.username === 'string' ? grant.username : '',
      active: nextActive,
      assignedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateAccessGrantStations(
  adminUid: string,
  grant: AccessGrant,
  rawStations: string[] | string,
): Promise<string[]> {
  const path = `accessGrants/${grant.id}`;
  const stationList = sanitizeStationList(rawStations);
  const primaryStation = stationList[0] ?? '';
  try {
    await updateDoc(doc(db, 'accessGrants', grant.id), {
      assignedStation: primaryStation,
      assignedStations: stationList,
      assignedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
    return stationList;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function sanitizeAvatarThumb(raw?: string): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length > BLUEPRINT_LIMITS.AVATAR_THUMB_MAX) return '';
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) return '';
  return trimmed;
}

export async function updateAccessGrantAvatar(
  adminUid: string,
  grant: AccessGrant,
  rawAvatar: string,
): Promise<string> {
  const path = `accessGrants/${grant.id}`;
  const cleanAvatar = sanitizeAvatarThumb(rawAvatar);
  if (rawAvatar.trim() && !cleanAvatar) {
    throw new Error('Format atau ukuran foto profil tidak valid. Gunakan gambar JPG/PNG/WebP yang lebih kecil.');
  }
  try {
    await updateDoc(doc(db, 'accessGrants', grant.id), {
      avatarThumb: cleanAvatar,
      assignedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
    return cleanAvatar;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateAccessGrantOfficerName(
  adminUid: string,
  grant: AccessGrant,
  rawOfficerName: string,
): Promise<string> {
  const path = `accessGrants/${grant.id}`;
  const cleanName = sanitizeOfficerName(rawOfficerName);
  try {
    await updateDoc(doc(db, 'accessGrants', grant.id), {
      officerName: cleanName,
      assignedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
    return cleanName;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function revokeAccessGrant(grantId: string): Promise<void> {
  if (grantId === emailToKey(BOOTSTRAPPED_ADMIN_EMAIL)) {
    throw new Error('Akun Admin Utama tidak dapat dicabut atau dihapus.');
  }
  const path = `accessGrants/${grantId}`;
  try {
    await deleteDoc(doc(db, 'accessGrants', grantId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface BatchUsernameCredential {
  slot: AccessSlot;
  username: string;
  password: string;
}

export interface BatchProvisionResult {
  created: BatchUsernameCredential[];
  failed: { slotLabel: string; username: string; reason: string }[];
}

export async function registerBatchUsernameAccounts(
  adminUid: string,
  items: BatchUsernameCredential[],
  translateError: (err: unknown) => string,
): Promise<BatchProvisionResult> {
  const created: BatchUsernameCredential[] = [];
  const failed: { slotLabel: string; username: string; reason: string }[] = [];

  for (const item of items.slice(0, 63)) {
    const cleanUsername = normalizeUsername(item.username);
    try {
      const internalEmail = await provisionUsernameAuthAccount(cleanUsername, item.password);
      const key = emailToKey(internalEmail);
      const perms = ROLE_PERMISSION_MATRIX[item.slot.role];
      await setDoc(doc(db, 'accessGrants', key), {
        email: internalEmail,
        username: cleanUsername,
        slotId: item.slot.slotId,
        slotLabel: item.slot.slotLabel,
        role: item.slot.role,
        ...perms,
        active: true,
        assignedBy: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      created.push({
        slot: item.slot,
        username: cleanUsername,
        password: item.password,
      });
    } catch (err) {
      failed.push({
        slotLabel: item.slot.slotLabel,
        username: cleanUsername,
        reason: translateError(err),
      });
    }
  }

  return { created, failed };
}

function sanitizeThumbs(
  thumbs: string[] | undefined,
  fallbackSingle: string | undefined,
): string[] {
  const source =
    Array.isArray(thumbs) && thumbs.length > 0
      ? thumbs
      : fallbackSingle
        ? [fallbackSingle]
        : [];
  const valid: string[] = [];
  for (const item of source) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (trimmed.length > BLUEPRINT_LIMITS.DOK_THUMB_MAX) continue;
    if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) continue;
    valid.push(trimmed);
    if (valid.length >= BLUEPRINT_LIMITS.DOK_PHOTOS_MAX) break;
  }
  return valid;
}

export async function createReport(
  uid: string,
  createdByLabel: string,
  input: ReportDraftInput,
): Promise<string> {
  const reportId = generateSafeId('rpt');
  const path = `reports/${reportId}`;
  const validThumbs = sanitizeThumbs(input.dokumentasiThumbs, input.dokumentasiThumb);
  try {
    await setDoc(doc(db, 'reports', reportId), {
      createdByUid: uid,
      createdByLabel: createdByLabel.trim().slice(0, BLUEPRINT_LIMITS.SLOT_LABEL_MAX) || 'PETUGAS',
      tanggal: input.tanggal,
      hari: input.hari || getHariFromIsoDate(input.tanggal),
      pukul: input.pukul,
      titikPantau: input.titikPantau.trim().slice(0, BLUEPRINT_LIMITS.TITIK_PANTAU_MAX),
      tinggiMukaAir: clampMeasurement(input.tinggiMukaAir),
      tinggiLimpasan: clampMeasurement(input.tinggiLimpasan),
      waktuRetensiMenit: clampMeasurement(input.waktuRetensiMenit),
      satuan: input.satuan,
      dokumentasiUrl: input.dokumentasiUrl.trim().slice(0, BLUEPRINT_LIMITS.DOK_URL_MAX),
      dokumentasiKeterangan: input.dokumentasiKeterangan.trim().slice(0, BLUEPRINT_LIMITS.DOK_KET_MAX),
      dokumentasiThumb: validThumbs[0] ?? '',
      dokumentasiThumbs: validThumbs,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return reportId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateReport(reportId: string, input: ReportDraftInput): Promise<void> {
  const path = `reports/${reportId}`;
  const hasThumbUpdate =
    input.dokumentasiThumbs !== undefined || input.dokumentasiThumb !== undefined;
  const validThumbs = hasThumbUpdate
    ? sanitizeThumbs(input.dokumentasiThumbs, input.dokumentasiThumb)
    : [];
  try {
    await updateDoc(doc(db, 'reports', reportId), {
      tanggal: input.tanggal,
      hari: input.hari || getHariFromIsoDate(input.tanggal),
      pukul: input.pukul,
      titikPantau: input.titikPantau.trim().slice(0, BLUEPRINT_LIMITS.TITIK_PANTAU_MAX),
      tinggiMukaAir: clampMeasurement(input.tinggiMukaAir),
      tinggiLimpasan: clampMeasurement(input.tinggiLimpasan),
      waktuRetensiMenit: clampMeasurement(input.waktuRetensiMenit),
      satuan: input.satuan,
      dokumentasiUrl: input.dokumentasiUrl.trim().slice(0, BLUEPRINT_LIMITS.DOK_URL_MAX),
      dokumentasiKeterangan: input.dokumentasiKeterangan.trim().slice(0, BLUEPRINT_LIMITS.DOK_KET_MAX),
      ...(hasThumbUpdate
        ? {
            dokumentasiThumb: validThumbs[0] ?? '',
            dokumentasiThumbs: validThumbs,
          }
        : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateReportDocumentationUrl(
  reportId: string,
  rawUrl: string,
): Promise<void> {
  const trimmed = rawUrl.trim().slice(0, BLUEPRINT_LIMITS.DOK_URL_MAX);
  if (trimmed && !isSafeHttpUrl(trimmed)) {
    throw new Error('Tautan dokumentasi harus berupa URL http:// atau https:// yang valid.');
  }
  const path = `reports/${reportId}`;
  try {
    await updateDoc(doc(db, 'reports', reportId), {
      dokumentasiUrl: trimmed,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveGdriveFolderUrl(
  adminUid: string,
  rawUrl: string,
): Promise<void> {
  const trimmed = rawUrl.trim().slice(0, BLUEPRINT_LIMITS.DOK_URL_MAX);
  if (trimmed && !isSafeHttpUrl(trimmed)) {
    throw new Error('Tautan folder Google Drive harus berupa URL http:// atau https:// yang valid.');
  }
  const path = 'settings/appConfig';
  try {
    await setDoc(doc(db, 'settings', 'appConfig'), {
      gdriveFolderUrl: trimmed,
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function makeDeterministicPinId(name: string, index: number): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  const safeBase = slug || `titik_${index + 1}`;
  return `pin_${String(index + 1).padStart(3, '0')}_${safeBase}`.slice(0, BLUEPRINT_LIMITS.ID_MAX);
}

function normalizePinNameKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

export async function replaceStationPins(
  adminUid: string,
  existingPins: StationPin[],
  newPins: StationPinInput[],
): Promise<number> {
  const path = 'stationPins';
  try {
    // Chunk writes to stay safely under Firestore's 500 ops/batch limit
    const ops: Array<{ type: 'delete'; id: string } | { type: 'set'; id: string; data: Record<string, unknown> }> = [];
    existingPins.forEach((p) => {
      ops.push({ type: 'delete', id: p.id });
    });
    newPins.slice(0, 500).forEach((pin, idx) => {
      const id = makeDeterministicPinId(pin.name, idx);
      ops.push({
        type: 'set',
        id,
        data: {
          name: pin.name.trim().slice(0, BLUEPRINT_LIMITS.PIN_NAME_MAX),
          lat: Number(pin.lat.toFixed(6)),
          lng: Number(pin.lng.toFixed(6)),
          description: pin.description.trim().slice(0, BLUEPRINT_LIMITS.PIN_DESC_MAX),
          folder: pin.folder.trim().slice(0, BLUEPRINT_LIMITS.PIN_FOLDER_MAX),
          sourceFile: pin.sourceFile.trim().slice(0, BLUEPRINT_LIMITS.PIN_SOURCE_MAX),
          order: Math.min(idx, BLUEPRINT_LIMITS.PIN_ORDER_MAX),
          updatedBy: adminUid,
          updatedAt: serverTimestamp(),
        },
      });
    });

    for (let i = 0; i < ops.length; i += 400) {
      const batch = writeBatch(db);
      for (const op of ops.slice(i, i + 400)) {
        const ref = doc(db, 'stationPins', op.id);
        if (op.type === 'delete') batch.delete(ref);
        else batch.set(ref, op.data);
      }
      await batch.commit();
    }
    return Math.min(newPins.length, 500);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function mergeStationPins(
  adminUid: string,
  existingPins: StationPin[],
  incomingPins: StationPinInput[],
): Promise<{ added: number; updated: number }> {
  const path = 'stationPins';
  try {
    const existingByName = new Map<string, StationPin>();
    let maxOrder = -1;
    for (const p of existingPins) {
      existingByName.set(normalizePinNameKey(p.name), p);
      if (p.order > maxOrder) maxOrder = p.order;
    }

    const ops: Array<{ id: string; data: Record<string, unknown> }> = [];
    let added = 0;
    let updated = 0;

    for (const pin of incomingPins.slice(0, 500)) {
      const key = normalizePinNameKey(pin.name);
      const match = existingByName.get(key);
      if (match) {
        ops.push({
          id: match.id,
          data: {
            name: pin.name.trim().slice(0, BLUEPRINT_LIMITS.PIN_NAME_MAX),
            lat: Number(pin.lat.toFixed(6)),
            lng: Number(pin.lng.toFixed(6)),
            description: pin.description.trim().slice(0, BLUEPRINT_LIMITS.PIN_DESC_MAX),
            folder: pin.folder.trim().slice(0, BLUEPRINT_LIMITS.PIN_FOLDER_MAX),
            sourceFile: pin.sourceFile.trim().slice(0, BLUEPRINT_LIMITS.PIN_SOURCE_MAX),
            order: match.order,
            updatedBy: adminUid,
            updatedAt: serverTimestamp(),
          },
        });
        updated += 1;
      } else {
        maxOrder += 1;
        const id = generateSafeId('pin');
        ops.push({
          id,
          data: {
            name: pin.name.trim().slice(0, BLUEPRINT_LIMITS.PIN_NAME_MAX),
            lat: Number(pin.lat.toFixed(6)),
            lng: Number(pin.lng.toFixed(6)),
            description: pin.description.trim().slice(0, BLUEPRINT_LIMITS.PIN_DESC_MAX),
            folder: pin.folder.trim().slice(0, BLUEPRINT_LIMITS.PIN_FOLDER_MAX),
            sourceFile: pin.sourceFile.trim().slice(0, BLUEPRINT_LIMITS.PIN_SOURCE_MAX),
            order: Math.min(maxOrder, BLUEPRINT_LIMITS.PIN_ORDER_MAX),
            updatedBy: adminUid,
            updatedAt: serverTimestamp(),
          },
        });
        added += 1;
      }
    }

    for (let i = 0; i < ops.length; i += 400) {
      const batch = writeBatch(db);
      for (const op of ops.slice(i, i + 400)) {
        batch.set(doc(db, 'stationPins', op.id), op.data);
      }
      await batch.commit();
    }

    return { added, updated };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function clearAllStationPins(existingPins: StationPin[]): Promise<void> {
  const path = 'stationPins';
  try {
    for (let i = 0; i < existingPins.length; i += 400) {
      const batch = writeBatch(db);
      for (const p of existingPins.slice(i, i + 400)) {
        batch.delete(doc(db, 'stationPins', p.id));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteStationPin(pinId: string): Promise<void> {
  const path = `stationPins/${pinId}`;
  try {
    await deleteDoc(doc(db, 'stationPins', pinId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteReport(reportId: string): Promise<void> {
  const path = `reports/${reportId}`;
  try {
    await deleteDoc(doc(db, 'reports', reportId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function bulkDeleteReports(reportIds: string[]): Promise<void> {
  const path = 'reports';
  try {
    const batch = writeBatch(db);
    reportIds.slice(0, 100).forEach((id) => {
      batch.delete(doc(db, 'reports', id));
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedSampleReports(
  uid: string,
  createdByLabel: string,
): Promise<number> {
  const path = 'reports';
  try {
    const batch = writeBatch(db);
    SAMPLE_REPORTS.forEach((sample) => {
      const reportId = generateSafeId('rpt');
      const tanggal = getDaysAgoIsoDate(sample.daysAgo);
      batch.set(doc(db, 'reports', reportId), {
        createdByUid: uid,
        createdByLabel: createdByLabel.slice(0, BLUEPRINT_LIMITS.SLOT_LABEL_MAX),
        tanggal,
        hari: getHariFromIsoDate(tanggal),
        pukul: sample.pukul,
        titikPantau: sample.titikPantau,
        tinggiMukaAir: sample.tinggiMukaAir,
        tinggiLimpasan: sample.tinggiLimpasan,
        waktuRetensiMenit: sample.waktuRetensiMenit,
        satuan: sample.satuan,
        dokumentasiUrl: sample.dokumentasiUrl,
        dokumentasiKeterangan: sample.dokumentasiKeterangan,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
    return SAMPLE_REPORTS.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export type ReportSortKey =
  | 'tanggal'
  | 'titikPantau'
  | 'tinggiMukaAir'
  | 'tinggiLimpasan'
  | 'waktuRetensiMenit';

export function sortReportsClient(
  reports: MonitoringReport[],
  sortBy: ReportSortKey,
  sortDir: 'asc' | 'desc',
): MonitoringReport[] {
  const copy = [...reports];
  copy.sort((a, b) => {
    let cmp = 0;
    if (sortBy === 'tanggal') {
      cmp = a.tanggal.localeCompare(b.tanggal);
      if (cmp === 0) cmp = a.pukul.localeCompare(b.pukul);
    } else if (sortBy === 'titikPantau') {
      cmp = a.titikPantau.localeCompare(b.titikPantau, 'id');
    } else if (sortBy === 'waktuRetensiMenit') {
      cmp = (a.waktuRetensiMenit ?? 0) - (b.waktuRetensiMenit ?? 0);
    } else {
      const av = a.satuan === 'm' ? a[sortBy] * 100 : a[sortBy];
      const bv = b.satuan === 'm' ? b[sortBy] * 100 : b[sortBy];
      cmp = av - bv;
    }
    return sortDir === 'asc' ? cmp : -cmp;
  });
  return copy;
}
