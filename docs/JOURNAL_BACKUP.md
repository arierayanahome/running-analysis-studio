# Performance Journal & Data (Phase 5 · tahap 3)

## Performance Journal (`#journal`, spesifikasi §8)

Input manual — tidak ada integrasi otomatis Zepp, Amazfit, atau Strava.

| Field | Format | Rentang diterima |
| --- | --- | --- |
| Tanggal | wajib | — |
| Jarak | km, koma/titik | 0,1–300 |
| Pace rata-rata | menit:detik per km (`5:30`, `5.30`, `5'30`) — disimpan detik/km | 2:00–20:00 |
| HR rata-rata / maksimum | bpm, bulat | 30–230; maks ≥ rata-rata |
| Cadence | spm, bulat | 60–250 |
| RPE | bulat | 1–10 |
| Kondisi tubuh | teks | ≤ 200 karakter |
| Catatan latihan | teks | ≤ 1000 karakter |
| Kaitkan dengan analisis video | sesi (opsional; tanggal sama ditampilkan dulu) | — |

- Kolom kosong disimpan `null` ("tidak diketahui"), tidak pernah ditebak.
- Ubah & hapus per catatan (dengan konfirmasi).
- Tren mini (SVG) untuk pace, HR rata-rata, jarak, RPE bila ada ≥ 2 nilai. Catatan di bawahnya mengingatkan
  bahwa pace/HR dipengaruhi rute, cuaca, dan jenis latihan.
- Laporan sesi menampilkan **Jurnal latihan terkait**. Menghapus sesi tidak menghapus jurnal — hanya tautannya dilepas.

## Export JSON (Setelan → Data & cadangan)

File `road-to-40-backup-YYYY-MM-DD.json`:

```json
{
  "app": "running-analysis-studio",
  "format": 1,
  "dbVersion": 20,
  "exportedAt": "…",
  "includesLandmarks": false,
  "counts": { "sessions": 0, "analysisResults": 0, "performanceJournal": 0, "landmarks": 0 },
  "data": { "sessions": [], "analysisResults": [], "performanceJournal": [], "landmarks": [] }
}
```

- **Video tidak pernah ikut.** Setelan perangkat (tampilan overlay, model AI) juga tidak.
- Landmark per frame opsional (centang "Sertakan landmark"): angka dibulatkan 5 desimal, `NaN` → `null`. Tidak perlu untuk
  laporan, perbandingan, dan grafik.
- File berisi data latihan pribadi — aplikasi tidak mengunggahnya ke mana pun.

## Import JSON

- Ditolak dengan pesan jelas: bukan JSON, bukan file aplikasi ini, atau `format` lebih baru dari aplikasi.
- Baris divalidasi satu per satu; yang rusak **dilewati & dihitung** (bukan menggagalkan seluruh file).
- **Digabung berdasarkan UUID**: data yang sudah ada di perangkat tidak ditimpa ("Sudah ada").
- Metrik/landmark tanpa sesi (di file maupun perangkat) dilewati; jurnal tanpa sesi tetap diimpor dengan tautan dilepas.
- Satu transaksi: bila terjadi galat, tidak ada data yang berubah.
- Hasil ditampilkan per tabel: Ditambah / Sudah ada / Dilewati.

## Hapus semua data lokal

Konfirmasi dengan mengetik **HAPUS**. Menghapus sesi, metrik, landmark, laporan, catatan, jurnal, dan setelan tampilan.
Model AI **tetap terpasang** kecuali dicentang "Hapus juga model AI".
