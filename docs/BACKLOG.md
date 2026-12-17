# Backlog ide (belum dikerjakan)

Dicatat 17 Des 2026. Urutan belum ditentukan; tiap ide tetap lewat rencana & persetujuan per tahap.

| Ide | Catatan teknis & kejujuran data |
|---|---|
| **Metronom lari** (bunyi lewat Bluetooth ke OWS) | Web Audio di PWA; suara otomatis keluar ke perangkat Bluetooth yang tersambung (tanpa Web Bluetooth). Target cadence (spm) + aksen tiap n ketukan. Risiko: Android bisa menghentikan audio saat layar mati / app di belakang → wajib diuji di HP nyata sebelum diklaim jalan. |
| **Chat AI (API key Claude milik pengguna)** | Opsional & mati secara bawaan. Key disimpan hanya di perangkat, panggilan langsung dari browser ke API Anthropic. Melanggar prinsip "tanpa server" kecuali pengguna menyalakan sendiri → tampilkan persetujuan jelas data apa yang dikirim (ringkasan angka saja; video & GPS TIDAK PERNAH). Biaya API ditanggung pemilik key. |
| **Battle mode historis** (bandingkan ZIP Strava teman/keluarga) | ZIP orang lain diparse ke "profil pembanding" terpisah, tidak tercampur dengan data sendiri dan tidak ikut prediksi/beban. Bisa saya vs A, atau A vs B: volume per bulan, lari terjauh, usaha tercepat 5K/10K, konsistensi. Hanya di perangkat; perlu izin pemilik data; bisa dihapus per profil. |
| **Riwayat cedera** | Belum ada (saat ini hanya nyeri harian di check-in + riwayat 14 hari di Jurnal). Usulan: catatan cedera (area, sisi, mulai, pulih, catatan dokter/fisio) + tautan ke nyeri check-in. Tanpa diagnosis. |
| **Tanda intensitas tinggi di kalender titik** | Dari jenis lari (tempo/interval/lomba, terkonfirmasi atau saran dari GPX) dan beban TRIMP (8A). Tanda kecil di titik lari; hari tanpa data HR/rekaman tidak ditandai (bukan ditebak). |
