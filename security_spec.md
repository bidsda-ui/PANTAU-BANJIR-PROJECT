# Spesifikasi Keamanan Firestore — BukuData (RBAC & Tabel Laporan)

## 1. Data Invariants (Invarian Hak Akses & Data)

Berdasarkan dokumen **TABEL AKSES APLIKASI**:
- **ADMIN** (`bidsda.pasuruankab@gmail.com` ter-bootstrap sebagai admin utama): Memberikan akses login, merubah isian tabel, mengisi tabel, mengunduh Excel.
- **UPT** (`UPT PURWOSARI`, `UPT PANDAAN`, `UPT KEJAYAN`, `UPT GRATI`): Merubah isian tabel, mengisi tabel, mengunduh Excel. Tidak dapat memberikan akses login.
- **PETUGAS** (`PETUGAS 1` s.d. `PETUGAS 57`): Hanya mengisi tabel laporan dan melihat riwayat kiriman miliknya sendiri. Tidak dapat memberikan akses login, merubah/menghapus data, atau mengunduh Excel.

Aturan keras:
1. Akun Admin utama wajib menggunakan email Google terverifikasi (`request.auth.token.email_verified == true && email == 'bidsda.pasuruankab@gmail.com'`). Akun internal UPT/Petugas berbasis username dipetakan ke domain internal `@sda-internal.app` dan **hanya** mendapat akses jika memiliki dokumen `/accessGrants/{emailKey}` aktif yang dibuat oleh Admin.
2. Kata sandi akun UPT/Petugas **tidak pernah** disimpan dalam bentuk plaintext di Firestore; autentikasi ditangani langsung oleh Firebase Authentication (Email/Password).
3. Konsistensi peran wajib dijaga: `role == 'admin'` <-> `canGrantLogin=true, canEditReports=true, canCreateReports=true, canExportExcel=true`; `role == 'upt'` <-> `canGrantLogin=false, canEditReports=true, canCreateReports=true, canExportExcel=true`; `role == 'petugas'` <-> `canGrantLogin=false, canEditReports=false, canCreateReports=true, canExportExcel=false`.
4. Tidak ada pengguna biasa yang boleh mengelola `/accessGrants/{emailKey}`; hanya `isAdmin()` yang dapat `list`, `create`, `update`, `delete`. Pengguna hanya dapat `get` dokumen grant miliknya sendiri (`emailKey == myEmailKey()`).
5. `ADMIN` dan `UPT` dapat membaca seluruh `/reports`, merubah isian tabel (`update`), dan menghapus (`delete`). `PETUGAS` hanya dapat `create` laporan baru dengan `createdByUid == request.auth.uid` dan membaca baris dengan `createdByUid == request.auth.uid`.
6. `dokumentasiUrl` wajib kosong atau berawalan `http://` / `https://` untuk mencegah XSS `javascript:`.
7. Semua timestamp wajib `== request.time` (serverTimestamp) dan kolom `createdAt`, `createdByUid`, `createdByLabel` bersifat immutable.

## 2. The "Dirty Dozen" Attack Payloads (Wajib PERMISSION_DENIED)

1. **Unregistered User Write**: Akun Google yang belum terdaftar di `accessGrants` mencoba menulis `/reports`.
2. **Petugas Self-Elevation**: `PETUGAS` mencoba menulis ke `/accessGrants` untuk menaikkan perannya menjadi `admin` atau `upt`.
3. **UPT Grant Login Attack**: `UPT` mencoba menambahkan email baru ke `/accessGrants`.
4. **Petugas Edit/Delete Report**: `PETUGAS` mencoba melakukan `update` atau `delete` pada `/reports/{id}` (bahkan baris miliknya sendiri).
5. **Petugas Scrape All Reports**: `PETUGAS` mencoba menjalankan `list` pada `/reports` tanpa filter `createdByUid == request.auth.uid`.
6. **Admin Permission Mismatch**: Payload `accessGrants` dengan `role: 'petugas'` namun `canEditReports: true` atau `canExportExcel: true`.
7. **Unverified Admin Email Spoof**: Pengguna dengan email admin tetapi `email_verified: false`.
8. **Shadow Field Injection**: Menambahkan `"isSuperAdmin": true` pada `/reports` atau `/accessGrants`.
9. **PII Cross-Read**: Pengguna A mencoba `get` `/users/{uidB}` atau `/accessGrants/{emailKeyB}`.
10. **Timestamp Forgery**: Mengirim `createdAt` atau `updatedAt` dari klien alih-alih `serverTimestamp()`.
11. **XSS URL Injection**: Mengisi `dokumentasiUrl: "javascript:alert(1)"`.
12. **Measurement Overflow / Negative**: Mengirim `tinggiMukaAir: -5` atau `tinggiLimpasan: 9999999`.
