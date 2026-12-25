// Écran « Appels de fonds » (#appels), données réelles, date figée au 01/12/2026 : tout est saisi à l'écran, dans
// l'ordre du gestionnaire. Copropriété (#copros), liste des copropriétaires (#reprise : 3 lots, 1 000 tantièmes, pour que
// la clé générale se calcule), fiches reprises, échéance, exercice, appel écrit, puis conservé après rechargement.
// Valeurs des tests Vitest de l'écran (tests/administrateur-judiciaire/appels-de-fonds-ecran-reel.test.tsx).
// Non couvert ici : l'écran en démonstration (enregistrement simulé), les prélèvements SEPA, l'avis par copropriétaire.

import { test, expect, attendreToast, champ, COPRO_FICTIVE, creerCopropriete, ouvrirEcran, panneau, verifierCoproChoisie } from './fixtures'

/** Liste fictive : la liste « Exemple » de l'écran ne totalise pas sa base (970/10000), la clé générale serait refusée. */
const LISTE_COPROPRIETAIRES = [
  'Nom;Lot;Tantièmes;Solde',
  'Copropriétaire fictif 1;1;450/1000;0',
  'Copropriétaire fictif 2;2;350/1000;0',
  'Copropriétaire fictif 3;3;200/1000;0',
].join('\n')

test.describe('Appels de fonds, données réelles', () => {
  test.use({ mode: 'reel' })

  test('liste des copropriétaires, fiches reprises, échéance, exercice, appel écrit puis conservé après rechargement', async ({ page }) => {
    await creerCopropriete(page)

    // Liste des copropriétaires de la reprise : crée les lots et les fiches.
    await ouvrirEcran(page, 'reprise', 'Reprise judiciaire')
    await verifierCoproChoisie(page, COPRO_FICTIVE.nom)
    const liste = panneau(page, 'Importer la liste des copropriétaires')
    await champ(liste, 'Liste des copropriétaires').fill(LISTE_COPROPRIETAIRES)
    await liste.getByRole('button', { name: 'Analyser' }).click()
    await liste.getByRole('button', { name: /^Importer 3 copropriétaires/ }).click()
    await attendreToast(page, 'Liste importée')

    await ouvrirEcran(page, 'appels', 'Appels de fonds')
    await verifierCoproChoisie(page, COPRO_FICTIVE.nom)
    const avis = panneau(page, 'Avis d’appel par copropriétaire')
    await avis.getByRole('button', { name: 'Reprendre les fiches de toutes les copropriétés' }).click()
    await attendreToast(page, 'Fiches reprises')

    // Échéance du syndicat, sur la clé générale proposée (tirée des tantièmes).
    await page.getByRole('button', { name: 'Émettre un appel' }).click()
    const nouvelAppel = page.getByRole('dialog', { name: 'Nouvel appel de fonds' })
    await champ(nouvelAppel, 'Libellé').fill('Provisions T1 2027')
    await champ(nouvelAppel, 'Date d’exigibilité').fill('2027-01-01')
    await champ(nouvelAppel, 'Montant').fill('1 000,01')
    await nouvelAppel.getByRole('button', { name: 'Enregistrer' }).click()
    await attendreToast(page, 'Échéance enregistrée')
    await expect(nouvelAppel).toBeHidden()

    // Aucun exercice ne comprend l'exigibilité : l'écriture attend son ouverture.
    const ecrire = avis.getByRole('button', { name: 'Écrire l’appel', exact: true })
    await expect(ecrire).toBeDisabled()
    await avis.getByRole('button', { name: 'Ouvrir l’exercice', exact: true }).click()
    const exercice = page.getByRole('dialog', { name: 'Ouvrir l’exercice' })
    await champ(exercice, 'Ouverture').fill('2027-01-01')
    await champ(exercice, 'Clôture').fill('2027-12-31')
    await exercice.getByRole('button', { name: 'Enregistrer' }).click()
    await attendreToast(page, 'Exercice ouvert')

    await expect(ecrire).toBeEnabled()
    await ecrire.click()
    const confirmation = page.getByRole('dialog', { name: 'Écrire l’appel de fonds' })
    await confirmation.getByRole('button', { name: 'Écrire l’appel', exact: true }).click()
    await attendreToast(page, 'Appel écrit')

    const echeance = panneau(page, 'Échéancier des appels').getByRole('row').filter({ hasText: 'Provisions T1 2027' })
    await expect(echeance).toContainText('Appelé')
    await expect(echeance).toContainText('n° 1')

    // Après rechargement : l'échéance est toujours « Appelé », avec sa pièce.
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'Appels de fonds', exact: true })).toBeVisible()
    await expect(echeance).toContainText('Appelé')
    await expect(echeance).toContainText('n° 1')
  })
})
