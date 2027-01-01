# Program & jadwal — Phase 7 tahap 3

Tab **Latihan → Jadwal**. Semua dihitung di HP (offline), tersimpan lokal di tabel `trainingPlans` &
`planWorkouts` (IndexedDB v5), ikut Export/Import JSON & "Hapus semua data". Kode: `src/modules/plan`,
UI: `src/features/plan`.

## Alur
1. **Lomba / target** — satu atau lebih lomba (tanggal, jarak, target waktu opsional).
2. **Hari latihan** — hari lari, hari long run, strength 0–2×/minggu (template yang dirotasi), minggu ringan tiap 3/4 minggu.
3. **Titik awal** — terisi dari ringkasan Strava (rata-rata 4 minggu, terpanjang 8 minggu, lari tercepat
   12 minggu sebagai acuan pace); bisa diedit atau diisi manual.
4. **Pratinjau** — jumlah minggu, volume puncak, long run maks, grafik volume per fase, cek realistis tiap lomba.
5. **Simpan** → jadwal harian. Hanya satu program aktif; **Ubah / susun ulang** menyusun ulang mulai hari ini
   (jadwal sebelum hari ini & statusnya tetap).

## Aturan generator (`generate.ts`)
| Aturan | Nilai |
|---|---|
| Kelas jarak | ≤ 7 km 5K · ≤ 15 km 10K · ≤ 30 km HM · lebih jauh FM |
| Volume puncak | 5K 30 · 10K 40 · HM 50 · FM 65 km, dibatasi hari lari × 12 km, tidak di bawah volume awal |
| Kenaikan | maks. max(10%, 3 km)/minggu; minggu ringan ×0,75 tiap N minggu. Total sesi lari terjadwal ≤ rencana + 0,5 km: easy run dipotong 0,5 km sampai batas 3 km; di minggu ringan easy run boleh dijadikan istirahat (minimal 1 tersisa). Di minggu normal hari lari tidak dihapus, jadi dengan banyak hari lari di volume kecil total bisa tetap di atas rencana (semua easy run 3 km) |
| Long run | ≤ 33% volume (40% bila ≤ 3 lari/minggu; half/full marathon selalu ≤ 40%), naik ≤ 2 km/minggu, maks. 12/16/19/32 km. Half/full marathon: di minggu bangun tidak di bawah lari terpanjang 8 minggu terakhir (tetap ≤ batas jarak dan ≤ 50% volume minggu itu) |
| Sesi berat | 1 (≤ 3 lari/minggu) atau 2; tidak bersebelahan dengan long run atau satu sama lain; fase Dasar = easy + strides |
| Easy run | ≥ 3 km, ≤ 80% long run, dibulatkan 0,5 km |
| Fase | Dasar → Bangun → Puncak → Taper → Lomba; taper: 10K/5K minggu lomba saja, HM +1, FM +2 minggu |
| Setelah lomba | pemulihan 5K/10K 1, HM 2, FM 3 minggu; tidak ada lari 2 hari setelah lomba; lalu kembali ±85% level |
| Strength | tidak di hari/sehari sebelum sesi kunci, tidak 3 hari menjelang lomba, jarak ≥ 2 hari; bila kurang tempat boleh setelah sesi berat (bukan sebelum long run); taper/pemulihan → 1× versi ringan (Core) |

## Pace (perkiraan)
Dari satu lari acuan, dikonversi dengan rumus Riegel (eksponen 1,06) ke pace 10K setara `p10`:
easy/long `p10+55…+95` s/km, tempo `p10+10…+20`, interval `p10−8…p10`, pace lomba dari target (bila diisi)
atau perkiraan. Tanpa acuan → hanya panduan effort (mis. "masih bisa ngobrol"). Semua diberi label *perkiraan*.

## Cek realistis (`assess.ts`)
- Waktu persiapan minimum: 5K 6 · 10K 8 · HM 10 · FM 16 minggu (18 bila volume < 30 km). Lomba berikutnya
  dihitung dari lomba sebelumnya.
- Target vs perkiraan: selisih > 8% (> 12% bila persiapan ≥ 16 minggu) → **ambisius** + kisaran yang lebih realistis.
- Tanpa acuan → "tidak bisa dicek". Acuan > 8 minggu atau jaraknya jauh berbeda → catatan akurasi.
- Long run maks. program kurang untuk HM/FM → catatan.
Perkiraan tidak memperhitungkan hasil latihan dan bukan prediksi hasil lomba.

## Pelacakan (`track.ts`)
- **Pencocokan**: lari hasil import di tanggal yang sama → workout lari "Selesai (Strava)"; sesi strength yang
  diselesaikan di tanggal yang sama → workout strength selesai. Tanda manual: Selesai / Lewati / Batalkan.
- **Penahanan volume otomatis** (sekali per minggu saat Jadwal dibuka): bila minggu lalu tercatat < 60% volume
  atau ≥ 2 sesi kunci terlewat, volume minggu ini ditahan di level sebelumnya (alasan ditampilkan);
  kenaikan juga dibatasi max(10%, 3 km). Volume terlewat **tidak dikejar**. Tidak dinilai bila minggu lalu
  tidak punya data sama sekali (Strava belum diimport ulang & tidak ada tanda manual), minggu awal program
  yang tidak penuh, atau minggu taper/lomba/pemulihan.

## Batasan
- Panduan umum berbasis aturan sederhana; bukan pelatih, bukan saran medis, tidak membaca HR/kelelahan.
- Pencocokan hanya per tanggal (tidak menilai apakah isi sesi sesuai).
- Belum diuji di perangkat Android nyata.
