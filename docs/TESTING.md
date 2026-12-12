# Pengujian

## Otomatis (setiap perubahan)

| Perintah | Isi |
|---|---|
| `npm run typecheck` | TypeScript strict (`noUncheckedIndexedAccess`, dll.) |
| `npm run lint` | ESLint + aturan React Hooks |
| `npm test` | Vitest — unit test (IndexedDB tiruan via `fake-indexeddb`) |
| `npm run build` | Build produksi + generate service worker |
| `scripts/smoke-test.mjs` | Chromium emulasi Pixel 7: semua halaman, navigasi, manifest, SW, **offline reload**, overflow 360px, error konsol |

### Cakupan unit test Phase 1

- Schema v1 lengkap; `sourceFps: null` tersimpan apa adanya; landmark `Float32Array`.
- Ringkasan Dashboard: database kosong → nol (tanpa data karangan), urutan terbaru, batas jumlah, tanpa field berat.
- Paginasi riwayat, upsert setelan.
- Offline Readiness: tidak pernah "siap" bila satu aset gagal; Phase 1 = AI belum terpasang.
- Router & format.
- Navigasi geser: arah, dominansi horizontal, jarak/durasi minimum, zona tepi layar (gesture kembali Android), tidak berputar di ujung.

## Manual di perangkat Android (wajib, tidak bisa disimulasikan)

1. Buka URL Netlify di Chrome Android → menu ⋮ → **Install app / Tambahkan ke layar utama**.
2. Buka dari ikon: tampil standalone (tanpa address bar), ikon & warna tema benar.
3. Setelan → Kesiapan offline: App shell ✓, Service worker ✓, Model AI & WASM "belum terpasang".
4. Aktifkan **mode pesawat** → tutup & buka ulang aplikasi → semua halaman tetap terbuka.
5. Setelan → "Minta penyimpanan persisten" → catat apakah browser menyetujui.
6. Navigasi bawah nyaman dijangkau satu tangan; tidak ada teks terpotong.
7. Geser kiri/kanan di area konten berpindah tab; scroll vertikal dan gesture kembali Android tidak terganggu.

## Skenario Phase 2–6 (spesifikasi §16)

Video 1080p/4K 25 FPS, 1080p 100/120 FPS, durasi pendek/panjang, confidence rendah, cahaya buruk,
tubuh keluar frame, GPU tidak tersedia, offline. Dicatat: latency inference, processing FPS, frame drop,
queue depth, frame & landmark valid, tren memori, delegate GPU/CPU, waktu inisialisasi model.
Tidak ada klaim performa sebelum diuji di perangkat Android nyata.
