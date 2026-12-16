# Riwayat, Perbandingan & Progres (Phase 5 · tahap 2)

## Rute

| Hash | Halaman |
| --- | --- |
| `#history` | Daftar sesi: kartu dengan metrik kunci, filter sudut & rentang tanggal, mode Bandingkan |
| `#history/<id>` | Laporan sesi (tahap 1) + **Hapus sesi ini** (dengan konfirmasi) |
| `#history/compare/<a>/<b>` | Bandingkan dua sesi (a = lebih lama) |
| `#history/progress` | Grafik progres per metrik (Recharts, lazy-load — hanya dimuat di halaman ini) |

Dashboard memakai data asli: kartu biomekanika sesi terakhir + tren mini (SVG murni, tanpa Recharts).

## Keterbandingan (`src/modules/progress/compare.ts`)

| Label | Kondisi |
| --- | --- |
| **Tidak sebanding** | Sudut pandang berbeda (samping vs depan/belakang) atau sudut tidak diketahui — angka tidak dibandingkan sama sekali |
| **Sebagian sebanding** | Sudut pandang sama, tetapi salah satu: sisi kamera berbeda (kiri vs kanan); FPS berbeda kelas (< 50 vs ≥ 50) atau rasio > 1,5×; satu sesi kamera bergerak; status kualitas video berbeda; ringkasan kualitas tidak tersedia (sesi lama); posisi tubuh tidak cocok dengan sudut kamera |
| **Sebanding** | Tidak ada alasan di atas |

Setiap alasan ditampilkan sebagai catatan kualitas data.

## Delta metrik

- Hanya bila kedua nilai diketahui dan confidence keduanya **High/Medium**. Selain itu: "Tidak dibandingkan" + alasan.
- Ambang = max(√(SD_A² + SD_B²), resolusi minimum satuan): ° 2 · spm 3 · % 2 · ms 15 · % tungkai 5 · % bahu 5.
- |Δ| > ambang → **"Berubah: naik/turun"**; selain itu "Tidak berubah bermakna".
- Bahasa netral (naik/turun). Halaman selalu mengingatkan: berubah ≠ membaik; satu angka belum cukup untuk menyimpulkan perubahan teknik.

## Grafik progres

- Satu grafik = satu kelompok **sudut kamera yang sama** (pilih via chip). Sudut berbeda tidak pernah digabung dalam satu garis.
- Garis hanya menyambung titik High (hijau) / Medium (kuning). Low = cincin oranye tanpa garis. Insufficient/tidak diketahui tidak digambar.
- Minimal 2 titik High/Medium; jika kurang, ditampilkan pesan "Butuh minimal 2 sesi".
- Tooltip saat disentuh, legenda confidence, dan **tabel data per sesi** (aksesibilitas; tautan ke laporan tiap sesi).

## Hapus sesi

Dari laporan sesi → **Hapus sesi ini** → konfirmasi. Menghapus sesi, metrik, landmark, ringkasan, dan catatan. Bila sesi itu masih
terbuka di Studio, Studio tidak lagi menulis ulang hasilnya (tidak ada data yatim).

## Belum (tahap 3)

Jurnal performa, export/import JSON, hapus semua data.
