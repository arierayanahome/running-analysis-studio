# Arsitektur

## Prinsip

**Lightweight engine, powerful analysis.** Semua pemrosesan lokal, tanpa backend, tanpa CDN saat runtime.
Akurasi dan kejujuran data di atas jumlah fitur: nilai yang tidak diketahui ditampilkan sebagai
"Tidak diketahui", metrik tanpa data memadai tidak ditampilkan.

## Struktur folder

```
src/
  app/            App shell, router hash, BottomNav
  pages/          Dashboard (Beranda), Runs (Lari), Training (Jadwal/Strength/Jurnal), History + NewAnalysis (Video), Settings (lazy-load kecuali Dashboard)
  components/     Komponen bersama (OfflineReadinessCard, …)
    ui/           Primitif UI: Card, StatusBadge, ConfidenceBadge, QualityBadge, ...
  modules/
    storage/      Local Storage Engine — Dexie (IndexedDB), schema, repositori, useLiveQuery
    pwa/          PWA & Offline Manager — readiness, storage persist, update prompt
    video/        Video Engine — loader (object URL), parser MP4, frameClock, cek codec, Quality Check
    pose/         Pose Detection Engine — aset AI, Web Worker MediaPipe, analyzer segmen, confidence, smoothing, skeleton
    biomechanics/ (Phase 4) Biomechanics Engine — TypeScript murni, tanpa React
    report/       (Phase 5) Analysis Report Engine + Drill Library — aturan temuan murni (docs/REPORT.md)
    progress/     (Phase 5) Progress Tracker — keterbandingan, delta, deret grafik (docs/PROGRESS.md)
    journal/      (Phase 5) Performance Journal — validasi input, pace mm:ss, repositori
    backup/       (Phase 5) Export/Import JSON (merge UUID, tanpa video) & hapus semua data (docs/JOURNAL_BACKUP.md)
  features/
    studio/       UI Video Studio: studioStore (sesi sementara), player, timeline, segmen, kartu kualitas, kartu pose
    ai/           Status & pemasangan model AI (Setelan + Studio)
    report/       Laporan sesi · progress/ Riwayat, Bandingkan, Progres · backup/ kartu Data & cadangan
  lib/            Utilitas kecil (format, cn, label)
  styles/         Tailwind v4 + design tokens
```

Aturan: modul engine (`video`, `pose`, `biomechanics`, `report`) tidak bergantung pada React
agar dapat diuji sebagai fungsi murni. UI hanya memanggil API modul.

## Keputusan teknis Phase 1

| Keputusan | Alasan |
|---|---|
| Router hash buatan sendiri (~50 baris) | 5 halaman tidak butuh React Router; aman untuk hosting statis & offline |
| Font sistem (Roboto di Android) | Nol unduhan, nol cache tambahan; angka tabular via `font-feature-settings` |
| `useLiveQuery` sendiri di atas `liveQuery` Dexie | Menghindari dependency `dexie-react-hooks` |
| Primary key UUID string | Import JSON (Phase 5) dapat menggabungkan data tanpa bentrok ID |
| `registerType: 'prompt'` + `clientsClaim` | Instalasi pertama langsung offline-ready; pembaruan berikutnya menunggu persetujuan pengguna agar tidak me-reload di tengah analisa |
| Workbox `maximumFileSizeToCacheInBytes` | Default 2 MB akan melewatkan file besar tanpa error. Sejak Phase 3 model/WASM sengaja **tidak** di-precache (lihat AI Pose) |

## Database (Dexie / IndexedDB)

Schema v1 sesuai spesifikasi §14: `sessions`, `analysisResults`, `landmarks`, `performanceJournal`, `settings`.
Landmark disimpan sebagai `Float32Array` (33 × [x, y, z, visibility, presence], NaN = tidak tersedia) — jauh lebih hemat dari array objek.
Satu baris per frame segmen, termasuk frame tanpa pose (`kind: 'no-pose'`), duplikat (`'duplicate'`, `duplicateOf`)
dan tak terbaca (`'unread'`), sehingga Phase 4 tahu persis frame mana yang benar-benar ada datanya.
Field baru tidak diindeks sehingga tidak perlu menaikkan versi schema.

**Versioning:** versi yang sudah dirilis tidak boleh diubah. Perubahan = `version(N+1).stores(...).upgrade(...)`.

**Video asli tidak pernah masuk database.** Tidak ada Base64, tidak ada frame tersimpan secara default.

## Offline Readiness

`modules/pwa/readiness.ts` memeriksa Cache Storage secara nyata. Status "Siap analisa offline"
hanya muncul bila app shell, service worker, model AI, **dan** WASM semuanya terverifikasi.
Model & WASM diperiksa langsung di cache AI (`rt40-ai-<versi MediaPipe>-m<revisi model>`).

## Risiko teknis yang dipantau (dari audit awal)

| ID | Risiko | Rencana |
|---|---|---|
| V1 | HEVC/10-bit tidak selalu dapat di-decode Chrome Android | Phase 2: deteksi `canPlayType`/MediaCapabilities + pesan jelas |
| V2 | Browser tidak memberi FPS/codec | Phase 2: parser header MP4 kecil (mvhd/stts/stsd); fallback estimasi berlabel |
| V3 | Mode slow-motion DJI: timestamp file ≠ waktu nyata | Phase 2: verifikasi dengan file asli + faktor waktu yang dikonfirmasi pengguna |
| V4 | Seek tidak frame-accurate | Phase 2: stepping berdasar durasi frame; analisa sekuensial via rVFC |
| V5 | 25 FPS = 40 ms/frame | Ground contact time ditandai Insufficient pada 25 FPS |
| V6 | Memori ImageBitmap 4K | Resize saat `createImageBitmap`, antrean ≤ 2, `close()` wajib |
| M1–M3 | MediaPipe di worker, GPU delegate, timestamp monoton | Phase 3: spike teknis dulu, fallback CPU otomatis |
| P2 | IndexedDB dapat dihapus browser | `navigator.storage.persist()` + Export JSON (Phase 5) |

## Video Engine (Phase 2)

Aliran: pilih file → `loadVideoFile` (parse metadata MP4 + object URL) → `<video>` memutar langsung dari
object URL → `sampleFrames` (elemen video terpisah, kanvas 320 px) → `evaluateQuality`.

- **Video tidak pernah disimpan.** Sesi hidup di `studioStore` (memori) agar bertahan saat pindah tab;
  "Tutup sesi ini" mencabut object URL dan membatalkan sampling. Belum ada penulisan ke IndexedDB di Phase 2.
- **Parser MP4** (`modules/video/mp4/parseMp4.ts`) hanya membaca header kotak tingkat atas dan isi `moov`
  lewat `File.slice()` — aman untuk file 4K berukuran GB. Membaca: codec (string RFC 6381), profil, bit depth
  (avcC/hvcC), resolusi + rotasi (matriks tkhd), FPS dari `stts` (nominal, rata-rata, CFR/VFR), keyframe (`stss`),
  tanggal rekam (`mvhd`). Nilai yang tak terbaca = `null` → "Tidak diketahui".
- **frameClock:** seek ke titik tengah frame `(i + 0.5) / fps` agar tidak jatuh di batas dua frame.
  Waktu tampil saat playback diambil dari `requestVideoFrameCallback` (`mediaTime`), fallback rAF.
- **Slow motion** hanya mengubah `playbackRate`; jumlah frame data tidak bertambah.

### Video Quality Check — metode & ambang (indikatif)

| Pemeriksaan | Metode | Ambang |
|---|---|---|
| Resolusi | sisi pendek tampilan | ≥ 720 baik · ≥ 480 peringatan · < 480 tidak memadai |
| FPS | `stts` + deteksi frame duplikat (selisih frame berurutan ≤ 15% median; pola periodik dicocokkan per fase) | FPS efektif < 15 tidak memadai · < 24 atau ada duplikat → peringatan |
| Durasi segmen | in/out pengguna | < 1 s tidak memadai · < 3 s / > 60 s peringatan |
| Codec | avcC/hvcC | 10-bit atau keyframe > 4 s → peringatan; tidak dapat didekode → pesan jelas |
| Pencahayaan | median luma 8 frame | < 40 tidak memadai · < 70 / > 210 peringatan |
| Ketajaman | median varians Laplacian (lebar 320 px) | < 150 peringatan |
| Kamera | pergeseran latar (block matching 160 px) antar frame berjarak 0,5 s | > 2% lebar/detik → "bergerak" |
| Tubuh lengkap, landmark, kesesuaian sudut | butuh AI pose | ditandai "Phase 3", tidak diisi |

Kalibrasi memakai klip nyata hasil kiriman aplikasi chat (1024×576, 30 FPS dengan 1 dari 6 frame duplikat,
kamera mengikuti pelari) beserta versi yang sengaja diburamkan/digelapkan. Ambang akan ditinjau ulang dengan
file asli DJI.

## AI Pose Detection (Phase 3)

```
Setelan/Studio ──"Pasang model AI"──▶ fetch /ai/* (domain sendiri) ──▶ Cache Storage rt40-ai-*
Studio "Mulai analisa AI"
  analyzer (main thread)                         pose.worker (Web Worker)
  ├ <video> tersendiri: seek frame i             ├ baca model+WASM+loader dari Cache Storage
  ├ tunggu requestVideoFrameCallback (mediaTime) │   → object URL / buffer (tanpa jaringan)
  ├ cek duplikat (thumbnail 64 px)               ├ PoseLandmarker VIDEO mode, GPU → fallback CPU
  ├ createImageBitmap sisi panjang 960 px ──────▶├ detectForVideo(bitmap, timestamp naik)
  ├ antrean maks. 2 frame (bounded)              ├ bitmap.close() selalu
  └ confidence per frame ◀───────────────────────┘ Float32Array 33×5 (transfer)
  → IndexedDB: sessions (pose-ready) + landmarks
  → overlay Canvas 2D mengikuti waktu tampil (opsional One Euro, tampilan saja)
```

| Keputusan | Alasan |
|---|---|
| Model/WASM tidak di-precache, dipasang lewat tombol | ±21 MB; pengguna mengontrol kuota data. Status offline jujur: "Siap analisa offline" baru setelah terpasang |
| Worker membaca aset dari Cache Storage, bukan URL | Tidak bergantung pada service worker/HTTP cache; jalan di mode pesawat |
| Varian WASM `module` + module worker | Varian klasik butuh `importScripts`, tidak tersedia di module worker Vite |
| MediaPipe `@mediapipe/tasks-vision` dikunci `1.3.0` | 1.4.0 baru rilis beberapa hari; dinaikkan setelah teruji |
| Pengambilan frame: putar pelan + pengisi celah (Phase 4) | Phase 3 memakai seek per frame (±200 ms/frame untuk seek di HP — lebih lambat dari AI). Phase 4: video diputar pelan tak terlihat, frame disalin saat dipresentasikan (`requestVideoFrameCallback`, mediaTime asli); kecepatan putar mengikuti kecepatan AI (≈ 0,85 × kemampuan AI); bila AI tertinggal video dijeda (tanpa backlog). Frame terlewat diambil lewat seek dan diproses mode IMAGE (tidak berurutan). Mode seek tetap jadi cadangan (macet > 4 s, atau rVFC tidak ada). Setiap frame unik tetap diproses tepat sekali dengan timestamp asli |
| Duplikat dilewati | File 30 FPS hasil konversi dari 25 FPS: 1 dari 6 frame identik; memprosesnya membuang waktu dan memalsukan resolusi temporal |
| Analisa ulang menggantikan hasil lama hanya setelah berhasil | Batal/gagal = hasil sebelumnya kembali utuh |
| Worker dihentikan setelah analisa | Membebaskan memori model (puluhan MB) di HP |

### Confidence per frame (ambang awal, perlu validasi dengan rekaman nyata)

Titik kunci per sisi: bahu, pinggul, lutut, pergelangan kaki, tumit, ujung kaki. Dipakai **sisi yang paling terlihat**
(rekaman samping wajar menutup sisi jauh).

| Level | Syarat (visibility sisi terbaik) |
|---|---|
| High | rata-rata ≥ 0,85 dan minimum ≥ 0,65, tubuh lengkap |
| Medium | rata-rata ≥ 0,70 dan minimum ≥ 0,50, tubuh lengkap |
| Low | rata-rata ≥ 0,50, atau tubuh tidak lengkap |
| Insufficient | di bawahnya / tanpa pose |

"Tubuh lengkap" = hidung + 6 titik kunci sisi terbaik berada di dalam frame (margin 2%) dengan presence ≥ 0,5.
Quality Check: tubuh lengkap ≥ 80% ok, ≥ 50% peringatan; High+Medium ≥ 70% ok, ≥ 40% peringatan.
Pada klip tanpa manusia, model kadang "menemukan" pose palsu; confidence menandainya Insufficient.

## Biomechanics Engine (Phase 4)

```
PoseFrame[] (Phase 3) + sudut kamera + ukuran frame + kamera bergerak (Quality Check)
  └▶ analyzeBiomechanics()  — fungsi murni, ±beberapa ms untuk 300 frame
       ├ prepare: frame unik & andal → koordinat piksel, titik visibility < 0,5 = null
       ├ koreksi label kaki tertukar, arah lari, panjang tungkai, cek sudut kamera
       ├ event gait (side: Zeni 2D; frontal: proksi titik terendah) → timing
       └ metrik + confidence + alasan
  → kartu "Hasil biomekanika" (kiri/kanan berdampingan), penanda IC/TO di timeline,
    label fase & label sudut di skeleton
  → IndexedDB analysisResults (diganti tiap perhitungan), sesi 'completed'
```

Dihitung ulang otomatis bila sudut kamera diganti atau Quality Check segmen yang sama selesai.
Rumus, ambang, dan keterbatasan: [BIOMECHANICS.md](BIOMECHANICS.md).

## Navigasi (Phase 8 tahap 6A)
Menu bawah: **Beranda** (`#dashboard`) · **Lari** (`#runs`) · **＋ Aksi cepat** · **Latihan** (`#training`, tab Jadwal/Strength/Jurnal)
· **Video** (`#history` riwayat analisa, `#analysis` analisa baru — sub-menu di atas halaman). Setelan lewat ikon ⚙ di Beranda.
- Aksi cepat: Import lari (`#runs/import` membuka panduan import), Catat strength, Tulis jurnal, Analisa video.
- Tautan lama tetap jalan: `#training/runs/...` → `#runs/...`, `#journal` → `#training/journal`.
- Geser kiri/kanan berpindah antar Beranda → Lari → Latihan → Video (Analisa & Setelan tidak ikut).

## Beranda insight (Phase 8 tahap 6B)
`src/modules/insights/home.ts` (`buildHome`) merangkum: lomba berikutnya, minggu ini (rekap rencana vs aktual,
strength vs target), bulan lalu (`buildMonthly`), dan menyusun **insight utama**:
- lonjakan jarak satu sesi (≤ 14 hari terakhir) & lonjakan minggu (≤ 21 hari) — peringatan + saran;
- bulan lalu: volume & aerobic base (hanya keyakinan sedang/tinggi);
- program: sesi terlewat, sesi lebih berat dari rencana; strength di bawah target (mulai Kamis);
- status data: lari menunggu konfirmasi jenis, data terakhir > 7 hari.
Urutan: peringatan → info → kabar baik, keyakinan tinggi dulu; 4 teratas tampil, sisanya "Lihat semua".
Temuan berkeyakinan rendah tidak tampil di Beranda. Tanpa skor keseluruhan, tanpa diagnosis.

Kartu Beranda (`src/features/home`): hitung mundur lomba · latihan hari ini · minggu ini · insight utama ·
kondisi lari (+ volume 12 minggu) · progres bulan lalu · strength · teknik lari (video) · kesiapan offline.
Data kosong → kartu "Mulai di sini" (import lari, buat program, analisa video).

## Prediksi lomba (Phase 9 tahap 7A)

`src/modules/insights/predict.ts` — murni, tanpa UI.

- **Usaha yang dipakai**: lari jalan/road (bukan trail) dalam 6 minggu terakhir, ≥ 3 km, pace ≥ 2:30/km; plus segmen tercepat ≥ 3 km dari rekaman GPX (`bestSegments`, segmen sepanjang lari itu sendiri diabaikan).
- **Tingkat usaha**: keras = jenis lomba/tempo/interval atau HR rata-rata ≥ 88% HR maks tercatat (12 bulan); sedang ≥ 82%; selain itu santai. Dasar = waktu setara tercepat dari usaha keras, lalu sedang, lalu santai; kalau sama, yang terbaru.
- **Rumus**: Riegel T₂ = T₁ × (D₂/D₁)^1,06.
- **Keyakinan**: tinggi = usaha keras dengan jarak dekat (0,5–2,1× jarak lomba); sedang = keras tapi jauh, atau sedang dan dekat; selain itu rendah. Rentang ±2% / ±4%; keyakinan rendah memakai rentang lebar yang condong lebih cepat (usaha santai bukan batas kemampuan).
- **Target**: dibandingkan hanya bila keyakinan bukan rendah. Hasilnya dalam rentang, lebih cepat, atau butuh ±X dtk/km.
- **Tampilan**: kartu di Beranda (setelah hitung mundur lomba); panel di Lari › Progres dengan tabel 5K/10K/21,1K dan arah 6 bulan (usaha tercepat 6 minggu sampai akhir tiap bulan); insight `prediction` hanya bila ada target dan keyakinan cukup.
- **Bukan janji hasil lomba**: catatan ini selalu tampil.

## Check-in pemulihan (Phase 9 tahap 7B)

- **DB v7**: tabel `checkins` (`id, &date`). Satu baris per hari dengan id `checkin-yyyy-mm-dd`, jadi menyimpan ulang berarti memperbarui. Kolom: jam tidur, kualitas tidur 1–5, lelah 1–5, pegal 1–5, nyeri per area + sisi (0–10), catatan. Kolom yang tidak diisi = null ("—"); nyeri 0 tidak disimpan.
- **Isi**: kartu di Beranda, aksi cepat ＋ → "Check-in pemulihan" (`#dashboard/checkin`), atau Latihan › Jurnal (riwayat 14 hari: strip warna, ubah, hapus).
- **Insight** (`insights/recovery.ts`), semuanya dari nilai yang diisi pengguna, tanpa diagnosis:
  - **nyeri**: area + sisi yang sama ≥ 3 dari 5 hari terakhir, atau ≥ 5/10 dalam 3 hari terakhir → peringatan. Saran: kurangi beban, jangan lari menahan nyeri, dan ke dokter/fisioterapis bila ≥ 5/10, bengkak, mengubah cara lari, atau tidak membaik 1–2 minggu. Bila volume/long run baru naik tajam, saran ditambah "tahan kenaikan".
  - **lelah/pegal**: ≥ 4 dari 5 tiga hari berturut-turut (berakhir hari ini atau kemarin) → peringatan.
  - **tidur**: rata-rata < 6 jam dari ≥ 2 malam dalam 3 hari terakhir → info (keyakinan sedang untuk 2 malam, tinggi untuk 3).
  - **cadangan**: ada data dan belum pernah export, atau export terakhir > 14 hari → info ke Setelan. Waktu export disimpan di setelan `lastBackupAt`.
- Check-in ikut export/import JSON (merge per tanggal) dan ikut terhapus oleh "Hapus semua data".

## Penyesuaian latihan & sepatu (Phase 9 tahap 7C)

**Saran penyesuaian** (`plan/adjust.ts`, kartu "Latihan hari ini" di Beranda) hanya muncul untuk sesi lari hari ini yang masih "rencana", dan hanya bila sudah check-in hari ini:
- **Nyeri**: nyeri yang terasa hari ini, ≥ 5/10 dalam 3 hari terakhir atau area sama ≥ 3 dari 5 hari (`painFlags`, sama dengan insight 7B) → istirahat / latihan tanpa benturan, plus kapan ke dokter/fisioterapis. Berlaku juga untuk easy run.
- **Lelah ≥ 4, pegal ≥ 4, atau tidur < 6 jam**: quality → easy 60% jarak (min. 3 km); long run dipotong 30%. Easy, strides, strength, dan lomba tidak diubah.
- **Tanpa check-in**: sesi berat menampilkan ajakan check-in, tanpa saran.
- Tidak ada skor kesiapan gabungan; alasan ditulis apa adanya (mis. "Lelah 4/5 · tidur 5,5 jam").
- Pengguna memilih **Pakai saran** atau **Tetap sesuai rencana**. Keputusan disimpan di `PlanWorkout.adjustment` (opsional, tanpa ubah skema). Rencana awal tidak ditimpa dan bisa dikembalikan.
- Sesi yang diistirahatkan berstatus **Disesuaikan**, bukan "terlewat". Rekap tidak menghitungnya sebagai sesi wajib. Sesi yang diturunkan jadi easy dibandingkan dengan easy.
- Penahanan volume mingguan tetap memakai km rencana awal, jadi minggu dengan istirahat karena nyeri otomatis menahan kenaikan.

**Sepatu** (`modules/shoes`, DB v8 tabel `shoes`; pilihan per lari di `Activity.shoeId`):
- **Pilihan per lari**: undefined = otomatis ke sepatu default bila tanggal lari ≥ mulai dipakai; id = pilihan manual; null = tanpa sepatu tercatat.
- **Km** = km awal + jarak lari yang terhubung. Batas default 700 km.
- **Insight** (info, keyakinan sedang) mulai 85% batas. Sepatu pensiun tidak dihitung otomatis dan tidak diingatkan.
- **Tampilan**: kartu Sepatu di Lari › Ringkasan (tambah/ubah/pensiun/hapus) dan pemilih sepatu di detail lari.
- Sepatu ikut export/import. Import tidak menambah default kedua.

## Ringkasan mingguan (Phase 9 tahap 7D)

`insights/weekly.ts` (`buildWeekly`) merangkum satu minggu Senin–Minggu dari data yang sudah ada. Tidak ada aturan baru dan tidak ada skor minggu.

- **Lari** (dari `buildRecap`):
  - km aktual vs rencana;
  - sesi dijalani/wajib (yang diistirahatkan tidak dihitung wajib) dan sesi kunci;
  - porsi santai vs rencana, lari terjauh;
  - perubahan vs rata-rata 3 minggu sebelumnya (hanya minggu yang sudah ada datanya).
  - Rencana km dan target strength hanya tampil bila program punya jadwal di minggu itu.
- **Data belum lengkap**: lari terakhir tercatat lebih awal dari sesi lari terencana terakhir minggu itu, atau tanpa program tidak ada lari sama sekali padahal minggu sebelumnya ada. Dalam kondisi ini angka lari disembunyikan dan diganti ajakan import.
- **Pemulihan**: jumlah hari check-in. Rata-rata tidur/lelah/pegal hanya bila ≥ 3 hari terisi. Area nyeri ditampilkan dengan skor maksimal dan jumlah hari.
- **Catatan** (maks. 3):
  - nyeri dari `painFlags` di hari Minggu;
  - volume ≥ +30% vs rata-rata 3 minggu (dasar ≥ 10 km);
  - lari terjauh > 10% di atas 30 hari sebelumnya;
  - sesi kunci tidak tercatat;
  - sepatu ≥ 85% batas.
- **Fokus minggu berikutnya**: rencana km, sesi kunci, alasan penahanan volume (dari `plan.holds`), dan satu saran. Urutan prioritas: nyeri → lonjakan → lelah/tidur kurang → sesuai jadwal.
- **Tampilan**:
  - kartu Beranda Senin–Rabu untuk minggu lalu; bisa ditutup (setelan `weeklyDismissed` = Senin minggu itu);
  - panel di Lari › Ringkasan dengan navigasi mundur sampai 12 minggu.


## Zona HR & profil fisiologis (Phase 9 tahap 7E)

`modules/physio/physio.ts` menghitung estimasi dari data lari yang sudah ada. Semuanya punya rentang dan tingkat keyakinan, dan semuanya **bukan hasil tes lab**. Tidak ada skor keseluruhan.

- **Setelan** `physio`: HR maks, HR istirahat, LTHR (beserta `lthrFrom` bila hasil tes 30 menit), dan VO2max dari jam (Zepp, sebagai pembanding). Semua opsional dan divalidasi (`validatePhysioForm`). Ikut cadangan JSON; saat import, profil tidak menimpa profil yang sudah ada.
- **HR maks**: nilai isian. Bila kosong, dipakai HR tertinggi yang tercatat dalam 365 hari dan diberi label "tertinggi tercatat".
- **VDOT (Jack Daniels)**: dari usaha terbaik 12–150 menit dalam 6 minggu (lari utuh atau segmen GPX), dipilih berurutan keras → sedang → santai.
  - Keyakinan: usaha keras ≤ 60 menit = tinggi (±1,5); usaha keras > 60 menit = sedang (±2,5).
  - Bila hanya ada usaha santai, keyakinan rendah dan rentangnya condong ke atas [v, v×1,12].
  - Threshold pace = 89–86% VDOT.
  - Arah 6 bulan dihitung per akhir bulan.
- **VO2max dari HR**: split stabil (km ≥ 3, kemiringan ≤ 4%, lari santai/long, CV pace ≤ 12%) dalam 6 minggu.
  - Biaya O₂ (ACSM) dibagi %HR cadangan (Swain), diambil median dengan rentang IQR.
  - Butuh HR istirahat, ≥ 6 split, dan ≥ 2 lari.
  - Keyakinan sedang hanya bila HR maks diisi dan ada ≥ 12 split dari ≥ 3 lari; selain itu rendah.
  - Ada catatan bahwa panas membuat angka cenderung lebih rendah.
- **LTHR**, dicari dengan urutan berikut:
  1. isian manual atau tes 30 menit (Friel: rata-rata HR menit 10–30) → keyakinan tinggi;
  2. otomatis dari jendela 20 menit stabil (CV ≤ 10%) pada lari tempo/lomba, atau HR ≥ 85% maks dalam 12 minggu → keyakinan sedang;
  3. rentang kasar 85–92% HR maks → keyakinan rendah, tidak dipakai untuk zona.
- **Zona** (`buildZones`): Friel berbasis LTHR (85/90/95/100%), lalu Karvonen (HRR 60–90%), lalu % HR maks.
  - Waktu per zona dihitung dari waktu bergerak saja, disertai cakupan HR.
  - Bila ≥ 2 menit di ≥ 95% HR maks, muncul peringatan kemungkinan sensor melonjak.
- **Distribusi intensitas**: rendah Z1–2 / sedang Z3 / tinggi Z4–5. Hanya lari dengan HR terisi ≥ 60% yang dihitung, dan jumlah "X dari Y lari" selalu ditampilkan.
  - Saran hanya muncul bila ada ≥ 4 lari ber-HR.
  - Insight Beranda `hr-low` muncul bila porsi rendah < 72% dalam 4 minggu.
  - Saran pada insight itu hanya diberikan bila zona andal (LTHR atau HR maks diisi); bila tidak, keyakinannya rendah dan tanpa saran.
  - Kenaikan HR tidak pernah ditafsirkan sebagai "kebugaran menurun".
- **Tampilan**:
  - Lari › Progres: kartu Profil fisiologis (form "Ubah" + daftar tes 30 menit) dan kartu Distribusi intensitas (4 minggu + 8 minggu);
  - detail lari: Waktu per zona HR;
  - ringkasan mingguan: baris zona HR;
  - Beranda: insight `hr-low`.

## Beban latihan (Phase 9 tahap 8A)

`modules/load/load.ts` menghitung beban dengan satu satuan: TRIMP Edwards, yaitu menit waktu bergerak di tiap zona × bobot zona (Z1 = 1 … Z5 = 5). Zonanya memakai `zoneContext` dari 7E. Tidak ada skor kesiapan.

- **Beban per lari** (`runLoad`) diambil dari sumber pertama yang tersedia:
  1. rekaman HR (cakupan ≥ 60%; waktu tanpa HR diskalakan);
  2. HR rata-rata ringkasan × durasi;
  3. RPE jurnal (hanya bila hari itu tepat satu lari; RPE 1–10 → bobot 1–5);
  4. jenis lari (bobot perkiraan per jenis);
  5. asumsi santai.

  Sumber 1–2 dihitung "terukur". Sumber yang dipakai selalu ditampilkan.
- **Strength**: sRPE (menit × RPE), ditampilkan terpisah dan tidak masuk rasio. Sesi tanpa RPE ditandai "?".
- **Rasio akut:kronis** (`acwr`) = beban 7 hari / (beban 28 hari ÷ 4).
  - Butuh riwayat ≥ 4 minggu dan rata-rata mingguan ≥ 60; bila tidak, ditampilkan "—" dengan alasannya.
  - Keyakinan paling tinggi "sedang" (≥ 70% beban terukur); selain itu rendah, tanpa saran.
- **Insight** (`loadInsight`):
  - `load-spike` (warn) bila rasio > 1,5×. Insight ini tidak ditampilkan bila lonjakan km `recent-week` sudah muncul, dan ikut memicu saran tambahan di insight pemulihan.
  - `load-taper` (ok) bila rasio < 0,8× dan lomba ≤ 14 hari lagi.
  - Teksnya menyebut bahwa ini pola umum, bukan prediksi cedera.
- **Per minggu** (`loadWeeks`, 12 minggu): beban lari, strength, % terukur, dan tanda minggu ringan (taper/pemulihan, atau km rencana < 85% minggu sebelumnya).
- **Tampilan**:
  - kartu Beban latihan di Lari › Progres;
  - beban per lari di kartu zona pada detail lari;
  - baris beban di ringkasan mingguan (`weekLoad`: vs rata-rata 4 minggu sebelumnya);
  - insight Beranda.

## Rencana hari lomba (Phase 9 tahap 8B)

`modules/race/race.ts` dan halaman `#training/plan/race/<raceId>` (`features/race/RacePlanView.tsx`). Tidak ada migrasi database. Setelan per lomba (`racePlans`: strategi, item checklist yang dicentang, lari hasil lomba) ikut cadangan JSON; saat import digabung per lomba tanpa menimpa yang sudah ada.

- **Waktu acuan** (`goalTime`):
  - pakai target dari program bila ada, ditandai bila lebih cepat dari ujung tercepat prediksi;
  - bila tidak ada target, pakai tengah rentang prediksi (hanya bila keyakinan bukan rendah);
  - selain itu "—", disertai ajakan time trial.
- **Pacing** (`pacePlan`): strategi rata, start konservatif (2 km awal +3%, 2 km akhir −2%), atau negative split (±2%).
  - Total waktu selalu tepat sama dengan waktu acuan; untuk 21,1 km baris terakhir parsial.
  - Panduan HR (`hrBand`, fraksi LTHR per jarak) hanya tampil bila zona berbasis LTHR. 15% terakhir lomba ditandai "bebas".
- **Checklist race week** (`raceChecklist`) tampil H-14 sampai hari H. Item yang memakai data aplikasi:
  - taper (sesi program 7 hari terakhir);
  - tidur (rata-rata check-in ≥ 3 hari; warn < 6,5 jam);
  - sepatu default (warn bila < 30 km atau ≥ 85% batas);
  - nyeri apa pun dalam 3 hari terakhir (`recentPain`, tanpa diagnosis).

  Item manual: H-1, perlengkapan, pemanasan, asupan (gel hanya untuk ≥ 15 km). Item yang belum waktunya ditandai "mulai H-n".
- **Setelah lomba**:
  - `findRaceActivity` mencari lari di tanggal lomba dengan jarak ±15%; lari bisa juga dipilih manual dari H-1 sampai H+1.
  - `raceResult` membandingkan waktu total (elapsed) dengan acuan dan dengan prediksi sebelum lomba (dihitung per H-1, sehingga lari lomba tidak ikut). Juga dihitung selisih paruh kedua vs pertama.
  - `compareSplits` menyandingkan rencana dan aktual per km dari GPX.
  - Tombol "Tandai sebagai lomba" mengubah jenis lari menjadi `race`.
- **Tampilan**:
  - Jadwal: tiap lomba bertautan ke halaman ini; lomba yang selesai ≤ 30 hari punya tautan "Hasil".
  - Beranda: kartu lomba mengajak ke rencana mulai H-14, dan muncul kartu "… selesai" sampai H+7.

## Prioritas lomba (Phase 9 tahap 8C)

Setiap lomba punya `goal?: 'pb' | 'fun'` (kosong = `pb`, data lama tetap Kejar PB). Tujuannya: lomba santai (bareng keluarga) tidak memecah siklus latihan.

- **Generator** (`plan/generate.ts`): siklus (base → build → peak → taper → lomba → pemulihan) hanya dibangun menuju lomba Kejar PB (`isFunRace`). Lomba santai disisipkan ke minggu berjalan (`insertFunRaces`): lari di tanggal itu diganti sesi "lomba santai" (bukan sesi kunci, pace ±10 dtk sekitar target); bila jarak ≥ 8 km, long run minggu itu dihapus; strength tidak dijadwalkan di hari H & H-1. Tanpa taper dan tanpa minggu pemulihan. Bila lomba terakhir santai, program diteruskan dengan minggu pemeliharaan (volume ±85%). Bila semua lomba santai, lomba terakhir jadi tujuan (tanpa taper) dan muncul peringatan.
- **Cek realistis** (`assess.ts`): lomba santai diberi verdict `fun` — target tidak dinilai.
- **Prediksi** (Beranda & Progres): memakai lomba Kejar PB berikutnya; chip lomba di Beranda tetap lomba terdekat.
- **Halaman lomba santai**: acuan = target saja (tanpa banding prediksi), pacing rata tanpa pilihan strategi & tanpa HR, checklist keluarga (`funChecklist`), hasil vs target tanpa banding prediksi, tombol "Tandai sebagai lari santai" (jenis `easy`, tidak dipakai untuk prediksi/VDOT).
- **Cadangan**: `goal` divalidasi (`pb`/`fun`/kosong).

## Timeline musim lomba (Phase 9 tahap 8D)

Halaman `#training/plan/season` (tautan "Timeline musim lomba" di kartu Program). Tidak ada data baru — semuanya turunan dari program aktif, lari, dan `racePlans`.

- `season/phaseBlocks`: minggu program berurutan dengan fase yang sama digabung (fase minggu = fase terbanyak).
- `season/seasonRaces`: status (lewat / hari ini / akan datang), lari lomba (pilihan manual di halaman lomba, selain itu `findRaceActivity`), waktu & selisih target. `seasonSummary` hanya menghitung (selesai, target PB tercapai dari yang punya hasil, lomba santai, belum ada hasil) — tanpa skor keseluruhan.
- `season/pbTrend`: arah prediksi bulanan (`predictionSeries`) untuk lomba PB. Titik keyakinan rendah tidak dihitung. Arah disebut hanya bila ≥ 3 bulan andal dan perubahan ≥ max(15 dtk, 1%); selain itu "belum cukup data". Untuk lomba yang sudah lewat, seri berhenti sebulan sebelum lomba dan ditambah prediksi sehari sebelum lomba vs hasil.
- `findRaceActivity` kini mengutamakan lari bertanda lomba, lalu pace tercepat, bila ada beberapa lari berjarak mirip di hari lomba (mis. long run/pemanasan).
- Grafik kecil SVG tanpa dependency: waktu lebih cepat = lebih tinggi, garis putus-putus = target.

## Susunan Beranda & tab Video (penyesuaian setelah 8D)

Beranda khusus latihan lari pemilik aplikasi, urut dari yang paling mendesak ke jangka panjang:
1. Lomba (selesai ≤ 7 hari / berikutnya) — atau "Mulai di sini" bila belum ada data
2. Hari ini: check-in pemulihan → latihan hari ini → insight utama
3. Volume: minggu ini → ringkasan minggu lalu (Senin–Rabu) → **mileage bulanan** → kondisi lari 12 minggu
4. Progres & target: progres bulan lalu → prediksi lomba PB
5. Strength

**Mileage bulanan** (`training/monthlyVolume`): km & jumlah lari bulan berjalan, pembanding adil = bulan lalu sampai tanggal yang sama, bulan lalu penuh, rata-rata 3 bulan penuh (kosong bila riwayat < 3 bulan), batang 12 bulan.

Kartu teknik lari dari video, perkembangan teknik, dan kesiapan offline (model AI) dipindah ke tab **Video** (Riwayat analisa), karena analisa video bisa dipakai untuk pelari lain.

## Pemulihan setelah lomba (Phase 9 tahap 8F)

Modul `recovery/` — semuanya turunan dari program, check-in, dan lari (tanpa data baru, tanpa versi DB baru). Patokan umum, bukan saran medis.

- `recoveryDays`: lama tanpa sesi berat. Kejar PB 5K 4 · 10K 7 · HM 12 · FM 24 hari; Santai 1 · 3 · 7 · 14 hari.
- `currentRecovery`: lomba terakhir yang sudah lewat (≤ 28 hari) → H+n, masa pemulihan, hari pertama sesi berat boleh kembali.
- `recoveryStage`: H+0–1 istirahat/jalan kaki, H+2–3 easy pendek bila badan enak, sampai akhir masa pemulihan easy saja; lomba santai cukup "santai dulu".
- `postRaceDays`: status check-in H+1..H+3 (nyeri dengan label area).
- `returnReadiness`: 4 syarat transparan — masa pemulihan lewat, tanpa nyeri 3 hari terakhir, lelah & pegal ≤ 3/5 di 2 check-in terakhir, ≥ 1 lari setelah lomba. Ada yang belum → "belum"; data kurang → "belum bisa dinilai" (tidak pernah dinyatakan aman tanpa check-in). Tanpa skor.
- `hardInWindow` + `recoveryInsights`: insight `recovery-hard` (sesi quality/long terencana di dalam masa pemulihan, lomba PB) dan `recovery-pain` (nyeri H+1..H+3; dilewati bila insight nyeri check-in sudah ada).
- `suggestAdjustment` menerima konteks pemulihan: quality/long di masa pemulihan → saran easy 60% tanpa perlu check-in. Nyeri hari ini (aturan 7C) tetap diutamakan. Memakai "Pakai saran / Tetap sesuai rencana" yang sudah ada — rencana awal tidak ditimpa.
- UI: `RecoveryCard` di Beranda (menggantikan "lomba selesai"; tampil selama masa pemulihan, lalu sampai syarat terpenuhi, maks 7 hari setelahnya), `RecoveryDetail` di halaman lomba (≤ 28 hari setelah lomba itu).

## Beranda ringkas (Phase 9A)

Target: layar pertama Beranda (412×876 px, area aplikasi HP Android) muat satu tangkapan layar.

- **Header**: sapaan `Hi, <nama>` (nama dari Setelan › Profil, disimpan hanya di perangkat & cadangan JSON; bawaan "Pelari"), total **hari lari** (tanggal unik) + **km** semua lari tersimpan + "sejak <tahun data pertama>". Ikon 🫀 = check-in pagi (✓ hijau bila hari ini sudah diisi), 💡 = insight dalam popup (angka = jumlah; kuning bila ada peringatan), ⚙ = Setelan.
- **Urutan layar pertama**: (pemulihan) → lomba berikutnya → prediksi 4 jarak → kesiapan pagi → kalender titik → latihan hari ini → minggu ini. *(Diubah di 10C: kesiapan pagi jadi ikon di header; prediksi lomba & strength keluar dari Beranda.)* Grafik progres (mileage bulanan, kondisi 12 minggu, progres bulan lalu, prediksi detail, strength) tetap ada di bawahnya.
- **Kesiapan pagi** (`modules/readiness`): angka dari layar pagi Zepp (Sleep duration, HRV, RHR, Fatigue level, Fitness level) — urutan input sama dengan *Core metrics* Zepp. Tiap angka dibandingkan rata-rata 7 hari **sebelumnya** milik pengguna; tren baru tampil bila ada ≥ 5 nilai. **Tidak ada skor gabungan.** Status hanya dari aturan terbuka: RHR naik ≥ 5 bpm, HRV turun ≥ 15 %, tidur lebih pendek ≥ 45 menit. Fatigue/Fitness Zepp ditampilkan apa adanya, tidak ditafsirkan. HybridCharge/Sleep score/PAI tidak dicatat (skor gabungan buatan Zepp).
- **Prediksi 4 jarak** (`insights/tiles.ts`): 5K/10K dari prediksi Riegel yang sama (7A) + titik keyakinan; jarak lomba Kejar PB berikutnya dibingkai, status target hanya bila keyakinan bukan rendah. 21K terkunci sampai ada long run ≥ 15 km dalam 8 minggu, 42K ≥ 28 km — tanpa angka selama terkunci.
- **Kalender titik** (`modules/calendar`): satu titik per hari, tanpa angka tanggal. Hijau lari, biru badminton, merah strength (sesi selesai); dua jenis = titik terbelah; outline = rencana program (hari ini & ke depan); putus-putus = hari depan kosong; cincin = hari ini. ‹ › ganti bulan, ketuk titik → detail hari + catat badminton.
- **Badminton** (`modules/cross`, DB v9 `crossSessions`): dari arsip Strava (jenis "Badminton") atau dicatat manual (＋ › Catat badminton / detail hari). Hanya untuk kalender — **tidak** dihitung ke km, beban, atau prediksi lari. Ikut cadangan JSON.
- **Check-in**: kolom opsional `rhr`, `hrv`, `zeppFatigue`, `zeppFitness` (tanpa index → tanpa versi DB baru); jam tidur menerima `6:18` maupun `6,5`.
- **Semua tab lebih rapat**: kartu `p-3`, judul halaman `text-xl`, jarak antarkartu `space-y-3`.

## Tema (Phase 9B)

- Pilihan `dark` (bawaan) / `light` / `system` disimpan di `localStorage` (`rt40-theme`), **bukan** di IndexedDB dan tidak ikut file cadangan — tampilan adalah setelan per HP.
- Semua warna lewat token `@theme` di `src/styles/index.css`. Mode terang hanya menimpa token itu lewat `html[data-theme='light']`, jadi komponen tidak perlu kelas `dark:`/`light:`. Grafik Recharts memakai `var(--color-…)`, bukan hex tetap.
- Skrip kecil di `index.html` memasang `data-theme` sebelum bundle dimuat supaya tidak ada kedipan gelap→terang; `src/modules/theme` lalu menjaga `meta[name=theme-color]` dan mendengarkan `prefers-color-scheme` bila memilih "Ikuti sistem".
- Warna aksen mode terang digelapkan (volt `#416600`, status ok/warn/low/bad lebih pekat) agar teks di atas permukaan terang tetap ≥ 4,5:1. `scripts/theme-test.mjs` mengukur kontras teks yang terlihat di setiap tab, popup insight, dan form check-in.

## Cadangan ke Google Drive lewat menu share (Phase 9C)

- Tidak ada integrasi Google (tanpa OAuth, tanpa Drive API, tanpa server). `src/modules/backup/share.ts` membuat `File` JSON dari `buildBackup` lalu memanggil `navigator.share({ files })`; pengguna memilih Drive (atau tujuan lain) di menu share Android.
- Hasil share: `shared` → catat `lastBackupAt` + `lastBackupVia='share'`; `cancelled` (AbortError) → tidak dicatat; `needs-tap` (NotAllowedError — izin ketukan kedaluwarsa saat file besar dibuat) → file disimpan di state, tombol jadi "Bagikan sekarang"; `unsupported`/`failed` → unduhan biasa (`lastBackupVia='download'`).
- Aplikasi tidak bisa tahu apakah file benar-benar tersimpan di Drive, jadi teksnya selalu "dibagikan … cek file-nya di Drive", bukan "tersimpan di Drive".
- Browser tanpa share file (banyak desktop): tombol share disembunyikan, Export JSON jadi tombol utama.
- Pulihkan memakai Import JSON yang sudah ada (data yang sudah ada tidak ditimpa); di Android pemilih file bisa membuka Drive langsung.
- Video, blob, dan landmark (kecuali dicentang) tidak pernah ikut. `scripts/share-test.mjs` memalsukan `navigator.share` karena Chromium headless tidak punya menu share; perilaku menu share asli wajib dicoba di HP Android.

## Tanda intensitas di kalender titik (Phase 9D)

`src/modules/calendar/intensity.ts` → `dayIntensities()` menghasilkan tanda per tanggal (hanya hari ≤ hari ini yang punya lari). Dihitung di `DashboardPage` dari data yang sudah ada: jenis lari (dikonfirmasi / saran GPX), konteks zona HR (`zoneContext`), dan beban TRIMP (`computeLoads`).

| Tanda | Aturan | Keyakinan |
|---|---|---|
| Keras | jenis tempo / interval / fartlek / lomba (`INTENSITY_OF = hard`) | tinggi bila dikonfirmasi, sedang bila saran GPX |
| Keras | rekaman HR: Z4 + Z5 ≥ 20 menit, cakupan HR ≥ 60% | tinggi bila zona andal (LTHR / HR maks manual), selain itu sedang |
| Keras | HR rata-rata (mis. Strava) ≥ Z4, hanya bila rekaman HR tidak terbaca | sedang |
| Beban besar | beban hari itu ≥ 1,5× rata-rata hari lari 28 hari sebelumnya, ≥ 4 hari pembanding, beban hari itu bukan "diasumsikan santai" | sedang |

- Tanpa zona HR, aturan HR tidak dipakai (bukan ditebak). Lari yang bebannya hanya asumsi tidak ditandai.
- Keras menang atas beban besar; semua alasan tetap ditampilkan di detail hari bersama keyakinannya. Tidak ada skor dan tidak ada rekomendasi.
- UI: cincin `outline` oranye (`--color-low`) — padat = keras, putus-putus = beban besar. Legenda & hitungan hanya muncul bila bulan itu punya tandanya, dan jenis bernilai 0 tidak ditulis, agar kartu tetap satu baris legenda (layar pertama 9A).

## Metronom lari (Phase 9E)

- `src/modules/metronome` (murni, dites unit): setelan + validasi (`rt40-metronome` di localStorage, tidak ikut cadangan), `renderLoop` (ketukan sinus+derau dengan peluruhan eksponensial; aksen = nada lebih tinggi & nyaring), `toWav`, `cadenceReference` (rata-rata waktu-bergerak cadence 120–230 spm per rekaman GPX ≥ 5 menit, 28 hari terakhir, butuh ≥ 3 lari; selain itu "—").
- `src/features/metronome/engine.ts`: satu pemutar untuk seluruh aplikasi (tetap berbunyi saat pindah tab).
  - **Bersama musik** (`webaudio`): `AudioBufferSourceNode` dengan `loop = true` — tidak ada timer per ketukan, jadi tidak ikut melambat saat Android memperlambat timer di latar belakang. Berhenti otomatis dijadwalkan di jam audio (`source.stop(t)`) + timer JS sebagai cadangan.
  - **Kontrol notifikasi** (`media`): WAV loop ≥ 8 dtk di `<audio>` + Media Session (play/stop di notifikasi & layar kunci). Di Android elemen media biasanya mengambil fokus audio → musik lain bisa terjeda.
  - Wake Lock layar opsional, diminta ulang saat halaman kembali terlihat.
- Bluetooth: tidak memakai Web Bluetooth; audio mengikuti keluaran sistem (headphone yang tersambung). Latensi Bluetooth tidak memengaruhi ketukan yang stabil.
- Belum diuji di HP nyata: apakah suara bertahan saat layar mati (per mode) dan apakah musik ikut terjeda. `scripts/metronome-test.mjs` hanya menguji logika, status, dan UI di Chromium headless.

## Battle mode historis (Phase 9F)

- DB v10: tabel `battleProfiles` (`{ id, name, createdAt, runs: BattleRun[], skipped }`). `BattleRun` hanya `date`, `distanceKm`, `movingSec`, `elapsedSec` — nama aktivitas, rute/GPS, dan HR dari file orang lain **tidak disimpan**. Dari ZIP hanya `activities.csv` yang dibaca (parser Strava yang sama); file GPX/FIT di dalam ZIP tidak dibuka.
- Profil pembanding terpisah total dari data sendiri: tidak masuk `activities`, prediksi, beban, kalender, atau insight; **tidak ikut file cadangan** (data orang lain); dihapus oleh "Hapus semua data lokal". Wajib centang izin pemilik data; maks 8 profil; nama unik, bukan "Saya".
- `src/modules/battle/battle.ts` (murni, dites unit):
  - `battleWindows`: mode kalender (tahun ini / 12 bulan / semua) = rentang tanggal sama; "sejak mulai" = N hari pertama sejak lari pertama masing-masing, N = rentang yang lebih pendek (adil).
  - `battleStats`: total km, jumlah lari, hari aktif, terjauh, rata-rata km/minggu, % minggu (Senin–Minggu) ada lari, minggu beruntun, 5K/10K tercepat = lari utuh 4,8–5,5 / 9,5–11 km dinormalisasi ke 5/10 km (CSV tidak punya segmen).
  - `metricRows`: pemenang **per baris** saja (waktu: lebih kecil menang; seri / nilai kosong / profil tanpa lari = tanpa pemenang). Tidak ada hitungan "unggul di N metrik", skor total, atau pemenang keseluruhan.
  - `monthlySeries`: per bulan kalender, atau per blok 30 hari untuk "sejak mulai".

## Tanya AI — chat dengan Claude (Phase 9G)

- **Opsional, mati secara bawaan.** Aktif hanya bila pengguna menyalakan di Setelan › Tanya AI, mencentang persetujuan, dan menyimpan kunci API Anthropic miliknya. Biaya API ditagih ke pemilik kunci. Tidak ada server aplikasi: browser memanggil `api.anthropic.com` langsung lewat SDK resmi `@anthropic-ai/sdk` (`dangerouslyAllowBrowser: true` — risiko kunci di browser diterima karena kuncinya milik pengguna sendiri dan hanya ada di HP-nya). SDK dimuat dinamis (chunk terpisah ±95 KB gzip) hanya saat chat/tes kunci dipakai.
- **Penyimpanan** (`src/features/coach/store.ts`, localStorage): `rt40-coach` (nyala, waktu persetujuan, model), `rt40-coach-key` (kunci), `rt40-coach-chat` (riwayat, maks 60 pesan). Tidak masuk IndexedDB → **tidak ikut file cadangan / Bagikan backup**, tidak ditulis ke log diagnostik. "Hapus semua data lokal" menghapus ketiganya. Kunci hanya ditampilkan tersamar (`sk-ant-…WXYZ`).
- **Data yang dikirim** (`src/modules/coach/context.ts`, murni & dites unit): JSON ringkasan — ringkasan lari & km 12 minggu, 20 lari terakhir (tanggal, jenis + sumber dikonfirmasi/saran, medan, km, waktu, pace, HR rata/maks, naik, cadence dari GPX), beban akut/kronis + confidence, kesiapan hari ini + check-in 14 hari (angka & skor nyeri per area), lomba mendatang + target + prediksi (confidence), rencana 7 hari, jumlah sesi strength & badminton 28 hari. **Tidak pernah**: video/analisa video, GPS, nama pengguna, nama aktivitas, catatan bebas check-in/jurnal/strength, data Battle, data medis. Nilai tak diketahui = `null`. Pratinjau persis isi JSON ada di Setelan dan di halaman chat (ikon mata).
- **Permintaan** (`src/features/coach/client.ts`): `client.beta.messages.stream` — model pilihan (bawaan `claude-opus-5-5`; `claude-sonnet-5-5`, `claude-haiku-5-5`), `max_tokens` 4000, `output_config.effort: 'low'` (chat), system = aturan (`prompt.ts`) + blok `<data_latihan>` bertanda `cache_control` agar pertanyaan lanjutan lebih murah. Opus/Sonnet memakai fallback server `fallbacks: 'default'` (beta `server-side-fallback-2026-07-01`) bila ditolak filter keamanan; Haiku tanpa fallback. Riwayat dikirim maks 10 pasangan terakhir; pasangan yang gagal tidak dikirim ulang. "Tes kunci" = `GET /v1/models/{id}` (tanpa token).
- **Aturan AI** (system prompt): bahasa Indonesia ringkas, sebut angka + tanggal, null → "—", sebut keyakinan, data tipis → tidak memberi rekomendasi tegas, tanpa skor gabungan, tidak menyimpulkan perbaikan dari satu angka, tanpa diagnosis (nyeri tinggi → istirahat & periksa; gejala jantung → berhenti & cari pertolongan).
- **Error**: 401 kunci ditolak, 403 izin, 429 batas, 5xx/529 server sibuk, kredit habis, koneksi putus, dibatalkan (tombol stop), `stop_reason: refusal` → pesan "AI menolak", `max_tokens` → "terpotong". Offline → kirim dinonaktifkan; fitur lain tetap offline.
- **Biaya**: dihitung dari `usage` balasan (harga per 1 juta token di `settings.ts`, cache read 10%, cache write 125%) dan ditampilkan per balasan sebagai perkiraan.
- Uji: `coach.test.ts` (privasi ringkasan, riwayat, biaya, setelan) + `scripts/coach-test.mjs` (API ditiru dengan Playwright — header, body, streaming SSE, 401, refusal, offline, cadangan tanpa kunci). **Belum diuji dengan kunci & model asli.**


## Medical checkup tahunan (Phase 10A)

- **Halaman** `#health` (Kesehatan) — masuk dari aksi cepat ➕ dan Setelan › Kesehatan. `#health/checkup/new` = form baru, `#health/checkup/<id>` = ubah/hapus. PAR-Q+ & riwayat cedera menyusul (10B) di halaman yang sama.
- **Data** (DB v11, tabel `checkups`, indeks `date`): `{ id, date, place, items[], doctorNotes, createdAt, updatedAt }`; item = `{ key, label, group, value (angka|null), text (teks|null), unit, refLow, refHigh, refText }`. Rujukan berasal dari laporan yang diketik pengguna — **kode tidak memuat nilai rujukan bawaan** (tiap lab berbeda) dan tidak memuat data siapa pun.
- **Katalog** (`src/modules/health/catalog.ts`): grup item MCU dewasa umum (tanda vital, antropometri, fisik, darah lengkap, hati, ginjal & asam urat, lemak, gula, urin, penunjang, skrining) — hanya nama, satuan lazim, jenis angka/teks. Item lain → "Item tambahan" (`custom-<slug>`).
- **Form**: satuan, rujukan, tempat, dan item tambahan disalin dari checkup terakhir (`templateFrom`), hasil tidak. Desimal koma/titik (`parseNum`). Validasi: tanggal wajib & bukan masa depan, ≥ 1 hasil, angka valid, rujukan bawah ≤ atas. Tombol bantu hitung IMT dari tinggi & berat. Hanya item berisi hasil yang disimpan.
- **Perbandingan** (`compareCheckups`, murni & dites unit): checkup paling awal = baseline. Per item: nilai terbaru, selisih vs checkup sebelumnya & vs baseline, arah ↑/↓/→, satuan berbeda → selisih tidak dihitung, teks berubah ditandai. Status rujukan: `low`/`high` (angka vs rujukan) atau `differs` (teks vs rujukan teks tanpa angka); tanpa rujukan → tanpa status. Saringan: semua / di luar rujukan / berubah. Detail item: grafik tren (titik + pita rujukan) dan tabel semua checkup.
- **Kejujuran**: tidak ada skor kesehatan, penilaian baik/buruk, interpretasi lab, atau diagnosis — hanya angka, rujukan laporan, dan arah perubahan; disclaimer di halaman. Catatan dokter disalin apa adanya.
- **Pengingat** (`checkupDue` + `checkupInsight`): jatuh tempo = checkup terakhir + 12 bulan; insight Beranda "belum ada checkup" (info), "±N hari lagi" (≤ 30 hari), "lewat jatuh tempo" (warn).
- **Privasi**: PDF tidak diunggah/diparse. Data hanya di IndexedDB, ikut file cadangan (pesan export menandai "data kesehatan — bagikan dengan hati-hati"), dipulihkan per UUID, dihapus oleh "Hapus semua data lokal". **Tidak pernah** dikirim ke Tanya AI (konteks AI tidak membaca tabel `checkups`).
- Uji: `src/modules/health/health.test.ts` + `scripts/checkup-test.mjs` (pasien fiktif: validasi, IMT, baseline, template, perbandingan, saringan, grafik, pengingat via jam tiruan, edit/hapus, cadangan/pulih, hapus semua, 360px + kontras tema terang).

## PAR-Q+ & riwayat cedera (Phase 10B)

- **Halaman**: tab di `#health` — Checkup | PAR-Q+ (`#health/parq`, form `#health/parq/new`) | Cedera (`#health/injury`, detail `#health/injury/<id>`, ubah `…/<id>/edit`, baru `#health/injury/new[/<area>/<sisi>]`).
- **Data** (DB v12): `parq` `{ id, date, answers: boolean[7], createdAt }`; `injuries` `{ id, area (PainArea), side, label, startDate, recoveredDate|null, notes, createdAt, updatedAt }`. Area & sisi memakai daftar yang sama dengan check-in nyeri (7B).
- **PAR-Q+** (`src/modules/health/parq.ts`): 7 pertanyaan umum PAR-Q+ (terjemahan bebas; halaman lanjutan tidak ada di aplikasi). Semua harus dijawab. Ada "Ya" → teks saran konsultasi dokter/tenaga profesional olahraga sebelum menambah intensitas, dengan daftar nomor yang dijawab Ya; semua "Tidak" → "boleh mulai/menambah aktivitas secara bertahap". Tanpa skor/diagnosis. Diisi ulang tiap 12 bulan atau saat kondisi berubah; insight Beranda: belum pernah (`parq-none`, hanya bila sudah ada data), > 12 bulan (`parq-due`), pengisian terakhir ada Ya (`parq-yes`, warn).
- **Riwayat cedera** (`injury.ts`): validasi (sisi wajib kecuali punggung bawah/lainnya, tanggal tidak di masa depan, pulih ≥ mulai). Detail: status aktif "hari ke-N" / lama cedera, grafik batang skor nyeri 0–10 dari check-in area+sisi yang sama (mulai s/d pulih + 14 hari; hari tanpa check-in tidak digambar; check-in tanpa nyeri di area itu = 0), ringkasan jumlah check-in, tertinggi, terakhir; < 5 titik → "data masih sedikit". Tidak ada penilaian pemulihan atau kapan aman berlari.
- **Beranda**: penanda "Cedera aktif: … · hari ke-N" + insight `injury-active-<id>`. **Ajakan mencatat** (`injurySuggestions`): 3 check-in hari berturut-turut (berakhir hari ini/kemarin) dengan nyeri ≥ 4 di area+sisi yang sama dan belum tercatat (tidak ada cedera aktif / yang pulih setelah rentang itu dimulai) → insight `injury-suggest-*` (keyakinan sedang, "bukan diagnosis", nasihat nyeri 7B) yang menggantikan insight nyeri `pain-<area>:<sisi>` agar tidak dobel; ketuk → form cedera dengan area & sisi terisi.
- **Privasi**: ikut file cadangan (pesan export: "data kesehatan — bagikan dengan hati-hati"), pulih per UUID, dihapus oleh "Hapus semua data lokal". **Tidak dikirim ke Tanya AI** — unit test memastikan konteks AI tidak membaca tabel checkup/PAR-Q+/cedera (skor nyeri check-in tetap seperti 9G).
- Uji: `health10b.test.ts` + `scripts/health-test.mjs` (check-in & cedera sintetis: ajakan, PAR-Q+ Ya/Tidak, isi ulang, hapus, cedera dari ajakan, grafik, validasi, urutan, tandai pulih, penanda Beranda, cadangan/pulih, hapus semua, 360px + kontras tema terang).

## Beranda lebih ringkas (Phase 10C)

- **Strength**: kartu strength dihapus dari Beranda; fitur & insight strength (popup 💡) tetap. Ringkasan sesi strength minggu ini masih ada di kartu "Minggu ini".
- **Prediksi lomba**: `racePrediction()` (`modules/insights/home.ts`) — dipakai `buildHome` (insight prediksi) dan `RacePredictionCard` (`features/activities`) di paling atas Lari › Ringkasan, sehingga angka keduanya selalu sama. Jenis lari (dikonfirmasi/saran GPX) dihitung di `features/home/runTypes.ts`, dipakai Beranda & kartu ini. Ubin prediksi 4 jarak tetap di Beranda.
- **Kesiapan pagi → ikon status** di header (`ReadinessIcon`, `readinessState`): `todo` (hati + titik kuning: belum ada angka pagi), `baseline` (hati, bingkai garis putus: < 5 hari baseline), `ok` (lingkaran centang hijau: semua dalam kisaran biasanya), `warn` (segitiga kuning: ada angka beda dari biasanya). Bentuk berbeda per status (tidak bergantung warna saja) + `aria-label`. Belum check-in hari ini → ketuk langsung membuka form check-in; sudah → popup `ReadinessDetail` (5 angka + arah vs rata-rata 7 hari, kalimat status + keyakinan, tombol "Ubah check-in"). Tanpa skor gabungan.
- Uji: compact/home/checkin/predict/recovery/adjust-test diperbarui (keempat status ikon, popup, prediksi di menu Lari, Beranda tanpa kartu strength/prediksi/kesiapan).

## Header global & nomor versi (Phase 10D)

- **Satu header untuk semua menu.** `src/features/shell/AppHeader.tsx` dirender di `App.tsx` di atas halaman aktif: sapaan + total lari (hari, km, sejak), ikon kesiapan pagi, ikon insight 💡 (jumlah), tautan Setelan. `sticky top-0` dengan latar `bg-bg/85` + `backdrop-blur`, plus padding safe-area atas (dulu `pt-safe` di pembungkus App).
- **Data dimuat sekali.** Loader Beranda dipindah ke `src/features/home/homeData.ts` (`loadHome(today)`), dibungkus `HomeDataProvider` (`HomeDataContext.tsx`, `useLiveQuery`) di shell. Header dan `DashboardPage` membaca konteks yang sama lewat `useHomeData()`, jadi angka identik di semua menu, tidak dihitung ulang saat pindah menu, dan tetap ter-update otomatis saat IndexedDB berubah (mis. check-in disimpan dari menu Lari).
- **Popup dari mana pun.** Popup insight, popup kesiapan, dan form check-in milik header. `#dashboard/checkin` (aksi cepat, kartu pemulihan) tetap membuka form; menutupnya kembali ke `#dashboard`. Isi header diberi `key` per rute, jadi popup yang masih terbuka tertutup saat pindah menu.
- **Heading.** Sapaan adalah `h1` hanya di Beranda; di menu lain `p`, dan judul halaman (`PageHeader`, kini `text-lg`, label kecil abu-abu opsional) yang menjadi `h1`. Label "Road To 40" di Lari/Latihan dihapus; label model di Tanya AI tetap (kecil).
- **Versi.** `package.json` `version` mengikuti phase: `0.<phase>.<bagian>` → 10D = **0.10.4**. Tampil di Setelan › Tentang sebagai `__APP_VERSION__ · build __BUILD_ID__` (dari `vite.config.ts`).
- **Uji:** `scripts/header-test.mjs` (40 cek): header di 7 menu dengan angka sama, satu h1 per halaman, menempel saat scroll + blur, popup insight/kesiapan & check-in dari menu lain, popup tertutup saat pindah menu, tanpa kedip saat pindah 5 menu, versi 0.10.4, 360 px tanpa overflow, kontras mode Terang.

## Header lega & scroll pas di batas kartu (Phase 10E)

- **Header lebih tinggi:** `min-h-[72px]` + `py-3`, sapaan 19 px, baris total 13 px, tombol ikon `size-11` (44 px, target sentuh nyaman). Nama panjang tetap dipotong (`truncate`); nama diisi di Setelan › Profil, hanya tersimpan di perangkat.
- **Paskan ke kartu (bukan CSS scroll-snap):** `src/app/useCardSnap.ts`. Setelah scroll oleh jari/roda berhenti (`scrollend`, cadangan debounce 140 ms), atas kartu `.snap-start` terdekat dalam ±96 px dipaskan tepat 8 px di bawah header (`scrollBy` halus; instan bila *reduce motion*). Hanya di halaman ringkasan tanpa sub-rute (Beranda, Lari, Latihan). Tidak bereaksi pada scroll program, fokus input/keyboard, atau isi halaman yang bertambah; di ujung atas/bawah dan di tengah kartu panjang scroll dibiarkan bebas.
- **Kenapa bukan CSS `scroll-snap-type`:** dicoba dulu, tetapi Chrome menarik ulang posisi ke kartu saat isi halaman bertambah (Beranda bisa "loncat" sendiri setelah data dimuat) dan saat elemen di-scroll otomatis ke tampilan. 
- **Penanda kartu:** `Card` dan `RecoveryCard` punya kelas `snap-start`; di Beranda semua anak langsung (chip lomba/cedera juga) ditandai lewat `[&>*]:snap-start`.
- **scroll-padding-top** = `--app-header-h` + 8 px (diisi `AppHeader` lewat `ResizeObserver`, termasuk safe-area), agar `scrollIntoView`/fokus tidak menaruh elemen di bawah header. `history.scrollRestoration = 'manual'`: muat ulang selalu mulai dari atas.
- **Versi** 0.10.5.
- **Uji:** `scripts/header-test.mjs` (44 cek) menambah: tinggi header 68–84 px, kartu dipaskan 8 px di bawah header di Beranda/Lari/Latihan, scroll roda sampai ujung halaman tetap bisa.

## Daftar checkup & atur Beranda (Phase 10F)

### Checkup: daftar + detail
- **Rute:** `#health` = pengingat + daftar checkup (terbaru di atas) · `#health/checkup/<id>` = detail satu checkup · `#health/checkup/<id>/edit` = ubah · `#health/checkup/new` = baru. Simpan ubahan kembali ke detail checkup itu.
- **Ringkasan:** `checkupSummary(c, prev)` di `modules/health/checkup.ts` — murni & diuji unit. Menghitung item terisi, item yang bisa dibandingkan dengan rujukan laporan, item di luar rujukan (low/high/differs), indikator per kelompok `SUMMARY_GROUPS` (darah, hati, ginjal, lemak, gula, urin) dan jumlah item berubah vs checkup sebelumnya.
- **Indikator** `ok | warn | none`: hijau = semua item berujukan di dalam rujukan; kuning (+ jumlah) = ada yang di luar; abu-abu = tidak ada item berujukan. Ini hitungan, bukan skor kesehatan — tidak ada label "sehat/sakit", dan rujukan LDL/non-HDL yang bergantung risiko disimpan sebagai teks (tidak ditandai).
- **Detail:** item checkup itu saja (`compareCheckups` atas checkup s.d. tanggal itu, disaring `latest.checkupId`), filter Semua / Di luar rujukan / Berubah, catatan dokter checkup itu, popup tren per item.

### Atur Beranda
- **Modul** `src/modules/layout/homeLayout.ts`: `HOME_CARDS` (9 kartu: lomba berikutnya, prediksi 4 jarak, kalender, latihan hari ini, minggu ini, ringkasan minggu lalu, mileage bulanan, kondisi lari, bulan ini), `normalizeLayout` (nilai rusak → bawaan; kartu baru dari versi app berikutnya disisipkan di posisi bawaannya), `validHomeLayout`, `moveCard`, `toggleHidden`.
- **Simpan:** setelan `homeLayout` `{ order, hidden }` di IndexedDB; dimuat sekali di `loadHome` (`HomeData.layout`). Ikut cadangan JSON; saat impor hanya dipulihkan bila perangkat belum mengatur tata letaknya.
- **Kartu peringatan** (pemulihan pasca-lomba / lomba selesai, cedera aktif, ajakan mulai) tidak diatur — selalu paling atas.
- **Editor** `#dashboard/layout` (`HomeLayoutEditor`): pegangan ⠿ untuk seret (Pointer Events; gerak dipantau di `window` karena baris yang dipindah di DOM kehilangan pointer capture; `touch-action: none` hanya di pegangan sehingga halaman tetap bisa di-scroll di luar pegangan), tombol ▲▼ sebagai alternatif aksesibel, tombol mata untuk sembunyi/tampil, Kembalikan ke bawaan, Simpan (nonaktif bila tak ada perubahan), Batal.
- **Versi** 0.10.6.
- **Uji:** `scripts/layout-test.mjs` (25 cek: seret mouse & sentuhan jari, ▲▼, sembunyikan, batal, simpan, muat ulang, cadangan & pulihkan, bawaan, 360 px, kontras Terang); `scripts/checkup-test.mjs` (61 cek, kini dengan daftar, ikon, titik kelompok, detail); unit `layout.test.ts` & `health.test.ts`.

## Atur Beranda langsung di kartu (Phase 10G)

- Rute `#dashboard/edit` → `features/home/HomeInlineEditor.tsx`. `DashboardPage` menyusun isi 9 kartu sekali (`cards: Record<HomeCardId, ReactNode>`) dan memakainya untuk Beranda biasa maupun mode atur. Rute ber-parameter, jadi `useCardSnap` (10E) otomatis nonaktif selama mode atur.
- Tiap kartu dibungkus bilah: pegangan ⠿ (`touch-none`), ▲▼, mata. Isi kartu = pratinjau `inert` + `pointer-events-none`, tinggi maks. 200 px (gradien pudar), supaya kartu panjang tetap mudah digeser dan tidak ada ketukan yang tak sengaja membuka halaman lain. Kartu tanpa data / disembunyikan tampil sebagai baris keterangan, tetap bisa diatur.
- Seret: tinggi kartu berbeda-beda, jadi tidak memakai tinggi baris tetap (beda dari daftar 10F). Kartu yang diseret diberi `translateY` = posisi jari − titik pegang − posisi alaminya (dihitung ulang dari `getBoundingClientRect` dikurangi geseran saat ini). Tukar satu langkah bila titik tengah kartu melewati titik tengah tetangga; `useLayoutEffect` setelah urutan berubah memosisikan ulang dan mengecek langkah berikutnya. Gerak & lepas dipantau di `window`; loop `requestAnimationFrame` menggulir otomatis bila jari dalam 72 px dari bawah header atau atas bilah Simpan.
- Penyimpanan, validasi, dan cadangan memakai `homeLayout` yang sama dengan 10F; tampilan daftar 10F (`#dashboard/layout`) tetap tersedia lewat tombol "Daftar" dan tautan "Tampilan daftar".
- Tes: `scripts/inline-layout-test.mjs` (22 cek: pegangan per kartu, pratinjau inert, seret mouse melewati kartu tinggi, seret jari CDP + gulir otomatis, ▲▼, mata, Batal, Simpan + muat ulang, bawaan, 360 px, kontras Terang).

## Daftar Atur Beranda = tampilan Beranda (Phase 10H)

- Masalah (uji di HP): daftar menomori 9 kartu, padahal sebagian tidak tampil di Beranda (belum ada lomba/program, dll.), dan beberapa nama beda dengan judul kartunya ("Bulan ini" padahal isinya progres bulan lalu). Urutan simpanan sendiri sudah benar.
- `DashboardPage` menghitung `avail: HomeCardAvailability` (kartu mana yang punya isi saat ini) sekali; Beranda hanya merender kartu yang tidak disembunyikan **dan** tersedia, dan kedua mode atur memakai `shownNumbers(layout, avail)` (modul layout, dengan unit test) sehingga nomor = posisi di Beranda. Kartu tanpa nomor ditandai "–" dan, bila belum ada isinya, keterangan "Belum tampil — belum ada isinya".
- `HOME_CARDS` label disamakan dengan judul kartu. Id tidak berubah, jadi tata letak tersimpan & cadangan lama tetap berlaku.
- Tes: `inline-layout-test.mjs` +3 cek (nomor daftar = urutan Beranda, kartu tanpa isi tanpa nomor, nama = judul kartu).

## Volume lari, kalender & detail hari (Phase 10I)

- **Volume lari** (`VolumeCard` di `features/home/HomeCards.tsx`): satu kartu menggantikan "Minggu ini" + "Mileage bulanan". Tab Mingguan (rekap minggu berjalan + 12 minggu, `weeklyVolume`), Bulanan (`monthlyVolume`, isi lama), Tahunan (`yearlyVolume`: tahun berjalan vs tahun lalu s.d. tanggal yang sama, Jan–Des). Pilihan tab di `localStorage` (`rt40-volume-view`), bukan data latihan → tidak ikut cadangan.
- **Migrasi tata letak**: id kartu `week` & `monthly` → `volume` (`migrateLayout` di modul layout). Kartu gabungan menempati posisi kartu lama pertama; tersembunyi hanya bila keduanya disembunyikan. `validHomeLayout` menerima bentuk lama, jadi cadangan lama tetap bisa dipulihkan.
- **Kalender**: baris hitungan (`calCounts`) dan tanda "beban besar" dihapus dari kalender (alasannya tetap di popup hari). Titik 22 px, `conic-gradient` dibagi rata per jenis; badminton = ikon `Shuttlecock` di dalam titik; hari `mark === 'hard'` = cincin `.cal-fire` (gradasi conic merah-oranye-kuning + denyut cahaya, mati saat reduced-motion).
- **Popup hari** (`DaySheet`): form badminton dihapus. Tiap lari → `RunStats`: memuat `activityStreams` lari itu lalu `analyzeStream` (jarak, waktu bergerak, pace, HR rata/maks, cadence, elevasi, pola paruh, split per km pace/HR/naik, tercepat & paling lambat ditandai; split sisa < 900 m tidak ikut penanda). Tanpa GPX → ringkasan dari aktivitas, split "—" + petunjuk import GPX.
- **Catat badminton**: `#dashboard/badminton` (aksi cepat ＋) membuka `BadmintonSheet` tersendiri dengan pilihan tanggal (maks. hari ini).
- **Lomba berikutnya**: hitung mundur dalam hari saja; `HomeRace` membawa `targetSec`/`goal` → "Target 30:00 · pace 6:00 /km" atau "Target —".
- **Latihan hari ini/berikutnya**: "Target pace … · selesai ±a–b menit" (`finishRange` di modul plan = jarak × rentang pace target); tanpa pace → "—", tidak ditebak.
- Tes: `scripts/day-detail-test.mjs` (24 cek); `compact`, `home`, `intensity`, `layout`, `inline-layout` disesuaikan.

## Header besar, Zona HR & Progres per bulan (Phase 10J)

**Header global (model "besar → ringkas").** `HomeHeader` (`features/home/HomeTop.tsx`) menggambar bentuk besar: tanggal, lingkaran
inisial (`initialsOf` di `modules/profile` dari nama di Setelan › Profil; tanpa nama → ikon), sapaan 23 px, total lari, dan chip
"H-N · lomba berikutnya". `AppHeader` membuat header `sticky` dengan **top negatif** sebesar `D = tinggi isi − 60 px`: bagian atas ikut
bergulir sejauh D lalu menempel, sehingga yang tersisa baris ringkas 60 px. Tinggi elemen tidak pernah berubah (tidak ada lompatan
tata letak); skrip (rAF pada `scroll`) hanya memudarkan bentuk besar, memunculkan baris ringkas (duplikat visual, `aria-hidden`) dan
menggeser ikon kesiapan/insight/setelan ke baris ringkas. `data-collapse` = D, `data-header-collapsed` = sudah ringkas,
`--app-header-h` = tinggi ringkas (scroll-padding & paskan kartu). `useCardSnap` tidak membiarkan header berhenti setengah mengecil
(dipaskan ke 0 atau D). Mode atur langsung memakai `--app-header-h` untuk zona gulir otomatis dan mematikan *scroll anchoring*
(`overflow-anchor: none`) — tanpa itu browser menggeser scroll mengikuti kartu yang diseret sampai kartu "meluncur" ke paling atas.

**Kartu lomba.** Dua baris di kiri + badge di kanan: `targetBadge(sec)` (`modules/insights/predict.ts`) — menit bulat → "sub-30" /
"sub-1:00", selain itu waktu lengkap ("27:30"); di bawahnya pace/km. Lomba santai: badge netral + "santai". Tanpa target: "—".

**Volume lari.** Ketiga tampilan bersusunan sama (keterangan satu baris, label kotak & tick sumbu tidak membungkus) sehingga tinggi kartu
tidak berubah saat ganti tab. Mingguan kini memakai angka besar km + "N% dari X km rencana program / rata-rata 4 minggu".

**Zona HR** (`features/home/ZonesCard.tsx`, kartu `zones` di tata letak Beranda — tata letak tersimpan lama mendapatkannya tepat
setelah Volume lari lewat `normalizeLayout`). `zoneStats(zctx, activities, today)` (`modules/physio`) menghitung untuk periode bergulir
7/30/365 hari + periode sama panjang sebelumnya: `zoneDistribution` menjumlah detik di Z1–Z5 dari `timeInZones` setiap lari yang
rekaman HR-nya ≥ 60% terisi (ditimbang durasi, bukan rata-rata per lari), `pct`, `easyPct` (Z1–2), `runs`/`totalRuns` (cakupan).
Rentang bpm dari `zoneRanges(zones)` (metode LTHR / HRR / % HR maks yang sama dengan halaman Fisiologi). Keyakinan (`zoneConfidence`):
rendah bila zona masih perkiraan (HR maks/LTHR tidak diisi) atau < 3 lari ber-HR; tinggi hanya bila zona andal, ≥ 8 lari & ≥ 70% lari
terekam HR. Selisih per zona (`zoneDelta`) hanya bila kedua periode ≥ 2 lari ber-HR. Tanpa zona → "—" + petunjuk mengisi HR maks; tanpa
rekaman di periode → "—" + petunjuk import GPX ber-HR. Garis 80% adalah patokan umum, bukan target wajib; tidak ada skor gabungan.

**Progres bulanan.** `loadHome` mengembalikan `runMonths` (bulan yang ada larinya, terbaru dulu, maks. 24) dan `monthReport(ym)`
(memo `buildMonthly`). `MonthCard` punya dropdown bulan (pilihan disimpan di `localStorage` `rt40-month-pick`; bila bulan tersimpan
tidak ada lagi → bulan lalu → bulan terbaru); bulan berjalan diberi keterangan.

**Prediksi waktu lomba** tetap dinamis: dihitung ulang setiap data dimuat dari lari 42 hari terakhir + segmen terbaik, dengan keyakinan.

Uji: `scripts/zones-test.mjs` (28 cek, data sintetis; screenshot header atas/ringkas/terang, kartu lomba, Zona HR mingguan/bulanan/terang,
progres bulan); unit di `physio.test.ts`, `predict.test.ts`, `compact9a.test.ts`, `layout.test.ts`.

## Rekaman per lari dari arsip Strava & FIT/TCX (Phase 10K)

- **Masalah**: impor ZIP Strava sebelumnya hanya membaca `activities.csv` (HR rata-rata/maks per lari), sehingga kartu Zona HR kosong walau arsip punya HR per detik.
- **Alur**: `parseActivityFile` (activities/repo.ts) membaca CSV → `ParseResult.files` (`strava:<id>` → kolom Filename) → `readZipTracks` mengambil entri `activities/*.fit|gpx|tcx(.gz)` via `readZipBytes`, `gunzip` (DecompressionStream) lalu `streamFromTrackFile` → `buildStream`. Entri yang tidak ada di ZIP dilewati diam-diam; file rusak masuk daftar issue.
- **Parser**: `streams/fit.ts` (header 12/14, definition message, dev field, compressed timestamp; record: waktu, posisi, altitude, HR, cadence, jarak; sport dari session/sport message — non-lari diabaikan), `streams/tcx.ts` (Trackpoint). Treadmill tanpa GPS memakai jarak dari file (`dist`). Koordinat hanya dipakai untuk menghitung jarak, tidak disimpan.
- **Impor ulang**: `haveStream` = dedupeKey lari yang sudah punya stream → dilewati; lari yang sudah ada mendapat stream baru tanpa duplikat. Progres `onProgress(done,total)` tampil di RunsPanel (`data-import-progress`).
- **File tunggal**: .fit/.tcx/.gpx (opsional .gz) → `parseTrackFile` dengan dedupeKey `track:<start>:<distM>`.
- **Zona HR**: `ZonePeriodStats.runsInPeriod`/`avgHrOnly` → pesan kosong menyebut berapa lari yang hanya punya HR rata-rata dan cara mengisinya.
- **Header**: chip lomba berikutnya dihapus (info lomba tetap di kartu Beranda). AppHeader kini juga mengukur ulang lewat MutationObserver — tinggi header saat memuat bisa sama dengan header besar sehingga ResizeObserver tidak terpicu dan jarak ringkas tetap 0.
- **Uji**: `scripts/make-track-fixtures.mjs` membuat fixture sintetis (FIT/GPX/TCX/ZIP), `scripts/tracks-test.mjs` (13 cek), unit test activities (10K).

## Edit jenis lari & status data di popup hari (Phase 10L)

- **Edit jenis**: `RunTypeRow` di `DaySheet.tsx` memakai `setRunType` (activities/repo) — Konfirmasi saran, Ubah (11 jenis), Kembalikan ke saran app. Disimpan di `Activity.runType`, jadi Detail lari, rekap, beban & tren ikut. `runTypes()` kini juga mengembalikan `suggestions` (saran app untuk tiap lari berekaman, termasuk yang sudah dikonfirmasi) → `calendar.typeHints`.
- **Pilihan pengguna vs HR**: `runReasons` (calendar/intensity) — bila jenis dikonfirmasi santai/sedang (`confirmedLight`: easy, recovery, long, lari-jalan, moderate, progresif; bukan "Lainnya"), alasan HR/HR rata-rata lari itu tidak dipakai untuk tanda keras. `hrNoteOf` mengembalikan alasan itu sebagai catatan (`calendar.hrNotes`) — "bisa karena panas, kurang tidur, atau batas zona belum tepat", bukan diagnosis. Tanda beban besar tetap.
- **Status data**: `activities/status.ts` — `streamChannels` (nama file + ada HR/cadence/elevasi), `dataStatus` (ringkasan: strava/zepp/file; rekaman: asal + format FIT/GPX/TCX), `dataStatusText`. Nama file asli tidak ditampilkan. `calendar.streamInfo` dihitung di `homeData`.
- **Klasifikasi**: `classifyRun` — bila cakupan HR ≥ 60% dan < separuh dorongan menaikkan HR ≥ `SURGE_HR_RISE` (6 bpm; HR puncak termasuk lag ±40 dtk vs rata-rata 60 dtk sebelumnya), dorongan tidak dihitung sebagai fartlek/interval (alasan ditulis). Tanpa rekaman HR, fartlek/interval keyakinannya turun satu tingkat.
- **Uji**: unit (intensity 10L, streams fartlek/interval dengan HR mengikuti usaha + HR datar + tanpa HR, status data), e2e `scripts/runtype-test.mjs` (19 cek).

## Geser hari, hapus lari, Volume & Latihan hari ini (Phase 10M)

- **Popup hari**: `DaySheet` menerima `onNavigate` (Dashboard → `setDay`). Komponen `Swipe` mendeteksi geser horizontal (≥ 60 px, |dx| > 1,5·|dy|) lewat **touch events** untuk sentuhan (pointer event sentuhan bisa dibatalkan browser) dan pointer events untuk mouse; `touch-pan-y` + `min-h-[40dvh]` supaya area geser tetap besar di hari kosong. Tombol ‹ › lewat `BottomSheet.titleAddon`. Transisi `.day-in-next/.day-in-prev` (index.css, mati bila prefers-reduced-motion).
- **Hapus lari**: `RunStats` → `deleteActivity` (lari + rekaman), konfirmasi inline yang menyebut bahwa lari masuk lagi bila file/ZIP yang sama diimpor ulang.
- **Volume mingguan**: `RecapMix` kini punya `typedRuns`/`totalRuns`; `easyPct` null bila km berjenis < `MIX_MIN_KNOWN` (50%) — berlaku juga untuk Rekap & headline. Kotak "Lari" menampilkan jumlah lari nyata; sesi program jadi keterangan ("jadwal 0/2 · 2 nanti"), karena pencocokan sesi hanya per tanggal. `Mini.sub` (null = baris kosong) menjaga tinggi kartu sama antar-tab.
- **Latihan hari ini**: kiri = sesi + "Durasi ±a–b menit" (`finishRange` atau `durationMin`), kanan = target pace besar; baris `effort` dihapus dari kartu (tetap di Jadwal).
- **Uji**: unit recap (ambang porsi santai), e2e `scripts/dayswipe-test.mjs` (19 cek, termasuk geser sentuhan via CDP).

## Kemampuan codec & pesan error video (Phase 10N)

- **Probe** (`modules/video/capabilities.ts`): `probeCodecCaps()` menguji `avc1.640028`, `hvc1.1.6.L120.90` (HEVC 8-bit), `hvc1.2.4.L120.90` (HEVC Main10) lewat `canPlayType`, `mediaCapabilities.decodingInfo` (1080p30) dan `VideoDecoder.isConfigSupported`. `decideCap` → `yes` bila salah satu API pasti mendukung, `no` bila menolak (kecuali canPlayType "probably" → `unknown`), selain itu `unknown`. Tidak ada klaim "bisa" tanpa jawaban positif dari browser.
- **Tampilan**: baris "Kemampuan HP ini" di layar pilih video (`VideoPicker`), baris "Kemampuan HP" di kartu metadata, dan banner `codecWarning` sebelum diputar bila file HEVC dan kemampuan untuk bit-depth-nya `no`.
- **Pesan error** (`describeMediaError(code, info, { copyError, caps })`): (1) bila salinan memori gagal dengan NotReadable/NotFound/Security → pesan "file tidak terbaca utuh" + langkah simpan ke penyimpanan & pilih dari Galeri/File Manager (ditambah saran H.264 bila HEVC juga tidak didukung); (2) HEVC + HP mendukung → sarankan coba lagi/pilih ulang; (3) HEVC tidak didukung/tidak pasti → saran kamera HP (Realme, Samsung, Xiaomi) & DJI ke H.264, HDR/10-bit mati. Detail teknis memuat `file: <codec> <bit>-bit · HP: <capsText>`.
- **Bukan konversi**: tidak ada transcode di browser (ffmpeg.wasm ±30 MB, lambat, dan lisensi HEVC abu-abu) — solusi yang disarankan merekam ulang dengan H.264.
- **Uji**: unit `loader.test.ts` (decideCap, prioritas pesan, codecWarning, capsText); e2e `scripts/studio-test.mjs` (22 cek, termasuk layar pilih & detail HEVC 10-bit).

## Ambang laktat Zepp vs analisa app (Phase 10O)

- **Setelan** (`PhysioSettings`, kunci `physio`): `zeppLt: { hr, paceSec | null, date | null } | null` dan `ltSource: 'zepp' | 'app'` (default `'zepp'`). Setelan lama tanpa field ini tetap valid (`validPhysio`) dan dilengkapi `EMPTY_PHYSIO`. Ikut backup JSON seperti setelan profil lain.
- **Satu pintu** `resolveZones`: `lthrApp` = `estimateLthr` seperti sebelumnya (manual/tes/otomatis/kasar), `lthrZepp` = `zeppLthr()` (keyakinan sedang — perkiraan jam). `usedSource` = Zepp bila diisi dan dipilih (atau bila app tidak punya angka), selain itu app. Zona Friel memakai LTHR terpilih hanya bila keyakinannya bukan rendah; `Zones.lthrFrom` mencatat asalnya dan `zoneMethodText` menulis "berbasis LTHR Zepp/analisa app (Friel)" di kartu Zona HR, detail lari & Profil fisiologis.
- **Perbandingan** `compareLt(zepp, lthrApp, vdot.thresholdPace)`: selisih HR (bpm) dan jarak pace Zepp ke rentang threshold pace VDOT (0 = di dalam rentang). `far` bila > `LT_FAR_HR` (8 bpm) atau > `LT_FAR_PACE` (15 dtk/km). Teks tidak menilai mana yang benar.
- **UI**: tabel 3 kolom di `PhysioPanel` (`data-lt-compare`) + pilihan sumber (radiogroup, langsung disimpan); isian Zepp + pilihan sumber di `PhysioSheet` (`data-zepp-lt-form`), validasi pace mm:ss 2:30–15:00, tanggal tidak di masa depan, HR di bawah HR maks.
- **Uji**: unit `physio.test.ts` (isian, setelan lama, pilihan sumber, keyakinan rendah, selisih); e2e `scripts/lt-test.mjs` (15 cek).

## "Hari ini" selalu terbaru & tombol muat ulang (Phase 10P)

- **Masalah**: 19 komponen menyimpan `localDate(Date.now())` di `useState` saat dipasang. PWA Android jarang benar-benar ditutup, jadi setelah lewat tengah malam `today` basi: lari baru (tanggal > today) tidak masuk total, Volume, Latihan hari ini, dsb. Pembaruan otomatis dari IndexedDB (`liveQuery`) sendiri sudah berjalan.
- **Solusi** (`src/lib/today.ts`): store kecil (`useSyncExternalStore`) dengan `useToday()`. Tanggal dicek ulang pada `visibilitychange` (terlihat), `focus`, `pageshow`, dan timer tepat setelah tengah malam (dipasang ulang tiap bangun karena timer bisa tertahan saat app tidur). Semua komponen yang dulu menyimpan tanggal sendiri kini memakai `useToday()`; perubahan tanggal mengubah deps `useLiveQuery` sehingga query dijalankan ulang.
- **Tombol ↻** (`RefreshButton` di `HomeTop`, sebelah tanggal header): `refreshAll()` mengecek tanggal dan menaikkan `epoch`. `useLiveQuery` memasukkan `epoch` ke deps, jadi semua query dimuat ulang walau data tidak berubah; jam muat ulang terakhir tampil di sebelahnya.
- **Uji**: unit `src/lib/today.test.ts`; e2e `scripts/today-test.mjs` (10 cek: tengah malam saat terbuka, kembali dari background, impor GPX setelah ganti hari terhitung di header & Volume, tombol ↻).

## Hasil lari hari ini di kartu Latihan hari ini (Phase 10Q)

- **Modul** `src/modules/plan/actual.ts`: `dayActual(activities, date)` mengumpulkan lari (run/trail/virtual) pada tanggal itu, urut jam mulai: total jarak & waktu, pace total (hanya dari lari yang punya jarak & waktu), HR rata-rata tertimbang waktu. Nilai yang tidak ada → `null` (UI "—"). `paceVsTarget` membandingkan pace dengan rentang target ± `PACE_TOL` (5 dtk/km) → `in`/`fast`/`slow`; `kmDiff` selisih jarak.
- **UI** `TodayCard` → `ActualBlock`: tabel Rencana vs Aktual (jarak, pace + label, durasi, HR + zona dari `zoneStats.zones` yang dioper Dashboard). Hari istirahat + lari → judul kartu "Lari hari ini", blok "di luar jadwal" tanpa kolom rencana, lalu latihan berikutnya. Beberapa lari → "N lari · total" + daftar per lari dengan tautan detail. Data dari `useLiveQuery` sehingga muncul langsung setelah impor (dan ikut `useToday` 10P).
- **Uji**: unit `actual.test.ts`; e2e `scripts/todayrun-test.mjs` (14 cek).

## Kartu Latihan hari ini ringkas + bullet bar (Phase 10R)

- **Format**: tabel 10Q diganti `ActualCompact` — kepala (tautan ke detail lari) berisi "sesi · km aktual", "Durasi · HR (· N lari)", pace aktual besar di kanan. Pra-lari tetap format lama.
- **Geometri** (`actual.ts`, murni & teruji): `distBar(km, plan)` → isi/garis rencana/persen; `paceBar(pace, [fast, slow])` → posisi pita target & titik (kiri = lebih cepat, padding ≥ 30 dtk) + selisih dtk ke tepi target; `paceDiffText`; `hrPos(hr, bounds)` → posisi pada 5 segmen zona yang sama lebar (interpolasi linear di dalam segmen).
- **Bar**: Jarak hanya bila rencana punya jarak; Pace tanpa target → tautan "isi acuan pace →" ke Jadwal (tidak ada tebakan); HR tidak digambar bila HR tidak ada. Label HR: `data-hr-labels="bpm"` bila salah satu lari punya stream HR per detik (`activityStreams.hr`), selain itu Z1–Z5. Status selalu "N bpm · Zx Label" tanpa keterangan tambahan.
- **Selesai**: badge teks diganti ikon ✓ di segitiga pojok kanan atas (`data-today-done`, `aria-label="Selesai"`) saat semua sesi hari ini selesai, atau hari istirahat yang ada larinya ("Lari di luar jadwal" + satu baris "Berikutnya …").
- **Uji**: unit geometri di `actual.test.ts`; e2e `scripts/todayrun-test.mjs` (17 cek).

## LTHR analisa app terkunci, badge hijau/merah, tab AI Consult (Phase 10S)

- **LTHR analisa app tidak bisa diketik**: kolom "LTHR manual / tes" dihapus dari `PhysioSheet`; diganti blok baca-saja `data-lthr-app` (nilai tes + tanggal, atau "Dihitung otomatis dari rekaman lari") dengan pemilih lari tes 30 menit dan "Kembali otomatis". `validatePhysioForm` hanya menyimpan `lthr` bila ada `lthrFrom`; `estimateLthr` mengabaikan `lthr` lama tanpa `lthrFrom` (sumber `'manual'` dihapus). Angka LT yang diisi sendiri hanya dari Zepp.
- **Badge pojok** `TodayCard` (`data-today-badge`): segitiga polos tanpa ikon — `done` (hijau) bila semua sesi hari ini selesai / hari istirahat yang ada larinya. Sejak 0.11.12 tidak ada tanda merah untuk sesi yang belum dijalani.
- **Format tetap sebelum lari**: sesi lari hari ini selalu dirender `ActualCompact`; tanpa lari (`data-today-actual="empty"`) nilai "—", bar jarak kosong dengan garis rencana, pita target pace tanpa titik, bar HR tanpa penanda — tinggi kartu sama sebelum & sesudah lari (diuji ±2 px). Rekomendasi durasi lama tidak tampil di kartu (ada di Jadwal).
- **Tab AI Consult** `src/features/coach/AiConsultTab.tsx`: strip vertikal tipis (`writing-mode: vertical-rl`) menempel tepi kanan tengah, hanya di Beranda, di-portal ke `<body>` agar `fixed` tidak ikut transform halaman. Catatan: padding Tailwind v4 logis — di mode vertikal `px` = panjang, `py` = tebal.
- **Uji**: unit physio (LTHR ketikan diabaikan); e2e `todayrun-test.mjs` (22 cek), `physio-test.mjs`, `dayswipe-test.mjs`, `day-detail-test.mjs` disesuaikan.

## Cadence di kartu + bagikan stiker PNG (Phase 10T)

- **Cadence** (`actual.ts`): `cadenceOf(streams)` — rata-rata berbobot waktu dari titik bergerak (dt ≤ 30 dtk) dan maks = puncak rata-rata wadah 10 detik (≥ 2 titik) agar lonjakan sensor tidak jadi maks; `cadPos` memetakan ke skala `CAD_SCALE` 140–200 spm (rentang tampilan, bukan target). Baris `data-bar="cad"` menggantikan `data-bar="pace"`: isi = avg, garis = max; tanpa kanal cadence "— spm". Tidak ada label bagus/buruk.
- **Badge hijau** → `ShareBadge`: tombol segitiga bergradien + `drop-shadow` (kesan timbul), `active:scale-90`; merah tetap datar & tidak bisa ditekan.
- **Stiker** `src/modules/share/sticker.ts` (murni + gambar Canvas 2D): `StickerStats` (jarak, waktu, pace, HR, cadence, elevasi, zona, split km penuh dari `analyzeStream`, lomba berikutnya), `statItems`/`availableKeys` (yang tak ada data tidak digambar), `templateAvailable` (Road to 40 butuh lomba, Zona HR butuh zona + HR, Split butuh rekaman), `stickerHeight`, `drawSticker` (latar transparan, lebar 1080), `splitHeights` (lebih cepat = lebih tinggi), `stickerFileName`.
- **UI** `src/features/share/ShareSheet.tsx`: pratinjau di latar kotak-kotak, pilih template/warna/statistik/judul sesi; Simpan PNG (unduhan `<a download>`), Bagikan (`navigator.share({ files })`, nonaktif bila `canShare` tidak ada). Tidak ada nama, data kesehatan, atau rute; tidak ada unggahan.
- **Uji**: unit `actual.test.ts` (cadence), `sticker.test.ts`; e2e `todayrun-test.mjs` (29 cek: cadence, tombol timbul, 5 template, kanvas transparan, tambah baris, unduhan PNG RGBA, menu bagikan menerima file).


## Tanggal lahir & kirim ke widget Android (Phase 10U)

**Profil tubuh** — `src/modules/profile/body.ts`, kunci setelan `profileBody` = `{ birthDate: 'YYYY-MM-DD', sex: 'L' | 'P' }`.
Diisi di Setelan › Profil (`BodyForm`), divalidasi `validateBody` (umur 10–100 tahun, jenis kelamin wajib bila tanggal diisi; kosong = hapus).
Ikut file cadangan (`profileBody`, dipulihkan hanya bila HP belum punya). Tidak pernah masuk konteks Tanya AI (dijaga tes unit: berkas konteks coach tidak boleh menyebut `BODY_KEY`/`profileBody`/`birthDate`/`ageOn`).

- `vo2Class(vo2, umur, jk)` — kategori VO2max (Sangat kurang … Unggul), norma Cooper Institute (via Heyward), kelompok umur 20–29 … 60+; `null` di bawah 20 tahun.
  Dipakai untuk VO2max **dari HR** (`estimateHrVo2`), dan hanya bila keyakinannya bukan rendah.
- `ageGrade5k(detik, umur, jk)` — age-grade 5 km = (standar terbuka ÷ faktor umur) ÷ waktu × 100, tabel Alan Jones Road Age Standards 2025 (CC0), umur 18–90 (di luar rentang dijepit).
  Waktu 5K setara dari VDOT lewat `timeAtVdot` (bisection, `src/modules/physio/physio.ts`). Kelas: < 60 Rekreasi, 60 Lokal, 70 Regional, 80 Nasional, 90 Kelas dunia.
  Alasan: norma VO2max tidak cocok untuk VDOT (VDOT = kemampuan lari efektif, bukan VO2max laboratorium), jadi VDOT dinilai lewat age-grade.

**Ringkasan widget** — `src/modules/widget/summary.ts` (murni) + `src/features/widget/load.ts` (baca Dexie).
`loadWidgetSummary(today)` merangkum: km 6 bulan (`buildMonthly`), HR rata-rata per sesi per bulan + zonanya (`zoneContext`/`zoneOf`), HR di pace easy (bulan ini vs lalu),
VDOT sekarang & akhir bulan lalu + kelas age-grade, threshold (pace `paceAt(vdot, 0.89)`, HR `lthrApp ?? lthr`), cadence bulan ini vs lalu, prediksi 5K + target lomba 5 km berikutnya,
VO2max dari HR + kategori, minggu ini Sen–Min (km per hari, hari keras dari `dayIntensities`, hari mendatang kosong) dan streak (minggu berturut-turut dengan ≥ 5 hari lari; minggu berjalan baru dihitung setelah tercapai).

`encodeWidget` → satu baris ≤ 500 karakter, `-` = tidak diketahui:

```
RAS1;t=2026-12-19;km=…6;hr=…6;z=3;vo=now,prev,kode;vd=now,prev,kelas,pct;lt=pace,prevPace,hr;cd=now,prev;he=now,prev,pace;p5=now,prev,target;w=7 hari (h = keras, 0 = istirahat, kosong = belum);st=2;tg=5
```

Kode kategori VO2max: `vp p f g e s`; kelas age-grade: `r l rg n w`. Tanpa GPS, nama, rute, umur/tanggal lahir, catatan, atau data kesehatan.

**Kirim** — kartu `WidgetCard` di Lari › Progres. `shareText` memakai `navigator.share({ text })` (menu Bagikan Android → widget "Progres Lari" di aplikasi Claude);
bila tidak ada / gagal → salin ke papan klip; batal → "Dibatalkan.". Widget tidak bisa membaca IndexedDB, jadi data hanya berpindah saat pengguna menekan tombol.

Tes: `body.test.ts`, `summary.test.ts`, e2e `scripts/widget10u-test.mjs`.

## Kirim ke widget setelah import & pengingat (Phase 10V)

Widget Android Claude bernama **"Progres Lari"** (dulu "Progres Bulanan"; isinya tetap: perbandingan bulan ini vs bulan lalu + minggu ini).
Source widget-nya ada di `widget-progres/` (runtime widget Claude, diabaikan eslint).

- **Tombol bersama** — `src/features/widget/SendToWidget.tsx`: `useWidgetLine()` menghitung ringkasan & baris RAS1 lebih dulu
  (menu Bagikan harus dibuka langsung dari tap, jadi tidak boleh menunggu IndexedDB setelah tombol ditekan), `SendToWidgetButton` membuka menu Bagikan.
  Hasil `shared` atau `copied` → setelan `widgetSent = { at }` (hanya di HP ini, tidak ikut cadangan).
- **Setelah import** — hasil import di Lari (`ImportResult`) menampilkan "Kirim ke widget" bila ada lari baru atau rekaman baru (`ImportWidgetSend`): satu tap.
- **Pengingat di Beranda** — `WidgetNudge`: `runsSinceSent(widgetSent, activities)` = lari ber-jarak dengan `importedAt` setelah pengiriman terakhir.
  Muncul hanya bila pengguna pernah mengirim ke widget, dan hilang sendiri setelah terkirim lagi (liveQuery membaca setelan & aktivitas).
- Tidak ada pengiriman otomatis: widget tidak bisa membaca data app, dan menu Bagikan hanya bisa dibuka dari tap pengguna. Tanpa server.

Tes: `sent.test.ts`, e2e `scripts/widget10v-test.mjs`.

## Rapikan navigasi & teks (Phase 11A — audit UX tahap A)

Tahap pertama dari audit UX halaman selain Beranda (3 tahap, satu PR per tahap).

- **Header tipis di luar Beranda.** `HomeHeader` punya mode `compact`: satu baris 60 px (avatar, sapaan, status offline, ikon kesiapan/insight/setelan). `AppHeader` memakai bentuk besar hanya di `#dashboard` (bukan `#dashboard/layout`). Logika mengecil saat scroll tetap sama; pada mode tipis jarak gulirnya ±0 sehingga header langsung menempel.
- **Penamaan "Analisa".** Semua teks memakai "analisa" (bukan "analisis"). Halaman tab Video berjudul "Analisa video" (11C: sub-menu diganti tombol "Analisa video baru").
- **Profil satu tombol Simpan.** Nama panggilan, tanggal lahir, dan jenis kelamin disimpan bersama. Bila tanggal lahir/jenis kelamin tidak valid, tidak ada yang disimpan.
- **Nama lari otomatis (tampilan saja).** `modules/activities/displayName.ts`: `isGenericRunName` mengenali nama yang hanya berisi tanggal, jam, nomor, dan kata umum ("Lari", "Morning Run", "Zepp"…). `runDisplayName` menggantinya di tampilan dengan "<jenis terkonfirmasi atau Lari> <pagi/siang/sore/malam> · <km> km". Nama di IndexedDB tidak diubah, dan nama yang ditulis sendiri tetap dipakai.
- **Menu ＋ = 5 aksi.** Import lari, Check-in pagi, Catat strength, Catat badminton, Analisa video. Jurnal dan Metronom dibuka dari tab Latihan; Kesehatan dan Tanya AI dari Setelan (11B: Kesehatan juga dari pintasan di Latihan).
- **Library strength terlipat.** Tombol "Lihat semua latihan & caranya" membuka daftar beserta kolom cari (nama atau otot).

## Susun ulang halaman (Phase 11B — audit UX tahap B)

- **Lari › Ringkasan tanpa dobel.** Isinya: banner "N lari menunggu konfirmasi jenis", Rekap latihan (minggu/bulan, bisa mundur), Lari terakhir, Sepatu. "Kondisi saat ini" (jadi "Kebiasaan lari"), "Ringkasan mingguan" (jadi "Ringkasan per minggu"), dan kartu prediksi lomba pindah ke Progres.
- **Lari › Progres = ringkasan + kartu terlipat** (`features/activities/ProgressView.tsx`).
  - Di atas ada 4 angka utama: VO2max (dari HR, atau VDOT bila HR belum cukup) dan pace ambang, keduanya dari `loadWidgetSummary` dengan selisih vs akhir bulan lalu; prediksi lomba Kejar PB berikutnya (`racePrediction`, 10K bila belum ada lomba); dan volume rata-rata 4 minggu beserta perubahannya.
  - Di bawahnya 11 bagian terlipat: bulanan, beban, fisiologis, prediksi, intensitas, tren efisiensi, tercepat, volume, kebiasaan, per minggu, dan widget (paling bawah). Kartu yang terlipat tidak dirender sama sekali, jadi halaman lebih ringan.
  - Bagian yang dibuka diingat di `localStorage` (`rt40-progress-open`). `#runs/progress/<bagian>` membuka bagian itu dan menggulir ke sana. Insight dan tombol "Detail" kini menaut ke bagiannya (beban, intensitas, bulanan, volume, prediksi, fisiologis).
  - Prediksi lomba hanya ada di Progres. Beranda tetap menampilkan ubin 4 jarak.
- **Detail lari.** Jenis lari yang sudah dikonfirmasi tampil satu baris: jenis, ✓, kecocokan dengan jadwal, dan tombol Ganti. Alasan, dorongan cepat, dan "Batalkan konfirmasi" ada di lipatan "Detail".
- **Setelan.**
  - Paling atas ada banner perhatian: data belum pernah dicadangkan atau terakhir dicadangkan > 14 hari lalu (hanya bila ada data lari), dan penyimpanan persisten tidak aktif. Tombolnya menggulir ke kartu cadangan.
  - Urutan selanjutnya: Profil → Kesehatan → Cadangan & penyimpanan → Tampilan → AI (model pose, Tanya AI) → Lanjutan (terlipat: status offline & model, diagnostik, batasan analisa) → Tentang.
- **Pintasan Kesehatan.** Latihan › Jadwal menampilkan satu baris: status checkup tahunan dan jumlah cedera aktif (warna peringatan bila checkup lewat atau ada cedera). Di halaman Kesehatan, tab Latihan yang aktif di navigasi bawah dan tombol kembali menuju Latihan.

## Alur yang lebih pendek (Phase 11C — audit UX tahap C)

- **Video satu halaman.** Tab Video = riwayat sesi dengan tombol besar "Analisa video baru" (`#analysis`, tombol "← Riwayat" untuk kembali). Bila model AI belum terpasang, ada baris "Pasang (±20 MB)" langsung di sini (`features/ai/AiInlineOffer.tsx`), tidak perlu ke Setelan. Filter muncul hanya bila sesi > 1; kartu teknik terbaru dan tren hanya bila ada sesi. Status offline lengkap ada di Setelan › Lanjutan. `VideoNav` dihapus.
- **Tips perekaman.** "Persiapan perekaman" di halaman Analisa video baru jadi satu lipatan, termasuk info kamera (DJI Osmo Action 5 Pro) yang dulu kartu terpisah.
- **Jurnal = rasa badan per lari.**
  - `PerformanceJournalEntry.activityId` (opsional) mengaitkan catatan dengan lari hasil import. Lembar "Catat rasa badan" memilih lari (60 hari terakhir, yang belum punya catatan; bawaan = lari hari ini). Bila lari dipilih, jarak/pace/HR diambil dari file dan kolom manual disembunyikan; `validateJournal` mengosongkan angka manual agar tidak dobel. Tanpa lari → kolom manual seperti dulu. Catatan lama tetap utuh.
  - Detail lari punya kartu "Rasa badan" (`features/journal/RunFeelCard.tsx`) yang menaut ke `#training/journal/run/<id>` (membuka catatan lari itu, atau mengubahnya bila sudah ada).
  - Beban latihan (`modules/load`) memakai RPE catatan yang terkait lari itu; catatan tanpa lari hanya dipakai bila hari itu ada tepat satu lari.
- **Program: wizard 3 langkah.** Latihan › Jadwal tanpa program menampilkan tombol "Buat program". Form baru dibagi Lomba → Hari latihan → Titik awal (penanda langkah bisa diketuk; Lanjut aktif bila langkah valid); pratinjau dan Simpan di langkah terakhir. "Susun ulang" program yang sudah ada tetap satu halaman.

## Dashboard Progres lari di Beranda (Phase 11D)

- **Kartu "Progres lari"** (`features/home/ProgressDashCard.tsx`, id tata letak `dash`). Datanya sama dengan baris RAS1 untuk widget (`loadWidgetSummary` lewat `useWidgetLine`): km bulan berjalan vs bulan lalu (persen) + batang km 6 bulan, lalu baris VO2max (+ kelas), VDOT (+ kelas age-grade), lactate threshold (pace & HR), HR rata-rata per sesi (+ zona), cadence, HR di pace easy, dan prediksi 5K (+ target). Baris tanpa data tidak tampil. Hijau = membaik, oranye = menurun (pace, HR, dan waktu: turun = membaik). Di bawahnya minggu ini Sen–Min (km per hari, cincin oranye = intensitas tinggi), target lari per minggu, dan streak. Tautan Detail ke Lari › Progres.
- **Tata letak.** `dash` tepat setelah `today` (Latihan hari ini) di urutan bawaan — tidak paling atas supaya layar pertama tetap ringkas; pengguna bisa memindahnya ke atas. "Progres bulanan" (`month`) tersembunyi bawaan, dan "Kembalikan ke bawaan" juga menyembunyikannya lagi. Tata letak tersimpan yang belum punya `dash` mendapat kartu itu setelah `today` dan `month` disembunyikan sekali (`SUPERSEDES` di `modules/layout/homeLayout.ts`); setelah disimpan, pilihan pengguna dipertahankan.
- **Label.** Kartu Kondisi lari di Beranda tanpa keterangan "(4 mg)/(8 mg)".
- **Tanpa zoom.** `index.html`: `maximum-scale=1, user-scalable=no`; `html { touch-action: manipulation }` mematikan zoom ketuk-dua-kali. (Android dengan setelan aksesibilitas "paksa zoom" tetap bisa zoom.) *(Diubah di 0.11.29: cubit-zoom dibuka lagi, lihat "Perbaikan audit 31 Des, nomor 12–15".)*
- **Pembaruan data.** Semua data Beranda berasal dari `useLiveQuery` (Dexie liveQuery), jadi otomatis dihitung ulang begitu tabel berubah, termasuk setelah import GPX, tanpa muat ulang. Tombol ↻ di header (10P) mengecek ulang tanggal dan menjalankan ulang semua query. Widget Android tetap perlu "Kirim ke widget".

## Keluarga — saling lihat progres umum (Phase 11E)

- **Tanpa login & tanpa server.** Tiap orang memakai aplikasi di HP-nya sendiri (data per perangkat). Untuk saling lihat, pengirim membuat tautan `<alamat app>#dashboard/family/RAF1<base64url>` lewat "Kirim progres saya" (menu Bagikan/WhatsApp, cadangan: salin). Penerima membuka tautan → kartu tersimpan di setelan `family` HP penerima. Di Android, Chrome dan aplikasi terpasang (WebAPK) memakai penyimpanan yang sama, jadi membuka tautan di Chrome juga masuk ke aplikasi.
- **Isi tautan** (`modules/family/family.ts`, `buildFamilyCard`): `[1, id, nama panggilan, tanggal kirim, km 6 bulan, km per hari Sen–Min, streak, target, VO2max sekarang/bulan lalu, prediksi 5K sekarang/bulan lalu, tanggal lari terakhir]` — diambil dari ringkasan widget (`loadWidgetSummary`). Tidak ada GPS, rute, HR/pace per lari, jurnal, cedera, kesehatan, umur, nama lengkap. `id` = 10 karakter acak per perangkat, hanya untuk mengenali kiriman ulang.
- **Validasi.** Tautan adalah masukan tak tepercaya: `decodeFamilyCard` menolak versi/panjang/karakter asing, nama yang tidak bersih (kontrol, `<>`, > 20 karakter), tanggal tidak valid, angka di luar batas wajar. Setelan tersimpan juga divalidasi ulang (`validFamily`).
- **Terima** (`receiveFamilyCard`): id sama → diperbarui (tanggal lebih lama diabaikan, isi sama = "sudah terbaru"); id beda tapi nama sama → dianggap orang yang sama (id berganti setelah data HP dihapus); id milik sendiri → "tautan sendiri"; sudah 2 anggota → "penuh" (maks 3 orang termasuk saya). Membuka tautan langsung menyimpan (membuka = niat), hasilnya ditampilkan.
- **Tampilan.** Kartu Beranda `family` (`features/family/FamilyCards.tsx`, bawaan setelah `dash`): baris Kamu (dihitung langsung) + tiap anggota: km bulan dari tanggal kirim (+ % vs bulan sebelumnya), lari minggu itu/target ("minggu lalu" bila kiriman dari minggu sebelumnya), streak, VO2max & 5K dengan panah hijau/oranye, "update … / Lari …". Kiriman > 14 hari dipudarkan. Halaman `#dashboard/family` (`FamilyPage.tsx`): hasil tautan masuk, daftar anggota + hapus (2 ketukan), ganti nama panggilan, kirim, penjelasan privasi. Setelah import lari, `ImportFamilySend` menawarkan "Kirim update ke keluarga" bila sudah pernah berbagi dan punya anggota.
- **Cadangan.** Setelan `family` tidak ikut file cadangan; cukup kirim ulang tautan.

## Kunci aplikasi — PIN & sidik jari (Phase 11F)

- **Bentuk.** Kunci layar lokal, bukan enkripsi data: mencegah orang lain yang memegang HP membuka aplikasi. Tanpa akun/server. Setelan `appLock` (`modules/lock/lock.ts`): `{ v, salt, hash, iterations, credId }` — PIN 6 angka tidak disimpan, hanya PBKDF2-SHA256 (garam acak 16 byte, 150 ribu iterasi); perbandingan hash tanpa berhenti di karakter pertama. PIN lemah (semua sama / berurutan) ditolak. Tidak ikut file cadangan; "Hapus semua data" ikut menghapusnya.
- **Sidik jari** (`features/lock/biometric.ts`): WebAuthn platform authenticator (`authenticatorAttachment: platform`, `userVerification: required`, rp = hostname). Karena tanpa server, tanda tangan tidak diverifikasi; yang dipakai: kredensial yang sama + bit UV di `authenticatorData`. Permintaan sidik jari berjalan terpisah dari papan PIN (bisa dibatalkan dengan `AbortController` saat PIN benar), jadi dialog sensor yang menggantung tidak mengunci pengguna.
- **Gerbang** (`features/lock/LockGate.tsx`, membungkus `<App/>` di `main.tsx`): saat dibuka, isi aplikasi belum dirender sampai PIN/sidik jari benar (tautan Keluarga baru diproses setelah terbuka). Ditinggal ≥ 1 menit di latar belakang (`visibilitychange`) atau "Kunci sekarang" → layar kunci menutup isi yang tetap terpasang dan dibuat `inert` (form/import tidak hilang). Kunci yang baru diaktifkan tidak langsung mengunci sesi yang sedang berjalan.
- **Salah PIN**: 5× → jeda 30 dtk, lalu berlipat sampai 15 mnt (`lockoutMs`), disimpan di localStorage `rt40-lock-fails` supaya tidak hilang saat muat ulang.
- **Lupa PIN**: tidak bisa dipulihkan; pilihan terakhir = ketik HAPUS → `clearAllData` → muat ulang (pulihkan dari file cadangan JSON).
- **Setelan** (`features/lock/AppLockCard.tsx`): aktifkan (buat + ulangi PIN), sidik jari aktif/mati (bila `isUserVerifyingPlatformAuthenticatorAvailable`), kunci sekarang, ganti PIN (perlu PIN lama), matikan (perlu PIN).
- **Sapaan & animasi (11G).** Layar kunci membaca nama di Setelan (`profileName`, lokal) → lingkaran inisial (`initialsOf`) + `greeting()` sama dengan Beranda, supaya jelas HP siapa. Muncul dengan `.lock-in` (fade 0,15 dtk); saat terbuka `LockGate` langsung mengaktifkan isi, layar kunci tetap dirender sebentar dengan `.lock-out` (fade + skala 1,04, 0,22 dtk, `pointer-events: none`, `data-lock-screen="leaving"`) lalu dilepas di `animationend` (cadangan timeout 500 ms). `prefers-reduced-motion` → durasi 1 ms.
- **Muat ulang dalam sesi (11H).** Status terbuka disimpan di sessionStorage `rt40-unlocked-at` (waktu terakhir aktif terbuka: saat dibuka, saat ke latar belakang, saat `pagehide` ketika masih tampil). Saat halaman dimuat ulang, gerbang langsung terbuka bila waktu itu < `AUTO_LOCK_MS` yang lalu (`stillUnlocked`) — tarik-untuk-refresh dan tombol Perbarui tidak minta PIN lagi. sessionStorage hilang saat aplikasi ditutup; ditinggal > 1 menit lalu dimuat ulang tetap minta PIN; "Kunci sekarang" dan kunci otomatis menghapusnya.

## Tombol Perbarui di iPhone (Phase 11H)

- `UpdatePrompt` (`modules/pwa`): di iOS Safari/PWA, `updateServiceWorker(true)` dari vite-plugin-pwa kadang tidak memuat ulang karena event `controllerchange`/"controlling" tidak datang, sehingga tombol terasa mati. Sekarang tombol langsung berubah jadi "Memperbarui…" (berputar, nonaktif), lalu bila 2 dtk kemudian halaman belum dimuat ulang: `registration.waiting.postMessage({ type: 'SKIP_WAITING' })` (didukung sw.js hasil workbox) dan `location.reload()` 0,7 dtk kemudian. Diuji di `scripts/ux11h-test.mjs` dengan `controllerchange` dimatikan (kode lama: 0 navigasi; kode baru: termuat ulang ke versi baru).

## Tanya AI: split per km & prediksi lengkap (Phase 11I)

- **Masalah.** Blok data Tanya AI hanya berisi ringkasan per lari, jadi AI menjawab "tidak ada split per km / HR per km" walau rekaman GPX lengkap. Prediksi hanya dikirim untuk lomba PB di rencana; prediksi 4 jarak Beranda tidak dikirim sama sekali.
- **Split.** `loadCoachContext` menjalankan `analyzeStream` untuk `SPLIT_RUNS` (5) lari ber-rekaman terbaru dan meneruskan `splits` ke `buildCoachContext`. Lari itu mendapat `split_per_km: [{km, jarak_m (hanya km terakhir yang tidak penuh), waktu, pace, hr_rata, cadence_spm, naik_m}]`. Lari tanpa rekaman tidak mendapat field ini (bukan array kosong). Rekaman yang gagal dianalisa dilewati.
- **Prediksi.** `lomba[].prediksi` kini diisi untuk semua lomba mendatang, termasuk tujuan santai. `prediksi_jarak` berisi hasil `raceTiles` (sama dengan Beranda): jarak, terkunci + syarat, waktu, rentang, confidence, apakah jarak lomba PB berikutnya, status target.
- **Prompt.** `SYSTEM_PROMPT` menyebut `split_per_km` dan `prediksi_jarak`, meminta AI memakai prediksi aplikasi apa adanya dan tidak menghitung sendiri.
- **Privasi.** Tetap tanpa koordinat GPS, nama aktivitas, atau catatan bebas. Daftar "yang dikirim" di Pengaturan ikut diperbarui.

## Zona waktu aplikasi (Phase 11J)

- **Masalah.** Tanggal lari (`Activity.date`) dan "hari ini" dihitung dari zona waktu yang dilaporkan browser. Di sebagian iPhone browser melaporkan UTC, jadi lari 06:03 WIB (23:03 UTC hari sebelumnya) tersimpan di tanggal kemarin. Kartu yang menjumlah per minggu tetap benar, tapi kartu Latihan hari ini mencari lari bertanggal hari ini sehingga kosong ("—").
- **`src/lib/tz.ts`.** Satu sumber zona: `TzPref` = `auto | wib | wita | wit | device` di localStorage `rt40-tz` (per HP, tidak ikut cadangan). `auto` memakai zona HP bila HP melaporkan zona Indonesia (Asia/Jakarta, Pontianak, Makassar, Jayapura), selain itu WIB. Zona Indonesia tanpa DST, jadi dihitung dengan offset tetap (+7/+8/+9). `device` = perilaku lama.
- **Pemakai.** `appDate`, `appHour`, `appTime`, `msToNextAppMidnight` dipakai oleh `localDate` (impor CSV/GPX/FIT/TCX), `localDay` + timer tengah malam (`lib/today`), `dayPart` (nama lari pagi/siang/…), `formatDate(epoch)`, tanggal jurnal/metronom/studio/riwayat sesi, nama file cadangan, dan jam di Beranda.
- **Data lama.** `realignActivityDates` menghitung ulang `date` dari `startTime` untuk semua lari; dipanggil saat app dibuka dan setiap kali setelan zona berganti (`onTzChange`). Olahraga lain (badminton) dari Strava hanya menyimpan tanggal, jadi tidak dihitung ulang.
- **UI.** Setelan › Zona waktu: 5 pilihan, zona yang dipakai + jam sekarang, zona yang dilaporkan HP, peringatan bila HP bukan zona Indonesia.
- **Tes.** Unit test lama yang memakai jam lokal perangkat dipasang ke zona HP (`_setOffsetForTest(null)`); `tz.test.ts` menguji zona tetap. `ux11j-test.mjs` memakai emulasi iPhone dengan zona UTC.

## Bar cadence, umur anak, pembanding progres (Phase 11K)

- **Bar cadence.** `CAD_SCALE` jadi 100–200 spm (dulu 140–200). Cadence lari santai/lari-jalan 130-an dulu jatuh di 0% sehingga bar tampak kosong dan penanda maks terlihat tidak sebanding. Label skala `CAD_TICKS` 120/140/160/180 berada di 20/40/60/80%, sejajar label batas zona di bar HR. Bar HR tidak diubah: penanda dihitung linear di dalam zonanya dan label batas zona ada di tiap sambungan.
- **Umur.** `validateBody` menerima 7–100 tahun (`MIN_AGE`). Tabel age-grade 5 km hanya dewasa, jadi kelas age-grade tidak dihitung di bawah 18 (`AG_MIN_AGE`); kategori VO2max sudah null di bawah 20.
- **Pembanding progres.** Nilai "sekarang" (VO2max, VDOT, threshold, HR di pace easy, prediksi 5K, cadence, HR per sesi) memang dihitung dari data s.d. hari ini, jadi berubah setiap ada lari baru. Nilai "akhir bulan lalu" dulu juga dihitung ulang setiap kali dengan parameter yang ikut bergeser karena lari bulan ini (HR maks terestimasi, pita pace easy, jenis lari). Sekarang `modules/widget/baseline.ts` menyimpannya di setting `progressBaseline` `{ym, sig, v}`. `baselineSig` = jumlah lari & rekaman s.d. akhir bulan lalu + hash (jam mulai, jarak, HR, jenis) + HR maks/istirahat/LTHR; bila sama, nilai tersimpan dipakai, bila beda (impor lari lama, hapus, ganti setelan) dihitung ulang. Penulisan dilakukan di luar liveQuery (`setTimeout`). Kartu menampilkan keterangan "Angka Des sampai hari ini · dibanding akhir Nov".
- **Kenapa tetap bulanan.** VO2max/VDOT/prediksi memakai jendela 6 minggu; perbandingan per minggu hampir selalu noise kecil yang membuat ▲▼ bolak-balik. Km per minggu sudah ada di bagian "Minggu ini".

## VDOT & prediksi dari usaha terbaik (Phase 11L)

- **Masalah.** `estimateVdot` dan `predict` memilih dasar dari kelompok usaha berurutan: keras → sedang → santai. Selama ada satu lari "keras" dalam 6 minggu (jenis tempo/interval/lomba, atau HR rata-rata ≥ 88% HR maks), lari itu yang dipakai walau jauh lebih lambat dari lari lain. Lari lambat yang HR-nya tinggi karena panas bisa membuat VDOT dan prediksi turun mendadak.
- **Perbaikan.** Dasar = usaha terbaik dari semua tingkat (VDOT tertinggi / waktu setara tercepat). Usaha yang tidak maksimal tetap membuktikan kemampuan minimal setinggi itu. Seri: utamakan tingkat yang lebih keras, lalu yang terbaru. Keyakinan dan rentang tetap mengikuti tingkat usaha lari yang terpilih (lari santai → keyakinan rendah, rentang condong ke atas/cepat).
- **Yang tetap.** Jendela 6 minggu: lari terbaik yang keluar dari jendela tetap membuat VDOT turun ke lari terbaik berikutnya. VO2max dari HR (`estimateHrVo2`) tidak berubah.

## Dasar zona HR: analisa app + isian jam (Phase 11M)

- **Modul.** `modules/physio/baseHr.ts`:
  - `estimateMaxHr`: HR maks per lari dalam 365 hari. Angka teratas dilewati bila > `MAXHR_SPIKE_BPM` (8) di atas angka berikutnya (lonjakan sensor).
  - `estimateRestHr`: median RHR check-in 14 hari; 30 hari bila kurang dari 3 data. Rekaman lari tidak bisa memberi HR istirahat.
  - `hrReserve`: cadangan = maks − istirahat, null bila selisih < 40.
  - `checkManualZones`: validasi batas Z2–Z5 manual (semua atau kosong, 60–230, naik, di bawah HR maks).
- **Urutan pakai.** Isian manual selalu menang (HR maks, HR istirahat, LTHR jam, zona manual). `resolveZones(..., checkins)` mengembalikan `maxApp`, `restHr` (`manual` | `checkin`), `restApp`, `zones` (bisa `method: 'manual'`) dan `zonesAuto` (hitungan app tanpa isian zona, untuk pembanding).
- **Pemanggil.** Panel fisiologi, Beranda, ringkasan mingguan, konteks Tanya AI, dan widget memberi check-in 30 hari (`rhrCheckins`), jadi zona Karvonen dan VO2max dari HR memakai HR istirahat yang sama di semua kartu.
- **Pembanding bulan lalu (11K).** Tetap ditandai dari setelan manual saja, sehingga perubahan median RHR harian tidak membuat pembanding dihitung ulang.

## Lebih mudah dibaca (Phase 11N)

- **Header.** `modules/plan/next.ts` `nextUp(workouts, matches, today)`: sesi hari ini yang belum selesai (lari dulu, strength sesudahnya), atau sesi terdekat berikutnya. Sesi yang disesuaikan jadi istirahat dilewati; penyesuaian lain memakai `adjustedLabel`. Label hari: Hari ini / Besok / nama hari (< 7 hari) / tanggal. Tanpa program aktif, header tetap menampilkan total lari.
- **Kesimpulan kartu Progres.** `modules/widget/verdict.ts` (patokan umum, kasar):
  - VDOT tanpa profil: Pemula < 30, Rekreasi < 40, Terlatih < 50, Kompetitif < 60, Elite. Dengan profil 18+: age-grade seperti sebelumnya.
  - Lactate threshold: LTHR / HR maks (< 85% bisa dinaikkan, < 90% terlatih, sisanya sangat terlatih). Tanpa HR ambang: "≈ pace lomba ±1 jam".
  - Cadence: < 160 rendah, < 170 cukup, ≤ 180 baik, > 180 tinggi.
  - HR di pace easy: zona HR-nya; Z1–Z2 "pas", Z3 ke atas "pace easy kecepatan" (oranye).
  - Prediksi 5K: vs target lomba 5K, atau pace setara per km.
  - `WidgetSummary` mendapat `maxHr` dan `easyZone` (opsional).
- **Volume mingguan.** "Lari N" = semua lari; teks bawah "program selesai/terjadwal · +N tambahan" (lari di hari tanpa sesi). Porsi santai dihitung dari km (easy/long/recovery/run-walk dibagi km yang jenisnya diketahui), patokan 75–80%.

## Grafik per angka di kartu Progres (Phase 11O)

- **Modul murni.** `modules/widget/trend.ts`:
  - `trendPeriods(grain, today)`: 12 minggu (mulai Senin) atau 12 bulan; periode berjalan berakhir hari ini.
  - `confFromN`: keyakinan dari jumlah lari.
  - `trendSummary`: titik berisi pertama vs terakhir dan arah baiknya (`TREND_BETTER`).
- **Pemuat.** `features/widget/trend.ts` `loadTrend(metric, grain, today)`:
  - VO2max, VDOT, LT, prediksi 5K: `estimateHrVo2`, `estimateVdot`, `paceAt` dan `predict` dengan `asOf` = akhir tiap periode, sama dengan kartu.
  - HR rata-rata dan cadence: dari lari dalam periode itu.
  - HR di pace easy: median lari `comparable` dengan pace band laporan bulanan (pace band yang sama dengan kartu).
  - Dihitung hanya saat panel dibuka.
- **Tampilan.** `features/home/MetricTrendSheet.tsx`:
  - grafik SVG; sumbu dibalik untuk pace dan waktu (atas = lebih cepat)
  - titik kosong = keyakinan rendah; celah = tanpa data
  - garis atau pita patokan, dan tabel per periode

## Asesmen coach & program berbasis tujuan (Phase 12B)

- **Model**: `TrainingPlan.goal?: PlanGoal` (opsional — program lama tanpa `goal` tetap berjalan seperti sebelumnya). `PlanWorkout` mendapat `hrBpm?` (panduan HR) dan `strengthPlace?` ('home' | 'gym'). Tidak ada perubahan skema Dexie (kolom tidak diindeks).
- **Generator** (`modules/plan/generate.ts`): `planRaces()` membuat satu "uji akhir" sintetis untuk tujuan non-lomba (pace → uji waktu PB dengan taper; hr/base → tes aerobik tanpa taper) — tidak disimpan di `plan.races`. Tujuan hr/base: maks 1 sesi berat/minggu (tempo). `goal.masters` → jarak antar sesi berat ≥ 3 hari (`pickQualityDays(..., gap)`) dan minggu ringan tiap 3 minggu (diatur di form). `goal.conservative` → 3 minggu awal tanpa sesi berat/strides, easy run-walk, kenaikan volume murni ±10%. `applyGoal()` sesudah jadwal dasar: tes minggu 1, checkpoint tiap minggu ke-4 (fase dasar/bangun/puncak, bukan minggu terakhir), judul uji akhir, batas waktu luang (easy/long/strides), rentang HR (easy = Z2, tempo = Z3–awal Z4, interval = Z4–Z5), tempat & template strength.
- **Coach** (`modules/plan/coach.ts`): `coachReview()` murni — catatan `ok/info/warn` dengan tombol "pakai saran" (patch tujuan atau jumlah hari lari). Realistis: VDOT dibutuhkan (`vdotForPace`) vs sekarang vs perkiraan (`expectedGain`: pemula 1,5 / cukup 1 / rutin 0,6 per 4 minggu, 40+ ×0,8, maks 6). Saran hari lari `suggestRunDays()`; loncatan ≥ +2 dari riwayat diberi peringatan.
- **Data asesmen** (`features/plan/coachFacts.ts`): dibaca sekali saat form dibuka — VDOT (`estimateVdot`), zona (`loadPhysioBase`), kadens 4 minggu, cedera aktif, PAR-Q terakhir, umur dari profil tubuh. Semua di HP; tidak dikirim.
- **Strength**: `templatesForEquipment()` memilih rotasi dari alat; `templateForPlace()` menukar ke versi setara (`barbell` ↔ `barbell-home-db` / `barbell-home-bw`; template berbeban → `beginner-bw` bila tanpa beban). Dosis progresif `strengthDose()`.
- **Arsip**: `createPlan(..., 'archive' | 'delete')` — arsip mengubah status program aktif lama menjadi `archived` (+`archivedAt`), jadwal & status tetap; `listArchivedPlans()` untuk kartu Arsip program.
- Uji: `src/modules/plan/goal.test.ts`, `scripts/ux12b-test.mjs`.

## Ubah jadwal per sesi (Phase 12A)

- **Model**: `PlanWorkout.edit?: WorkoutEdit` = `{ original: WorkoutSnapshot, reason: 'manual' | 'moved' | 'busy' | 'sick' | 'holiday', rest, at }`. Rencana awal disalin sekali (edit berikutnya tidak menimpa `original`), jadi `restoreOriginal()` selalu kembali ke jadwal hasil generator. Istirahat = `edit.rest` (jarak kosong, `effectiveStatus` → 'adjusted', bukan sesi kunci) — tidak menambah jenis `PlanWorkoutKind` baru.
- **Logika** (`modules/plan/edit.ts`, murni): `buildEdit()` (pace/deskripsi/HR otomatis dari `editContext()` — pace acuan program, kelas jarak lomba/tujuan berikutnya, mode HR 12B), `moveTo()`, `weekWarnings()` (volume vs rencana awal > +10%, dua sesi berat di hari berurutan), `suggestMoveDay()` (hari ≥ hari ini tanpa lari lain, tidak bersebelahan sesi berat, bukan sehari sebelum lomba), `missedMoveDay()`, `applyWeekMode()` / `undoWeekMode()` / `activeWeekMode()`, `sessionNote()`.
- **Mode minggu**: sibuk = easy −40%, sesi berat tinggal 1 (lainnya easy pendek), long −30%, strength maks 1; sakit = sisa minggu istirahat; liburan = sesi berat jadi easy, long −20%, strength core ringan. Hanya sesi ≥ hari ini yang belum selesai.
- **Konsumen** yang membaca istirahat-hasil-edit: `effectiveStatus`, `weekSummaries` (sesi kunci), `nextUp`, rekap mingguan (`streams/recap`), ringkasan minggu (`insights/weekly`), saran pemulihan setelah lomba (sesi yang sudah diedit tidak disarankan lagi), konteks Tanya AI (`diubah`).
- **UI**: `features/plan/WorkoutEditSheet.tsx` (pratinjau hasil + peringatan sebelum disimpan, tawaran pindah dari coach), `DayCard` di `PlanView` (Ubah, Pindah ke <hari> untuk sesi terlewat, Catatan coach, badge `EditedBadge`), pilihan mode minggu di minggu berjalan.
- Uji: `src/modules/plan/edit.test.ts`, `scripts/ux12a-test.mjs`.

## Progres program, disiplin & strength terpandu (Phase 12C)

- `modules/plan/discipline.ts` — skor disiplin mingguan 0–100: 50% sesi selesai (sesi kunci bobot 2×), 25% sesuai resep (easy/long terlalu cepat > 15 dtk/km atau jarak < 70% → setengah), 15% tepat hari (`edit.reason === 'moved'` → setengah), 10% strength + check-in (±3 hari/minggu). Disesuaikan lewat check-in = selesai; sesi yang diubah jadi istirahat (12A: sakit/sibuk/liburan/manual) dan lomba tidak dinilai. Lari tambahan netral; volume > 110% → `overVolume`. Minggu berjalan hanya menilai sesi sampai kemarin + yang sudah selesai. `disciplineSummary` → minggu ini, minggu lalu, tren 4 minggu, total program (rata-rata tertimbang jumlah sesi). Label ≥85 / 70–84 / 50–69 / <50.
- `modules/plan/progress.ts` — `programProgress`: minggu X/N, fase, sesi selesai, km per minggu, kalimat metrik tujuan (VDOT sekarang vs dibutuhkan), vonis on track / jaga konsistensi / perlu penyesuaian (skor < 60 dua minggu atau check-in sangat lelah). Tawaran coach adaptif (`offerInput`) untuk tujuan non-lomba: perpanjang 2 minggu atau turunkan target pace ±2% → `rebuildPlan`.
- `modules/plan/quick.ts` — 6 program cepat; `quickProgram(id, today, facts)` mengisi tujuan + setelan dari riwayat, membuka wizard langsung di langkah Cek coach (bisa diubah). Tanpa VDOT: patokan aman + uji 5 km minggu 1; aerobik tanpa zona HR: konsisten + tes LTHR.
- `GoalKind` + `'vo2'`: uji akhir 5 km (PB), tiap minggu berat berisi Interval (`vo2Types`); coach memperingatkan bila volume < 15 km/minggu.
- `modules/strength/summary.ts` — ringkasan sesi (menit, gerakan, total set, rentang repetisi/detik), menit per gerakan, `withPlanSets` (jumlah set mengikuti catatan dosis program minggu ini). `poses.ts` — figur garis tampak samping, 1–2 posisi kunci per pola (squat, lunge, hinge, RDL, bridge, calf, plank, shoulder tap, push-up, row, press, dead bug); `ExercisePose` menganimasikan bolak-balik dengan SVG `<animate>` (tanpa gambar internet, warna tema; reduce-motion → urutan statis).
- Strength: +11 latihan (badan atas dorong/tarik, hollow hold, shoulder tap) dan +7 template (badan atas rumah/gym, core lanjutan, full body rumah/gym). Opsi "Tambah badan atas" di wizard menyisipkan full body ke rotasi (`templatesForEquipment(eq, true)`); Rumah/Gym menukar pasangan template.
- UI: `ProgramProgress` (paket minggu lomba ≤ 7 hari, review Senin, progres, skor disiplin) di atas halaman Program; `StrengthSessionSheet` dari kartu Hari ini & jadwal; baris program di kartu Hari ini (Beranda). Race: kelonggaran suhu (`HEAT_PCT` 0/1,5/3/5%) disimpan per lomba (`racePlans[id].heat`, opsional — cadangan lama tetap valid).
- `features/plan/programStatus.ts` dipakai Jadwal, Beranda, dan Tanya AI (`program` di konteks: tujuan, minggu, fase, % sesi selesai, status, skor disiplin).

## Rapikan sisa 12C (Phase 12C+)

- **Batalkan mode minggu**: `WorkoutEdit.prev?: PlanWorkout` — `applyWeekMode()` menyimpan keadaan sesi sebelum mode bila sesi itu sudah diedit/dipindah; `undoWeekMode()` mengembalikan `prev` (bila ada) alih-alih `restoreOriginal()`, jadi "Pindah ke" sebelumnya tetap. Field opsional — cadangan lama tetap valid.
- **Ilustrasi**: `poses.ts` memetakan semua 33 latihan (+14 pose: stepup, bandwalk, tibialis, rocker, birddog, sideplank, pallof, copenhagen, bench, dip, facepull, fly, yraise, hollow). Pose boleh punya `props` (persegi statis: kotak, bangku, kursi, dinding) yang digambar `ExercisePose` di atas garis lantai. Uji memastikan tiap latihan punya pose dan alat ada di dalam kanvas.
- **Bundle**: `vite.config.ts` → `rolldownOptions.output.codeSplitting.groups` memisah `react` (react, react-dom, scheduler; ±218 kB) dan `dexie` (±98 kB). Chunk utama ±280 kB (sebelumnya ±826 kB); pustaka jarang berubah sehingga tetap ter-cache setelah update. Peringatan ukuran chunk build hilang.
- Uji: `src/modules/plan/edit.test.ts`, `src/modules/strength/summary.test.ts`, `scripts/ux12c-test.mjs`.

### Gerakan dinding & paha depan (12C+, v0.10.42)

- `exercises.ts`: `wall-sit` (detik), `single-leg-wall-sit` (detik, per sisi), `sissy-squat` (rep) — semua tanpa alat, grup `hip-leg`. `bent-knee-calf-raise` bernama "Soleus raise (calf raise lutut ditekuk)"; id tetap sehingga riwayat lama aman.
- `poses.ts`: pose `soleus`, `wallsit`, `wallsit1` (dinding sebagai prop), `sissy`.
- `templates.ts`: `quad-knee` "Paha depan & lutut (dinding)" — tidak masuk rotasi otomatis (`templatesForEquipment` tidak berubah); bisa dipilih di tab Strength.

### Alasan lewati sesi (12C+, v0.10.43)

- `PlanWorkout.skip?: WorkoutSkip` = `{ reason: SkipReason, note?, at }`; `SkipReason` = sick | injury | family | work | travel | weather | tired | other. Opsional — data & cadangan lama tanpa alasan tetap valid; `validPlanWorkout` memeriksa isinya bila ada.
- `modules/plan/skip.ts`: `SKIP_REASONS`, `SKIP_LABEL`, `canSubmitSkip` (alasan wajib, "other" wajib keterangan ≥ 3 huruf), `buildSkip` (keterangan dirapikan, maks 120), `skipText`, `healthSkip`.
- `repo.ts`: `skipWorkout()` menyimpan status + alasan; `setWorkoutStatus()` menghapus alasan saat status berubah.
- Disiplin: sesi dilewati karena sakit/cedera tidak dinilai (seperti mode minggu sakit); alasan lain tetap dihitung tidak selesai.
- Tanya AI: `dilewati` = label alasan saja (keterangan bebas tidak dikirim).
- UI: `features/plan/SkipSheet.tsx` (tombol simpan mati sampai alasan valid), badge di `PlanView` & `TodayCard`.

### Kartu Minggu lalu ringkas (12C+, v0.10.44)

- `IntensityMix.zonePct` (Z1–Z5, % waktu) dihitung di `intensityMix()` bersama rendah/sedang/tinggi.
- `WeeklyBody` mode `compact` (kartu Beranda): hanya kotak angka, bar zona, catatan, fokus. Mode penuh (Lari › Ringkasan) tetap memuat terjauh, beban, pemulihan.
- `ZoneMixBar`: 5 segmen warna `ZONE_COLORS` (bersama dengan bar HR kartu lari hari ini, `features/physio/zoneColors.ts`); kecerahan segmen sebanding porsi waktunya, label "Zn x%".

### Jadwal lomba (12C+, v0.10.45)

- `modules/race/calendar.ts`: `CalendarRace` disimpan di settings `raceCalendar` (maks 50), `validCalendar`, `parseCalendarForm`, `upsertRace`/`removeRace`, `splitCalendar`, `nextRace(planRaces, calendar, today)` (terdekat dari keduanya; tanggal sama & jarak ±0,5 km dianggap satu, data program diutamakan, jam/lokasi diambil dari jadwal), `raceReminder`.
- Tidak mengubah program latihan; untuk jadwal latihan menuju lomba tetap lewat program (Tujuan: Lomba).
- Beranda: `HomeRace` + `source`, `startTime`, `location`, `registered`, `reminder`; lomba dari jadwal → tautan ke `#training/plan/races`.
- UI: `features/race/RaceCalendar.tsx` (`RaceCalendarShortcut` di Latihan › Jadwal, `RaceCalendarView` + lembar isian). Aksi cepat "Jadwal lomba" di menu ＋.
- Cadangan: `data.raceCalendar` (gabung per id, yang ada di perangkat tidak ditimpa).
- Uji: `src/modules/race/calendar.test.ts`, `scripts/racecal-test.mjs`.

### Menu ＋ ringkas (12C+, v0.10.46)

- `app/BottomNav.tsx` `ACTIONS`: 5 aksi (Import lari, Check-in pagi, Jadwal latihan, Jadwal lomba, Catat strength). "Catat badminton" dan "Analisa video" keluar dari menu.
- Catat badminton manual: tautan `[data-cal-add-badminton]` di legenda kalender Beranda (`HomeTop.tsx`) → `#dashboard/badminton` (sheet `BadmintonSheet` yang sama). Analisa video: tab Video › "Analisa video baru".

### Target vs real (12C+, v0.10.47)

- `modules/plan/targetVs.ts`: `workoutTarget(w, zoneBounds)` → pita pace [cepat, lambat] & HR [bawah, atas]; HR dari `hrBpm` program, selain itu `zoneHrBand` (easy/long/strides = Z2, tempo = Z3–Z4, interval = Z4–Z5, checkpoint/tes/lomba = tanpa HR). `pickPlanned` memilih sesi lari di tanggal itu dengan jarak terdekat. `compareSplits` menilai split ≥ 500 m terhadap pita (toleransi pace ±5 dtk/km, HR ±2 bpm). `weeklyTargetVs` merata-rata lari di hari sesi easy/long yang sudah lewat per minggu (HR tertimbang waktu, pace = waktu/jarak; sesi dilewati/istirahat tidak dihitung); `weeklyHrNote`.
- UI: `features/activities/TargetVsCard.tsx` (detail lari, setelah "Rencana hari itu"; recharts `ReferenceArea` untuk pita) dan `TargetTrendCard.tsx` (bagian Progres `target`, `Area` rentang + `Line`). Zona dari `loadPhysioBase`.
- Uji: `targetVs.test.ts`, `scripts/targetvs-test.mjs`.

### Gabung lari (12C+, v0.10.48)

- `modules/activities/merge.ts`: `checkMerge` (≥ 2 lari, hari sama, belum gabungan, tidak tumpang-tindih > 1 mnt, jeda ≤ 3 jam, rekaman ada di semua atau tidak sama sekali; `longGap` bila jeda > 1 jam), `mergeOffer`, `mergePreview`, `hardestType`, `buildMerged` (pure), `partStream`, `mergeRuns`, `unmergeRun`.
- Lari gabungan memakai id lari pertama. `Activity.merged = { parts: [{ activity, stream: { from, to, firstMoving, fileName, startTime, importedAt, quality, ele, hr, cad }, journalIds? }], gapsSec, mergedAt }` menyimpan lari asli (jenis pilihan per bagian ikut dikonfirmasi). Rekaman disambung: t & d bersambung (dibulatkan 0,1 seperti `streams/build`), titik pertama bagian berikutnya `moving: false` → jeda bukan waktu bergerak; `ActivityStream.breaks` = jarak awal bagian ≥ 2, `analyzeStream` tidak menghitung segmen tercepat melewatinya. Pisah = potongan [from, to) dikembalikan persis. Catatan rasa (jurnal) bagian lain dipindah ke lari gabungan dan dikembalikan saat dipisah.
- Import & pulihkan cadangan: kunci (`dedupeKey`) dan jam/jarak lari asli tetap dikenali (`saveActivities`, `restoreBackup`); rekaman baru tidak ditautkan ke lari gabungan. `validActivity`/`validStream` memeriksa `merged` & `breaks`.
- UI: `features/activities/MergeRuns.tsx` — `MergeOffer` di popup hari (`DaySheet`, pilih jenis per bagian, ringkasan, tanda vs jadwal) dan `MergedParts` di detail lari ("Pisahkan lagi"). `runDisplayName` merangkai jenis bagian ("Tempo + Interval pagi · 10 km").
- Uji: `merge.test.ts`, `scripts/merge-test.mjs`.

### Zona HR ringkas (12C+, v0.10.49)

- `features/home/ZonesCard.tsx`: selisih poin per zona (`zoneDelta`, `[data-zone-delta]`) tidak lagi ditampilkan. Satu perbandingan di baris Mudah: `easyPrevPct(p)` (`modules/physio`) = porsi Z1–2 periode sebelumnya, hanya bila kedua periode punya ≥ 2 lari berekaman HR; `[data-zones-easy-prev]`.

### Animasi form lari (12C+, v0.10.50)

- `modules/runform/runForm.ts`: `RUN_FORM_MODELS` (5 model: pace, cadence, waktu napak, pantulan, angkat tumit, condong, ayunan & sudut siku, lebar napak, poin form). `poseAt(model, φ, faults)` menghitung pose 3D (x maju, y naik, z ke kanan pelari) per fase siklus φ (kaki kiri mendarat di 0, kanan di 0,5): pinggul naik-turun (terendah di tengah napak), pergelangan kaki napak bergerak mundur seirama tanah (tidak meluncur), lintasan ayun Catmull-Rom (tumit naik ke belakang → lutut ke depan → mendarat), lutut dari IK dua ruas, sudut telapak per fase, pinggul miring, lengan berlawanan dengan kaki. `derive` (kecepatan, panjang langkah, fraksi napak, tinggi pinggul dari jangkauan kaki saat mendarat). Mode salah: overstriding (mendarat jauh di depan, kaki lurus, tumit dulu), crossover, pinggul turun 8°, lutut masuk, tangan menyilang.
- UI `features/runform/RunFormPanel.tsx` (tab Latihan › Form, `#training/form`): proyeksi tampak belakang (z, y) & samping (x, y) dari pose yang sama → sinkron; sisi kiri volt. `requestAnimationFrame`, 1 siklus = 120/cadence dtk ÷ kecepatan (1 / 0,5 / 0,25); reduced motion = mulai dijeda. Model tersimpan di `localStorage` (`rt40-runform-model`). `Tabs` mendapat opsi `dense` (ikon disembunyikan di layar HP, dipakai Latihan dengan 5 tab).
- Uji: `runForm.test.ts`, `scripts/runform-test.mjs`.

### Program pencegahan (12C+, v0.10.51)

- `modules/strength/templates.ts`: `PREVENTION_TEMPLATES` (4 template dengan `prevent: PainArea[]`), terpisah dari `TEMPLATES` sehingga tidak masuk `templatesForEquipment`/rotasi jadwal; `templateById` mencari keduanya. `preventionFor(area)` → template yang menyasar area, paling spesifik dulu (`other`/`lower-back` = kosong).
- 10 latihan baru di `exercises.ts` + 8 pola ilustrasi di `poses.ts` (eversi/inversi berbagi `seatedband`, short foot/tarik handuk berbagi `seatedfoot`).
- UI: kartu "Program pencegahan" di `StrengthPanel` (`TemplateButton` dipakai bersama); rute `#training/strength/prevent/<id>` menyorot & menggulir ke program. `InjuryPanel` › detail cedera: `PreventionLinks` (catatan berbeda untuk cedera aktif vs pulih).
- Uji: `summary.test.ts` (program pencegahan), `scripts/prevent-test.mjs`.

### Saran pencegahan dari check-in (12C+, v0.10.52)

- `modules/health/prevention.ts`: `preventionHint({checkins, injuries, suggestions, strength, today})` — per area (sisi digabung; sisi ditulis bila selalu sama) hitung hari check-in dengan nyeri > 0 dalam `PREVENT_WINDOW` = 28 hari. Lolos bila ≥ `PREVENT_MIN_DAYS` = 4 dan: area tidak di `painFlags` (akut), tidak ada cedera aktif, tidak ada ajakan catat cedera, ada program `preventionFor(area)` yang belum diselesaikan dalam 14 hari. Ambil yang paling sering. `preventionInsight` → insight `prevent-<area>` (info, keyakinan sedang) ke `#training/strength/prevent/<id>`.
- `homeData`: check-in dimuat 28 hari untuk aturan ini; bagian lain tetap memakai 14 hari (difilter).
- Uji: `prevention.test.ts`, `scripts/prevent-hint-test.mjs`.

### Program pencegahan di jadwal (12C+, v0.10.53)

- `PlanSettings.preventTemplate?: string | null` (opsional; program lama tanpa kolom = tidak ada). Validasi cadangan menerima undefined/null/string.
- `generate.ts`: `blockedDays(f, runs, allowBeforeQuality)` dipisah dari `strengthDays` (aturan sama). `preventionDay(f, runs, strengthDays)` → 1 hari per minggu non-taper/lomba: hari libur atau easy/strides yang tidak terlarang & bukan hari strength, utamakan jarak ≥ 2 hari dari strength, hari libur dulu; tahap kedua mengizinkan sehari sebelum interval/tempo. Workout `kind: 'strength'`, `title: 'Pencegahan'`, `strengthTemplateId` = program. Ditambahkan setelah strength biasa sehingga jadwal lain identik.
- UI: pilihan di `PlanForm` (kartu Strength, `[data-plan-prevent]`).
- Uji: `plan/prevent.test.ts`, `scripts/prevent-plan-test.mjs`.

### Form vs data lari (12C+, v0.10.54)

- `modules/runform/compare.ts`: `MODEL_BANDS` (rentang pace bersambung per model), `formActuals(streams, nowMs)` — rekaman 8 minggu dipotong jendela ±10 dtk yang seluruhnya bergerak, punya cadence 130–230 spm (di bawah 130 = jalan kaki), tidak melintasi `breaks` lari gabungan; tiap jendela masuk satu rentang pace; median berbobot waktu untuk cadence & panjang langkah (kecepatan ÷ cadence/60). Angka ditampilkan bila ≥ 3 menit. `cadenceNote` = kalimat netral.
- UI: `YouVsModel` di kartu model `RunFormPanel`; query `activityStreams` berdasar `startTime` (indeks).
- Uji: `compare.test.ts`, `scripts/form-you-test.mjs`.

### Check-in hari sebelumnya & fisiologi di Tanya AI (12C+, v0.10.55)

- `CheckinSheet`: state `picked` (tanggal terpilih, reset saat ditutup); daftar `CHECKIN_DAYS_BACK` (6) hari + tanggal yang dibuka dari riwayat; isian per tanggal dari `listCheckins` (live) sehingga tanggal terisi membuka form ubah. `saveCheckin(date)` tidak berubah.
- `modules/coach/physio.ts`: `physioOut(PhysioFacts)` → `fisiologi` (VDOT + `VDOT_PACE_FRACS`, VO2max HR/Zepp, HR maks/istirahat/cadangan + sumber, LTHR, ambang Zepp, zona HR). `loadContext` menghitung dengan fungsi yang sama dengan kartu Profil fisiologis (`estimateVdot`, `estimateHrVo2`, `zoneContext`); profil tubuh tetap tidak dibaca (uji 10U), jadi tanpa kategori VO2max. System prompt & daftar "Dikirim" diperbarui.
- Uji: `coach/physio.test.ts`, `scripts/checkin-past-test.mjs`.

### Tambah lomba tanpa ganti target (12C+, v0.10.56)

- `modules/plan/addRace.ts`: `addRaceWindow` (hari ini s.d. akhir program; sebelum tes akhir/acuan siklus bila tanpa lomba PB), `planAddRace` (validasi, sesi yang diganti dengan aturan `insertFunRaces` — easy terdekat bukan sehari sebelum, long run untuk ≥ 8 km — `raceDraft` santai, peringatan), `planRemoveRace` (hapus sesi lomba, kembalikan `race.added.removed` yang belum lewat), `stripAdded`.
- `PlanRace.added?: { at, removed: PlanWorkout[] }` — dibuang di `createPlan`/`rebuildPlan`. Validasi cadangan menerima kolom ini.
- `planRaces`: tujuan non-lomba kini membawa lomba santai tambahan (sebelum tanggal akhir), sehingga ikut saat disusun ulang; `PlanForm` meneruskannya untuk tujuan non-lomba.
- Repo: `addRaceToPlan`, `removeRaceFromPlan` (transaksi, hanya minggu lomba). UI: `AddRaceSheet`, tombol di kartu Program `PlanView`; ringkasan progres memilih lomba PB terdekat.
- Uji: `plan/addRace.test.ts`, `scripts/add-race-test.mjs`.

## Widget Lomba Berikutnya dari aplikasi (Phase 13A)

Widget Android tidak bisa membaca IndexedDB, jadi data lomba dikirim lewat menu Bagikan sebagai satu baris teks (≤ 500 karakter), seperti widget Progres (RAS1, Phase 10U).

- `modules/widget/races.ts`: `widgetRaces(planRaces, calendar, today)` — lomba program aktif yang belum lewat (target dari program, kalau kosong dari jadwal; status daftar & jam start dari entri jadwal yang sama — tanggal sama, jarak ±0,5 km) + lomba jadwal yang tidak ada di program, urut tanggal. `encodeRaceWidget(races, today)` → `RAL1;t=<yyyy-mm-dd>;r=<nama>|<yyyy-mm-dd>|<km>|<target detik atau ->|<1/0/->|<HH:MM atau ->~…`. Maks. 6 lomba; lomba terjauh dibuang sampai ≤ 500 karakter. `cleanName` membuang `; | ~ =` dan baris baru, maks. 24 karakter.
- Privasi: tidak ada lokasi, catatan, GPS, nama pelari, atau data kesehatan di baris itu.
- UI: `features/widget/RaceWidgetCard.tsx` di `RaceCalendarView` (Jadwal › Jadwal lomba), memakai `shareText` (bagikan / salin bila tidak didukung).
- Widget: `widget-lomba/` (kode widget Claude untuk Android, bukan bagian bundel aplikasi; diabaikan eslint). Tombol + atau Bagikan → aksi `add` mem-parse RAL1, menolak teks lain. Sampai data pertama dikirim, widget memakai jadwal lama yang bertanggal pasti. Hari tersisa dihitung dari tanggal di HP.
- Uji: `modules/widget/races.test.ts`, `scripts/racewidget13a-test.mjs`.

## Rapor bulanan (Phase 13B)

Satu halaman yang merangkum satu bulan dari data yang sudah ada — tidak ada perhitungan baru selain rata-rata & hitungan sederhana.

- `modules/rapor/rapor.ts`: `buildRapor(input)` — fungsi murni. Masukan: `MonthlyReport` (laporan bulanan: km, beban vs 3 bulan sebelumnya, aerobic), lari, minggu skor disiplin program (bila ada), lomba (program + jadwal lomba, tanpa duplikat), strength, badminton, km per sepatu, check-in, VDOT & prediksi 5K awal/akhir bulan. Konsistensi = minggu yang Seninnya di bulan itu dengan ≥ 5 hari lari; beruntun dihitung mundur dari akhir bulan (minggu berjalan yang belum mencapai target dilewati). Hasil lomba = lari di tanggal lomba dengan jarak ±15% (elapsed bila ada). `defaultRaporMonth`: tanggal 1–7 → bulan lalu.
- `modules/rapor/rows.ts`: `raporSections(r, { health, forImage })` — baris yang sama untuk kartu & gambar. Nilai tidak diketahui "—"; kesimpulan membawa keyakinan. `forImage` membuang perkiraan berkeyakinan rendah dan baris kosong.
- `modules/rapor/draw.ts`: `drawRapor` — kanvas 1080 × ≥ 1350, dua kolom, latar gelap + aksen volt. Tanpa nama, rute, GPS, atau catatan; bagian kesehatan hanya bila "Sertakan kesehatan" dicentang (default mati).
- Nilai awal VDOT/prediksi 5K hanya dipakai bila keyakinannya sendiri bukan rendah.
- UI: `features/rapor/RaporCard.tsx` (bagian pertama di Lari › Progres, `#runs/progress/rapor`), data dari `features/rapor/load.ts`. Bagikan memakai `navigator.share` dengan file PNG; bila tidak didukung → Simpan PNG.
- Uji: `modules/rapor/rapor.test.ts`, `scripts/rapor13b-test.mjs`.

## Lomba & sepatu (Phase 13C)

- **Halaman lomba untuk Jadwal lomba** — `#training/plan/race/<id>` mencari lomba lewat `findRaceById` (`modules/race/calendar.ts`): program dulu, lalu Jadwal lomba (`calendarAsPlanRace`: tanpa target → `goal: 'fun'`). Jam start diambil dari entri Jadwal lomba yang sama (tanggal sama, jarak ±0,5 km). Lomba Jadwal lomba tidak memakai sesi program untuk item taper. Status checklist & lari pilihan disimpan di `racePlans` dengan id lomba yang sama.
- **Review di Beranda** — `recentRaces` menggabungkan lomba program + Jadwal lomba yang selesai ≤ 7 hari (tanpa dobel). Lari lomba = pilihan pengguna di `racePlans[id].activityId`, else `findRaceActivity`. `raceReview` → waktu total jam (elapsed, else moving) dan selisih target; tanpa lari → "Belum ada lari yang cocok". Chip review tampil di atas kartu pemulihan (sebelumnya digantikan).
- **Prediksi setelah lomba** — halaman lomba yang sudah lewat menampilkan prediksi sebelum lomba (s.d. H-1) dan prediksi sekarang (s.d. hari ini, termasuk lomba itu), masing-masing dengan keyakinan dari `predict`.
- **Hari H** — `hDayItem(startTime)`: sarapan = start − 150 menit, tiba = start − 45 menit (`clockMinus`, berputar melewati tengah malam). Tanpa jam start: keterangan umum + ajakan mengisi jam start. Tampil mulai H-1.
- **Sepatu per jenis sesi** — `shoeUsage` (`modules/shoes/shoes.ts`): km 90 hari per sepatu dikelompokkan dari jenis lari (`shoeBucket`: easy/long/recovery/lari-jalan → santai; moderate/progresif → sedang; tempo/interval/fartlek → keras; race → lomba; tanpa jenis/lainnya → belum diketahui, tidak ditebak). `rotationLine` hanya bila ≥ 2 sepatu aktif dipakai, berisi fakta ("80% santai", "dipakai di 1 lomba"), tanpa saran merek/pembelian. `raceShoe` memilih sepatu aktif dengan km keras+lomba terbanyak untuk item sepatu di checklist (else default); sepatu yang sudah dipakai di sesi keras/lomba tidak lagi disebut "masih baru".

## Tampilan Ringkas (Phase 14A / Paket A)

Ringkas hanyalah **tampilan lain dari data yang sama** — tidak ada perhitungan atau data baru, dan tidak ada yang dihapus. Lengkap (default) = Beranda/Jadwal sebelumnya, apa adanya.

- **Modul murni** `modules/ringkas/ringkas.ts`:
  - `raceChips(planRaces, calendar, today)` — lomba program + Jadwal lomba yang belum lewat, tanpa dobel (`sameRace`: tanggal sama & jarak ±0,5 km), terdekat dulu. Status daftar dari Jadwal lomba (`null` bila lomba program tak ada di Jadwal lomba).
  - `ringkasWeek({today, activities, workouts, matches, planRaces})` — 7 hari Senin–Minggu. Status hari: lari tercatat / sesi cocok = `done`, lalu `skipped`, `missed` (`effectiveStatus`), `planned`, `rest`. Strength & sesi yang diubah jadi istirahat tidak dihitung sebagai sesi lari. Minggu n/N & fase dari `week` jadwal, km rencana = `runKm` (sama dengan kolom "Rencana" Jadwal, termasuk sesudah volume ditahan). Lomba utama = lomba Kejar PB/target terdekat, kalau tidak ada lomba apa pun.
  - Tanpa program: `header = null`, status hanya `done`/`none` (tidak ada "terlewat"), tanpa target km/sesi → kotak tanpa cincin.
  - `rowBadge(w, match, today, …)` — badge baris Jadwal Ringkas: Selesai → Dilewati · alasan → Terlewat → Istirahat → Hari ini → Dipindah → Diubah. Catatan "Dipindah dari <hari>" dari `edit.original.date`.
- **Setting** `homeView` & `planView` (`'full' | 'compact'`, default `full`). Ikut backup JSON (`views`), dipulihkan hanya bila perangkat belum memilih.
- **UI**: `features/home/RingkasView.tsx` (`ViewSwitch`, `RaceChipsRow`, `WeekStripCard`, `WeekTiles`). Beranda: alert (start, review lomba, pemulihan, cedera, widget) tetap di atas pada kedua tampilan. Tap hari → `DaySheet` yang sama. Jadwal: `CompactRow` di `PlanView.tsx`; tap → `DayCard` lengkap di tempat (semua tombol: Ubah, Selesai, Lewati, pindah).
- **Font**: Barlow Condensed 700/800 subset latin dari `@fontsource/barlow-condensed` (OFL), dibundel & di-precache service worker — dipakai hanya lewat kelas `font-display` untuk angka besar/judul Ringkas.

## Rekap tahunan & Story (Phase 14B / Paket B)

- **Modul murni** `modules/rekap/rekap.ts` — `buildRekap({year, today, runs, segments, races, fitness, …})`. Hanya lari dengan jarak > 0 sampai `min(hari ini, 31 Des)`. Minggu = minggu Senin yang bersinggungan dengan tahun itu; beruntun minggu/hari = rangkaian terpanjang. Pembanding tahun lalu s.d. tanggal yang sama (`vsLast`, null bila tahun lalu kosong).
- **Rekor** — segmen GPS tercepat (`analyzeStream().best`: 1 km, 5 km, 10 km, Half) dan hasil lomba (jarak 5/10 ±0,25 km, 21,1 ±0,5 km); yang tercepat menang dan sumbernya disimpan (`gps`/`race`).
- **Lomba** — semua program (aktif & lama) + Jadwal lomba tanpa dobel; waktu dari `raceRun` (sama dengan rapor bulanan).
- **Kebugaran** — VDOT & prediksi 5K per 31 Jan vs akhir periode, hanya bila keyakinannya bukan rendah.
- **Loader** `features/rekap/load.ts` — GPS dianalisis sekali (tahun itu + 6 minggu sebelumnya untuk prediksi), hanya saat kartu dibuka. Data tahun lain tidak ditampilkan di bawah label tahun yang baru dipilih.
- **Story** `modules/rekap/draw.ts` — `drawStory(ctx, rekap, 'dark'|'volt', fonts, {health})` 1080×1920. Sorotan hanya yang ada datanya (`storyHighlights`). Tanpa nama/rute/GPS/catatan; baris kesehatan hanya bila pengguna mencentang. Font Barlow Condensed ditunggu (`document.fonts.load`) sebelum menggambar.
- **Chip Beranda** — `rekapChipYear(today, seen)`: 20 Des – 31 Jan (Januari → tahun lalu), hanya bila tahun itu ada lari; setting `rekapSeen` (daftar tahun) diisi saat kartu rekap dibuka.

## Tantangan bulanan (Phase 14C / Paket C)

- **Modul murni** `modules/tantangan/tantangan.ts` — tujuh jenis (`km`, `runs`, `days`, `long` + `minKm`, `weeks` + `perWeek`, `strength`, `streak`), maks. 3 per bulan, disimpan di setting `challenges` sebagai `{ 'YYYY-MM': Challenge[] }`. `challengeProgress` menghitung ulang dari lari (jarak > 0) & sesi strength selesai s.d. `min(hari ini, akhir bulan)`; `doneOn` = hari pertama target tercapai. Minggu milik bulan = minggu yang Seninnya jatuh di bulan itu (lari minggu terakhir boleh lewat akhir bulan).
- **Usulan** `suggest` — hanya dari data sendiri: rata-rata 3 bulan penuh terakhir (km ×1,05 dibulatkan 5; jumlah lari/hari +1; dst.). Tanpa usulan bila lari pertama < 28 hari lalu.
- **Peringatan** `rampWarning` — target km per minggu vs rata-rata 4 minggu penuh terakhir; tampil bila naik > 10%. Info, bukan larangan.
- **Pemulihan** — masa pemulihan setelah lomba program (`currentRecovery`) atau cedera aktif → baris "tidak perlu dikejar"; progres tetap dicatat.
- **UI** — `features/tantangan/ChallengeManager.tsx` (Progres › Tantangan bulanan), `ChallengeHome.tsx` (kartu Beranda `challenge` + strip Ringkas). Rapor bulanan mendapat bagian `challenges` (diisi loader rapor).
- **Backup** — `data.challenges`; import menggabungkan per bulan, bulan yang sudah ada di perangkat tidak ditimpa. Id unik walau dua tantangan dibuat pada milidetik yang sama.

## Rapi-rapi UI (Phase 14D / Paket D)

Perapian tampilan tanpa mengubah data atau perhitungan.

- **Pill Ringkas | Lengkap** — `ViewSwitch` (`features/home/RingkasView.tsx`) kini pill 2 ikon (`Rows3` = Ringkas, `LayoutGrid` = Lengkap, ±74×34 px; aktif = Volt; `aria-label` + `role="tab"`/`aria-selected` untuk TalkBack). Atribut `data-view-switch` / `data-view` tetap. Beranda: dirender oleh `AppHeader` lewat prop `viewSwitch` di `HomeHeader` (baris tanggal bentuk besar, hanya Beranda utama — bukan `#dashboard/edit` atau `/family`), menyimpan `HOME_VIEW_KEY`. Bar selebar layar di `DashboardPage` dihapus. Tanggal header memakai hari singkat ("Kam, 24 Des 2026") supaya muat di samping pill. Jadwal: pill di baris "Hari minggu ini · ringkas/lengkap".
- **Baris geser tanpa scrollbar** — utilitas Tailwind `no-scrollbar` (`styles/index.css`: `scrollbar-width: none` + `::-webkit-scrollbar { display: none }`) dipasang di semua baris chip `overflow-x-auto`. Filter Riwayat memakai `useScrollFade` (`lib/useScrollFade.ts`): `data-fade-end="true"` selama masih ada isi di kanan (dipantau scroll, ResizeObserver, MutationObserver) → `mask-image` memudar 36 px di tepi kanan.
- **Tab Lari** — label "Ringkasan" → "Ringkas"; tiap tab `min-w-0 truncate` agar 4 tab + tombol Import muat di 360 px.
- **Progres jadi menu + halaman** — `ProgressView` tanpa `section`: `KeyNumbers` lalu `GROUPS` (Bagikan & target: rekap, tantangan, rapor, widget · Volume & kebiasaan: volume, habit, weekly, monthly · Fisiologi & beban: load, physio, intensity, target · Performa: prediction, trend, best) sebagai ubin 2 kolom (`data-progress-group`, `data-progress-tile`, ikon lucide + label + keterangan singkat). `best` hanya bila `summary.best.length > 0`. Dengan `section` yang dikenal: halaman detail (`data-progress-detail`) berisi "← Progres" (`data-progress-back`), ‹ › (`data-progress-prev/next`, urutan menu yang tampil), judul, "kelompok · n dari m", lalu kartu yang sama seperti dulu dalam `data-fold=<id> data-open="true"` (supaya tautan & tes lama tetap berlaku). Bagian tak dikenal → menu. Lipatan + `rt40-progress-open` dihapus. Menu ±1,3 layar (sebelumnya ±1,7 layar dengan semua lipatan tertutup).
- Tes: `scripts/rapi14d-test.mjs` (27 cek). Tes lama yang dulu membuka semua lipatan lewat `rt40-progress-open` kini menuju halaman bagiannya (`ux11b`, `load`, `lt`, `monthly`, `physio`, `predict`, `strava`, `streams`, `ux11m`, `widget10u`, `widget10v`); ubin angka utama dicek di menu.

## Tombol menu header (Phase 14E / Paket E)

- `HomeHeader` (`features/home/HomeTop.tsx`) bentuk besar: avatar 46 px + sapaan (h1 di Beranda) + tanggal lengkap ("Kamis, 24 Des 2026") di lapis atas, baris total/latihan berikutnya di bawahnya. Header besar ±110 px (sebelumnya ±132 px). Area ikon (`data-header-icons`, tetap digeser ke baris ringkas saat discroll oleh `AppHeader`) kini hanya berisi satu tombol `HeaderMenu`.
- `HeaderMenu` (`features/home/HeaderMenu.tsx`): tombol bulat `data-header-menu` (ikon `Grip`, `aria-expanded`, label TalkBack menyebut status kesiapan & jumlah insight). Badge: angka insight (oranye bila ada insight peringatan) dan titik `data-header-menu-dot` bila check-in belum diisi atau ada angka pagi yang beda. Tombol ini juga membawa `data-home-readiness` (penanda header siap).
- Panel daftar dirender lewat portal ke `body` (header memakai backdrop-blur, jadi elemen fixed di dalamnya akan terpotong): latar gelap, ✕ (`data-header-menu-close`) tepat di posisi tombol, kartu `data-header-menu-panel` di bawahnya, rata kanan. Baris: kesiapan (`data-readiness-icon`, `data-checkin-icon`; "Check-in pagi" + "belum" sebelum check-in, "Kesiapan pagi" sesudahnya), Insight (`data-insight-icon`, `data-insight-count`), Tampilan (pill `ViewSwitch`, hanya Beranda utama), Muat ulang (`data-refresh`, `data-refreshed-at`), Setelan (`data-settings-link`).
- Isi panel tetap di DOM saat tertutup (`hidden`), jadi atribut data-* lama bisa dibaca tanpa membuka menu. Memilih Insight/Check-in/Setelan menutup menu; Tampilan dan Muat ulang membiarkannya terbuka. Tutup juga lewat ketuk latar, Escape, atau Back HP: saat dibuka, menu menambah satu entri riwayat (`history.pushState`, URL sama) yang diambil kembali saat ditutup. Tidak disimpan, selalu mulai tertutup.
- Tes: `scripts/menu14e-test.mjs` (26 cek). Tes lama yang mengetuk ikon header memakai helper `scripts/lib/menu.mjs` (`tapMenu`: buka menu bila target belum terlihat). `waitFor` pada atribut di panel memakai `state: 'attached'`.

## Header lega & kirim widget (Phase 14F / Paket F)

- `HomeHeader` bentuk besar tidak lagi menampilkan tanggal: avatar 46 px, sapaan, dan tombol menu satu baris (`pt-4`, ikon di `top-[17px]` sehingga titik tengahnya sama dengan avatar; rumus geser ikon di `AppHeader` ikut `- 17`). Tanggal tetap ada sebagai teks `sr-only` di dalam sapaan (`data-header-date`) supaya TalkBack membacakannya. Header besar ±90 px.
- `HeaderMenu`: baris "Muat ulang" dihapus. Data disimpan di perangkat dan `useLiveQuery` langsung memuat ulang setelah ditulis, sedangkan tanggal berganti lewat timer tengah malam serta event `visibilitychange`/`focus` (`lib/today.ts`). Aplikasi terpasang (display standalone, `overscroll-behavior-y: none`) tidak punya tarik-untuk-refresh. Baris baru "Kirim ke widget" (`data-header-menu-widget`, badge `data-header-menu-widget-behind` = jumlah lari yang belum masuk widget Progres, dari `useWidgetBehind`) membuka `WidgetSendSheet` (`features/widget/WidgetSendSheet.tsx`): tombol kirim "Progres Lari" (`SendToWidgetButton`, RAS1) dan "Lomba Berikutnya" (`RaceSendButton` + `useRaceLine`, RAL1; diekstrak dari `RaceWidgetCard`). Isi baris sama dengan tombol di Progres dan Jadwal lomba.
- `RaceChipsRow` (Beranda Ringkas): maksimal 3 lomba terdekat dalam grid kolom sama lebar (jumlah kolom = jumlah kartu, maks. 3), nama dipotong; bila lebih dari 3 ada tautan `data-ringkas-chips-more` ke Jadwal lomba.
- Tes: `scripts/menu14e-test.mjs` diperluas (32 cek). Tes yang dulu menekan ↻ kini memicu event `focus`.

## Riwayat bergrafik & Latihan ringkas (Phase 14G / Paket G)

- `modules/history/periods.ts`: `periodVolumes(acts, mode, today)` → batang km per periode (`week` 12 minggu Senin, `month` 12 bulan, `semester` & `year` mulai dari data pertama, maks. 6). Periode tanpa lari = 0 km; pace rata-rata hanya dari lari yang punya jarak & waktu (selain itu `null` → "—"); lari bertanggal setelah hari ini tidak dihitung. `changePct` = perubahan km vs periode sebelumnya (null bila sebelumnya 0). Unit test di `periods.test.ts`.
- `features/activities/HistoryChart.tsx`: kartu "Volume lari" di atas daftar Riwayat (`data-history-chart`, `data-history-period`, `data-history-bar`, `data-history-pick`). Menerima daftar yang sudah difilter jenis lari. Pilihan periode disimpan di `localStorage` (`rt40-history-period`), bukan di backup.
- `components/ui/SubNav.tsx`: `StickySubNav` (sticky, `top: var(--app-header-h)`, latar `bg/95` + blur) dan gaya pil bersama (`subNavCls`, `subNavItemCls`, `PillTabs` dengan role tab). Dipakai menu Lari (`RunsPanel`, tautan) dan Latihan (`TrainingPage`, tab) sehingga tinggi & format sama.
- `PlanView`: daftar hari selalu `CompactRow` (`data-days-view="compact"`, baris membawa `data-status` & `data-workout`). Ketuk baris → `BottomSheet` "Detail sesi" berisi `DayCard` (`data-day-sheet`). "Ubah" menutup popup lalu membuka sheet edit. Setelan `planView` tidak dibaca lagi (kunci lama di backup dibiarkan).
- `StrengthPanel`: `TemplateButton` jadi baris pendek yang membuka `TemplateDetail` (popup: alat, deskripsi, area, daftar gerakan + `doseText`, tombol `data-template-start`). Sesi baru dimulai hanya dari tombol itu.
- Tes: `scripts/rapi14g-test.mjs` (22 cek). Helper `scripts/lib/plan.mjs` (`openDay`, `closeDay`, `dayRows`, `startTemplate`) dipakai tes Jadwal/Strength lama.

## Progres lari di menu (Phase 14H / Paket H)

- Kartu `dash` dihapus dari `HOME_CARDS`. `migrateLayout` membuang id yang ada di `RETIRED` (`['dash']`) dari `order` & `hidden` tata letak tersimpan/cadangan, urutan kartu lain tetap. `SUPERSEDES` kosong: Progres bulanan tidak lagi otomatis disembunyikan saat kartu baru disisipkan.
- `features/home/ProgressSheet.tsx`: `BottomSheet` "Progres lari" (`data-progress-sheet`). Isi = `ProgressDashCard bare` (tanpa bingkai `Card`, judul + Detail jadi baris kecil, `data-progress-sheet-body`) bila km 6 bulan > 0, selain itu petunjuk import (`data-progress-sheet-empty`). Dirender hanya saat terbuka.
- `HeaderMenu`: baris `data-header-menu-progress` setelah Kesiapan pagi (menu ditutup lalu lembar dibuka), dan `data-header-menu-version` di paling bawah: `Versi {__APP_VERSION__} · build {__BUILD_ID__}` (sumber sama dengan Setelan), teks biasa.
- `BottomSheet`: tumpukan modul — Escape hanya menutup lembar paling atas (Progres lari → grafik tren metrik).
- Tes: `scripts/rapi14h-test.mjs` (15 cek). Helper `openProgress(page)` di `scripts/lib/menu.mjs` dipakai tes kartu Progres lama (ux11d, ux11k, ux11n, ux11o).

## Audit rumus & sinkron data (Phase 14I / Paket I)

Audit seluruh rumus (Daniels VDOT, Riegel 1.06, ACSM/Swain, Friel & Karvonen, WMA 2025, Edwards TRIMP, ACWR, pace = waktu/jarak total) — rumusnya benar; yang diperbaiki adalah **sambungan data antar-halaman**:

- **Pace Jadwal ikut kebugaran** — `modules/plan/repace.ts`. Dulu pace dibekukan dari `plan.start.ref` saat program dibuat. `useAutoRepace` (dipasang sekali di `App`) menghitung lari acuan terbaru (`startFromFitness(summarizeFitness())`, sama dengan saat membuat program). Bila acuan lebih baru (atau acuan lama > 12 minggu) dan setara-10K bergeser ≥ `REPACE_MIN_SEC` (3 dtk), sesi **mendatang, belum selesai, tanpa ubahan manual** digeser sebesar selisihnya (lomba/"Pace lomba" tanpa target diskalakan Riegel; yang ber-target tetap). Disimpan lewat `saveHold`; `plan.repaced` dicatat → teks di kartu Program (`data-plan-repaced`). Tidak berulang selama acuan sama.
- **Jadwal lomba ↔ program** — `modules/plan/syncRace.ts`. Lomba yang sama (`sameRace`: tanggal sama, jarak ±0,5 km) dikenali; menyimpan di Jadwal lomba membawa **nama & target** ke `plan.races` dan menghitung ulang pace lomba sesi mendatang. Tanggal & jarak dikunci di form (`data-race-linked`) karena siklus latihan dibangun di sekitarnya — ubah lewat Jadwal latihan.
- **Pembanding adil** — `prevMonthToDate` (widget/kartu Progres) & `currentVsPrevToDate` (grafik Riwayat): periode berjalan dibanding periode lalu sampai titik yang sama (1–19 Des vs 1–19 Nov; dibatasi panjang bulan lalu). Periode yang sudah lewat tetap dibanding penuh.
- **LTHR widget** memakai `zctx.lthr` (sumber pilihan di Fisiologi, sama dengan zona), baru analisa app bila kosong.
- **Tingkat usaha prediksi** — `observedMaxHr` memakai `estimateMaxHr` (lonjakan sensor dibuang); `PredictInput.maxHr` (isian manual) didahulukan di Prediksi, widget & konteks Tanya AI.
- **Km 1 desimal** di kartu Progres (sama dengan Beranda, Riwayat, Rapor).
- **Keluarga ikut backup** — `data.family` (divalidasi `validFamily`); pulihkan = `mergeFamily`: identitas saya di perangkat dipertahankan, kartu anggota yang lebih baru menang.
- **Tes sinkron** — `scripts/rapi14i-test.mjs` membandingkan km Desember di Volume, Progres & Riwayat dengan isi IndexedDB, sebelum dan sesudah lari dihapus (tanpa reload).

Belum diubah: widget Android Progres Bulanan masih membandingkan dengan bulan lalu penuh (format baris widget tidak membawa angka s.d. tanggal; widget tidak dipakai di HP).

## Penjelasan VO2max, Cek kesehatan data & helper tanggal (Phase 14J / Paket J)

- **Dua angka VO2max** — `modules/physio/explain.ts` `explainVo2(vdot, hrVo2)`. VDOT = kemampuan lari (pace lari acuan), HR = efisiensi jantung di pace stabil. Selisih ≤ `VO2_ALIGNED_GAP` (3) → selaras. Bila salah satu berkeyakinan rendah, arti selisih tidak ditulis. HR lebih tinggi → ambang/kecepatan belum mengejar (lari acuan keras) atau VDOT masih di bawah kemampuan (lari acuan bukan lari keras). VDOT lebih tinggi → HR di atas normal (panas, tidur, kafein, sensor) atau HR maks/istirahat belum pas. Tampil di Profil fisiologis (`data-vo2-explain`). Tanpa skor gabungan.
- **Cek kesehatan data** — `modules/datahealth/dataHealth.ts` `checkDataHealth()` murni & hanya-baca: lari bertanggal masa depan, tanpa jarak/waktu, pace di luar 2:30–20:00/km, HR tidak wajar, kemungkinan dobel (hari sama, jam mulai ±15 menit, jarak ±0,15 km), >1 program aktif, sesi tanpa program, lomba Jadwal lomba ≠ program, HR maks isian < tercatat (tersaring) − 3, profil tubuh kosong, backup belum pernah / > 30 hari. Peringatan diurutkan sebelum info. UI `features/settings/DataHealthCard.tsx` di Setelan › Cadangan & penyimpanan; satu-satunya aksi tulis: "Bersihkan sisa sesi" (hapus planWorkouts yang programnya sudah tidak ada).
- **Helper tanggal** — `src/lib/dates.ts` (`DAY_MS`, `dayMs`, `isoOfMs`, `addDays`, `daysBetween`, `mondayOf`), semua UTC pada string yyyy-mm-dd. Salinan lokal di 50 file diganti impor (nama lokal dipertahankan lewat alias, ekspor lama tetap ada), jadi perilaku tidak berubah. `lib/tz.ts` tetap terpisah (zona aplikasi).

## Race predictor musim lomba (Phase 14K / Paket K)

Halaman **Lari › Progres › Prediksi waktu lomba** dirombak tanpa rumus baru: semua angka tetap dari `predict()` (Riegel, usaha tercepat 6 minggu, keyakinan tinggi/sedang/rendah).

- **Modul `src/modules/insights/predictor.ts`**
  - `seasonRaces(planRaces, calendar, today)` — lomba mendatang dari program aktif + Jadwal lomba; lomba yang sama (`sameRace`: tanggal & jarak) hanya sekali, data program didahulukan, target kalender mengisi bila program kosong. Maksimal 8.
  - `targetGap(prediction, targetSec)` — `ahead` (target lebih lambat dari rentang prediksi) / `close` (target di dalam rentang; sejak 0.11.30, dulu "di depan < 5%") / `behind` (target lebih cepat dari rentang) / `unsure` (keyakinan rendah atau belum ada prediksi — tidak dibandingkan) / `none` (tanpa target). Memberi selisih detik, pace target & pace prediksi (dtk/km) serta VDOT setara keduanya (`vdotOf`).
  - `confidenceTip(prediction, longestKm)` — data apa yang membuat prediksi lebih yakin (lari ≥ 16 km untuk 21K, lari keras/time trial dengan jarak yang dekat). Bukan resep latihan; tidak tampil bila keyakinan sudah tinggi.
  - `predictionSeries` kini juga mengembalikan `range` per bulan untuk pita grafik.
- **UI `PredictionPanel.tsx`** — empat kartu:
  1. Lomba berikutnya (bukan fun run): rentang, keyakinan, dasar, bar rentang + garis target + kesimpulan.
  2. Grafik arah 6 bulan (SVG) dengan pilihan 5K/10K/21K; garis target lomba berjarak sama; target yang jauh dari data (>20%) tidak digambar agar skala tidak gepeng.
  3. Semua lomba musim ini dengan chip status. Catatan: prediksi = kemampuan hari ini, bukan perkiraan hari H.
  4. "Yang dikejar" — lomba pertama yang di bawah target.
- **Tes** — unit `predictor.test.ts`; e2e `scripts/rapi14k-test.mjs` (12 cek). `predict-test` disesuaikan: arah 6 bulan bukan lipatan lagi.

## Rekor pribadi, evaluasi lomba & masa taper (Phase 14L / Paket L)

Tidak ada kartu/menu baru yang menumpuk: Rekor pribadi menggantikan ubin "Lari tercepat per jarak", evaluasi masuk kartu "Hasil lomba" yang sudah ada, popup hanya muncul sekali per lomba, panel taper menempel di bawah chip lomba Beranda dan hanya selama masa taper.

- **Rekor pribadi — `src/modules/records/records.ts`**
  - `PR_DISTANCES = [1, 2, 5, 7, 10]`. Per lari satu kandidat terbaik: waktu resmi (isian evaluasi, jarak lomba ±5%) → lari penuh berjarak D…D+4% (lomba: elapsed, latihan: moving) → segmen tercepat dari `analyzeStream().best` (segmen 2 & 7 km ditambahkan; segmen 7 km tidak dipakai prediksi). Trail run & pace < 2:30/km dibuang.
  - `personalRecords()` → rekor + rekor sebelumnya (tanggal lebih awal); `isNew` hanya bila memecahkan rekor lama ≤ 14 hari. `recordsBy()` untuk "Rekor baru" di evaluasi.
  - Data UI: `features/race/recordsData.ts` (`loadRecords`) — dipakai `RecordsCard` dan halaman lomba.
- **Evaluasi lomba**
  - Jawaban disimpan di `RacePlanState.review` (`RaceAnswers`: waktu resmi, RPE, cuaca, start, tidur, nyeri) + `dismissed` — setelan `racePlans` yang sudah ikut backup; `validRacePlans` memvalidasi bentuknya.
  - `modules/race/races.ts`: `pastRaceRuns()` (program + Jadwal lomba tanpa duplikat, lari lomba pilihan manual atau `findRaceActivity`), `pendingReview()` (≤ 14 hari, lari ada, belum dijawab/ditolak).
  - `RaceReviewPrompt` (dipasang di App) membuka `RaceReviewSheet`; "Nanti" menutup untuk sesi ini, "Ini latihan biasa" → `dismissed`. Simpan → lari ditandai lomba (bukan untuk lomba santai) lalu pindah ke halaman lomba.
  - `modules/race/review.ts` `raceInsights()`: pacing (start terlalu cepat / ketahan keramaian / melambat / negative split / rata), `hrDrift()` (km 2 → km terakhir, sprint finis tidak dihitung; panas bila dijawab), RPE vs prediksi, tidur < 5 jam, nyeri (bukan diagnosis), GPS vs jarak lomba bila ada waktu resmi, setara lomba berikutnya (Riegel, bukan lomba santai, ≤ 90 hari).
  - Waktu resmi dipakai di kartu Hasil lomba dan chip "Lomba selesai" di Beranda.
- **Masa taper — `modules/race/taper.ts`**
  - `taperDays`: ≤ 6 km 7 hari, ≤ 12 km 10 hari, lainnya 14. Lomba santai tidak ada taper.
  - Volume 7 hari terakhir vs rata-rata 4 minggu sebelum taper (minimal 3 lari). Peringatan: volume > 85% rata-rata di ≤ 7 hari terakhir, sesi `quality` di H-2/H-1, lari keras (tempo/interval/fartlek/race/progression) di H-2/H-1.
  - Lomba lain ≤ 21 hari sebelumnya → tampil sejak sehari setelahnya: "Pulih dulu … lalu taper mini" (masa pulih = `recoveryDays`).
  - Strip maksimal 7 hari yang selalu berakhir di hari lomba; tanpa program, label hari dikosongkan (tidak ditulis "libur").
  - UI `features/home/TaperNote.tsx` di bawah `RaceChip` (Lengkap) dan `RaceChipsRow` (Ringkas).
- **Tes** — unit `records.test.ts`, `review.test.ts`; e2e `scripts/rapi14l-test.mjs` (24 cek).

### Perbaikan 14L.1 — cadangan Drive & kembali ke Cek kesehatan data

- `modules/backup/share.ts`: Chrome Android hanya membagikan jenis file tertentu (txt, csv, pdf, gambar, audio, video, html) — `.json` ditolak `canShare()`, sehingga tombol share tersembunyi / menu share tidak terbuka. `backupToFile()` kini membuat `road-to-40-backup-YYYY-MM-DD.txt` (`text/plain`, isi JSON yang sama); `backupJsonFile()` untuk Export JSON & cadangan unduhan bila share gagal. Input Import menerima `.json` dan `.txt`. `share-test` memakai `canShare` palsu yang meniru daftar Chrome.
- `features/settings/healthReturn.ts`: tautan lari dari Cek kesehatan data memakai `#runs/<id>/health`; `RunDetail` menampilkan "← Cek kesehatan data" dan `DeleteRun` memanggil `backToHealth()` (penanda `sessionStorage` sekali pakai → kartu terbuka & digulir ke layar). Lari yang dibuka dari tempat lain tetap kembali ke Riwayat lari.

## Library strength berbentuk kartu (Phase 14M / Paket M)

- **Logika — `modules/strength/library.ts`**: `filterExercises` (kata kunci nama/otot, alat: `none` = tanpa alat wajib, lainnya = alat termasuk `needs`, level), `isFiltered`, `GROUP_POSE` (figur per kategori), `exerciseUse(history)` → per latihan `last` (tanggal terakhir dengan ≥ 1 set selesai di sesi selesai) & `inUsedTemplate` (ada di template yang `templateId`-nya pernah muncul di riwayat), `lastDoneText`.
- **Setelan `strengthLibrary`** `{favorites: string[] (≤ 30), equip}` — ikut backup (`data.strengthLibrary`); import menggabungkan favorit, filter alat di perangkat dipertahankan. Filter level & kata kunci tidak disimpan.
- **UI — `features/strength/Library.tsx`**: tampilan `home` (Favorit + 6 kotak kategori), `category` (kartu 2 kolom satu kategori, tombol "‹ Kategori"), `results` (ada filter/cari tanpa kategori: kartu dikelompokkan per kategori). Kartu = tombol detail + tombol ⭐ terpisah (tidak bertumpuk). `PoseFigure` (di `ExercisePose.tsx`) memakai figur SVG yang sama dengan detail latihan; `useInView` (IntersectionObserver) menyalakan animasi hanya untuk kartu di layar, dan `prefers-reduced-motion` mematikannya.
- **Tes** — unit `library.test.ts` + backup; e2e `scripts/rapi14m-test.mjs` (20 cek); `strength-test`/`prevent-test` mengikuti tampilan baru.

## Cek lari baru (Phase 14N)

File GPX/CSV tidak membawa RPE maupun sepatu, jadi aplikasi menanyakannya sesudah import — data GPX tetap disimpan lebih dulu.

- **Modul** `src/modules/runcheck`: `pendingRunChecks(activities, {journalIds, raceIds, now, today})` memilih lari `source: 'gpx'` yang belum punya `checkedAt`, diimpor ≤ `RUN_CHECK_DAYS` (3) hari lalu, bertanggal dalam 3 hari terakhir, belum punya catatan Jurnal, dan bukan lari lomba yang ditangani popup evaluasi (Paket L). Urutan terlama dulu. Riwayat Strava (CSV) tidak pernah ditanyakan.
- `saveRunCheck` (satu transaksi): `checkedAt` + `runType` (konfirmasi) + `shoeId` (undefined = otomatis/default, null = tanpa sepatu) ke aktivitas; RPE, kondisi (`conditionText`: "Segar", "Ada nyeri: Betis, Lutut") & catatan di-upsert ke Jurnal per `activityId`. Jawaban kosong tidak membuat catatan Jurnal kosong. `skipRunCheck` hanya mengisi `checkedAt`.
- **UI**: `RunCheckPrompt` global di App (setelah `RaceReviewPrompt`) menampilkan `RunCheckSheet` satu per lari, "Lari i dari N"; tebakan jenis lari dari `classifyRun`. "×" menunda sampai aplikasi dibuka lagi, "Lewati" menandai sudah dicek. Jika popup lomba sedang menunggu, Cek lari baru menunggu sampai popup lomba ditunda (`raceLater.ts`, store bersama via `useSyncExternalStore`).
- Detail lari: `RunFeelCard` kini membuka `RunCheckSheet` (tanpa nomor urut & tanpa "Lewati"): "Belum diisi — Isi sekarang" atau "Ubah" dengan jawaban lama terisi (`parseCondition`).
- Evaluasi lomba (`RaceReviewSheet`) mendapat `ShoeChoice` (daftar sepatu bersama) dan menandai lari `checkedAt` saat disimpan; "Ini latihan biasa" membiarkannya sehingga Cek lari baru tetap bertanya.
- `Activity.checkedAt?: number` ikut backup (divalidasi). Kondisi badan hanya dicatat — tidak ada diagnosis.

## Strength baru (Phase 14O / Paket O)

Tab Strength sebelumnya ±5 layar (16 template + 4 program + Library di bawah). Susunan baru: target minggu → Library → Program pencegahan → Mulai latihan → Riwayat|Progres.

- **Modul** `src/modules/strength/hub.ts` (murni, dites di `hub.test.ts`):
  - `weekStrength(history, today)`: hari Senin–Minggu dengan sesi selesai; target `STRENGTH_WEEK_TARGET` = 2 (sesuai catatan program pencegahan).
  - `templateLastDone(history)`: tanggal terakhir per template → "5 hari lalu" / "belum pernah" (`lastDoneText`).
  - `painCounts(journal, today)`: hitung area dari catatan Jurnal "Ada nyeri: …" (`parseCondition`, Cek lari baru) dalam `PAIN_WINDOW_DAYS` = 14 hari. `rankPrevention` memindahkan program yang areanya tercatat ≥ `PAIN_MIN_HITS` (2) kali ke depan; seri → urutan asli. `painBadge` → "Catatan nyeri: Betis 2×". Hanya pengingat dari catatan pengguna, bukan diagnosis.
  - `matchesTemplateFilter` (Rumah / Gym = `barbell` & `*-gym` / Tanpa alat = semua gerakan tanpa alat), `searchTemplates` (nama, deskripsi, area).
  - `todayStrength` & `tomorrowHint` dari Jadwal aktif (abaikan sesi dilewati / penyesuaian istirahat-easy). `startTemplateId`: Jadwal hari ini → terakhir dipakai → `beginner-bw`.
- **UI** `StrengthPanel`: `WeekCard`, `Library` (chip memakai utilitas `no-scrollbar` + mask pudar, tanpa border; hasil cari menampilkan Program di atas Gerakan), `PreventionCard` (grid 2 kolom, `PreventArt` SVG flat per program, tinggi kartu sama), `StartCard` + `TemplatePicker` (BottomSheet 16 template), `HistoryProgressCard` (tab Riwayat/Progres).
- Atribut tes: `data-strength-week`, `data-lib-chips`, `data-lib-templates`, `data-prevent-art`, `data-prevent-badge`, `data-start-card`, `data-template-picker-open`, `data-templates` (kini di popup), `data-strength-tab`. Helper e2e `startTemplate` membuka popup bila template tidak ada di halaman.

## Peta latihan (Phase 14P / Paket P)

Peta bulatan 12 minggu (terinspirasi format "12 minggu, N hari lari"): baris = minggu Senin–Minggu, bulatan = jarak lari hari itu.

- **Modul** `src/modules/trainingmap/`:
  - `buildTrainingMap({ activities, today, end?, weeks = 12, race?, plan? })`: baris terakhir = minggu `end` (default tanggal lomba atau hari ini). Lari sehari dijumlah; lari setelah hari ini — dan setelah hari lomba pada peta lomba — diabaikan. Hari tanpa lari `km: null` (bukan 0). Hari yang belum lewat memakai rencana Jadwal (`plannedRunKm`: strength, sesi dilewati dan penyesuaian "istirahat" tidak dihitung; penyesuaian "pendekkan" memakai km barunya). Hari yang sudah lewat tidak pernah memakai rencana.
  - Ringkasan: `runDays`, `plannedDays`, `totalKm`, `longestKm`, `heaviest` (minggu terberat tanpa km lomba itu sendiri), `maxKm` (dasar `bubbleScale`, luas ~ akar jarak). `mapTitle` → "12 minggu, 34 hari lari"; `bubbleLabel` hanya untuk ≥ `LABEL_MIN_KM` (10); `raceShort` → 5K/10K/HM/FM.
  - `drawTrainingMap(ctx, map, { title, footer, font })`: gambar 1080×1350 di canvas. Kaki = "Menuju {lomba} · tanggal" (opsional) atau rentang tanggal. Tidak memuat nama pengguna, rute, GPS, HR atau data kesehatan.
- **UI** `src/features/trainingmap/`: `MapGrid` (grid 18px + 7 kolom + km, `grid-cols-subgrid` per baris; penuh/garis/oranye; minggu depan tanpa rencana = "—"), `MapStats`, `MapShareSheet` (judul bisa diubah, toggle nama lomba, Bagikan/Simpan PNG), `RaceJourneyCard` (di bawah evaluasi pada kartu Hasil lomba, `RacePlanView`), `NextRaceMapCard` (Jadwal, sebelum "Semua minggu"; ketuk baris → `setIdx` minggu itu), `TrainingMapSection`/`TrainingMapPanel` (Progres › `peta`, kelompok Volume & kebiasaan; lomba dari program + Jadwal lomba tanpa dobel).
- Atribut tes: `data-map-grid`, `data-map-week`, `data-map-day` + `data-kind` (run/plan/race/empty) + `data-km`, `data-map-week-km`, `data-map-stat`, `data-race-journey`, `data-next-race-map`, `data-training-map`, `data-map-mode`, `data-map-share`, `data-map-canvas`.

## Menu baru (Phase 14Q / Paket Q)

- `HeaderMenu`: kelompok `data-menu-group` today → progress → app. Baris: Kesiapan pagi, Insight, **Peta latihan** (`data-header-menu-peta` → `BottomSheet` berisi `TrainingMapSection bare`), Progres lari, Tampilan (`ViewSwitch` ikon, tidak berubah), Setelan, versi. "Kirim ke widget" (`WidgetSendSheet`) dilepas dari menu; Progres › Widget Android kini memuat `WidgetCard` + `RaceWidgetCard`.
- `src/features/home/menuInfo.ts` (dites di `menuInfo.test.ts`): `readinessLine` (tidur + HRV, cadangan RHR; tanpa skor), `insightLine` (hanya jumlah peringatan), `progressLine` (km bulan berjalan vs `prevToDate`, bulan lalu s.d. tanggal sama), `petaLine` (`buildTrainingMap` 12 minggu + titik Senin–Minggu minggu ini; hari yang belum lewat = null). Semua `null` → baris kecil tidak dirender.
- Atribut tes: `data-menu-sub`, `data-menu-peta-week`, `data-menu-peta-day` (run/none/future), `data-peta-sheet`.

## Beranda baru (Phase 14R / Paket R)

- `DashboardPage`: blok atas tetap — `data-home-top="today"` (`TodayCard`, bila ada program) lalu `data-home-top="race"` (`RaceStatusCard`) — di Ringkas maupun Lengkap, sebelum kartu peringatan lain. Id `race` & `today` masuk `RETIRED` di `homeLayout.ts`: dibuang dari tata letak tersimpan (juga dari daftar tersembunyi), urutan kartu lain tetap.
- `RaceStatusCard` (`src/features/home/RaceStatusCard.tsx`): satu `Card` "Status lomba" berisi `RecoveryCard flat` → `RaceDoneChip flat` → `TaperNote` → `RaceChip flat` (dua yang terakhir hanya di Lengkap; Ringkas memakai `RaceChipsRow`). `data-race-status` = recovery/taper/done/next, `data-race-status-parts` = jumlah bagian. Atribut lama (`data-home-recovery`, `data-home-race-done`, `data-home-race`, `data-taper`) tetap.
- `TodayCard`: `after` = sesi pada tanggal latihan berikutnya, selalu dihitung; baris `data-today-after` / `data-today-next` ("Besok, …" atau "Berikutnya <hari>, …") tampil setelah sesi hari ini atau lari di luar jadwal. `SuggestBox` dipakai bersama untuk saran hari ini & besok.
- `upcomingRecoveryAdjust(w, recovery, daysAhead)` (`modules/plan/adjust.ts`): quality/long yang belum diputuskan dan H+n pada tanggal sesi ≤ masa pemulihan → saran easy 60% (sama dengan hari-H, `source: 'recovery'`). Keputusan disimpan dengan `setAdjustment` seperti biasa; tidak ada sesi yang dipindah tanggal.
- Header Beranda: baris rencana (`data-home-next`) dihapus; selalu total lari (`data-home-totals`).

## Beranda lebih ringkas (Phase 14S / Paket S)

Tiga kartu yang memakan tempat tanpa menambah informasi dirampingkan, plus satu pengingat dilepas.

- **Kondisi lari → Volume lari.** `HomeCards.tsx`: kartu `FitnessCard` Beranda dihapus (grafik 12 minggunya sama dengan grafik Volume). `FitnessStrip` menampilkan 4 angka `FitnessSummary` (rata-rata & lari/minggu 4 minggu, terjauh 8 minggu, pace tipikal; nilai tak diketahui "—") sebagai satu baris di bawah `VolumeCard`, **di luar** tampilan tab, supaya tinggi kartu tetap sama di Mingguan/Bulanan/Tahunan. Tautan *Detail kondisi* → `#runs/progress` (kartu "Kebiasaan lari" di Progres tidak berubah).
- **Tata letak.** `homeLayout.ts`: `fitness` keluar dari `HOME_CARDS` dan masuk `LEGACY` (`fitness → volume`). `migrateLayout` kini menghitung kartu gabungan sendiri sebagai salah satu asal: Volume tersembunyi hanya bila Volume **dan** semua kartu asalnya tersembunyi; posisi = kemunculan pertama (Kondisi lari di atas Volume → Volume naik). Bawaan 8 kartu.
- **Zona HR tanpa zona.** `ZonesCard.tsx`: bila `stats === null` (HR maks belum diketahui) kartu diganti satu baris `data-home-zones="none"` + tautan **Isi HR maks** → `#runs/progress/physio`. Tab periode tidak tampil karena tanpa zona tidak ada isinya. Keadaan lain (ada zona tapi periode tanpa rekaman HR) tetap memakai kartu penuh.
- **Keluarga.** `FamilyHomeCard`: tanpa anggota → baris ringkas (`data-family-row`) dengan tautan Kelola dan `FamilyShareButton pill` (tombol garis "Kirim"; isian nama panggilan muncul di bawah baris bila belum ada nama). Dengan anggota → kartu daftar anggota seperti sebelumnya, tombolnya juga versi garis. `ImportFamilySend` tetap memakai tombol penuh.
- **Pengingat widget.** `WidgetNudge.tsx` dihapus dari Beranda (permintaan pengguna). `runsSinceSent`/`WIDGET_SENT_KEY` tetap (dipakai saat kirim dari hasil import & kartu Widget Android).
- Uji: `layout.test.ts` (migrasi Paket S), `scripts/beranda14s-test.mjs`.

## Jadwal lebih ringkas + AI Consult di header (Phase 14T / Paket T)

- **Urutan `PlanView`:** `ProgramProgress part="alerts"` (paket minggu lomba ≤ 7 hari & review Senin; tidak dirender bila tidak relevan) → peringatan volume ditahan → kartu **minggu ini** → `ProgramProgress part="progress"` → `NextRaceMapCard` → kartu Program (lomba) → Semua minggu → `<details data-plan-rules>` Cara program disusun (dilipat bawaan) → tombol Buat program baru / Hapus.
- **`ProgramProgress` (progress):** satu kartu "Progres & disiplin" — skor disiplin minggu ini, minggu X/N, tujuan, sesi selesai, alasan & tawaran coach (tidak berubah), lalu `WeekBoxes`: per minggu `tercatat/rencana km` (tercatat "—" bila belum ada; > 110% rencana diwarnai peringatan). ≤ 6 minggu berbagi lebar, lebih panjang jadi deret geser dengan minggu ini digulir ke tengah. Minggu lalu, total program, tren, rincian komponen & teks cara hitung di `<details data-discipline-details>`. Atribut data lama (`data-discipline-*`, `data-progress-*`) dipertahankan.
- **Chip atas:** `HealthShortcut chip` & `RaceCalendarShortcut chip` (setengah lebar, `grid-cols-2`). Teks lengkap ada di `title`; teks tampil disingkat (mis. "2 lomba · H-1 …").
- **AI Consult:** `AiConsultButton` (ikon `Sparkles` bulat 44 px) di `data-header-icons` sebelah tombol menu, di header semua halaman. Tab tegak 10S di Beranda dihapus. `ICONS_W` header jadi `pr-[6.5rem]` supaya sapaan tidak tertimpa. Privasi Tanya AI tidak berubah.
- Uji: `scripts/jadwal14t-test.mjs`.

## Format m:ss satu sumber (Phase 14U)

`clock(sec)` di `src/lib/format.ts` membulatkan total detik lebih dulu lalu memecah ke menit:detik (359,6 → "6:00"). Sembilan salinan lokal `fmtPace`/`mmss`/`clock` yang membulatkan detik terpisah (bisa menghasilkan "5:60") kini memakai fungsi ini. Uji: `format.test.ts` (clock) & `streams-test.mjs` (alasan lari progresif tanpa ":60").

## Halaman Lari lebih rapi (Phase 14V)

- **Detail lari** (`RunDetail.tsx`): urutan header → `RunTypeCard` → `Summary` → `RunFeelCard` → rencana → grafik → zona → split → Pola usaha → Kualitas data. `RunTypeCard` tanpa konfirmasi tapi dengan saran = banner (`data-run-type-banner`; Konfirmasi/Ganti terlihat, alasan & dorongan cepat di `<details data-run-type-more>`). Split: semua baris tetap di DOM, baris ke-6 dst `hidden` sampai `data-splits-more`. `FoldCard` (`<details data-fold>`) untuk Pola usaha (hint negative/positive split) & Kualitas data (hint lencana keyakinan).
- **Label keyakinan**: `ConfidenceBadge lang="id"` → Tinggi/Sedang/Rendah/Kurang data (`CONFIDENCE_ID`), dipakai untuk data lari. Analisa video tetap memakai label spesifikasi High/Medium/Low.
- **Riwayat** (`RunsPanel.tsx`): `matchRun()` & `runMeta()` di `modules/activities/runList.ts` (cari semua kata di nama tampilan/asli, tanggal ISO, "13 Des", bulan, jenis; subjudul tanpa km bila nama sudah memuat jarak). Hapus riwayat lari: `ClearRuns` di `DataCard` (Setelan › Cadangan); `#settings/backup` menggulir ke bagian itu.
- **Progres** (`ProgressView.tsx`): `GROUPS` Performa → Fisiologi & beban → Volume & kebiasaan → Bagikan & target; ‹ › detail mengikuti urutan menu.
- **Ringkasan**: tab "Ringkasan"; `RecapCard compact` menampilkan strip 3 angka (`data-recap-strip`) sampai "Lihat detail".
- Uji: `scripts/lari14u-test.mjs` (30 cek), `runList.test.ts`.

## Halaman Latihan lebih rapi (Phase 14W)

- **Tab** (`TrainingPage.tsx`): `plan | strength | journal | tools`. Rute `form`, `metronome` & `tools` → tab Alat aktif; `tools` = `ToolsHub` (`features/tools/ToolsHub.tsx`, `data-tool`), `form`/`metronome` = panel alat + `ToolBack` ("← Alat / judul").
- **`FoldCard`** dipindah ke `components/ui/FoldCard.tsx` (dipakai detail lari & Metronom; `data-*` diteruskan ke `<details>`).
- **Strength** (`StrengthPanel.tsx`): urutan WeekCard → StartCard → PreventionCard (baris: gambar 44×40 kiri, nama, ±menit · terakhir) → Library → Riwayat|Progres. `Library` beranda: favorit + tombol `data-lib-browse`; grid kategori baru tampil setelah ditekan.
- **Jurnal** (`JournalPanel.tsx`, `CheckinHistory.tsx`): kartu "Check-in pagi" (tombol `data-checkin-today` "Isi hari ini"/"Ubah hari ini") & "Catatan per lari" — baris `data-journal-todo` = lari terbaru ≤ 7 hari tanpa catatan (Isi → EntrySheet dengan `activityId`), tombol `data-journal-new` di bawah daftar.
- **Metronom**: `FoldCard` `data-metro-fold="sound|run"`, hint dari setelan tersimpan.
- Uji: `scripts/latihan14w-test.mjs` (18 cek).

## Halaman Video lebih rapi (Phase 14X)

- **`latestVsPrevious(list)`** (`modules/progress/compare.ts`): sesi terakhir bermetrik vs sesi sebelumnya dengan sisi kamera sama (cadangan: sudut pandang sama). Memakai `compareSessions` → delta hanya bila melebihi variasi gabungan & resolusi minimum; Low/Insufficient tidak dibandingkan. Tanpa pembanding → `prev: null`.
- **`LatestCompare`** (`features/progress/LatestCompare.tsx`, `data-latest-compare="prev|none"`, `data-delta`) menggantikan `home/VideoCards` (LatestBiomechanics/TechniqueTrend, dihapus).
- **`StartSteps`** (`features/progress/StartSteps.tsx`, `data-start-steps`): tampil bila belum ada sesi; langkah pasang model memakai `aiStore`, hilang bila sudah terpasang.
- **`SessionHistory`**: urutan HistoryNav → tombol → AiInlineOffer → LatestCompare → filter (`data-session-filters`, satu baris) → daftar (baris tanpa ikon/nama file).
- **`SessionReport`**: `Section` tanpa nomor (atribut `data-section` tetap); Ringkasan = tiles → `NextFocus` (`data-next-focus`) → tautan `#training/form` (`data-report-runform`) → `FoldCard` `data-report-fold="detail|quality|notes"`; `beforeprint` membuka semua lipatan.
- **`capsSummary`** (`modules/video/capabilities.ts`) untuk satu baris di `VideoPicker`; detail `capsText` di `<details data-picker-caps>`.
- Uji: `scripts/video14x-test.mjs` (18 cek), unit `progress.test.ts` (+4), `loader.test.ts` (+1).

## Setelan lebih rapi (Phase 14Y)

- **`CardBare`** (`components/ui/Card.tsx`): context; bila `true`, `Card` hanya merender isinya (tanpa bingkai & judul). Dipakai agar kartu lama (Profil, Kunci, Zona waktu, Tema, Model AI, Tanya AI, Data & cadangan, Cek kesehatan data) bisa ditaruh di dalam baris tanpa ditulis ulang.
- **`SettingFold` / `SettingLink` / `SettingGroup`** (`features/settings/SettingFold.tsx`): baris `<details data-setting-fold={id}>` dengan nilai di kanan (`data-setting-value`).
- **`DataStatusCard`** (`features/settings/DataStatusCard.tsx`, `#settings-backup`, `data-settings-status` = jumlah tindakan | `ok`): DataCard (bare) + baris persisten (`data-persist-request`) + DataHealthCard (bare) + terpakai. Jumlah tindakan = cadangan (ada lari & belum/ >14 hari) + persisten tidak aktif + temuan `warn` Cek data (selain `backup`). `loadDataHealth` diekspor dari DataHealthCard.
- **`DataDangerZone`** (`features/backup/DataCard.tsx`, `data-danger-zone`): ClearRuns + Hapus semua (sheet konfirmasi sama), di lipatan `data-setting-fold="hapus"`.
- **SettingsPage**: `#settings/<id>` membuka `<details>` dengan id itu lalu menggulir; `backup` → Status data. AttentionBanner dihapus (dilebur ke Status data).
- **RaporCard**: rapor hanya dipakai bila `rapor.ym === ym` (sebelumnya label bulan lama sempat tampil saat bulan baru dibaca).
- Uji: `scripts/settings14y-test.mjs` (21 cek).

## Kesehatan lebih rapi (Phase 14Z)

- **`features/health/origin.ts`**: `setHealthOrigin('settings'|'training')` / `healthOrigin()` (sessionStorage). Diisi saat membuka Kesehatan dari Setelan (`SettingLink onClick`) atau pintasan Latihan; `App` mengembalikannya ke `training` begitu rute bukan `health`/`settings`. Dipakai HealthPage (tombol kembali) & BottomNav (Kesehatan dari Setelan → Beranda menyala).
- **HealthPage**: `tabStatus()` → teks singkat per tab (`data-health-tab-status`) dari `checkupDue`, `parqDue`/`parqHasYes`, `isActive`. Eyebrow dihapus.
- **CheckupOverview/Detail**: `Disclaimer` = `<details data-health-disclaimer>` satu baris; isi teks sama.
- **CheckupEditor**: state `openG` (awal `vital`, `anthro`; dikendalikan `onToggle`), tidak lagi `open={n > 0}`. Kotak `data-checkup-search` (≥2 huruf, tanpa aksen) → `data-search-result` membuka kategori, menggulir & memfokuskan kolom. Saat simpan gagal, kategori item yang salah dibuka.
- **ParqPanel**: "Kondisi berubah? Isi ulang" bergaris; "Isi PAR-Q+" (belum pernah) tetap tombol utama.
- Uji: `scripts/health14z-test.mjs` (20 cek).

## Menu header lebih jelas (Phase 15A)

- **`modules/insights/home.ts`**: `REMINDER_IDS` (`checkup-none`, `parq-none`, `backup`), `groupInsights()` → `{ attention, info, reminders }` (attention = tone `warn` di luar pengingat), `reminderLabel()` (label pendek satu baris).
- **HeaderMenu**: badge `data-header-menu-badge` = `attention.length` (tidak tampil bila 0); titik `data-header-menu-dot` & baris versi dihapus; ikon `Menu`. Baris Insight → "Perlu perhatian" + judul (`insightLine(insights, hasRuns)`); tanpa lari, Insight/Peta/Progres menulis `NEEDS_RUNS`.
- **InsightList**: tiga grup `data-insight-group` (`attention`, `info`, `reminders`); pengingat = `li[data-reminder]` satu baris dengan link (Kesehatan / Setelan › Status data). Isi kartu & label keyakinan tidak berubah.
- Insight `backup` menaut ke `#settings/backup`.
- Uji: `scripts/menu15a-test.mjs` (14 cek).

## Tanya AI lebih nyaman (Phase 15B)

- **`modules/coach/context.ts`**: `contextSummary(ctx)` → baris `{ id, label, detail }` dalam bahasa biasa, dibuat dari blok JSON yang sama persis dengan yang dikirim (`JSON.parse(contextText)`); bagian kosong dilewati.
- **DataPreviewSheet**: ringkasan `data-coach-summary` di atas, daftar "Tidak dikirim", lalu `<details data-coach-raw>` berisi JSON mentah (`data-coach-preview`) + perkiraan token.
- **CoachPage**: `retry()` membuang pasangan tanya/jawab gagal terakhir lalu mengirim ulang pertanyaan yang sama (`data-coach-retry`; tidak untuk "Dihentikan."); `data-coach-chips` (contoh pertanyaan yang belum ditanya, saat kolom kosong); `CopyButton` (`data-coach-copy`); `data-coach-total` (jumlah `costUsd`). Layar belum aktif menaut ke `#settings/coach`.
- Permintaan ke API, model, prompt caching & fallback tidak berubah.
- Uji: `scripts/coach15b-test.mjs` (12 cek, API dipalsukan).

## Pindah menu tidak macet (Phase 15C)

- **Masalah**: `AppHeader` memberi `key` per rute (supaya popup tertutup saat pindah menu), jadi `HeaderMenu` dipasang ulang tiap tap menu dan `useWidgetLine` menjalankan `loadWidgetSummary` lagi (semua aktivitas + semua rekaman, klasifikasi tiap lari). Dengan ratusan lari berekaman → long task ±1 dtk per pindah menu di HP kelas menengah.
- **`modules/storage/useSharedLiveQuery.ts`**: live query bernama yang dibagi semua komponen dan hasilnya disimpan; komponen yang dipasang ulang langsung memakai hasil terakhir. Dihitung ulang hanya bila data IndexedDB terkait berubah, `key` berubah (tanggal) atau "Muat ulang"; langganan dilepas 60 dtk setelah pemakai terakhir hilang. Dipakai `useWidgetLine`.
- **Cache per rekaman**: `analyzeStream` dan `classifyRun` di-memo dengan `streamSig(s)` (aktivitas, mulai, jumlah titik, nilai akhir & tengah) — `memoCache` FIFO 3000 entri. Beranda, widget, prediksi, fisiologi dll. tidak lagi menganalisis rekaman yang sama masing-masing. Hasil diperlakukan read-only.
- Uji: `scripts/perf15c-test.mjs` (400 lari sintetis, CPU 2×; gagal di kode lama, lulus di kode baru).

## Buka aplikasi lebih cepat (Phase 15D)

- **`realignActivityDates`** (dipanggil di `main.tsx` saat dibuka): dulu `toCollection().modify()` dalam transaksi rw — Dexie membaca semua lari per kunci (`getMany` → ratusan `get`) sambil mengunci tabel `activities`, sehingga semua live query Beranda menunggu. Kini `toArray()` sekali (tanpa kunci), lalu transaksi rw hanya untuk lari yang tanggalnya memang salah (biasanya tidak ada).
- **`dayIntensities`**: baseline 14 hari membandingkan tanggal "yyyy-mm-dd" sebagai teks, bukan `Date.parse` untuk tiap pasangan hari.
- **`timeInZones`** di-memo per `streamSig` + batas zona + HR maks.
- **`streamSig`** kini merangkum ±32 titik contoh (jarak, HR, cadence, bergerak) jadi satu angka, bukan satu titik tengah — rekaman dengan panjang & nilai akhir sama tapi isi berbeda tidak lagi berbagi cache.
- Uji: `perf15c-test.mjs` menambah cek "buka aplikasi tidak membaca lari satu per satu" (kode lama 403 baca, kini 0).

## Bulatan peta latihan bisa diketuk (Phase 15E)

- `modules/activities/duplicates.ts`: `runWindow` (mulai + waktu total, lalu waktu bergerak), `overlaps` (tumpang tindih ≥ 60 dtk; tanpa durasi → jam mulai ≤ 2 mnt), `overlappingIds`. Pelengkap `sameRun` saat impor (mulai ≤ 2 mnt & jarak ≤ 5 %): lari yang bergeser lebih jauh tetap lolos impor, jadi ditandai di sini — tidak pernah dihapus otomatis.
- `buildTrainingMap`: tiap `MapDay` kini punya `runs` (jumlah lari) dan `dupe`. `activities` boleh tanpa id/jam (tanda dobel lalu tidak dihitung).
- `MapGrid({ onDay })`: bulatan lari/lomba/rencana jadi `<button>`; titik hari kosong tetap `<span>`. Tanda pojok `data-map-badge="2" | "dupe"`. Bila `onWeek` dan `onDay` sama-sama ada (Jadwal), hanya angka km kanan (`data-map-week-open`) yang membuka minggu.
- `useMapDaySheet` (`features/trainingmap/MapDaySheet.tsx`): memakai `DaySheet` + data kalender Beranda (`useHomeData`), jadi tidak ada muatan data baru. Jumlah lari hari yang terbuka dibandingkan saat render: turun → catatan `data-map-deleted`; jadi 0 → popup ditutup. ‹ › ke hari lain tidak dihitung sebagai hapus.
- `DaySheet`: bila ≥ 2 lari, tiap lari menampilkan jam mulai–selesai (`data-day-run-time`); lari yang tumpang tindih memunculkan peringatan `data-day-dupe`.
- Uji: `duplicates.test.ts`, `map.test.ts` (runs/dupe), e2e `scripts/peta15e-test.mjs` (23 cek); `peta-test` kini mengetuk angka km untuk pindah minggu.

## Peta latihan: warna per jenis lari (Phase 15F)

- `modules/trainingmap/map.ts`: `RunCat` (`easy | other | quality | race | unknown`), `CAT_COLOR`, `runCat(RunType)`, `planCat(PlanWorkout)`. Sehari beberapa lari → kategori paling berat (race > quality > other > easy > unknown).
- `buildTrainingMap({ typeOf })`: `MapDay.cat`, `planCat`, `missedKm`; `MapWeek.easyPct` (km easy ÷ km lari non-lomba; null bila km jenis-tak-diketahui > separuh) dan `missed`. Terlewat memakai `effectiveStatus` Jadwal (`plan/track.ts`) — pencocokan rencana ↔ lari hanya di tanggal yang sama, jadi lari yang pindah hari ditandai Selesai/Lewati di Jadwal.
- `bubbleScale(km)` kini 3 tingkat (0,48 / 0,72 / 1) — tidak lagi bergantung `maxKm`.
- `useRunTypeOf` (`features/trainingmap/MapDaySheet.tsx`): jenis dari konfirmasi pengguna → jenis yang ditetapkan `runTypes` → saran rekaman bila keyakinan bukan rendah; selain itu null (abu-abu). Data diambil dari kalender Beranda (`useHomeData`), tidak ada muatan baru.
- `MapGrid`: `data-kind = race | run | plan | missed | empty`, `data-map-cat`, `data-map-race="done|future"` (ikon `Flame`), `data-map-week-sub="missed|easy|plan"`. `draw.ts` (gambar share) memakai warna & ikon yang sama + legenda.
- `DaySheet`: sesi terlewat tampil sebagai `data-day-item="missed"` dengan arahan Selesai/Lewati di Jadwal.
- Uji: `map.test.ts` (kategori, paling berat, % santai, terlewat), e2e `scripts/peta15f-test.mjs` (22 cek); `peta-test` memeriksa ikon api lomba.



## Pencocokan lintas hari & isi jenis lari sekaligus (Phase 15G)

**Pencocokan (`modules/plan/track.ts` · `matchWorkouts`)** — tahap 1 tetap sama tanggal. Tahap 2 (baru): lari di tanggal yang
tidak punya rencana lari sendiri (sesi non-strength yang tidak dilewati) dicocokkan ke sesi lari ±1 hari yang belum punya
pasangan dan masih terbuka (`status: 'planned'`, bukan lomba/strength, bukan istirahat dari mode minggu/penyesuaian, tanpa
`noAutoMatch`). Lari diproses urut tanggal; tiap lari dipakai untuk satu sesi saja. Bila ada 2 kandidat, jenis lari yang
dikonfirmasi dan cocok dengan jenis sesi didahulukan (easy/recovery ↔ easy/strides, long ↔ long, tempo/interval/fartlek ↔
quality), lalu sesi yang lebih dulu. `WorkoutMatch` mendapat `runDate` + `activityId`.

Semua pemakai `matchWorkouts` (Jadwal, TodayCard, status program, Beranda, Rapor, ringkas) otomatis ikut. Peta latihan
(`trainingmap/map.ts`) kini memakai `matchWorkouts` untuk menentukan "terlewat", dan `DaySheet` juga (item `moved` /
`moved-in`). Data lama tidak dimigrasi: minggu yang sudah lewat dihitung ulang dengan aturan baru saat dibuka.

**Batalkan pencocokan** — `PlanWorkout.noAutoMatch?: true` (`setNoAutoMatch`), ikut backup/validasi. Hanya mematikan
pencocokan lintas hari untuk sesi itu; pencocokan sama tanggal dan Selesai/Lewati manual tidak terpengaruh.

**Isi jenis sekaligus (`features/activities/UntypedRuns.tsx`)** — "belum diketahui" = belum dikonfirmasi dan tidak punya saran
dari rekaman (`calendar.types` kosong; sama dengan abu-abu di peta). `UntypedRunsLink` tampil di ketiga kartu peta dan di Lari ›
Riwayat; hilang bila tidak ada. Daftar dibekukan saat dibuka (id per rentang) supaya baris tidak pindah/hilang saat diisi;
pilihan langsung disimpan lewat `setRunType` (sama dengan popup hari). Tidak ada tebakan: lari tanpa rekaman tidak punya data
yang cukup untuk menyarankan jenis.

Uji: `crossday.test.ts` (6), `scripts/cocok15g-test.mjs` (25 cek). `peta15f-test.mjs` diberi rencana di hari lari agar
skenario "terlewat"-nya tetap valid di bawah aturan baru.


## Beranda Ringkas: Zona HR 30 hari, tantangan naik, cincin di samping (Phase 15H)

- `DashboardPage` (Ringkas): urutan isi = Tantangan (`ChallengeStrip`) → `WeekStripCard` → `WeekTiles` → `ZonesMini` → statistik
  lengkap. `RaceChipsRow` tidak lagi dipakai di Beranda (komponen tetap ada). Karena chip hilang, `RaceStatusCard` kini selalu
  `showNext` (lomba berikutnya + taper) di kedua tampilan; `TaperNote` terpisah di Ringkas dihapus agar tidak dobel.
  `NoRaceHint` hanya muncul bila tidak ada lomba sama sekali.
- `ZonesMini` (`features/home/ZonesCard.tsx`): memakai `zoneStats.periods.month` (30 hari bergulir) yang sama dengan kartu Zona HR
  Lengkap — angka Mudah identik. Tanpa `cur` → "—" + alasan (tidak ada lari / hanya HR rata-rata / tanpa rekaman HR); `stats`
  null → baris "Isi HR maks". Ketuk → Lari › Progres › Zona & fisiologi.
- `ChallengeStrip`: satu baris per tantangan; sisa hari dari tantangan pertama yang belum selesai; baris "perlu rata-rata x km/hari"
  hanya untuk tantangan km yang belum tercapai. Kartu Lengkap (`ChallengeCard`) tidak berubah.
- `WeekTiles`: cincin 44 px di kiri, angka 26 px; target tanpa satuan ("/ 20") dan satuan di label ("km minggu ini").

Uji: `scripts/beranda15h-test.mjs` (16 cek). `ringkas14a`, `beranda14r`, `menu14e` disesuaikan (chip lomba → Status lomba).


## Beranda Ringkas v2 & legenda peta simpel (Phase 15I)

- Tampilan Beranda kini **per sesi**: `features/home/homeView.ts` (`useHomeView`, `setHomeView`) menyimpan pilihan di
  `sessionStorage` (`rt40-home-view`). Bawaan `compact`, jadi aplikasi selalu dibuka di Ringkas; muat ulang di tab yang sama
  tetap mempertahankan pilihan. Setelan `homeView` di database tidak dibaca/ditulis lagi (kunci di cadangan lama diabaikan
  dengan aman). Uji e2e lama memakai Lengkap lewat `context.addInitScript` yang mengisi `rt40-home-view=full` bila kosong.
- `DashboardPage`: di Ringkas, `RaceStatusCard` hanya dirender bila ada `recovery` atau `taper`, dan tanpa `raceDone`/lomba
  berikutnya (lomba berikutnya sudah di kartu minggu). `TodayCard compact` menyembunyikan `data-today-next` & `data-home-program`;
  kotak saran penyesuaian tetap tampil. `BackToCompactLink` (`data-home-back-compact`) di akhir tampilan Lengkap.
- `homeData` memanggil `loadProgramStatus(today)` → `discipline { score, verdict }` (sama dengan baris program di Latihan hari
  ini). `WeekTiles` dengan program: 3 kotak (km · sesi · disiplin), angka di dalam cincin 64 px, label di bawah; skor null →
  "—". Tanpa program: 2 kotak polos seperti sebelumnya.
- `MapLegend({ map, plan })`: `mapSymbols()` mengumpulkan simbol yang ada di peta (jenis lari, lomba, rencana, terlewat);
  baris ringkas `data-map-legend-short` + tombol `data-map-legend-info` membuka `data-map-legend-full` (semua warna, tanda
  "2"/"!", ukuran, cara ketuk). Petunjuk "Ketuk bulatan" pindah ke panel ini.

Uji: `scripts/ringkas15i-test.mjs` (18 cek). Disesuaikan: `beranda15h`, `ringkas14a`, `beranda14r`, `menu14e`, `peta15e`, `peta15f`.


## Ringkas v3: tantangan interval/tempo, cincin berwarna, lingkaran hari (Phase 15J)

- `modules/tantangan`: jenis `quality` ("Sesi interval/tempo"). `ChallengeRun` membawa `quality` & `typed`; nilai = jumlah lari
  `quality` di bulan itu. Usulan target hanya dari riwayat sesi kualitas yang tercatat (tanpa riwayat → tanpa usulan).
  `untypedInMonth()` menghitung lari yang belum bisa dinilai.
- `features/tantangan/load.ts` `challengeRuns()`: `quality` = `runType` interval/tempo/fartlek (dikonfirmasi pengguna; saran GPX
  tidak dipakai) **atau** `activityId` hasil `matchWorkouts` pada sesi `kind: 'quality'` (termasuk cocok lintas hari 15G);
  `typed` = punya `runType` atau cocok ke sesi Jadwal. Dipakai `homeData` (Beranda) & `loadChallenges` (halaman Tantangan).
- `ChallengeStrip` tanpa baris `perDay`; `ChallengeManager` menampilkan `data-challenge-untyped` bila ada tantangan `quality`.
- `ringkasWeek` menambah `dueKm` & `dueSessions` (sesi lari sebelum hari ini berstatus done/missed). `ringTone(v, max, due)`:
  ≥ 100% ok · ≥ 50% warn · selain itu bad bila `v < due`, idle bila belum tertinggal. `disciplineTone(score)` 80/50.
  `WeekTiles` memberi `data-tone` & kelas `stroke-ok|warn|bad|ink-3`; angka 16 px, cincin 5 px.
- `WeekStripCard`: legenda dihapus; `CIRCLE` per status dibedakan bentuk & warna, terlewat diberi tanda ✕
  (`data-ringkas-missed-mark`). Arti tiap hari tetap di `aria-label`.

Uji: `scripts/ringkas15j-test.mjs` (16 cek); unit `tantangan.test.ts` (+3) & `ringkas.test.ts` (+2).


## Analisa video: cek cepat, sambung ke lari, rekam ulang (Phase 15K)

- `modules/pose/quickCheck.ts`: `runQuickCheck()` seek 12 titik tersebar di segmen (`quickTimes`) dengan elemen `<video>`
  tersendiri, pose mode gambar (`detect(..., independent=true)`), frame tidak disimpan. `evaluateQuick()` (murni):
  pose ≥ 80% ok / ≥ 50% warn / bad; pergelangan kaki hilang > 30% bad, > 10% warn; kepala hilang > 10% warn; tinggi pelari
  < 30% frame warn; rasio bahu/batang tubuh vs sudut pilihan (`SIDE_MAX_RATIO`, `FRONTAL_MIN_RATIO`, sama dengan mesin
  biomekanika) → bad bila tidak cocok; segmen < 3 dtk warn. `studio.startPose({ skipQuick })`: overall 'bad' → sesi tidak
  dibuat, `quick.result` ditampilkan (`QuickCheckList`, `data-quick-blocked`); cek gagal teknis → analisa penuh tetap jalan.
- `Session.recordedAt` (jam video dari `mvhd` + awal segmen) & `Session.run: SessionRun` (salinan angka saat disambung).
  `modules/progress/videoRun.ts`: `runCandidates`, `minuteStats` (±30 dtk, hanya titik bergerak), `runSnapshot`
  ('minute' | 'average'), `paceGap`, `cadenceCheck` (≤ 5%). UI `features/report/LinkedRun.tsx`.
- `latestVsPrevious` melewati sesi bersudut sama dengan `paceGap > PACE_GAP_MAX (20)`; `skippedPace` hanya sesi yang lebih
  baru dari pembanding terpilih. Pace tidak diketahui → perilaku lama.
- `modules/progress/focus.ts`: `focusOf` (= improvements[0] bila data memadai), `rerecordReminder` (≥ 28 hari, belum ada sesi
  baru bersudut sama, tidak ditutup — setelan `video.rerecordDismissed`), `focusProgress` (resolved / still / unknown).
  UI `RerecordCard` (halaman Video) & `FocusBlock` di `LatestCompare`.

Uji: `scripts/video15k-test.mjs` (21 cek, termasuk cek cepat nyata pada fixture tanpa orang); unit `progress/video-plus.test.ts` (16).
Skrip video klip (pose/bio/report/qa) diberi `passQuick()` agar tetap menguji analisa penuh.


## Audit konsistensi angka (Phase 15L)

- Aturan bersama: **km** = jumlah `distanceKm` lari bertanggal ≤ hari ini (semua jenis lari, termasuk trail/virtual);
  **jumlah lari / hari lari** = hanya lari berjarak > 0 (`hasKm` di `training/fitness.ts`). Lari tanpa jarak tetap
  tercatat (riwayat, pencocokan jadwal), hanya tidak dihitung sebagai "lari" di angka volume.
- `PhysioInput.maxHr` / `PredictInput.maxHr`: HR maks dari Setelan (null → perkiraan dari data per tanggal). Semua pemanggil
  `predict`, `estimateVdot`, `raceTiles`, `predictionSeries` mengisinya, jadi tingkat usaha, keyakinan & rentang sama di semua halaman.
- `activities/duplicates.ts` `dupeDates()`: tanggal dengan lari yang jamnya tumpang tindih (365 hari) → baris peringatan di kartu Volume.
- `modules/training/consistency.test.ts`: satu set data, semua kartu harus memberi angka yang sama.

## Riwayat angka dari jam (Phase 15M)

- **Data:** `PhysioSettings.watchLog?: WatchEntry[]` (`{id, date, vo2, ltHr, ltPace, late?, seed?}`), disimpan di setelan `physio`, jadi otomatis ikut Export JSON, impor, dan backup Drive. Validasi `validWatchLog` (rentang sama dengan isian, minimal satu angka, maks 300 catatan) — cadangan rusak ditolak lewat `validPhysio`.
- **Logika** (`modules/physio/watchLog.ts`, murni & teruji): `seedLog` (angka lama → catatan pertama, tanggal LT bila ada), `recordWatch` (dipanggil saat simpan di PhysioSheet: angka sama → tidak dicatat; hari yang sama → catatan hari itu diganti, kecuali catatan seed/diisi belakangan), `addLate`/`removeEntry`, `seriesOf`, `deltaOf` (perubahan dari nilai berbeda sebelumnya), `monthChange` (Rapor: nilai terakhir sebelum bulan vs terakhir di bulan itu).
- **Zona HR tidak berubah:** tetap memakai `zeppVo2`/`zeppLt` terbaru. Menghapus catatan riwayat tidak mengubah angka yang dipakai.
- **UI:** `features/physio/WatchCard.tsx` di Profil fisiologis (menggantikan baris "Angka jam (Zepp)"): tile + perubahan (LT pace turun = lebih cepat = hijau), grafik tangga berbasis tanggal (VO2max jam vs VDOT app per akhir bulan, tab LT HR & pace terbalik), sheet riwayat.
- **Rapor:** baris `watch` di bagian Kebugaran, hanya bila ada catatan di bulan itu dan angkanya berubah.
- **Uji:** `watchLog.test.ts`, `scripts/watch15m-test.mjs` (seed, simpan, ganti hari sama, tab LT, tambah/hapus, Rapor, Export JSON).

## Audit relasi nilai antar halaman (Phase 15N)

Loader semua halaman (Profil fisiologis, Beranda, Widget/Ringkasan progres, Rapor, Rekap, Beban, Tanya AI, prediksi) dijalankan dengan data sintetis yang sama lalu dibandingkan. km/lari/hari, zona HR, HR maks/istirahat, LTHR, VDOT, prediksi 5K–21K sudah sama. Perbaikan:

- **Volume vs bulan sebelumnya** (`streams/monthly.ts` `loadCheck`): bulan yang memuat lari pertama dihitung km/minggu sejak tanggal lari pertama; < 14 hari data → bulan itu dilewati. Rapor & Beranda menulis jumlah bulan pembanding yang sebenarnya (`baseMonths`).
- **Prediksi Kejar PB** (`insights/home.ts` `racePrediction`) menerima `maxHr` Setelan (Beranda via `buildHome`, ubin Progres via `loadRacePrediction`) — sama dengan ubin 5K/10K.
- **Pace ambang ikut sumber LTHR** (`physio/watchLog.ts` `watchValueAt`): bila LTHR jam yang dipakai dan ada pace ambang jam, Widget/Ringkasan progres (`lt.src = 'jam'`) dan grafik tren memakai riwayat angka jam (pembanding bulan lalu = angka jam per akhir bulan lalu); selain itu 89% VDOT seperti sebelumnya.
- **Target hari lari** (`widget/summary.ts` `weekTargetFor`): jumlah hari lari program aktif (1–7), bawaan 5 — dipakai streak Beranda/Widget dan konsistensi Rapor (`RaporInput.weekTarget`).
- **Istilah**: "Minggu aktif beruntun" (≥ 1 lari; Rekap & Battle) dibedakan dari streak target hari lari.
- **Widget** menghitung titik "keras" dengan RPE jurnal (sama dengan kalender Beranda).
- Uji: `consistency.test.ts` (blok 15N), `scripts/audit15n-test.mjs`.

## Tren check-in pagi (Phase 15O)

`modules/checkin/trend.ts` `checkinTrend(checkins, key, today, span, hardDays)` — murni, tanpa DB:

- **Rata-rata 7 hari** per hari (≥ 4 nilai dalam 7 hari), **kisaran normal** = rata-rata ± 1 SD dari 60 hari sebelum 7 hari terakhir (≥ 20 nilai; SD minimum 1 bpm/ms atau 15 menit tidur).
- **Hari tidak biasa** memakai `readinessSummary` (baseline 7 hari, aturan RHR +5 bpm, HRV −15%, tidur −45 menit) — sama dengan kartu kesiapan.
- **Hari keras** dari `dayIntensities` (mark `hard`), dimuat di `features/checkin/trendLoad.ts` dengan zona, RPE jurnal dan jenis lari yang sama dengan kalender Beranda.
- **Kalimat analisa**: posisi rata-rata 7 hari vs kisaran; 30 hari terakhir vs 30 hari dua bulan sebelumnya (ambang RHR 2 bpm, HRV 3 ms, tidur 15 menit); pagi sesudah hari keras vs pagi lain (≥ 4 vs ≥ 10 pagi dalam 60 hari; HRV ≥ 5%, RHR ≥ 2 bpm); tidur < 6 jam ≥ 3 malam dalam 14 hari.
- **Keyakinan**: tinggi bila kisaran ada dan ≥ 24 dari 30 hari terisi, sedang ≥ 14, selain itu rendah. Saran ("sesi berat boleh diganti easy") hanya muncul bila keyakinan bukan rendah dan arahnya memburuk. Tidak ada skor gabungan, tidak ada diagnosis.
- UI: `features/checkin/CheckinTrendCard.tsx` (SVG, `data-checkin-trend`, `data-trend-*`), di Latihan › Jurnal (di atas Riwayat check-in) dan Lari › Progres (`checkin`).
- Uji: `modules/checkin/trend.test.ts`, `scripts/checkin15o-test.mjs`.

## Fondasi penyesuaian adaptif (Phase 15P tahap 1)

Audit sebelum 15P menemukan tiga modul yang membaca sesi rencana mentah sehingga saling bertentangan: mengikuti saran "istirahat" dihitung sebagai sesi kunci terlewat (minggu depan ikut ditahan), long run yang dipendekkan sesuai saran memotong skor resep disiplin, dan detail lari membandingkan easy run hasil saran dengan pita tempo. Tahap 1 menyatukan sumbernya.

- `modules/plan/effective.ts` — `effectiveWorkout(w, week)`: saran yang **dipakai** (`adjustment.decision === 'applied'`) diterapkan ke salinan sesi — `rest` → Istirahat (tanpa jarak, bukan sesi kunci), `shorten` → jarak saran, `easy` → Easy run (pace/HR dari easy run minggu itu, bukan sesi kunci). `isRestLike` = edit istirahat atau saran istirahat yang dipakai. `effectiveAll` untuk satu daftar.
- Pemakai: `weekSummaries` & `evaluateHold` (kepatuhan & sesi kunci terlewat dari sesi efektif; batas kenaikan ±10% tetap memakai rencana awal sebagai progresi program), `weekDiscipline`, `weeklyTargetVs`, `RunDetail` (pasangan target vs real).
- Penahanan volume: `useAutoRepace` (dipasang sekali di App) kini menjalankan repace **lalu** `evaluateHold` pada hasilnya dan menyimpan sekali (`saveHold`) — tidak ada dua penulis rencana yang saling menimpa. Efek di `PlanPanel` dihapus. `PlanHold.orig` menyimpan jarak asli sesi yang dikecilkan; `undoHold(plan, workouts, week)` memulihkannya (hanya sesi yang masih direncanakan dan belum disesuaikan/diedit) dan menandai `undone: true`, sehingga minggu itu tidak ditahan ulang (minggu sudah ada di `evaluatedWeeks`). Banner Jadwal menyembunyikan penahanan yang dibatalkan. Validasi backup menerima `orig`/`undone` opsional.
- Saran harian: `suggestAdjustment(w, checkins, today, recovery, signals)` menerima `signals = { readiness, loadRatio }`. Urutan prioritas: nyeri → masa pemulihan lomba → rasa badan dari check-in (lelah/pegal ≥ 4, tidur < 6 jam) → sinyal. Sinyal hanya untuk sesi berat (quality/long): ≥ 2 metrik pagi tidak biasa menurut `readinessSummary` (aturan & baseline 7 hari yang sama dengan sheet Kesiapan pagi; keyakinan bukan rendah), atau rasio beban `acwr` > `ACWR_HIGH` (1,5; keyakinan bukan rendah — angka yang sama dengan "Perlu perhatian"). Saran bersumber sinyal diberi `source: 'signals'` dan label "Saran dari kesiapan pagi & beban". Satu metrik tidak biasa tidak mengganti sesi; TodayCard menampilkan teks status Kesiapan pagi yang sama sebagai catatan. TodayCard memuat check-in 8 hari terakhir; `loadRatio` dikirim dari `homeData`.
- Tes: `modules/plan/effective.test.ts` (sesi efektif, tanpa penahanan palsu setelah mengikuti saran, skor resep penuh untuk long yang dipendekkan, kembalikan penahanan + validasi backup, sinyal pagi/beban), e2e `scripts/fondasi15p-test.mjs`.
- Tahap 2: lihat bagian berikut.

## Keputusan mingguan dari effort (Phase 15P tahap 2)

Menggantikan penahanan volume otomatis (`evaluateHold` tidak lagi dipanggil aplikasi; tetap diekspor untuk tes). Sumber: `modules/plan/verdict.ts`.

- **Dasar minggu** — `weekBasis` (track.ts, dipakai bersama penahanan lama): kepatuhan minggu lalu terhadap sesi efektif, level volume sebelumnya (rencana awal), sesi yang boleh diubah (`adjustableOf`), atau alasan `skip` (minggu pertama program, taper/lomba/pemulihan, tanpa data lari minggu lalu).
- **Sinyal** — `weekSignals(input, prevWeek)` menghasilkan 5 `VerdictSignal` `{ key, heavy (null = tanpa data), value, detail, cov, partial? }`:
  - `load`: `acwr` di akhir minggu lalu, berat bila > 1,3 (keyakinan bukan rendah). Saran harian tetap memakai 1,5 (`ACWR_HIGH`).
  - `rpe`: RPE jurnal (`rpeByDate`, per id lari atau tanggal) untuk sesi kunci quality/long yang selesai; berat bila RPE − batas atas `rpeTarget` ≥ 2. Target: easy/long/strides 3–4, interval 7–8 (effort diakhiri teks interval — bisa berawalan "HR x–y bpm · "), quality lain 6–7.
  - `hr`: HR rata-rata lari vs `hrBpm` sesi kunci; berat bila > batas atas + 5.
  - `morning`: `checkinTrend` HRV & RHR di akhir minggu lalu — rata-rata 7 hari vs kisaran 60 hari (aturan kartu Tren check-in, bukan baseline 7 hari Kesiapan pagi); berat bila HRV di bawah kisaran atau RHR di atas. Cakupan "x dari 7 pagi terisi" (sebagian bila < 6).
  - `easy`: easy run efektif yang punya pasangan lari & pita pace; berat bila ≥ 50% lebih cepat dari batas cepat − 5 dtk (butuh ≥ 2 easy).
  - Pasangan lari sesi: `activityId` (lintas hari) atau lari terpanjang di hari yang sama.
- **Keputusan** — `evaluateWeek(input)`: < 3 sinyal berdata → `nodata`; ≥ 4 berat → `down`; 2–3 → `hold`; selain itu `go`. Kepatuhan < 60% atau ≥ 2 sesi kunci terlewat (bukan karena saran) → minimal `hold` (alasan penahanan lama). Keyakinan: tinggi bila ≥ 4 sinyal berdata tanpa cakupan sebagian (atau kepatuhan-saja), sedang bila ≥ 3, selain itu rendah.
- **Usulan** (`changes`, tidak diterapkan saat dinilai): `hold` = volume ke level sebelumnya + 1 quality pertama yang masih bisa diubah → easy (75% jarak) bila keputusannya dari effort; `down` = semua quality → easy, total × 0,82; `go` = hanya batas kenaikan max(10%, 3 km) bila terlampaui; `nodata`/`skip` = tanpa usulan. Sisa jarak diskalakan dengan `scaleTo`.
- **Penyimpanan** — catatan di `plan.holds` (tipe `PlanHold` diperluas: `verdict`, `heavy`, `withData`, `confidence`, `signals`, `changes`, `status` pending/applied/kept, `orig[].prev`). Validasi backup memeriksa semua field baru (`validPrev` untuk isi sesi sebelum diubah). Catatan tanpa `verdict` = penahanan lama dan tetap ditampilkan dengan banner lama.
- **Aksi** — `applyVerdict` ("Pakai": hanya sesi yang masih direncanakan, hari ini atau sesudahnya, belum disesuaikan/diedit; quality → Easy run dengan pace/HR easy minggu itu, isi asli disimpan di `orig[].prev`), `keepVerdict` ("Tetap sesuai rencana"), `undoVerdict` ("Kembali ke rencana awal", status jadi `kept`, bisa dipakai lagi). `holdInEffect(h)` = catatan yang sedang mengurangi volume (dipakai Rekap mingguan "Volume ditahan").
- **Alur** — `useAutoRepace` (App): repace dulu, lalu bila minggu ini belum dinilai `loadWeekVerdict` (features/plan/weekVerdictLoad.ts: check-in 90 hari, stream, zona, beban, RPE jurnal) → `evaluateWeek`; satu kali simpan. Konteks berat dimuat hanya sekali per minggu.
- **UI** — `features/plan/VerdictCard.tsx`: `VerdictCard` di Jadwal (rentang minggu lalu, pil keputusan, hitungan sinyal, keyakinan, 5 sinyal dengan detail & cakupan, usulan/diterapkan, tombol); `VerdictStrip` di Latihan hari ini (pending → menggantikan baris program; applied → baris ringkas + Kembali); sesi yang diubah menyebut rencana awalnya. Aksi selalu membaca rencana terbaru dari database.
- **Prioritas** — saran harian (nyeri > pemulihan lomba > check-in > HRV/RHR pagi & beban) tetap diputuskan per sesi dan tidak ditimpa keputusan minggu.
- Tes: `modules/plan/verdict.test.ts`, e2e `scripts/verdict15p-test.mjs`; `fondasi15p` & `ringkas14a` disesuaikan (usulan menunggu Pakai).

## Audit relasi nilai antar halaman (0.11.4)

Aturan: angka yang sama dihitung dari sumber yang sama di semua halaman.
- **Rencana** — semua total rencana memakai `effectiveAll` (modules/plan/effective.ts): `weekSummaries` (Jadwal), `ringkasWeek` (Beranda Ringkas: km, sesi, dueKm; sesi istirahat-saran/manual tidak dihitung), `buildMonthly` (Progres bulanan, Rapor, widget), `buildWeekly` (fokus Rekap mingguan), `weekDiscipline`, `weeklyTargetVs`, penahanan/keputusan mingguan.
- **Beban** — rasio & insight dari `computeLoads` + `acwr` dengan input yang sama (zona dari `zoneContext`/`resolveZones`, jenis lari, RPE jurnal). Lomba terdekat untuk `loadInsight` = lomba program yang bukan santai, di Beranda dan halaman Beban.
- **Sudah sama sebelumnya** (dicek): kesiapan pagi (`readinessSummary`), zona & HR maks, prediksi waktu (`predict`, HR maks setelan, segmen 42 hari), streak mingguan (`weekTargetFor`).
- **Dasar pace**: disatukan di 0.11.5 (lihat bagian berikut) bila pelari memilih "Pakai prediksi". Salinan logika jenis lari di WeeklySummary, MonthlyCard dan physio/load setara dengan `runTypes`.
- Tes: `modules/audit/sync.test.ts`, e2e `scripts/sinkron-test.mjs`.

## Satu dasar pace (0.11.5)

- `TrainingPlan.paceMode`: kosong = belum memilih (usulan di Jadwal), `'prediction'` = pace dari prediksi 10K, `'ref'` = lari acuan tercepat 12 minggu (cara Paket I). Divalidasi di backup.
- `paceBasisFrom(pred)` (insights/predict.ts): prediksi 10K → `start.ref` `{ distanceKm: 10, timeSec, date: tanggal usaha dasar }`; null bila keyakinan Rendah atau belum bisa diprediksi. `pacesFrom(ref).p10` = prediksi 10K / 10, jadi tabel easy/tempo/interval tidak berubah bentuk.
- `loadPaceBasis(today)` (features/plan/paceBasis.ts) memakai input yang sama dengan kotak prediksi Beranda: `runTypes`, `bestSegments` 42 hari, HR maks setelan. Kotak prediksi Beranda (`raceTiles`) kini juga menerima HR maks setelan.
- `repacePlan(..., { force, source })`: force melewati aturan "acuan lebih baru/basi" (prediksi bisa lebih lambat, atau kembali ke acuan lama) tapi tetap memakai ambang `REPACE_MIN_SEC` dan aturan sesi yang tidak disentuh; `repaced.source` menentukan teks catatan di Jadwal.
- Alur: `useAutoRepace` — mode prediksi → `loadPaceBasis` → repace bila ref ada; selain itu cara lama. Aksi `paceAction('apply' | 'keep' | 'back')` membaca rencana & prediksi terbaru; `switchPace` dipakai juga untuk pratinjau usulan.
- UI: `PaceBasisCard` di kartu program Jadwal (usulan / baris dasar pace + target vs prediksi untuk lomba 10K + Kembali / tautan Pakai prediksi); kotak 10K Beranda ditandai "pace Jadwal". `start.ref` juga acuan deteksi jenis lari (`paceReference`), jadi ikut sinkron.
- Tes: `insights/paceBasis.test.ts`, `plan/repace.test.ts` (force), e2e `scripts/dasarpace-test.mjs`.

## Satu logika jenis lari (0.11.6)

- `features/home/runTypes.ts` jadi satu-satunya tempat tebakan jenis lari dari rekaman:
  - `runTypeRef(active, activities, now)`: acuan pace (`paceReference` dari `plan.start.ref`, atau median 12 minggu);
  - `runTypeOf(activity, stream, ref)`: konfirmasi pengguna, atau `classifyRun`;
  - `runTypes(...)` (dengan sumber confirmed/suggested + saran) dan `plainRunTypes(...)` (peta id → jenis);
  - `refActivities` opsional: rentang sebagian (Rekap) tetap memakai median dari semua lari.
- Pemakai: Beranda (homeData, WeeklySummary), Bulanan, Rekap, Prediksi, Profil fisiologis, Tanya AI, Detail lari, Bandingkan, popup cek lari, Progres, verdict minggu.
- Perbaikan: Progres (`ProgressCard`) dulu memanggil `classifyRun(stream, null)`, jadi lari rata selalu easy/long; tempo rata ikut tren pace@HR dan decoupling. Kini memakai acuan yang sama.
- Masih memanggil `classifyRun` langsung: `RunDetail` (butuh alasan lengkap, acuan dari `runTypeRef`). (`streamTrends` dihapus di 0.11.29.)
- Tes: `features/home/runTypes.test.ts`.

## Pace latihan & panas (0.11.7)

- `modules/heat/heat.ts`:
  - `heatPct(level, personal)`: patokan umum `HEAT_PCT` (sama dengan rencana lomba 12C) atau angka pribadi (`heatPersonal`, hanya 27–29 & ≥ 30°C);
  - `heatPace(range, pct)`: rentang pace dilonggarkan, dibulatkan per detik;
  - `withDailyHeat`: setelan `dailyHeat` (tanggal → tingkat suhu, 14 hari terakhir; tidak ikut cadangan karena hanya berlaku hari itu);
  - `heatEffect(activities, types, today)`: lari easy/long 12 minggu dengan `Activity.heat` (bukan hujan) & HR rata-rata, dalam pita HR median ± 5 bpm; median pace per kelompok ≤ 26 / 27–29 / ≥ 30°C. Keyakinan Sedang ≥ 5 lari per kelompok, Tinggi ≥ 10; `canUsePersonal` hanya untuk 0 < pct ≤ 15%. Jenis lari dari `plainRunTypes` (logika jenis lari 0.11.6).
- Data: `Activity.heat` (0–3 atau `'rain'`) diisi dari Cek lari baru (`saveRunCheck` — undefined tidak mengubah, null mengosongkan); divalidasi di cadangan. `heatPersonal` ikut cadangan (dipulihkan bila perangkat belum punya).
- UI:
  - `HeatBlock` di kartu Latihan hari ini (lewat slot `children` `ActualCompact`): target pace sesi hari ini (sebelumnya tidak tampil untuk sesi hari ini), pilihan suhu, catatan kelonggaran, pegangan HR dari `workoutTarget` (zona), hasil vs target dilonggarkan (`paceVsBand`, toleransi 5 dtk) + angka asli bila hasilnya berbeda. Sesi ber-target HR (`hrBpm`) tidak dilonggarkan.
  - ≥ 30°C + sesi quality/long yang belum dikerjakan & tanpa saran lain: `setAdjustment` easy 60% / pendek 70% dengan alasan "Suhu ≥ 30°C" — penyesuaian harian biasa (efektif di Jadwal, Ringkas, keputusan mingguan; bisa dibatalkan).
  - `RunCheckSheet`: baris Suhu saat lari, terisi dari `dailyHeat[tanggal lari]` bila lari belum punya suhu. `RunFeelCard` menampilkan suhu.
  - `HeatEffectCard` di Lari › Progres › Fisiologi & beban (`#runs/progress/panas`).
- Tes: `modules/heat/heat.test.ts`, `runcheck.test.ts` (suhu), e2e `scripts/panas-test.mjs`.

## Pencocokan sesi berat lintas hari (0.11.8)

- `matchWorkouts` tahap 2 (15G, ±1 hari): sesi yang bentuk efektifnya `quality` hanya menerima lari dengan `runType` tempo/interval/fartlek (`canServe`). Tanpa `runType` (belum dikonfirmasi pengguna; saran otomatis tidak dipakai di sini) tetap boleh. Easy ↔ long dan pencocokan di tanggal yang sama tidak berubah.
- Lari sebelum Senin minggu pertama program (`firstWeek`) tidak dipakai. Pemanggil yang hanya memberi satu minggu (`weekBasis`, `weekSignals`) mengirim `firstWeek(semua sesi)` supaya lari Minggu → sesi Senin di tengah program tetap cocok.
- Tes: `modules/plan/crossday.test.ts`.

## Jadwal ringkas & Kelola program (0.11.9)

- `PlanView` punya dua tampilan dengan state yang sama: Jadwal (`#training/plan`) dan Kelola program (`manage`, `#training/plan/program`). Tabel "Semua minggu" memilih minggu lalu kembali ke Jadwal.
- Jadwal: penilaian `pending` (perlu dipilih) → sesi minggu ini → `LastWeekCard` (review + penilaian, lipat; sepanjang minggu, tidak hanya Senin) → Progres & disiplin (lipat; terbuka bila ada saran coach) → peta menuju lomba → baris `ManageLink`.
- `hasPaceProposal` (paceBasis.ts) dipakai kartu usulan dan tanda "1 usulan pace" di `ManageLink`.
- Menyimpan/membatalkan form dari Kelola program dan menghapus program kembali ke Jadwal.

## Versi di menu header (0.11.10)

- `HeaderMenu`: baris `data-header-menu-version` (`v… · build …`) di bawah Setelan, membatalkan bagian "versi hanya di Setelan" dari 15A. Baris di Setelan tetap ada.

## Tebakan fartlek lebih ketat (0.11.11)

- `classifyRun`: ≥ 3 dorongan saja tidak cukup. Total dorongan harus ≥ `SURGE_MIN_SHARE` (15%) waktu bergerak dan median pace-nya ≤ `ref.tempo[1]`; bila tidak, alasannya ditulis dan lari lanjut ke aturan berikutnya (lari-jalan, progresif, tempo, rata).
- Sebabnya: dorongan = 1,2× pace dasar lari itu sendiri, jadi pada easy yang pelan pace easy biasa pun terhitung.
- Batas dipilih dari 18 lari berekaman yang dikonfirmasi pengguna (contoh kecil); repetisi sangat pendek (< 15% waktu) tidak lagi dikenali sebagai interval.

## Beranda lebih terbaca (0.11.12)

- Token gelap `--color-ink-3` `#6f7c8c` → `#7f8c9c`: kontras 5,68 / 5,30 / 4,90 di `bg` / `surface` / `surface-2` (sebelumnya 4,58 / 4,27 / 3,95). Tema terang tidak berubah.
- `TodayCard`: `data-today-badge` hanya `done`. Kartu ini selalu tentang hari ini, jadi sesi yang belum dijalani belum terlewat; yang terlewat ditandai di baris minggu Ringkas dan Jadwal.

## Menu bawah (0.11.13)

- `BottomNav`: tab aktif `text-volt` + kapsul `bg-volt/15` dan ikon berisi tipis; ikon Latihan `CalendarCheck` (tab dibuka ke Jadwal); lingkaran ＋ 48 px. Tinggi menu tetap 64 px, jadi bar lengket di atasnya tidak bergeser.

## Area ketuk Beranda (0.11.14)

- `data-today-schedule` dan `data-cal-nav` diperbesar ke ±44 px dengan padding/ukuran + margin negatif, jadi tinggi kepala kartu tidak berubah.

## 5 perbaikan Video (0.11.15)

- `BiomechanicsResult.icMarks` (analyze.ts): di tiap IC tampak samping disimpan titik tengah pinggul, tumit (setelah koreksi kaki tertukar, ternormalisasi 0–1) dan `footPos` (% tungkai) — persis yang dipakai metrik `foot-position-ic-*`, jadi angka di gambar sama dengan angka metrik. Unit test: median `footPos` per sisi = nilai metrik.
- `modules/pose/guides.ts`: `SkeletonOverlay` (pindah dari PlayerPanel; kini juga `skeleton`, `plumb`, `trail`, `marks`), `pelvisOf`/`groundOf`, `trailPoints` (1 dtk terakhir, putus di celah > 2,5 frame), `icNav`, `markAt` (toleransi setengah frame), `drawPlumb`, `drawTrail`, dan `paintOverlay` yang dipakai pemutar dan ekspor PNG.
- Garis plumb: garis putus-putus dari titik tengah pinggul ke titik kaki terendah yang terbaca. Di frame IC: segmen oranye pinggul → tumit + label "kaki kanan 18% tungkai di depan pinggul". Jejak pinggul: magenta (biru muda sudah dipakai label sudut siku), memudar, tanpa angka cm.
- `PoseView.plumb`/`trail` (bawaan nyala, disimpan di `pose.view`); chip Garis plumb & Jejak pinggul serta gambarnya hanya untuk tampak samping.
- `PlayerPanel`: baris `data-ic-nav` (‹ IC / IC ›, 44 px) di atas tombol frame; label "IC n dari N · kaki … · t s" bila tepat di IC, selain itu "N initial contact".
- Kartu metrik: ubin 2 kolom → kartu selebar layar (`SummaryTile`) dengan ± SD, sampel, bar kisaran, satu kalimat, "Detail" → popup lama. Ringkasan tampak samping: condong batang tubuh, posisi kaki saat IC, cadence, lutut saat stance (simetri langkah tetap di kategori Simetri). Baris kategori ikut mendapat bar ringkas. Halaman Laporan memakai `SummaryTile compact` (ubin 2 kolom + bar kecil; kalimat ada di Temuan) agar tetap pendek (video14x: < 1150 px).
- `modules/report/ranges.ts`: `METRIC_RANGES` dibangun dari `RANGES` aturan laporan (condong tubuh, posisi kaki & tulang kering saat IC, lengan menyilang, panggul turun, cadence). `rangeVerdict`: keyakinan Rendah → abu-abu tanpa kalimat; cadence > 200 netral, hanya < 150 di luar kisaran. Kata "kisaran umum", bukan "ideal".
- Simpan frame: tombol `data-save-frame-open` aktif saat dijeda → `SaveFrameSheet`. `modules/pose/frameImage.ts` menggambar frame video (resolusi asli, lebar maks 1080) + overlay yang menyala + keterangan opsional (IC, waktu, sudut kamera, angka keyakinan Tinggi/Sedang, nama aplikasi & tanggal; baris dipecah agar tidak terpotong). Nama file video hanya bila dipilih. Simpan lewat `a[download]`, Bagikan lewat `navigator.share` bila ada.
- Uji `scripts/video5x-test.mjs`: video testsrc ffmpeg (tanpa orang) + `scripts/lib/fake-pose-worker.ts` (dibundel rolldown saat uji, dipasang dengan `context.route`, SW diblokir) yang mengirim landmark pelari sintetis. Worker uji tidak ikut ke aplikasi.

## Simpan hasil olahan GPX (0.11.16)

- Profil (1.000 lari + 400 rekaman sintetis, CPU 4×): tiap kali aplikasi dibuka, `HomeDataProvider` (jalan di semua halaman untuk header) menghitung ulang `analyzeStream`, `classifyRun` dan `timeInZones` untuk semua rekaman. Memo di memori (`memoCache`) hanya menolong dalam satu sesi.
- `modules/streams/derivedStore.ts`: basis data IndexedDB terpisah `rt40-derived-cache` (store `kv`), bukan tabel Dexie: skema data utama tidak berubah, file cadangan tidak berubah, dan cache bisa hilang kapan saja tanpa akibat selain menghitung ulang.
- `memoCache(max, persist)`: dengan nama `persist` (`analyze`, `classify`, `zones`), memo yang luput di memori mencari dulu di cache tersimpan; hasil baru dicatat dan ditulis bertahap (`bulkPut` per 1,5 dtk, juga saat `visibilitychange` hidden / `pagehide`).
- Kunci = `${__APP_VERSION__}#${DERIVED_VERSION}|nama:kunci memo`. Kunci memo sudah memuat `streamSig` (isi rekaman) + parameter (acuan pace, batas zona, HR maks), jadi rekaman/parameter yang berubah otomatis dihitung ulang; versi aplikasi baru membuang semua entri lama saat dimuat. Batas 8.000 entri, yang paling lama ditulis dibuang.
- `main.tsx`: `warmDerived()` (maks 1,5 dtk) dijalankan sebelum render, supaya memo sinkron langsung kena. Gagal membuka IndexedDB → cache mati untuk sesi itu, aplikasi jalan seperti biasa.
- `clearAllData` juga menghapus `rt40-derived-cache`.
- Hasil (CPU 4×, buka ke-2/3 dibanding `main`): `[data-home-readiness]` tampil ±3,1–3,4 → ±2,2–2,3 dtk; total long task ±3,4–3,6 → ±1,7–1,8 dtk. Buka pertama sama. Sisa waktu: `deepClone` Dexie atas hasil `toArray()` rekaman (±1 dtk) dan `loadHome`/`zoneContext`.
- Uji: `derivedStore.test.ts` (simpan → sesi baru tanpa hitung ulang, memo tanpa persist tidak menulis, entri versi lain dibuang, hapus semua); `scripts/gpxcache-test.mjs` (150 rekaman sintetis: teks Beranda & Progres identik dengan hasil hitung ulang, long task turun, Hapus semua data mengosongkan cache).

## Perbaikan gulir terkunci (0.11.17)

- Laporan pengguna: semua halaman tidak bisa digulir, pindah halaman tetap bisa. Satu-satunya yang mengunci gulir halaman adalah `BottomSheet` (`document.body.style.overflow = 'hidden'`).
- Penyebab yang ditemukan: tiap lembar menyimpan nilai `overflow` lama dan mengembalikannya saat ditutup. Bila lembar A lalu B terbuka, dan A tertutup lebih dulu (datanya berubah, Back/pindah halaman, atau React membersihkan induk sebelum anak saat keduanya dibongkar bersamaan), B mengembalikan `"hidden"` → terkunci sampai aplikasi dibuka ulang. Alur persis di HP pengguna belum terulang di uji otomatis: penjelajah Playwright membuka setiap tombol di 6 halaman + isi lembarnya, ditutup dengan Escape maupun Back, tanpa temuan.
- `components/ui/scrollLock.ts`: `lockScroll()` memakai penghitung global. Kunci dipasang saat lembar pertama terbuka dan dilepas saat lembar terakhir tertutup, apa pun urutannya; pelepas aman dipanggil dua kali. `BottomSheet` memakainya.
- Jaring pengaman `healScrollLock()` di `main.tsx`: 300 ms setelah `hashchange` dan saat aplikasi kembali terlihat, `overflow: hidden` tanpa lembar terbuka dibuka.
- Uji: `scrollLock.test.ts` (urutan terbalik, tiga lembar acak, pelepas ganda, jaring pengaman); `scripts/scrolllock-test.mjs` (gulir dengan roda sungguhan; lembar mengunci/membuka; kunci tertinggal dibuka di 3 halaman, cek ini gagal di build sebelumnya; lembar terbuka tetap terkunci).

## Baca rekaman sekali (0.11.18)

- Profil sesudah 0.11.16: sisa waktu terbesar adalah membaca `activityStreams`. Ada 17 loader (Beranda, header, Progres, Jadwal, widget, dsb.) yang masing-masing memanggil `toArray()`, dan di dalam live query Dexie menyalin ulang (`deepClone`) semua titik rekaman di setiap pembacaan (±1 dtk pada CPU 4×).
- `allStreams(db)` (`modules/streams/repo.ts`) menggantikan `db.activityStreams.toArray()` di semua loader baca:
  - satu salinan per basis data, dibaca dengan `getAll` IndexedDB langsung (`db.backendDB()`), tanpa salinan kedua Dexie. Pembacaan yang bersamaan memakai satu promise;
  - objek rekaman di-`Object.freeze` (read-only); array yang dikembalikan selalu salinan, jadi boleh diurutkan;
  - dibuang saat event global Dexie `storagemutated` menyebut `idb://<db>/activityStreams/…`, termasuk dari tab lain (BroadcastChannel Dexie). Jaga-jaga: bila jumlah kunci berbeda dari salinan, dibaca ulang;
  - di dalam live query, `primaryKeys()` dipanggil dulu, supaya kartu tetap berlangganan perubahan tabel rekaman;
  - di dalam transaksi Dexie (`Dexie.currentTransaction`) tetap memakai `toArray()` biasa, supaya transaksi tidak tertutup lebih awal.
- Tidak diubah: ekspor cadangan (`toArray()` dalam transaksi baca) dan pembacaan per id (`get`/`bulkGet`/`where`).
- Hasil (CPU 4×, buka ke-2/3, dibanding 0.11.16): `[data-home-readiness]` ±2,7–3,4 → ±1,9–2,0 dtk; long task ±3,0 → ±1,1–1,3 dtk; buka pertama long task ±5,5 → ±3,7 dtk.
- Uji:
  - `allStreams.test.ts`: dipakai bersama + read-only; add/put/delete/clear langsung terbaca; basis data lain tidak tercampur; live query terpicu ulang; aman di dalam transaksi.
  - `scripts/streamread-test.mjs`: dua tab. Tampilan yang berubah sendiri harus sama persis dengan hasil reload setelah rekaman ditambah dari tab lain dan dihapus di tab yang sama. Tanpa pembuangan salinan, 2 cek gagal (sudah dicoba).

## Rapikan hasil audit (0.11.19)

- Asal: audit v0.11.18 (regresi 119 skrip lulus, privasi aman). Temuan kecil di layar 360 px dan satu tes yang kadang gagal sendiri.
- Riwayat lari (`RunsPanel` → `RunRow`): ringkasan baris (`runMeta`) dipecah per bagian (`durasi · pace · HR`), tiap bagian `whitespace-nowrap`. Kotaknya tidak lagi `truncate`, jadi bagian yang tak muat pindah utuh ke baris kedua. Dulu lencana "Cek jenis" membuat ringkasan lari ≥ 1 jam terpotong jadi "HR 1…".
- Tab (`components/ui/SubNav.tsx`, `subNavItemCls`): `flex-1` (lebar sama) → `flex-auto` (lebar mengikuti teks, sisa ruang dibagi rata). Berlaku di semua tab bergaya pil (Lari, Latihan). `truncate` tetap ada sebagai cadangan.
- Chip Kesehatan (`HealthShortcut`) dan Jadwal lomba (`RaceCalendar`): teks kecil `line-clamp-2` (maks. 2 baris) menggantikan `truncate`.
- Aturan UI "tanpa singkatan mg": label Progres, pratinjau Jadwal ("Puncak / minggu") dan Peta latihan ("minggu terberat (ke-N)") memakai kata "minggu". Kotak Volume kini "Volume / minggu" + keterangan "rata-rata 4 minggu". Satuan lab `mg/dL` tidak termasuk.
- `scripts/ux11e-test.mjs`: pemeriksaan "tanpa GPS/HR/pace" di tautan Keluarga tidak lagi ikut memeriksa id acak (bisa memuat huruf "hr"), penyebab gagal sesekali.
- Paket: update versi kecil sesuai rentang `package.json` (vite 8.4.6, @vitejs/plugin-react 6.4, lucide-react 1.96, @anthropic-ai/sdk 1.25, typescript-eslint 8.79). `npm audit --omit=dev`: 0 celah. Sisa 4 celah sedang ada di alat build (workbox-build → glob/minimatch), tidak ikut ke aplikasi.
- Uji: `scripts/textfit-test.mjs` (360 px, 60 lari sintetis): HR utuh dan tak ada bagian yang melewati kotak; baris yang tak muat turun ke baris kedua; tab Lari dan Latihan utuh; kotak Volume tanpa "mg"; chip utuh; tanpa error console. Di `main` 0.11.18, 5 dari 11 cek gagal.

## Cache GPX bertahan setelah update (0.11.20)

- Masalah: sejak 0.11.16 kunci cache hasil olahan (`rt40-derived-cache`) diawali versi aplikasi, sehingga buka pertama setelah SETIAP update menghitung ulang semua rekaman (audit 0.11.18: HP sibuk ±3 dtk, sintetis CPU 4×), walau rumusnya tidak berubah. Dari 29 merge terakhir hanya 6 yang menyentuh kode pengolah.
- `scripts/derivedFingerprint.ts` (jalan saat build, dipanggil `vite.config.ts` → `define.__DERIVED_FP__`):
  - per nama memo (`analyze` → `streams/analyze.ts`, `classify` → `streams/classify.ts`, `zones` → `physio/physio.ts`), kumpulkan rantai file: impor relatif rekursif (statis, re-export, efek samping, `import()`), kecuali `import type`/`export type`;
  - sidik jari = SHA-256 (12 hex) dari path + isi tiap file dalam rantai + versi paket npm yang di-impor. Konservatif: komentar pun dihitung;
  - impor relatif yang tak ditemukan → build gagal, supaya sidik jari tidak diam-diam salah.
- `derivedStore.ts`: kunci tersimpan `v<DERIVED_VERSION>#<sidik jari>|<nama>:<kunci memo>` (`storeKey`). `warmDerived` hanya memuat entri yang versi bentuk dan sidik jarinya cocok untuk nama memo itu (`liveKey`); sisanya dihapus. Memo tanpa sidik jari memakai `app-<versi aplikasi>`, perilaku lama. Kunci format 0.11.16–0.11.19 dibuang, jadi update ke 0.11.20 masih menghitung ulang SEKALI.
- Yang tetap memicu hitung ulang: perubahan isi rekaman atau parameter (sudah ada di kunci memo sejak 0.11.16), perubahan kode di rantai file memo itu, kenaikan `DERIVED_VERSION`. Fungsi yang di-cache murni: tanpa zona waktu, tanggal sekarang, atau setelan di luar kunci.
- Uji:
  - `scripts/derivedFingerprint.test.ts`: impor yang dihitung/diabaikan; rantai rekursif; sidik jari berubah bila file dalam rantai atau versi paket berubah, tetap bila file khusus tipe atau file di luar rantai berubah; impor hilang → error; nama memo cocok dengan `memoCache(…, '<nama>')` di file sumbernya.
  - `derivedStore.test.ts`: entri dari versi aplikasi lain dipakai bila sidik jari sama; sidik jari lain, nama memo lain, `DERIVED_VERSION` lain dan format lama dibuang.
  - `scripts/derivedkeep-test.mjs`: tiga build dari salinan kode, disajikan bergantian dari satu alamat (IndexedDB terbawa). B (versi lain + perubahan di luar pengolah): 284 entri sama persis, Beranda/Progres sama, long task Beranda ±0,48 dtk vs hitung ulang ±1,67 dtk (CPU 4×, sintetis). C (`analyze.ts` berubah): semua entri baru, hitung ulang. Di kode 0.11.19, B menghitung ulang (±1,65 dtk), 3 dari 9 cek gagal.

## Suhu lari otomatis dari file impor (0.11.21)

- Permintaan: suhu lari tidak perlu dipilih manual di Cek lari. Tanpa API cuaca: mengirim lokasi dan jam lari ke server luar melanggar aturan privasi. Sumbernya hanya file yang sudah di-import.
- Data: `Activity.heatAuto?: { level: 0|1|2|3|'rain', tempC: number|null, source: 'strava'|'watch' }`, terpisah dari `heat` (pilihan manual). Ikut cadangan JSON (`validHeatAuto`, kunci ketat). Tidak ada perubahan skema Dexie (field opsional).
- Sumber (`modules/heat/auto.ts`):
  - `stravaHeat`: kolom `Weather Temperature` dan `Weather Condition` di `activities.csv` (tidak resmi didokumentasikan Strava, sering kosong). Angka > 45 dan ≤ 130 dianggap °F lalu dikonversi. Kondisi hujan/gerimis/badai → `'rain'`. Kosong → tidak ada suhu.
  - `watchHeat`: median suhu sensor per titik rekaman. GPX: `<gpxtpx:atemp>` (juga `<temp>`/`<temperature>`), FIT: field 13 pesan record (sint8 °C). Butuh ≥ 3 titik dan ≥ 30 % titik bersuhu. Suhu sensor tidak disimpan di stream.
  - `levelFromTempC`: dibulatkan dulu, lalu ≤ 22 → 0, ≤ 26 → 1, ≤ 29 → 2, selebihnya 3 (sama dengan pilihan di Cek lari).
- Urutan: manual > Strava > sensor jam (`betterHeatAuto`, `runHeatOf`). `saveActivities` mengisi lari baru dan juga lari yang sudah ada bila belum punya suhu otomatis atau sumbernya lebih baik, jadi import ulang arsip Strava mengisi lari lama. `heat` manual tidak pernah disentuh; lari hasil gabung dilewati. Jumlahnya tampil di hasil import (`heatFilled`, `data-heat-filled`).
- Cek lari: belum dipilih → isian awal dari suhu otomatis (sebelum suhu pagi ini), dengan catatan sumber (`data-check-heat-auto`). Disimpan tanpa diubah → tetap otomatis (`heat: undefined`). Ketuk pilihan (yang sama pun) → jadi pilihan manual.
- Detail lari (`RunFeelCard`): suhu otomatis tampil sebagai "28,4°C (Strava)" atau "31°C (sensor jam)", tetapi tidak membuat kartu dianggap sudah diisi.
- Pengaruh panas pribadi (`heatEffect` → `heatForEffect`): memakai manual dan Strava saja. Sensor jam tidak ikut karena sensor di pergelangan bisa lebih tinggi dari suhu udara.
- Cache hasil olahan: `streams/gpx.ts` berubah, dan file itu ada di rantai sidik jari memo (0.11.20), jadi update ini menghitung ulang rekaman SEKALI.
- Uji:
  - `heat/auto.test.ts`: tingkat dari °C, °F, hujan, kosong, angka mustahil; median sensor dan ambang 30 %; urutan sumber; validasi cadangan; CSV/GPX/FIT sintetis; import ulang mengisi lari lama, Strava mengganti sensor jam, manual tetap, import ulang yang sama tidak mengubah apa pun; pengaruh panas tanpa sensor jam.
  - `scripts/suhuauto-test.mjs` (GPX dan CSV sintetis): isian awal dan catatan di Cek lari, tetap otomatis bila tidak diubah, CSV menggantikan suhu sensor, lari lama hujan, label detail lari, konfirmasi jadi manual, import ulang tidak menimpa, tanpa koordinat di data lari, tanpa error. Di `main` 0.11.20 gagal di cek pertama.

## HR rata-rata & status sesi seragam (0.11.22)

- HR rata-rata yang tampil = `activity.avgHr` (tersimpan saat impor), baru `analyzeStream().hr.avg` bila kosong: `RunDetail`, `DaySheet`, `RunCompare`. Keduanya bisa beda ±1 bpm karena hasil analisa dibobot waktu bergerak.
- Status `missed` berlabel "Terlewat" di Jadwal dan Ringkas, sama dengan Rekap latihan dan Peta latihan.
- `derivedFingerprint.test.ts` menyamakan pemisah path supaya lolos juga di Windows.

## Pindah hari (0.11.23)

- `WorkoutEditSheet moveOnly`: hanya pilihan hari, dibuka dari `data-move-open` (detail sesi) dan `data-skip-move` (layar Lewati). Sesi yang dilewati kembali jadi `planned` dan alasannya dihapus.
- `moveDays` (`plan/edit.ts`) menentukan hari yang bisa dipilih, juga di layar Ubah: mulai hari ini, bukan hari lomba atau lari yang sudah selesai; sesi yang sudah lewat tidak bisa ditukar karena lari penggantinya akan pindah ke masa lalu.
- Popup hari memakai `runDisplayName`.

## Geser jadwal (0.11.24)

- `useDragDays` (pointer events): sentuh = tahan 400 ms, bergerak > 8 px sebelum itu = scroll biasa; mouse = langsung geser. Selama terangkat `touchmove` dibatalkan, dan `touchend` serta klik sesudahnya ditelan (tidak pindah menu, popup tidak terbuka).
- Dekat header / menu bawah halaman bergulir sendiri; `useCardSnap` diam selama ada `[data-dragging]`.
- `moveSession` (`plan/edit.ts`) dipakai geseran dan layar Ubah/Pindah hari. Urungkan (8 detik) menulis kembali sesi sebelum dipindah.
- `moveTo` menghapus `edit` bila sesi kembali sama persis dengan `edit.original` (0.11.25), supaya sesi itu ikut penyesuaian pemulihan lagi.
- 0.11.35: daftar selalu menggambar seluruh hari sejak program mulai. Hari tanpa sesi (`daysWithout`) tampil "Istirahat", dan "Kosong" selama menggeser; dulu hanya digambar selama menggeser sehingga hari asal hilang. `visibleRows` menyembunyikan baris istirahat bila hari itu diisi sesi pindahan (datanya tetap ada). Uji sentuh: `scripts/geserjadwal-test.mjs`.
- 0.11.36: hari kosong (hari ini dan ke depan) bisa diketuk untuk menambah sesi lewat `WorkoutEditSheet` mode `adding`. `blankSession` membuat istirahat bertanda `added` dengan `edit.original` 0 km, jadi peringatan volume dan pengecualian penyesuaian otomatis berlaku seperti sesi yang diubah manual. Sesi `added` dihapus (`deleteAddedWorkout`), bukan dikembalikan.

## Pergantian tahun (0.11.26)

- Tantangan `weeks`: batas akhir = Minggu dari minggu terakhir milik bulan itu (Des 2026: 3 Jan), jadi lari 1–3 Jan ikut dihitung dan statusnya "Berjalan" sampai minggu itu selesai. Berlaku di setiap akhir bulan. Jenis lain tetap berhenti di akhir bulan.
- Rapor bulanan memakai `challengeRuns` (sama dengan halaman Tantangan); sebelumnya tantangan `quality` selalu 0.
- Rekap tahunan: ‹ › mencari tahun lebih lama/baru di daftar, jadi tahun bawaan Januari tanpa lari tidak lagi mengunci kedua tombol. `rekapSeen` hanya ditulis selama ajakan Beranda berlaku (20 Des – 31 Jan).
- Uji: `tantangan.test.ts` (+1), `scripts/pergantiantahun-test.mjs` (di 0.11.25 gagal 5 dari 25 cek).

## Perbaikan audit 31 Des (0.11.27)

- Asal: `docs/AUDIT-2026-12-31.md` nomor 1–6 (semua dibuktikan dengan data tiruan; tiap perbaikan punya tes yang gagal di 0.11.26).
- `importBackup` (`modules/backup/backup.ts`):
  - **1.** `planWorkouts` hanya masuk untuk program yang BARU ditambahkan oleh impor itu. Program yang sudah ada bisa sudah disusun ulang (`rebuildPlan` memberi ID baru), jadi sesi lama dari cadangan dulu masuk lagi (60 → 120). Sesi program yang sudah ada dihitung "dilewati"; program tak dikenal tetap "tidak valid".
  - **2.** Lari di cadangan yang sudah ada di HP dengan ID lain dipetakan (`idMap`) ke lari di HP: jurnal (`activityId`), rencana lomba (`racePlans[].activityId`), rekaman detail, dan tautan lari sesi video yang baru masuk ikut memakai ID baru. Isian pengguna yang masih kosong di lari HP (`shoeId`, `runType`, `heat`, `checkedAt`; `heatAuto` bila sumbernya lebih baik) diisi dari cadangan; yang sudah ada tidak ditimpa. Lari gabungan tidak diisi (isian per lari asli tidak bisa dipindahkan).
  - **4.** Pencocokan lari memakai `sameRun` (waktu ±2 menit, jarak ±5 %) seperti impor biasa, termasuk lari asli di dalam lari gabungan, selain `dedupeKey`. Versi GPX di cadangan + versi Strava di HP kini tetap 1 lari.
  - Urutan di transaksi: riwayat lari kini diproses sebelum jurnal supaya pemetaan ID tersedia.
- **3.** `saveActivities` (`modules/activities/repo.ts`): setelah lari baru disimpan, jurnal yang `activityId`-nya menunjuk lari yang sudah tidak ada disambungkan lagi ke lari di tanggal yang sama, hanya bila tepat satu lari cocok (jarak ikut dicek bila jurnal menyimpannya; jurnal yang tertaut lari biasanya tidak). Bila jurnal yatim di satu tanggal dulu menunjuk lari yang berbeda-beda, tidak ditebak. Teks konfirmasi "Hapus riwayat lari" (`DataCard`) kini menyebut bahwa jenis lari, sepatu, dan suhu per lari ikut terhapus.
- **5.** `undoWeekMode` (`modules/plan/edit.ts`): saat memakai `edit.prev` (keadaan sebelum mode), status dan alasan lewati yang dicatat SETELAH mode dipertahankan (`withLatestStatus`). Dulu sesi yang dipindah lalu ditandai selesai saat minggu sibuk kembali `planned` setelah mode dibatalkan.
- **6.** `parseHash` (`app/router.ts`): `decodeURIComponent` yang gagal (mis. `#runs/100%`) → Beranda. Dulu `URIError` saat render tanpa ErrorBoundary membuat layar hitam kosong (dilihat di 0.11.26).
- Uji:
  - `backup/audit.test.ts` (nomor 1–4), `plan/edit.test.ts` (+1, nomor 5), `app/router.test.ts` (+1, nomor 6). Di 0.11.26 keenam tes gagal.
  - `scripts/tautanrusak-test.mjs`: buka tautan rusak langsung dan saat aplikasi terbuka → Beranda, tautan normal sesudahnya jalan, tanpa error. Di 0.11.26 0 dari 5 cek lulus.

## Perbaikan audit 31 Des, nomor 7–11 (0.11.28)

- Asal: `docs/AUDIT-2026-12-31.md` nomor 7–11 (sebelumnya "dari kode"; kini dibuktikan dengan data tiruan, dan tiap perbaikan punya tes yang gagal di 0.11.27).
- **7.** Batas file cadangan pindah ke `MAX_BACKUP_BYTES` (`modules/backup/share.ts`), dipakai Import dan Export. `oversizeNote(size, landmarks)` memberi teks peringatan untuk file di atas 200 MB. `DataCard` tetap mengunduh/membagikan file itu, tetapi pesannya bertanda `bad`, menyarankan mematikan "Sertakan landmark per frame" bila menyala, dan `markDone` tidak mencatatnya sebagai cadangan terakhir (file itu tidak bisa dipulihkan lewat Import JSON).
- **8.** `LockGate`: setelan kunci yang GAGAL dibaca tidak lagi dianggap "tanpa kunci". Sesi yang belum terbuka melihat `LockReadError` ("Pengaturan kunci tidak dapat dibaca") dengan tombol Coba lagi, yang menjalankan ulang query (`attempt` masuk dependensi `useLiveQuery`). Sesi yang sudah terbuka (11H, muat ulang di tab yang sama) tetap terbuka seperti sebelumnya.
- **9.** `updateRacePlan(db, raceId, patch)` (`modules/race/store.ts`) membaca `racePlans` terbaru dan menulis dalam satu transaksi `rw`. `patch` boleh berupa fungsi dari keadaan terbaru; `toggleChecked(id)` dipakai checklist. `RacePlanView` (strategi, panas, checklist, lari lomba) dan `RaceReviewSheet` memakainya. Dulu tampilan menyimpan dari salinan saat render, sehingga ketukan kedua sebelum tampilan diperbarui menimpa yang pertama.
- **10.** Job `cek` (`.github/workflows/cek-pr.yml`) memasang Playwright 1.63.0 + Chromium, menjalankan `vite preview`, lalu 5 uji e2e: `tautanrusak`, `audit711`, `suhuauto`, `cekLari`, `battle` (impor/ekspor cadangan). Semuanya memakai data tiruan dan selesai sekitar 25 detik secara lokal. Skrip video tidak ikut karena butuh rekaman pribadi yang tidak ada di repo.
- **11.** `weekdayOf(iso)` (0 = Senin … 6 = Minggu) di `lib/dates.ts` adalah satu-satunya tempat rumus `(getUTCDay() + 6) % 7`; `mondayOf` memakainya. 15 file lain (fitness, strength hub, plan generate, rekap, tantangan, rapor, family, widget trend/summary, streams monthly, battle, calendar, insights home/weekly, WeeklySummary) kini memakai `mondayOf`/`weekdayOf`. Hasilnya sama; family kini membandingkan tanggal ISO, bukan milidetik.
- Uji:
  - `lib/dates.test.ts` (+2: `weekdayOf`, dan pemindai sumber yang gagal bila rumusnya disalin lagi), `backup/share.test.ts` (+1, nomor 7), `race/store.test.ts` (baru, nomor 9).
  - `scripts/audit711-test.mjs` (9 cek, Pixel 7): ukuran file disimulasikan 250 MB, kegagalan baca IndexedDB untuk `appLock` disimulasikan, dan dua ketukan checklist dalam satu giliran. Di 0.11.27 hanya 3 dari 9 cek lulus.
  - Belum dicoba di HP pengguna.

## Perbaikan audit 31 Des, nomor 12–15 (0.11.29)

- Asal: `docs/AUDIT-2026-12-31.md` nomor 12–15. Tiap perbaikan punya tes yang gagal di 0.11.28.
- **12.** Dihapus karena tidak dipakai: komponen `BrandMark`, `SessionList`, `PhaseNotice`, `StatTile` (file-nya), serta `deleteStream`, `minLevel`, `medianOf`, `racePaceFromVdot`, `easyPaceFromVdot`, dan `streamTrends` (+ tipe `StreamTrends`; hanya dipakai tes). `runPoint` tetap (dipakai tren progres) dan kini diuji langsung. `lib/deadcode.test.ts` gagal bila salah satu nama itu dideklarasikan lagi. Export lain yang hanya dipakai tes (mis. `_setOffsetForTest`) sengaja dibiarkan.
- **13.** `estimateCostUsd` (`modules/coach/settings.ts`): baca cache memakai `cacheReadMul` per model, yaitu 0,05× untuk Opus/Sonnet 5.6 dan 0,1× untuk Haiku 5.5 (dulu 0,1× untuk semua, jadi biaya Opus/Sonnet sedikit terlalu tinggi). Haiku 5.5 dengan prompt > 100.000 token (input + tulis + baca cache) memakai harga 5×. Tulis cache tetap 1,25×. Sumber: halaman harga Anthropic (`platform.claude.com/docs/en/about-claude/pricing`), dibaca 31 Des 2026.
- **14.** Pilihan model Tanya AI: `claude-opus-5-6` (bawaan) dan `claude-sonnet-5-6`, harga sama dengan 5.5. Haiku 5.5 belum punya penerus. `parseCoach` memindahkan pilihan lama `claude-opus-5-5`/`claude-sonnet-5-5` ke penerusnya, jadi tidak perlu memilih ulang. Fallback server (`fallbacks: "default"`) tetap dipakai karena didukung kedua model 5.6. Riwayat yang dikirim hanya teks (tanpa blok thinking), jadi perubahan pemeriksaan riwayat di 5.6 tidak berpengaruh.
- **15.** `index.html`: `maximum-scale=1.0, user-scalable=no` dihapus, sehingga layar bisa dicubit-zoom (aksesibilitas). `html { touch-action: manipulation }` tetap mematikan zoom ketuk-dua-kali. Seret sesi di Jadwal tetap memblokir gerakan sentuh hanya selama sesi terangkat.
- Uji:
  - `coach.test.ts` (+2, nomor 13–14), `streams.test.ts` (`runPoint` menggantikan uji `streamTrends`), `lib/deadcode.test.ts` (baru, nomor 12).
  - `scripts/zoom-test.mjs` (baru, juga di CI): meta viewport mengizinkan zoom, ketuk-dua-kali tanpa zoom, dan 11 halaman tidak lebih lebar dari layar di 412 dan 360 dp. Halaman yang lebih lebar dari layar akan dikecilkan Chrome begitu zoom diizinkan; pendeteksinya sudah dicoba dengan elemen 600 px. Di 0.11.28 cek meta viewport gagal.
  - `coach-test` dan `ux11d-test` disesuaikan; `coach15b-test` kini memeriksa pilihan lama Opus 5.5 terkirim sebagai `claude-opus-5-6`.
  - Belum dicoba di HP pengguna, termasuk zoom dan geseran.

## Perbaikan audit program & prediksi, nomor 1, 3, 4 (0.11.30)

- Asal: `docs/AUDIT-PROGRAM-2026-12-31.md`. Diuji dengan pelari sintetis; tiap perbaikan punya tes yang gagal di 0.11.29.
- **1.** `buildFrames` (`modules/plan/generate.ts`): jumlah minggu taper dihitung dulu (`taperN`); bila 0, taper kosong. Dulu `slice(-0)` mengembalikan seluruh daftar taper, sehingga HM/FM di minggu ini atau lomba kedua yang terlalu dekat setelah HM/FM (HM→HM 2 minggu, FM→HM 3 minggu) membuat jumlah minggu melebihi yang ada → `RangeError: Invalid time value` di pratinjau PlanForm → seluruh aplikasi hitam (belum ada ErrorBoundary, audit nomor 2 masih terbuka).
- **3.** `predict` (`modules/insights/predict.ts`): waktu tetap dari usaha tercepat (11L), tetapi keyakinan boleh ditopang usaha keras/sedang yang `equivSec`-nya ≤ `SUPPORT_PCT` (3%) lebih lambat. Catatan "Keyakinan mengikuti …" menyebut usaha penopang. Dulu satu lari cepat tanpa jenis/HR (terbaca santai) menurunkan keyakinan Tinggi → Rendah, menyembunyikan perbandingan target, dan `paceBasisFrom` menjadi null. Usaha santai yang > 3% lebih cepat tetap memberi keyakinan rendah.
- **4.** `targetPosition(p, targetSec)` (`predict.ts`) = satu aturan posisi target terhadap rentang prediksi. `checkTarget` (Beranda, Progres, ubin) dan `targetGap` (`predictor.ts`, halaman Prediksi) memakainya: di dalam rentang = `within`/`close` (sesuai jalur/mepet), lebih lambat dari rentang = `ahead`, lebih cepat dari rentang = `behind`. `CLOSE_PCT` dihapus. Teks "mepet" di `PredictionPanel` kini juga menangani prediksi sedikit lebih lambat dari target (▼, "masih terjangkau").
- Uji:
  - `plan/auditProgram.test.ts` (baru, 5 tes, nomor 1), `insights/predict.test.ts` (+3, nomor 3), `insights/predictor.test.ts` (+1 dan kasus "mepet" disesuaikan, nomor 4). Di 0.11.29 tujuh tes gagal.
  - `scripts/auditprogram-test.mjs` (baru, juga di CI): HM lalu FM di minggu ini — form & pratinjau tetap tampil, tanpa error halaman. Di 0.11.29 layar hitam.
  - Belum dicoba di HP pengguna.

## Pengaman error tampilan (0.11.31)

- Asal: `docs/AUDIT-PROGRAM-2026-12-31.md` nomor 2. Satu error saat menggambar (mis. audit 31 Des nomor 6 dan audit program nomor 1) dulu menghapus seluruh `#root`: layar hitam, menu ikut hilang, pengguna bisa mengira datanya hilang.
- `components/ErrorBoundary.tsx` (class component, satu-satunya di aplikasi), dua lapis:
  - `variant="page"` di `App.tsx`, membungkus `Suspense` + halaman, `resetKey = routeKey`. Header dan menu bawah tetap tampil; berganti rute (termasuk sub-rute) membuang error dan menggambar ulang.
  - `variant="app"` di `main.tsx`, paling luar (di luar `LockGate`): jaring terakhir bila header/kerangka ikut error. Tampilannya tidak memuat data apa pun, jadi aman walau di luar kunci PIN.
- `ErrorFallback`: "Halaman ini gagal ditampilkan" (atau "Bagian aplikasi belum termuat" untuk file halaman yang gagal diunduh, mis. setelah pembaruan saat sinyal lemah), kalimat bahwa data tetap tersimpan dan tidak perlu menghapus data situs, tombol Muat ulang (`location.reload`) dan Ke Beranda, serta "Detail teknis" (nama + pesan error) untuk dilaporkan. Atribut uji: `data-error-boundary`, `data-error-reload`, `data-error-home`, `data-error-message`.
- Batasan: error di handler tombol atau proses async tidak lewat ErrorBoundary (aturan React); itu tetap ditangani tiap fitur.
- Uji: `scripts/pengaman-test.mjs` (baru, juga di CI), tanpa kode khusus uji di aplikasi. (A) file halaman Latihan diblokir → pesan di isi halaman, menu tetap, Ke Beranda pulih. (B) format angka/tanggal dipaksa gagal dari skrip uji → pesan seluruh layar, Muat ulang pulih setelah gangguan hilang. Di 0.11.30 hanya 2 dari 9 cek lulus. Belum dicoba di HP pengguna.

## Long run half/full marathon (0.11.32)

- Asal: `docs/AUDIT-PROGRAM-2026-12-31.md` nomor 5, opsi (a). Dulu long run = `min(longCap, 33% volume, long + 2)` untuk semua jarak (40% bila ≤ 3 hari lari). Volume puncak FM maksimal 65 km, jadi long run marathon mentok ±21,5 km dan cek realistis sendiri memperingatkan "biasanya 28–32 km". Long run juga bisa turun di bawah kebiasaan (rutin 22 km → minggu 1 16,5 km).
- `buildFrames` (`modules/plan/generate.ts`), khusus HM/FM:
  - porsi `sh = max(share, LONG_SHARE_ENDURANCE)` dengan `LONG_SHARE_ENDURANCE = 0.4`, dipakai di minggu normal dan minggu ringan;
  - `longFloor(level) = min(longCap, start.longestKm, level × LONG_FLOOR_MAX)` dengan `LONG_FLOOR_MAX = 0.5`, berlaku di minggu bangun normal (bukan minggu ringan/taper). Aturan naik ≤ 2 km tetap berlaku di atas batas bawah ini.
  - 5K/10K tidak berubah.
- Pelari sintetis, sebelum → sesudah: FM 6 hari 21,5 → 26 km, 5 hari 20 → 24 km, 4 hari 16 → 19 km; minggu 1 dengan kebiasaan 22 km 16,5 → 22 km. HM tetap mentok di batas jarak 19 km.
- `assessPlan`: pesan long run HM < 15 km / FM < 28 km kini menjelaskan batas ±40% volume mingguan dan menyebut volume puncak program.
- Uji: `plan/auditProgram.test.ts` (+6). Di 0.11.31 tiga tes (puncak FM, minggu 1, kebiasaan 28 km) dan tes teks cek realistis gagal; dua tes pengaman (batas 50% volume, 10K tetap 33%) memastikan perubahan tidak melebar. Belum dicoba di HP pengguna.

## Volume jadwal & batas waktu VDOT, audit program nomor 6–8 (0.11.33)

- Asal: `docs/AUDIT-PROGRAM-2026-12-31.md` nomor 6, 7, 8.
- `trimToPlan` (`modules/plan/generate.ts`), dipanggil di akhir `weekWorkouts` untuk minggu base/build/peak/taper:
  - selama total sesi lari > `volKm + 0,5`, easy run/strides terpanjang dipotong 0,5 km (tidak di bawah `MIN_EASY` = 3 km);
  - bila semua sudah 3 km dan minggu itu minggu ringan (`easyWeek`), easy run terakhir dihapus (jadi istirahat), minimal 1 easy run tersisa. Long run dan sesi berat tidak disentuh.
  - Minggu normal tidak menghapus hari lari: pilihan hari lari pengguna dihormati, dan coach sudah memperingatkan loncatan hari lari. Minggu pemulihan dan minggu lomba memakai cabang sendiri dan tidak berubah.
  - Skenario sintetis (5 pola hari × 4 jarak × 4 titik awal): minggu yang lewat rencana turun dari 377 ke 180; minggu ringan dan taper 0; sisanya minggu normal dengan semua easy run 3 km, 142 di antaranya 6–7 hari lari.
- `timeAtVdot` (`modules/physio/physio.ts`): batas atas pencarian 6 → 10 jam, sehingga VDOT rendah untuk 42,2 km tidak lagi keluar 6:00:00 (dipakai saran pace coach). Prediksi lomba memakai Riegel dan tidak terdampak.
- Uji: `plan/auditProgram.test.ts` +5, `physio/physio.test.ts` +1. Di 0.11.32 empat gagal (minggu ringan 6 dan 7 hari, minggu bangun, VDOT 20). Belum dicoba di HP pengguna.


## Memori AI di Tanya AI (0.11.34)

- Prinsip: model tidak dilatih. "Ingatan" = catatan pendek di HP yang dikirim lagi di setiap pertanyaan, ditambah alat untuk membuka data lama.
- Penyimpanan: Dexie v13, `aiMemories` (maks. 100 catatan × 300 karakter) dan `aiChats` (arsip tanya-jawab yang berhasil, id = `chat-<waktu pertanyaan>` sehingga pengarsipan idempoten). Riwayat layar tetap di localStorage (60 pesan); arsip tidak dibatasi. Keduanya ikut cadangan dan "Hapus semua data". Kunci API dan setelan tetap di localStorage dan tidak ikut cadangan.
- Persetujuan: `CoachSettings.memory`. Persetujuan lama tidak diperluas diam-diam: pengguna lama mendapat tawaran (`MemoryConsent`); sebelum setuju, permintaan ke API sama seperti 0.11.33. Mati = catatan tetap tersimpan, tidak dikirim.
- `modules/coach`:
  - `memory.ts`: CRUD, `MemoryOp` (before/after) untuk Batal. `canUndo` menolak bila catatan sudah berubah lagi.
  - `history.ts`: `monthlyHistory` (maks. 60 bulan, masuk `riwayat_bulanan`) dan `queryHistory` (maks. 60 baris, `total_cocok` selalu jujur). Batas privasi sama dengan `context.ts`.
  - `tools.ts`: alat `ingat`, `cari_obrolan_lama`, `riwayat_latihan`. Input model divalidasi; kesalahan dikembalikan sebagai `is_error`.
- `features/coach/client.ts`: putaran alat manual. Blok memori diletakkan sesudah penanda cache supaya catatan baru tidak membatalkan cache data latihan. Selama satu pertanyaan `system`, `tools`, dan pesan lama tidak diubah (hanya ditambah) karena blok thinking terikat pada awalan percakapan. Maks. 5 putaran alat, lalu dua panggilan dengan pesan "batas tercapai" (total maks. 7 panggilan). Biaya yang ditampilkan = jumlah semua panggilan.
- Uji: `coach/memory.test.ts` dan `scripts/memori-test.mjs` (juga di CI), dengan API tiruan. Ketepatan model memilih apa yang dicatat belum diuji dengan API sungguhan. Belum dicoba di HP pengguna.

## Audit Beranda, Lari & Latihan (0.11.37)

- `buildRecap` memakai `matchWorkouts`, jadi pemanggil mengirim semua lari s.d. hari ini (bukan hanya periode itu). Lari yang dipakai sesi di periode sebelah tetap masuk volume periodenya, tapi bukan "tambahan". Km rencana dari `effectiveAll`, juga di `programProgress`.
- `matchWorkouts`: hari yang dijadikan istirahat diperlakukan seperti hari tanpa rencana. Lari di hari itu dipakai sesi ±1 hari bila jaraknya >= 60% sesi itu; kalau tidak, tetap di baris istirahat.
- `rebuildPlan` memakai `mergeKept`: Selesai/Lewati dan sesi `added` mulai hari ini dipertahankan, tanpa sesi kembar di hari & jenis yang sama.
- `strengthTarget` (`strength/hub.ts`): setelan program; 2x bila tidak ada program; null bila program tanpa strength.
- `WorkoutEdit.mode`: mode minggu tetap diingat setelah sesi digeser, sehingga `undoWeekMode` mengembalikan isinya di hari pindahan. Ubahan manual sesudah mode menghapusnya.
- Tes: `plan/auditLatihan.test.ts`, `scripts/auditlatihan-test.mjs`.

### Lanjutan (0.11.38)

- `weekDiscipline`: "tepat hari" = tanggal sesi sama dengan `edit.original.date` dan larinya di hari itu; selain itu setengah. Resep dinilai dari lari yang benar-benar dipakai sesi itu (`activityId` untuk lintas hari).
- `planAddRace`: baris istirahat tidak dihitung sebagai lari. Baris istirahat di hari lomba ikut diganti dan kembali bila lombanya dihapus.
- `shortenKm` (`plan/generate.ts`): satu rumus pemendekan, minimal 3 km tapi tidak pernah di atas jarak semula. Sesi tanpa km dilewati oleh `scaleTo`; mode minggu memendekkan menitnya.
- `journalNumbers` (`journal/trend.ts`): angka tren dari lari yang ditautkan, atau isian manual.
- Tes: `plan/auditLatihan2.test.ts`.
- `HeatBlock`: satu baris (`data-heat-toggle`), rincian di `data-heat-detail` (tertutup saat dibuka, tidak disimpan). `data-heat-hard` di luar rincian agar tetap terlihat. "Jadikan easy" memakai `shortenKm`.

### Sesi strength belum ditutup (0.11.39)

- `StrengthSessionSheet` membaca sesi dengan `finishedAt === null` saat dibuka dan menampilkannya (`data-strength-running`). Perilaku `begin()` tetap: hanya satu sesi berjalan. Tes: `scripts/strengthsisa-test.mjs`.

### Warna bar Latihan hari ini (0.11.39)

- `distOver` (`plan/actual.ts`): kelebihan jarak dari rencana; `much` di atas 110%, sama dengan `overVolume` mingguan. Cadence tidak punya target, jadi hanya dibedakan rata-rata dan tertinggi. Tes: `plan/actual.test.ts`, `scripts/warnabar-test.mjs`.

### Bagikan file ke aplikasi & Riwayat lebih ringan (0.11.40)

- `share_target` (manifest, POST) → `public/share-target.js` (diimpor `sw.js` lewat `workbox.importScripts`) menitipkan file di cache `rt40-shared-files` → `#runs/shared` → `takeSharedFiles` membaca, menghapus cache, lalu memakai `importActivityFiles` yang sama dengan tombol Import. Duplikat ditangani impor biasa.
- File tanpa akhiran dikenali dari isinya (`nameFromContent`). Tidak ada file yang diunggah.
- `MonthGroup` (`RunsPanel.tsx`): baris lari dibuat saat bulannya dibuka. Cari/filter tetap membuka semua bulan hasil.
- Tes: `pwa/sharedFiles.test.ts`, `scripts/bagikan-test.mjs`, `scripts/strava-test.mjs`.

### Kirim jadwal ke kalender (0.11.41)

- `plan/calendarSend.ts`: `calendarEvents` (sesi efektif yang belum selesai & belum lewat) → `buildIcs`. Jam mengikuti zona aplikasi (`wallToMs`), ditulis UTC.
- Setelan `calendarSend` = `{ prefs, sent }`; hanya di perangkat, tidak ikut backup. `calendarChanges` membandingkan sidik isi acara dengan jadwal sekarang.
- UID memuat sidik isi, jadi sesi yang berubah masuk sebagai acara baru dan yang lama dihapus manual. Kalender tidak bisa dibaca balik: "sudah dikirim" berarti filenya sudah diunduh.
- UI: `CalendarSend.tsx` di bawah daftar hari `PlanView`. Tes: `plan/calendarSend.test.ts`, `scripts/kalender-test.mjs`.

### Ringkasan setelah lari (0.11.42)

- `plan/runSummary.ts` (murni): satu lari + sesi efektifnya → kalimat, baris jarak/pace/HR/RPE, pesan sesi lari berikutnya. Tidak disimpan, selalu dihitung ulang.
- Ambang dipakai bersama: `distOver` (110%) dan pasangannya 90%, `paceVsBand`, `hrVsBand`, `heatPace`, `rpeTarget`. Sesi quality tidak dinilai dari rata-rata (memuat pemanasan); zona perkiraan tidak dipakai menilai HR.
- Null untuk lomba dan lari lama di luar program. Pesan berikutnya hanya untuk lari terbaru (hari ini/kemarin).
- UI: `features/runcheck/RunSummary.tsx`: lembar dari `RunCheckPrompt` (sekali, setelah antrean habis; hanya lari hari ini/kemarin yang disimpan) dan kartu di `RunDetail`. Tes: `plan/runSummary.test.ts`, `scripts/ringkasan-test.mjs`.

### Isian cepat check-in (0.11.43)

- `checkin/quickEntry.ts`: `entryDone` menentukan kapan kolom pindah sendiri. Angka yang masih bisa jadi 3 digit (HRV/RHR/fitness diawali 1, fatigue 10) ditunggu; tombol Enter selalu pindah.
- Jam dan menit tidur digabung jadi teks form yang sama (`joinSleep`), jadi data tersimpan dan validasinya tidak berubah. Tes: `quickEntry.test.ts`, `scripts/isiancepat-test.mjs`.

### Logo & nama (0.11.44)

- Sumber logo: `scripts/generate-icons.mjs` (menulis `favicon.svg` dan semua PNG). Nama di manifest `vite.config.ts`.
- Yang sengaja tidak berubah: `id`/`start_url` manifest, `BACKUP_APP`, kunci `rt40-*`, nama database, dan UID kalender, supaya aplikasi terpasang, data, dan cadangan lama tetap dikenali. Tes: `scripts/identitas-test.mjs`.

### Foto profil (0.11.45)

- Setelan `profilePhoto`: data URL JPEG 256 px (`validPhoto` menolak format lain). Digambar ulang lewat canvas, jadi foto asli dan metadatanya tidak tersimpan. Ikut cadangan; saat pulih hanya dipakai bila perangkat belum punya foto.
- `profile/photo.ts` (hitungan potong/geser), `PhotoField.tsx` (kartu Profil), `ProfilePhoto.tsx` (`PhotoOr` dipakai header & layar kunci). Tes: `photo.test.ts`, `scripts/fotoprofil-test.mjs`.

### Rekap kebugaran mingguan (0.11.46)

- `modules/physio/weeklyFitness.ts`: `recapSunday` (Minggu yang berlaku: hari ini bila sudah lari atau jam ≥ 9, selain itu Minggu sebelumnya) dan `weeklyFitness` (selisih, kalimat, masa berlaku dasar VDOT 42 hari). "Tetap" bila VDOT berubah < 0,3 atau VO2max < 0,5.
- `features/physio/weeklyFitnessLoad.ts` memakai `estimateVdot`/`estimateHrVo2` yang sama dengan halaman lain, tetapi datanya berhenti di Minggu rekap. Tidak ada yang disimpan: impor lari lama otomatis menghitung ulang rekap.
- Kartu `WeeklyFitnessCard`; disembunyikan bila belum ada angka. Tes: `weeklyFitness.test.ts`, `scripts/rekapfit-test.mjs`.

### Pemula & iPhone (0.11.47)

- Prinsip: lari yang biasa dilakukan bukan usaha keras. `estimateMaxHr`: median HR rata-rata ≥ 88% HR tertinggi (≥ 3 lari) → HR maks diperkirakan (`estimated`, sumber `'estimated'`); `recorded` tetap nilai asli dan dipakai cek kesehatan data. `paceReference`: median pace secepat tempo program → patokan program diabaikan. `startFromFitness`: pace tipikal sudah secepat perkiraan pace 10K → `ref` null (effort saja).
- `readyForTest` (≥ 15 km/minggu dan pernah ≥ 5 km) menentukan tes minggu 1 di program cepat dan peringatan `test-early` di cek coach. Checkpoint uji 5 km hanya di minggu ≥ 20 km; di bawah itu tes aerobik 30 menit.
- iOS: `isIos`, `IosInstallHint` (Setelan & Lari tanpa data), aturan huruf 16px di `index.css` dalam `@supports (-webkit-touch-callout: none)`. Tes: `baseHr.test.ts`, `progress.test.ts`, `scripts/pemula-test.mjs`. Safari asli belum diuji.

### Panduan awal & penyempurnaan pemula (0.11.48)

- `features/settings/FirstSteps.tsx`: 5 langkah, status dihitung dari data; tampil di Lari & Setelan (bukan Beranda) selama < 10 lari, belum lengkap, dan belum ditutup (`firstStepsDismissed`).
- `Checkin.haid` (opsional, hanya ditanyakan bila profil perempuan; ikut cadangan, tidak dikirim ke Tanya AI). `checkin/cycle.ts` hanya memberi konteks tren RHR/HRV, tidak meramal tanggal dan tidak mengubah penilaian kesiapan.
- `weekTargetFor`: program → kebiasaan 4 minggu penuh (2–5) → 3.
- `strength/restAlert.ts`: nada WebAudio disiapkan di ketukan centang set, berbunyi sekali; Wake Lock selama sesi. Tes: `cycle.test.ts`, `consistency.test.ts`, `scripts/panduan-test.mjs`.

### HR maks dari umur (0.11.49)

- Urutan: isian manual → HR tertinggi tercatat (≥ 10 lari ber-HR & pernah ada lari keras, atau sudah ≥ perkiraan umur) → umur, `ageMaxHr` = 208 − 0,7 × umur (Tanaka dkk. 2001, ±10 bpm). Bila semua lari santai, perkiraan 0.11.47 (HR lari biasa ÷ 0,8) dipakai selama di rentang umur s.d. +10.
- `features/physio/readPhysio.ts` = satu pintu baca setelan fisiologis; menambah `ageMax` (dihitung, tidak disimpan). `resolveZones` dan `predict`/`estimateVdot` menerima `ageMax` yang sama, jadi zona & prediksi konsisten. Pemanggil baru harus lewat sini.
- Umur tidak dikirim ke Tanya AI; angka HR maks & zona hasilnya ikut. Tes: `baseHr.test.ts`, `scripts/hrumur-test.mjs`.

### Tanya AI per lari (0.11.50)

- `#coach/run/<id>` = membahas satu lari: blok `lari_dibahas` (ringkasan, split, menit per zona, rencana hari itu) ikut di data, dan pertanyaan diberi awalan `[Tentang lari <tanggal> · <km>]` (`askText`) ke API & arsip. Nama aktivitas tidak dikirim. Membuka chat tidak mengirim apa pun.
- `coach/suggest.ts`: 4 contoh pertanyaan dari lari terakhir, lomba, dan sesi besok.
- `SYSTEM_PROMPT` tidak lagi memuat umur/tahun mulai/tujuan tetap; `pola_40_plus` menjadi `jeda_sesi_keras_lebih_panjang`. Tes: `suggest.test.ts`, `scripts/tanyalari-test.mjs`.

### Usulan jadwal dari Tanya AI (0.11.51)

- Alat `usulkan_jadwal` (`coach/propose.ts`) hanya membuat `Proposal` di `ChatMsg.plan`; yang menulis ke `planWorkouts` hanya `applyProposal`/`undoProposal` dari tombol di `ProposalCard`. Perubahan dibuat dengan `buildEdit`/`moveSession` yang sama seperti ubah manual; pace, total km, dan peringatan dihitung aplikasi.
- Batas: bukan lomba, belum selesai/dilewati, mulai hari ini s.d. akhir minggu depan, pindah hanya di minggu yang sama, maks 7 sesi. AI tidak bisa menambah sesi di hari kosong.
- `sig` = sidik jari isi minggu terkait, diperiksa saat tampil dan sekali lagi di dalam transaksi: jadwal yang sudah berubah tidak bisa ditimpa usulan lama.
- Alat ikut bila ada program aktif, walau Memori AI mati. Data `rencana` (dulu `rencana_7_hari`) sampai akhir minggu depan, dengan `id` & `bisa_diubah`. Keputusan pengguna dikirim sebagai catatan `[Usulan jadwal: …]` di obrolan berikutnya. Tes: `propose.test.ts`, `scripts/usulan-test.mjs`.

### Pengingat kalender & usulan hari kosong (0.11.52)

- `calendarPending` membandingkan semua minggu yang pernah dikirim dengan jadwal. `CalendarNotice` tampil di atas Jadwal dan di `ProposalCard` setelah Terapkan (`ids` = sesi kartu itu); keduanya membuka `SendForm` yang sama. Tombol per minggu di bawah daftar hari (0.11.41) tetap.
- `usulkan_jadwal` menerima `tambah` (tanggal, jenis, km). Hanya di `emptyDays` (tanpa sesi apa pun, hari ini s.d. akhir minggu depan, minggu berprogram). Sesinya `blankSession` + `buildEdit`, sama dengan "Tambah sesi" manual (`added`), dan `ProposalRow.add` membuat Urungkan menghapusnya. Data AI mendapat `hari_kosong`.

### Angka minggu ini sama di semua tampilan (0.11.53)

- `buildRecap` (Beranda Lengkap, Rekap, rangkuman mingguan) dan `buildTrainingMap` menjumlah `distanceKm` asli lalu membulatkan sekali, sama dengan `ringkasWeek` & `weekSummaries`. `RecapRun.km` / `MapDay.km` tetap dibulatkan untuk tampilan per lari/hari.
- Sesi `isRestLike` tidak masuk `counts.planned` / `done` (tetap tampil di daftar sesi sebagai "Disesuaikan", dihitung di `counts.adjusted`). Sesi yang dilewati tetap `skipped` walau ada lari di hari itu (aturan `effectiveStatus`). Lari di hari istirahat/dilewati = `extras`. Jumlah sesi kunci rangkuman mingguan juga tanpa sesi istirahat.
- `src/modules/audit/sync.test.ts` membandingkan angka antar tampilan pada minggu acak (benih tetap).

### Rencana di kalender & hasil strength/badminton (0.11.54)

- `monthCalendar` mengisi `plans` per hari (hari ini & ke depan): lari & strength dari sesi program yang belum dijalani (`matches` = aturan Jadwal), badminton dari `badmintonPlan`, `rest` = hari di minggu program tanpa sesi atau sesinya dijadikan istirahat. Terisi = dijalani, garis = rencana.
- `badmintonPlan` (setelan: `days` rutin, `add`, `skip`) diatur dari popup hari (`BadmintonPlanRow`), ikut tampil di Jadwal, dan ikut file cadangan. Bukan `PlanWorkout`: tidak memengaruhi km, skor disiplin, atau kiriman kalender.
- `SessionLogForm` mengisi `SessionExtras` (kalori, training load, HR rata-rata) + menit, RPE, catatan di `CrossSession` / `StrengthSession`; kolom opsional, catatan lama tetap sah. Strength tanpa daftar set = `entries: []`. Training load dari jam hanya catatan (skalanya beda dengan beban aplikasi) dan kolom baru tidak dikirim ke AI.
- Tombol "Catat badminton" di legenda kalender, `BadmintonSheet`, dan rute `#dashboard/badminton` dihapus: mencatat lewat popup hari (`LogButton`).

### Hasil strength/badminton di Tanya AI & badminton ke kalender HP (0.11.55)

- `crossAiRow` / `strengthAiRow` (`cross/sessionLog.ts`) dipakai konteks (`per_sesi`, maks. `CROSS_ROWS` per jenis) dan alat `riwayat_latihan`; hanya angka, catatan teks & nama sesi tidak ikut. `rencana_badminton` = tanggal s.d. `proposalEnd`. Daftar data di Setelan › Tanya AI ikut diperbarui.
- `calendarSend`: rencana badminton jadi acara `badminton-<tanggal>` (90 menit, `prefs.badminton`, bawaan 19.00). Dibatalkan = `gone`; sudah dicatat atau jamnya lewat = bukan perubahan.

### Menu Beranda selalu membuka Ringkas (0.11.56)

- `openHomeTab` (`home/homeView.ts`) dipanggil `BottomNav` dan `useSwipeNavigation` saat tujuannya Beranda: pilihan sesi kembali ke Ringkas. Jalur lain (tombol kembali, `navigate('dashboard')` setelah mengatur/check-in, tautan Keluarga) tidak memanggilnya, jadi Lengkap bertahan. Uji: `scripts/menuberanda-test.mjs`.

### Kembali ke kartu terakhir di Beranda (0.11.57)

- `home/homeScroll.ts`: saat Beranda Lengkap digulir, kartu acuan + jaraknya dari atas layar dicatat di memori per entri riwayat (`history.state.rt40HomePos`). `App` memanggil `restoreHomeScroll` saat rute jadi `dashboard`; posisi dijaga 700 ms selagi kartu dimuat dan berhenti begitu pengguna menyentuh layar. Entri baru (menu, tautan) dan muat ulang tetap dari atas. Uji: `scripts/menuberanda-test.mjs`.

### Zona HR: posisi GPS tertahan & periode 30 hari (0.11.58)

- `streams/held.ts`: posisi yang sama ≤ 10 detik lalu melompat dengan kecepatan wajar (0,5–8 m/dtk) diratakan. `buildStream` memakainya saat import; rekaman yang sudah tersimpan diratakan saat dibaca (`unheldStream`) di `timeInZones`, `windowStats`, `movingSecOf` tanpa mengubah datanya. Berhenti > 10 detik tetap berhenti.
- `lastMonthMix` (dulu `lastFourWeeksMix`) dan `IntensityPanel` memakai `ZONE_PERIOD_DAYS.month`, sama dengan kartu Zona HR.

### Zona HR dibuka di Bulanan (0.11.59)

- `ZonesCard` selalu mulai dari `month`; `localStorage` `rt40-zones-view` tidak dibaca/ditulis lagi.

## Aplikasi lebih ringan (0.11.60)

- Profil (300 lari, 250 rekaman sintetis, CPU 4×): saat dibuka ulang, waktu terbesar adalah menyusun ulang array rekaman dari IndexedDB (±0,8 dtk), padahal hasil olahannya sudah tersimpan (0.11.16).
- **Salinan ringkas** (`streams/pack.ts`, DB terpisah `rt40-stream-pack`): kanal sebagai typed array, diurai saat pertama diakses. Murni cache; `activityStreams` tetap sumber kebenaran dan skemanya tidak berubah, tidak ikut cadangan.
  - Sah bila penanda `rt40-streams-gen` (localStorage) dan daftar id sama. Penanda diganti middleware Dexie di `storage/db.ts` SEBELUM setiap mutasi tabel dan sekali lagi sesudah commit (`streams/repo.ts`). Kode yang menulis tabel ini tanpa Dexie harus memanggil `bumpStreamGen`.
  - `streamSig` dan `channelsOf` dibaca dari salinan. Jangan memakai `stream.hr` hanya untuk tahu kanalnya ada; pakai `channelsOf`.
- `estimateLthr`: jendela 20 menit stabil per rekaman disimpan (memo `lthr`).
- `allStreams` menunggu `warmDerived`; layar tidak lagi menunggunya.
- `components/ui/lazySheet.tsx`: lembar yang jarang dibuka dimuat setelah Beranda siap (`preloadSheets`) atau saat diketuk. `vite.config.ts` kelompok `bersama` menggabungkan potongan kecil per halaman pemakainya.
- Inkonsistensi: jam di Gabung lari, tanggal arsip program, dan tanggal gambar frame kini di zona aplikasi; widget "x/y hari lari" (yang dihitung memang hari). Kode mati dibuang.
- Hasil olahan dihitung ulang sekali sesudah update ini (rantai sidik jari berubah).
- Uji: `streams/pack.test.ts`, `scripts/ringan-test.mjs` (juga di CI).
