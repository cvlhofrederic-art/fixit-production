// Coquille du module administrateur judiciaire : bandeau de mode, date figée, navigation par le menu et par l'ancre,
// bascule de la démonstration vers les données réelles (vraie suppression de la base locale dans un vrai navigateur),
// menu sur téléphone. La bascule inverse n'est pas vérifiée : son bouton est appelé à disparaître en données réelles.

import { test, expect, bandeauMode, CHEMIN_MODULE, ouvrirEcran } from './fixtures'

test.describe('coquille, démonstration', () => {
  test('bandeau MAQUETTE et date figée au 04/06/2026 ; menu et ancre ouvrent les écrans', async ({ page }) => {
    await ouvrirEcran(page, 'sinistres', 'Sinistres')
    await expect(bandeauMode(page)).toContainText('MAQUETTE')
    await expect(bandeauMode(page)).toContainText('04/06/2026')
    await expect(page.locator('.vfx-date-topbar time')).toContainText('4 juin 2026')

    const menu = page.getByRole('complementary', { name: 'Navigation principale' })
    // Le compteur de l'entrée fait partie de son nom accessible (« Sinistres 1 ») : correspondance du début seulement.
    // Une entrée peut aussi figurer dans les écrans récents : la première suffit.
    await expect(menu.getByRole('button', { name: /^Sinistres/ }).first()).toBeVisible()
    await menu.getByRole('button', { name: /^Banque & recouvrement/ }).first().click()
    await expect(page.getByRole('heading', { level: 1, name: 'Banque et recouvrement', exact: true })).toBeVisible()
    expect(new URL(page.url()).hash).toBe('#tresorerie')

    await ouvrirEcran(page, 'appels', 'Appels de fonds')
  })

  test('« Passer aux données réelles » : confirmation, base de démonstration vidée, bandeau DONNÉES RÉELLES', async ({ page }) => {
    await page.goto(CHEMIN_MODULE)
    const bandeau = bandeauMode(page)
    await expect(bandeau).toContainText('MAQUETTE')
    await bandeau.getByRole('button', { name: 'Passer aux données réelles' }).click()
    await bandeau.getByRole('button', { name: 'Confirmer : vider la démonstration et passer à la date réelle' }).click()

    // La page se recharge dans l'autre mode : aucune copropriété (la démonstration en avait plusieurs).
    await expect(bandeauMode(page)).toContainText('DONNÉES RÉELLES')
    await expect(page.getByRole('status').filter({ hasText: 'Aucune copropriété dans la base' }).first()).toBeVisible()
  })
})

test.describe('coquille sur téléphone (375 × 812)', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  test('« Ouvrir le menu » donne la navigation, qui ouvre l’écran choisi', async ({ page }) => {
    await ouvrirEcran(page, 'sinistres', 'Sinistres')
    const bouton = page.getByRole('button', { name: 'Ouvrir le menu' })
    await expect(bouton).toBeVisible()
    await bouton.click()
    await expect(bouton).toHaveAttribute('aria-expanded', 'true')
    await page.getByRole('complementary', { name: 'Navigation principale' }).getByRole('button', { name: /^Banque & recouvrement/ }).first().click()
    await expect(page.getByRole('heading', { level: 1, name: 'Banque et recouvrement', exact: true })).toBeVisible()
  })
})
