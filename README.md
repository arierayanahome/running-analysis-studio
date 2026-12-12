# Running Analysis Studio — Road To 40 Edition

Laboratorium analisis biomekanika lari pribadi berbasis video. Android PWA, offline-first,
tanpa server, tanpa akun. Video diproses lokal dan **tidak pernah disimpan**.

<p>
  <img src="docs/screenshots/dashboard.png" width="260" alt="Dashboard" />
  <img src="docs/screenshots/settings.png" width="260" alt="Setelan & Offline Readiness" />
</p>

## Status

| Phase | Isi | Status |
|---|---|---|
| 1 — Foundation | React + TS + Vite, Tailwind, PWA, Dexie schema v1, Dashboard, navigasi, tema | ✅ Selesai |
| 2 — Video Engine | Upload, playback, slow motion, timeline, frame-by-frame, segmen, Quality Check | ⏳ Berikutnya |
| 3 — AI Pose Detection | MediaPipe Pose Landmarker Lite di Web Worker, GPU/CPU, skeleton | — |
| 4 — Biomechanics Engine | Sudut sendi, postur, gait, simetri, confidence | — |
| 5 — Report & Progress | Laporan, drill, jurnal, riwayat, perbandingan, export/import | — |
| 6 — Optimization & QA | Uji performa & memori di Android nyata | — |

Fitur yang belum dibangun ditandai jelas di aplikasi ("Belum tersedia — Phase N").

## Menjalankan

```bash
npm ci
npm run dev          # pengembangan
npm run check        # typecheck + lint + unit test + build
npm run build && npm run preview -- --port 4173   # uji PWA (service worker hanya aktif di build)
```

Smoke test PWA (emulasi Pixel 7, termasuk uji offline), dengan `preview` berjalan:

```bash
NODE_PATH=$(npm root -g) node scripts/smoke-test.mjs
```

## Deploy (Netlify)

Hosting statis HTTPS diperlukan agar PWA dapat di-install. `netlify.toml` sudah disiapkan.
Netlify → **Add new site → Import an existing project → GitHub** → pilih repo ini.
Build command dan publish directory terbaca otomatis dari `netlify.toml`.

## Dokumentasi

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — modul, aliran data, keputusan teknis
- [docs/TESTING.md](docs/TESTING.md) — strategi & skenario pengujian
