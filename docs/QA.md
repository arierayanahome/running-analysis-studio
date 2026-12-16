# QA & Optimasi — Phase 6

> **Penting:** semua angka di bawah berasal dari **Chromium headless (emulasi Pixel 7) di mesin
> pengembang**, tanpa GPU nyata dan tanpa decoder video hardware. Angka ini **bukan** performa HP
> Android. Klaim performa baru boleh dibuat setelah checklist Android di bawah dijalankan dan laporan
> diagnostik dari perangkat nyata dikumpulkan.

## Yang ditambahkan di Phase 6

| Fitur | Lokasi | Catatan |
|---|---|---|
| Log diagnostik per analisis | `src/modules/diagnostics` | Disimpan **lokal** (tabel settings, maks. 30 entri). Isi: info perangkat (core, RAM perkiraan, layar, UA), video (resolusi, fps, codec, panjang segmen, ukuran), statistik analisis (delegate, init, inferensi rata-rata & **p95**, frame/s, antrean, frame tak terbaca), % pose valid, tren heap JS, long task. **Tanpa** video, landmark, atau nama file. Tidak ikut export JSON; ikut terhapus oleh "Hapus semua data lokal". |
| Kartu "Diagnostik & uji performa" | Setelan | 5 analisis terakhir, **Salin laporan diagnostik** (clipboard; fallback teks bila clipboard ditolak), **Hapus log**. Tidak ada yang terkirim otomatis. |
| Paksa CPU | Setelan → Pengaturan lanjutan | Lewati GPU untuk AI pose; berlaku di analisis berikutnya. Untuk HP yang GPU-nya gagal/lambat. |
| Pembersihan sesi tertinggal | `deleteStaleProcessing` (saat aplikasi dibuka) | Sesi berstatus `processing` yang lebih tua dari 30 menit (aplikasi ditutup/crash di tengah analisis) dihapus beserta landmark-nya. |

## Temuan & perbaikan

| # | Temuan | Dampak | Perbaikan |
|---|---|---|---|
| 1 | Membatalkan analisis **saat model AI masih dimuat** membuat analisis menggantung: worker dihentikan tetapi `whenReady()` tidak pernah ditolak. QA: 3 dari 5 pembatalan cepat meninggalkan sesi `processing`. | Sesi "Diproses" palsu di Riwayat; promise & closure tertahan di memori. | `PoseClient.dispose()` kini menolak promise inisialisasi; `startPose` berhenti bila dibatalkan saat sesi sedang dibuat; pembersihan sesi `processing` lama saat aplikasi dibuka. Setelah perbaikan: 5/5 pembatalan bersih. |
| 2 | Pembatalan tepat saat analisis selesai dapat meninggalkan sesi `processing`. | Sama seperti #1 (jarang). | Sesi dihapus bila run sudah bukan run aktif. |
| 3 | Di headless, delegate "GPU" (WebGL software/SwiftShader) **lebih lambat** dari CPU: ±9,5 vs ±26 frame/s pada klip 25 fps. | Tidak berlaku langsung ke HP — GPU HP nyata berbeda. | Tidak mengubah default (GPU → fallback CPU) tanpa data perangkat. Opsi **Paksa CPU** + log diagnostik agar bisa dibandingkan di HP. |
| 4 | Video 4K: Quality Check awal ±42 s di headless (decode software). | Di HP dengan decoder hardware kemungkinan jauh lebih cepat — **belum diverifikasi**. | Dicatat untuk uji perangkat. Analisis 4K tetap memakai input AI 960×540. |
| 5 | Audit re-render (§12): Studio memakai satu store `useSyncExternalStore`; progres analisis di-throttle 150 ms; waktu playback tidak lewat store (skeleton digambar langsung ke canvas). | Tidak ada long task saat playback; pindah halaman < 1 s. | Tidak perlu memoization tambahan saat ini. |

## Hasil QA otomatis (`scripts/qa-test.mjs`, 22/22 lulus)

Lingkungan: Chromium headless, emulasi Pixel 7, tanpa GPU/decoder hardware. Klip pelari 25 fps lokal
(tidak di-commit) + video sintetis dari `scripts/make-qa-fixtures.sh`.

| Area | Hasil |
|---|---|
| Bundle | entry JS 114 kB gzip (budget 140) · chunk lazy terbesar (grafik/Recharts) 115 kB gzip · aset aplikasi tanpa model AI 1,14 MB · tidak ada file video di build |
| Memori — 3× analisis ulang | heap JS halaman 5,9 → 6,5 MB (setelah GC) · waktu analisis stabil ±33 s |
| ImageBitmap | 1.010 dibuat, 0 tertinggal (semua di-close atau ditransfer ke worker) |
| Memori — 10× buka/tutup video | heap 5,9 → 6,5 MB · object URL aktif 1 → 0 · tidak ada elemen video yatim |
| 4K 25 fps (12 s) | muat + Quality Check 42 s · analisis 59 s · 5,1 frame/s · p95 inferensi ±165 ms · tanpa crash |
| 1080p 120 fps (10 s, 1.200 frame) | muat 8 s · analisis 180 s · 6,7 frame/s · tanpa crash |
| 720p 5 menit | muat 8 s · segmen analisis dibatasi 60 s |
| Pembatalan 5× di waktu acak | 0 sesi `processing`, 0 landmark/metrik yatim; analisis berikutnya normal |
| Paksa CPU | delegate CPU tercatat di log · 26 frame/s |
| Responsif | playback + skeleton: 0 long task · pindah halaman saat video diputar ±0,8 s |
| Diagnostik | laporan tersalin ke clipboard, tanpa nama file |
| Persistensi | aplikasi ditutup & dibuka ulang: sesi, log diagnostik & model AI tetap ada |
| Offline penuh | dashboard → laporan → catat jurnal → grafik progres → analisis baru, semuanya tanpa jaringan |

Heap yang diukur adalah heap JS halaman utama; memori worker AI, decoder video, dan GPU **tidak
termasuk**. Memori total proses di HP harus dilihat dari perangkat.

## Checklist Android (wajib, belum dijalankan)

Siapkan: HP Android + Chrome terbaru, aplikasi ter-install dari layar utama, model AI terpasang.
Video uji: (a) samping, tripod, 25/30 fps 1080p; (b) 100/120 fps slow-motion; (c) 4K bila HP bisa;
(d) depan/belakang; (e) video panjang > 2 menit.

1. Setelan → Diagnostik → **Hapus log** (mulai bersih).
2. Analisis video (a) dengan setelan default. Catat: apakah HP panas/patah-patah, waktu total.
3. Ulangi (a) 3× berturut-turut → aplikasi tidak melambat/crash.
4. Analisis (b) 120 fps dan (c) 4K → selesai tanpa aplikasi tertutup sendiri.
5. Video (e): pilih segmen, mulai analisis, **batalkan** di tengah 3× → Riwayat tidak menampilkan sesi "Diproses".
6. Setelan → Pengaturan lanjutan → **Paksa CPU** aktif → analisis (a) lagi → matikan kembali.
7. Putar video + skeleton slow-motion, geser timeline → tidak patah-patah.
8. Tutup aplikasi dari recent apps, buka lagi → Riwayat & laporan masih ada.
9. Mode pesawat → buka aplikasi, laporan, jurnal, analisis video lokal.
10. Setelan → Diagnostik → **Salin laporan diagnostik** → tempel ke chat untuk dianalisis.

Dari laporan itu dibandingkan GPU vs CPU, frame/s, p95 inferensi, puncak heap, long task, dan %
pose valid per jenis video — baru setelah itu default delegate, resolusi input AI, atau batas segmen
boleh diubah.

## Batasan yang tetap berlaku

- Tidak ada klaim kecepatan/akurasi untuk HP tertentu sebelum data perangkat tersedia.
- `performance.memory` hanya ada di Chrome dan bersifat perkiraan; di browser lain tren memori tercatat "—".
- Long task API tidak tersedia di semua browser; bila tidak ada, kolom long task dikosongkan, bukan dikarang.
