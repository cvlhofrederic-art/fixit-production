// Écran « Sinistres » (#sinistres). Données réelles (date figée au 01/12/2026) : déclaration enregistrée dans la base
// locale, conservée après rechargement, rouverte par « Détails », puis fiche lisible sur téléphone (375 × 812).
// Démonstration : l'enregistrement est simulé, rien n'est écrit. Valeurs des tests Vitest de l'écran
// (tests/administrateur-judiciaire/sinistres-ecran-reel.test.tsx).

import { test, expect, attendreToast, champ, COPRO_FICTIVE, creerCopropriete, ouvrirEcran, panneau, verifierCoproChoisie } from './fixtures'

/** Champ obligatoire de type date : son libellé porte l'astérisque de Field (masqué aux lecteurs d'écran). */
const SURVENANCE = /^Sinistre \(survenance\)/

test.describe('Sinistres, démonstration', () => {
  test('enregistrement simulé : message, et aucune fiche écrite', async ({ page }) => {
    await ouvrirEcran(page, 'sinistres', 'Sinistres')
    await expect(page.getByText('Démonstration : enregistrement simulé', { exact: true })).toBeVisible()

    await page.getByRole('button', { name: 'Déclarer un sinistre' }).click()
    const fiche = page.getByRole('dialog', { name: 'Déclarer un sinistre' })
    await fiche.getByRole('combobox', { name: 'Type de sinistre' }).selectOption('Dégât des eaux')
    await fiche.getByLabel(SURVENANCE).fill('2026-05-25')
    await champ(fiche, 'Lieu, situation').fill('Cage Z, essai de démonstration')
    await fiche.getByRole('button', { name: 'Enregistrer' }).click()
    await attendreToast(page, 'Simulation')
    await expect(fiche).toBeHidden()
    await expect(panneau(page, 'Suivi des sinistres').getByText('Cage Z, essai de démonstration')).toHaveCount(0)
  })
})

test.describe('Sinistres, données réelles', () => {
  test.use({ mode: 'reel' })

  test('déclaration enregistrée, conservée après rechargement, rouverte par « Détails » ; fiche ouverte sur téléphone', async ({ page }) => {
    await creerCopropriete(page)
    await ouvrirEcran(page, 'sinistres', 'Sinistres')
    await verifierCoproChoisie(page, COPRO_FICTIVE.nom)
    await expect(page.getByText('Démonstration : enregistrement simulé', { exact: true })).toHaveCount(0)

    await page.getByRole('button', { name: 'Déclarer un sinistre' }).click()
    const fiche = page.getByRole('dialog', { name: 'Déclarer un sinistre' })
    await fiche.getByRole('combobox', { name: 'Type de sinistre' }).selectOption('Dégât des eaux')
    await fiche.getByLabel(SURVENANCE).fill('2026-11-21')
    await champ(fiche, 'Compagnie').fill('Compagnie hors annuaire')
    await champ(fiche, 'Lieu, situation').fill('Cage A, 2e étage')
    await champ(fiche, 'Parties communes lésées').check()
    await fiche.getByRole('button', { name: 'Enregistrer' }).click()
    await attendreToast(page, 'Sinistre enregistré')
    await expect(fiche).toBeHidden()

    // Numéro proposé : code de la copropriété (« RA ») et rang sur 5 chiffres.
    const ligne = panneau(page, 'Suivi des sinistres').getByRole('row').filter({ hasText: 'RA.00001' })
    await expect(ligne).toContainText('Parties communes / Cage A, 2e étage')

    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'Sinistres', exact: true })).toBeVisible()
    await expect(ligne).toContainText('Parties communes / Cage A, 2e étage')
    await ligne.getByRole('button', { name: 'Détails' }).click()
    const details = page.getByRole('dialog', { name: 'Sinistre RA.00001 — Dégât des eaux' })
    await expect(details.getByRole('combobox', { name: 'Type de sinistre' })).toHaveValue('Dégât des eaux')
    await expect(champ(details, 'Lieu, situation')).toHaveValue('Cage A, 2e étage')
    await details.getByRole('button', { name: 'Fermer', exact: true }).click()
    await expect(details).toBeHidden()

    // Sur téléphone : la ligne reste lisible et « Détails » ouvre la fiche.
    await page.setViewportSize({ width: 375, height: 812 })
    await expect(ligne).toBeVisible()
    await ligne.getByRole('button', { name: 'Détails' }).click()
    await expect(details).toBeVisible()
    await expect(details.getByRole('combobox', { name: 'Type de sinistre' })).toHaveValue('Dégât des eaux')
  })
})
