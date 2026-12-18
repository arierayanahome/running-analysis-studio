/**
 * Katalog item medical checkup umum (paket MCU dewasa di Indonesia). Hanya NAMA item & satuan lazim —
 * TIDAK ada nilai rujukan bawaan (rujukan tiap laboratorium berbeda; pengguna menyalinnya dari laporan).
 */

export type ItemKind = 'num' | 'text'
export interface CatalogItem {
  key: string
  label: string
  unit: string | null
  kind: ItemKind
}
export interface CatalogGroup {
  key: string
  label: string
  items: CatalogItem[]
}

const n = (key: string, label: string, unit: string | null): CatalogItem => ({ key, label, unit, kind: 'num' })
const t = (key: string, label: string): CatalogItem => ({ key, label, unit: null, kind: 'text' })

export const CATALOG: readonly CatalogGroup[] = [
  {
    key: 'vital',
    label: 'Tanda vital',
    items: [n('bp-sys', 'Tekanan darah sistolik', 'mmHg'), n('bp-dia', 'Tekanan darah diastolik', 'mmHg'), n('pulse', 'Nadi', 'x/menit'), n('resp', 'Laju napas', 'x/menit'), n('temp', 'Suhu', '°C')],
  },
  {
    key: 'anthro',
    label: 'Antropometri',
    items: [n('height', 'Tinggi badan', 'cm'), n('weight', 'Berat badan', 'kg'), n('bmi', 'Indeks massa tubuh (IMT)', 'kg/m²'), n('waist', 'Lingkar perut', 'cm')],
  },
  {
    key: 'physical',
    label: 'Pemeriksaan fisik',
    items: [t('visus-l', 'Visus mata kiri'), t('visus-r', 'Visus mata kanan'), t('color-blind', 'Buta warna'), t('teeth', 'Gigi'), t('heart', 'Jantung'), t('lung', 'Paru'), t('abdomen', 'Abdomen'), t('extremity', 'Ekstremitas'), t('neuro', 'Saraf')],
  },
  {
    key: 'blood',
    label: 'Darah lengkap',
    items: [
      n('hb', 'Hemoglobin', 'g/dL'),
      n('hct', 'Hematokrit', '%'),
      n('rbc', 'Eritrosit', '10^6/µL'),
      n('wbc', 'Leukosit', '10^3/µL'),
      n('plt', 'Trombosit', '10^3/µL'),
      n('baso', 'Basofil', '%'),
      n('eos', 'Eosinofil', '%'),
      n('neut-band', 'Neutrofil batang', '%'),
      n('neut-seg', 'Neutrofil segmen', '%'),
      n('lymph', 'Limfosit', '%'),
      n('mono', 'Monosit', '%'),
      n('mcv', 'MCV', 'fL'),
      n('mch', 'MCH', 'pg'),
      n('mchc', 'MCHC', 'g/dL'),
      n('rdw', 'RDW-CV', '%'),
      n('esr', 'Laju endap darah', 'mm/jam'),
    ],
  },
  {
    key: 'liver',
    label: 'Fungsi hati',
    items: [n('bili-t', 'Bilirubin total', 'mg/dL'), n('bili-d', 'Bilirubin direk', 'mg/dL'), n('bili-i', 'Bilirubin indirek', 'mg/dL'), n('sgot', 'SGOT (AST)', 'U/L'), n('sgpt', 'SGPT (ALT)', 'U/L'), n('alp', 'Fosfatase alkali', 'U/L'), n('ggt', 'Gamma GT', 'U/L')],
  },
  {
    key: 'kidney',
    label: 'Fungsi ginjal & asam urat',
    items: [n('urea', 'Ureum', 'mg/dL'), n('creat', 'Kreatinin', 'mg/dL'), n('egfr', 'eGFR', 'mL/mnt/1,73m²'), n('uric', 'Asam urat', 'mg/dL')],
  },
  {
    key: 'lipid',
    label: 'Profil lemak',
    items: [n('chol', 'Kolesterol total', 'mg/dL'), n('hdl', 'Kolesterol HDL', 'mg/dL'), n('non-hdl', 'Kolesterol non-HDL', 'mg/dL'), n('ldl', 'Kolesterol LDL', 'mg/dL'), n('tg', 'Trigliserida', 'mg/dL'), n('chol-hdl', 'Rasio kolesterol total/HDL', null)],
  },
  {
    key: 'glucose',
    label: 'Gula darah',
    items: [n('fpg', 'Glukosa puasa', 'mg/dL'), n('hba1c', 'HbA1c (NGSP)', '%'), n('eag', 'Rata-rata glukosa (eAG)', 'mg/dL')],
  },
  {
    key: 'urine',
    label: 'Urin lengkap',
    items: [
      t('u-color', 'Warna urin'),
      t('u-clarity', 'Kejernihan'),
      n('u-sg', 'Berat jenis', null),
      n('u-ph', 'pH urin', null),
      t('u-le', 'Lekosit esterase'),
      t('u-nitrite', 'Nitrit'),
      t('u-protein', 'Albumin / protein'),
      t('u-glucose', 'Glukosa urin'),
      t('u-ketone', 'Keton'),
      t('u-urobil', 'Urobilinogen'),
      t('u-bili', 'Bilirubin urin'),
      t('u-blood', 'Darah (urin)'),
      n('u-rbc', 'Sedimen eritrosit', '/µL'),
      n('u-wbc', 'Sedimen leukosit', '/µL'),
    ],
  },
  {
    key: 'support',
    label: 'Pemeriksaan penunjang',
    items: [t('ecg', 'EKG'), t('treadmill', 'Treadmill'), t('xray', 'Rontgen dada'), t('usg', 'USG abdomen')],
  },
  {
    key: 'screening',
    label: 'Skrining lain',
    items: [t('dass-d', 'DASS-42 depresi'), t('dass-a', 'DASS-42 kecemasan'), t('dass-s', 'DASS-42 stres')],
  },
]

export const OTHER_GROUP = { key: 'other', label: 'Item tambahan' } as const
export const GROUP_LABEL: Record<string, string> = Object.fromEntries([...CATALOG.map((g) => [g.key, g.label]), [OTHER_GROUP.key, OTHER_GROUP.label]])
export const GROUP_ORDER: string[] = [...CATALOG.map((g) => g.key), OTHER_GROUP.key]
export const CATALOG_ITEM: ReadonlyMap<string, CatalogItem & { group: string }> = new Map(CATALOG.flatMap((g) => g.items.map((i) => [i.key, { ...i, group: g.key }] as const)))
