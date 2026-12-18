// Écran « Banque et recouvrement » (#tresorerie), données réelles (date figée au 01/12/2026) : arrêtés de rapprochement
// (ouvert, clôturé, déclôturé, clôturé de nouveau), rapprochement d'un relevé importé mené jusqu'à la clôture, import
// refusé dans une période arrêtée, relevé camt.053, annulation d'un relevé importé. Après chaque action, l'état affiché
// est vérifié (statut, écart, boutons, soldes), pas seulement le message ; puis de nouveau après rechargement.
// Relevés : fichiers de test du dépôt, réduits au compte des relevés de test (donnees-fictives.ts). Montants attendus
// vérifiés par Vitest (tests/securite/e2e-judiciaire-donnees.test.ts). Le premier lot (tresorerie.spec.ts) couvre déjà
// l'arrêté refusé à l'écart puis abandonné.

import type { Page } from '@playwright/test'
import {
  analyserReleve,
  cloturerArrete,
  creerCompte,
  DATE_ARRETE,
  decloturerArrete,
  FICHIER_CAMT,
  FICHIER_CFONB,
  importerReleve,
  ligneCompte,
  ouvrirArrete,
  panneauImport,
  panneauRapprochement,
  reprendreSoldeOuverturePropose,
  titreRelevesImportes,
  verifierArrete,
} from './aides-banque'
import { IBAN_RELEVES, LIBELLE_COMPTE, MOTIF_ANNULATION, RELEVE_CAMT, RELEVE_CFONB, regexMontant, SOLDE_SAISI } from './donnees-fictives'
import { test, expect, attendreToast, champ, COPRO_FICTIVE, creerCopropriete, ouvrirEcran, verifierCoproChoisie } from './fixtures'

/** Compte des relevés de test tel que les listes le nomment (« Compte principal · …7849 »). */
const COMPTE_LISTE = `${LIBELLE_COMPTE} · …${IBAN_RELEVES.replaceAll(' ', '').slice(-4)}`

/** Recharge la page et attend l'écran, sur la copropriété fictive. */
async function recharger(page: Page): Promise<void> {
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Banque et recouvrement', exact: true })).toBeVisible()
  await verifierCoproChoisie(page, COPRO_FICTIVE.nom)
}

test.describe('Rapprochement et relevés importés, données réelles', () => {
  test.use({ mode: 'reel' })

  test.beforeEach(async ({ page }) => {
    await creerCopropriete(page)
    await ouvrirEcran(page, 'tresorerie', 'Banque et recouvrement')
    await verifierCoproChoisie(page, COPRO_FICTIVE.nom)
  })

  test('arrêté à l’équilibre : ouvert, clôturé, déclôturé, clôturé de nouveau ; clôturé après rechargement', async ({ page }) => {
    await creerCompte(page, SOLDE_SAISI)
    await ouvrirArrete(page, { soldeBanque: SOLDE_SAISI.montant, attendu: { soldeCompta: SOLDE_SAISI.montant, ecart: '0,00' } })
    await cloturerArrete(page)
    await decloturerArrete(page)
    await cloturerArrete(page)

    await recharger(page)
    await verifierArrete(page, { statut: 'Clôturé', ecart: '0,00' })
    // Un seul arrêté, jamais abandonné : pas de liste « Arrêtés du compte ».
    await expect(panneauRapprochement(page).getByRole('table', { name: 'Arrêtés du compte' })).toHaveCount(0)
  })

  test('relevé CFONB 120 importé, solde d’ouverture repris, arrêté au solde du relevé proposé, à l’équilibre, clôturé', async ({ page }) => {
    await creerCompte(page)
    await importerReleve(page, FICHIER_CFONB, RELEVE_CFONB)
    await reprendreSoldeOuverturePropose(page, RELEVE_CFONB.ouverture)
    await expect(ligneCompte(page)).toContainText(regexMontant(RELEVE_CFONB.cloture.saisie))

    // « Nouvel arrêté » propose le nouveau solde du dernier relevé (trait d'union ASCII dans le champ), gardé tel quel.
    await ouvrirArrete(page, {
      attendu: {
        soldeCompta: RELEVE_CFONB.cloture.saisie,
        soldeBanquePropose: { saisie: RELEVE_CFONB.cloture.saisie, releveDu: RELEVE_CFONB.cloture.le },
        ecart: '0,00',
      },
    })
    const rapprochement = panneauRapprochement(page)
    await expect(rapprochement).toContainText(new RegExp(`Solde banque\\s?${regexMontant(RELEVE_CFONB.cloture.saisie).source}`))
    await expect(rapprochement).toContainText(new RegExp(`Solde compta\\s?${regexMontant(RELEVE_CFONB.cloture.saisie).source}`))
    await cloturerArrete(page)

    await recharger(page)
    await verifierArrete(page, { statut: 'Clôturé', ecart: '0,00' })
    await expect(panneauRapprochement(page)).toContainText(new RegExp(`Solde compta\\s?${regexMontant(RELEVE_CFONB.cloture.saisie).source}`))
    await expect(ligneCompte(page)).toContainText(regexMontant(RELEVE_CFONB.cloture.saisie))
  })

  test('relevé daté dans la période d’un arrêté clôturé : import bloqué ; arrêté déclôturé, import possible', async ({ page }) => {
    await creerCompte(page, SOLDE_SAISI)
    await ouvrirArrete(page, { soldeBanque: SOLDE_SAISI.montant, attendu: { soldeCompta: SOLDE_SAISI.montant, ecart: '0,00' } })
    await cloturerArrete(page)

    const importer = panneauImport(page)
    const bouton = await analyserReleve(page, FICHIER_CFONB, RELEVE_CFONB.format)
    const blocage = importer.locator('.alert').filter({ has: page.getByText('Import bloqué', { exact: true }) })
    await expect(blocage).toBeVisible()
    await expect(blocage).toContainText(`au plus tard du ${DATE_ARRETE}, date du dernier arrêté clôturé de ce compte`)
    await expect(bouton).toBeDisabled()
    await expect(ligneCompte(page)).toContainText(regexMontant(SOLDE_SAISI.montant))

    // Arrêté déclôturé : le blocage tombe sans nouvelle analyse, l'import passe.
    await decloturerArrete(page)
    await expect(blocage).toHaveCount(0)
    await expect(bouton).toBeEnabled()
    await expect(bouton).toHaveText(`Importer ${RELEVE_CFONB.lignes} lignes`)
    await bouton.click()
    await attendreToast(page, 'Relevé importé')
    await expect(titreRelevesImportes(page, RELEVE_CFONB.releves)).toBeVisible()
    await expect(ligneCompte(page)).toContainText(regexMontant(SOLDE_SAISI.plusReleveCfonb))

    await recharger(page)
    await expect(titreRelevesImportes(page, RELEVE_CFONB.releves)).toBeVisible()
    await expect(ligneCompte(page)).toContainText(regexMontant(SOLDE_SAISI.plusReleveCfonb))
    await expect(panneauRapprochement(page).getByText('En cours', { exact: true })).toBeVisible()
  })

  test('relevé camt.053 : import, solde d’ouverture repris, solde du relevé ; reconnu après rechargement', async ({ page }) => {
    await creerCompte(page)
    await importerReleve(page, FICHIER_CAMT, RELEVE_CAMT)
    await reprendreSoldeOuverturePropose(page, RELEVE_CAMT.ouverture)
    await expect(ligneCompte(page)).toContainText(regexMontant(RELEVE_CAMT.soldeApresReprise))

    await recharger(page)
    await expect(titreRelevesImportes(page, RELEVE_CAMT.releves)).toBeVisible()
    await expect(ligneCompte(page)).toContainText(regexMontant(RELEVE_CAMT.soldeApresReprise))
    const bouton = await analyserReleve(page, FICHIER_CAMT, RELEVE_CAMT.format)
    await expect(panneauImport(page).getByText('Relevé déjà importé', { exact: true })).toBeVisible()
    await expect(bouton).toHaveText('Importer 0 ligne')
    await expect(bouton).toBeDisabled()
  })

  test('annulation du second relevé importé : motif choisi, relevé gardé et marqué « Annulé le », solde recalculé', async ({ page }) => {
    await creerCompte(page)
    await importerReleve(page, FICHIER_CFONB, RELEVE_CFONB)
    await expect(ligneCompte(page)).toContainText(regexMontant(RELEVE_CFONB.sommeDesLignes))

    const releves = panneauImport(page).getByRole('table', { name: 'Relevés importés' })
    const ligneReleve = releves.getByRole('row').filter({ hasText: RELEVE_CFONB.secondReleve })
    await ligneReleve.getByRole('button', { name: `Annuler le relevé ${RELEVE_CFONB.secondReleve}, ${COMPTE_LISTE}`, exact: true }).click()
    const boite = page.getByRole('dialog', { name: 'Annuler le relevé' })
    const confirmer = boite.getByRole('button', { name: 'Annuler le relevé', exact: true })
    // Motif obligatoire, choisi dans la liste.
    await expect(confirmer).toBeDisabled()
    await champ(boite, 'Motif').selectOption(MOTIF_ANNULATION)
    await expect(confirmer).toBeEnabled()
    await confirmer.click()
    await attendreToast(page, 'Relevé annulé')
    await expect(boite).toBeHidden()

    const verifierAnnulation = async () => {
      // Le relevé annulé reste dans la liste, qui compte toujours les deux.
      await expect(titreRelevesImportes(page, RELEVE_CFONB.releves)).toBeVisible()
      await expect(ligneReleve).toContainText(`Annulé le ${DATE_ARRETE}`)
      await expect(ligneReleve).toContainText(MOTIF_ANNULATION)
      await expect(ligneReleve.getByRole('button')).toHaveCount(0)
      await expect(ligneCompte(page)).toContainText(regexMontant(RELEVE_CFONB.sommeSansLeSecondReleve))
    }
    await verifierAnnulation()
    await recharger(page)
    await verifierAnnulation()
  })
})
