/**
 * Paket G: daftar hari Jadwal selalu ringkas (satu baris per sesi); kartu lengkap ada di popup.
 * `openDay(page, sel)` mengetuk baris pertama yang cocok (mis. '[data-status="planned"]', ':has-text("Pencegahan")')
 * lalu mengembalikan kartu di popup (`[data-day-sheet] > li`). Popup lama ditutup dulu.
 */
export async function openDay(page, sel = '') {
  await closeDay(page)
  await page.locator(`[data-days] [data-compact-row]${sel}`).first().click()
  const card = page.locator('[data-day-sheet] > li')
  await card.waitFor()
  return card
}

export async function closeDay(page) {
  if (await page.locator('[data-day-sheet]').count()) {
    await page.keyboard.press('Escape')
    await page.locator('[data-day-sheet]').waitFor({ state: 'detached' })
  }
}

/** jumlah baris ringkas yang cocok */
export const dayRows = (page, sel = '') => page.locator(`[data-days] [data-compact-row]${sel}`)

/** 14O: buka popup "Pilih template" (16 template). */
export async function openTemplatePicker(page) {
  await page.locator('[data-template-picker-open]').click()
  await page.locator('[data-templates]').waitFor()
}

/** Paket G: template strength → popup isi → "Mulai latihan". `which` = id template atau nama persis. */
export async function startTemplate(page, which) {
  const find = () => {
    const byId = page.locator(`[data-template="${which}"]`)
    return byId.or(page.locator('[data-template]').filter({ has: page.getByText(which, { exact: true }) }))
  }
  // 14O: template biasa ada di popup "Pilih template"; program pencegahan langsung di halaman
  await page.locator('[data-template-picker-open]').waitFor()
  if (!(await find().count())) await page.locator('[data-template-picker-open]').click()
  await find().first().click()
  await page.locator('[data-template-start]').click()
}
