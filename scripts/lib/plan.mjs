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

/** Paket G: template strength → popup isi → "Mulai latihan". `which` = id template atau nama persis. */
export async function startTemplate(page, which) {
  const byId = page.locator(`[data-template="${which}"]`)
  const row = (await byId.count()) ? byId : page.locator('[data-template]').filter({ has: page.getByText(which, { exact: true }) })
  await row.first().click()
  await page.locator('[data-template-start]').click()
}
