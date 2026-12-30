import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { BrandLogos } from './components/BrandLogos';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  BarChart3,
  ClipboardPlus,
  CloudUpload,
  Download,
  Lock,
  LogOut,
  MapPin,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Printer,
  ShieldCheck,
  Table2,
  X,
} from 'lucide-react';
import {
  auth,
  clearDriveAccessToken,
  db,
  ensureDriveAccessToken,
  handleFirestoreError,
  signInWithGoogle,
  signInWithUsernamePassword,
  signOutUser,
  testConnection,
  translateAuthError,
} from './lib/firebase';
import {
  DEFAULT_GDRIVE_FOLDER_URL,
  DriveApiError,
  findOrCreateAppDriveFolder,
  resolveTargetDriveFolder,
  uploadPhotoToDrive,
} from './lib/googleDrive';
import {
  assignEmailToSlot,
  type BatchUsernameCredential,
  bulkDeleteReports,
  clearAllStationPins,
  createReport,
  createUsernameAccountForSlot,
  deleteReport,
  deleteStationPin,
  ensureBootstrappedAdminGrant,
  ensureUserProfile,
  mergeStationPins,
  registerBatchUsernameAccounts,
  replaceStationPins,
  revokeAccessGrant,
  saveGdriveFolderUrl,
  seedSampleReports,
  toggleAccessGrantActive,
  updateAccessGrantAvatar,
  updateAccessGrantOfficerName,
  updateAccessGrantStations,
  updateReport,
  updateReportDocumentationUrl,
} from './lib/firestoreService';
import {
  emailToKey,
  exportReportsToExcel,
  exportReportsToPdf,
  extractUsernameFromEmail,
  getCurrentTimeHHMM,
  getHariFromIsoDate,
  getReportThumbs,
  getTodayIsoDate,
  isSafeHttpUrl,
} from './lib/validation';
import {
  type AccessGrant,
  type AccessSlot,
  type AppConfig,
  BOOTSTRAPPED_ADMIN_EMAIL,
  MeasurementUnit,
  type MonitoringReport,
  OperationType,
  ROLE_LABELS,
  ROLE_PERMISSION_MATRIX,
  type ReportDraftInput,
  type RolePermissions,
  type StationPin,
  type StationPinInput,
  UserRole,
  type WorkspaceTab,
} from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SignInView } from './components/SignInView';
import { ReportForm } from './components/ReportForm';
import { ReportsTable } from './components/ReportsTable';
import { ReportDetailDrawer } from './components/ReportDetailDrawer';
import { DocumentationModal } from './components/DocumentationModal';
import { GdriveFolderModal } from './components/GdriveFolderModal';
import { DriveBulkSyncView } from './components/DriveBulkSyncView';
import { LocationsSummaryView } from './components/LocationsSummaryView';
import { AccessManagerView } from './components/AccessManagerView';
import { WaterDashboard } from './components/WaterDashboard';
import { Toast, type ToastMessage } from './components/Toast';

interface ActiveSessionRole {
  resolved: boolean;
  authorized: boolean;
  inactive: boolean;
  role: UserRole | null;
  slotLabel: string;
  officerName: string;
  username: string;
  assignedStation: string;
  assignedStations: string[];
  avatarThumb: string;
  permissions: RolePermissions;
}

const NO_PERMISSIONS: RolePermissions = {
  canGrantLogin: false,
  canEditReports: false,
  canCreateReports: false,
  canExportExcel: false,
};

function WorkspaceApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [session, setSession] = useState<ActiveSessionRole>({
    resolved: false,
    authorized: false,
    inactive: false,
    role: null,
    slotLabel: '',
    officerName: '',
    username: '',
    assignedStation: '',
    assignedStations: [],
    avatarThumb: '',
    permissions: NO_PERMISSIONS,
  });

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('dashboard');
  const didSetInitialTabRef = useRef(false);
  const [reports, setReports] = useState<MonitoringReport[]>([]);
  const [reportsLoading, setReportsLoading] = useState(false);

  const [allGrants, setAllGrants] = useState<AccessGrant[]>([]);
  const [grantsLoading, setGrantsLoading] = useState(false);

  const [stationPins, setStationPins] = useState<StationPin[]>([]);

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSidebarHidden, setIsSidebarHidden] = useState(false);
  const [selectedReport, setSelectedReport] = useState<MonitoringReport | null>(null);
  const [docModalReport, setDocModalReport] = useState<MonitoringReport | null>(null);
  const [gdriveFolderUrl, setGdriveFolderUrl] = useState(DEFAULT_GDRIVE_FOLDER_URL);
  const [isGdriveModalOpen, setIsGdriveModalOpen] = useState(false);
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const [prefillDraft, setPrefillDraft] = useState<ReportDraftInput | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
    }, 60);
    return () => window.clearTimeout(timer);
  }, [isSidebarHidden]);

  useEffect(() => {
    if (!isExportMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setIsExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isExportMenuOpen]);

  const showToast = useCallback((text: string, type: 'success' | 'error' = 'success') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), type, text });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3200);
  }, []);

  useEffect(() => {
    void testConnection();
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      if (currentUser) {
        void ensureUserProfile(currentUser).catch((err) => {
          console.error('Failed syncing user profile:', err);
        });
        if (currentUser.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) {
          void ensureBootstrappedAdminGrant(currentUser).catch((err) => {
            console.error('Failed ensuring admin grant:', err);
          });
        }
      } else {
        setSession({
          resolved: false,
          authorized: false,
          inactive: false,
          role: null,
          slotLabel: '',
          officerName: '',
          username: '',
          assignedStation: '',
          assignedStations: [],
          avatarThumb: '',
          permissions: NO_PERMISSIONS,
        });
        setReports([]);
        setAllGrants([]);
        setStationPins([]);
        setGdriveFolderUrl(DEFAULT_GDRIVE_FOLDER_URL);
        setIsGdriveModalOpen(false);
        didSetInitialTabRef.current = false;
      }
    });
    return unsubscribe;
  }, []);

  const uid = user?.uid;
  const userEmail = user?.email?.trim().toLowerCase() ?? '';
  const isBootstrappedAdmin = userEmail === BOOTSTRAPPED_ADMIN_EMAIL;

  // Live listener for current user's accessGrant document
  useEffect(() => {
    if (!authReady || !uid || !userEmail) return;

    if (isBootstrappedAdmin) {
      setSession({
        resolved: true,
        authorized: true,
        inactive: false,
        role: UserRole.ADMIN,
        slotLabel: 'ADMIN',
        officerName: '',
        username: userEmail,
        assignedStation: '',
        assignedStations: [],
        avatarThumb: '',
        permissions: ROLE_PERMISSION_MATRIX[UserRole.ADMIN],
      });
      return;
    }

    const key = emailToKey(userEmail);
    const path = `accessGrants/${key}`;
    const unsubscribe = onSnapshot(
      doc(db, 'accessGrants', key),
      (snap) => {
        if (!snap.exists()) {
          setSession({
            resolved: true,
            authorized: false,
            inactive: false,
            role: null,
            slotLabel: '',
            officerName: '',
            username: extractUsernameFromEmail(userEmail),
            assignedStation: '',
            assignedStations: [],
            avatarThumb: '',
            permissions: NO_PERMISSIONS,
          });
          return;
        }
        const data = snap.data() as Omit<AccessGrant, 'id'>;
        const resolvedUsername = data.username || extractUsernameFromEmail(userEmail);
        const resolvedOfficerName = typeof data.officerName === 'string' ? data.officerName.trim() : '';
        const resolvedStations =
          Array.isArray(data.assignedStations) && data.assignedStations.length > 0
            ? data.assignedStations
                .filter((s): s is string => typeof s === 'string')
                .map((s) => s.trim())
                .filter(Boolean)
            : typeof data.assignedStation === 'string' && data.assignedStation.trim()
              ? [data.assignedStation.trim()]
              : [];
        const resolvedStation = resolvedStations[0] ?? '';
        if (!data.active) {
          setSession({
            resolved: true,
            authorized: false,
            inactive: true,
            role: data.role,
            slotLabel: data.slotLabel,
            officerName: resolvedOfficerName,
            username: resolvedUsername,
            assignedStation: resolvedStation,
            assignedStations: resolvedStations,
            avatarThumb: typeof data.avatarThumb === 'string' ? data.avatarThumb : '',
            permissions: NO_PERMISSIONS,
          });
          return;
        }
        setSession({
          resolved: true,
          authorized: true,
          inactive: false,
          role: data.role,
          slotLabel: data.slotLabel,
          officerName: resolvedOfficerName,
          username: resolvedUsername,
          assignedStation: resolvedStation,
          assignedStations: resolvedStations,
          avatarThumb: typeof data.avatarThumb === 'string' ? data.avatarThumb : '',
          permissions: ROLE_PERMISSION_MATRIX[data.role] ?? NO_PERMISSIONS,
        });
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, path);
      },
    );
    return unsubscribe;
  }, [authReady, uid, userEmail, isBootstrappedAdmin]);

  // Live subscription to reports (scoped by RBAC rule!)
  useEffect(() => {
    if (!authReady || !uid || !session.resolved || !session.authorized || !session.role) {
      setReports([]);
      return;
    }

    setReportsLoading(true);
    const path = 'reports';
    const canViewAllReports =
      session.role === UserRole.ADMIN ||
      session.role === UserRole.PIMPINAN ||
      session.role === UserRole.UPT;
    const reportsQuery = canViewAllReports
      ? query(collection(db, path), limit(300))
      : query(collection(db, path), where('createdByUid', '==', uid), limit(150));

    const unsubscribe = onSnapshot(
      reportsQuery,
      (snapshot) => {
        const list: MonitoringReport[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MonitoringReport, 'id'>),
        }));
        list.sort((a, b) => {
          const cmp = b.tanggal.localeCompare(a.tanggal);
          if (cmp !== 0) return cmp;
          return b.pukul.localeCompare(a.pukul);
        });
        setReports(list);
        setReportsLoading(false);
      },
      (error) => {
        setReportsLoading(false);
        handleFirestoreError(error, OperationType.LIST, path);
      },
    );
    return unsubscribe;
  }, [authReady, uid, session.resolved, session.authorized, session.role]);

  // Live subscription to all accessGrants (ADMIN only!)
  useEffect(() => {
    if (!authReady || !uid || !session.authorized || !session.permissions.canGrantLogin) {
      setAllGrants([]);
      return;
    }
    setGrantsLoading(true);
    const path = 'accessGrants';
    const unsubscribe = onSnapshot(
      query(collection(db, path), limit(100)),
      (snapshot) => {
        const list: AccessGrant[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AccessGrant, 'id'>),
        }));
        setAllGrants(list);
        setGrantsLoading(false);
      },
      (error) => {
        setGrantsLoading(false);
        handleFirestoreError(error, OperationType.LIST, path);
      },
    );
    return unsubscribe;
  }, [authReady, uid, session.authorized, session.permissions.canGrantLogin]);

  // Live subscription to global Google Drive upload folder setting
  useEffect(() => {
    if (!authReady || !uid || !session.authorized) {
      setGdriveFolderUrl(DEFAULT_GDRIVE_FOLDER_URL);
      return;
    }
    const path = 'settings/appConfig';
    const unsubscribe = onSnapshot(
      doc(db, 'settings', 'appConfig'),
      (snap) => {
        if (!snap.exists()) {
          setGdriveFolderUrl(DEFAULT_GDRIVE_FOLDER_URL);
          return;
        }
        const data = snap.data() as Partial<AppConfig>;
        setGdriveFolderUrl(
          typeof data.gdriveFolderUrl === 'string' && data.gdriveFolderUrl.trim()
            ? data.gdriveFolderUrl
            : DEFAULT_GDRIVE_FOLDER_URL,
        );
      },
      (error) => {
        console.error(`Failed listening to ${path}:`, error);
      },
    );
    return unsubscribe;
  }, [authReady, uid, session.authorized]);

  // Live subscription to fixed KMZ/KML station pins (readable by all authorized users)
  useEffect(() => {
    if (!authReady || !uid || !session.authorized) {
      setStationPins([]);
      return;
    }
    const path = 'stationPins';
    const unsubscribe = onSnapshot(
      query(collection(db, path), limit(500)),
      (snapshot) => {
        const list: StationPin[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<StationPin, 'id'>),
        }));
        list.sort((a, b) => {
          const diff = (a.order ?? 0) - (b.order ?? 0);
          return diff !== 0 ? diff : a.name.localeCompare(b.name, 'id');
        });
        setStationPins(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      },
    );
    return unsubscribe;
  }, [authReady, uid, session.authorized]);

  // All roles land directly on the interactive Pantau Banjir Dashboard (includes inline quick-entry form)
  useEffect(() => {
    if (!session.resolved || !session.authorized || didSetInitialTabRef.current) return;
    didSetInitialTabRef.current = true;
    setActiveTab('dashboard');
  }, [session.resolved, session.authorized]);

  // Force non-authorized roles out of restricted tabs if permissions change
  useEffect(() => {
    if (activeTab === 'access' && !session.permissions.canGrantLogin) {
      setActiveTab('dashboard');
    } else if (activeTab === 'driveSync' && session.role !== UserRole.ADMIN) {
      setActiveTab('dashboard');
    } else if (activeTab === 'input' && !session.permissions.canCreateReports) {
      setActiveTab('dashboard');
    }
  }, [activeTab, session.permissions.canGrantLogin, session.permissions.canCreateReports, session.role]);

  const knownLocations = useMemo(() => {
    const set = new Set<string>();
    stationPins.forEach((p) => {
      if (p.name.trim()) set.add(p.name.trim());
    });
    reports.forEach((r) => {
      if (r.titikPantau.trim()) set.add(r.titikPantau.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [stationPins, reports]);

  const allowedUptStationsSet = useMemo(
    () => new Set(session.assignedStations.map((s) => s.trim()).filter(Boolean)),
    [session.assignedStations],
  );

  const canModifyStation = (stationName: string): boolean => {
    if (session.role === UserRole.ADMIN) return true;
    if (session.role === UserRole.UPT && session.permissions.canEditReports) {
      return allowedUptStationsSet.has(stationName.trim());
    }
    return false;
  };

  const canModifyReport = (report: MonitoringReport): boolean =>
    canModifyStation(report.titikPantau);

  useEffect(() => {
    if (selectedReport && !canModifyReport(selectedReport)) {
      setSelectedReport(null);
    }
  }, [selectedReport, session.role, session.permissions.canEditReports, allowedUptStationsSet]);

  const handleSignInGoogle = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      console.error('Google sign in failed:', err);
      setAuthError(translateAuthError(err));
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignInUsername = async (username: string, password: string) => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      await signInWithUsernamePassword(username, password);
    } catch (err) {
      console.error('Username sign in failed:', err);
      setAuthError(translateAuthError(err));
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleCreateReport = async (input: ReportDraftInput) => {
    if (!uid || !session.permissions.canCreateReports) return;
    await createReport(uid, session.slotLabel || 'PETUGAS', input);
    showToast(`Laporan ${input.titikPantau} berhasil disimpan.`);
  };

  const handleUpdateReport = async (reportId: string, input: ReportDraftInput) => {
    const target = reports.find((r) => r.id === reportId);
    if (!target || !canModifyReport(target) || !canModifyStation(input.titikPantau)) {
      showToast('Anda hanya dapat mengubah laporan di titik pantau yang diberikan akses oleh Admin.', 'error');
      return;
    }
    await updateReport(reportId, input);
    showToast('Perubahan laporan berhasil disimpan.');
  };

  const handleDeleteReport = async (reportId: string) => {
    const target = reports.find((r) => r.id === reportId);
    if (!target || !canModifyReport(target)) {
      showToast('Anda hanya dapat menghapus laporan di titik pantau yang diberikan akses oleh Admin.', 'error');
      return;
    }
    await deleteReport(reportId);
    showToast('Baris laporan berhasil dihapus.');
  };

  const handleBulkDelete = async (reportIds: string[]) => {
    if (!session.permissions.canEditReports) return;
    const allowedIds = reportIds.filter((id) => {
      const target = reports.find((r) => r.id === id);
      return Boolean(target && canModifyReport(target));
    });
    if (allowedIds.length === 0) {
      showToast('Tidak ada laporan terpilih yang termasuk titik pantau akses Anda.', 'error');
      return;
    }
    await bulkDeleteReports(allowedIds);
    showToast(`${allowedIds.length} baris laporan dihapus.`);
  };

  const handleSeedSamples = async () => {
    if (!uid || session.role !== UserRole.ADMIN) return;
    const count = await seedSampleReports(uid, session.slotLabel || 'ADMIN');
    showToast(`${count} contoh baris laporan dimuat.`);
  };

  const handleSaveGdriveFolder = async (url: string) => {
    if (!uid || session.role !== UserRole.ADMIN) return;
    await saveGdriveFolderUrl(uid, url);
    showToast(
      url.trim()
        ? 'Tautan folder Google Drive berhasil diperbarui.'
        : 'Tautan folder Google Drive dikosongkan.',
    );
  };

  const handleUpdateDocumentationUrl = async (reportId: string, nextUrl: string) => {
    if (session.role !== UserRole.ADMIN) return;
    await updateReportDocumentationUrl(reportId, nextUrl);
    setDocModalReport((prev) =>
      prev && prev.id === reportId ? { ...prev, dokumentasiUrl: nextUrl.trim() } : prev,
    );
    showToast(
      nextUrl.trim()
        ? 'Tautan Google Drive foto berhasil diperbarui.'
        : 'Tautan Google Drive foto dihapus.',
    );
  };

  const runWithDriveToken = async <T,>(
    action: (accessToken: string) => Promise<T>,
  ): Promise<T> => {
    const token = await ensureDriveAccessToken(false);
    try {
      return await action(token);
    } catch (err) {
      if (err instanceof DriveApiError && err.status === 401) {
        clearDriveAccessToken();
        const refreshed = await ensureDriveAccessToken(true);
        return await action(refreshed);
      }
      throw err;
    }
  };

  const handleUploadPhotosToDrive = async (files: File[]) => {
    const res = await runWithDriveToken(async (accessToken) => {
      const folder = await resolveTargetDriveFolder(accessToken, gdriveFolderUrl);
      const uploadedUrls: string[] = [];
      for (const file of files) {
        const uploaded = await uploadPhotoToDrive(accessToken, file, folder.id);
        uploadedUrls.push(uploaded.webViewLink);
      }
      return {
        folder,
        uploadedCount: uploadedUrls.length,
        firstFileUrl: uploadedUrls[0] ?? '',
      };
    });

    if (
      uid &&
      session.role === UserRole.ADMIN &&
      (res.folder.createdNew || !gdriveFolderUrl.trim() || res.folder.fallbackUsed)
    ) {
      void saveGdriveFolderUrl(uid, res.folder.webViewLink).catch((err) => {
        console.error('Failed saving auto Drive folder URL:', err);
      });
    }

    if (res.folder.fallbackUsed) {
      showToast(
        `${res.uploadedCount} foto diunggah ke folder otomatis "${res.folder.name}" (folder lama tidak dapat ditulis langsung).`,
      );
    } else {
      showToast(`${res.uploadedCount} foto berhasil diunggah ke Google Drive.`);
    }

    return {
      uploadedCount: res.uploadedCount,
      folderUrl: res.folder.webViewLink,
      firstFileUrl: res.firstFileUrl,
      fallbackUsed: res.folder.fallbackUsed,
    };
  };

  const handleUploadReportPhotosToDrive = async (reportId: string, files: File[]) => {
    const res = await handleUploadPhotosToDrive(files);
    const targetUrl =
      res.uploadedCount > 1 ? res.folderUrl : res.firstFileUrl || res.folderUrl;
    if (session.role === UserRole.ADMIN && targetUrl) {
      await updateReportDocumentationUrl(reportId, targetUrl);
      setDocModalReport((prev) =>
        prev && prev.id === reportId ? { ...prev, dokumentasiUrl: targetUrl } : prev,
      );
    }
    return {
      uploadedCount: res.uploadedCount,
      targetUrl,
      folderUrl: res.folderUrl,
    };
  };

  const handleCreateAutoDriveFolder = async (): Promise<string> => {
    if (!uid || session.role !== UserRole.ADMIN) {
      throw new Error('Hanya Admin yang dapat mengatur folder Google Drive.');
    }
    const folder = await runWithDriveToken((accessToken) =>
      findOrCreateAppDriveFolder(accessToken),
    );
    await saveGdriveFolderUrl(uid, folder.webViewLink);
    showToast(
      folder.createdNew
        ? `Folder "${folder.name}" dibuat & terhubung.`
        : `Terhubung ke folder "${folder.name}".`,
    );
    return folder.webViewLink;
  };

  const handleReplacePins = async (newPins: StationPinInput[]): Promise<number> => {
    if (!uid || session.role !== UserRole.ADMIN) return 0;
    const count = await replaceStationPins(uid, stationPins, newPins);
    showToast(`${count} titik pin KMZ berhasil disimpan ke peta.`);
    return count;
  };

  const handleMergePins = async (
    incomingPins: StationPinInput[],
  ): Promise<{ added: number; updated: number }> => {
    if (!uid || session.role !== UserRole.ADMIN) return { added: 0, updated: 0 };
    const res = await mergeStationPins(uid, stationPins, incomingPins);
    showToast(`Pin diperbarui: ${res.added} baru, ${res.updated} diperbarui.`);
    return res;
  };

  const handleClearAllPins = async (): Promise<void> => {
    if (session.role !== UserRole.ADMIN) return;
    await clearAllStationPins(stationPins);
    showToast('Seluruh titik pin berhasil dihapus dari peta.');
  };

  const handleDeletePin = async (pinId: string): Promise<void> => {
    if (session.role !== UserRole.ADMIN) return;
    await deleteStationPin(pinId);
    showToast('Titik pin berhasil dihapus.');
  };

  const handleQuickLogLocation = (titikPantau: string) => {
    const tanggal = getTodayIsoDate();
    setPrefillDraft({
      tanggal,
      hari: getHariFromIsoDate(tanggal),
      pukul: getCurrentTimeHHMM(),
      titikPantau,
      tinggiMukaAir: 0,
      tinggiLimpasan: 0,
      waktuRetensiMenit: 0,
      satuan: MeasurementUnit.M,
      dokumentasiUrl: '',
      dokumentasiKeterangan: '',
    });
    setActiveTab('input');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#f6f7f9] flex items-center justify-center">
        <div className="text-sm text-slate-500">Memuat ruang kerja...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <SignInView
        isSigningIn={isSigningIn}
        authError={authError}
        onClearError={() => setAuthError(null)}
        onSignInGoogle={() => void handleSignInGoogle()}
        onSignInUsername={(u, p) => void handleSignInUsername(u, p)}
      />
    );
  }

  if (!session.resolved) {
    return (
      <div className="min-h-screen bg-[#f6f7f9] flex items-center justify-center">
        <div className="text-sm text-slate-500">Memeriksa hak akses akun...</div>
      </div>
    );
  }

  // Unauthorized or deactivated Google account gate
  if (!session.authorized) {
    return (
      <div className="min-h-screen bg-[#f6f7f9] flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-8">
          <div className="flex items-center gap-3 mb-4">
            <Lock className="w-5 h-5 text-amber-600 shrink-0" />
            <h1 className="font-display text-lg font-semibold text-slate-900">
              {session.inactive ? 'Akses Akun Dinonaktifkan' : 'Akses Login Belum Diberikan'}
            </h1>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed mb-4">
            Akun <span className="font-mono text-slate-900">{session.username || extractUsernameFromEmail(userEmail)}</span>{' '}
            {session.inactive
              ? `(${session.slotLabel}) saat ini berstatus nonaktif.`
              : 'belum terdaftar atau aksesnya telah dicabut dari Tabel Akses Aplikasi.'}
          </p>
          <p className="text-xs text-slate-500 leading-relaxed mb-6">
            Silakan hubungi Admin (<span className="font-mono text-slate-700">{BOOTSTRAPPED_ADMIN_EMAIL}</span>) untuk mengaktifkan akses login sesuai tugas Anda (UPT atau Petugas).
          </p>
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Keluar & Ganti Akun
          </button>
        </div>
      </div>
    );
  }

  const isPetugasView = session.role === UserRole.PETUGAS;
  const isAdminRole = session.role === UserRole.ADMIN;
  const unsyncedDriveReportCount = isAdminRole
    ? reports.filter((r) => {
        const thumbs = getReportThumbs(r);
        if (thumbs.length === 0) return false;
        const url = (r.dokumentasiUrl || '').trim().toLowerCase();
        return !(isSafeHttpUrl(url) && url.includes('drive.google.com'));
      }).length
    : 0;

  const navItems: { id: WorkspaceTab; label: string; icon: typeof Table2; badge?: number }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
    ...(session.permissions.canCreateReports
      ? [{ id: 'input' as const, label: 'Isi Laporan', icon: ClipboardPlus }]
      : []),
    ...(isAdminRole
      ? [
          {
            id: 'driveSync' as const,
            label: 'Upload GDrive',
            icon: CloudUpload,
            badge: unsyncedDriveReportCount,
          },
        ]
      : []),
    {
      id: 'table',
      label: isPetugasView ? 'Riwayat Kiriman' : 'Tabel Laporan',
      icon: Table2,
      badge: reports.length,
    },
    { id: 'locations', label: 'Titik Pantau', icon: MapPin, badge: knownLocations.length },
  ];

  if (session.permissions.canGrantLogin) {
    navItems.push({
      id: 'access',
      label: 'Akses Aplikasi',
      icon: ShieldCheck,
      badge: allGrants.length,
    });
  }

  const tabTitle =
    activeTab === 'dashboard'
      ? 'Dashboard'
      : activeTab === 'input'
        ? 'Isi Laporan'
        : activeTab === 'driveSync'
          ? 'Upload GDrive'
          : activeTab === 'table'
            ? isPetugasView
              ? 'Riwayat Kiriman Saya'
              : 'Tabel Laporan'
            : activeTab === 'locations'
              ? 'Titik Pantau'
              : 'Akses Aplikasi';

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0b3d7a] border-r-2 border-[#eab308] text-white">
      <div className="h-16 px-3.5 bg-[#082f5e] border-b-2 border-[#eab308] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandLogos size="xs" variant="dark" />
          <div className="min-w-0">
            <div className="font-display text-sm font-bold tracking-wide text-white leading-tight truncate">
              PANTAU BANJIR
            </div>
            <div className="text-[10px] font-medium text-[#facc15] tracking-wide truncate">
              Dinas SDA, BM & BK Kab. Pasuruan
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setIsMobileMenuOpen(false)}
          aria-label="Tutup menu"
          className="lg:hidden p-1.5 text-[#facc15] hover:bg-white/15 rounded-md cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <div>
          <div className="px-2.5 mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#facc15]">
            Menu Utama
          </div>
          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setIsMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 text-sm rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#facc15] text-[#082f5e] font-bold shadow-sm'
                      : 'text-white/90 font-medium hover:bg-white/12 hover:text-[#facc15]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-[#082f5e]' : 'text-[#facc15]/90'
                      }`}
                    />
                    {item.label}
                  </span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`text-xs font-mono tabular-nums font-semibold ${
                        active ? 'text-[#082f5e]/85' : 'text-[#facc15]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Active role permissions overview */}
        <div className="pt-4 border-t border-white/15">
          <div className="rounded-md bg-[#082f5e]/70 border border-[#eab308]/40 px-3 py-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#facc15] mb-1">
              Peran Akun Aktif
            </div>
            <div className="text-xs font-bold text-white mb-0.5">
              {session.slotLabel}
            </div>
            {session.officerName && (
              <div className="text-xs font-medium text-[#facc15] mb-1 truncate">
                {session.officerName}
              </div>
            )}
            <div className="text-[11px] text-blue-100/90 leading-relaxed">
              {session.role ? ROLE_LABELS[session.role] : ''} ·{' '}
              {[
                session.permissions.canGrantLogin ? 'Kelola login' : null,
                session.permissions.canEditReports
                  ? session.role === UserRole.UPT
                    ? 'Ubah titik pantau akses'
                    : 'Ubah tabel'
                  : null,
                session.permissions.canCreateReports ? 'Isi tabel' : null,
                session.role === UserRole.PIMPINAN ? 'Lihat laporan' : null,
                session.permissions.canExportExcel
                  ? session.role === UserRole.PIMPINAN
                    ? 'Cetak & Ekspor'
                    : 'Unduh Excel'
                  : null,
              ]
                .filter(Boolean)
                .join(', ')}
            </div>
          </div>
        </div>
      </div>

      <div className="p-3 bg-[#082f5e] border-t-2 border-[#eab308]/75 shrink-0">
        <div className="flex items-center justify-between gap-2 px-2 py-1.5">
          <div className="flex items-center gap-2.5 min-w-0">
            {(() => {
              const adminGrantAvatar = isBootstrappedAdmin
                ? allGrants.find(
                    (g) => g.email?.toLowerCase() === userEmail || g.slotId === 'admin',
                  )?.avatarThumb || ''
                : '';
              const activeAvatarSrc =
                adminGrantAvatar || session.avatarThumb || user.photoURL || '';
              return activeAvatarSrc ? (
                <img
                  src={activeAvatarSrc}
                  alt={session.slotLabel || user.displayName || 'Profil'}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover shrink-0 border-2 border-[#facc15] bg-white"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-[#facc15] text-[#082f5e] text-xs font-bold flex items-center justify-center shrink-0">
                  {(session.slotLabel || user.email || 'P').charAt(0).toUpperCase()}
                </div>
              );
            })()}
            <div className="min-w-0">
              <div className="text-xs font-bold text-white truncate">
                {session.officerName || session.slotLabel}
              </div>
              <div className="text-[11px] font-mono text-blue-100/85 truncate">
                {session.officerName
                  ? `${session.slotLabel} · ${session.username || extractUsernameFromEmail(userEmail)}`
                  : session.username || extractUsernameFromEmail(userEmail)}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void signOutUser()}
            title="Keluar akun"
            aria-label="Keluar akun"
            className="p-1.5 text-[#facc15] hover:text-white hover:bg-red-600/80 rounded-md shrink-0 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f2f5f9] flex">
      <aside
        className={`no-print hidden w-[264px] shrink-0 sticky top-0 h-screen ${
          isSidebarHidden ? 'lg:hidden' : 'lg:block'
        }`}
      >
        {sidebarContent}
      </aside>

      {isMobileMenuOpen && (
        <div
          className="no-print fixed inset-0 z-40 lg:hidden bg-slate-900/40 animate-bd-fade"
          onClick={() => setIsMobileMenuOpen(false)}
        >
          <aside className="w-[268px] h-full animate-bd-drawer" onClick={(e) => e.stopPropagation()}>
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:bg-slate-100 rounded-md cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setIsSidebarHidden((prev) => !prev)}
              title={isSidebarHidden ? 'Tampilkan menu samping' : 'Sembunyikan menu samping'}
              aria-label={isSidebarHidden ? 'Tampilkan menu samping' : 'Sembunyikan menu samping'}
              className="hidden lg:inline-flex items-center justify-center p-2 -ml-2 text-slate-600 hover:text-[#0b3d7a] hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
            >
              {isSidebarHidden ? (
                <PanelLeftOpen className="w-5 h-5" />
              ) : (
                <PanelLeftClose className="w-5 h-5" />
              )}
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden md:inline whitespace-nowrap">
                Dinas SDA, Bina Marga & Bina Konstruksi
              </span>
              <span className="text-slate-300 hidden md:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-[#0b3d7a] whitespace-nowrap">Pantau Banjir</span>
              <span className="text-slate-300" aria-hidden="true">/</span>
              <span className="text-slate-600 truncate">{tabTitle}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('table')}
              className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'table'
                  ? 'bg-[#eff4fa] text-[#0b3d7a] border-[#1254a1]/40 font-semibold'
                  : 'text-slate-700 bg-white border-slate-300 hover:bg-slate-50'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              Format Tabel
            </button>

            <div ref={exportMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setIsExportMenuOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Cetak &amp; Ekspor</span>
              </button>

              {isExportMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-52 bg-white border border-slate-200 rounded-lg shadow-lg py-1.5 z-40">
                  <button
                    type="button"
                    disabled={reports.length === 0}
                    onClick={() => {
                      setIsExportMenuOpen(false);
                      void exportReportsToPdf(reports)
                        .then(() => {
                          showToast(`${reports.length} baris berhasil diunduh sebagai PDF ukuran A4.`);
                        })
                        .catch((err) => {
                          console.error('Export PDF failed:', err);
                          showToast('Gagal membuat file PDF ukuran A4.', 'error');
                        });
                    }}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-[#0b3d7a] disabled:opacity-45 text-left cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 shrink-0" />
                    Cetak Format A4
                  </button>
                  {session.permissions.canExportExcel ? (
                    <button
                      type="button"
                      disabled={reports.length === 0}
                      onClick={() => {
                        setIsExportMenuOpen(false);
                        void exportReportsToExcel(reports)
                          .then(() => {
                            showToast(`${reports.length} baris berhasil diunduh ke Excel.`);
                          })
                          .catch((err) => {
                            console.error('Export Excel failed:', err);
                            showToast('Gagal mengekspor file Excel.', 'error');
                          });
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-[#0b3d7a] disabled:opacity-45 text-left cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      Ekspor Excel (.xlsx)
                    </button>
                  ) : (
                    <div className="px-3.5 py-2 text-[11px] text-slate-400 border-t border-slate-100 mt-1">
                      Unduh Excel khusus Admin, Pimpinan &amp; UPT
                    </div>
                  )}
                </div>
              )}
            </div>

            {session.permissions.canCreateReports && (
              <button
                type="button"
                onClick={() => setActiveTab(activeTab === 'input' ? 'table' : 'input')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0b3d7a] rounded-md hover:bg-[#1254a1] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {activeTab === 'input' ? (
                  <>
                    <Table2 className="w-3.5 h-3.5" />
                    {isPetugasView ? 'Riwayat Saya' : 'Lihat Tabel'}
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" />
                    Isi Laporan
                  </>
                )}
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-5 max-w-[1440px] w-full mx-auto">
          {activeTab !== 'dashboard' && (
            <div className="no-print mb-6">
              <h1 className="font-display text-2xl font-bold text-[#0b3d7a] tracking-tight">
                {activeTab === 'access'
                  ? 'Tabel Akses Aplikasi'
                  : activeTab === 'driveSync'
                    ? 'Upload Foto ke Google Drive'
                    : activeTab === 'locations'
                      ? 'Titik Pantau Banjir'
                      : 'Tabel Laporan Pantau Banjir'}
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                {activeTab === 'access'
                  ? 'Buat username & password login (tanpa email) untuk PIMPINAN, 4 UPT, dan PETUGAS 1 sampai PETUGAS 57.'
                  : activeTab === 'driveSync'
                    ? 'Khusus Admin — kirim seluruh foto dokumentasi laporan ke folder Google Drive yang terhubung.'
                    : 'Dinas Sumber Daya Air, Bina Marga dan Bina Konstruksi Kabupaten Pasuruan.'}
              </p>
            </div>
          )}

          {activeTab === 'dashboard' && (
            <WaterDashboard
              reports={reports}
              stationPins={stationPins}
              assignedStation={session.assignedStation}
              assignedStations={session.assignedStations}
              isLoading={reportsLoading}
              permissions={session.permissions}
              isAdmin={session.role === UserRole.ADMIN}
              isPetugasView={isPetugasView}
              canModifyReport={canModifyReport}
              slotLabel={session.slotLabel}
              gdriveFolderUrl={gdriveFolderUrl}
              onOpenGdriveSettings={() => setIsGdriveModalOpen(true)}
              onCreateReport={handleCreateReport}
              onDeleteReport={handleDeleteReport}
              onViewDocumentation={(r) => setDocModalReport(r)}
              onQuickLogLocation={handleQuickLogLocation}
              onSeedSamples={handleSeedSamples}
              onGoToTable={() => setActiveTab('table')}
            />
          )}

          {activeTab === 'input' && session.permissions.canCreateReports && (
            <ReportForm
              reports={reports}
              knownLocations={knownLocations}
              assignedStation={session.assignedStation}
              assignedStations={session.assignedStations}
              isAdmin={session.role === UserRole.ADMIN}
              gdriveFolderUrl={gdriveFolderUrl}
              onOpenGdriveSettings={() => setIsGdriveModalOpen(true)}
              prefillDraft={prefillDraft}
              onClearPrefill={() => setPrefillDraft(null)}
              onSubmit={handleCreateReport}
              onSelectRecent={(r) => {
                if (canModifyReport(r)) {
                  setSelectedReport(r);
                } else {
                  setDocModalReport(r);
                }
              }}
              onGoToTable={() => setActiveTab('table')}
            />
          )}

          {activeTab === 'driveSync' && session.role === UserRole.ADMIN && (
            <DriveBulkSyncView
              reports={reports}
              gdriveFolderUrl={gdriveFolderUrl}
              onOpenGdriveSettings={() => setIsGdriveModalOpen(true)}
              onUploadSingleReportToDrive={handleUploadReportPhotosToDrive}
              onViewDocumentation={(r) => setDocModalReport(r)}
            />
          )}

          {activeTab === 'table' && (
            <ReportsTable
              reports={reports}
              isLoading={reportsLoading}
              permissions={session.permissions}
              isAdmin={session.role === UserRole.ADMIN}
              isPetugasView={isPetugasView}
              assignedStationsCount={session.assignedStations.length}
              canModifyReport={canModifyReport}
              onSeedSamples={handleSeedSamples}
              onSelectReport={(r) => {
                if (canModifyReport(r)) {
                  setSelectedReport(r);
                }
              }}
              onViewDocumentation={(r) => setDocModalReport(r)}
              onBulkDelete={handleBulkDelete}
              onNewReport={() => setActiveTab('input')}
              onExportSuccess={(count) =>
                showToast(`${count} baris berhasil diunduh sebagai file Excel (.xlsx).`)
              }
            />
          )}

          {activeTab === 'locations' && (
            <LocationsSummaryView
              reports={reports}
              stationPins={stationPins}
              isAdmin={session.role === UserRole.ADMIN}
              canCreateReports={session.permissions.canCreateReports}
              onQuickLogLocation={handleQuickLogLocation}
              onReplacePins={handleReplacePins}
              onMergePins={handleMergePins}
              onClearAllPins={handleClearAllPins}
              onDeletePin={handleDeletePin}
            />
          )}

          {activeTab === 'access' && session.permissions.canGrantLogin && (
            <AccessManagerView
              grants={allGrants}
              stationPins={stationPins}
              isLoading={grantsLoading}
              onCreateUsernameAccount={async (
                slot: AccessSlot,
                username: string,
                password: string,
                active: boolean,
                prev?: AccessGrant | null,
                assignedStations: string[] = [],
                officerName?: string,
                avatarThumb?: string,
              ) => {
                if (!uid) return;
                try {
                  await createUsernameAccountForSlot(
                    uid,
                    slot,
                    username,
                    password,
                    active,
                    prev,
                    assignedStations,
                    officerName,
                    avatarThumb,
                  );
                  showToast(`Akun ${slot.slotLabel} (@${username}) berhasil dibuat.`);
                } catch (err) {
                  throw new Error(translateAuthError(err));
                }
              }}
              onAssignAdminEmail={async (
                slot: AccessSlot,
                email: string,
                active: boolean,
                prev?: AccessGrant | null,
                assignedStations: string[] = [],
              ) => {
                if (!uid) return;
                await assignEmailToSlot(uid, slot, email, active, prev, assignedStations);
                showToast(`Akses ${slot.slotLabel} berhasil ditetapkan ke ${email}.`);
              }}
              onAssignBatchUsername={async (items: BatchUsernameCredential[]) => {
                if (!uid) return { created: [], failed: [] };
                const result = await registerBatchUsernameAccounts(uid, items, translateAuthError);
                if (result.created.length > 0) {
                  showToast(`${result.created.length} akun login berhasil dibuat.`);
                }
                return result;
              }}
              onToggleActive={async (grant: AccessGrant, nextActive: boolean) => {
                if (!uid) return;
                await toggleAccessGrantActive(uid, grant, nextActive);
                showToast(
                  nextActive
                    ? `Akses ${grant.slotLabel} diaktifkan.`
                    : `Akses ${grant.slotLabel} dinonaktifkan.`,
                );
              }}
              onUpdateStations={async (grant: AccessGrant, nextStations: string[]) => {
                if (!uid) return;
                const saved = await updateAccessGrantStations(uid, grant, nextStations);
                showToast(
                  saved.length === 0
                    ? `Titik pantau ${grant.slotLabel} dikosongkan.`
                    : saved.length === 1
                      ? `Titik pantau ${grant.slotLabel} diatur ke "${saved[0]}".`
                      : `${saved.length} titik pantau untuk ${grant.slotLabel} berhasil disimpan.`,
                );
              }}
              onUpdateAvatar={async (grant: AccessGrant, nextAvatar: string) => {
                if (!uid) return;
                const saved = await updateAccessGrantAvatar(uid, grant, nextAvatar);
                showToast(
                  saved
                    ? `Foto profil ${grant.slotLabel} berhasil diperbarui.`
                    : `Foto profil ${grant.slotLabel} berhasil dihapus.`,
                );
              }}
              onUpdateOfficerName={async (grant: AccessGrant, nextOfficerName: string) => {
                if (!uid) return;
                const saved = await updateAccessGrantOfficerName(uid, grant, nextOfficerName);
                showToast(
                  saved
                    ? `Nama petugas ${grant.slotLabel} disimpan: "${saved}".`
                    : `Nama petugas ${grant.slotLabel} dikosongkan.`,
                );
              }}
              onRevokeGrant={async (grantId: string) => {
                await revokeAccessGrant(grantId);
                showToast('Akses login berhasil dicabut.');
              }}
              onCopyInviteSuccess={(message) => {
                showToast(message);
              }}
            />
          )}
        </main>
      </div>

      {session.permissions.canEditReports && (
        <ReportDetailDrawer
          report={selectedReport}
          knownLocations={knownLocations}
          allowedStations={
            session.role === UserRole.UPT ? session.assignedStations : undefined
          }
          isAdmin={session.role === UserRole.ADMIN}
          onClose={() => setSelectedReport(null)}
          onUpdate={handleUpdateReport}
          onDelete={handleDeleteReport}
          onDuplicate={(draft) => {
            setPrefillDraft(draft);
            setActiveTab('input');
          }}
        />
      )}

      <DocumentationModal
        report={
          docModalReport
            ? reports.find((r) => r.id === docModalReport.id) ?? docModalReport
            : null
        }
        isAdmin={session.role === UserRole.ADMIN}
        onClose={() => setDocModalReport(null)}
        onUpdateDocumentationUrl={handleUpdateDocumentationUrl}
        onUploadReportPhotosToDrive={
          session.role === UserRole.ADMIN ? handleUploadReportPhotosToDrive : undefined
        }
      />

      {session.role === UserRole.ADMIN && (
        <GdriveFolderModal
          isOpen={isGdriveModalOpen}
          currentUrl={gdriveFolderUrl}
          onClose={() => setIsGdriveModalOpen(false)}
          onSave={handleSaveGdriveFolder}
          onCreateAutoFolder={handleCreateAutoDriveFolder}
        />
      )}

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}
