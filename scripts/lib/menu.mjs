/**
 * Paket E: ikon header (kesiapan, insight, setelan, ↻, pill Ringkas/Lengkap Beranda) pindah ke panel tombol menu.
 * Buka menu dulu bila targetnya belum terlihat, lalu ketuk.
 */
export async function tapMenu(page, sel) {
  const el = page.locator(sel)
  if (!(await el.isVisible())) await page.locator('[data-header-menu]').click()
  await el.click()
  // menu yang tetap terbuka (Tampilan, Muat ulang) ditutup supaya langkah berikutnya tidak tertutup latar gelap
  if (await page.locator('[data-header-menu-panel]').isVisible()) await page.keyboard.press('Escape')
}
