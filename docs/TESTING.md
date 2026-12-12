# Pengujian

## Otomatis (setiap perubahan)

| Perintah | Isi |
|---|---|
| `npm run typecheck` | TypeScript strict (`noUncheckedIndexedAccess`, dll.) |
| `npm run lint` | ESLint + aturan React Hooks |
| `npm test` | Vitest — unit test (IndexedDB tiruan via `fake-indexeddb`) |
| `npm run build` | Build produksi + generate service worker |
| `scripts/studio-test.mjs` | Video Studio: metadata, frame-by-frame, slow motion, playback, segmen, laporan usang, gesture di timeline, sesi antar-tab, cleanup object URL, deteksi duplikat 25→30, HEVC tak didukung, file rusak |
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

## Manual di perangkat Android (wajib, tidak bisa disimulasikan)

1. Buka URL Netlify di Chrome Android → menu ⋮ → **Install app / Tambahkan ke layar utama**.
2. Buka dari ikon: tampil standalone (tanpa address bar), ikon & warna tema benar.
3. Setelan → Kesiapan offline: App shell ✓, Service worker ✓, Model AI & WASM "belum terpasang".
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

## Skenario Phase 2–6 (spesifikasi §16)

Video 1080p/4K 25 FPS, 1080p 100/120 FPS, durasi pendek/panjang, confidence rendah, cahaya buruk,
tubuh keluar frame, GPU tidak tersedia, offline. Dicatat: latency inference, processing FPS, frame drop,
queue depth, frame & landmark valid, tren memori, delegate GPU/CPU, waktu inisialisasi model.
Tidak ada klaim performa sebelum diuji di perangkat Android nyata.
