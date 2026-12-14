# Pengujian

## Otomatis (setiap perubahan)

| Perintah | Isi |
|---|---|
| `npm run typecheck` | TypeScript strict (`noUncheckedIndexedAccess`, dll.) |
| `npm run lint` | ESLint + aturan React Hooks |
| `npm test` | Vitest — unit test (IndexedDB tiruan via `fake-indexeddb`) |
| `npm run build` | Build produksi + generate service worker |
| `scripts/studio-test.mjs` | Video Studio: metadata, frame-by-frame, slow motion, playback, segmen, laporan usang, gesture di timeline, sesi antar-tab, cleanup object URL, deteksi duplikat 25→30, HEVC tak didukung, file rusak |
| `scripts/pose-test.mjs` | AI Pose (butuh klip pelari lokal): pasang model, Studio menawarkan pemasangan, UI responsif selama analisis (long task), pose terdeteksi, antrean ≤ 2, landmark tersimpan dengan timestamp naik, Quality Check terisi, skeleton bergerak mengikuti frame & dapat disembunyikan, batal mengembalikan hasil lama, **analisis offline**, klip tanpa manusia tidak menghasilkan landmark andal |
| `scripts/smoke-test.mjs` | Chromium emulasi Pixel 7: semua halaman, navigasi, manifest, SW, **offline reload**, overflow 360px, error konsol |

### Cakupan unit test Phase 1

- Schema v1 lengkap; `sourceFps: null` tersimpan apa adanya; landmark `Float32Array`.
- Ringkasan Dashboard: database kosong → nol (tanpa data karangan), urutan terbaru, batas jumlah, tanpa field berat.
- Paginasi riwayat, upsert setelan.
- Offline Readiness: tidak pernah "siap" bila satu aset gagal; Phase 1 = AI belum terpasang.
- Router & format.
- Navigasi geser: arah, dominansi horizontal, jarak/durasi minimum, zona tepi layar (gesture kembali Android), tidak berputar di ujung.

### Cakupan unit test Phase 2

- Parser MP4 dengan fixture sintetis (`tests/fixtures/video/`, pola uji ffmpeg — bukan video pribadi):
  H.264 25 FPS + tanggal rekam, moov di akhir file (tanpa membaca mdat), HEVC 10-bit, rotasi 90°, VFR,
  file bukan video, file terpotong.
- frameClock: konversi waktu↔frame pada 25 & 120 FPS, batas awal/akhir.
- Metrik: luma, ketajaman, selisih, deteksi duplikat (termasuk video gelap & satu duplikat palsu),
  FPS efektif, estimasi pergeseran yang diketahui.
- Evaluasi: Ready (DJI 1080p tripod), Warning (kasus aplikasi chat), Insufficient (gelap / segmen < 1 s),
  FPS tak diketahui tidak dikarang, HEVC 10-bit, sudut belum dipilih.

Fixture dibuat ulang dengan `scripts/make-video-fixtures.sh` (ffmpeg). Video nyata pengguna
**tidak pernah** di-commit; `studio-test.mjs` menerima path klip nyata sebagai argumen opsional untuk uji lokal.

### Cakupan unit test Phase 3

- Encoding landmark 33×5 (NaN untuk nilai yang tidak ada).
- Confidence: tanpa pose, High, side view dengan sisi jauh tertutup, Medium/Low/Insufficient, kaki keluar frame.
- Perencanaan frame (dibatasi jumlah frame file, stride hemat), ukuran inferensi 960 px tanpa memperbesar.
- Overlay: pemilihan frame menurut waktu tampil, letterbox `object-fit: contain`, warna per visibility.
- One Euro: meredam getaran, data mentah tidak berubah.
- Ringkasan pose & Quality Check dari hasil AI (tanpa frame → tetap pending).
- Penyimpanan: 450 frame berurutan, status `pose-ready`, hapus sesi membersihkan landmark.

Hasil uji lokal (Chromium headless, bukan HP): klip HP 1080p 30 FPS (efektif 25), 300 frame →
251 dianalisis + 49 duplikat dilewati, pose 100%, GPU, ±125 ms/frame, ±5,5 frame/detik,
antrean maks. 2, long task maks. ±60 ms. **Angka HP nyata belum diukur.**

## Manual di perangkat Android (wajib, tidak bisa disimulasikan)

1. Buka URL Netlify di Chrome Android → menu ⋮ → **Install app / Tambahkan ke layar utama**.
2. Buka dari ikon: tampil standalone (tanpa address bar), ikon & warna tema benar.
3. Setelan → Kesiapan offline: App shell ✓, Service worker ✓, Model AI & WASM "belum terpasang" (sampai dipasang di Phase 3).
4. Aktifkan **mode pesawat** → tutup & buka ulang aplikasi → semua halaman tetap terbuka.
5. Setelan → "Minta penyimpanan persisten" → catat apakah browser menyetujui.
6. Navigasi bawah nyaman dijangkau satu tangan; tidak ada teks terpotong.
7. Geser kiri/kanan di area konten berpindah tab; scroll vertikal dan gesture kembali Android tidak terganggu.

### Phase 2 — Video Studio
1. Analisis → Pilih dari galeri → file asli DJI (1080p, 2.7K, 4K; H.264 dan HEVC bila ada).
2. Video terputar lancar pada 1×, 0.75×, 0.5×, 0.25×; tombol frame ‹ › mengubah nomor frame satu per satu.
3. Metadata: resolusi, FPS, codec, tanggal rekam sesuai pengaturan kamera.
4. Quality Check selesai (catat waktunya untuk file 4K) dan statusnya masuk akal.
5. Set Mulai/Selesai segmen → "Periksa ulang untuk segmen ini".
6. HEVC yang tidak didukung HP → pesan jelas, aplikasi tidak macet.
7. Pindah tab lalu kembali → sesi masih ada. "Tutup sesi ini" → kembali ke pemilih video.

### Phase 3 — AI Pose
1. Setelan → **Pasang model AI** (Wi-Fi). Progres berjalan; setelah selesai "Siap analisis offline".
2. Analisis → buka klip → pilih sudut kamera → **Mulai analisis AI**. Catat dari "Detail teknis":
   mesin (GPU/CPU), muat model, ms/frame, frame/detik, total waktu, untuk 1080p dan 4K.
3. Selama analisis: pindah tab & scroll tetap lancar; HP tidak macet.
4. Skeleton menempel pada tubuh saat diputar 0.25× dan saat maju/mundur per frame.
5. **Batalkan analisis** di tengah jalan → kembali normal.
6. Mode pesawat → tutup & buka aplikasi → analisis AI tetap berjalan.
7. Klip dengan kaki terpotong / cahaya gelap → Quality Check "Tubuh terlihat lengkap"/"Landmark terbaca" turun.

## Skenario Phase 2–6 (spesifikasi §16)

Video 1080p/4K 25 FPS, 1080p 100/120 FPS, durasi pendek/panjang, confidence rendah, cahaya buruk,
tubuh keluar frame, GPU tidak tersedia, offline. Dicatat: latency inference, processing FPS, frame drop,
queue depth, frame & landmark valid, tren memori, delegate GPU/CPU, waktu inisialisasi model.
Tidak ada klaim performa sebelum diuji di perangkat Android nyata.
