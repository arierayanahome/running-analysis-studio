import type { Drill, DrillId } from './types'

/**
 * Library drill awal (spesifikasi §7). Deskripsi umum teknik lari — bukan program
 * rehabilitasi. Dosis adalah titik awal; sesuaikan dengan kondisi tubuh.
 */
export const DRILLS: Record<DrillId, Drill> = {
  'a-skip': {
    id: 'a-skip',
    name: 'A-Skip',
    tujuan: 'Melatih koordinasi angkat lutut, pendaratan di bawah tubuh, dan ritme lengan–tungkai.',
    cara: [
      'Skip ringan di tempat atau sambil maju pelan.',
      'Angkat satu lutut hingga paha kira-kira sejajar pinggul, lalu turunkan kaki aktif ke bawah pinggul.',
      'Ayunkan lengan berlawanan dengan tungkai, siku sekitar 90°.',
    ],
    dosis: '2–3 set × 20 m, jalan kembali sebagai istirahat.',
    cues: ['Tinggi dan ringan', 'Kaki turun ke bawah pinggul, bukan ke depan', 'Pergelangan kaki rileks tetapi aktif'],
    hindari: ['Badan condong ke belakang', 'Mendarat dengan tumit jauh di depan tubuh', 'Terburu-buru sampai ritme hilang'],
  },
  'b-skip': {
    id: 'b-skip',
    name: 'B-Skip',
    tujuan: 'Lanjutan A-Skip: melatih gerak tungkai menyapu ke bawah-belakang sebelum kontak.',
    cara: [
      'Mulai seperti A-Skip.',
      'Di puncak angkat lutut, luruskan tungkai bawah ke depan lalu tarik kaki ke bawah-belakang ("menyapu") hingga mendarat di bawah pinggul.',
    ],
    dosis: '2 set × 20 m setelah A-Skip terasa nyaman.',
    cues: ['Tarik, jangan menjangkau', 'Kontak cepat dan ringan'],
    hindari: ['Meluruskan lutut lalu mendarat dengan tungkai terkunci', 'Hamstring tegang/kram — hentikan bila terasa'],
  },
  'high-knees': {
    id: 'high-knees',
    name: 'High Knees',
    tujuan: 'Melatih frekuensi langkah cepat dan postur tegak dengan angkat lutut.',
    cara: ['Lari di tempat atau maju pendek dengan langkah cepat.', 'Angkat lutut bergantian, mendarat di ujung kaki depan di bawah tubuh.'],
    dosis: '2–3 set × 10–15 detik, istirahat 30–45 detik.',
    cues: ['Tegak dan tinggi', 'Langkah cepat, kontak singkat'],
    hindari: ['Condong ke belakang', 'Mengorbankan postur demi lutut setinggi mungkin'],
  },
  'butt-kicks': {
    id: 'butt-kicks',
    name: 'Butt Kicks',
    tujuan: 'Melatih fase pemulihan tungkai (tumit naik mendekati bokong) dan frekuensi langkah.',
    cara: ['Lari pelan di tempat atau maju pendek.', 'Bawa tumit naik ke arah bokong dengan lutut tetap mengarah ke bawah.'],
    dosis: '2 set × 15–20 m.',
    cues: ['Tumit naik, lutut di bawah', 'Rileks dan cepat'],
    hindari: ['Paha terdorong jauh ke belakang', 'Memukul bokong dengan keras'],
  },
  'wall-running': {
    id: 'wall-running',
    name: 'Wall Running Drill',
    tujuan: 'Merasakan condong tubuh dari pergelangan kaki dan posisi kaki di bawah pinggul.',
    cara: [
      'Berdiri menghadap dinding, tangan di dinding setinggi bahu, tubuh condong lurus dari pergelangan kaki.',
      'Angkat satu lutut, lalu ganti kaki dengan cepat (1–3 kali per seri) sambil menjaga garis tubuh lurus.',
    ],
    dosis: '3–4 seri × 3 pergantian per sisi, istirahat 20–30 detik.',
    cues: ['Garis lurus dari kepala ke pergelangan kaki', 'Kaki turun di bawah pinggul'],
    hindari: ['Menekuk di pinggang', 'Pinggul jatuh ke belakang'],
  },
  ankling: {
    id: 'ankling',
    name: 'Ankling',
    tujuan: 'Melatih kontak kaki singkat dan elastis di bawah tubuh dengan amplitudo kecil.',
    cara: ['Maju pelan dengan langkah sangat kecil.', 'Kaki menyentuh tanah di bawah pinggul dengan pergelangan kaki aktif, lutut hampir lurus.'],
    dosis: '2–3 set × 15–20 m.',
    cues: ['Ringan, cepat, pendek', 'Dorong tanah ke belakang-bawah'],
    hindari: ['Langkah memanjang', 'Menghentak tanah'],
  },
  marching: {
    id: 'marching',
    name: 'Marching',
    tujuan: 'Membangun postur, kontrol panggul, dan koordinasi lengan–tungkai dengan tempo lambat.',
    cara: ['Jalan berbaris sambil maju: angkat lutut, kaki turun di bawah pinggul.', 'Jaga panggul rata dan ayunan lengan lurus maju–mundur di samping tubuh.'],
    dosis: '2 set × 20–30 m.',
    cues: ['Tinggi dan stabil', 'Panggul tetap rata', 'Tangan tidak menyilang garis tengah'],
    hindari: ['Tubuh bergoyang ke samping', 'Terburu-buru'],
  },
  strides: {
    id: 'strides',
    name: 'Strides',
    tujuan: 'Lari cepat yang rileks untuk melatih mekanika pada kecepatan lebih tinggi.',
    cara: ['Percepat bertahap selama 60–100 m hingga sekitar 85–90% kecepatan maksimal.', 'Pertahankan tubuh rileks, lalu melambat bertahap.'],
    dosis: '4–6 × 80 m, jalan/jog kembali sebagai istirahat penuh.',
    cues: ['Cepat tapi rileks', 'Bahu turun, tangan longgar'],
    hindari: ['Sprint maksimal', 'Melakukannya saat sangat lelah'],
  },
  'cadence-drill': {
    id: 'cadence-drill',
    name: 'Cadence Drill',
    tujuan: 'Menaikkan cadence secara bertahap dengan langkah lebih pendek di kecepatan yang sama.',
    cara: [
      'Ukur cadence saat lari santai (aplikasi ini atau jam lari).',
      'Pasang metronom sekitar 5% di atas cadence tersebut.',
      'Lari santai mengikuti ketukan dengan memperpendek langkah, bukan mempercepat lari.',
    ],
    dosis: '3–5 × 1–2 menit di dalam lari santai; naikkan lagi ±5% setelah beberapa minggu bila nyaman.',
    cues: ['Langkah pendek, cepat, ringan', 'Kaki mendarat dekat di bawah tubuh'],
    hindari: ['Menaikkan lebih dari ±10% sekaligus', 'Ikut mempercepat pace'],
  },
}

export const DRILL_ORDER: DrillId[] = ['cadence-drill', 'a-skip', 'b-skip', 'wall-running', 'marching', 'ankling', 'high-knees', 'butt-kicks', 'strides']
