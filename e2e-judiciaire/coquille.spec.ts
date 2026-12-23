// Coquille du module administrateur judiciaire : bandeau de mode et date du haut (date de la maquette en démonstration,
// horloge figée du navigateur en données réelles), navigation par le menu et par l'ancre, bascule par le bandeau entre
// démonstration et données réelles, menu sur téléphone. Bascule : une base locale par compte et par mode, changer de mode
// n'efface plus rien (décision du 16/12/2026, #1030) ; vérifié dans un vrai navigateur par un aller et retour complet, où
// chaque mode retrouve ce qui y a été saisi. La remise à zéro de la démonstration (écran « Sauvegarde ») n'est pas
// vérifiée ici.

import {
  test,
  expect,
  attendreToast,
  bandeauMode,
  CHEMIN_MODULE,
  choisirCopro,
  COPRO_FICTIVE,
  creerCopropriete,
  ouvrirEcran,
  panneau,
} from './fixtures'

test.describe('coquille, démonstration', () => {
  // Date de la maquette (constante de l'application, DATE_DEMO_ISO), pas l'horloge : voir « coquille, données réelles ».
  test('bandeau MAQUETTE à la date de la maquette (04/06/2026) ; menu et ancre ouvrent les écrans', async ({ page }) => {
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

  test('bascule par le bandeau, aller et retour : chaque mode a sa base et retrouve ses données (démonstration, puis données réelles)', async ({ page }) => {
    // Une écriture en démonstration : relevé « Exemple » importé sur le compte fictif (comme tresorerie.spec.ts).
    await ouvrirEcran(page, 'tresorerie', 'Banque et recouvrement')
    await choisirCopro(page, 'Le Clos des Vignes')
    const importer = panneau(page, 'Importer un relevé')
    const boutonImporter = importer.getByRole('button', { name: /^Importer \d+ ligne/ })
    await importer.getByRole('button', { name: 'Exemple', exact: true }).click()
    await importer.getByRole('button', { name: 'Analyser' }).click()
    await expect(boutonImporter).toHaveText('Importer 2 lignes')
    await boutonImporter.click()
    await attendreToast(page, 'Relevé importé')

    // Démonstration → données réelles : confirmation, puis la page se recharge sur la base des données réelles du compte,
    // distincte et vide (aucune copropriété, la démonstration en a plusieurs).
    await page.goto(CHEMIN_MODULE)
    const bandeau = bandeauMode(page)
    await expect(bandeau).toContainText('MAQUETTE')
    await bandeau.getByRole('button', { name: 'Passer aux données réelles' }).click()
    await bandeau.getByRole('button', { name: 'Confirmer : passer aux données réelles (la démonstration est conservée)' }).click()
    await expect(bandeau).toContainText('DONNÉES RÉELLES')
    await expect(page.getByRole('status').filter({ hasText: 'Aucune copropriété dans la base' }).first()).toBeVisible()
    // Une écriture en données réelles : copropriété fictive créée à l'écran « Copropriétés ».
    await creerCopropriete(page)

    // Données réelles → démonstration : le relevé importé avant la bascule y est toujours (ses lignes sont des doublons).
    await bandeau.getByRole('button', { name: 'Revenir à la démonstration' }).click()
    await bandeau.getByRole('button', { name: 'Confirmer : ouvrir la démonstration (les données réelles sont conservées)' }).click()
    await expect(bandeau).toContainText('MAQUETTE')
    await ouvrirEcran(page, 'tresorerie', 'Banque et recouvrement')
    await choisirCopro(page, 'Le Clos des Vignes')
    await importer.getByRole('button', { name: 'Exemple', exact: true }).click()
    await importer.getByRole('button', { name: 'Analyser' }).click()
    await expect(importer.getByText('2 doublons déjà importés, écartés', { exact: true })).toBeVisible()
    await expect(boutonImporter).toHaveText('Importer 0 ligne')

    // Démonstration → données réelles, de nouveau : la page se recharge sur l'écran quitté (ancre gardée), et la
    // copropriété créée avant le retour y est toujours.
    await bandeau.getByRole('button', { name: 'Passer aux données réelles' }).click()
    await bandeau.getByRole('button', { name: 'Confirmer : passer aux données réelles (la démonstration est conservée)' }).click()
    await expect(bandeau).toContainText('DONNÉES RÉELLES')
    await expect(page.getByRole('heading', { level: 1, name: 'Banque et recouvrement', exact: true })).toBeVisible()
    await choisirCopro(page, COPRO_FICTIVE.nom)
  })
})

test.describe('coquille, données réelles', () => {
  test.use({ mode: 'reel' })

  // La date du haut suit l'horloge du navigateur en données réelles : seule l'horloge figée par les fixtures (01/12/2026)
  // donne ce jour-là.
  test('bandeau DONNÉES RÉELLES ; date du haut à l’horloge figée (mardi 1 décembre 2026)', async ({ page }) => {
    await page.goto(CHEMIN_MODULE)
    await expect(bandeauMode(page)).toContainText('DONNÉES RÉELLES')
    await expect(page.locator('.vfx-date-topbar time')).toContainText('mardi 1 décembre 2026')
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
