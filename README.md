# Pantau Banjir — Kabupaten Pasuruan

Aplikasi web pemantauan banjir dan pencatatan Tinggi Muka Air (TMA) **Dinas Sumber Daya Air, Bina Marga dan Bina Konstruksi Kabupaten Pasuruan**. Aplikasi ini memudahkan petugas lapangan, UPT, pimpinan, dan admin memantau kondisi titik pantau secara terpusat dan real-time.

**Alamat Web:** [https://bidsda-ui.github.io/PANTAU-BANJIR-PROJECT/](https://bidsda-ui.github.io/PANTAU-BANJIR-PROJECT/)

---

## Fitur Utama

- **Halaman Luar (Pra-Login):** Menampilkan jam operasional, prakiraan cuaca, dan prakiraan pasang surut laut terkini.
- **Dashboard:** Ringkasan kondisi air, jam & tanggal real-time, prakiraan cuaca, prakiraan pasang surut, serta grafik tren pemantauan.
- **Isi Laporan:** Pencatatan laporan harian meliputi Tanggal, Hari, Pukul, Titik Pantau, Tinggi Muka Air (cm/m), Tinggi Limpasan/Loberan, Waktu Retensi Genangan, keterangan, dan unggah foto dokumentasi (maks. 3 foto).
- **Tabel Laporan & Filter Periode:**
  - Pencarian cepat berdasarkan titik pantau, hari, tanggal, atau keterangan.
  - Filter berdasarkan **Titik Pantau**, status kondisi (**Semua**, **Ada Limpasan**, **Normal**), serta rentang periode **Tanggal Awal – Tanggal Akhir** untuk seluruh hak akses.
  - Pengurutan kolom dan ringkasan statistik otomatis mengikuti filter yang aktif.
  - **Cetak Format A4 (PDF)** dan **Unduh Excel (`.xlsx`)** sesuai hak akses.
- **Titik Pantau (Peta Interaktif):** Peta sebaran titik pantau berbasis Leaflet/OpenStreetMap dengan dukungan impor dan pengelolaan pin lokasi dari file KMZ (khusus hak akses pengelola).
- **Upload Google Drive:** Sinkronisasi dokumentasi foto laporan ke folder Google Drive yang dikonfigurasi Admin.
- **Akses Aplikasi (63 Slot):** Pengelolaan akun login terpusat (Admin, Pimpinan, 4 UPT, dan 57 Petugas), lengkap dengan kolom **Nama Petugas**, **Unggah Foto Profil**, dan penetapan titik pantau.

---

## Hak Akses Pengguna

Aplikasi mendukung 4 peran dengan pembatasan akses berbasis *Firebase Auth* dan *Firestore Security Rules*:

| Peran | Jumlah Slot | Metode Login | Lihat Dashboard & Peta | Kelola Titik Pantau / KMZ | Isi Laporan | Edit / Hapus Laporan | Cetak A4 & Ekspor Excel | Kelola Akses Aplikasi |
| :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Admin** | 1 |  | Ya | Ya | Ya | Ya | Ya | Ya |
| **Pimpinan** | 1 | Username & Sandi | Ya | Tidak | Tidak | Tidak | Ya | Tidak |
| **UPT** | 4 | Username & Sandi | Ya | Tidak | Ya | Sesuai titik pantau | Ya | Tidak |
| **Petugas** | 57 | Username & Sandi | Ya | Tidak | Ya | Tidak | Tidak | Tidak |

---

## Keamanan Data

- Autentikasi ditangani oleh **Firebase Authentication**; kata sandi terenkripsi oleh Firebase dan **tidak pernah disimpan** di dalam database.
- Seluruh operasi baca/tulis/ubah/hapus diverifikasi langsung di sisi server melalui **Firestore Security Rules** sesuai peran pengguna.
- Validasi skema ketat untuk panjang teks, format tanggal/waktu, batas nilai pengukuran, tautan URL aman (`http`/`https`), dan ukuran gambar terkompresi.
- File cadangan sumber kode serta konfigurasi rahasia lokal dikecualikan melalui `.gitignore`.

---

## Teknologi yang Digunakan

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4
- **Backend & Database:** Firebase Authentication & Cloud Firestore
- **Visualisasi & Peta:** Recharts, Leaflet (OpenStreetMap), JSZip (pembaca KMZ)
- **Ekspor Dokumen:** ExcelJS (`.xlsx`), jsPDF & jsPDF-AutoTable (Format A4 / PDF)
- **Ikon:** Lucide React
- **Deployment:** GitHub Pages melalui GitHub Actions

---

## Struktur Proyek

```text
├── .github/workflows/deploy.yml   # Otomatisasi build & deploy ke GitHub Pages
├── public/                        # Aset statis aplikasi
├── src/
│   ├── components/                # Komponen UI (Dashboard, Tabel, Peta, Form, Akses, dll.)
│   ├── lib/                       # Layanan Firebase, validasi, ekspor Excel/PDF, KMZ, Google Drive
│   ├── App.tsx                    # Alur utama, navigasi, dan kontrol peran
│   └── types.ts                   # Tipe data, matriks hak akses, dan daftar 63 slot akun
├── firebase-blueprint.json        # Skema dokumen Firestore
├── firestore.rules                # Aturan keamanan database
└── package.json                   # Daftar dependensi dan skrip proyek
```

---

## Menjalankan di Lokal

Pastikan **Node.js** atau **Bun** sudah terpasang di perangkat Anda.

```bash
# 1. Pasang dependensi
npm install

# 2. Jalankan server pengembangan (port 3000)
npm run dev

# 3. Pemeriksaan tipe TypeScript
npm run lint

# 4. Bangun versi produksi
npm run build
```

---

## Publikasi

Perubahan yang dikirim ke branch utama repositori GitHub akan otomatis dibangun dan dipublikasikan ke GitHub Pages melalui alur kerja `.github/workflows/deploy.yml`.

---

## Lisensi & Kepemilikan

Hak cipta operasional oleh **Dinas Sumber Daya Air, Bina Marga dan Bina Konstruksi Kabupaten Pasuruan**.
