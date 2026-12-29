import { getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type UserCredential,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { OperationType } from '../types';
import { isInternalAuthEmail, normalizeUsername, usernameToInternalEmail } from './validation';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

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
    return 'Password terlalu lemah. Gunakan minimal 8 karakter dengan kombinasi huruf dan angka.';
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
  return signInWithPopup(auth, googleProvider);
}

export async function signInWithUsernamePassword(
  username: string,
  password: string,
): Promise<UserCredential> {
  const internalEmail = usernameToInternalEmail(normalizeUsername(username));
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
  return signOut(auth);
}
