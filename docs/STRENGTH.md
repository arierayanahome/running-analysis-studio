# Strength training — Phase 7 tahap 2

Tab **Latihan → Strength**. Semua offline, tersimpan lokal (tabel `strengthSessions`, IndexedDB v4),
ikut Export/Import JSON & "Hapus semua data".

## Library (22 latihan)
`src/modules/strength/exercises.ts`. Disesuaikan dengan alat pengguna: tanpa alat, dumbel,
barbel (dumbel yang disambung), resistance band, plate, bangku/kursi.

| Kelompok | Latihan |
|---|---|
| Kaki & pinggul | back squat (barbel), Romanian deadlift (barbel), hip thrust (barbel), goblet squat, split squat, Bulgarian split squat, reverse lunge, step-up, single-leg RDL, glute bridge, single-leg hip thrust, lateral band walk |
| Betis & kaki bawah | single-leg calf raise, bent-knee calf raise, tibialis raise |
| Core | dead bug, bird dog, side plank, front plank, Pallof press, Copenhagen plank (versi pendek) |
| Mobilitas | ankle rocker |

Tiap latihan: otot sasaran, relevansi umum untuk lari, langkah, poin penting, kesalahan umum,
versi lebih mudah/berat, alat, dosis awal (set × rentang rep/detik, istirahat), latihan satu sisi
atau tidak, dan apakah bisa diberi beban. Teks disusun sendiri; tanpa gambar dari internet.
**Tidak ada klaim mencegah/menyembuhkan cedera** (dicek unit test).

## Barbel tanpa rack (tahap 3)
Back squat ditulis untuk kondisi **tanpa rack**: beban hanya sebesar yang masih aman dinaikkan ke punggung
atas dengan terkendali. Bila sudah terlalu berat untuk itu, ganti goblet squat atau Bulgarian split squat.
RDL boleh dimulai dari barbel yang diletakkan di atas kursi.

## Template
Pemula tanpa alat (±20'), Kaki & pinggul (±30'), Core & stabilitas (±15'), Betis & kaki bawah (±15'),
Dumbel lengkap (±35'), Barbel (±40': back squat, RDL, hip thrust, calf raise, side plank), serta **Sesi kustom** (pilih latihan & urutan).

## Mode latihan
- Set per sisi (Ki/Ka) untuk latihan satu kaki; kolom kg hanya untuk latihan yang bisa diberi beban.
- **Isian awal** = nilai dari sesi terakhir yang memuat latihan itu (per sisi & urutan set);
  bila belum pernah, batas bawah target. Ditampilkan juga "Terakhir <tanggal>: …".
- Centang set → **timer istirahat** sesuai target (getar singkat saat selesai bila didukung).
- Setiap perubahan langsung tersimpan sebagai draf: aplikasi ditutup/dimuat ulang → sesi berlanjut.
- **Selesai**: RPE sesi 1–10 (opsional) + catatan. Hanya set yang dicentang yang disimpan.
  **Buang**: hapus sesi berjalan tanpa masuk riwayat.

## Saran naik level (`progressionHint`)
Hanya dari catatan pengguna sendiri, bersifat opsional. Muncul bila **2 sesi terakhir** yang memuat
latihan itu: jumlah set ≥ target, **semua** set mencapai batas atas target, dan **RPE sesi tercatat ≤ 7**.
RPE kosong → tidak ada saran (data kurang). Latihan berbeban → "pertimbangkan menambah beban sedikit";
tanpa beban → versi lebih berat.

## Riwayat & progres
Daftar sesi (durasi, jumlah set, RPE, rincian), hapus sesi. Progres per latihan: beban terberat
(bila ada beban) atau total rep/detik per sesi, grafik titik + tabel. Catatan: < 3 sesi belum
menunjukkan tren.

## Pengujian
- Unit: `src/modules/strength/strength.test.ts` (library/template, sesi, isian awal, ringkasan,
  riwayat, saran naik level), backup.
- E2E: `scripts/strength-test.mjs` (16 cek), termasuk draf setelah muat ulang & offline.

## Belum termasuk
- Strava "Weight Training" tidak diimport (Strava tidak menyimpan set/rep). Bisa ditambah bila perlu.
- Penjadwalan strength dalam minggu latihan → tahap 3 (program & jadwal).
