# Import riwayat lari & Kondisi saat ini — Phase 7 tahap 1

Menu bawah **Latihan** (pengganti "Jurnal") berisi 4 tab: **Lari · Jurnal · Strength · Jadwal**.
Strength & Jadwal adalah tahap 2 & 3 dan ditandai "Belum tersedia". Tautan lama `#journal`
diarahkan ke tab Jurnal.

## Sumber data (tanpa server, tanpa login Strava)

| File | Isi yang diambil |
|---|---|
| ZIP arsip Strava ("Download or Delete Your Account → Request Your Archive") | Hanya `activities.csv` di dalamnya. Foto/media/rute di ZIP tidak dibaca. |
| `activities.csv` saja | Sama seperti di atas. |
| `.gpx` per aktivitas (mis. export Zepp) | Jarak & waktu dari titik rute, HR dari ekstensi `hr`. Rute **tidak** disimpan. |
| `.fit` / `.tcx` | Belum didukung — dilaporkan per file, file lain tetap diimport. |

Kenapa bukan sinkron API Strava: login OAuth Strava butuh *client secret* di server, sedangkan
aplikasi ini tanpa backend (spesifikasi). Pengguna Zepp yang sudah tersambung ke Strava cukup
memakai arsip Strava.

### Detail teknis
- **ZIP dibaca tanpa dependency** (`src/modules/activities/zip.ts`): hanya central directory &
  satu entri yang dibaca lewat `Blob.slice`, dekompresi dengan `DecompressionStream('deflate-raw')`
  bawaan browser. Arsip ber-GB (banyak foto) tidak dimuat utuh ke memori. Mendukung ZIP64.
- **activities.csv**: kolom `Elapsed Time`, `Distance`, `Max Heart Rate` muncul dua kali di export
  Strava. Jarak diambil dari kolom `Distance` **kedua (meter)** agar tidak terpengaruh setelan
  km/mil akun. Bila hanya ada satu kolom jarak, nilainya dianggap km dan **ditandai** di laporan
  import. Tanggal (UTC, mis. `Dec 13, 2026, 5:30:11 AM`) diubah ke tanggal lokal HP.
- Hanya `Run`, `Trail Run`, `Virtual Run` yang diimport; aktivitas lain dihitung sebagai
  "non-lari dilewati". Baris rusak dilaporkan (baris & alasan), tidak dibuang diam-diam.
- Nilai di luar rentang wajar → `null` (HR 30–240, jarak 0–500 km).
- **Anti-duplikat**: kunci `strava:<Activity ID>`; GPX `gpx:<mulai>:<meter>`. Lari yang sama dari
  sumber berbeda (mulai ≤ 2 menit & jarak selisih ≤ 5 %) juga dilewati. Import ulang aman.
- Data tersimpan di tabel `activities` (IndexedDB v3), ikut Export/Import JSON & "Hapus semua data".

## Kondisi saat ini (`src/modules/training/fitness.ts`)

Dihitung terhadap **tanggal hari ini**, minggu dimulai Senin.

| Angka | Aturan | Kapan "—" |
|---|---|---|
| Rata-rata km/minggu (4 & 8 minggu) | total km minggu penuh ÷ jumlah minggu | riwayat belum mencakup seluruh jendela (minggu sebelum mulai mencatat tidak dihitung 0) |
| Lari per minggu, minggu aktif dari 8 | jumlah lari / minggu yang ada lari | sama |
| Perubahan volume | 4 minggu terakhir vs 4 minggu sebelumnya | < 8 minggu riwayat |
| Lari terpanjang (8 minggu) | jarak terbesar | tidak ada lari |
| Pace tipikal (8 minggu) | **median** pace lari ≥ 3 km (waktu bergerak) | < 3 lari memenuhi syarat |
| Lari tercepat per jarak (12 minggu) | rata-rata seluruh aktivitas yang jaraknya 98–110 % dari 5K/10K/Half/Full | tidak ada aktivitas di rentang itu |

- Pace < 2:30/km dianggap kesalahan data (GPS) dan diabaikan.
- Bila lari terakhir > 14 hari lalu, muncul ajakan import ulang (angka terhadap hari ini bisa
  menyesatkan bila data basi).
- Tidak ada penilaian "bagus/buruk", tidak ada estimasi VO2max, tidak ada rekomendasi latihan di
  tahap ini. Program latihan (tahap 3) akan memakai ringkasan ini sebagai titik awal.

## Pengujian
- Unit: `src/modules/activities/activities.test.ts` (CSV, tanggal, kolom duplikat, ZIP deflate/stored/ZIP64,
  GPX, duplikat lintas sumber), `src/modules/training/fitness.test.ts`, backup.
- E2E: `scripts/strava-test.mjs` (20 cek) dengan fixture sintetis `tests/fixtures/strava`
  (`python3 -I scripts/make-strava-fixtures.py`).
- **Belum diuji dengan arsip Strava asli.** Format kolom diambil dari pola export Strava yang umum;
  bila arsip asli berbeda, laporan import akan menampilkan baris yang gagal.
