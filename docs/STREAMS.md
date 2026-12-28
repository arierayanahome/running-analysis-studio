# Rekaman detail per lari (GPX) — Phase 7 tahap 4

Tab **Latihan → Lari**. Import file **GPX** per lari (mis. export dari Zepp) bersama atau sesudah arsip Strava.
Semua diproses di HP; tidak ada unggahan. Kode: `src/modules/streams`, UI: `src/features/activities/RunDetail.tsx`,
`RunsPanel.tsx`. Tabel `activityStreams` (IndexedDB v6), ikut Export/Import JSON & "Hapus semua data".

## Import & penautan
- GPX dibaca titik per titik: waktu, elevasi, HR (`<hr>`/`<heartrate>`), cadence (`<cad>`/`<cadence>`/`<runcadence>`),
  dengan atau tanpa namespace (Garmin TrackPointExtension, Zepp, Strava).
- Bila lari yang sama sudah ada (kunci sama, atau mulai ≤ 2 menit & jarak selisih ≤ 5% — mis. dari arsip Strava),
  rekaman **ditautkan ke lari itu**, bukan membuat lari baru. Lari yang sudah punya rekaman tidak ditimpa.
- **Privasi: koordinat/rute tidak disimpan.** Yang disimpan: detik sejak mulai, jarak kumulatif, status bergerak,
  elevasi, HR, cadence, ringkasan kualitas.

## Pembersihan
| Aturan | Nilai |
|---|---|
| Lompatan GPS | segmen > 8 m/dtk (± 2:05/km) dan > 5 m → jarak tidak dihitung, dicatat |
| Bergerak | interval ≤ 30 dtk dan ≥ 0,5 m/dtk |
| Jeda rekaman | interval > 30 dtk (dicatat) |
| Elevasi | naik/turun dengan histeresis 3 m |
| Cadence | median < 120 → dianggap per kaki, dikali 2 (dicatat) |

## Analisa per lari (`analyze.ts`)
- Ringkasan: jarak, pace (waktu bergerak), waktu berhenti, HR rata-rata/maks + cakupan, cadence, naik/turun.
- **Split per km**: pace, HR & cadence (rata-rata berbobot waktu), naik/turun. Variasi pace antar km (CV).
- **Paruh awal vs akhir** (berdasarkan jarak): negative (< −2%), rata, positive (> +2%).
- **Usaha terbaik** 1 km / 5 km / 10 km / half di dalam lari (jendela geser, waktu bergerak — konsisten dengan split).
- **Decoupling pace:HR**: efisiensi (m/menit per denyut) paruh awal vs akhir waktu bergerak. Hanya bila HR ≥ 80% titik
  dan ≥ 30 menit bergerak; catatan bila tanjakan paruh berbeda > 30 m, berhenti > 10%, atau pace paruh berbeda > 5%.
- Grafik pace / HR / elevasi per 100–500 m.
- **Confidence**: insufficient (< 1 km atau < 60 titik); high (sampling ≤ 2 dtk, jeda ≤ 1, lompatan ≤ 0,5%);
  medium (≤ 5 dtk, jeda ≤ 5, lompatan ≤ 2%); selain itu low.
- Bila ada program aktif: rencana di tanggal yang sama ditampilkan berdampingan (informasi, bukan penilaian).

## Jenis lari (`classify.ts`, tahap 5)
Zepp/Amazfit **tidak menulis mode latihan** ke GPX (diperiksa pada file Active 3 Premium & Bip 6: nama selalu
"yyyymmdd Outdoor running", tanpa lap). Jenis lari karena itu **disarankan dari pola data**, lalu pengguna
**mengonfirmasi atau mengganti**. Hanya jenis yang dikonfirmasi yang disimpan (`Activity.runType`); saran dihitung ulang.

- Data dipotong per 10 dtk waktu bergerak, kecepatan dihaluskan 30 dtk.
- **Jalan kaki**: cadence < 128 spm (tanpa cadence: kecepatan < 55% median).
- **Dorongan**: kecepatan ≥ 1,2× dasar (median bagian lari), ≥ 20 dtk, puncak ≥ 1,25×, ≤ 8 menit.
  Dicatat menit, durasi, pace, cadence, HR puncak (+30 dtk karena HR tertinggal), recovery jalan/jog.
- Fartlek/interval hanya bila dorongan ≥ 15% waktu bergerak dan median pace-nya ≤ batas lambat tempo patokan (tanpa patokan: hanya syarat 15%). 0.11.11
- Urutan aturan: ≥ 3 dorongan → **interval** (≥ 4, durasi & recovery seragam, CV ≤ 0,3/0,35) atau **fartlek**;
  jalan ≥ 15% → **lari-jalan**; per km makin cepat (sepertiga akhir ≥ 6% lebih cepat, Spearman ≤ −0,7) → **progresif**;
  blok cepat ≥ 10 menit ≥ 10% lebih cepat dari sisanya → **tempo** (dengan pemanasan/pendinginan);
  sisanya lari rata → **tempo / moderate / long / recovery / easy** menurut patokan pace.
  Dorongan ≤ 30 dtk hanya di 40% akhir = **strides** (tetap easy).
- **Patokan pace**: dari program aktif (rentang easy/tempo); tanpa program, median pace lari ≥ 3 km 12 minggu
  terakhir (≥ 5 lari) → keyakinan rendah. Tanpa patokan, easy/moderate/tempo tidak dibedakan.
- **Rencana vs aktual**: sesi program di tanggal yang sama → sesuai / lebih berat / lebih ringan / beda jenis
  (urutan beban kasar, bukan skor). Hanya catatan, bukan penilaian.
- **Decoupling** hanya ditampilkan untuk lari rata (easy/recovery/moderate/long); untuk jenis lain disembunyikan
  dengan alasan. Efisiensi aerobik di tren juga hanya memakai lari rata.
- Lomba/time trial tidak dideteksi otomatis — pilih manual.

## Rekap mingguan/bulanan (`recap.ts`, tahap 5B)
Kartu **Rekap latihan** di tab Lari (Minggu/Bulan, navigasi periode):
- **Rencana vs aktual** per sesi lari program aktif (tanggal sama): sesuai / lebih berat / lebih ringan / beda jenis /
  dijalani (jenis belum diketahui) / terlewat / dilewati / akan datang. Bila ada beberapa lari di tanggal itu,
  yang dibandingkan jenis paling berat.
- **Lari tambahan**: lari di tanggal tanpa sesi lari terencana.
- **Volume** aktual vs rencana (km).
- **Porsi intensitas menurut jenis lari** (km): santai = easy/recovery/long/lari-jalan, sedang = moderate/progresif,
  keras = tempo/fartlek/interval/lomba; dibanding porsi rencana (easy/long/strides vs quality/lomba).
  **Bukan zona HR.** Lari tanpa jenis dihitung "belum diketahui", tidak masuk persentase.
- Jenis efektif = konfirmasi pengguna, atau saran (ditandai "(saran)" + ajakan konfirmasi).
- Hanya catatan faktual: tanpa skor, tanpa rekomendasi.

## Tren progres (`progress.ts`, tahap 5C)
Kartu **Tren progres** di tab Lari (dimuat terpisah) — hanya membandingkan bagian lari yang sebanding:
- **Pace @ HR**: pace saat HR di rentang 10 bpm yang sama (lari rata saja; HR tertinggal pada dorongan).
- **HR @ pace**: HR saat pace di rentang 30 dtk yang sama (lari rata saja).
- **Cadence** di rentang pace yang sama (semua jenis; deskriptif, tanpa "lebih baik").
- **Decoupling** lari rata ≥ 30 menit.
- **Segmen** 1 km / 5 km tercepat per lari + riwayat pecah rekor (catatan, bukan tren kebugaran).
- Data: potongan 10 dtk, bagian jalan kaki dibuang, 5 menit pertama dibuang (HR pemanasan); titik butuh ≥ 5 menit
  data di rentang. Rentang disarankan otomatis dari yang paling banyak datanya (bisa dipilih).
- Arah (membaik/menurun/relatif sama) hanya bila ≥ 6 lari dalam ≥ 28 hari: median 3 terakhir vs 3 pertama,
  ambang "relatif sama" 2% (pace), 2 bpm (HR), 1 poin (decoupling), 3 spm (cadence). Selalu dengan catatan faktor lain.

## Bandingkan 2 lari (`compare.ts`, tahap 5D)
Dari detail lari → **Bandingkan dengan lari lain** (yang sejenis & dikonfirmasi di atas) → `#runs/compare/<a>/<b>`.
- **A = lari lebih lama, B = lebih baru**; selisih ditulis B − A (pace minus = B lebih cepat). Fakta, bukan nilai.
- Ringkasan: jarak, pace, waktu bergerak, HR rata-rata/maks, cadence, naik, 1 km tercepat, decoupling (hanya lari rata).
- **Di kondisi yang sama** (keduanya lari rata): pace di rentang HR 10 bpm yang sama & HR di rentang pace 30 dtk
  yang sama, dengan ≥ 5 menit data di kedua lari — perbandingan paling adil.
- Grafik pace/HR/cadence ditumpuk pada potongan jarak yang sama; split per km berdampingan.
- Catatan otomatis bila jenis berbeda, jarak berbeda > 20%, tanjakan berbeda > 30 m, tanpa HR, atau kualitas rendah.

## Tata letak tab Lari
- **Ringkasan** (`#runs`): rekap ringkas (detail dibuka dengan "Lihat detail"), ajakan konfirmasi jenis,
  kondisi saat ini (4 angka), 5 lari terakhir. Tombol **+ Import** di atas membuka panduan & pemilih file.
- **Riwayat** (`#runs/history[/<filter>]`): filter Semua / Perlu konfirmasi / per jenis, dikelompokkan per bulan
  (bulan terbaru terbuka). "Hapus semua" di bawah. Hapus satu lari ada di halaman detail lari.
- **Progres** (`#runs/progress`): tren progres, lari tercepat per jarak, volume mingguan.

## Perkembangan bulanan (`monthly.ts`, kartu `MonthlyCard.tsx` di tab Progres)
Memakai ringkasan tiap lari (Strava & GPX): jarak, waktu bergerak, HR rata-rata, elevasi. Bulan awal = bulan lalu
(bila ada larinya); bulan berjalan dinormalkan ke hari yang sudah lewat & ditandai "berjalan".
- **Volume**: km/minggu bulan ini ÷ rata-rata 3 bulan sebelumnya (bulan sebelum lari pertama tidak dihitung).
  Patokan umum: < 0,8 turun · 0,8–1,1 stabil · 1,1–1,3 naik bertahap · > 1,3 naik tajam. Butuh ≥ 2 bulan riwayat
  & basis ≥ 3 km/minggu. Turun saat fase taper/pemulihan/lomba program → "sesuai fase".
- **Lonjakan minggu**: minggu penuh > ×1,3 rata-rata 4 minggu sebelumnya (dan ≥ 5 km lebih banyak, basis ≥ 5 km).
- **Lonjakan jarak**: satu lari > 10% lebih jauh dari lari terjauh 30 hari sebelumnya (≥ 5 km).
- **Aerobic base**: lari rata/belum diketahui 3–25 km, ber-HR, ≤ 15 m naik/km, bukan trail. Pace di rentang HR
  (median ±5 bpm), HR di rentang pace (median ±20 dtk), efisiensi (m/menit ÷ HR). Bulan ini vs 3 bulan sebelumnya;
  butuh ≥ 3 lari bulan ini & ≥ 5 lari di ≥ 2 bulan sebelumnya. "Membaik/menurun" hanya bila ≥ 2 indikator sejalan
  dan tidak ada yang berlawanan (ambang 3% pace/efisiensi, 2% HR); selain itu "belum terlihat jelas".
- **Jarak sama** (±5/10/15/21 km, lari rata): pace median & HR vs 3 bulan sebelumnya → lebih cepat+HR turun =
  efisiensi naik; lebih cepat+HR naik = usaha lebih keras; lebih lambat+HR turun = lebih santai;
  lebih lambat+HR naik = perhatikan (lelah, panas, tidur). Catatan bila tanjakan beda > 5 m/km.
- **Porsi intensitas** dari jenis lari; dinilai bila ≥ 60% km jenisnya diketahui (patokan ±75–80% santai).
- Tiap temuan punya keyakinan Tinggi/Sedang/Rendah. **Saran hanya untuk Sedang/Tinggi.** Tidak ada skor & tidak ada
  diagnosis cedera.

## Efisiensi aerobik (`trends.ts`, modul saja — kartu UI-nya digantikan tab Progres)
- Segmen 1 km & 5 km tercepat dari semua rekaman.
- **Efisiensi aerobik** hanya dari lari *sebanding*: jenis lari rata (dikonfirmasi, atau saran), ≥ 3 km, HR ≥ 80%, variasi pace ≤ 10%, confidence high/medium.
- Arah tren hanya ditampilkan bila ≥ 6 lari sebanding dalam ≥ 4 minggu (median 3 terakhir vs 3 pertama),
  selalu dengan catatan faktor lain (suhu, rute, tidur, kelelahan).

## Batasan
- Belum mendukung FIT/TCX dan file per aktivitas di dalam ZIP Strava (hanya `activities.csv` dari ZIP).
- Jarak GPS bisa berbeda beberapa persen dari jam/aplikasi lain. Tidak ada zona HR (butuh HR maks yang diukur).
- Diuji dengan 2 file GPX Zepp asli (tidak di-commit) di container; belum diuji di perangkat Android nyata.
- Saran jenis lari berbasis aturan sederhana — bisa keliru (mis. derau GPS, rute banyak lampu merah); karena itu wajib dikonfirmasi.
