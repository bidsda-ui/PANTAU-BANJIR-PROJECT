import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Camera, Eye, EyeOff, FileSpreadsheet, User, Waves } from 'lucide-react';

interface SignInViewProps {
  isSigningIn: boolean;
  authError: string | null;
  onClearError: () => void;
  onSignInGoogle: () => void;
  onSignInUsername: (username: string, password: string) => void;
}

export function SignInView({
  isSigningIn,
  authError,
  onClearError,
  onSignInGoogle,
  onSignInUsername,
}: SignInViewProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null);
  const [cooldownSecondsLeft, setCooldownSecondsLeft] = useState(0);
  const pendingAttemptRef = useRef(false);

  useEffect(() => {
    if (!authError || !pendingAttemptRef.current) return;
    pendingAttemptRef.current = false;
    setFailedAttempts((prev) => {
      const next = prev + 1;
      if (next >= 5) {
        setCooldownUntil(Date.now() + 30_000);
        setCooldownSecondsLeft(30);
        return 0;
      }
      return next;
    });
  }, [authError]);

  useEffect(() => {
    if (!cooldownUntil) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
      setCooldownSecondsLeft(left);
      if (left <= 0) setCooldownUntil(null);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownUntil]);

  const isLockedOut = cooldownSecondsLeft > 0;

  const handleUsernameSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (isLockedOut) return;
    const cleanUser = username.trim().toLowerCase();
    if (!cleanUser) {
      setLocalError('Masukkan username yang diberikan oleh Admin.');
      return;
    }
    if (!password) {
      setLocalError('Masukkan password Anda.');
      return;
    }
    setLocalError(null);
    pendingAttemptRef.current = true;
    onSignInUsername(cleanUser, password);
  };

  const displayedError = isLockedOut
    ? `Terlalu banyak percobaan gagal. Silakan tunggu ${cooldownSecondsLeft} detik sebelum mencoba lagi.`
    : localError || authError;

  return (
    <div className="min-h-screen bg-[#f2f5f9] flex flex-col">
      <header className="w-full bg-[#0b3d7a] border-b-2 border-[#eab308]">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-6">
          <a
            href="#beranda"
            className="flex items-center gap-3 min-w-0 shrink-0"
          >
            <div className="w-8 h-8 rounded bg-[#facc15] flex items-center justify-center shrink-0">
              <Waves className="w-4.5 h-4.5 text-[#0b3d7a]" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold tracking-wide text-white leading-tight truncate">
                PANTAU BANJIR
              </div>
              <div className="text-[10px] text-[#facc15] font-medium truncate">
                Kabupaten Pasuruan
              </div>
            </div>
          </a>
          <button
            type="button"
            onClick={() => {
              setLocalError(null);
              onClearError();
              onSignInGoogle();
            }}
            disabled={isSigningIn}
            className="px-4 py-2 text-xs sm:text-sm font-bold text-[#0b3d7a] bg-[#facc15] rounded-md hover:bg-[#eab308] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isSigningIn ? 'Menghubungkan...' : 'Login Admin'}
          </button>
        </div>
      </header>

      <main id="beranda" className="flex-1 flex flex-col justify-center">
        <section id="ringkasan" className="max-w-6xl w-full mx-auto px-6 py-10 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            {/* Left: Brand Headline + Clean Login Card */}
            <div className="lg:col-span-5 flex flex-col">
              <p className="text-xs font-semibold text-[#1254a1] tracking-wide uppercase mb-2">
                SISTEM PEMANTAUAN BANJIR
              </p>
              <h1 className="font-display text-2xl sm:text-[26px] font-bold text-[#0b3d7a] tracking-tight leading-[1.22] mb-6">
                PANTAU BANJIR DINAS SUMBER DAYA AIR, BINA MARGA DAN BINA KONSTRUKSI KABUPATEN PASURUAN
              </h1>

              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center gap-2 text-xs font-semibold text-[#0b3d7a]">
                  <User className="w-3.5 h-3.5" />
                  UPT / Petugas
                </div>

                <form onSubmit={handleUsernameSubmit} noValidate className="p-5 space-y-4">
                  <div>
                    <label htmlFor="login-username" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Username
                    </label>
                    <input
                      id="login-username"
                      type="text"
                      autoComplete="username"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={username}
                      onChange={(e) => {
                        setUsername(e.target.value);
                        setLocalError(null);
                        onClearError();
                      }}
                      placeholder="contoh: upt.purwosari atau petugas1"
                      className="w-full px-3 py-2.5 text-sm font-mono text-slate-900 bg-white border border-slate-300 rounded-md focus:border-blue-700 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="login-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          setLocalError(null);
                          onClearError();
                        }}
                        placeholder="Masukkan password"
                        className="w-full pl-3 pr-10 py-2.5 text-sm font-mono text-slate-900 bg-white border border-slate-300 rounded-md focus:border-blue-700 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                        className="p-1.5 text-slate-400 hover:text-slate-700 absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {displayedError && (
                    <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2.5 leading-relaxed">
                      {displayedError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={isSigningIn || isLockedOut}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0b3d7a] rounded-md hover:bg-[#1254a1] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {isLockedOut
                      ? `Tunggu ${cooldownSecondsLeft} detik`
                      : isSigningIn
                        ? 'Memeriksa akun...'
                        : 'Masuk'}
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Belum memiliki akun atau lupa password? Minta Admin untuk membuat atau mengganti akses login Anda.
                  </p>
                </form>
              </div>
            </div>

            {/* Right: Crisp TABEL LAPORAN Preview */}
            <div className="lg:col-span-7 flex flex-col lg:pt-8">
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
                <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-4">
                  <div className="text-xs font-semibold text-slate-800 tracking-wide">
                    TABEL LAPORAN
                  </div>
                  <div className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
                    8 kolom standar
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/50 text-slate-600 font-semibold">
                        <th className="py-2.5 px-3 text-center border-r border-slate-200 whitespace-nowrap">NO</th>
                        <th className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap">TANGGAL</th>
                        <th className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap">HARI</th>
                        <th className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap">PUKUL</th>
                        <th className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap">TITIK PANTAU</th>
                        <th className="py-2.5 px-3 border-r border-slate-200 text-right whitespace-nowrap">TMA</th>
                        <th className="py-2.5 px-3 border-r border-slate-200 text-right whitespace-nowrap">LIMPASAN</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">DOKUMENTASI</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-slate-700">
                      <tr>
                        <td className="py-3 px-3 text-center font-mono tabular-nums border-r border-slate-100">1</td>
                        <td className="py-3 px-3 font-mono tabular-nums border-r border-slate-100 whitespace-nowrap">26/12/2026</td>
                        <td className="py-3 px-3 border-r border-slate-100 whitespace-nowrap">Sabtu</td>
                        <td className="py-3 px-3 font-mono tabular-nums border-r border-slate-100 whitespace-nowrap">07:00</td>
                        <td className="py-3 px-3 font-medium text-slate-900 border-r border-slate-100 whitespace-nowrap">Bendung Utama Purwosari</td>
                        <td className="py-3 px-3 font-mono tabular-nums text-right border-r border-slate-100 whitespace-nowrap">145 cm</td>
                        <td className="py-3 px-3 font-mono tabular-nums text-right border-r border-slate-100 whitespace-nowrap">0 cm</td>
                        <td className="py-3 px-3 text-slate-500 whitespace-nowrap">Normal</td>
                      </tr>
                      <tr>
                        <td className="py-3 px-3 text-center font-mono tabular-nums border-r border-slate-100">2</td>
                        <td className="py-3 px-3 font-mono tabular-nums border-r border-slate-100 whitespace-nowrap">26/12/2026</td>
                        <td className="py-3 px-3 border-r border-slate-100 whitespace-nowrap">Sabtu</td>
                        <td className="py-3 px-3 font-mono tabular-nums border-r border-slate-100 whitespace-nowrap">14:15</td>
                        <td className="py-3 px-3 font-medium text-slate-900 border-r border-slate-100 whitespace-nowrap">Pos Pantau Pandaan</td>
                        <td className="py-3 px-3 font-mono tabular-nums text-right border-r border-slate-100 whitespace-nowrap">185 cm</td>
                        <td className="py-3 px-3 font-mono tabular-nums text-right text-amber-700 font-medium border-r border-slate-100 whitespace-nowrap">12 cm</td>
                        <td className="py-3 px-3 text-slate-500 whitespace-nowrap">Tautan foto</td>
                      </tr>
                      <tr>
                        <td className="py-3 px-3 text-center font-mono tabular-nums border-r border-slate-100">3</td>
                        <td className="py-3 px-3 font-mono tabular-nums border-r border-slate-100 whitespace-nowrap">27/12/2026</td>
                        <td className="py-3 px-3 border-r border-slate-100 whitespace-nowrap">Minggu</td>
                        <td className="py-3 px-3 font-mono tabular-nums border-r border-slate-100 whitespace-nowrap">07:00</td>
                        <td className="py-3 px-3 font-medium text-slate-900 border-r border-slate-100 whitespace-nowrap">Saluran Kejayan Selatan</td>
                        <td className="py-3 px-3 font-mono tabular-nums text-right border-r border-slate-100 whitespace-nowrap">118 cm</td>
                        <td className="py-3 px-3 font-mono tabular-nums text-right border-r border-slate-100 whitespace-nowrap">0 cm</td>
                        <td className="py-3 px-3 text-slate-500 whitespace-nowrap">Aman</td>
                      </tr>
                      <tr className="bg-slate-50/40">
                        <td className="py-3 px-3 text-center font-mono tabular-nums text-slate-400 border-r border-slate-100">4</td>
                        <td className="py-3 px-3 text-slate-400 border-r border-slate-100" colSpan={7}>
                          Baris baru otomatis ditambahkan saat laporan disimpan
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4 mt-5">
                <div className="bg-white border border-slate-200 rounded-md p-3.5">
                  <div className="font-mono text-lg font-semibold text-slate-900 tabular-nums">1</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Akun Admin (Google)</div>
                </div>
                <div className="bg-white border border-slate-200 rounded-md p-3.5">
                  <div className="font-mono text-lg font-semibold text-blue-700 tabular-nums">4</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">UPT (Username & Sandi)</div>
                </div>
                <div className="bg-white border border-slate-200 rounded-md p-3.5">
                  <div className="font-mono text-lg font-semibold text-slate-900 tabular-nums">57</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Petugas (Username & Sandi)</div>
                </div>
              </div>
            </div>
          </div>

          <div id="kolom" className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-14 pt-10 border-t border-slate-200">
            <div>
              <div className="flex items-center gap-2.5 mb-2">
                <Waves className="w-4 h-4 text-blue-700" />
                <h2 className="font-display text-[15px] font-semibold text-slate-900">
                  Muka Air & Limpasan
                </h2>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                Catat Tinggi Muka Air dan Tinggi Limpasan/Loberan dalam satuan cm atau m dengan ringkasan nilai tertinggi otomatis per titik pantau.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2.5 mb-2">
                <Camera className="w-4 h-4 text-blue-700" />
                <h2 className="font-display text-[15px] font-semibold text-slate-900">
                  Dokumentasi Terlampir
                </h2>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                Sertakan tautan foto Google Drive atau URL gambar beserta keterangan lapangan yang dapat dipratinjau langsung dari tabel.
              </p>
            </div>
            <div id="ekspor">
              <div className="flex items-center gap-2.5 mb-2">
                <FileSpreadsheet className="w-4 h-4 text-blue-700" />
                <h2 className="font-display text-[15px] font-semibold text-slate-900">
                  Cetak A4 & Ekspor Excel
                </h2>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                Cetak langsung dalam format Tabel Laporan bergaris rapi ukuran A4 lanskap atau unduh file Excel (.xlsx) untuk Admin dan UPT.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>Dinas Sumber Daya Air, Bina Marga dan Bina Konstruksi Kabupaten Pasuruan</span>
          <span>Pantau Banjir · Terintegrasi Firebase</span>
        </div>
      </footer>
    </div>
  );
}
