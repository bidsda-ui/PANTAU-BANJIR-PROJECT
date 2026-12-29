import { getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type UserCredential,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { OperationType } from '../types';
import {
  isInternalAuthEmail,
  isValidUsername,
  normalizeUsername,
  usernameToInternalEmail,
  validateStrongPassword,
} from './validation';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const GOOGLE_DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.file'] as const;

export const googleProvider = new GoogleAuthProvider();
GOOGLE_DRIVE_SCOPES.forEach((scope) => googleProvider.addScope(scope));
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Strictly in-memory OAuth access token cache (never persisted to web storage).
let cachedDriveAccessToken: string | null = null;
let cachedDriveTokenUid: string | null = null;

onAuthStateChanged(auth, (currentUser) => {
  if (!currentUser || (cachedDriveTokenUid && currentUser.uid !== cachedDriveTokenUid)) {
    cachedDriveAccessToken = null;
    cachedDriveTokenUid = null;
  }
});

export function getDriveAccessToken(): string | null {
  if (!auth.currentUser || cachedDriveTokenUid !== auth.currentUser.uid) {
    return null;
  }
  return cachedDriveAccessToken;
}

export function clearDriveAccessToken(): void {
  cachedDriveAccessToken = null;
  cachedDriveTokenUid = null;
}

export function isCurrentUserGoogleAccount(): boolean {
  const user = auth.currentUser;
  if (!user) return false;
  return user.providerData.some((p) => p.providerId === 'google.com');
}

const SECONDARY_APP_NAME = 'adminProvisioner';

function getSecondaryAuth() {
  const existing = getApps().find((a) => a.name === SECONDARY_APP_NAME);
  const secondaryApp = existing ?? initializeApp(firebaseConfig, SECONDARY_APP_NAME);
  return getAuth(secondaryApp);
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const safeEmail = (email?: string | null) =>
    email && isInternalAuthEmail(email) ? '[internal-account]' : email;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: safeEmail(auth.currentUser?.email),
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: safeEmail(provider.email),
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function translateAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const msg = error instanceof Error ? error.message : String(error);

  if (code === 'auth/operation-not-allowed' || msg.includes('operation-not-allowed')) {
    return 'Fitur login Username & Password (Email/Password) belum diaktifkan di Firebase Console. Aktifkan di Authentication → Sign-in method → Email/Password.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return 'Username atau password salah. Periksa kembali huruf kecil/besar atau hubungi Admin.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'Username ini sudah pernah dipakai pada sistem autentikasi. Gunakan username lain (misalnya tambahkan angka di belakang).';
  }
  if (code === 'auth/weak-password') {
    return 'Password terlalu lemah. Gunakan minimal 10 karakter dengan kombinasi huruf besar, huruf kecil, dan angka.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Terlalu banyak percobaan masuk gagal. Silakan tunggu beberapa menit lalu coba kembali.';
  }
  if (code === 'auth/user-disabled') {
    return 'Akun ini sedang dinonaktifkan. Hubungi Admin.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Jendela login Google ditutup sebelum selesai.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'Domain aplikasi ini belum ditambahkan ke Authorized Domains di Firebase Console (Authentication → Settings).';
  }
  if (code === 'auth/network-request-failed') {
    return 'Koneksi internet bermasalah. Periksa jaringan lalu coba lagi.';
  }
  return 'Autentikasi gagal. Periksa kembali data masuk Anda atau coba beberapa saat lagi.';
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Konfigurasi Firebase belum terhubung atau perangkat sedang luring.');
    }
  }
}

export async function signInWithGoogle() {
  const result = await signInWithPopup(auth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (credential?.accessToken) {
    cachedDriveAccessToken = credential.accessToken;
    cachedDriveTokenUid = result.user.uid;
  }
  return result;
}

/**
 * Ensures an in-memory Google Drive access token is available for the active
 * Google-authenticated user, prompting a popup only when needed.
 */
export async function ensureDriveAccessToken(forceRefresh = false): Promise<string> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Silakan masuk dengan akun Google terlebih dahulu.');
  }
  if (!forceRefresh && cachedDriveAccessToken && cachedDriveTokenUid === currentUser.uid) {
    return cachedDriveAccessToken;
  }
  if (!isCurrentUserGoogleAccount()) {
    throw new Error(
      'Upload otomatis ke Google Drive memerlukan akun Google (Admin). Akun username/password dapat menggunakan tombol Unduh.',
    );
  }
  const driveProvider = new GoogleAuthProvider();
  GOOGLE_DRIVE_SCOPES.forEach((scope) => driveProvider.addScope(scope));
  driveProvider.setCustomParameters({
    prompt: 'consent',
    ...(currentUser.email ? { login_hint: currentUser.email } : {}),
  });
  const result = await reauthenticateWithPopup(currentUser, driveProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Tidak dapat memperoleh izin akses Google Drive. Silakan coba lagi.');
  }
  cachedDriveAccessToken = credential.accessToken;
  cachedDriveTokenUid = result.user.uid;
  return cachedDriveAccessToken;
}

export async function signInWithUsernamePassword(
  username: string,
  password: string,
): Promise<UserCredential> {
  const cleanUsername = normalizeUsername(username);
  if (!isValidUsername(cleanUsername) || !password) {
    throw new Error('Username atau password salah. Periksa kembali huruf kecil/besar atau hubungi Admin.');
  }
  const internalEmail = usernameToInternalEmail(cleanUsername);
  return signInWithEmailAndPassword(auth, internalEmail, password);
}

/**
 * Provisions a new Firebase Auth user using a secondary app instance so the
 * currently logged-in Admin session is never interrupted or replaced.
 */
export async function provisionUsernameAuthAccount(
  username: string,
  password: string,
): Promise<string> {
  const cleanUsername = normalizeUsername(username);
  if (!isValidUsername(cleanUsername)) {
    throw new Error('Format username tidak valid.');
  }
  const pwCheck = validateStrongPassword(password, cleanUsername);
  if (!pwCheck.valid) {
    throw new Error(pwCheck.reason || 'Password belum memenuhi standar keamanan.');
  }
  const internalEmail = usernameToInternalEmail(cleanUsername);
  const secondaryAuth = getSecondaryAuth();
  try {
    await createUserWithEmailAndPassword(secondaryAuth, internalEmail, password);
    return internalEmail;
  } finally {
    await signOut(secondaryAuth).catch(() => {
      // Ignore cleanup sign-out failures on secondary auth instance
    });
  }
}

export async function signOutUser() {
  clearDriveAccessToken();
  return signOut(auth);
}
