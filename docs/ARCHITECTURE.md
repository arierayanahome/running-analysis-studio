# Arsitektur

## Prinsip

**Lightweight engine, powerful analysis.** Semua pemrosesan lokal, tanpa backend, tanpa CDN saat runtime.
Akurasi dan kejujuran data di atas jumlah fitur: nilai yang tidak diketahui ditampilkan sebagai
"Tidak diketahui", metrik tanpa data memadai tidak ditampilkan.

## Struktur folder

```
src/
  app/            App shell, router hash, BottomNav
  pages/          Dashboard, NewAnalysis, History, Journal, Settings (lazy-load kecuali Dashboard)
  components/     Komponen bersama (BrandMark, SessionList, OfflineReadinessCard)
    ui/           Primitif UI: Card, StatTile, StatusBadge, ConfidenceBadge, QualityBadge, ...
  modules/
    storage/      Local Storage Engine — Dexie (IndexedDB), schema, repositori, useLiveQuery
    pwa/          PWA & Offline Manager — readiness, storage persist, update prompt
    video/        (Phase 2) Video Engine
    pose/         (Phase 3) Pose Detection Engine (Web Worker)
    biomechanics/ (Phase 4) Biomechanics Engine — TypeScript murni, tanpa React
    report/       (Phase 5) Analysis Report Engine + Drill Library
    progress/     (Phase 5) Progress Tracker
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
| `registerType: 'prompt'` + `clientsClaim` | Instalasi pertama langsung offline-ready; pembaruan berikutnya menunggu persetujuan pengguna agar tidak me-reload di tengah analisis |
| Workbox `maximumFileSizeToCacheInBytes` | Default 2 MB akan melewatkan WASM/model tanpa error — dinaikkan saat Phase 3 |

## Database (Dexie / IndexedDB)

Schema v1 sesuai spesifikasi §14: `sessions`, `analysisResults`, `landmarks`, `performanceJournal`, `settings`.
Landmark disimpan sebagai `Float32Array` (33 × [x, y, z, visibility]) — jauh lebih hemat dari array objek.

**Versioning:** versi yang sudah dirilis tidak boleh diubah. Perubahan = `version(N+1).stores(...).upgrade(...)`.

**Video asli tidak pernah masuk database.** Tidak ada Base64, tidak ada frame tersimpan secara default.

## Offline Readiness

`modules/pwa/readiness.ts` memeriksa Cache Storage secara nyata. Status "Siap analisis offline"
hanya muncul bila app shell, service worker, model AI, **dan** WASM semuanya terverifikasi.
Pada Phase 1, model & WASM berstatus "Belum terpasang (Phase 3)".

## Risiko teknis yang dipantau (dari audit awal)

| ID | Risiko | Rencana |
|---|---|---|
| V1 | HEVC/10-bit tidak selalu dapat di-decode Chrome Android | Phase 2: deteksi `canPlayType`/MediaCapabilities + pesan jelas |
| V2 | Browser tidak memberi FPS/codec | Phase 2: parser header MP4 kecil (mvhd/stts/stsd); fallback estimasi berlabel |
| V3 | Mode slow-motion DJI: timestamp file ≠ waktu nyata | Phase 2: verifikasi dengan file asli + faktor waktu yang dikonfirmasi pengguna |
| V4 | Seek tidak frame-accurate | Phase 2: stepping berdasar durasi frame; analisis sekuensial via rVFC |
| V5 | 25 FPS = 40 ms/frame | Ground contact time ditandai Insufficient pada 25 FPS |
| V6 | Memori ImageBitmap 4K | Resize saat `createImageBitmap`, antrean ≤ 2, `close()` wajib |
| M1–M3 | MediaPipe di worker, GPU delegate, timestamp monoton | Phase 3: spike teknis dulu, fallback CPU otomatis |
| P2 | IndexedDB dapat dihapus browser | `navigator.storage.persist()` + Export JSON (Phase 5) |
