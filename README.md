# PANTAU BANJIR — Kab. Pasuruan (Versi 1 / v1.0.0)

Aplikasi web pemantauan dan pelaporan tinggi muka air banjir untuk **Dinas Sumber Daya Air, Bina Marga dan Bina Konstruksi Kabupaten Pasuruan**.

## Fitur Utama (v1.0.0)
- **Dashboard Pemantauan**: Ringkasan status titik pantau, jam & tanggal langsung, prakiraan cuaca hari ini & besok, serta prakiraan pasang surut perairan Probolinggo.
- **Isi Laporan**: Input laporan kondisi air termasuk **waktu retensi genangan (menit)**, pemilihan titik pantau terhubung peta, penamaan foto otomatis (`hhbbtttt_nama titik pantau.jpg`), unggah hingga **3 foto**, dan keterangan kondisi lapangan. Penyimpanan laporan berlangsung cepat tanpa mengunggah otomatis ke Google Drive dari form input.
- **Upload GDrive (Khusus Admin)**: Menu terpusat di bawah **Isi Laporan** untuk mengunggah foto laporan secara terpilih/massal ke folder **Google Drive** resmi dengan pratinjau status, progres unggah, dan pesan error berbahasa Indonesia yang jelas.
- **Kontrol Visibilitas Google Drive**: Seluruh tombol **Buka Folder GDrive**, pengaturan folder, dan tautan Google Drive disembunyikan dari akun non-Admin (UPT & Petugas).
- **Tabel Laporan & Ekspor Dokumen**: Cetak langsung ke file **PDF ukuran A4** (lanskap) dan ekspor **Excel (`.xlsx`)** dengan kolom `DOKUMENTASI` khusus gambar (hingga 3 foto berdampingan) dan kolom `KETERANGAN`.
- **Peta Titik Pantau**: Peta interaktif berbasis OpenStreetMap/Leaflet yang terhubung dengan daftar titik pantau dan pengelolaan file **KMZ** (khusus Admin).
- **Akses Aplikasi & Foto Profil (Khusus Admin)**: Manajemen akun Admin, UPT, dan Petugas (Email/Password maupun Google), penetapan beberapa titik pantau per akun (`+`), serta unggah/ganti/hapus **foto profil** tiap akun yang langsung tampil di tabel dan sudut kiri bawah menu samping.

## Publikasi Otomatis di GitHub Pages
Repositori ini menggunakan `.github/workflows/deploy.yml` berbasis **Bun** (`bun install` & `bun run build`) dan konfigurasi `vite.config.ts` (`base: './'`).

1. Buka repositori Anda di **GitHub**, lalu klik menu **Settings → Pages**.
2. Pada bagian **Build and deployment → Source**, pilih **GitHub Actions**.
3. Setiap perubahan baru yang dikirim (*push*) ke branch **`main`** akan otomatis dibangun dan ditayangkan ke GitHub Pages.

## Checklist Konfigurasi Layanan Cloud
Agar seluruh fitur berjalan lancar di domain publik (`https://<username>.github.io/<nama-repo>/`):
1. **Firebase Authorized Domains**: Di **Firebase Console → Authentication → Settings → Authorized domains**, tambahkan domain `<username>.github.io`.
2. **Firebase Email/Password Provider**: Di **Firebase Console → Authentication → Sign-in method**, pastikan **Email/Password** berstatus **Enabled** agar Admin dapat membuat akun Petugas/UPT berbasis username & password.
3. **Google Drive API**: Di **Google Cloud Console → APIs & Services → Library** pada project **`gen-lang-client-0296539442`**, pastikan **Google Drive API** berstatus **Enabled** agar menu **Upload GDrive** dapat mengunggah foto.

## Catatan Keamanan
File `firestore.rules` dan `firebase-blueprint.json` disertakan di repositori ini. Harap tinjau dan perkuat aturan keamanan database tersebut secara berkala sebelum aplikasi dibagikan secara luas.

## Menjalankan di Komputer Lokal (Opsional)
```bash
bun install
bun run dev
```
Untuk membuat file build siap tayang:
```bash
bun run build
```
