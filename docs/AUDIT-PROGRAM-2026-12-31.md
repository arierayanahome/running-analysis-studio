# Audit program latihan & prediksi lomba — 31 Des 2026

Audit `plan/generate.ts`, `plan/coach.ts`, `plan/assess.ts`, `plan/repace.ts`, `plan/adjust.ts`, `insights/predict.ts`,
`insights/predictor.ts` (versi 0.11.29). Semua dicek pakai **data sintetis**: pelari fiktif dengan 0–70 km/minggu, 3–6 hari lari,
lomba 5K/10K/HM/FM, pola 40+. Belum ada yang dicek di HP asli.

- **Terbukti** = sudah diulang pakai probe (vitest/Playwright) dan hasilnya keluar persis seperti yang ditulis.
- **Dari kode** = baru dari baca kode, belum diulang.

**Status:** nomor 1, 3, 4 diperbaiki di 0.11.30, nomor 2 di 0.11.31, nomor 5 di 0.11.32, nomor 6–8 di 0.11.33. Semua nomor sudah ditangani. Belum dicek di HP asli.

Aturan perbaikan sama dengan audit sebelumnya: perubahan sekecil mungkin, tiap perbaikan punya tes yang gagal dulu sebelum
diperbaiki, data palsu saja, `npm run check` sebelum push, dan tidak di-merge ke main tanpa OK pemilik.

## Ringkasan

| # | Temuan | Tingkat | Status |
|---|---|---|---|
| 1 | Bikin/ubah program bisa crash → layar hitam | Tinggi | ✅ Diperbaiki 0.11.30 |
| 2 | Tidak ada pengaman error: satu crash = seluruh aplikasi hilang | Sedang | ✅ Diperbaiki 0.11.31 |
| 3 | Lari lebih cepat malah bikin keyakinan prediksi turun jadi Rendah | Sedang | ✅ Diperbaiki 0.11.30 (opsi a) |
| 4 | Status target beda antara Progres dan Prediksi | Sedang | ✅ Diperbaiki 0.11.30 |
| 5 | Long run marathon mentok ±21–23 km, dan bisa turun di bawah kebiasaan | Sedang (keputusan desain) | ✅ Diperbaiki 0.11.32 (opsi a) |
| 6 | Minggu ringan nyaris tidak ringan kalau volume kecil + banyak hari lari | Rendah | ✅ Diperbaiki 0.11.33 |
| 7 | Volume terjadwal bisa naik lebih dari aturan karena pembulatan | Rendah | ✅ Diperbaiki 0.11.33 |
| 8 | Waktu setara VDOT dipatok maksimal 6 jam | Rendah | ✅ Diperbaiki 0.11.33 |

## Temuan

### 1. Bikin/ubah program bisa crash → layar hitam — **Tinggi, terbukti**
- [x] Diperbaiki di 0.11.30

**Kapan terjadi** (probe `generatePlan`, `RangeError: Invalid time value`):
- Half/full marathon **di minggu ini**. Contoh: hari ini Rabu, HM hari Minggu.
- Lomba kedua terlalu dekat setelah HM/FM: HM lalu HM 2 minggu kemudian, atau FM lalu HM 3 minggu kemudian.
- 5K/10K aman.

**E2E** (Pixel 7, jam dipatok Rabu 16 Des 2026): buka Jadwal → Buat program, isi tanggal 20 Des, lalu pilih "Half (21,1)".
Hasilnya `#root` kosong dan layar hitam total, form dan menu ikut hilang.

**Dari kode:** "Ubah program" saat sedang di minggu lomba HM/FM juga memanggil pratinjau yang sama, jadi kemungkinan ikut hitam.

**Penyebab:** `buildFrames` memanggil `TAPER_FACTORS[cls].slice(-Math.max(0, …))`. Saat sisa minggu 0, hasilnya `slice(-0)`, dan
`-0` sama dengan `0`, jadi yang keluar **seluruh** daftar taper, bukan daftar kosong. Akibatnya jumlah minggu melebihi minggu
yang ada, lalu `weeks[i++]` jadi `undefined`.

**Usul perbaikan:** kalau sisa minggu ≤ 0, taper = `[]`. Tambah tes untuk keempat skenario di atas.

### 2. Tidak ada pengaman error — **Sedang, terbukti**
- [x] Diperbaiki di 0.11.31

Aplikasi tidak punya *error boundary*. Satu error saat menggambar layar (seperti nomor 1) menghapus seluruh tampilan, termasuk menu.
Pengguna bisa mengira datanya hilang, lalu tergoda menghapus data situs Chrome. Itu justru yang harus dihindari.

**Usul:** pasang pengaman kecil di akar aplikasi. Isinya pesan netral "Terjadi kesalahan saat menampilkan halaman ini. Data
tersimpan aman di perangkat.", tombol "Muat ulang", dan tombol "Ke Beranda". Ini menambah UI baru, jadi perlu OK.

### 3. Lari lebih cepat malah menurunkan keyakinan prediksi — **Sedang, terbukti**
- [x] Diperbaiki di 0.11.30

**Probe** (HR maks 185):

| Data | Prediksi 10K | Keyakinan | Dasar pace program |
|---|---|---|---|
| Lomba 10K 50:00 (jenis Lomba) + 2 easy run | 50:00 | **Tinggi** | ada |
| Sama + satu lari 5 km 4:45/km **tanpa HR** | 49:31 | **Rendah** | **hilang** |
| Sama + satu lari 5 km 4:45/km HR 150 | 49:31 | **Rendah** | **hilang** |

**Penyebab:** `predict` mengambil usaha tercepat sebagai dasar (aturan 11L), lalu keyakinan diambil dari tingkat usaha dasar
itu. Lari cepat tanpa jenis/HR terbaca "santai", jadi keyakinan anjlok. Akibat berantainya, perbandingan target disembunyikan dan
`paceBasisFrom` = null, sehingga program baru tanpa pace.

**Pilihan perbaikan:**
- (a) Waktu tetap dari yang tercepat, tapi keyakinan minimal setara usaha keras terbaik bila usaha keras itu selisihnya ≤ 3%.
- (b) Dasar = usaha tercepat dari tingkat paling keras yang ada; lari santai yang lebih cepat cuma jadi catatan.

### 4. Status target beda antar layar — **Sedang, terbukti**
- [x] Diperbaiki di 0.11.30

Prediksi 10K 50:00, keyakinan Tinggi, rentang ±2% (49:00–51:00):

| Target | Progres / Beranda (`checkTarget`) | Prediksi (`targetGap`) |
|---|---|---|
| 49:10 | sesuai jalur → "sesuai/di depan target" (hijau) | **di belakang** (merah) |
| 49:50 | sesuai jalur | **di belakang** |
| 50:30 | sesuai jalur | mepet |
| 51:40 | di depan | mepet |

Data dan lombanya sama, tapi labelnya berlawanan.

**Usul perbaikan:** satu aturan untuk semua layar. Rekomendasi: pakai rentang prediksi (aturan `checkTarget`) karena rentang itu
sudah memuat keyakinan, lalu tampilkan selisih detiknya di halaman Prediksi.

### 5. Long run marathon mentok ±21–23 km — **Sedang, keputusan desain, terbukti**
- [x] Diperbaiki di 0.11.32 (opsi a). FM 6 hari: puncak 21,5 → 26 km; 5 hari: 20 → 24 km; 4 hari: 16 → 19 km; kebiasaan 22 km: minggu 1 16,5 → 22 km.

Long run dibatasi `min(32, 33% volume, naik 2 km)`, sedangkan volume puncak FM maksimal 65 km/minggu. Akibatnya:

| Pelari sintetis (FM) | Long run tertinggi program |
|---|---|
| 3 hari lari | 14,5 km |
| 4 hari | 16 km |
| 5 hari | 20 km |
| 6 hari | 21,5 km |
| Sudah 70 km/minggu | 23 km |

- Batas 32 km baru tercapai kalau volume ≥ 97 km/minggu.
- Cek realistis aplikasi sendiri lalu memperingatkan "biasanya ±28–32 km" untuk hampir semua program FM.
- Long run **turun** di bawah kebiasaan. Pelari yang sudah rutin 28 km dijadwalkan 23 km, dan yang rutin 22 km dijadwalkan
  16,5 km di minggu 1.

**Pilihan:**
- (a) HM/FM: porsi long run boleh sampai ±40%, dan minggu 1 tidak di bawah lari terpanjang 8 minggu terakhir (tetap di bawah batas
  jarak).
- (b) Aturan tetap, hanya teks peringatan diperjelas bahwa long run dibatasi porsi volume.

### 6. Minggu ringan nyaris tidak ringan di volume kecil — **Rendah, terbukti**
- [x] Diperbaiki di 0.11.33. Pelari 0 km 6 hari: minggu ringan kini ≤ rencana + 0,5 km (easy run dipotong, lalu dijadikan istirahat bila perlu).

Pelari mulai dari 0 km dengan 6 hari lari:
- Minggu ringan direncanakan 15,8 km, tapi jadwalnya 20 km. Minggu sebelumnya 22 km, jadi turunnya cuma ±9%, bukan 25%.
- Minggu 1 langsung 21 km.

Penyebabnya easy run minimal 3 km di 5 hari. Coach sudah memperingatkan loncatan hari lari, tapi minggu ringannya tetap tidak ringan.

**Usul:** di minggu ringan, kalau batas 3 km membuat volume lewat rencana, satu easy run dijadikan istirahat.

### 7. Volume terjadwal naik lebih dari aturan — **Rendah, terbukti**
- [x] Diperbaiki di 0.11.33. Easy run dipotong 0,5 km per langkah. Sisa: minggu normal dengan banyak hari lari di volume kecil tetap di atas rencana karena hari lari tidak dihapus (semua easy run sudah 3 km); dari 377 minggu lewat rencana di 320 skenario sintetis tinggal 180, hampir semuanya 6–7 hari lari.

Aturannya naik maksimal `max(10%, 3 km)`, tapi pembulatan 0,5 km dan batas minimal sesi (easy 3 km, sesi berat 5 km) bikin angka
terjadwal lewat. Contoh: 24,5 → 29 km (+18%) dan 23 → 29 km (+26%), dengan rencana di kerangka masing-masing 28 dan 27 km.
Kecil, tapi angka di jadwal tidak cocok dengan janji di dokumentasi.

**Usul:** setelah sesi disusun, kurangi easy run 0,5 km per langkah sampai total ≤ rencana + 0,5 km.

### 8. Waktu setara VDOT dipatok 6 jam — **Rendah, dari kode**
- [x] Diperbaiki di 0.11.33. Batas atas 10 jam.

`timeAtVdot` mencari jawaban di antara 1 menit dan 6 jam. VDOT ≤ ±23 untuk marathon selalu keluar 6:00:00. Ini hanya kena ke tujuan
pace dengan jarak 42,2 km (saran pace coach). Prediksi lomba tidak terdampak karena memakai Riegel.

**Usul:** naikkan batas atas ke 10 jam.

## Yang dicek dan aman

Semua dicek di 160 kombinasi pelari sintetis:
- Tidak ada dua lari di satu hari.
- Sesi berat tidak bersebelahan dengan long run.
- Pola 40+ selalu memberi minimal 2 hari santai di antara sesi berat.
- Easy run tidak pernah lebih panjang dari long run.
- Hari lomba selalu ada.
- Pemulihan setelah lomba jalan.

Lainnya:
- Pace easy/tempo dari program dekat dengan tabel VDOT (selisih ≤ ±10 dtk/km untuk 10K 40–70 menit).
- Segmen GPS yang tidak masuk akal (< 2:30/km) sudah dibuang.
- Pembaruan pace (`repace`) tidak menyentuh sesi lampau, sesi yang diedit manual, atau pace dari target.
- Saran penyesuaian (`adjust`) tidak pernah membuat sesi lebih berat.
