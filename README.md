# Sortir yuk

Software yang digunakan untuk sortir foto dengan cara yang menyenangkan.

Aplikasi sortir foto offline untuk Windows dan Android. Foto tidak diunggah dan
tidak diproses dengan AI. Saat menyortir, file dipindahkan ke subfolder
`Terpilih`, `Ditolak`, atau `Review` di dalam folder sumber. Jika nama file
bertabrakan, aplikasi menambahkan angka agar file tidak tertimpa. Aksi Hapus
permanen menghapus file dari perangkat dan tidak memindahkannya ke Recycle Bin.
Folder tujuan foto yang disetujui bisa diberi nama sendiri. Sakelar pemindahan
otomatis menentukan apakah tombol ✕ memakai folder custom atau `Terpilih`.

## Fitur

- Memindai folder foto yang dipilih, termasuk subfoldernya.
- Mengurutkan antrean berdasarkan tanggal perubahan file (lama/baru), nama
  (A–Z/Z–A), atau ukuran berkas (kecil/besar).
- Menentukan nama folder custom untuk foto yang disetujui dan mengaktifkan atau
  menonaktifkan pemindahan otomatisnya. Lokasi induk folder juga dapat dipilih;
  default-nya adalah folder foto sumber. Folder hasil sortir tidak dipindai ulang.
- Sortir dengan tombol aplikasi, keyboard, atau controller yang mendukung
  Gamepad API. Tombol PlayStation standar: ✕ pilih, □ tolak, △ review, ○ hapus.
- Zoom foto hingga 500%; tahan R1/R2 untuk memperbesar/memperkecil. Saat foto
  diperbesar, analog kiri menggeser tampilan. Gunakan `Fit` untuk reset.
- Penyesuaian kecerahan dan rotasi 90 derajat untuk JPEG, PNG, dan WebP.
- Menampilkan format gambar umum serta format RAW untuk penyortiran. Pratinjau
  bergantung pada dukungan browser/perangkat; beberapa RAW, HEIC, TIFF, atau SVG
  bisa tampil tanpa pratinjau.
- Semua file tetap di perangkat. Tidak ada akun, layanan cloud, atau fitur AI.

Editor hanya mengubah kecerahan/rotasi, bukan editor penuh. Menyimpan perubahan
akan menimpa file sumber. Format non-JPEG/PNG/WebP hanya dapat disortir, bukan
disimpan ulang dari editor.

## Menjalankan dari source

Persyaratan: Node.js 20.19+ atau 22.12+, npm, dan (untuk Android) Android Studio,
Android SDK, serta JDK 21.

```powershell
npm install
npm run dev:desktop
```

## Membuat installer Windows

```powershell
npm run dist:windows
```

Installer NSIS ada di `release/`. Bangun installer di Windows.
Ikon Windows memakai `assets/icons/sortir-foto.ico`; ikon launcher Android ada
di `android/app/src/main/res/mipmap-*`.

Installer Windows menyertakan DS4Windows 3.3.3 dan ViGEmBus 1.22.0. DS4Windows
tersedia melalui shortcut di menu Start. Setup menjalankan installer ViGEmBus
interaktif; Windows mungkin meminta persetujuan Administrator. Jika pemasangan
driver dibatalkan atau gagal, Sortir yuk tetap terpasang, tetapi emulasi
controller mungkin tidak berfungsi. ViGEmBus adalah rilis terakhir yang sudah
EOL; driver tidak dihapus saat Sortir yuk di-uninstall karena dapat digunakan
oleh aplikasi lain. DS4Windows disertakan dari folder lokal dan berkas
`DS4Windows.exe` tersebut tidak memiliki tanda tangan digital. Untuk membangun
installer, pastikan kedua payload tersedia di `installer-deps/DS4Windows` dan
`installer-deps/ViGEmBus_1.22.0_x64_x86_arm64.exe`.

## Membuat APK Android

```powershell
npm run cap:add:android
npm run android:apk
```

APK debug ada di `android/app/build/outputs/apk/debug/app-debug.apk`. Folder
Android dibuat sekali dengan `cap:add:android`; setelah itu gunakan
`npm run android:apk` untuk build ulang. APK debug bisa dipasang untuk uji coba.
Distribusi umum memerlukan APK release yang ditandatangani dengan kunci milikmu.
Naikkan nomor versi untuk setiap rilis agar installer Windows dan APK memiliki
nama versi yang berbeda dan tidak menimpa file rilis sebelumnya.

## Controller

Hubungkan controller lewat USB atau Bluetooth. Tombol standar Gamepad API:

| Tombol | Aksi |
| --- | --- |
| ✕ / Cross (0) | Pindahkan ke `Terpilih` |
| □ / Square (2) | Pindahkan ke `Ditolak` |
| △ / Triangle (3) | Pindahkan ke `Review` |
| ○ / Circle (1) | Hapus permanen dari perangkat |
| R1 / Right bumper (5) | Zoom in |
| R2 / Right trigger (7) | Zoom out |
| D-pad kiri (14) | Foto sebelumnya |
| D-pad kanan (15) | Foto selanjutnya |

Saat zoom lebih dari 100%, analog kiri menggeser foto. Sumbu gerak aktif saat
foto melampaui batas frame pada sumbu tersebut; zoom lebih jauh jika belum bisa
digeser ke arah itu. Pada 100%, stik kiri memilih aksi berdasarkan arah terdekat:
atas = pilih, kiri = tolak, kanan = review, bawah = lewati. Gerakan diagonal
juga dikenali. Pratinjau foto mempertahankan rasio asli dan menyesuaikan frame,
termasuk setelah rotasi. Tombol Delete pada Keyboard juga menghapus foto
permanen. Hapus permanen tidak dapat dibatalkan; periksa foto sebelum menekan ○.
Tanggal sortir memakai waktu perubahan file, bukan EXIF; ukuran memakai ukuran
berkas, bukan resolusi piksel. Pemetaan tombol bisa berbeda menurut controller
dan perangkat.
