# Rekaman detail per lari (GPX) — Phase 7 tahap 4

Tab **Latihan → Lari**. Import file **GPX** per lari (mis. export dari Zepp) bersama atau sesudah arsip Strava.
Semua diproses di HP; tidak ada unggahan. Kode: `src/modules/streams`, UI: `src/features/activities/RunDetail.tsx`,
`StreamTrendsCard.tsx`. Tabel `activityStreams` (IndexedDB v6), ikut Export/Import JSON & "Hapus semua data".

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

## Analisis per lari (`analyze.ts`)
- Ringkasan: jarak, pace (waktu bergerak), waktu berhenti, HR rata-rata/maks + cakupan, cadence, naik/turun.
- **Split per km**: pace, HR & cadence (rata-rata berbobot waktu), naik/turun. Variasi pace antar km (CV).
- **Paruh awal vs akhir** (berdasarkan jarak): negative (< −2%), rata, positive (> +2%).
- **Usaha terbaik** 1 km / 5 km / 10 km / half di dalam lari (jendela geser, waktu total termasuk berhenti).
- **Decoupling pace:HR**: efisiensi (m/menit per denyut) paruh awal vs akhir waktu bergerak. Hanya bila HR ≥ 80% titik
  dan ≥ 30 menit bergerak; catatan bila tanjakan paruh berbeda > 30 m, berhenti > 10%, atau pace paruh berbeda > 5%.
- Grafik pace / HR / elevasi per 100–500 m.
- **Confidence**: insufficient (< 1 km atau < 60 titik); high (sampling ≤ 2 dtk, jeda ≤ 1, lompatan ≤ 0,5%);
  medium (≤ 5 dtk, jeda ≤ 5, lompatan ≤ 2%); selain itu low.
- Bila ada program aktif: rencana di tanggal yang sama ditampilkan berdampingan (informasi, bukan penilaian).

## Data per sesi / tren (`trends.ts`)
- Segmen 1 km & 5 km tercepat dari semua rekaman.
- **Efisiensi aerobik** hanya dari lari *sebanding*: ≥ 3 km, HR ≥ 80%, variasi pace ≤ 10%, confidence high/medium.
- Arah tren hanya ditampilkan bila ≥ 6 lari sebanding dalam ≥ 4 minggu (median 3 terakhir vs 3 pertama),
  selalu dengan catatan faktor lain (suhu, rute, tidur, kelelahan).

## Batasan
- Belum mendukung FIT/TCX dan file per aktivitas di dalam ZIP Strava (hanya `activities.csv` dari ZIP).
- Jarak GPS bisa berbeda beberapa persen dari jam/aplikasi lain. Tidak ada zona HR (butuh HR maks yang diukur).
- Belum diuji dengan file GPX Zepp asli di perangkat Android nyata.
