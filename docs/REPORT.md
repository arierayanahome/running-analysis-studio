# Laporan Sesi & Drill (Phase 5 · tahap 1)

Laporan dibuka dari **Riwayat → ketuk sesi** (`#history/<id>`) atau dari Studio (**Lihat laporan & drill**).
Laporan dibangun ulang dari IndexedDB (metrik + ringkasan sesi), sehingga tetap terbuka setelah reload,
offline, dan tanpa video. Video asli tidak pernah disimpan; tombol "Lihat frame" tidak tersedia di laporan.

## Struktur (spesifikasi §7)

| Tab | Bagian |
| --- | --- |
| Ringkasan | 1 Ringkasan sesi (+ catatan pribadi) · 2 Kualitas video · 8 Confidence & kualitas data |
| Metrik | 3 Postur · 4 Tubuh bawah · 5 Tubuh atas · 6 Gait · 7 Simetri |
| Temuan | 9 Kekuatan · 10 Area perbaikan · 11 Drill |

Cetak (ikon printer) menampilkan semua tab sekaligus — bisa disimpan sebagai PDF dari dialog cetak.
Bagikan (ikon share) mengirim **teks ringkasan** (tanpa video/landmark) lewat Web Share, atau menyalin ke clipboard.

## Data tersimpan (DB v2)

`sessions` mendapat field opsional (tidak di-index, tidak mengubah tabel lain):

- `dataVersion` — 2 untuk sesi baru; migrasi v1→v2 menandai sesi lama `1`.
- `qualitySummary` — status & item Quality Check saat analisis.
- `poseSummary` — jumlah frame, % pose/tubuh lengkap/terbaca, level confidence, GPU/CPU, waktu.
- `bioSummary` — sudut pandang, FPS efektif, langkah, cek sudut kamera, kamera bergerak, catatan.
- `notes` — catatan pribadi.

Sesi sebelum Phase 5 menampilkan **"Tidak tersedia (sesi dibuat sebelum Phase 5)"** untuk bagian yang tidak tercatat;
metriknya (analysisResults) tetap tampil.

## Aturan temuan (`src/modules/report/rules.ts`)

Prinsip:

- Hanya metrik **High/Medium** dengan nilai diketahui. Low/Insufficient tidak pernah memicu temuan.
- Bila tidak ada satu pun metrik High/Medium → tanpa temuan **dan tanpa rekomendasi latihan**.
- Bahasa: "di dalam / di luar kisaran umum", tidak pernah "ideal", "salah", skor, atau diagnosis.
- Confidence temuan = terendah dari metrik yang dipakai.
- Metrik rawan artefak hanya dipakai bila **High**:
  - CV waktu langkah — di bawah 50 fps, resolusi ±1 frame (±40 ms @25 fps) saja sudah menggelembungkan CV;
  - selisih sudut kiri–kanan (lutut, lengan) — dari tampak samping tungkai/lengan jauh tertutup (mesin membatasinya Medium).

| Temuan | Metrik | Ambang | Dasar |
| --- | --- | --- | --- |
| Batang tubuh tegak/ke belakang · condong besar · dalam kisaran | `trunk-lean` | < 2° · > 12° · 2–12° | kisaran umum |
| Cadence jauh di bawah kisaran · dalam kisaran | `cadence` | < 150 spm · 160–200 spm | kisaran umum |
| Kaki mendarat jauh di depan tubuh · dekat di bawah tubuh | `foot-position-ic-*`, `tibia-angle-ic-*` | > 30 % tungkai atau > 10° | kisaran umum (heuristik) |
| Lengan melewati garis tengah · tidak banyak menyilang | `arm-crossover-*` | > 10 % lebar bahu | kisaran umum (heuristik) |
| Panggul turun cukup besar | `pelvic-drop-*` | > 8° | kisaran umum (2D) |
| Waktu langkah kurang konsisten · ritme konsisten | `step-time-cv` (High) | > 6 % · ≤ 3 % | relatif |
| Perbedaan kiri–kanan · ritme seimbang | `step-time-symmetry`, `gct-symmetry` | > 10 % · ≤ 4 % | relatif |
| | `knee-stance-diff` (High), `arm-swing-diff` (High) | > 8° · > 15° | relatif |
| | selisih `pelvic-drop` kiri–kanan | > max(3°, variasi gabungan) | relatif |

Catatan dasar kisaran (dipakai sebagai acuan kasar, bukan target):

- Condong batang tubuh beberapa derajat ke depan umum pada pelari rekreasi; nilai sangat tegak atau sangat condong
  dicatat sebagai "di luar kisaran umum".
- Cadence pelari rekreasi umumnya ±160–180 spm dan sangat bergantung pada kecepatan & tinggi badan; hanya nilai
  **jauh** di bawah (< 150) yang dijadikan area perbaikan. Tidak ada temuan untuk cadence tinggi.
- Overstride (kaki & tulang kering jauh di depan tubuh saat initial contact) — ambang aplikasi adalah **heuristik
  2D** dan harus divalidasi dengan data lebih banyak.
- Asimetri kecil wajar. Laporan selalu menyarankan membandingkan dengan sesi lain sebelum menyimpulkan.

Ambang ada di `RANGES` dan diuji di `src/modules/report/report.test.ts`.

## Drill (`src/modules/report/drills.ts`)

Sembilan drill spesifikasi: A-Skip, B-Skip, High Knees, Butt Kicks, Wall Running Drill, Ankling, Marching,
Strides, Cadence Drill. Masing-masing: tujuan, mengapa (temuan pemicu), cara, set & repetisi, coaching cues, hindari.

Pemetaan temuan → drill:

| Temuan | Drill |
| --- | --- |
| Batang tubuh tegak | Wall Running, Marching, A-Skip |
| Batang tubuh condong besar | Wall Running, Marching, High Knees |
| Cadence rendah | Cadence Drill, Ankling, High Knees |
| Overstride | Cadence Drill, A-Skip, Wall Running |
| Lengan menyilang | Marching, A-Skip, Strides |
| Panggul turun | Marching, A-Skip |
| Langkah kurang konsisten | Cadence Drill, Strides |
| Asimetri | Marching, A-Skip, B-Skip |

Maks. 4 drill, diurutkan dari yang paling banyak dipicu temuan. Tanpa area perbaikan (dan data memadai):
Strides & A-Skip sebagai **pemeliharaan opsional**.

## Belum (tahap berikutnya)

Tahap 2: filter riwayat, perbandingan dua sesi (label sebanding), grafik progres, dashboard data nyata,
temuan relatif terhadap sesi sebelumnya. Tahap 3: jurnal performa, export/import JSON, hapus sesi/semua data.
