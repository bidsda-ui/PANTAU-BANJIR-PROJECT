# PANTAU BANJIR — Kab. Pasuruan (Versi 0 / v0.1.0)

Aplikasi web pemantauan dan pelaporan tinggi muka air banjir untuk **Dinas Sumber Daya Air, Bina Marga dan Bina Konstruksi Kabupaten Pasuruan**.

## Fitur Utama (v0)
- **Dashboard Pemantauan**: Ringkasan status titik pantau, jam & tanggal langsung, prakiraan cuaca hari ini & besok, serta prakiraan pasang surut perairan Probolinggo.
- **Isi Laporan**: Input laporan kondisi air termasuk **waktu retensi genangan (menit)**, pemilihan banyak titik pantau sekaligus (`+`), penamaan foto otomatis (`hhbbtttt_nama titik pantau.jpg`), unggah hingga **3 foto** (`+ Tambah Foto`), dan keterangan kondisi lapangan.
- **Tabel Laporan & Ekspor Dokumen**: Cetak langsung ke file **PDF ukuran A4** (lanskap) dan ekspor **Excel (`.xlsx`)** dengan kolom `DOKUMENTASI` khusus gambar (hingga 3 foto berdampingan) dan kolom `KETERANGAN`.
- **Peta Titik Pantau**: Peta interaktif berbasis OpenStreetMap/Leaflet yang terhubung dengan daftar titik pantau dan pengelolaan file **KMZ** (khusus Admin).
- **Akses Aplikasi (Admin)**: Manajemen akun petugas, penetapan satu atau beberapa titik pantau per petugas, serta pengaturan tautan folder **Google Drive** (khusus Admin).

## Cara Mempublikasikan di GitHub Pages (Otomatis)
Repositori ini sudah dilengkapi file otomatis `.github/workflows/deploy.yml` dan konfigurasi `vite.config.ts` (`base: './'`).

1. Buka repositori Anda di **GitHub**, lalu klik menu **Settings**.
2. Di sisi kiri, pilih **Pages**.
3. Pada bagian **Build and deployment → Source**, pilih **GitHub Actions**.
4. Setiap ada perubahan baru yang dikirim (*push*) ke branch **`main`**, GitHub akan otomatis membangun dan menayangkan aplikasi.

## Catatan Penting: Login Google di GitHub Pages
Agar tombol **Login** tetap berfungsi setelah aplikasi tayang di alamat `https://<username>.github.io/<nama-repo>/`:
1. Buka **Firebase Console** (`https://console.firebase.google.com/`), lalu pilih proyek yang terhubung.
2. Masuk ke menu **Authentication → Settings → Authorized domains**.
3. Klik **Add domain**, lalu masukkan domain GitHub Pages Anda (contoh: `<username>.github.io`, cukup nama domainnya tanpa `https://` dan tanpa garis miring).

## Catatan Keamanan
File `firestore.rules` dan `firebase-blueprint.json` disertakan di repositori ini. Harap tinjau dan perkuat aturan keamanan database tersebut secara berkala sebelum aplikasi dibagikan secara luas.

## Menjalankan di Komputer Lokal (Opsional)
```bash
npm install
npm run dev
```
Untuk membuat file build siap tayang:
```bash
npm run build
```
