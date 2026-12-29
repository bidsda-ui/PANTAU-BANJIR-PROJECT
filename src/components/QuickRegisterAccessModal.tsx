import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Check, Copy, Eye, EyeOff, RefreshCw, Trash2, Upload, UserPlus, Users, X } from 'lucide-react';
import {
  ACCESS_SLOTS,
  type AccessGrant,
  type AccessSlot,
  BLUEPRINT_LIMITS,
  ROLE_PERMISSION_MATRIX,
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

interface QuickRegisterAccessModalProps {
  isOpen: boolean;
  grants: AccessGrant[];
  onClose: () => void;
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
  onCopiedCredentials: (message: string) => void;
}

type ModalMode = 'single' | 'batch';

interface CreatedCredentialCard {
  items: { slotLabel: string; role: UserRole; username: string; password: string; officerName?: string }[];
  failed: { slotLabel: string; username: string; reason: string }[];
}

export function QuickRegisterAccessModal({
  isOpen,
  grants,
  onClose,
  onCreateUsernameAccount,
  onAssignAdminEmail,
  onAssignBatchUsername,
  onCopiedCredentials,
}: QuickRegisterAccessModalProps) {
  const [mode, setMode] = useState<ModalMode>('single');
  const [selectedRole, setSelectedRole] = useState<UserRole>(UserRole.UPT);
  const [selectedSlotId, setSelectedSlotId] = useState<string>('upt_purwosari');
  const [usernameInput, setUsernameInput] = useState('upt.purwosari');
  const [passwordInput, setPasswordInput] = useState(() => generateStrongPassword(14));
  const [showPassword, setShowPassword] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [officerNameInput, setOfficerNameInput] = useState('');
  const [avatarDraft, setAvatarDraft] = useState('');
  const [avatarProcessing, setAvatarProcessing] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [activeInput, setActiveInput] = useState(true);
  const [batchText, setBatchText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [createdCard, setCreatedCard] = useState<CreatedCredentialCard | null>(null);

  const grantBySlot = useMemo(() => {
    const map = new Map<string, AccessGrant>();
    grants.forEach((g) => map.set(g.slotId, g));
    return map;
  }, [grants]);

  const roleSlots = useMemo(
    () => ACCESS_SLOTS.filter((s) => s.role === selectedRole),
    [selectedRole],
  );

  const usedUsernames = useMemo(
    () =>
      new Set(
        grants
          .map((g) => (g.username || '').trim().toLowerCase())
          .filter(Boolean),
      ),
    [grants],
  );

  const batchPreview = useMemo(() => {
    if (!batchText.trim()) return { valid: [] as BatchUsernameCredential[], issues: [] as string[] };
    const lines = batchText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const emptyPetugas = ACCESS_SLOTS.filter(
      (s) => s.role === UserRole.PETUGAS && !grantBySlot.has(s.slotId),
    );
    const takenSlots = new Set<string>();
    const takenUsernames = new Set<string>(usedUsernames);
    let nextPetugasIdx = 0;

    const valid: BatchUsernameCredential[] = [];
    const issues: string[] = [];

    lines.forEach((line, idx) => {
      const parts = line.split(/[,;\t]+/).map((p) => p.trim()).filter(Boolean);
      let slot: AccessSlot | undefined;
      let username = '';
      let password = '';

      if (parts.length >= 3) {
        const slotCandidate = parts[0].toUpperCase();
        username = normalizeUsername(parts[1]);
        password = parts[2];
        slot = ACCESS_SLOTS.find(
          (s) =>
            s.role !== UserRole.ADMIN &&
            (s.slotLabel.toUpperCase() === slotCandidate ||
              s.slotId.toUpperCase() === slotCandidate),
        );
        if (!slot) {
          issues.push(`Baris ${idx + 1}: Nama slot UPT/Petugas "${parts[0]}" tidak dikenali.`);
          return;
        }
      } else if (parts.length === 2) {
        username = normalizeUsername(parts[0]);
        password = parts[1];
        while (
          nextPetugasIdx < emptyPetugas.length &&
          takenSlots.has(emptyPetugas[nextPetugasIdx].slotId)
        ) {
          nextPetugasIdx += 1;
        }
        slot = emptyPetugas[nextPetugasIdx];
        if (!slot) {
          issues.push(`Baris ${idx + 1}: Semua slot PETUGAS 1–57 sudah terisi.`);
          return;
        }
      } else {
        issues.push(`Baris ${idx + 1}: Format minimal "username, password" atau "SLOT, username, password".`);
        return;
      }

      if (!isValidUsername(username)) {
        issues.push(
          `Baris ${idx + 1}: Username "${username}" harus ${BLUEPRINT_LIMITS.USERNAME_MIN}–${BLUEPRINT_LIMITS.USERNAME_MAX} karakter (huruf kecil, angka, titik, garis bawah, atau hubung).`,
        );
        return;
      }
      const pwCheck = validateStrongPassword(password, username);
      if (!pwCheck.valid) {
        issues.push(`Baris ${idx + 1}: Password untuk "${username}" — ${pwCheck.reason}`);
        return;
      }
      if (takenUsernames.has(username)) {
        issues.push(`Baris ${idx + 1}: Username "${username}" sudah digunakan.`);
        return;
      }
      if (takenSlots.has(slot.slotId)) {
        issues.push(`Baris ${idx + 1}: Slot ${slot.slotLabel} dipakai ganda dalam daftar.`);
        return;
      }
      if (parts.length >= 3 && grantBySlot.has(slot.slotId)) {
        const existing = grantBySlot.get(slot.slotId);
        issues.push(`Baris ${idx + 1}: Slot ${slot.slotLabel} sudah terisi (${existing?.username || existing?.email}).`);
        return;
      }

      takenSlots.add(slot.slotId);
      takenUsernames.add(username);
      if (parts.length === 2) nextPetugasIdx += 1;
      valid.push({ slot, username, password });
    });

    return { valid, issues };
  }, [batchText, grantBySlot, usedUsernames]);

  if (!isOpen) return null;

  const resetAndClose = () => {
    setCreatedCard(null);
    setOfficerNameInput('');
    setAvatarDraft('');
    setAvatarProcessing(false);
    setError(null);
    onClose();
  };

  const handleAvatarFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Pilih file gambar (JPG, PNG, atau WebP) untuk foto profil.');
      return;
    }
    setAvatarProcessing(true);
    setError(null);
    try {
      const compressed = await compressImageToAvatar(file, 180);
      if (!compressed) {
        setError('Gambar gagal diproses atau terlalu besar. Gunakan foto lain.');
        return;
      }
      setAvatarDraft(compressed);
    } catch {
      setError('Gagal membaca file gambar foto profil.');
    } finally {
      setAvatarProcessing(false);
    }
  };

  const handleRoleChange = (role: UserRole) => {
    setSelectedRole(role);
    const firstEmpty =
      ACCESS_SLOTS.find((s) => s.role === role && !grantBySlot.has(s.slotId)) ??
      ACCESS_SLOTS.find((s) => s.role === role);
    if (firstEmpty) {
      setSelectedSlotId(firstEmpty.slotId);
      if (role !== UserRole.ADMIN) {
        setUsernameInput(firstEmpty.defaultUsername);
      }
    }
    setError(null);
  };

  const handleSlotSelectChange = (slotId: string) => {
    setSelectedSlotId(slotId);
    const slot = ACCESS_SLOTS.find((s) => s.slotId === slotId);
    if (slot && slot.role !== UserRole.ADMIN) {
      setUsernameInput(slot.defaultUsername);
    }
    setError(null);
  };

  const handleSingleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const slot = ACCESS_SLOTS.find((s) => s.slotId === selectedSlotId);
    if (!slot) return;

    if (slot.role === UserRole.ADMIN) {
      const trimmedEmail = emailInput.trim().toLowerCase();
      if (!isValidEmailFormat(trimmedEmail)) {
        setError('Masukkan alamat email Google Admin yang valid (contoh: nama@gmail.com).');
        return;
      }
      const conflict = grants.find(
        (g) => g.email.toLowerCase() === trimmedEmail && g.slotId !== slot.slotId,
      );
      if (conflict) {
        setError(`Email ini sudah terdaftar pada ${conflict.slotLabel}.`);
        return;
      }
      setIsSaving(true);
      setError(null);
      try {
        await onAssignAdminEmail(slot, trimmedEmail, activeInput, grantBySlot.get(slot.slotId) ?? null);
        setEmailInput('');
        resetAndClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal menyimpan akses Admin.');
      } finally {
        setIsSaving(false);
      }
      return;
    }

    const cleanUsername = normalizeUsername(usernameInput);
    if (!isValidUsername(cleanUsername)) {
      setError(
        `Username harus ${BLUEPRINT_LIMITS.USERNAME_MIN}–${BLUEPRINT_LIMITS.USERNAME_MAX} karakter (huruf kecil, angka, ".", "_", atau "-").`,
      );
      return;
    }
    const pwCheck = validateStrongPassword(passwordInput, cleanUsername);
    if (!pwCheck.valid) {
      setError(pwCheck.reason || `Password minimal ${BLUEPRINT_LIMITS.PASSWORD_MIN} karakter dengan huruf besar, kecil, dan angka.`);
      return;
    }
    const conflict = grants.find(
      (g) => (g.username || '').toLowerCase() === cleanUsername && g.slotId !== slot.slotId,
    );
    if (conflict) {
      setError(`Username "${cleanUsername}" sudah digunakan oleh ${conflict.slotLabel}.`);
      return;
    }

    const cleanOfficerName = officerNameInput.trim().replace(/\s+/g, ' ');
    if (cleanOfficerName.length > BLUEPRINT_LIMITS.OFFICER_NAME_MAX) {
      setError(`Nama petugas maksimal ${BLUEPRINT_LIMITS.OFFICER_NAME_MAX} karakter.`);
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      await onCreateUsernameAccount(
        slot,
        cleanUsername,
        passwordInput,
        activeInput,
        grantBySlot.get(slot.slotId) ?? null,
        [],
        cleanOfficerName,
        avatarDraft,
      );
      setCreatedCard({
        items: [
          {
            slotLabel: slot.slotLabel,
            role: slot.role,
            username: cleanUsername,
            password: passwordInput,
            officerName: cleanOfficerName || undefined,
          },
        ],
        failed: [],
      });
      setOfficerNameInput('');
      setAvatarDraft('');
      setPasswordInput(generateStrongPassword(14));
      setShowPassword(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat akun login.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleBatchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (batchPreview.valid.length === 0) {
      setError('Tambahkan minimal satu baris akun yang valid.');
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      const result = await onAssignBatchUsername(batchPreview.valid);
      setCreatedCard({
        items: result.created.map((item) => ({
          slotLabel: item.slot.slotLabel,
          role: item.slot.role,
          username: item.username,
          password: item.password,
        })),
        failed: result.failed,
      });
      if (result.created.length > 0 && result.failed.length === 0) {
        setBatchText('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat akun massal.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyCredentials = async () => {
    if (!createdCard) return;
    const appUrl = getAppShareUrl();
    const blocks = createdCard.items.map((item) => {
      const desc =
        item.role === UserRole.PIMPINAN
          ? 'Pimpinan (lihat dashboard, titik pantau, tabel laporan, cetak & ekspor)'
          : item.role === UserRole.UPT
            ? 'UPT (isi laporan, ubah tabel, unduh Excel)'
            : 'Petugas (mengisi Tabel Laporan)';
      return [
        `${item.slotLabel} — ${desc}`,
        ...(item.officerName ? [`Nama Petugas: ${item.officerName}`] : []),
        `Username: ${item.username}`,
        `Password: ${item.password}`,
      ].join('\n');
    });

    const text = [
      'Akses Login Aplikasi BukuData',
      `Tautan aplikasi: ${appUrl}`,
      '',
      ...blocks.map((b, i) => (i > 0 ? `\n${b}` : b)),
      '',
      'Buka tautan, pilih tab "Pimpinan / UPT / Petugas", lalu masukkan Username & Password di atas.',
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback silent
    }
    onCopiedCredentials(
      createdCard.items.length === 1
        ? `Info login ${createdCard.items[0].slotLabel} disalin ke clipboard.`
        : `${createdCard.items.length} info login disalin ke clipboard.`,
    );
  };

  const activeSlotObj = ACCESS_SLOTS.find((s) => s.slotId === selectedSlotId);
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-reg-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 animate-bd-fade"
      onClick={resetAndClose}
    >
      <div
        className="w-full max-w-xl bg-white border border-slate-200 rounded-lg overflow-hidden animate-bd-modal max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 id="quick-reg-title" className="font-display text-base font-semibold text-slate-900">
              {createdCard ? 'Kredensial Siap Disalin' : 'Buat Akun Login Pimpinan / UPT / Petugas'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {createdCard
                ? 'Salin username & password sekarang. Password tidak disimpan di database.'
                : 'Buat username & password langsung tanpa memerlukan email pengguna.'}
            </p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Tutup dialog"
            className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {createdCard ? (
          <div className="p-6 space-y-4 overflow-y-auto">
            {createdCard.items.length > 0 && (
              <div className="bg-emerald-50/70 border border-emerald-200 rounded-md p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
                  <Check className="w-4 h-4" />
                  {createdCard.items.length} akun login berhasil dibuat & aktif
                </div>
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {createdCard.items.map((item) => (
                    <div
                      key={`${item.slotLabel}-${item.username}`}
                      className="bg-white border border-emerald-200/80 rounded-md px-3.5 py-2.5 text-xs grid grid-cols-1 sm:grid-cols-3 gap-2"
                    >
                      <div>
                        <span className="text-slate-500 block text-[11px]">Slot</span>
                        <span className="font-semibold text-slate-900 block">{item.slotLabel}</span>
                        {item.officerName && (
                          <span className="text-[11px] text-slate-600 block truncate">
                            {item.officerName}
                          </span>
                        )}
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[11px]">Username</span>
                        <span className="font-mono font-medium text-slate-900">{item.username}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[11px]">Password</span>
                        <span className="font-mono font-medium text-blue-700 select-all">{item.password}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {createdCard.failed.length > 0 && (
              <div className="bg-red-50 border border-red-200 rounded-md p-3.5 space-y-1.5">
                <div className="text-xs font-semibold text-red-800">
                  {createdCard.failed.length} akun gagal dibuat:
                </div>
                <ul className="space-y-1 text-xs text-red-700">
                  {createdCard.failed.map((f, i) => (
                    <li key={i}>
                      <strong>{f.slotLabel}</strong> ({f.username}): {f.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <p className="text-[11px] text-slate-500 leading-relaxed">
              Demi keamanan, aplikasi tidak menyimpan password asli di database. Kirimkan data di atas kepada pengguna via WhatsApp atau pesan. Jika lupa password, cabut akses lama lalu buat username baru pada slot tersebut.
            </p>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setCreatedCard(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                Buat Akun Lain
              </button>
              {createdCard.items.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleCopyCredentials()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
                >
                  <Copy className="w-4 h-4" />
                  Salin Pesan Login
                </button>
              )}
              <button
                type="button"
                onClick={resetAndClose}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 cursor-pointer"
              >
                Selesai
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Mode Tabs */}
            <div className="px-6 pt-4">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md">
                <button
                  type="button"
                  onClick={() => {
                    setMode('single');
                    setError(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                    mode === 'single'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Buat Satu Akun
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('batch');
                    setError(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                    mode === 'batch'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  Buat Banyak (Massal)
                </button>
              </div>
            </div>

            {mode === 'single' ? (
              <form onSubmit={handleSingleSubmit} noValidate className="p-6 space-y-4 overflow-y-auto">
                <div>
                  <span className="block text-xs font-medium text-slate-700 mb-1.5">
                    Jenis Akun / Peran
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { role: UserRole.PIMPINAN, label: 'PIMPINAN (1)', desc: 'Username & Sandi' },
                      { role: UserRole.UPT, label: 'UPT (4)', desc: 'Username & Sandi' },
                      { role: UserRole.PETUGAS, label: 'PETUGAS (57)', desc: 'Username & Sandi' },
                      { role: UserRole.ADMIN, label: 'ADMIN', desc: 'Email Google' },
                    ].map((opt) => (
                      <button
                        key={opt.role}
                        type="button"
                        onClick={() => handleRoleChange(opt.role)}
                        className={`p-2.5 text-left rounded-md border transition-colors cursor-pointer ${
                          selectedRole === opt.role
                            ? 'border-blue-700 bg-blue-50/60'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="text-xs font-semibold text-slate-900">{opt.label}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{opt.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="qr-slot" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Pilih Nama Slot <span className="text-red-600">*</span>
                  </label>
                  <select
                    id="qr-slot"
                    value={selectedSlotId}
                    onChange={(e) => handleSlotSelectChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:border-blue-700"
                  >
                    {roleSlots.map((slot) => {
                      const existing = grantBySlot.get(slot.slotId);
                      const label = existing ? existing.username || existing.email : 'tersedia';
                      return (
                        <option key={slot.slotId} value={slot.slotId}>
                          {slot.slotLabel} — {label}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {selectedRole === UserRole.ADMIN ? (
                  <div>
                    <label htmlFor="qr-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Alamat Email Google Admin <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="qr-email"
                      type="email"
                      required
                      value={emailInput}
                      onChange={(e) => {
                        setEmailInput(e.target.value);
                        setError(null);
                      }}
                      placeholder="contoh@gmail.com"
                      className="w-full px-3 py-2 text-sm font-mono text-slate-900 bg-white border border-slate-300 rounded-md focus:border-blue-700"
                    />
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    <div>
                      <label htmlFor="qr-officer-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Nama Petugas <span className="text-slate-400 font-normal">(opsional)</span>
                      </label>
                      <input
                        id="qr-officer-name"
                        type="text"
                        maxLength={BLUEPRINT_LIMITS.OFFICER_NAME_MAX}
                        value={officerNameInput}
                        onChange={(e) => {
                          setOfficerNameInput(e.target.value);
                          setError(null);
                        }}
                        placeholder="contoh: Budi Santoso"
                        className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-md focus:border-blue-700"
                      />
                    </div>

                    <div>
                      <span className="block text-xs font-medium text-slate-700 mb-1.5">
                        Unggah Foto Profil <span className="text-slate-400 font-normal">(opsional)</span>
                      </span>
                      <div className="flex items-center gap-3 p-2.5 bg-slate-50 border border-slate-200 rounded-md">
                        <div className="w-12 h-12 rounded-full overflow-hidden border border-slate-300 bg-white flex items-center justify-center shrink-0">
                          {avatarDraft ? (
                            <img
                              src={avatarDraft}
                              alt="Pratinjau foto profil"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="text-base font-bold text-[#0b3d7a] bg-blue-50 w-full h-full flex items-center justify-center">
                              {(officerNameInput.trim() || activeSlotObj?.slotLabel || 'P').charAt(0).toUpperCase()}
                            </span>
                          )}
                        </div>
                        <input
                          ref={avatarInputRef}
                          type="file"
                          accept="image/*"
                          onChange={(e) => void handleAvatarFileChange(e)}
                          className="sr-only"
                          aria-label="Pilih foto profil petugas"
                        />
                        <div className="min-w-0 flex-1 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={avatarProcessing || isSaving}
                            onClick={() => avatarInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0b3d7a] bg-white border border-blue-200 rounded-md hover:bg-blue-50 disabled:opacity-60 cursor-pointer"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            {avatarProcessing
                              ? 'Memproses...'
                              : avatarDraft
                                ? 'Ganti Foto'
                                : 'Unggah Foto'}
                          </button>
                          {avatarDraft && (
                            <button
                              type="button"
                              disabled={avatarProcessing || isSaving}
                              onClick={() => {
                                setAvatarDraft('');
                                setError(null);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 disabled:opacity-60 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              Hapus
                            </button>
                          )}
                          <span className="w-full text-[11px] text-slate-500">
                            JPG, PNG, atau WebP (otomatis dipotong persegi &amp; dikompresi).
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label htmlFor="qr-username" className="block text-xs font-medium text-slate-700 mb-1.5">
                          Username <span className="text-red-600">*</span>
                        </label>
                        <input
                          id="qr-username"
                          type="text"
                          required
                          autoCapitalize="none"
                          spellCheck={false}
                          value={usernameInput}
                          onChange={(e) => {
                            setUsernameInput(e.target.value.toLowerCase());
                            setError(null);
                          }}
                          placeholder="upt.purwosari"
                          className="w-full px-3 py-2 text-sm font-mono text-slate-900 bg-white border border-slate-300 rounded-md focus:border-blue-700"
                        />
                        <p className="text-[11px] text-slate-400 mt-1">
                          Huruf kecil, angka, titik, _ atau -
                        </p>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label htmlFor="qr-password" className="block text-xs font-medium text-slate-700">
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
                            Acak Kuat
                          </button>
                        </div>
                        <div className="relative">
                          <input
                            id="qr-password"
                            type={showPassword ? 'text' : 'password'}
                            required
                            autoComplete="new-password"
                            value={passwordInput}
                            onChange={(e) => {
                              setPasswordInput(e.target.value);
                              setError(null);
                            }}
                            placeholder="Min. 10 karakter (huruf besar, kecil, angka)"
                            className="w-full pl-3 pr-9 py-2 text-sm font-mono text-slate-900 bg-white border border-slate-300 rounded-md focus:border-blue-700"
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
                            <span>Dienkripsi Firebase Auth</span>
                            <span className={`font-medium ${strengthText}`}>{passwordStrength.label}</span>
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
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

                {activeSlotObj && (
                  <div className="bg-slate-50 border border-slate-200 rounded-md p-3 text-xs text-slate-600 grid grid-cols-2 gap-1.5">
                    <div>
                      · Isi Laporan:{' '}
                      <strong className="text-slate-900">
                        {ROLE_PERMISSION_MATRIX[activeSlotObj.role].canCreateReports ? 'Ya' : 'Tidak'}
                      </strong>
                    </div>
                    <div>
                      · Ubah Tabel:{' '}
                      <strong className="text-slate-900">
                        {!ROLE_PERMISSION_MATRIX[activeSlotObj.role].canEditReports
                          ? 'Tidak'
                          : activeSlotObj.role === UserRole.UPT
                            ? 'Ya (titik pantau akses)'
                            : 'Ya'}
                      </strong>
                    </div>
                    <div>
                      · Unduh Excel:{' '}
                      <strong className="text-slate-900">
                        {ROLE_PERMISSION_MATRIX[activeSlotObj.role].canExportExcel ? 'Ya' : 'Tidak'}
                      </strong>
                    </div>
                    <div>
                      · Kelola Login:{' '}
                      <strong className="text-slate-900">
                        {ROLE_PERMISSION_MATRIX[activeSlotObj.role].canGrantLogin ? 'Ya' : 'Tidak'}
                      </strong>
                    </div>
                  </div>
                )}

                {error && (
                  <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2 leading-relaxed">
                    {error}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={resetAndClose}
                    className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving || avatarProcessing}
                    className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                  >
                    {isSaving ? 'Membuat Akun...' : 'Buat Akun & Aktifkan'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleBatchSubmit} className="p-6 space-y-4 overflow-y-auto">
                <div>
                  <label htmlFor="qr-batch" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Daftar Akun (satu per baris)
                  </label>
                  <textarea
                    id="qr-batch"
                    rows={5}
                    value={batchText}
                    onChange={(e) => {
                      setBatchText(e.target.value);
                      setError(null);
                    }}
                    placeholder={`UPT PURWOSARI, upt.purwosari, Sda2026!\nUPT PANDAAN, upt.pandaan, Pandaan#26\npetugas1, Petugas01\npetugas2, Petugas02`}
                    className="w-full px-3 py-2 text-xs font-mono text-slate-900 bg-white border border-slate-300 rounded-md focus:border-blue-700 leading-relaxed"
                  />
                  <p className="text-[11px] text-slate-500 mt-1.5 leading-relaxed">
                    Format: <span className="font-mono">NAMA SLOT, username, password</span> untuk memilih slot UPT/Petugas tertentu, atau <span className="font-mono">username, password</span> untuk mengisi otomatis slot PETUGAS kosong berikutnya.
                  </p>
                </div>

                {batchPreview.valid.length > 0 && (
                  <div className="bg-emerald-50/60 border border-emerald-200 rounded-md p-3 max-h-36 overflow-y-auto">
                    <div className="text-xs font-semibold text-emerald-800 mb-1.5 flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5" />
                      Siap dibuat ({batchPreview.valid.length} akun)
                    </div>
                    <ul className="space-y-1 text-xs font-mono text-emerald-900">
                      {batchPreview.valid.map((item) => (
                        <li key={item.slot.slotId}>
                          {item.slot.slotLabel} → {item.username}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {batchPreview.issues.length > 0 && (
                  <div className="bg-amber-50 border border-amber-200 rounded-md p-3 max-h-28 overflow-y-auto">
                    <ul className="space-y-1 text-xs text-amber-800">
                      {batchPreview.issues.map((msg, i) => (
                        <li key={i}>{msg}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {error && (
                  <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2 leading-relaxed">
                    {error}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={resetAndClose}
                    className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving || batchPreview.valid.length === 0}
                    className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                  >
                    {isSaving
                      ? 'Membuat Akun...'
                      : `Buat ${batchPreview.valid.length} Akun`}
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}
