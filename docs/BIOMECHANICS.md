# Biomechanics Engine (Phase 4)

Kode: `src/modules/biomechanics/` — TypeScript murni (tanpa React/DOM), diuji dengan data
sintetis di `biomechanics.test.ts`. Masukan: frame landmark Phase 3 (33 × [x, y, z, visibility,
presence]); keluaran: daftar metrik (nilai, variasi, confidence, alasan) + event gait.

> Estimasi 2D dari satu kamera. **Bukan** motion capture 3D atau pengukuran laboratorium.
> Tidak ada skor keseluruhan dan tidak ada diagnosis cedera (spesifikasi §5.2, §6).

## 1. Persiapan data

| Langkah | Aturan |
|---|---|
| Frame yang dipakai | `kind = 'pose'`, confidence frame ≠ Insufficient. Frame **duplikat** (konversi FPS) dikeluarkan dari semua perhitungan waktu. |
| Titik landmark | Dipakai bila `min(visibility, presence) ≥ 0,5`; selain itu dianggap **tidak ada** (null), tidak ditebak. |
| Ruang koordinat | Piksel: `x·lebar`, `y·tinggi` — sudut tidak terdistorsi rasio aspek. Sumbu y gambar ke bawah. |
| Penghalusan | Metrik memakai landmark **mentah**. Penghalus One Euro hanya untuk tampilan. Deteksi event memakai median-3 lalu diperhalus ke puncak data mentah ±1 frame. |
| FPS efektif | `(jumlah frame unik − 1) ÷ rentang waktu`. Klip 25 fps yang dikemas 30 fps terbaca ±25. |
| Panjang tungkai | Median `|pinggul→lutut| + |lutut→pergelangan kaki|` kedua sisi (normalisasi skala). |
| Label kaki tertukar | Lutut & pergelangan kaki diprediksi (kecepatan konstan dari 2 frame sebelumnya); bila pasangan silang < 50% biaya pasangan langsung, label kaki frame itu ditukar. Identitas kiri/kanan tetap mengikuti label model di awal klip. |
| Arah lari (side view) | Mayoritas arah tumit→ujung kaki (≥ 6 sampel, selisih ≥ 40%); cadangan: hidung vs telinga. Tidak diketahui → metrik sagital ditahan. |
| Cek sudut kamera | Rasio lebar bahu horizontal ÷ panjang batang tubuh (median). Side view > 0,45 atau frontal < 0,30 → "tidak cocok": metrik sudut diturunkan ke **Low**, Quality Check "Sudut kamera" = Tidak cocok. |

## 2. Definisi sudut

Fungsi di `geometry.ts` (semua mengembalikan null bila titik hilang/degenerate):

- **Sudut dalam** `angleAt(A, B, C)` = `acos( (BA·BC) / (|BA||BC|) )`, 0–180°.
- **Fleksi** = 180° − sudut dalam (0° = lurus).
- **Terhadap vertikal atas** `angleFromUp(P→Q, dir)` = `atan2(Δx·dir, −Δy)`; positif = Q di depan (arah lari).
- **Terhadap vertikal bawah** `angleFromDown(P→Q, dir)` = `atan2(Δx·dir, Δy)`.
- **Kemiringan garis** `lineTilt(A, B)` terhadap horizontal, −90..90°.

### Side view (sagital)

| Metrik | Rumus | Kapan diukur |
|---|---|---|
| Condong batang tubuh | `angleFromUp(pinggul-tengah → bahu-tengah)` | semua frame, median |
| Posisi kepala relatif batang tubuh | `angleFromUp(bahu → telinga) − condong tubuh` | semua frame |
| Fleksi lutut saat IC | fleksi(pinggul, lutut, pergelangan kaki) | frame IC |
| Fleksi lutut maks. saat stance | maks fleksi lutut antara IC dan TO (≥ 2 frame) | per kontak |
| Ekstensi pinggul saat TO | `−angleFromDown(pinggul → lutut)` — paha di belakang vertikal | frame TO |
| Fleksi lutut maks. saat swing (leg recovery) | maks fleksi lutut antara TO dan IC berikutnya | per swing |
| Posisi kaki saat IC | `(tumit.x − panggul.x)·dir ÷ panjang tungkai × 100` | frame IC |
| Sudut tulang kering saat IC | `angleFromDown(lutut → pergelangan kaki)` | frame IC |
| Sudut telapak saat IC | `atan2(−Δy, Δx·dir)` tumit→ujung kaki; hanya bila keduanya visibility ≥ 0,7; maks. Medium | frame IC |
| Sudut siku | sudut dalam bahu–siku–pergelangan tangan | semua frame |
| Rentang ayunan lengan | P95 − P5 dari `angleFromDown(bahu → siku)` | semua frame |

### Tampak depan/belakang (frontal)

| Metrik | Rumus |
|---|---|
| Condong ke samping | `angleFromUp(pinggul-tengah → bahu-tengah)` dengan arah positif = sisi bahu kanan pelari |
| Kemiringan garis bahu | median `|lineTilt(bahu kiri, bahu kanan)|` |
| Lengan melewati garis tengah | P90 dari posisi pergelangan tangan melewati garis tengah bahu, % lebar bahu |
| Penurunan panggul | maks `atan2(y_seberang − y_tumpuan, |Δx|)` dalam 150 ms setelah kontak kaki tumpuan |

Metrik yang tidak sesuai sudut kamera **tidak ditampilkan** (mis. sudut lutut pada tampak depan).

## 3. Event gait

**Side view** — metode Zeni dkk. (2008) diadaptasi ke 2D. Seri posisi kaki relatif panggul
(`(kaki.x − panggul.x)·dir ÷ panjang tungkai`):

- **IC** (initial contact) = puncak maksimum posisi tumit (kaki paling depan);
- **TO** (toe-off) = puncak minimum posisi ujung kaki (kaki paling belakang);
- **MS** (midstance) = frame pertama setelah IC saat tumit berada di/belakang panggul.

Puncak sah bila: prominence ≥ 0,15 panjang tungkai dalam jendela ±0,25 s, data bersambung
(tanpa celah > max(0,15 s, 2,5 frame)) minimal min(0,1 s, 2 frame) di kedua sisi, jarak antar-puncak
kaki yang sama ≥ 0,35 s.

**Frontal** — proksi kontak: titik terendah pergelangan kaki di gambar (prominence ≥ 0,04 tungkai).
Semua metrik berbasis event frontal maks. **Medium**.

**Fase (label di pemutar)**: IC → *loading*; MS → *midstance → toe-off*; TO → *swing*. Perkiraan.

Event hanya berasal dari frame nyata (tanpa interpolasi) → resolusi waktu ±1 frame.

### Batas kewajaran

| Interval | Rentang diterima |
|---|---|
| Langkah (IC kiri↔kanan) | 0,2–0,6 s |
| Stride (IC→IC kaki sama) | 0,45–1,3 s |
| Kontak (IC→TO kaki sama) | 0,08–0,6 s |
| Melayang (TO→IC kaki lain) | 0–0,35 s |

### Metrik waktu

| Metrik | Rumus | Syarat |
|---|---|---|
| Cadence | `60 × n ÷ Σ waktu langkah` (rata-rata rentang, kuantisasi tidak menumpuk) | ≥ 4 langkah; High butuh ≥ 6 |
| Konsistensi waktu langkah | CV = SD ÷ rata-rata × 100 | ≥ 4 langkah; < 50 fps maks. Medium |
| Simetri waktu langkah | `|L − R| ÷ rata-rata(L, R) × 100` dari median waktu langkah | ≥ 2 langkah per sisi |
| Ground contact time | rata-rata IC→TO | **FPS efektif ≥ 50**; < 100 fps maks. Medium |
| Flight time | rata-rata TO→IC kaki lain | FPS efektif ≥ 50 |
| Simetri GCT | indeks simetri median GCT kiri vs kanan | ≥ 2 kontak per sisi |
| Selisih kiri–kanan (sudut) | `|L − R|` dalam derajat — indeks % tidak stabil untuk sudut mendekati 0 | kedua sisi tersedia |

**Stride length tidak dihitung**: butuh kalibrasi skala (jarak nyata) yang tidak tersedia.

## 4. Aturan confidence (`confidence.ts`)

1. Global: frame andal < **50%** dari frame unik → semua metrik **Insufficient**.
2. Sampel < minimum (frame-series: 10; event: 2) → **Insufficient**.
3. Dasar dari rata-rata visibility titik yang dipakai: ≥ 0,85 **High**, ≥ 0,70 **Medium**, selain itu **Low**.
4. Metrik event: < 2 siklus → Insufficient; tepat 2 → maks. Medium; ≥ 3 → tanpa batas.
5. Variasi (SD) di atas batas metrik (mis. 6° condong tubuh, 8° lutut, 15 spm cadence) → turun satu level.
6. Batas konteks: kamera bergerak (Quality Check) → postur maks. Medium; side view → simetri maks.
   Medium (sisi jauh tertutup, label bisa tertukar); proksi event frontal → maks. Medium; resolusi waktu
   → GCT maks. Medium di bawah 100 fps; sudut kamera tidak cocok → sudut maks. Low.

Nilai yang Insufficient ditampilkan "Tidak diketahui" beserta alasannya. Setiap nilai menampilkan
± SD dan jumlah sampel (n), serta tombol "Lihat frame" ke sampel yang paling mendekati median.

## 5. Validasi (unit test sintetis)

`synthetic.ts` membangun pelari sintetis dengan parameter **diketahui** (cadence, GCT, condong tubuh,
kepala, siku 90°, ayunan lengan ±35°). Diuji:

- sudut dengan nilai diketahui (90°, 30°, lurus) dan titik hilang/degenerate → null;
- cadence 180 spm pada 25, 50, 120 fps (± 3 spm), 165 spm dengan arah lari ke kiri;
- GCT 250 ms: ditahan pada 25 fps; ±20 ms (Medium) pada 50 fps; ±10 ms (High) pada 120 fps; flight time ±10 ms;
- invarian skala & rasio aspek; rotasi kamera 5° tidak mengubah sudut sendi tetapi menggeser sudut terhadap vertikal (keterbatasan);
- derau ±4 px tanpa event palsu; label kaki tertukar dikoreksi;
- landmark kaki hilang → metrik kaki ditahan; visibility 0,6 → Low; frame andal < 50% → semua Insufficient;
- klip < 2 siklus → Insufficient; kamera bergerak → Medium; duplikat tidak dihitung; sudut kamera tak cocok → Low.

## 6. Keterbatasan

- Proyeksi 2D: sudut sendi berubah bila tubuh tidak tegak lurus kamera. Side view tegak lurus arah lari
  paling sesuai untuk bidang sagital; depan/belakang untuk alignment & simetri.
- Sudut terhadap vertikal/horizontal gambar mengasumsikan kamera tegak (tidak miring) dan diam.
- Titik kaki (tumit, ujung kaki) kecil dan mudah bergeser → sudut telapak maks. Medium.
- Event pada 25–30 fps beresolusi ±33–40 ms; GCT/flight time tidak ditampilkan di bawah 50 fps.
- Kiri/kanan pada side view mengikuti label model; sisi jauh sering tertutup.
- Kemiringan panggul (pelvic tilt sagital) dan rotasi tidak terukur dari satu kamera 2D.
