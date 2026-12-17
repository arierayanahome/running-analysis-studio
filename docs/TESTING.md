# Pengujian

## Otomatis (setiap perubahan)

| Perintah | Isi |
|---|---|
| `npm run typecheck` | TypeScript strict (`noUncheckedIndexedAccess`, dll.) |
| `npm run lint` | ESLint + aturan React Hooks |
| `npm test` | Vitest — unit test (IndexedDB tiruan via `fake-indexeddb`) |
| `npm run build` | Build produksi + generate service worker |
| `scripts/studio-test.mjs` | Video Studio: metadata, frame-by-frame, slow motion, playback, segmen, laporan usang, gesture di timeline, sesi antar-tab, cleanup object URL, deteksi duplikat 25→30, HEVC tak didukung, file rusak |
| `scripts/pose-test.mjs` | AI Pose (butuh klip pelari lokal): pasang model, Studio menawarkan pemasangan, UI responsif selama analisis (long task), pose terdeteksi, antrean ≤ 2, landmark tersimpan dengan timestamp naik, Quality Check terisi, skeleton bergerak mengikuti frame & dapat disembunyikan, batal mengembalikan hasil lama, **analisis offline**, klip tanpa manusia tidak menghasilkan landmark andal |
| `scripts/qa-test.mjs` | QA Phase 6 (butuh klip pelari + `scripts/make-qa-fixtures.sh`): budget bundle, heap & ImageBitmap/object URL setelah analisis & buka/tutup berulang, video 4K/120 fps/5 menit, pembatalan acak tanpa data yatim, Paksa CPU, long task saat playback, salin diagnostik, persistensi setelah aplikasi ditutup, perjalanan penuh offline. Hasil di `docs/QA.md` |
| `scripts/strength-test.mjs` | Phase 7 tahap 2: template & library, detail latihan, sesi dengan set kiri/kanan, timer istirahat, tambah set, draf setelah muat ulang, selesai (hanya set dicentang, RPE), isian dari sesi terakhir, buang sesi, saran naik level, progres per latihan, export JSON, offline, 360 px |
| `scripts/plan-test.mjs` | Phase 7 tahap 3 (jam dipatok 16 Des 2026): form kosong & validasi, titik awal dari Strava, 2 lomba + cek realistis (ambisius/tanpa target), hari lari, simpan, countdown, minggu ini, Selesai/Lewati/Batalkan, navigasi minggu, tabel semua minggu, kartu Dashboard, susun ulang, export JSON, hapus program |
| `scripts/weekly-test.mjs` | Phase 9 tahap 7D (jam dipatok Senin 14 Des 2026, data disuntik): tanpa data tanpa kartu, kartu minggu lalu (18/26 km, sesi kunci 1/2, −10% vs 20 km, terjauh, strength 1/2, sesi diistirahatkan), pemulihan 3/7 + nyeri, catatan nyeri berulang, fokus 14–20 Des (27 km, sesi kunci, volume ditahan, saran), Kamis tidak tampil, Detail → panel Lari + navigasi minggu, data belum di-import → ajakan import, 360 px, tutup kartu (16 cek) |
| `scripts/physio-test.mjs` | Phase 9 tahap 7E (Senin 14 Des 2026, 8 lari + rekaman HR sintetis): VDOT + keyakinan, VO2max HR "—" tanpa HR istirahat, HR maks tertinggi tercatat, LTHR otomatis + panduan tes, threshold pace, zona LTHR; validasi isian, LTHR dari tes 30 menit (172), VO2max HR terhitung + catatan panas, Zepp pembanding, zona Friel, tanpa skor, arah VDOT 6 bulan; distribusi intensitas + jumlah lari ber-HR + saran 80/20 + 8 minggu; zona per lari + peringatan sensor; insight Beranda `hr-low` + baris zona di ringkasan mingguan; 360 px (27 cek) |
| `scripts/load-test.mjs` | Phase 9 tahap 8A (Senin 14 Des 2026; 4 minggu easy HR 140 lalu km sama di HR 165): tanpa data tanpa kartu, rasio 1,8× (sedang), 7 hari 600 vs rata-rata 330, peringatan + saran, sumber beban & % terukur, 12 minggu + minggu ringan, strength sRPE & "?", tanpa skor, beban per lari 200, insight Beranda `load-spike` tanpa lonjakan km, baris beban di ringkasan mingguan, 360 px (14 cek) |
| `scripts/race-test.mjs` | Phase 9 tahap 8B. A (25 Mar 2027, H-10 10K target 50:00): Beranda → rencana, Jadwal → halaman lomba, acuan target, prediksi, konservatif 10 km total 50:00, HR dari LTHR + "bebas", strategi rata 5:00, checklist tidur/sepatu baru/nyeri/taper/H-3, centang & strategi tersimpan, lomba Juni tanpa checklist, 360 px. B (6 Apr 2027): kartu "selesai" di Beranda, lari lomba otomatis, 50:45 (+0:45), paruh kedua +15 dtk/km, rencana vs aktual 10 km, prediksi sebelum lomba, tandai lomba, tautan hasil di Jadwal (26 cek) |
| `scripts/priority-test.mjs` | Phase 9 tahap 8C. 6 lomba (3 Kejar PB, 3 Santai) diisi lewat form 17 Des 2026: pratinjau menandai lomba santai tanpa penilaian, hari lomba santai = 1 sesi santai bukan kunci, tanpa strength H/H-1, tanpa taper; lomba PB kunci di fase lomba; program sampai lomba terakhir; badge PB/Santai di Jadwal. 25 Jan 2027: chip Beranda = Depok, prediksi Beranda & Progres = JIM; halaman lomba santai: target 45:00 tanpa prediksi, pace rata 9:00 tanpa strategi/HR, checklist keluarga. 1 Feb: hasil vs target tanpa prediksi, tandai lari santai → easy. 360 px (24 cek) |
| `scripts/season-test.mjs` | Phase 9 tahap 8D. Program 6 lomba lewat form (17 Des 2026): tautan Jadwal → Timeline musim, 0/6 selesai, target PB "—", tanpa riwayat arah tidak disimpulkan. 15 Jul 2027 + riwayat & hasil sintetis: ringkasan 4/6 · PB 1/2 · santai 2, pengingat import untuk lomba tanpa lari, bulan Des 2026 → Des 2027, fase dasar/bangun/puncak/lomba/pemulihan, penanda hari ini antara JIM & JRF, hasil BTN −0:20 / Depok 44:25 / JIM +1:30 (long run 10 km di hari yang sama tidak terpilih), hitung mundur JRF 94 hari, kartu progres hanya lomba PB, JRF arah membaik dari ≥ 3 bulan, BTN "belum cukup data", prediksi sebelum lomba vs hasil, tautan ke halaman lomba, 360 px (21 cek) |
| `scripts/recovery-test.mjs` | Phase 9 tahap 8F. BTN 5K Kejar PB 17 Jan 2027. H+1: kartu pemulihan menggantikan "lomba selesai" & paling atas, tahap istirahat, insight tempo 20 Jan di masa pemulihan (long run 23 Jan tidak), tombol check-in membuka form, halaman lomba bagian Pemulihan. H+3 (nyeri betis 3/10, lelah/pegal 4): tahap easy pendek, insight nyeri tanpa diagnosis, saran tempo → easy di Latihan hari ini + "Pakai saran" tersimpan tanpa menimpa rencana, H+1/H+2/H+3 = tanpa nyeri/tanpa check-in/nyeri 3, syarat nyeri & lelah belum. H+6 tanpa check-in baru: tidak pernah "aman". H+8: 4 syarat terpenuhi, kartu hilang. Depok santai H+1: ±1 hari, tanpa peringatan sesi berat. 360 px (22 cek) |
| `scripts/adjust-test.mjs` | Phase 9 tahap 7C (jam dipatok 16 Des 2026): program disuntik (tempo hari ini), ajakan check-in, lelah 4 + tidur 5,5 jam → saran easy 5 km, tetap sesuai rencana / lihat saran lagi, pakai saran (rencana awal dicoret, jadwal bertanda), nyeri 6/10 → saran istirahat + status Disesuaikan, sepatu (default otomatis, km = km awal + lari sejak tanggal mulai, insight ≥ 85%, Tanpa sepatu di detail lari), cadangan berisi sepatu & keputusan, 360 px (20 cek) |
| `scripts/checkin-test.mjs` | Phase 9 tahap 7B (jam dipatok 16 Des 2026): kartu check-in kosong, form kosong ditolak, isi tidur/lelah/pegal/nyeri lutut kiri 6/10 → ringkasan + insight nyeri (saran medis, tanpa diagnosis), check-in 2 hari disuntik → lelah 3 hari & tidur < 6 jam, aksi cepat membuka form hari ini, riwayat 14 hari + hapus, cadangan berisi check-in & pengingat cadangan hilang setelah export, 360 px (20 cek) |
| `scripts/predict-test.mjs` | Phase 9 tahap 7A (jam dipatok 16 Des 2026): tanpa data tanpa kartu prediksi, 6 bulan sintetis → rentang + pace + dasar perhitungan (default 10K), program disuntik dengan target 50:00 → judul lomba, target dibandingkan/insight (atau disembunyikan saat keyakinan rendah), Detail → Progres, tabel 5K/10K/21,1K naik sesuai jarak, arah 6 bulan Jul–Des, catatan bukan janji, 360 px (15 cek) |
| `scripts/home-test.mjs` | Phase 8 tahap 6B (jam dipatok 16 Des 2026): Beranda kosong → "Mulai di sini" & tanpa insight karangan, langkah import membuka panduan, insight dari 6 bulan sintetis (volume naik tajam + saran, aerobic meningkat, data lama), tanpa keyakinan rendah, kartu minggu ini/kondisi/progres, program disuntik (hitung mundur 109 hari, 0/24 km, sesi terlewat, strength 0/2), ketuk insight → Progres, kesiapan offline ringkas, 360 px (21 cek) |
| `scripts/monthly-test.mjs` | Phase 7 tahap 5E: import CSV sintetis 6 bulan (`make-monthly-fixture.py`), bulan awal, volume naik tajam + saran, lonjakan long run & mingguan, aerobic base membaik, jarak ±10 km, keyakinan rendah tanpa saran, navigasi bulan (Oktober stabil, Desember berjalan kosong, Juni belum bisa dinilai) (19 cek) |
| `scripts/streams-test.mjs` | Phase 7 tahap 4: GPX untuk lari Strava yang sudah ada → ditautkan, GPX baru → lari + rekaman, koordinat tidak tersimpan, ringkasan/split/negative split/usaha terbaik/decoupling/grafik/kualitas, lari tanpa rekaman, export JSON, hapus lari ikut menghapus rekaman. Tahap 5: saran jenis (progresif, fartlek + 6 dorongan), ganti/konfirmasi, decoupling hanya lari rata, badge di daftar, pilih manual tanpa rekaman. Tahap 5B: rekap minggu ini/lalu/bulanan, rekap dengan program (sesuai/akan datang, rencana km). Tahap 5C: tren progres pace@HR, tanpa arah < 6 lari, decoupling, rekor segmen, cadence. Tahap 5D: bandingkan 2 lari (pilihan pembanding, A/B urut waktu, ringkasan + selisih, catatan jenis berbeda, grafik tumpuk, split). UI tab Lari: ajakan konfirmasi → filter riwayat, chip jenis, rekap ringkas, hapus dari detail (46 cek) |
| `scripts/strava-test.mjs` | Phase 7 tahap 1: menu Latihan & tab, tautan lama #journal, import ZIP Strava + GPX, duplikat lintas sumber, baris rusak dilaporkan, kondisi saat ini, 5 lari terakhir, tab Progres (grafik + tabel), riwayat per bulan, import ulang ZIP64, file salah, hapus dari detail, export JSON, import offline, overflow 360 px |
| `scripts/smoke-test.mjs` | Chromium emulasi Pixel 7: semua halaman, navigasi bawah baru (Beranda/Lari/＋/Latihan/Video), sub-menu Video, aksi cepat, Setelan dari Beranda, manifest, SW, **offline reload**, overflow 360px, error konsol |

### Cakupan unit test Phase 1

- Schema v1 lengkap; `sourceFps: null` tersimpan apa adanya; landmark `Float32Array`.
- Ringkasan Dashboard: database kosong → nol (tanpa data karangan), urutan terbaru, batas jumlah, tanpa field berat.
- Paginasi riwayat, upsert setelan.
- Offline Readiness: tidak pernah "siap" bila satu aset gagal; Phase 1 = AI belum terpasang.
- Router & format.
- Navigasi geser: arah, dominansi horizontal, jarak/durasi minimum, zona tepi layar (gesture kembali Android), tidak berputar di ujung.

### Cakupan unit test Phase 2

- Parser MP4 dengan fixture sintetis (`tests/fixtures/video/`, pola uji ffmpeg — bukan video pribadi):
  H.264 25 FPS + tanggal rekam, moov di akhir file (tanpa membaca mdat), HEVC 10-bit, rotasi 90°, VFR,
  file bukan video, file terpotong.
- frameClock: konversi waktu↔frame pada 25 & 120 FPS, batas awal/akhir.
- Metrik: luma, ketajaman, selisih, deteksi duplikat (termasuk video gelap & satu duplikat palsu),
  FPS efektif, estimasi pergeseran yang diketahui.
- Evaluasi: Ready (DJI 1080p tripod), Warning (kasus aplikasi chat), Insufficient (gelap / segmen < 1 s),
  FPS tak diketahui tidak dikarang, HEVC 10-bit, sudut belum dipilih.

Fixture dibuat ulang dengan `scripts/make-video-fixtures.sh` (ffmpeg). Video nyata pengguna
**tidak pernah** di-commit; `studio-test.mjs` menerima path klip nyata sebagai argumen opsional untuk uji lokal.

### Cakupan unit test Phase 3

- Encoding landmark 33×5 (NaN untuk nilai yang tidak ada).
- Confidence: tanpa pose, High, side view dengan sisi jauh tertutup, Medium/Low/Insufficient, kaki keluar frame.
- Perencanaan frame (dibatasi jumlah frame file, stride hemat), ukuran inferensi 960 px tanpa memperbesar.
- Overlay: pemilihan frame menurut waktu tampil, letterbox `object-fit: contain`, warna per visibility.
- One Euro: meredam getaran, data mentah tidak berubah.
- Ringkasan pose & Quality Check dari hasil AI (tanpa frame → tetap pending).
- Penyimpanan: 450 frame berurutan, status `pose-ready`, hapus sesi membersihkan landmark.

Hasil uji lokal (Chromium headless, bukan HP): klip HP 1080p 30 FPS (efektif 25), 300 frame →
251 dianalisis + 49 duplikat dilewati, pose 100%, GPU, ±125 ms/frame, ±5,5 frame/detik,
antrean maks. 2, long task maks. ±60 ms. **Angka HP nyata belum diukur.**

### Cakupan unit test Phase 4

- Geometri: sudut diketahui, tanda arah lari, titik hilang/degenerate → null.
- Pelari sintetis (`synthetic.ts`): cadence pada 25/50/120 fps, arah kiri, GCT/flight time (ditahan < 50 fps,
  Medium 50 fps, High 120 fps), postur/siku/ayunan lengan, invarian skala & aspek, rotasi kamera, derau, kaki tertukar.
- Confidence: kaki hilang, visibility rendah, frame andal < 50%, < 2 siklus, kamera bergerak, duplikat, sudut kamera tak cocok/tidak diketahui, view frontal.
- Kecepatan putar adaptif pengambilan frame; Quality Check "Sudut kamera" dari landmark.

`scripts/journal-test.mjs` (e2e, data sintetis): validasi & simpan jurnal, tautan ke laporan, tren, export (dengan/tanpa landmark, tanpa video),
hapus semua (HAPUS), import + import ulang (merge UUID), file asing ditolak, offline.

`scripts/progress-test.mjs` (e2e, data sintetis di IndexedDB): kartu & filter riwayat, Sebanding/Sebagian/Tidak sebanding,
delta berubah vs tidak, grafik lazy + Low tanpa garis + tabel + tooltip, dashboard tren, hapus sesi, offline.

`scripts/report-test.mjs` (e2e, klip lokal): ringkasan DB v2 tersimpan, laporan dari Studio & Riwayat, 11 bagian,
temuan & drill, catatan pribadi, buka ulang setelah reload offline, sesi tak dikenal.

`scripts/bio-test.mjs` (e2e, klip lokal): kartu & grup metrik, badge confidence, "Tidak diketahui" + alasan,
GCT ditahan pada 25 fps, tanpa skor/diagnosis, analysisResults + status `completed`, penanda event melompat,
label fase, "Lihat frame", toggle label sudut, ganti sudut → frontal & tersimpan ulang.

Hasil lokal (Chromium headless) klip HP 30 FPS (efektif 25): analisis pose ±46–49 s (Phase 3: ±55 s; di lokal
AI yang membatasi, ±140 ms/frame), 22–26 langkah, cadence ±179 spm (Medium), GCT ditahan. Klip ini diambil
diagonal dengan kamera bergerak, sehingga sudut sendi berstatus Medium/Low — bukan acuan akurasi.

## Manual di perangkat Android (wajib, tidak bisa disimulasikan)

1. Buka URL aplikasi (GitHub Pages) di Chrome Android → menu ⋮ → **Install app / Tambahkan ke layar utama**.
2. Buka dari ikon: tampil standalone (tanpa address bar), ikon & warna tema benar.
3. Setelan → Kesiapan offline: App shell ✓, Service worker ✓, Model AI & WASM "belum terpasang" (sampai dipasang di Phase 3).
4. Aktifkan **mode pesawat** → tutup & buka ulang aplikasi → semua halaman tetap terbuka.
5. Setelan → "Minta penyimpanan persisten" → catat apakah browser menyetujui.
6. Navigasi bawah nyaman dijangkau satu tangan; tidak ada teks terpotong.
7. Geser kiri/kanan di area konten berpindah tab; scroll vertikal dan gesture kembali Android tidak terganggu.

### Phase 2 — Video Studio
1. Analisis → Pilih dari galeri → file asli DJI (1080p, 2.7K, 4K; H.264 dan HEVC bila ada).
2. Video terputar lancar pada 1×, 0.75×, 0.5×, 0.25×; tombol frame ‹ › mengubah nomor frame satu per satu.
3. Metadata: resolusi, FPS, codec, tanggal rekam sesuai pengaturan kamera.
4. Quality Check selesai (catat waktunya untuk file 4K) dan statusnya masuk akal.
5. Set Mulai/Selesai segmen → "Periksa ulang untuk segmen ini".
6. HEVC yang tidak didukung HP → pesan jelas, aplikasi tidak macet.
7. Pindah tab lalu kembali → sesi masih ada. "Tutup sesi ini" → kembali ke pemilih video.

### Phase 3 — AI Pose
1. Setelan → **Pasang model AI** (Wi-Fi). Progres berjalan; setelah selesai "Siap analisis offline".
2. Analisis → buka klip → pilih sudut kamera → **Mulai analisis AI**. Catat dari "Detail teknis":
   mesin (GPU/CPU), muat model, ms/frame, frame/detik, total waktu, untuk 1080p dan 4K.
3. Selama analisis: pindah tab & scroll tetap lancar; HP tidak macet.
4. Skeleton menempel pada tubuh saat diputar 0.25× dan saat maju/mundur per frame.
5. **Batalkan analisis** di tengah jalan → kembali normal.
6. Mode pesawat → tutup & buka aplikasi → analisis AI tetap berjalan.
7. Klip dengan kaki terpotong / cahaya gelap → Quality Check "Tubuh terlihat lengkap"/"Landmark terbaca" turun.

### Phase 4 — Biomekanika
1. Analisis klip side view (tripod, setinggi pinggul, tegak lurus arah lari) 25 fps dan 100/120 fps.
   Catat waktu total & "Pengambilan" di Detail teknis (putar ×…, jeda, isi celah) — bandingkan dengan Phase 3 (88,7 s).
2. Kartu "Hasil biomekanika": cadence masuk akal (hitung manual langkah dalam 10 s), GCT hanya muncul di 100/120 fps.
3. Ketuk penanda IC/TO di bawah timeline → frame menunjukkan kaki menapak / lepas landas.
4. Label sudut di skeleton terbaca; tombol "Sudut" menyembunyikan.
5. Ganti sudut kamera ke Depan → metrik berubah ke metrik frontal. Klip depan/belakang: simetri & condong samping.
6. Klip diagonal → peringatan "tidak cocok dengan sudut kamera", sudut sendi Low.
7. Tata letak Studio: tab Hasil / Kualitas / Sesi, langkah ①②③ sebelum analisis, kartu ringkasan, chip kategori,
   ketuk metrik → panel bawah (tutup dengan × atau ketuk latar). Halaman tidak perlu scroll panjang.

### Phase 5 — Laporan (tahap 1)
1. Setelah analisis → **Lihat laporan & drill** → laporan dengan tab Ringkasan / Metrik / Temuan.
2. Riwayat → ketuk sesi → laporan yang sama. Mode pesawat + tutup/buka aplikasi → laporan tetap terbuka.
3. Sesi lama (sebelum update) → bagian kualitas/confidence "Tidak tersedia (sesi dibuat sebelum Phase 5)", metrik tetap tampil.
4. Temuan hanya dari metrik High/Medium; klip buruk (kamera goyang, kaki terpotong) → "Tidak ada rekomendasi latihan".
5. Buka drill → tujuan, mengapa, cara, set & repetisi, cues, hindari.
6. Catatan pribadi → Simpan → buka ulang laporan, catatan masih ada.
7. Ikon share → teks ringkasan (WhatsApp dsb.). Ikon printer → semua bagian tercetak / simpan PDF.

### Phase 5 — Riwayat & progres (tahap 2)
1. Analisis ≥ 3 video dengan sudut kamera sama (idealnya samping, tripod) di hari berbeda.
2. Riwayat: kartu menampilkan cadence/condong/simetri + titik confidence; filter Samping / Depan-belakang / 30 hari.
3. **Bandingkan** → pilih 2 sesi → label Sebanding/Sebagian/Tidak sebanding + alasan; metrik Low "Tidak dibandingkan".
4. Bandingkan sesi samping vs depan → "Tidak sebanding", tanpa angka.
5. Tab **Progres** → grafik per metrik; Low berupa cincin tanpa garis; tabel data di bawah; sentuh titik → tooltip.
6. Dashboard: kartu sesi terakhir + tren mini muncul setelah ≥ 2 sesi sebanding.
7. Laporan → **Hapus sesi ini** → konfirmasi → sesi hilang dari Riwayat & grafik.
8. Mode pesawat: Riwayat, Bandingkan, dan Progres tetap terbuka.

### Phase 5 — Jurnal & data (tahap 3)
1. Jurnal → **Catat** → isi pace "5:75" → pesan format; HR maks < rata-rata → pesan. Perbaiki → tersimpan.
2. Kaitkan catatan ke sesi analisis → laporan sesi menampilkan "Jurnal latihan terkait".
3. ≥ 2 catatan → tren mini pace/HR/jarak/RPE.
4. Setelan → **Export JSON** → file terunduh (buka: tidak ada video). Simpan ke Drive.
5. **Hapus semua data lokal** → ketik HAPUS → Riwayat & Jurnal kosong, model AI tetap terpasang.
6. **Import JSON** file tadi → tabel Ditambah; import lagi → semua "Sudah ada".
7. Mode pesawat → Jurnal tetap terbuka.

### Phase 7 — Import Strava (tahap 1)
1. strava.com (browser) → Settings → My Account → Download or Delete Your Account → Request Your Archive. Unduh ZIP dari email ke HP.
2. Latihan → Lari → **Pilih file** → ZIP tadi. Cek jumlah lari baru, non-lari dilewati, baris gagal.
3. Bandingkan beberapa lari (jarak, pace, HR) dengan aplikasi Strava. Jarak harus km.
4. Import ZIP yang sama lagi → 0 baru. Export 1 lari dari Zepp sebagai GPX → terdeteksi "sudah ada".
5. Kondisi saat ini: rata-rata/minggu & lari terpanjang masuk akal dibanding ingatan sendiri.

### Phase 7 — Strength (tahap 2)
1. Latihan → Strength → mulai template → isi kg/rep, centang set → timer istirahat & getar.
2. Tutup aplikasi di tengah sesi, buka lagi → sesi berlanjut.
3. Selesai dengan RPE → riwayat & progres. Sesi berikutnya: angka terisi dari sesi terakhir.
4. Input angka nyaman dipakai dengan satu tangan (keyboard angka muncul).

### Phase 7 — Program & jadwal (tahap 3)
1. Import arsip Strava terbaru → Latihan → Jadwal. Cek titik awal (volume, terpanjang, lari acuan) masuk akal.
2. Isi lomba (mis. 10K 4 Apr 2027 + lomba berikutnya), hari lari, strength/minggu → baca pratinjau & catatan realistis.
3. Simpan → cek minggu ini, tandai Selesai/Lewati. Setelah lari & import ulang Strava, sesi di tanggal yang sama otomatis "Selesai".
4. Dashboard menampilkan latihan hari ini/berikutnya.

### Phase 7 — Rekaman detail GPX (tahap 4)
1. Export GPX beberapa lari dari Zepp → Latihan → Lari → Pilih file (bisa beberapa sekaligus).
2. Cek laporan import: "x rekaman detail ditautkan". Lari yang sama dari Strava tidak terduplikasi.
3. Buka lari → bandingkan jarak, pace, HR, split dengan aplikasi Zepp. Catat selisih.

### Phase 6 — Uji perangkat (pakai alat diagnostik)
Checklist lengkap ada di `docs/QA.md` → "Checklist Android". Setelah pengujian:
Setelan → **Diagnostik & uji performa** → **Salin laporan diagnostik** → tempel ke chat.

## Skenario Phase 2–6 (spesifikasi §16)

Video 1080p/4K 25 FPS, 1080p 100/120 FPS, durasi pendek/panjang, confidence rendah, cahaya buruk,
tubuh keluar frame, GPU tidak tersedia, offline. Dicatat: latency inference, processing FPS, frame drop,
queue depth, frame & landmark valid, tren memori, delegate GPU/CPU, waktu inisialisasi model.
Tidak ada klaim performa sebelum diuji di perangkat Android nyata.
