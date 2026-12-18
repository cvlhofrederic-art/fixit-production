// Écran « Banque et recouvrement » (#tresorerie), panneau « Comptes bancaires du mandat », données réelles (date figée au
// 01/12/2026) : solde d'ouverture repris du premier relevé importé, clôture d'un compte (refusée sous un arrêté en cours,
// puis acceptée avec l'avertissement du solde), compte clôturé en lecture seule au rapprochement, mode de tenue choisi
// pour le mandat. Tout reste après rechargement. Montants attendus : donnees-fictives.ts (vérifiés par Vitest,
// tests/securite/e2e-judiciaire-donnees.test.ts). Valeurs proches des tests Vitest de l'écran
// (tests/administrateur-judiciaire/comptes-bancaires-ecran-reel.test.tsx).
// Non couvert ici : les textes des contrôles du mode (anomalies), appelés à changer.

import type { Page } from '@playwright/test'
import {
  creerCompte,
  FICHIER_CFONB,
  importerReleve,
  ligneCompte,
  ouvrirArrete,
  panneauRapprochement,
  reprendreSoldeOuverturePropose,
} from './aides-banque'
import { LIBELLE_COMPTE, RELEVE_CFONB, regexMontant, SOLDE_SAISI } from './donnees-fictives'
import { test, expect, attendreToast, champ, COPRO_FICTIVE, creerCopropriete, ouvrirEcran, panneau, verifierCoproChoisie } from './fixtures'

/** Recharge la page et attend l'écran, sur la copropriété fictive. */
async function recharger(page: Page): Promise<void> {
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Banque et recouvrement', exact: true })).toBeVisible()
  await verifierCoproChoisie(page, COPRO_FICTIVE.nom)
}

test.describe('Comptes bancaires du mandat, données réelles', () => {
  test.use({ mode: 'reel' })

  test.beforeEach(async ({ page }) => {
    await creerCopropriete(page)
    await ouvrirEcran(page, 'tresorerie', 'Banque et recouvrement')
    await verifierCoproChoisie(page, COPRO_FICTIVE.nom)
  })

  test('« Modifier » : solde d’ouverture repris du premier relevé importé, solde du compte recalculé, gardé après rechargement', async ({ page }) => {
    await creerCompte(page)
    await importerReleve(page, FICHIER_CFONB, RELEVE_CFONB)
    // Sans solde d'ouverture : somme des lignes importées.
    await expect(ligneCompte(page)).toContainText(regexMontant(RELEVE_CFONB.sommeDesLignes))

    await reprendreSoldeOuverturePropose(page, RELEVE_CFONB.ouverture)
    // Solde d'ouverture plus les lignes datées après son jour : le nouveau solde du dernier relevé.
    await expect(ligneCompte(page)).toContainText(regexMontant(RELEVE_CFONB.cloture.saisie))

    await recharger(page)
    const ligne = ligneCompte(page)
    await expect(ligne).toContainText(regexMontant(RELEVE_CFONB.cloture.saisie))
    await expect(ligne).toContainText(new RegExp(`dont ouverture ${regexMontant(RELEVE_CFONB.ouverture.montant).source} au ${RELEVE_CFONB.ouverture.au}`))
    // Le compte a désormais un solde d'ouverture : « Modifier » le montre dans ses champs et ne propose plus rien.
    await ligne.getByRole('button', { name: `Modifier ${LIBELLE_COMPTE}`, exact: true }).click()
    const boite = page.getByRole('dialog', { name: `Modifier le compte — ${LIBELLE_COMPTE}` })
    await expect(champ(boite, 'Solde d’ouverture')).toHaveValue(RELEVE_CFONB.ouverture.saisie)
    await expect(champ(boite, 'Solde d’ouverture au')).toHaveValue(RELEVE_CFONB.ouverture.auIso)
    await expect(boite.getByRole('button', { name: 'Reprendre ce solde' })).toHaveCount(0)
    await boite.getByRole('button', { name: 'Annuler', exact: true }).click()
    await expect(boite).toBeHidden()
  })

  test('« Clôturer » : refusé sous un arrêté en cours, accepté après son abandon ; compte clôturé en lecture seule au rapprochement', async ({ page }) => {
    await creerCompte(page, SOLDE_SAISI)
    const ligne = ligneCompte(page)
    const cloturer = ligne.getByRole('button', { name: `Clôturer ${LIBELLE_COMPTE}`, exact: true })
    await expect(ligne).toContainText(regexMontant(SOLDE_SAISI.montant))

    // Arrêté en cours (solde banque qui ne tombe pas juste) : clôture refusée dès le clic, sans fenêtre.
    await ouvrirArrete(page, { soldeBanque: '1000,00', attendu: { soldeCompta: SOLDE_SAISI.montant, ecart: '500,00' } })
    await cloturer.click()
    await attendreToast(page, 'Clôture impossible')
    await expect(page.getByRole('dialog', { name: 'Clôturer le compte' })).toHaveCount(0)
    await expect(cloturer).toBeVisible()

    // Arrêté abandonné : la clôture est confirmée, avec l'avertissement du solde non nul.
    await panneauRapprochement(page).getByRole('button', { name: 'Abandonner l’arrêté du 01/12/2026', exact: true }).click()
    const abandon = page.getByRole('dialog', { name: 'Abandonner l’arrêté' })
    await abandon.getByRole('button', { name: 'Abandonner l’arrêté' }).click()
    await attendreToast(page, 'Arrêté abandonné')
    await expect(panneauRapprochement(page, null).getByText('Aucun arrêté en cours ni clôturé pour ce compte.')).toBeVisible()

    await cloturer.click()
    const confirmation = page.getByRole('dialog', { name: 'Clôturer le compte' })
    await expect(confirmation.getByText(new RegExp(`^Solde du compte non nul\\s?: ${regexMontant(SOLDE_SAISI.montant).source}$`))).toBeVisible()
    await confirmation.getByRole('button', { name: 'Clôturer le compte' }).click()
    await attendreToast(page, 'Compte clôturé')
    await expect(confirmation).toBeHidden()

    const verifierCompteCloture = async () => {
      await expect(ligne.getByText('Clôturé', { exact: true })).toBeVisible()
      await expect(ligne.getByRole('button')).toHaveCount(0)
      const rapprochement = panneauRapprochement(page, null)
      await expect(champ(rapprochement, 'Compte rapproché').locator('option:checked')).toHaveText(/\(clôturé\)$/)
      await expect(rapprochement.getByText('Compte clôturé : ses arrêtés sont consultables en lecture seule.')).toBeVisible()
      await expect(rapprochement.getByRole('button', { name: 'Nouvel arrêté' })).toHaveCount(0)
      await expect(rapprochement.getByRole('table', { name: 'Arrêtés du compte' })).toContainText('Abandonné')
    }
    await verifierCompteCloture()
    await recharger(page)
    await verifierCompteCloture()
  })

  test('mode de tenue choisi pour ce mandat, gardé après rechargement, puis rendu au réglage du cabinet', async ({ page }) => {
    const comptes = panneau(page, 'Comptes bancaires du mandat')
    const ceMandat = champ(comptes, 'Ce mandat')
    const origine = (texte: string) => comptes.getByText(texte, { exact: true })
    await expect(origine('Réglage du cabinet')).toBeVisible()

    await ceMandat.selectOption('Compte à la Caisse des dépôts')
    await attendreToast(page, 'Mode du mandat enregistré')
    await expect(origine('Choix du mandat')).toBeVisible()
    await expect(comptes).toContainText('Mode appliqué : Compte à la Caisse des dépôts')

    await recharger(page)
    await expect(ceMandat.locator('option:checked')).toHaveText('Compte à la Caisse des dépôts')
    await expect(origine('Choix du mandat')).toBeVisible()

    await ceMandat.selectOption('Comme le cabinet')
    await attendreToast(page, 'Mode du mandat enregistré')
    await expect(origine('Réglage du cabinet')).toBeVisible()
    await expect(origine('Choix du mandat')).toHaveCount(0)
    await recharger(page)
    await expect(ceMandat.locator('option:checked')).toHaveText('Comme le cabinet')
    await expect(origine('Réglage du cabinet')).toBeVisible()
  })
})
