# Running Analysis Studio — Road To 40 Edition

Dashboard latihan lari pribadi: program & jadwal, riwayat dan perkembangan lari (Strava & GPX Zepp),
strength training, insight & rekomendasi berbasis data — plus **analisa teknik lari dari video** sebagai salah satu fitur.
Android PWA, offline-first, tanpa server, tanpa akun. Semua data tersimpan di perangkat; video diproses lokal dan
**tidak pernah disimpan**.

**Aplikasi:** https://arierayanahome.github.io/running-analysis-studio/ — buka di Chrome Android → ⋮ → *Install app*.
(Alamat lama di Netlify dibekukan di versi Phase 7 tahap 1 karena kuota deploy habis.)

<p>
  <img src="docs/screenshots/beranda.png" width="240" alt="Beranda insight" />
  <img src="docs/screenshots/lari-progres.png" width="240" alt="Lari — perkembangan bulanan" />
  <img src="docs/screenshots/lari-riwayat.png" width="240" alt="Lari — riwayat per bulan" />
</p>

<sub>Screenshot memakai data sintetis.</sub>

## Navigasi

**Beranda** (insight semua latihan) · **Lari** (ringkasan, riwayat, progres) · **＋ aksi cepat** · **Latihan**
(jadwal, strength, jurnal) · **Video** (analisa teknik & riwayatnya). Setelan lewat ikon ⚙ di Beranda.

## Status

| Phase | Isi | Status |
|---|---|---|
| 1 — Foundation | React + TS + Vite, Tailwind, PWA, Dexie schema v1, Dashboard, navigasi, tema | ✅ Selesai |
| 2 — Video Engine | Upload, playback, slow motion, timeline, frame-by-frame, segmen, Quality Check | ✅ Selesai |
| 3 — AI Pose Detection | MediaPipe Pose Landmarker Lite di Web Worker, GPU/CPU, skeleton, confidence, landmark tersimpan | ✅ Selesai |
| 4 — Biomechanics Engine | Sudut sendi, postur, event gait, cadence, GCT (≥ 50 fps), simetri, confidence | ✅ Selesai |
| 5 — Report & Progress | Laporan, temuan & drill (docs/REPORT.md); riwayat, perbandingan, grafik, dashboard (docs/PROGRESS.md); jurnal, export/import JSON, hapus data (docs/JOURNAL_BACKUP.md) | ✅ Selesai |
| 7 — Latihan | Tahap 1: import arsip Strava/GPX, kondisi saat ini (docs/STRAVA_IMPORT.md). Tahap 2: strength training — library 22 latihan (termasuk barbel), template, mode latihan, progres (docs/STRENGTH.md). Tahap 3: program & jadwal multi-lomba, cek realistis target, pencocokan Strava, penahanan volume otomatis (docs/PLAN.md). Tahap 4: rekaman detail GPX per lari — split, grafik, usaha terbaik, decoupling, tren (docs/STREAMS.md) | ✅ Selesai |
| 7.5 — Analisa lari | Jenis lari otomatis + konfirmasi (5A), rekap minggu/bulan rencana vs aktual (5B), tren progres per sesi (5C), bandingkan 2 lari (5D), perkembangan bulanan: volume & lonjakan, aerobic base, jarak sama, porsi intensitas (5E) — docs/STREAMS.md | ✅ Selesai |
| 8 — Dashboard latihan | Navigasi baru Beranda/Lari/＋/Latihan/Video (6A), Beranda insight dengan prioritas & keyakinan (6B), perapian layar kecil & dokumentasi (6C) — docs/ARCHITECTURE.md | ✅ Selesai |
| 9 — Prediksi & check-in | Prediksi waktu lomba dari usaha tercepat 6 minggu (Riegel) + keyakinan, banding target, arah 6 bulan (7A) — docs/ARCHITECTURE.md · check-in pemulihan harian: tidur, lelah, pegal, nyeri + insight & pengingat cadangan (7B), saran penyesuaian latihan hari ini dari check-in + km sepatu (7C), ringkasan mingguan + fokus minggu ini (7D), zona HR + estimasi VO2max (VDOT & HR), LTHR & threshold pace, distribusi intensitas 80/20 (7E), beban latihan TRIMP + rasio 7 hari vs 4 minggu (8A), rencana hari lomba: pacing per km, checklist race week, hasil vs rencana (8B), prioritas lomba Kejar PB vs Santai (8C), timeline musim lomba + arah prediksi ke target PB (8D), pemulihan setelah lomba: tahap harian, cek nyeri H+1–H+3, syarat kembali ke sesi berat (8F) | ✅ Selesai |
| 9A — Beranda ringkas | Layar pertama muat 1 tangkapan layar: sapaan + total hari/km lari, insight di popup 💡 (angka = jumlah), check-in pagi di ikon 🫀 dengan angka Zepp (tidur, HRV, RHR, fatigue, fitness) vs rata-rata 7 hari tanpa skor gabungan, prediksi 5K/10K/21K/42K (21K/42K terkunci sampai long run cukup), kalender titik bulanan (lari/badminton/strength), badminton dari Strava atau dicatat manual, nama sapaan di Setelan, tampilan semua tab lebih rapat — docs/ARCHITECTURE.md | ✅ Selesai |
| 9B — Tema terang | Pilihan Gelap (bawaan) / Terang / Ikuti sistem di Setelan › Tampilan; tersimpan di HP ini saja, langsung dipasang sebelum aplikasi tampil (tanpa kedip), warna grafik ikut tema, kontras teks ≥ 4,5 diuji di semua tab — docs/ARCHITECTURE.md | ✅ Selesai |
| 9C — Cadangan ke Google Drive | Tombol "Simpan ke Drive / bagikan" di Setelan membuka menu share Android untuk file JSON cadangan (pilih Drive); tanpa login/API Google, video tidak pernah ikut. Bila menu share tidak ada → unduh biasa. Pulihkan lewat Import JSON (pemilih file bisa membuka Drive). Status "cadangan terakhir" jujur: dibagikan ≠ pasti tersimpan — docs/ARCHITECTURE.md | ✅ Selesai |
| 9D — Tanda intensitas di kalender | Titik lari diberi cincin oranye "Keras" (tempo/interval/fartlek/lomba, ≥ 20 menit di Z4–Z5 dari rekaman HR, atau HR rata-rata Strava Z4+) atau cincin putus-putus "Beban besar" (≥ 1,5× rata-rata hari lari 28 hari). Lari tanpa data tidak ditandai. Tap hari → alasan + keyakinan, tanpa skor — docs/ARCHITECTURE.md | ✅ Selesai |
| 9E — Metronom lari | Latihan › Metronom (+ aksi cepat ➕): 120–220 spm, aksen tiap 2/4, bunyi klik/beep/kayu, volume, berhenti otomatis, layar tetap nyala. Pembanding = rata-rata cadence 4 minggu dari GPX (≥ 3 lari) + tombol +3%/+5%. Suara ke speaker/headphone Bluetooth yang tersambung; mode "Bersama musik" (Web Audio) atau "Kontrol notifikasi" (Media Session). Layar mati & musik belum diuji di HP — docs/ARCHITECTURE.md | ✅ Selesai |
| 9F — Battle mode | Lari › Battle: profil pembanding dari ZIP Strava teman/keluarga (wajib izin; hanya tanggal, jarak, waktu lari — tanpa nama aktivitas, rute, HR). Saya vs A atau A vs B, periode tahun ini / 12 bulan / semua / sejak mulai (N hari pertama masing-masing). Papan per metrik + grafik volume; tanpa skor total. Profil terpisah, tidak ikut cadangan — docs/ARCHITECTURE.md | ✅ Selesai |
| 9G — Tanya AI | Opsional & mati secara bawaan (Setelan › Tanya AI). Chat dengan Claude (Opus 5.5 bawaan; Sonnet/Haiku 5.5 bisa dipilih) memakai kunci API Anthropic milik sendiri, langsung dari browser ke API (tanpa server aplikasi). Persetujuan + pratinjau persis data yang dikirim: ringkasan angka saja — video, GPS, nama, catatan bebas, data Battle, data medis TIDAK PERNAH. Kunci & riwayat chat hanya di HP, tidak ikut cadangan. Belum diuji dengan kunci asli — docs/ARCHITECTURE.md | ✅ Selesai |
| 10A — Medical checkup tahunan | Menu Kesehatan (➕ aksi cepat / Setelan). Hasil checkup diketik manual dari laporan (katalog item MCU umum + item tambahan; satuan & rujukan disalin dari checkup terakhir). Checkup pertama = baseline; per item: baseline → sebelumnya → terbaru + arah perubahan, tanda "di luar rujukan" hanya dari rujukan yang diketik, grafik tren ≥ 2 checkup. Pengingat di Beranda 30 hari sebelum 12 bulan. Tanpa skor kesehatan, interpretasi, atau diagnosis. PDF tidak diunggah; data hanya di HP, ikut cadangan (dengan peringatan), tidak dikirim ke Tanya AI — docs/ARCHITECTURE.md | ✅ Selesai |
| 10B — PAR-Q+ & riwayat cedera | Tab PAR-Q+ dan Cedera di menu Kesehatan. PAR-Q+: 7 pertanyaan umum (terjemahan bebas), disimpan bertanggal; ada "Ya" → saran konsultasi dokter/profesional sebelum menambah intensitas (bukan larangan/diagnosis); pengingat isi ulang 12 bulan. Riwayat cedera: area & sisi (sama dengan check-in), mulai/pulih, catatan dokter/fisio, grafik nyeri dari check-in, penanda cedera aktif di Beranda, ajakan mencatat bila nyeri ≥ 4 tiga hari berturut-turut. Lokal, ikut cadangan (dengan peringatan), tidak dikirim ke Tanya AI — docs/ARCHITECTURE.md | ✅ Selesai |
| 10C — Beranda lebih ringkas | Kartu Strength dihapus dari Beranda (tetap di Latihan). Kartu prediksi lomba Kejar PB pindah ke paling atas Lari › Ringkasan (ubin 4 jarak tetap di Beranda). Kartu kesiapan pagi diganti ikon status di header — bentuk & warna beda per status (belum diisi / baseline belum cukup / semua dalam kisaran biasanya / ada yang beda); ketuk → popup detail angka + tombol check-in. Tanpa skor gabungan — docs/ARCHITECTURE.md | ✅ Selesai |
| 10D — Header global & nomor versi | Header Beranda (sapaan, total hari/km lari, ikon kesiapan, insight 💡, Setelan) kini menempel di atas semua menu — latar semi-transparan + blur. Data header dimuat sekali di shell aplikasi, jadi angka sama di semua menu tanpa kedip saat pindah menu; popup insight, kesiapan & form check-in bisa dibuka dari menu mana pun. Judul halaman lebih kecil, label "Road To 40" dihapus. Nomor versi per phase: 0.10.4 (Setelan › Tentang) — docs/ARCHITECTURE.md | ✅ Selesai |
| 10E — Header lega & scroll pas kartu | Header global lebih tinggi (±72 px): sapaan lebih besar, tombol ikon 44 px. Di Beranda, Lari & Latihan, setelah jari berhenti scroll, atas kartu terdekat dipaskan 8 px di bawah header — tidak ada kartu terpotong saat screenshot; kartu panjang & ujung halaman tetap bebas di-scroll, halaman form tidak terpengaruh. Versi 0.10.5 — docs/ARCHITECTURE.md | ✅ Selesai |
| 10F — Daftar checkup & atur Beranda | Kesehatan › Checkup kini daftar ringkas (terbaru di atas): ikon penanda (hijau = semua dalam rujukan laporan, kuning + jumlah = ada yang di luar, abu-abu = tanpa rujukan), titik per kelompok (Darah, Hati, Ginjal, Lemak, Gula, Urin), satu baris ringkasan & jumlah item berubah. Ketuk → halaman detail checkup (filter, catatan dokter, tombol Ubah). Tanpa skor kesehatan. "Atur Beranda": urutkan kartu dengan drag & drop (atau ▲▼), sembunyikan kartu, simpan; tersimpan di perangkat & ikut cadangan. Versi 0.10.6 — docs/ARCHITECTURE.md | ✅ Selesai |
| 10G — Atur Beranda langsung di kartu | Tombol "Atur Beranda" membuka mode atur di Beranda sendiri: tiap kartu punya bilah dengan pegangan ⠿ (tahan & geser, gulir otomatis di tepi layar), ▲▼, dan mata; isi kartu tampil sebagai pratinjau (maks. 200 px). Simpan/Batal/Kembalikan ke bawaan; tampilan daftar 10F tetap ada (tombol "Daftar"). Versi 0.10.7 — docs/ARCHITECTURE.md | ✅ Selesai |
| 10H — Daftar Atur Beranda = tampilan Beranda | Nomor di daftar/mode atur kini sama dengan posisi kartu di Beranda: kartu yang disembunyikan atau belum ada isinya (mis. belum ada lomba/program) tidak dinomori dan diberi keterangan "Belum tampil". Nama kartu disamakan dengan judul kartunya ("Prediksi waktu lomba", "Kalender latihan", "Minggu lalu", "Progres bulan lalu"). Versi 0.10.8 — docs/ARCHITECTURE.md | ✅ Selesai |
| 10I — Volume lari, kalender & detail hari | Kartu "Minggu ini" + "Mileage bulanan" digabung jadi **Volume lari** dengan pilihan Mingguan / Bulanan / Tahunan (diingat di perangkat; tata letak lama dimigrasi otomatis). Kalender: tanpa baris hitungan, lingkaran dibagi rata per jenis latihan, ikon kok untuk badminton, cincin api untuk lari keras. Ketuk tanggal → statistik lari (jarak, waktu, pace, HR rata/maks, cadence, elevasi, pola paruh) + split per km pace & HR dari GPX ("—" bila tanpa GPX). Catat badminton pindah ke ＋ › Catat badminton (bisa pilih tanggal). Lomba berikutnya: hitung mundur dalam hari + target finish & pace target. Latihan hari ini/berikutnya: target pace + perkiraan waktu selesai. Versi 0.10.9 — docs/ARCHITECTURE.md | ✅ Selesai |
| 10J — Header besar, Zona HR & Progres per bulan | Header global besar di posisi paling atas (tanggal, lingkaran inisial dari nama di Setelan, sapaan besar, total lari, chip H-N lomba berikutnya) lalu mengecil jadi satu baris saat discroll. Kartu lomba 2 baris + badge target di kanan ("sub-30" · pace/km). Tinggi kartu Volume lari sama di ketiga tab. Kartu baru **Zona HR**: waktu di Z1–Z5 dari rekaman HR (7/30/365 hari), rentang bpm, porsi mudah/keras dengan garis pola 80/20, selisih vs periode sebelumnya, cakupan & keyakinan ("—" tanpa rekaman). Progres bulanan bisa pilih bulan. Versi 0.10.10 — docs/ARCHITECTURE.md | ✅ Selesai |
| 10K — Rekaman HR per lari dari arsip Strava | Impor ZIP arsip Strava kini juga membaca file per lari di folder `activities/` (.fit/.gpx/.tcx, termasuk .gz) lewat kolom Filename di activities.csv, jadi kartu Zona HR & analisa per lari terisi dari HR per detik. Parser FIT sendiri, gzip di perangkat, koordinat GPS tidak disimpan. Impor ulang aman (tanpa duplikat, rekaman ditautkan ke lari yang sudah ada). Ada indikator progres & laporan "N rekaman ditambahkan". File .fit/.tcx tunggal juga bisa diimpor. Pesan Zona HR kosong lebih jelas. Chip lomba di header dihapus. Versi 0.10.11 — docs/ARCHITECTURE.md | ✅ Selesai |
| 10L — Edit jenis lari & status data di kalender | Popup hari kalender: jenis lari per lari bisa dikonfirmasi / diubah / dikembalikan ke saran app. Jenis ringan yang dikonfirmasi mengalahkan aturan HR untuk tanda keras (HR jadi catatan, bukan diagnosis; tanda beban besar tetap). Status sumber data per lari: GPX Zepp, Strava ringkasan saja (activities.csv) + cara melengkapinya, atau FIT/GPX dari arsip Strava, lengkap dengan kanal yang ada/tidak ada. Saran Fartlek/Interval tidak muncul bila HR tidak naik saat dorongan; tanpa HR keyakinan turun. Versi 0.10.12 — docs/ARCHITECTURE.md | ✅ Selesai |
| 10M — Geser hari, hapus lari, Volume & Latihan hari ini | Popup hari kalender: geser kiri/kanan (atau tombol ‹ ›) untuk pindah ke hari sesudah/sebelum, judul memuat nama hari; hapus lari langsung dari popup (dengan konfirmasi, rekaman ikut terhapus). Volume mingguan: kotak "Lari" = jumlah lari nyata + "jadwal x/y · n nanti"; porsi santai hanya tampil bila ≥ 50% km berjenis (selain itu "—" + "jenis diketahui x/y lari"). Latihan hari ini: target pace besar di kanan, durasi rekomendasi di kiri, tanpa baris keterangan usaha. Versi 0.10.13 — docs/ARCHITECTURE.md | ✅ Selesai |
| 10N — Pesan video & kemampuan codec HP | Studio Video mengecek kemampuan dekode HP (H.264, HEVC 8-bit, HEVC 10-bit) lewat canPlayType + MediaCapabilities + WebCodecs, menampilkannya di layar pilih video & kartu metadata, dan memberi peringatan sebelum memutar bila file HEVC tidak didukung. Pesan error kini membedakan file tak terbaca utuh (izin/Google Photos/berbagi dari aplikasi lain → simpan ke penyimpanan & pilih dari Galeri/File Manager) dari codec tak didukung (atur kamera HP/DJI ke H.264, HDR/10-bit mati); detail teknis memuat codec file + kemampuan HP. Versi 0.10.14 — docs/ARCHITECTURE.md | ✅ Selesai |
| 10O — Ambang laktat Zepp vs analisa app | Isian "Ambang laktat dari Zepp" (HR, pace, tanggal) di Profil HR. Kartu Profil fisiologis menampilkan tabel Zepp vs Analisa app (HR, pace, dasar) + selisih; bila beda > 8 bpm atau > 15 dtk/km diberi catatan bahwa keduanya perkiraan (tes 30 menit sebagai penengah). Analisa app tetap dihitung sendiri. Pilihan "Dipakai untuk zona HR: Zepp / Analisa app" (default Zepp) — zona Friel, waktu per zona, porsi intensitas & kalender ikut berubah; label "berbasis LTHR Zepp/analisa app" di kartu zona. Versi 0.10.15 — docs/ARCHITECTURE.md | ✅ Selesai |
| 10P — "Hari ini" selalu terbaru + tombol muat ulang | Perbaikan: tanggal "hari ini" dulu disimpan sekali saat app dibuka, sehingga PWA yang tidur di background lalu dibuka besoknya menganggap lari baru sebagai "masa depan" (Beranda, Latihan hari ini, Volume, kalender tidak berubah). Kini satu sumber `useToday` dicek ulang saat app kembali terlihat/fokus dan tepat setelah tengah malam; semua 19 komponen memakainya. Tombol ↻ di header (sebelah tanggal) mengecek ulang tanggal & memuat ulang semua data, menampilkan jam muat ulang. Versi 0.10.16 — docs/ARCHITECTURE.md | ✅ Selesai |
| 10Q — Hasil lari hari ini di kartu Latihan hari ini | Setelah GPX/ZIP diimpor, kartu Latihan hari ini menampilkan "Hasil lari hari ini": jarak, pace, durasi, HR rata-rata (+ zona) aktual vs rencana sesi, dengan label pace "masuk target / lebih cepat / lebih lambat" (toleransi 5 dtk/km) dan selisih jarak — hanya perbandingan, bukan penilaian. Hari istirahat tapi lari → "Lari hari ini (di luar jadwal)" + latihan berikutnya tetap tampil. Beberapa lari sehari dijumlah + daftar per lari; nilai yang tidak ada di file tampil "—". Versi 0.10.17 — docs/ARCHITECTURE.md | ✅ Selesai |
| 10R — Kartu Latihan hari ini ringkas + bullet bar | Hasil lari hari ini kembali ke format ringkas (sesi · jarak aktual, durasi · HR, pace besar di kanan) tanpa tabel detail. Rencana vs aktual digambar sebagai bullet bar: Jarak (isi = aktual, garis = rencana, %), Pace (pita hijau = target, titik = aktual, "masuk target / N dtk lebih cepat/lambat"; tanpa target → tautan isi acuan pace), HR (5 warna zona; dengan rekaman per detik tampil batas bpm, tanpa rekaman tampil Z1–Z5; status "154 bpm · Z4 Ambang"). Status selesai jadi ikon ✓ di pojok kanan atas. Versi 0.10.18 — docs/ARCHITECTURE.md | ✅ Selesai |
| 10S — LTHR analisa app terkunci, badge hijau/merah, tab AI Consult | LTHR analisa app tidak bisa diketik lagi (hanya hasil hitungan app dari rekaman atau lari tes 30 menit yang dipilih; angka ketikan lama diabaikan); angka yang diisi sendiri hanya dari Zepp. Kartu Latihan hari ini: segitiga pojok polos tanpa ✓ — hijau bila selesai, merah bila sesi terjadwal belum dijalani; sebelum lari format ringkas & semua bar tetap tampil dengan nilai "—" sehingga tata letak tidak bergeser. Tab vertikal "AI Consult" di tepi kanan tengah Beranda membuka Tanya AI. Versi 0.10.19 — docs/ARCHITECTURE.md | ✅ Selesai |
| 10T — Cadence di kartu + bagikan stiker PNG | Baris "Pace vs target" di kartu Latihan hari ini diganti Cadence: avg (berbobot waktu) & max (puncak rata-rata 10 detik) dari rekaman per detik, bar skala 140–200 spm tanpa target/penilaian; tanpa rekaman "— spm". Segitiga hijau kini timbul & bisa ditekan → popup "Bagikan lari hari ini": stiker PNG transparan 1080 px dengan 5 template (Tumpuk, Baris, Road to 40, Zona HR, Split per km), warna putih/hitam/volt, pilih statistik (jarak, pace, waktu, HR, cadence, elevasi), Simpan PNG / Bagikan ke menu share Android. Dibuat di HP; tanpa nama, data kesehatan, atau rute. Versi 0.10.20 — docs/ARCHITECTURE.md | ✅ Selesai |
| 10U — Tanggal lahir & kirim ke widget Android | Setelan › Profil: isian tanggal lahir & jenis kelamin (hanya di HP, ikut cadangan, tidak dikirim ke Tanya AI). Dipakai untuk kategori VO2max dari HR (norma Cooper Institute, 6 tingkat) dan kelas age-grade VDOT (Alan Jones Road Age Standards 2025, CC0: Rekreasi/Lokal/Regional/Nasional/Kelas dunia). Lari › Progres: kartu "Widget Android" + tombol "Kirim ke widget" → menu Bagikan berisi satu baris teks RAS1 ≤ 500 karakter (km 6 bulan, HR rata-rata/sesi per bulan + zona, VO2max, VDOT, threshold, cadence, HR di pace easy, prediksi 5K, minggu ini Sen–Min + hari keras, streak minggu dengan 5 lari). Hanya angka agregat & nama kelas — tanpa GPS, nama, rute, umur, atau data kesehatan. Nilai tidak diketahui dikirim "-". Versi 0.10.21 — docs/ARCHITECTURE.md | ✅ Selesai |
| 10V — Kirim ke widget setelah import + nama "Progres Lari" | Widget Android diganti nama jadi "Progres Lari" (isi tetap). Hasil import lari menampilkan tombol "Kirim ke widget" (satu tap → menu Bagikan). Beranda menampilkan pengingat "Widget belum memuat N lari terbaru" bila ada lari yang di-import setelah pengiriman terakhir (hanya bila pernah mengirim ke widget; hilang setelah terkirim). Tetap tanpa server dan tanpa pengiriman otomatis. Versi 0.10.22 — docs/ARCHITECTURE.md | ✅ Selesai |
| 11A — Rapikan navigasi & teks (audit UX tahap A) | Header besar (tanggal, sapaan, total lari) hanya di Beranda; menu lain cukup satu baris tipis (sapaan + 3 ikon). Nama "Analisa" seragam (tab Video: judul "Analisa video", sub-menu Riwayat / Analisa baru). Profil di Setelan satu tombol Simpan. Lari bernama tanggal/nomor dari file ditampilkan sebagai "Easy run pagi · 5 km" (nama di database tidak diubah; nama yang ditulis sendiri tetap). Menu ＋ dipangkas ke 5 aksi: Import lari, Check-in pagi, Catat strength, Catat badminton, Analisa video. Library strength terlipat + kolom cari. Versi 0.10.23 — docs/ARCHITECTURE.md | ✅ Selesai |
| 11B — Susun ulang halaman (audit UX tahap B) | Lari › Ringkasan tanpa kartu dobel: banner konfirmasi jenis, Rekap latihan, lari terakhir, sepatu. Lari › Progres: 4 angka utama (VO2max, pace ambang, prediksi lomba PB berikutnya, volume 4 minggu) + kartu detail terlipat (diingat; tautan #runs/progress/<bagian> membuka & menggulir), Widget di paling bawah. Prediksi lomba hanya di Progres. Detail lari: jenis lari yang sudah dikonfirmasi jadi satu baris. Setelan: banner perhatian (belum dicadangkan > 14 hari, penyimpanan persisten mati) → Profil → Kesehatan → Cadangan & penyimpanan → Tampilan → AI → Lanjutan (terlipat). Pintasan Kesehatan di Latihan › Jadwal. Versi 0.10.24 — docs/ARCHITECTURE.md | ✅ Selesai |
| 11C — Alur lebih pendek (audit UX tahap C) | Video jadi satu halaman: tombol "Analisa video baru", tawaran pasang model AI di tempat, filter hanya bila sesi > 1. Tips perekaman (termasuk info kamera DJI) dilipat. Jurnal jadi catatan rasa badan per lari: RPE/kondisi/catatan terkait lari hasil import (angka dari file), kartu "Rasa badan" di detail lari, RPE dipakai beban latihan; angka manual hanya untuk lari tanpa file. Buat program: tombol lalu wizard 3 langkah (Lomba → Hari latihan → Titik awal). Versi 0.10.25 — docs/ARCHITECTURE.md | ✅ Selesai |
| 11D — Dashboard Progres lari di Beranda | Kartu "Progres lari" (bawaan tepat di bawah Latihan hari ini, bisa dipindah ke paling atas/disembunyikan di Atur Beranda) berisi sama dengan widget Android ukuran besar: km bulan ini vs bulan lalu + batang 6 bulan, VO2max, VDOT, lactate threshold, HR per sesi + zona, cadence, HR di pace easy, prediksi 5K (hijau membaik, oranye menurun), minggu ini Sen–Min + target lari & streak. "Progres bulanan" disembunyikan otomatis (bisa dinyalakan lagi). Label "(4 mg)/(8 mg)" di Beranda dihapus. Zoom dikunci seperti aplikasi (tanpa pinch & ketuk-dua-kali). Beranda ikut diperbarui otomatis setelah import GPX dan lewat tombol ↻. Versi 0.10.26 — docs/ARCHITECTURE.md | ✅ Selesai |
| 11E — Keluarga (saling lihat progres) | Tanpa login & tanpa server: tiap orang memakai aplikasi di HP sendiri. "Kirim progres saya" membuat satu tautan ringkasan (km per bulan, lari minggu ini/target, streak, VO2max & prediksi 5K naik/turun, lari terakhir) yang dikirim lewat WhatsApp; penerima cukup membuka tautannya → kartu orang itu muncul di kartu Beranda "Keluarga" (maks 3 orang termasuk saya). Kirim ulang = kartu diperbarui; setelah import GPX ada tombol "Kirim update ke keluarga". Tanpa GPS, HR/pace per lari, jurnal, cedera, umur. Kelola & hapus anggota di #dashboard/family. Versi 0.10.27 — docs/ARCHITECTURE.md | ✅ Selesai |
| 11F — Kunci aplikasi (PIN & sidik jari) | Setelan › Kunci aplikasi: PIN 6 angka (PIN lemah ditolak, disimpan hanya sebagai hash PBKDF2 bergaram) + sidik jari opsional lewat sensor HP (WebAuthn). Aplikasi minta PIN/sidik jari setiap dibuka dan lagi setelah ditinggal > 1 menit (isi yang sedang dikerjakan tidak hilang). 5× salah → jeda 30 detik (berlipat). Kunci sekarang, ganti PIN, matikan (perlu PIN). Lupa PIN → hanya bisa hapus semua data di HP (tanpa server). Kunci layar, bukan enkripsi. Versi 0.10.28 — docs/ARCHITECTURE.md | ✅ Selesai |
| 11G — Sapaan & animasi layar kunci | Layar kunci menampilkan lingkaran inisial + "Hi, {nama}" dari Setelan (tanpa nama: "Hi, Pelari" + gembok), muncul dengan fade 0,15 dtk dan memudar 0,22 dtk saat terbuka (isi aplikasi sudah aktif di bawahnya; mengikuti setelan kurangi animasi). Versi 0.10.29 — docs/ARCHITECTURE.md | ✅ Selesai |
| 11H — Perbaikan: tombol Perbarui di iPhone & PIN saat muat ulang | Tombol "Perbarui" (versi baru) kini langsung menampilkan "Memperbarui…" dan punya jalur cadangan untuk iPhone: bila Safari/PWA iOS tidak memuat ulang sendiri, service worker baru diaktifkan langsung (SKIP_WAITING) lalu halaman dimuat ulang. Kunci PIN tidak diminta lagi saat halaman dimuat ulang dalam sesi yang sama (tarik-untuk-refresh, Perbarui) selama belum ditinggal > 1 menit; tetap diminta saat aplikasi dibuka lagi, setelah ditinggal > 1 menit, atau setelah "Kunci sekarang". Versi 0.10.30 — docs/ARCHITECTURE.md | ✅ Selesai |
| 6 — Optimization & QA | Log diagnostik lokal + "Salin laporan diagnostik", opsi Paksa CPU, QA otomatis (memori, video berat, pembatalan, offline, bundle) — docs/QA.md. **Belum diuji di Android nyata** | 🧪 Menunggu uji perangkat |

Fitur yang belum dibangun ditandai jelas di aplikasi ("Belum tersedia — Phase N").

## Menjalankan

```bash
npm ci
npm run dev          # pengembangan
npm run check        # typecheck + lint + unit test + build
npm run build && npm run preview -- --port 4173   # uji PWA (service worker hanya aktif di build)
```

Uji di browser (emulasi Pixel 7), dengan `preview` berjalan:

```bash
NODE_PATH=$(npm root -g) node scripts/smoke-test.mjs    # PWA: halaman, manifest, SW, offline
NODE_PATH=$(npm root -g) node scripts/studio-test.mjs   # Video Studio (Phase 2) · kemampuan codec HP & pesan HEVC/file tak terbaca (10N)
NODE_PATH=$(npm root -g) node scripts/pose-test.mjs out/ klip-pelari.mp4   # AI Pose (Phase 3, klip lokal)
NODE_PATH=$(npm root -g) node scripts/bio-test.mjs out/ klip-pelari.mp4    # Biomekanika (Phase 4, klip lokal)
NODE_PATH=$(npm root -g) node scripts/report-test.mjs out/ klip-pelari.mp4 # Laporan & drill (Phase 5, klip lokal)
NODE_PATH=$(npm root -g) node scripts/progress-test.mjs out/                 # Riwayat/bandingkan/progres (data sintetis)
NODE_PATH=$(npm root -g) node scripts/journal-test.mjs out/                  # Jurnal, export/import, hapus semua (data sintetis)
NODE_PATH=$(npm root -g) node scripts/strength-test.mjs out/                 # Strength training
NODE_PATH=$(npm root -g) node scripts/strava-test.mjs out/                   # Import Strava/GPX & kondisi saat ini (fixture sintetis)
node scripts/make-gpx-fixtures.mjs && NODE_PATH=$(npm root -g) node scripts/streams-test.mjs out/  # Rekaman detail GPX
NODE_PATH=$(npm root -g) node scripts/plan-test.mjs out/                     # Program & jadwal (jam dipatok 16 Des 2026)
python3 -I scripts/make-monthly-fixture.py && NODE_PATH=$(npm root -g) node scripts/monthly-test.mjs out/  # Perkembangan bulanan
NODE_PATH=$(npm root -g) node scripts/home-test.mjs out/                     # Beranda insight
NODE_PATH=$(npm root -g) node scripts/compact-test.mjs out/                  # Beranda ringkas 9A (412×876)
NODE_PATH=$(npm root -g) node scripts/theme-test.mjs out/                    # Tema terang/gelap + kontras 9B
NODE_PATH=$(npm root -g) node scripts/share-test.mjs out/                    # Cadangan via menu share 9C (share dipalsukan)
NODE_PATH=$(npm root -g) node scripts/intensity-test.mjs out/                # Tanda intensitas kalender 9D
NODE_PATH=$(npm root -g) node scripts/metronome-test.mjs out/                # Metronom 9E
NODE_PATH=$(npm root -g) node scripts/battle-test.mjs out/                   # Battle mode 9F (ZIP sintetis)
NODE_PATH=$(npm root -g) node scripts/coach-test.mjs out/                    # Tanya AI 9G (API Anthropic ditiru)
NODE_PATH=$(npm root -g) node scripts/header-test.mjs out/                   # header global menempel + snap kartu + versi (10D/10E)
NODE_PATH=$(npm root -g) node scripts/layout-test.mjs out/                   # atur Beranda (drag & drop, sembunyikan, cadangan) 10F
NODE_PATH=$(npm root -g) node scripts/inline-layout-test.mjs out/            # atur Beranda langsung di kartu (seret mouse & jari) 10G
NODE_PATH=$(npm root -g) node scripts/day-detail-test.mjs out/              # volume lari, kalender (kok, api), popup hari split per km, target 10I
NODE_PATH=$(npm root -g) node scripts/zones-test.mjs out/                   # header besar→ringkas, badge sub-30, tinggi Volume, Zona HR, pilih bulan (10J)
NODE_PATH=$(npm root -g) node scripts/tracks-test.mjs out/                  # ZIP Strava + activities/ FIT/GPX/TCX → Zona HR terisi, impor ulang aman, .fit tunggal (10K; fixture: node scripts/make-track-fixtures.mjs)
NODE_PATH=$(npm root -g) node scripts/runtype-test.mjs out/                 # popup hari: ubah jenis lari, tanda keras ikut, catatan HR, status data Zepp/Strava, fartlek tanpa respons HR (10L)
NODE_PATH=$(npm root -g) node scripts/dayswipe-test.mjs out/                # popup hari geser (mouse & sentuhan) + ‹ ›, hapus lari, Volume mingguan, Latihan hari ini (10M)
NODE_PATH=$(npm root -g) node scripts/lt-test.mjs out/                      # ambang laktat Zepp vs analisa app, pilihan sumber zona HR (10O)
NODE_PATH=$(npm root -g) node scripts/today-test.mjs out/                   # tanggal berganti tanpa menutup app (tengah malam, kembali dari background), impor terhitung, tombol ↻ (10P)
NODE_PATH=$(npm root -g) node scripts/todayrun-test.mjs out/                # kartu ringkas + bar jarak/cadence/HR, nilai "—" sebelum lari, badge hijau/merah, stiker bagikan PNG, hari istirahat, dua lari, tab AI Consult (10Q–10T)
NODE_PATH=$(npm root -g) node scripts/widget10u-test.mjs out/              # tanggal lahir & jenis kelamin (validasi, simpan, hapus), kartu Widget Android, Kirim ke widget → baris RAS1 ≤ 500, batal/salin, privasi (10U)
NODE_PATH=$(npm root -g) node scripts/widget10v-test.mjs out/              # import GPX → tombol Kirim ke widget, catatan terkirim, pengingat Beranda muncul setelah import baru & hilang setelah kirim (10V)
NODE_PATH=$(npm root -g) node scripts/ux11b-test.mjs out/                 # Ringkasan tanpa dobel, Progres 4 angka + kartu terlipat/diingat/tautan bagian, jenis lari ringkas, urutan Setelan + banner, pintasan Kesehatan (11B)
NODE_PATH=$(npm root -g) node scripts/ux11c-test.mjs out/                 # Video satu halaman + tawaran model AI, tips perekaman terlipat, jurnal rasa badan per lari, wizard program (11C)
NODE_PATH=$(npm root -g) node scripts/ux11d-test.mjs out/                 # Dashboard Progres lari di Beranda, tanpa "mg", zoom terkunci, Beranda ikut berubah setelah import GPX & tombol ↻ (11D)
NODE_PATH=$(npm root -g) node scripts/ux11e-test.mjs out/                 # Keluarga: dua HP saling kirim tautan progres, update, penuh, hapus, tautan rusak ditolak (11E)
NODE_PATH=$(npm root -g) node scripts/ux11f-test.mjs out/                 # Kunci aplikasi: PIN, sidik jari virtual, kunci otomatis, jeda salah, lupa PIN, tautan Keluarga saat terkunci (11F)
NODE_PATH=$(npm root -g) node scripts/ux11h-test.mjs out/                 # tombol Perbarui memuat ulang ke versi baru (juga tanpa event controlling seperti iPhone), PIN tidak diminta lagi (11H)
NODE_PATH=$(npm root -g) node scripts/checkup-test.mjs out/                  # Medical checkup 10A (data sintetis)
NODE_PATH=$(npm root -g) node scripts/health-test.mjs out/                   # PAR-Q+ & riwayat cedera 10B (data sintetis)
NODE_PATH=$(npm root -g) node scripts/predict-test.mjs out/                  # prediksi lomba
NODE_PATH=$(npm root -g) node scripts/checkin-test.mjs out/                  # check-in pemulihan
NODE_PATH=$(npm root -g) node scripts/adjust-test.mjs out/                   # penyesuaian latihan & sepatu
NODE_PATH=$(npm root -g) node scripts/weekly-test.mjs out/                   # ringkasan mingguan
NODE_PATH=$(npm root -g) node scripts/physio-test.mjs out/                   # zona HR & profil fisiologis
NODE_PATH=$(npm root -g) node scripts/load-test.mjs out/                     # beban latihan
NODE_PATH=$(npm root -g) node scripts/race-test.mjs out/                     # rencana hari lomba
NODE_PATH=$(npm root -g) node scripts/priority-test.mjs out/                     # prioritas lomba (PB vs Santai)
NODE_PATH=$(npm root -g) node scripts/season-test.mjs out/                     # timeline musim lomba
NODE_PATH=$(npm root -g) node scripts/recovery-test.mjs out/                     # pemulihan setelah lomba
scripts/make-qa-fixtures.sh && NODE_PATH=$(npm root -g) node scripts/qa-test.mjs out/ klip-pelari.mp4  # QA Phase 6 (±15 menit)
```

`npm run dev`/`build` otomatis menyalin runtime WASM MediaPipe dari `node_modules` ke
`public/ai/mediapipe-<versi>/` (tidak di-commit). Model `public/ai/models/pose_landmarker_lite.task`
(Apache 2.0, ±5,8 MB) disimpan di repo agar build tidak butuh jaringan.

## Deploy (GitHub Pages)

Hosting statis HTTPS diperlukan agar PWA dapat di-install. Workflow `.github/workflows/pages.yml`
menjalankan unit test lalu build (`BASE_PATH=/running-analysis-studio/`) dan deploy ke GitHub Pages
**setiap ada merge ke `main`** (atau manual lewat *Run workflow*). Aktivasi sekali:
repo → Settings → Pages → Source: **GitHub Actions**.

Semua URL di aplikasi relatif terhadap `base`, jadi build yang sama bisa di root (`BASE_PATH` kosong,
mis. Netlify dengan `netlify.toml`) maupun di subfolder.

### Pindah alamat (data tetap di HP)
Alamat berbeda = penyimpanan browser berbeda. Di app lama: Setelan → **Export JSON**. Install app dari
alamat baru → Setelan → **Import JSON**. Model AI dipasang ulang dari Setelan (±21 MB).

## Dokumentasi

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — modul, aliran data, keputusan teknis
- [docs/TESTING.md](docs/TESTING.md) — strategi & skenario pengujian
- [docs/BIOMECHANICS.md](docs/BIOMECHANICS.md) — rumus, definisi sudut, event gait, aturan confidence, keterbatasan 2D
