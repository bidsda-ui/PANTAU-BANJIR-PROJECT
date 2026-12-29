import {
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type Dispatch,
  type FormEvent,
  type SetStateAction,
} from 'react';
import {
  Camera,
  Check,
  Copy,
  Eye,
  EyeOff,
  MapPin,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import {
  ACCESS_SLOTS,
  type AccessGrant,
  type AccessSlot,
  BLUEPRINT_LIMITS,
  BOOTSTRAPPED_ADMIN_EMAIL,
  DEFAULT_PASURUAN_STATIONS,
  ROLE_PERMISSION_MATRIX,
  type StationPin,
  UserRole,
} from '../types';
import {
  compressImageToAvatar,
  generateStrongPassword,
  getAppShareUrl,
  isValidEmailFormat,
  isValidUsername,
  normalizeUsername,
  validateStrongPassword,
} from '../lib/validation';
import type { BatchProvisionResult, BatchUsernameCredential } from '../lib/firestoreService';
import { QuickRegisterAccessModal } from './QuickRegisterAccessModal';

interface AccessManagerViewProps {
  grants: AccessGrant[];
  stationPins: StationPin[];
  isLoading: boolean;
  onCreateUsernameAccount: (
    slot: AccessSlot,
    username: string,
    password: string,
    active: boolean,
    previousGrant?: AccessGrant | null,
    assignedStations?: string[],
    officerName?: string,
    avatarThumb?: string,
  ) => Promise<void>;
  onAssignAdminEmail: (
    slot: AccessSlot,
    email: string,
    active: boolean,
    previousGrant?: AccessGrant | null,
    assignedStations?: string[],
  ) => Promise<void>;
  onAssignBatchUsername: (items: BatchUsernameCredential[]) => Promise<BatchProvisionResult>;
  onToggleActive: (grant: AccessGrant, nextActive: boolean) => Promise<void>;
  onUpdateStations: (grant: AccessGrant, assignedStations: string[]) => Promise<void>;
  onUpdateAvatar: (grant: AccessGrant, avatarThumb: string) => Promise<void>;
  onUpdateOfficerName: (grant: AccessGrant, officerName: string) => Promise<void>;
  onRevokeGrant: (grantId: string) => Promise<void>;
  onCopyInviteSuccess: (message: string) => void;
}

type GroupFilter = 'all' | 'admin' | 'pimpinan' | 'upt' | 'petugas' | 'assigned' | 'empty';

interface StationRowEntry {
  id: string;
  selectVal: string;
  customVal: string;
}

const CUSTOM_STATION_VALUE = '__custom__';
const MAX_ASSIGNED_STATIONS = 60;

function normalizeStationKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function makeStationRowId(): string {
  return `st_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function getGrantStations(grant: AccessGrant | null): string[] {
  if (!grant) return [];
  if (Array.isArray(grant.assignedStations) && grant.assignedStations.length > 0) {
    return grant.assignedStations.map((s) => s.trim()).filter(Boolean);
  }
  if (grant.assignedStation?.trim()) {
    return [grant.assignedStation.trim()];
  }
  return [];
}

function resolveStationRows(rows: StationRowEntry[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const row of rows) {
    const raw = row.selectVal === CUSTOM_STATION_VALUE ? row.customVal : row.selectVal;
    const clean = raw.trim();
    if (!clean) continue;
    const key = normalizeStationKey(clean);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= MAX_ASSIGNED_STATIONS) break;
  }
  return out;
}

export function AccessManagerView({
  grants,
  stationPins,
  isLoading,
  onCreateUsernameAccount,
  onAssignAdminEmail,
  onAssignBatchUsername,
  onToggleActive,
  onUpdateStations,
  onUpdateAvatar,
  onUpdateOfficerName,
  onRevokeGrant,
  onCopyInviteSuccess,
}: AccessManagerViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState<GroupFilter>('all');
  const [isQuickRegOpen, setIsQuickRegOpen] = useState(false);

  const [editingSlot, setEditingSlot] = useState<AccessSlot | null>(null);
  const [editingExistingGrant, setEditingExistingGrant] = useState<AccessGrant | null>(null);
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [officerNameInput, setOfficerNameInput] = useState('');
  const [avatarFormDraft, setAvatarFormDraft] = useState('');
  const [avatarFormProcessing, setAvatarFormProcessing] = useState(false);
  const avatarFormInputRef = useRef<HTMLInputElement | null>(null);
  const [stationRows, setStationRows] = useState<StationRowEntry[]>(() => [
    { id: makeStationRowId(), selectVal: '', customVal: '' },
  ]);
  const [activeInput, setActiveInput] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [savedSlotCredential, setSavedSlotCredential] = useState<{
    slotLabel: string;
    role: UserRole;
    username: string;
    password: string;
    officerName: string;
    assignedStations: string[];
  } | null>(null);

  // Dedicated Edit-Station modal (Admin can edit linked map stations anytime without changing password)
  const [stationEditGrant, setStationEditGrant] = useState<AccessGrant | null>(null);
  const [stationEditRows, setStationEditRows] = useState<StationRowEntry[]>(() => [
    { id: makeStationRowId(), selectVal: '', customVal: '' },
  ]);
  const [stationEditSaving, setStationEditSaving] = useState(false);
  const [stationEditError, setStationEditError] = useState<string | null>(null);

  // Dedicated Edit-Officer-Name modal (Admin can update Nama Petugas anytime without changing password)
  const [officerEditGrant, setOfficerEditGrant] = useState<AccessGrant | null>(null);
  const [officerEditInput, setOfficerEditInput] = useState('');
  const [officerEditSaving, setOfficerEditSaving] = useState(false);
  const [officerEditError, setOfficerEditError] = useState<string | null>(null);

  // Dedicated Profile Photo modal (Admin can upload/replace/remove avatar for any account)
  const [avatarEditGrant, setAvatarEditGrant] = useState<AccessGrant | null>(null);
  const [avatarDraft, setAvatarDraft] = useState<string>('');
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [avatarProcessing, setAvatarProcessing] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const mapStationOptions = useMemo(() => {
    const names = new Set<string>();
    stationPins.forEach((p) => {
      if (p.name.trim()) names.add(p.name.trim());
    });
    if (names.size === 0) {
      DEFAULT_PASURUAN_STATIONS.forEach((n) => names.add(n));
    }
    return Array.from(names);
  }, [stationPins]);

  const pinNameKeySet = useMemo(() => {
    const set = new Set<string>();
    stationPins.forEach((p) => {
      if (p.name.trim()) set.add(normalizeStationKey(p.name));
    });
    return set;
  }, [stationPins]);

  const grantBySlot = useMemo(() => {
    const map = new Map<string, AccessGrant>();
    for (const g of grants) {
      map.set(g.slotId, g);
    }
    return map;
  }, [grants]);

  const rows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ACCESS_SLOTS.map((slot) => ({
      slot,
      grant: grantBySlot.get(slot.slotId) ?? null,
    })).filter(({ slot, grant }) => {
      if (groupFilter === 'admin' && slot.group !== 'admin') return false;
      if (groupFilter === 'pimpinan' && slot.group !== 'pimpinan') return false;
      if (groupFilter === 'upt' && slot.group !== 'upt') return false;
      if (groupFilter === 'petugas' && slot.group !== 'petugas') return false;
      if (groupFilter === 'assigned' && !grant) return false;
      if (groupFilter === 'empty' && grant) return false;
      if (!q) return true;
      return (
        slot.slotLabel.toLowerCase().includes(q) ||
        (grant?.officerName?.toLowerCase().includes(q) ?? false) ||
        (grant?.username?.toLowerCase().includes(q) ?? false) ||
        (grant?.email?.toLowerCase().includes(q) ?? false) ||
        getGrantStations(grant).some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [grantBySlot, searchQuery, groupFilter]);

  const assignedCount = grantBySlot.size;
  const activeCount = grants.filter((g) => g.active).length;

  const initStationRows = (stations: string[]): StationRowEntry[] => {
    const cleaned = stations.map((s) => s.trim()).filter(Boolean);
    if (cleaned.length === 0) {
      return [{ id: makeStationRowId(), selectVal: '', customVal: '' }];
    }
    return cleaned.map((station) => {
      const matched = mapStationOptions.find(
        (opt) => normalizeStationKey(opt) === normalizeStationKey(station),
      );
      if (matched) {
        return { id: makeStationRowId(), selectVal: matched, customVal: '' };
      }
      return { id: makeStationRowId(), selectVal: CUSTOM_STATION_VALUE, customVal: station };
    });
  };

  const openEditor = (slot: AccessSlot, existingGrant: AccessGrant | null) => {
    setEditingSlot(slot);
    setEditingExistingGrant(existingGrant);
    setSavedSlotCredential(null);
    if (slot.role === UserRole.ADMIN) {
      setEmailInput(existingGrant?.email ?? '');
      setUsernameInput('');
      setPasswordInput('');
      setOfficerNameInput('');
      setAvatarFormDraft('');
    } else {
      setUsernameInput(existingGrant?.username || slot.defaultUsername);
      setPasswordInput(generateStrongPassword(14));
      setShowPassword(false);
      setOfficerNameInput(existingGrant?.officerName ?? '');
      setAvatarFormDraft(existingGrant?.avatarThumb ?? '');
    }
    setAvatarFormProcessing(false);
    setStationRows(initStationRows(getGrantStations(existingGrant)));
    setActiveInput(existingGrant ? existingGrant.active : true);
    setFormError(null);
  };

  const closeEditor = () => {
    setEditingSlot(null);
    setEditingExistingGrant(null);
    setSavedSlotCredential(null);
    setOfficerNameInput('');
    setAvatarFormDraft('');
    setAvatarFormProcessing(false);
    setStationRows([{ id: makeStationRowId(), selectVal: '', customVal: '' }]);
    setFormError(null);
  };

  const handleFormAvatarChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFormError('Pilih file gambar (JPG, PNG, atau WebP) untuk foto profil.');
      return;
    }
    setAvatarFormProcessing(true);
    setFormError(null);
    try {
      const compressed = await compressImageToAvatar(file, 180);
      if (!compressed) {
        setFormError('Gambar gagal diproses atau terlalu besar. Gunakan foto lain.');
        return;
      }
      setAvatarFormDraft(compressed);
    } catch {
      setFormError('Gagal membaca file gambar foto profil.');
    } finally {
      setAvatarFormProcessing(false);
    }
  };

  const openOfficerEditor = (grant: AccessGrant) => {
    setOfficerEditGrant(grant);
    setOfficerEditInput(grant.officerName ?? '');
    setOfficerEditError(null);
  };

  const handleSaveOfficerNameOnly = async (e: FormEvent) => {
    e.preventDefault();
    if (!officerEditGrant) return;
    const clean = officerEditInput.trim().replace(/\s+/g, ' ');
    if (clean.length > BLUEPRINT_LIMITS.OFFICER_NAME_MAX) {
      setOfficerEditError(`Nama petugas maksimal ${BLUEPRINT_LIMITS.OFFICER_NAME_MAX} karakter.`);
      return;
    }
    setOfficerEditSaving(true);
    setOfficerEditError(null);
    try {
      await onUpdateOfficerName(officerEditGrant, clean);
      setOfficerEditGrant(null);
    } catch (err) {
      setOfficerEditError(err instanceof Error ? err.message : 'Gagal menyimpan nama petugas.');
    } finally {
      setOfficerEditSaving(false);
    }
  };

  const openStationEditor = (grant: AccessGrant) => {
    setStationEditGrant(grant);
    setStationEditRows(initStationRows(getGrantStations(grant)));
    setStationEditError(null);
  };

  const handleSaveStationOnly = async (e: FormEvent) => {
    e.preventDefault();
    if (!stationEditGrant) return;
    const finalStations = resolveStationRows(stationEditRows);
    const tooLong = finalStations.find((s) => s.length > BLUEPRINT_LIMITS.TITIK_PANTAU_MAX);
    if (tooLong) {
      setStationEditError(`Nama titik pantau maksimal ${BLUEPRINT_LIMITS.TITIK_PANTAU_MAX} karakter.`);
      return;
    }
    setStationEditSaving(true);
    setStationEditError(null);
    try {
      await onUpdateStations(stationEditGrant, finalStations);
      setStationEditGrant(null);
    } catch (err) {
      setStationEditError(err instanceof Error ? err.message : 'Gagal menyimpan titik pantau.');
    } finally {
      setStationEditSaving(false);
    }
  };

  const openAvatarEditor = (grant: AccessGrant) => {
    setAvatarEditGrant(grant);
    setAvatarDraft(grant.avatarThumb ?? '');
    setAvatarError(null);
    setAvatarProcessing(false);
  };

  const closeAvatarEditor = () => {
    setAvatarEditGrant(null);
    setAvatarDraft('');
    setAvatarError(null);
    setAvatarProcessing(false);
  };

  const handleAvatarFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setAvatarError('Pilih file gambar (JPG, PNG, atau WebP).');
      return;
    }
    setAvatarProcessing(true);
    setAvatarError(null);
    try {
      const compressed = await compressImageToAvatar(file, 180);
      if (!compressed) {
        setAvatarError('Gambar gagal diproses atau terlalu besar. Gunakan foto lain.');
        return;
      }
      setAvatarDraft(compressed);
    } catch {
      setAvatarError('Gagal membaca file gambar.');
    } finally {
      setAvatarProcessing(false);
    }
  };

  const handleSaveAvatar = async (e: FormEvent) => {
    e.preventDefault();
    if (!avatarEditGrant) return;
    setAvatarSaving(true);
    setAvatarError(null);
    try {
      await onUpdateAvatar(avatarEditGrant, avatarDraft);
      closeAvatarEditor();
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : 'Gagal menyimpan foto profil.');
    } finally {
      setAvatarSaving(false);
    }
  };

  const handleCopyInvite = async (slot: AccessSlot, grant: AccessGrant) => {
    const appUrl = getAppShareUrl();
    const roleDesc =
      slot.role === UserRole.ADMIN
        ? 'Admin (akses penuh)'
        : slot.role === UserRole.PIMPINAN
          ? 'Pimpinan (lihat dashboard, titik pantau, tabel laporan, cetak & ekspor)'
          : slot.role === UserRole.UPT
            ? 'UPT (isi laporan, ubah/hapus tabel, unduh Excel)'
            : 'Petugas (mengisi Tabel Laporan)';

    const assignedStationsList = getGrantStations(grant);
    const stationLine =
      assignedStationsList.length > 0 ? `Titik Pantau: ${assignedStationsList.join(', ')}` : null;

    const officerLine = grant.officerName?.trim()
      ? `Nama Petugas: ${grant.officerName.trim()}`
      : null;

    const message = grant.username
      ? [
          `Akses Login Aplikasi BukuData aktif.`,
          `Peran: ${slot.slotLabel} — ${roleDesc}`,
          ...(officerLine ? [officerLine] : []),
          `Username: ${grant.username}`,
          ...(stationLine ? [stationLine] : []),
          `Tautan aplikasi: ${appUrl}`,
          `Buka tautan, pilih tab "Pimpinan / UPT / Petugas", lalu masuk dengan username di atas dan password yang telah diberikan Admin.`,
        ].join('\n')
      : [
          `Akses Login Aplikasi BukuData aktif.`,
          `Peran: ${slot.slotLabel} — ${roleDesc}`,
          ...(officerLine ? [officerLine] : []),
          `Email Google terdaftar: ${grant.email}`,
          ...(stationLine ? [stationLine] : []),
          `Tautan aplikasi: ${appUrl}`,
        ].join('\n');

    try {
      await navigator.clipboard.writeText(message);
    } catch {
      // Ignore clipboard API failure
    }
    onCopyInviteSuccess(`Info login ${slot.slotLabel} disalin ke clipboard.`);
  };

  const handleCopySavedCredential = async () => {
    if (!savedSlotCredential) return;
    const appUrl = getAppShareUrl();
    const roleDesc =
      savedSlotCredential.role === UserRole.PIMPINAN
        ? 'Pimpinan (lihat dashboard, titik pantau, tabel laporan, cetak & ekspor)'
        : savedSlotCredential.role === UserRole.UPT
          ? 'UPT (isi laporan, ubah/hapus tabel, unduh Excel)'
          : 'Petugas (mengisi Tabel Laporan)';
    const officerLine = savedSlotCredential.officerName
      ? `Nama Petugas: ${savedSlotCredential.officerName}`
      : null;
    const stationLine =
      savedSlotCredential.assignedStations.length > 0
        ? `Titik Pantau: ${savedSlotCredential.assignedStations.join(', ')}`
        : null;
    const message = [
      `Akses Login Aplikasi BukuData aktif.`,
      `Peran: ${savedSlotCredential.slotLabel} — ${roleDesc}`,
      ...(officerLine ? [officerLine] : []),
      `Username: ${savedSlotCredential.username}`,
      `Password: ${savedSlotCredential.password}`,
      ...(stationLine ? [stationLine] : []),
      `Tautan aplikasi: ${appUrl}`,
      `Buka tautan, pilih tab "Pimpinan / UPT / Petugas", lalu masukkan Username & Password di atas.`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(message);
    } catch {
      // Ignore clipboard API failure
    }
    onCopyInviteSuccess(`Username & password ${savedSlotCredential.slotLabel} disalin.`);
  };

  const handleSaveSlot = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingSlot) return;

    const finalStations = resolveStationRows(stationRows);
    const tooLongStation = finalStations.find((s) => s.length > BLUEPRINT_LIMITS.TITIK_PANTAU_MAX);
    if (tooLongStation) {
      setFormError(`Nama titik pantau maksimal ${BLUEPRINT_LIMITS.TITIK_PANTAU_MAX} karakter.`);
      return;
    }

    if (editingSlot.role === UserRole.ADMIN) {
      const trimmed = emailInput.trim().toLowerCase();
      if (!isValidEmailFormat(trimmed)) {
        setFormError('Masukkan alamat email Google yang valid (contoh: nama@gmail.com).');
        return;
      }
      const conflict = grants.find(
        (g) => g.email.toLowerCase() === trimmed && g.slotId !== editingSlot.slotId,
      );
      if (conflict) {
        setFormError(`Email ini sudah terdaftar pada slot ${conflict.slotLabel}.`);
        return;
      }
      setIsSaving(true);
      setFormError(null);
      try {
        await onAssignAdminEmail(
          editingSlot,
          trimmed,
          activeInput,
          editingExistingGrant,
          finalStations,
        );
        closeEditor();
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Gagal menyimpan akses Admin.');
      } finally {
        setIsSaving(false);
      }
      return;
    }

    const cleanUsername = normalizeUsername(usernameInput);
    if (!isValidUsername(cleanUsername)) {
      setFormError(
        `Username harus ${BLUEPRINT_LIMITS.USERNAME_MIN}–${BLUEPRINT_LIMITS.USERNAME_MAX} karakter (huruf kecil, angka, ".", "_", atau "-").`,
      );
      return;
    }
    const pwCheck = validateStrongPassword(passwordInput, cleanUsername);
    if (!pwCheck.valid) {
      setFormError(pwCheck.reason || `Password minimal ${BLUEPRINT_LIMITS.PASSWORD_MIN} karakter dengan huruf besar, kecil, dan angka.`);
      return;
    }

    const conflict = grants.find(
      (g) => (g.username || '').toLowerCase() === cleanUsername && g.slotId !== editingSlot.slotId,
    );
    if (conflict) {
      setFormError(`Username "${cleanUsername}" sudah terdaftar pada slot ${conflict.slotLabel}.`);
      return;
    }

    const cleanOfficerName = officerNameInput.trim().replace(/\s+/g, ' ');
    if (cleanOfficerName.length > BLUEPRINT_LIMITS.OFFICER_NAME_MAX) {
      setFormError(`Nama petugas maksimal ${BLUEPRINT_LIMITS.OFFICER_NAME_MAX} karakter.`);
      return;
    }

    setIsSaving(true);
    setFormError(null);
    try {
      await onCreateUsernameAccount(
        editingSlot,
        cleanUsername,
        passwordInput,
        activeInput,
        editingExistingGrant,
        finalStations,
        cleanOfficerName,
        avatarFormDraft,
      );
      setSavedSlotCredential({
        slotLabel: editingSlot.slotLabel,
        role: editingSlot.role,
        username: cleanUsername,
        password: passwordInput,
        officerName: cleanOfficerName,
        assignedStations: finalStations,
      });
      setPasswordInput('');
      setShowPassword(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal membuat akun login.');
    } finally {
      setIsSaving(false);
    }
  };

  const renderCheck = (allowed: boolean) =>
    allowed ? (
      <span className="inline-flex items-center justify-center w-6 h-6 text-emerald-700" aria-label="Diizinkan">
        <Check className="w-4 h-4 stroke-[2.5]" />
      </span>
    ) : (
      <span className="inline-flex items-center justify-center w-6 h-6 text-slate-300" aria-label="Tidak diizinkan">
        <Minus className="w-3.5 h-3.5" />
      </span>
    );

  const passwordStrength = validateStrongPassword(passwordInput, usernameInput);
  const strengthColor =
    passwordStrength.score === 3
      ? 'bg-emerald-600'
      : passwordStrength.score === 2
        ? 'bg-[#1254a1]'
        : passwordStrength.score === 1
          ? 'bg-amber-500'
          : 'bg-red-500';
  const strengthText =
    passwordStrength.score === 3
      ? 'text-emerald-700'
      : passwordStrength.score === 2
        ? 'text-[#0b3d7a]'
        : passwordStrength.score === 1
          ? 'text-amber-700'
          : 'text-red-600';

  const renderStationMultiPicker = (
    rowsList: StationRowEntry[],
    setRowsList: Dispatch<SetStateAction<StationRowEntry[]>>,
    idPrefix: string,
    labelText: string,
    helperText: string,
    onClearError: () => void,
  ) => {
    const filledCount = resolveStationRows(rowsList).length;
    const canAddMore = rowsList.length < MAX_ASSIGNED_STATIONS;

    const handleAddRow = () => {
      if (!canAddMore) return;
      setRowsList((prev) => [...prev, { id: makeStationRowId(), selectVal: '', customVal: '' }]);
      onClearError();
    };

    const handleRemoveRow = (rowId: string) => {
      setRowsList((prev) => {
        if (prev.length <= 1) {
          return [{ id: makeStationRowId(), selectVal: '', customVal: '' }];
        }
        return prev.filter((r) => r.id !== rowId);
      });
      onClearError();
    };

    const handleSelectChange = (rowId: string, nextVal: string) => {
      setRowsList((prev) =>
        prev.map((r) =>
          r.id === rowId
            ? { ...r, selectVal: nextVal, customVal: nextVal === CUSTOM_STATION_VALUE ? r.customVal : '' }
            : r,
        ),
      );
      onClearError();
    };

    const handleCustomChange = (rowId: string, nextCustom: string) => {
      setRowsList((prev) => prev.map((r) => (r.id === rowId ? { ...r, customVal: nextCustom } : r)));
      onClearError();
    };

    return (
      <div>
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <label htmlFor={`${idPrefix}-0`} className="block text-xs font-medium text-slate-700">
            {labelText}{' '}
            <span className="text-slate-400 font-normal">(terhubung ke peta)</span>
          </label>
          {filledCount > 1 && (
            <span className="text-[11px] font-mono font-medium text-[#0b3d7a] bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded">
              {filledCount} titik
            </span>
          )}
        </div>

        <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
          {rowsList.map((row, idx) => {
            const isLast = idx === rowsList.length - 1;
            const hasValue = Boolean(row.selectVal || row.customVal.trim());
            const canRemove = rowsList.length > 1 || hasValue;
            return (
              <div key={row.id} className="space-y-1.5">
                <div className="flex items-center gap-1.5">
                  {rowsList.length > 1 && (
                    <span className="w-5 text-center text-[11px] font-mono text-slate-400 shrink-0 tabular-nums">
                      {idx + 1}.
                    </span>
                  )}
                  <select
                    id={`${idPrefix}-${idx}`}
                    value={row.selectVal}
                    onChange={(e) => handleSelectChange(row.id, e.target.value)}
                    className="flex-1 min-w-0 px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:border-blue-700"
                  >
                    <option value="">
                      {idx === 0 && rowsList.length === 1
                        ? '— Belum ditetapkan / Semua titik —'
                        : '— Pilih titik pantau —'}
                    </option>
                    {mapStationOptions.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                    <option value={CUSTOM_STATION_VALUE}>Lainnya (ketik manual)...</option>
                  </select>
                  {canRemove && (
                    <button
                      type="button"
                      onClick={() => handleRemoveRow(row.id)}
                      title={rowsList.length > 1 ? 'Hapus titik pantau' : 'Kosongkan titik pantau'}
                      aria-label={rowsList.length > 1 ? `Hapus titik pantau ${idx + 1}` : 'Kosongkan titik pantau'}
                      className="w-9 h-9 inline-flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 border border-slate-200 rounded-md shrink-0 transition-colors cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                  {isLast && (
                    <button
                      type="button"
                      onClick={handleAddRow}
                      disabled={!canAddMore}
                      title="Tambah titik pantau"
                      aria-label="Tambah titik pantau"
                      className="w-9 h-9 inline-flex items-center justify-center text-[#0b3d7a] bg-blue-50 hover:bg-blue-100 border border-[#1254a1]/40 rounded-md shrink-0 transition-colors disabled:opacity-45 cursor-pointer"
                    >
                      <Plus className="w-4 h-4 stroke-[2.25]" />
                    </button>
                  )}
                </div>
                {row.selectVal === CUSTOM_STATION_VALUE && (
                  <input
                    type="text"
                    value={row.customVal}
                    maxLength={BLUEPRINT_LIMITS.TITIK_PANTAU_MAX}
                    onChange={(e) => handleCustomChange(row.id, e.target.value)}
                    placeholder="Masukkan nama titik pantau..."
                    className={`w-full px-3 py-2 text-sm text-slate-900 border border-slate-300 rounded-md focus:border-blue-700 ${
                      rowsList.length > 1 ? 'ml-6 w-[calc(100%-1.5rem)]' : ''
                    }`}
                  />
                )}
              </div>
            );
          })}
        </div>

        <p className="text-[11px] text-slate-500 mt-1.5">{helperText}</p>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Compact Stats Strip */}
      <div className="bg-white border border-slate-200 rounded-lg grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="px-5 py-4 border-r border-slate-200 lg:border-r-0">
          <div className="text-xs text-slate-500 mb-1">Total Slot Akun</div>
          <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {ACCESS_SLOTS.length}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500 mb-1">Sudah Terdaftar</div>
          <div className="font-mono text-2xl font-semibold text-blue-700 tabular-nums">
            {isLoading ? '—' : assignedCount}
          </div>
        </div>
        <div className="px-5 py-4 border-r border-slate-200 lg:border-r-0">
          <div className="text-xs text-slate-500 mb-1">Akses Aktif</div>
          <div className="font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {isLoading ? '—' : activeCount}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500 mb-1">Belum Diisi</div>
          <div className="font-mono text-2xl font-semibold text-slate-600 tabular-nums">
            {isLoading ? '—' : Math.max(0, ACCESS_SLOTS.length - assignedCount)}
          </div>
        </div>
      </div>

      {/* Clear 3-Step Admin Registration Callout */}
      <div className="bg-[#f0f6fa] border border-sky-200/80 rounded-lg px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0" />
            Pembuatan Akun Pimpinan, UPT &amp; Petugas (Tanpa Email)
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            1. Klik <strong>Buat Akun Baru</strong> (satu atau massal) · 2. Tentukan <strong>username &amp; password</strong> · 3. Salin pesan login untuk dikirim via WhatsApp. Bila lupa password, cabut akses lama lalu buat username baru pada slot tersebut.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setIsQuickRegOpen(true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Buat Akun Baru
        </button>
      </div>

      {/* Main Matrix Table matching TABEL AKSES APLIKASI */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col gap-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari slot, nama petugas, atau username..."
                aria-label="Cari pengguna akses"
                className="w-full pl-9 pr-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:border-blue-700"
              />
            </div>
            <span className="text-xs text-slate-500">
              Admin utama: <span className="font-mono text-slate-700">{BOOTSTRAPPED_ADMIN_EMAIL}</span>
            </span>
          </div>

          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md self-start">
            {[
              { id: 'all' as GroupFilter, label: `Semua (${ACCESS_SLOTS.length})` },
              { id: 'admin' as GroupFilter, label: 'Admin (1)' },
              { id: 'pimpinan' as GroupFilter, label: 'Pimpinan (1)' },
              { id: 'upt' as GroupFilter, label: 'UPT (4)' },
              { id: 'petugas' as GroupFilter, label: 'Petugas (57)' },
              { id: 'assigned' as GroupFilter, label: `Terisi (${assignedCount})` },
              { id: 'empty' as GroupFilter, label: `Kosong (${Math.max(0, ACCESS_SLOTS.length - assignedCount)})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setGroupFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  groupFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                <th className="px-4 py-3 whitespace-nowrap">NAMA</th>
                <th className="px-4 py-3 whitespace-nowrap">USERNAME / AKUN LOGIN</th>
                <th className="px-4 py-3 whitespace-nowrap">TITIK PANTAU (PETA)</th>
                <th className="px-3 py-3 text-center whitespace-nowrap">MEMBERIKAN<br />AKSES LOGIN</th>
                <th className="px-3 py-3 text-center whitespace-nowrap">MERUBAH ISIAN<br />TABEL LAPORAN</th>
                <th className="px-3 py-3 text-center whitespace-nowrap">MENGISI TABEL<br />LAPORAN</th>
                <th className="px-3 py-3 text-center whitespace-nowrap">UNDUH FILE<br />EXCEL</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">STATUS & AKSI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map(({ slot, grant }) => {
                const perms = ROLE_PERMISSION_MATRIX[slot.role];
                const isPrimaryAdmin =
                  slot.slotId === 'admin' &&
                  (grant?.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL || !grant);
                const accountDisplay = grant
                  ? grant.username
                    ? grant.username
                    : grant.email
                  : slot.slotId === 'admin'
                    ? BOOTSTRAPPED_ADMIN_EMAIL
                    : null;
                const assignedList = getGrantStations(grant);
                const primaryStation = assignedList[0] ?? '';
                const extraCount = Math.max(0, assignedList.length - 1);
                const isLinkedToMapPin = assignedList.some((s) =>
                  pinNameKeySet.has(normalizeStationKey(s)),
                );

                return (
                  <tr key={slot.slotId} className="h-12 hover:bg-slate-50/70 transition-colors">
                    <td className="px-4 py-2.5 font-semibold text-slate-900 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        {grant ? (
                          <button
                            type="button"
                            onClick={() => openAvatarEditor(grant)}
                            title={`Unggah / ganti foto profil ${slot.slotLabel}`}
                            aria-label={`Ubah foto profil ${slot.slotLabel}`}
                            className="relative group w-8 h-8 rounded-full shrink-0 overflow-hidden border border-slate-200 bg-slate-100 hover:border-[#1254a1] focus:outline-none focus:ring-2 focus:ring-[#1254a1]/40 transition-colors cursor-pointer"
                          >
                            {grant.avatarThumb ? (
                              <img
                                src={grant.avatarThumb}
                                alt={slot.slotLabel}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span className="w-full h-full flex items-center justify-center text-xs font-bold text-[#0b3d7a] bg-blue-50">
                                {slot.slotLabel.charAt(0).toUpperCase()}
                              </span>
                            )}
                            <span className="absolute inset-0 bg-slate-900/50 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity">
                              <Camera className="w-3.5 h-3.5" />
                            </span>
                          </button>
                        ) : (
                          <div className="w-8 h-8 rounded-full shrink-0 border border-dashed border-slate-200 bg-slate-50 text-slate-400 flex items-center justify-center text-xs font-semibold">
                            {slot.slotLabel.charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="truncate">{slot.slotLabel}</span>
                            {grant && (
                              <button
                                type="button"
                                onClick={() => openAvatarEditor(grant)}
                                title="Unggah foto profil"
                                aria-label={`Unggah foto profil ${slot.slotLabel}`}
                                className="p-1 text-slate-400 hover:text-[#0b3d7a] hover:bg-blue-50 rounded shrink-0 cursor-pointer"
                              >
                                <Camera className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                          {grant && slot.role !== UserRole.ADMIN && (
                            <div className="flex items-center gap-1 mt-0.5 min-w-0">
                              <span
                                className={`text-[11px] font-normal truncate ${
                                  grant.officerName ? 'text-slate-600' : 'text-slate-400'
                                }`}
                                title={grant.officerName || 'Nama petugas belum diisi'}
                              >
                                {grant.officerName || 'Nama petugas belum diisi'}
                              </span>
                              <button
                                type="button"
                                onClick={() => openOfficerEditor(grant)}
                                title="Ubah nama petugas"
                                aria-label={`Ubah nama petugas ${slot.slotLabel}`}
                                className="p-0.5 text-slate-400 hover:text-[#0b3d7a] hover:bg-blue-50 rounded shrink-0 cursor-pointer"
                              >
                                <Pencil className="w-2.5 h-2.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 max-w-[210px]">
                      {accountDisplay ? (
                        <span className="font-mono text-xs text-slate-800 truncate block">
                          {accountDisplay}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">Belum dibuat</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 max-w-[260px]">
                      {grant ? (
                        <div className="flex items-center justify-between gap-2">
                          {primaryStation ? (
                            <span
                              className={`inline-flex items-center gap-1.5 text-xs min-w-0 ${
                                isLinkedToMapPin
                                  ? 'text-[#0b3d7a] font-medium'
                                  : 'text-slate-700'
                              }`}
                              title={
                                isLinkedToMapPin
                                  ? `${assignedList.join(', ')} (terhubung ke pin peta)`
                                  : assignedList.join(', ')
                              }
                            >
                              <MapPin
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  isLinkedToMapPin ? 'text-[#1254a1]' : 'text-slate-400'
                                }`}
                              />
                              <span className="truncate">{primaryStation}</span>
                              {extraCount > 0 && (
                                <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold text-[#0b3d7a] bg-blue-50 border border-blue-200 rounded shrink-0">
                                  +{extraCount}
                                </span>
                              )}
                            </span>
                          ) : slot.role === UserRole.UPT ? (
                            <span className="text-xs text-amber-700 font-medium">
                              Belum diatur (edit terkunci)
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">Semua / belum diatur</span>
                          )}
                          <button
                            type="button"
                            onClick={() => openStationEditor(grant)}
                            title="Ubah / tambah titik pantau"
                            aria-label={`Ubah titik pantau ${slot.slotLabel}`}
                            className="p-1 text-slate-400 hover:text-[#0b3d7a] hover:bg-blue-50 rounded shrink-0 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-300">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-center">{renderCheck(perms.canGrantLogin)}</td>
                    <td className="px-3 py-2.5 text-center">{renderCheck(perms.canEditReports)}</td>
                    <td className="px-3 py-2.5 text-center">{renderCheck(perms.canCreateReports)}</td>
                    <td className="px-3 py-2.5 text-center">{renderCheck(perms.canExportExcel)}</td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      {isPrimaryAdmin ? (
                        <span className="text-xs font-medium text-emerald-700">Admin Utama</span>
                      ) : grant ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleCopyInvite(slot, grant)}
                            title="Salin username & tautan aplikasi untuk dikirim via WhatsApp"
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-blue-700 px-2 py-1 rounded hover:bg-slate-100 cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            Salin Info
                          </button>
                          <button
                            type="button"
                            onClick={() => void onToggleActive(grant, !grant.active)}
                            className={`text-xs font-medium px-2 py-1 rounded border cursor-pointer transition-colors ${
                              grant.active
                                ? 'text-emerald-700 border-emerald-200 bg-emerald-50 hover:bg-emerald-100'
                                : 'text-slate-600 border-slate-200 bg-slate-100 hover:bg-slate-200'
                            }`}
                          >
                            {grant.active ? 'Aktif' : 'Nonaktif'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditor(slot, grant)}
                            className="text-xs font-medium text-blue-700 hover:text-blue-800 px-1.5 py-1 cursor-pointer"
                          >
                            Ganti Akun
                          </button>
                          {confirmRevokeId === grant.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={async () => {
                                  await onRevokeGrant(grant.id);
                                  setConfirmRevokeId(null);
                                }}
                                className="px-2 py-1 text-[11px] font-medium text-white bg-red-600 rounded hover:bg-red-700 cursor-pointer"
                              >
                                Cabut
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRevokeId(null)}
                                className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-slate-100 rounded hover:bg-slate-200 cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmRevokeId(grant.id)}
                              aria-label={`Cabut akses ${slot.slotLabel}`}
                              className="p-1 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openEditor(slot, null)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 transition-colors cursor-pointer"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          Buat Akun
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Quick Register Modal (Single & Batch) */}
      <QuickRegisterAccessModal
        isOpen={isQuickRegOpen}
        grants={grants}
        onClose={() => setIsQuickRegOpen(false)}
        onCreateUsernameAccount={onCreateUsernameAccount}
        onAssignAdminEmail={onAssignAdminEmail}
        onAssignBatchUsername={onAssignBatchUsername}
        onCopiedCredentials={onCopyInviteSuccess}
      />

      {/* Single row slot create / replace modal */}
      {editingSlot && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="grant-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 animate-bd-fade"
          onClick={closeEditor}
        >
          <div
            className="w-full max-w-md bg-white border border-slate-200 rounded-lg overflow-hidden animate-bd-modal max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h3 id="grant-modal-title" className="font-display text-base font-semibold text-slate-900">
                  {savedSlotCredential
                    ? `Akun ${editingSlot.slotLabel} Siap`
                    : editingExistingGrant
                      ? `Ganti Akun — ${editingSlot.slotLabel}`
                      : `Buat Akun — ${editingSlot.slotLabel}`}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {savedSlotCredential
                    ? 'Salin username & password sekarang sebelum menutup.'
                    : editingSlot.role === UserRole.ADMIN
                      ? 'Tetapkan email Google yang diizinkan masuk sebagai Admin.'
                      : 'Tentukan username & password baru (tanpa email).'}
                </p>
              </div>
              <button
                type="button"
                onClick={closeEditor}
                aria-label="Tutup dialog"
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {savedSlotCredential ? (
              <div className="p-6 space-y-4">
                <div className="bg-emerald-50/70 border border-emerald-200 rounded-md p-4 space-y-2.5 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-emerald-800">
                    <Check className="w-4 h-4" />
                    Akun login berhasil dibuat & aktif
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    {savedSlotCredential.officerName && (
                      <div className="col-span-2 pb-1.5 border-b border-emerald-200/70">
                        <span className="text-slate-500 block text-[11px]">Nama Petugas</span>
                        <span className="font-semibold text-slate-900">
                          {savedSlotCredential.officerName}
                        </span>
                      </div>
                    )}
                    <div>
                      <span className="text-slate-500 block text-[11px]">Username</span>
                      <span className="font-mono font-semibold text-slate-900 select-all">
                        {savedSlotCredential.username}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[11px]">Password</span>
                      <span className="font-mono font-semibold text-blue-700 select-all">
                        {savedSlotCredential.password}
                      </span>
                    </div>
                    {savedSlotCredential.assignedStations.length > 0 && (
                      <div className="col-span-2 pt-1.5 border-t border-emerald-200/70">
                        <span className="text-slate-500 block text-[11px] mb-1">
                          Titik Pantau ({savedSlotCredential.assignedStations.length})
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {savedSlotCredential.assignedStations.map((st) => (
                            <span
                              key={st}
                              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-[#0b3d7a] bg-white border border-emerald-200 rounded"
                            >
                              <MapPin className="w-3 h-3 shrink-0" />
                              {st}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Password tidak disimpan di database. Pastikan sudah disalin dan dikirim kepada pengguna.
                </p>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => void handleCopySavedCredential()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
                  >
                    <Copy className="w-4 h-4" />
                    Salin Pesan Login
                  </button>
                  <button
                    type="button"
                    onClick={closeEditor}
                    className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 cursor-pointer"
                  >
                    Selesai
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSaveSlot} noValidate className="p-6 space-y-4 overflow-y-auto">
                {editingExistingGrant && editingSlot.role !== UserRole.ADMIN && (
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2 leading-relaxed">
                    Mengganti akun akan mencabut akses username lama (
                    <span className="font-mono">{editingExistingGrant.username || editingExistingGrant.email}</span>
                    ). Masukkan username baru (berbeda dari sebelumnya) beserta password baru.
                  </p>
                )}

                {editingSlot.role === UserRole.ADMIN ? (
                  <div>
                    <label htmlFor="grant-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Alamat Email Google <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="grant-email"
                      type="email"
                      required
                      value={emailInput}
                      onChange={(e) => {
                        setEmailInput(e.target.value);
                        setFormError(null);
                      }}
                      placeholder="admin@gmail.com"
                      className="w-full px-3 py-2 text-sm font-mono text-slate-900 border border-slate-300 rounded-md focus:border-blue-700"
                    />
                  </div>
                ) : (
                  <>
                    <div>
                      <label htmlFor="grant-officer-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Nama Petugas <span className="text-slate-400 font-normal">(opsional)</span>
                      </label>
                      <input
                        id="grant-officer-name"
                        type="text"
                        maxLength={BLUEPRINT_LIMITS.OFFICER_NAME_MAX}
                        value={officerNameInput}
                        onChange={(e) => {
                          setOfficerNameInput(e.target.value);
                          setFormError(null);
                        }}
                        placeholder="contoh: Budi Santoso"
                        className="w-full px-3 py-2 text-sm text-slate-900 border border-slate-300 rounded-md focus:border-blue-700"
                      />
                    </div>

                    <div>
                      <span className="block text-xs font-medium text-slate-700 mb-1.5">
                        Unggah Foto Profil <span className="text-slate-400 font-normal">(opsional)</span>
                      </span>
                      <div className="flex items-center gap-3.5 p-3 bg-slate-50 border border-slate-200 rounded-md">
                        <div className="w-14 h-14 rounded-full overflow-hidden border border-slate-300 bg-white flex items-center justify-center shrink-0">
                          {avatarFormDraft ? (
                            <img
                              src={avatarFormDraft}
                              alt="Pratinjau foto profil"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="text-lg font-bold text-[#0b3d7a] bg-blue-50 w-full h-full flex items-center justify-center">
                              {(officerNameInput.trim() || editingSlot.slotLabel).charAt(0).toUpperCase()}
                            </span>
                          )}
                        </div>
                        <input
                          ref={avatarFormInputRef}
                          type="file"
                          accept="image/*"
                          onChange={(e) => void handleFormAvatarChange(e)}
                          className="sr-only"
                          aria-label="Pilih foto profil petugas"
                        />
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={avatarFormProcessing || isSaving}
                              onClick={() => avatarFormInputRef.current?.click()}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0b3d7a] bg-white border border-blue-200 rounded-md hover:bg-blue-50 disabled:opacity-60 cursor-pointer"
                            >
                              <Upload className="w-3.5 h-3.5" />
                              {avatarFormProcessing
                                ? 'Memproses...'
                                : avatarFormDraft
                                  ? 'Ganti Foto'
                                  : 'Unggah Foto'}
                            </button>
                            {avatarFormDraft && (
                              <button
                                type="button"
                                disabled={avatarFormProcessing || isSaving}
                                onClick={() => {
                                  setAvatarFormDraft('');
                                  setFormError(null);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 disabled:opacity-60 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                                Hapus
                              </button>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 leading-snug">
                            Format JPG, PNG, atau WebP (otomatis dipotong persegi &amp; dikompresi).
                          </p>
                        </div>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="grant-username" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Username <span className="text-red-600">*</span>
                      </label>
                      <input
                        id="grant-username"
                        type="text"
                        required
                        autoCapitalize="none"
                        spellCheck={false}
                        value={usernameInput}
                        onChange={(e) => {
                          setUsernameInput(e.target.value.toLowerCase());
                          setFormError(null);
                        }}
                        placeholder={editingSlot.defaultUsername}
                        className="w-full px-3 py-2 text-sm font-mono text-slate-900 border border-slate-300 rounded-md focus:border-blue-700"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label htmlFor="grant-password" className="block text-xs font-medium text-slate-700">
                          Password <span className="text-red-600">*</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setPasswordInput(generateStrongPassword(14));
                            setShowPassword(false);
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:text-blue-800 cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          Acak Password Kuat
                        </button>
                      </div>
                      <div className="relative">
                        <input
                          id="grant-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          autoComplete="new-password"
                          value={passwordInput}
                          onChange={(e) => {
                            setPasswordInput(e.target.value);
                            setFormError(null);
                          }}
                          placeholder="Min. 10 karakter (huruf besar, kecil, angka)"
                          className="w-full pl-3 pr-9 py-2 text-sm font-mono text-slate-900 border border-slate-300 rounded-md focus:border-blue-700"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                          className="p-1.5 text-slate-400 hover:text-slate-700 absolute right-1 top-1/2 -translate-y-1/2 cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                      <div className="mt-1.5 space-y-1">
                        <div className="grid grid-cols-3 gap-1 h-1">
                          {[1, 2, 3].map((step) => (
                            <span
                              key={step}
                              className={`rounded-full transition-colors ${
                                passwordStrength.score >= step ? strengthColor : 'bg-slate-200'
                              }`}
                            />
                          ))}
                        </div>
                        <p className="text-[11px] text-slate-500 flex items-center justify-between gap-2">
                          <span>Password dienkripsi oleh Firebase Auth &amp; tidak disimpan di database.</span>
                          <span className={`font-medium shrink-0 ${strengthText}`}>{passwordStrength.label}</span>
                        </p>
                      </div>
                    </div>
                  </>
                )}

                {renderStationMultiPicker(
                  stationRows,
                  setStationRows,
                  'grant-station',
                  'Titik Pantau',
                  stationPins.length > 0
                    ? `Daftar diambil dari ${stationPins.length} pin KMZ di peta. Tekan tombol + untuk menambah titik pantau.`
                    : 'Belum ada file KMZ diunggah. Tekan tombol + untuk menambah titik pantau (bisa diedit kapan saja).',
                  () => setFormError(null),
                )}

                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeInput}
                    onChange={(e) => setActiveInput(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                  />
                  Aktifkan akses login segera
                </label>

                {formError && (
                  <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2 leading-relaxed">
                    {formError}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={closeEditor}
                    className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving || avatarFormProcessing}
                    className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                  >
                    {isSaving ? 'Membuat Akun...' : editingExistingGrant ? 'Ganti & Simpan' : 'Buat & Simpan'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
      {/* Edit linked map station modal (Admin only, without changing password) */}
      {stationEditGrant && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="station-edit-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 animate-bd-fade"
          onClick={() => setStationEditGrant(null)}
        >
          <div
            className="w-full max-w-md bg-white border border-slate-200 rounded-lg overflow-hidden animate-bd-modal max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
              <div>
                <h3 id="station-edit-title" className="font-display text-base font-semibold text-slate-900">
                  Atur Titik Pantau — {stationEditGrant.slotLabel}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Akun: <span className="font-mono">{stationEditGrant.username || stationEditGrant.email}</span>
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup dialog"
                onClick={() => setStationEditGrant(null)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveStationOnly(e)} className="p-6 space-y-4 overflow-y-auto">
              {renderStationMultiPicker(
                stationEditRows,
                setStationEditRows,
                'edit-grant-station',
                'Nama Titik Pantau',
                'Tekan tombol + untuk menambahkan lebih dari satu titik pantau bagi akun ini. Semua titik terhubung langsung ke pin peta OpenStreetMap.',
                () => setStationEditError(null),
              )}

              {stationEditError && (
                <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                  {stationEditError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={stationEditSaving}
                  onClick={() => setStationEditGrant(null)}
                  className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={stationEditSaving}
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#0b3d7a] rounded-md hover:bg-[#1254a1] disabled:opacity-60 cursor-pointer"
                >
                  {stationEditSaving ? 'Menyimpan...' : 'Simpan Titik'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Upload / replace / remove profile photo modal (Admin only) */}
      {avatarEditGrant && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="avatar-edit-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 animate-bd-fade"
          onClick={closeAvatarEditor}
        >
          <div
            className="w-full max-w-sm bg-white border border-slate-200 rounded-lg overflow-hidden animate-bd-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3
                  id="avatar-edit-title"
                  className="font-display text-base font-semibold text-slate-900 truncate"
                >
                  Foto Profil — {avatarEditGrant.slotLabel}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  Akun:{' '}
                  <span className="font-mono">
                    {avatarEditGrant.username || avatarEditGrant.email}
                  </span>
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup dialog"
                onClick={closeAvatarEditor}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-md cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveAvatar(e)} className="p-6 space-y-5">
              <div className="flex flex-col items-center gap-4">
                <div className="w-24 h-24 rounded-full overflow-hidden border-2 border-slate-200 bg-slate-100 flex items-center justify-center shadow-inner">
                  {avatarDraft ? (
                    <img
                      src={avatarDraft}
                      alt={`Pratinjau foto profil ${avatarEditGrant.slotLabel}`}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-3xl font-bold text-[#0b3d7a] bg-blue-50 w-full h-full flex items-center justify-center">
                      {avatarEditGrant.slotLabel.charAt(0).toUpperCase()}
                    </span>
                  )}
                </div>

                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleAvatarFileChange(e)}
                  className="sr-only"
                  aria-label="Pilih file foto profil"
                />

                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    disabled={avatarProcessing || avatarSaving}
                    onClick={() => avatarInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0b3d7a] bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 disabled:opacity-60 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {avatarProcessing
                      ? 'Memproses...'
                      : avatarDraft
                        ? 'Ganti Foto'
                        : 'Pilih / Unggah Foto'}
                  </button>
                  {avatarDraft && (
                    <button
                      type="button"
                      disabled={avatarProcessing || avatarSaving}
                      onClick={() => {
                        setAvatarDraft('');
                        setAvatarError(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 disabled:opacity-60 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Hapus Foto
                    </button>
                  )}
                </div>

                <p className="text-[11px] text-slate-500 text-center leading-relaxed">
                  Format JPG, PNG, atau WebP. Foto otomatis dipotong persegi dan dikompresi agar cepat dimuat.
                </p>
              </div>

              {avatarError && (
                <p
                  role="alert"
                  className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2"
                >
                  {avatarError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={avatarSaving}
                  onClick={closeAvatarEditor}
                  className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={avatarSaving || avatarProcessing}
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#0b3d7a] rounded-md hover:bg-[#1254a1] disabled:opacity-60 cursor-pointer"
                >
                  {avatarSaving ? 'Menyimpan...' : 'Simpan Foto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Edit officer name modal (Admin only, without changing password) */}
      {officerEditGrant && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="officer-edit-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 animate-bd-fade"
          onClick={() => setOfficerEditGrant(null)}
        >
          <div
            className="w-full max-w-sm bg-white border border-slate-200 rounded-lg overflow-hidden animate-bd-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3
                  id="officer-edit-title"
                  className="font-display text-base font-semibold text-slate-900 truncate"
                >
                  Nama Petugas — {officerEditGrant.slotLabel}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  Akun:{' '}
                  <span className="font-mono">
                    {officerEditGrant.username || officerEditGrant.email}
                  </span>
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup dialog"
                onClick={() => setOfficerEditGrant(null)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-md cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveOfficerNameOnly(e)} className="p-6 space-y-4">
              <div>
                <label
                  htmlFor="edit-officer-name-input"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Nama Lengkap Petugas
                </label>
                <input
                  id="edit-officer-name-input"
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.OFFICER_NAME_MAX}
                  value={officerEditInput}
                  onChange={(e) => {
                    setOfficerEditInput(e.target.value);
                    setOfficerEditError(null);
                  }}
                  placeholder="contoh: Budi Santoso"
                  autoFocus
                  className="w-full px-3 py-2 text-sm text-slate-900 border border-slate-300 rounded-md focus:border-blue-700"
                />
                <p className="text-[11px] text-slate-500 mt-1.5">
                  Kosongkan lalu simpan jika ingin menghapus nama petugas.
                </p>
              </div>

              {officerEditError && (
                <p
                  role="alert"
                  className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2"
                >
                  {officerEditError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={officerEditSaving}
                  onClick={() => setOfficerEditGrant(null)}
                  className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={officerEditSaving}
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#0b3d7a] rounded-md hover:bg-[#1254a1] disabled:opacity-60 cursor-pointer"
                >
                  {officerEditSaving ? 'Menyimpan...' : 'Simpan Nama'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
