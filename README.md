# Running Analysis Studio — Road To 40 Edition

Laboratorium analisis biomekanika lari pribadi berbasis video. Android PWA, offline-first,
tanpa server, tanpa akun. Video diproses lokal dan **tidak pernah disimpan**.

**Aplikasi:** https://arierayanahome.github.io/running-analysis-studio/ — buka di Chrome Android → ⋮ → *Install app*.
(Alamat lama di Netlify dibekukan di versi Phase 7 tahap 1 karena kuota deploy habis.)

<p>
  <img src="docs/screenshots/dashboard.png" width="260" alt="Dashboard" />
  <img src="docs/screenshots/settings.png" width="260" alt="Setelan & Offline Readiness" />
</p>

## Status

| Phase | Isi | Status |
|---|---|---|
| 1 — Foundation | React + TS + Vite, Tailwind, PWA, Dexie schema v1, Dashboard, navigasi, tema | ✅ Selesai |
| 2 — Video Engine | Upload, playback, slow motion, timeline, frame-by-frame, segmen, Quality Check | ✅ Selesai |
| 3 — AI Pose Detection | MediaPipe Pose Landmarker Lite di Web Worker, GPU/CPU, skeleton, confidence, landmark tersimpan | ✅ Selesai |
| 4 — Biomechanics Engine | Sudut sendi, postur, event gait, cadence, GCT (≥ 50 fps), simetri, confidence | ✅ Selesai |
| 5 — Report & Progress | Laporan, temuan & drill (docs/REPORT.md); riwayat, perbandingan, grafik, dashboard (docs/PROGRESS.md); jurnal, export/import JSON, hapus data (docs/JOURNAL_BACKUP.md) | ✅ Selesai |
| 7 — Latihan | Tahap 1: import arsip Strava/GPX, kondisi saat ini (docs/STRAVA_IMPORT.md). Tahap 2: strength training — library 22 latihan (termasuk barbel), template, mode latihan, progres (docs/STRENGTH.md). Tahap 3: program & jadwal multi-lomba, cek realistis target, pencocokan Strava, penahanan volume otomatis (docs/PLAN.md). Tahap 4: rekaman detail GPX per lari — split, grafik, usaha terbaik, decoupling, tren (docs/STREAMS.md) | ✅ Selesai |
| 6 — Optimization & QA | Log diagnostik lokal + "Salin laporan diagnostik", opsi Paksa CPU, QA otomatis (memori, video berat, pembatalan, offline, bundle) — docs/QA.md. **Belum diuji di Android nyata** | 🧪 Menunggu uji perangkat |

Fitur yang belum dibangun ditandai jelas di aplikasi ("Belum tersedia — Phase N").

## Menjalankan

```bash
npm ci
npm run dev          # pengembangan
npm run check        # typecheck + lint + unit test + build
npm run build && npm run preview -- --port 4173   # uji PWA (service worker hanya aktif di build)
```

Uji di browser (emulasi Pixel 7), dengan `preview` berjalan:

```bash
NODE_PATH=$(npm root -g) node scripts/smoke-test.mjs    # PWA: halaman, manifest, SW, offline
NODE_PATH=$(npm root -g) node scripts/studio-test.mjs   # Video Studio (Phase 2)
NODE_PATH=$(npm root -g) node scripts/pose-test.mjs out/ klip-pelari.mp4   # AI Pose (Phase 3, klip lokal)
NODE_PATH=$(npm root -g) node scripts/bio-test.mjs out/ klip-pelari.mp4    # Biomekanika (Phase 4, klip lokal)
NODE_PATH=$(npm root -g) node scripts/report-test.mjs out/ klip-pelari.mp4 # Laporan & drill (Phase 5, klip lokal)
NODE_PATH=$(npm root -g) node scripts/progress-test.mjs out/                 # Riwayat/bandingkan/progres (data sintetis)
NODE_PATH=$(npm root -g) node scripts/journal-test.mjs out/                  # Jurnal, export/import, hapus semua (data sintetis)
NODE_PATH=$(npm root -g) node scripts/strength-test.mjs out/                 # Strength training
NODE_PATH=$(npm root -g) node scripts/strava-test.mjs out/                   # Import Strava/GPX & kondisi saat ini (fixture sintetis)
node scripts/make-gpx-fixtures.mjs && NODE_PATH=$(npm root -g) node scripts/streams-test.mjs out/  # Rekaman detail GPX
NODE_PATH=$(npm root -g) node scripts/plan-test.mjs out/                     # Program & jadwal (jam dipatok 16 Des 2026)
scripts/make-qa-fixtures.sh && NODE_PATH=$(npm root -g) node scripts/qa-test.mjs out/ klip-pelari.mp4  # QA Phase 6 (±15 menit)
```

`npm run dev`/`build` otomatis menyalin runtime WASM MediaPipe dari `node_modules` ke
`public/ai/mediapipe-<versi>/` (tidak di-commit). Model `public/ai/models/pose_landmarker_lite.task`
(Apache 2.0, ±5,8 MB) disimpan di repo agar build tidak butuh jaringan.

## Deploy (GitHub Pages)

Hosting statis HTTPS diperlukan agar PWA dapat di-install. Workflow `.github/workflows/pages.yml`
menjalankan unit test lalu build (`BASE_PATH=/running-analysis-studio/`) dan deploy ke GitHub Pages
**setiap ada merge ke `main`** (atau manual lewat *Run workflow*). Aktivasi sekali:
repo → Settings → Pages → Source: **GitHub Actions**.

Semua URL di aplikasi relatif terhadap `base`, jadi build yang sama bisa di root (`BASE_PATH` kosong,
mis. Netlify dengan `netlify.toml`) maupun di subfolder.

### Pindah alamat (data tetap di HP)
Alamat berbeda = penyimpanan browser berbeda. Di app lama: Setelan → **Export JSON**. Install app dari
alamat baru → Setelan → **Import JSON**. Model AI dipasang ulang dari Setelan (±21 MB).

## Dokumentasi

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — modul, aliran data, keputusan teknis
- [docs/TESTING.md](docs/TESTING.md) — strategi & skenario pengujian
- [docs/BIOMECHANICS.md](docs/BIOMECHANICS.md) — rumus, definisi sudut, event gait, aturan confidence, keterbatasan 2D
