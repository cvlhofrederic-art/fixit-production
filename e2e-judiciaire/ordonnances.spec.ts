// Écran « Ordonnances & missions » (#mandats) : mission expirée et suite de la requête en prorogation, fiche du dossier,
// « Convoquer l'AG » à moins de 90 jours de l'échéance.
// Démonstration (date figée au 04/06/2026) : missions de la base de démonstration.
// Données réelles (date figée au 01/12/2026) : mandat créé par Fixy depuis une ordonnance fictive lue en entier
// (donnees-fictives.ts, vérifiée par Vitest : tests/securite/e2e-judiciaire-donnees.test.ts) ; requête en prorogation
// saisie sur l'écran « Copropriétés », d'abord datée avant le terme, puis après.
// Textes de la suite d'une mission expirée provisoires : seuls la date et un fragment sont vérifiés. Non couverts ici :
// la requête en prorogation (document figé) et l'assistant « Enregistrer une ordonnance », encore simulé.

import type { Page } from '@playwright/test'
import {
  alerteMissionExpiree,
  contenuPrincipal,
  creerMandatDepuisOrdonnance,
  ouvrirDossierMission,
  ouvrirFixyTableau,
  saisirRequeteProrogation,
} from './aides-mandats'
import {
  MISSIONS_DEMONSTRATION,
  ORDONNANCE_ECHEANCE_PROCHE,
  ORDONNANCE_EXPIREE,
  type OrdonnanceFictive,
  REQUETE_APRES_TERME,
  REQUETE_AVANT_TERME,
} from './donnees-fictives'
import { test, expect, choisirCopro, ouvrirEcran, verifierCoproChoisie } from './fixtures'

const ECRAN = ['mandats', 'Ordonnances & missions'] as const
// Apostrophe droite ou courbe : ces libellés peuvent passer à l'apostrophe courbe sans que le parcours change.
const convoquerAg = (page: Page) => contenuPrincipal(page).getByRole('button', { name: /^Convoquer l[’']AG$/ })
/**
 * Toute alerte « Mission(s) expirée(s) : … ». Vue présente (une seule) là où la mission expirée est affichée, avant qu'on
 * se fie à son absence : sans quoi un titre de forme changée ferait passer l'absence sans rien prouver. Copropriété
 * choisie, une seule mission affichée : seul le singulier peut paraître.
 */
const alerteExpirees = (page: Page) => contenuPrincipal(page).getByText(/^Missions? expirées? : /)

/** « Convoquer l'AG » ouvre l'écran de l'assemblée générale élective. */
async function convoquerLAg(page: Page): Promise<void> {
  await convoquerAg(page).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Assemblée générale élective', exact: true })).toBeVisible()
}

/** Fiche du dossier : numéro RG, date de l'ordonnance (si donnée) et échéance ; puis fermée. */
async function verifierDossier(page: Page, nom: string, attendu: { rg: string; ordonnance?: string; echeance: string }): Promise<void> {
  const fiche = await ouvrirDossierMission(page, nom)
  await expect(fiche).toContainText(new RegExp(`Numéro RG\\s*${attendu.rg.replace('/', '\\/')}`))
  if (attendu.ordonnance) await expect(fiche).toContainText(new RegExp(`Date de l[’']ordonnance\\s*${attendu.ordonnance.replaceAll('/', '\\/')}`))
  await expect(fiche).toContainText(new RegExp(`Échéance\\s*${attendu.echeance.replaceAll('/', '\\/')}`))
  // Deux boutons « Fermer » : la croix de l'en-tête et celui du pied.
  await fiche.getByRole('button', { name: 'Fermer', exact: true }).first().click()
  await expect(fiche).toBeHidden()
}

test.describe('Ordonnances & missions, démonstration', () => {
  test('mission expirée, requête déposée avant le terme : ordonnance attendue ; mission proche : « Convoquer l’AG »', async ({ page }) => {
    const { expiree, proche } = MISSIONS_DEMONSTRATION
    await ouvrirEcran(page, ...ECRAN)

    await choisirCopro(page, expiree.nom)
    const alerte = alerteMissionExpiree(page, expiree.nom)
    await expect(alerte).toBeVisible()
    await expect(alerteExpirees(page)).toHaveCount(1)
    await expect(alerte).toContainText(expiree.requeteDeposeeLe)
    await expect(alerte).toContainText('ordonnance attendue')
    await expect(contenuPrincipal(page)).toContainText(`Échéance ${expiree.echeance} · expirée`)
    await expect(convoquerAg(page)).toHaveCount(0)
    await verifierDossier(page, expiree.nom, { rg: expiree.rg, echeance: expiree.echeance })

    await choisirCopro(page, proche.nom)
    await expect(alerteExpirees(page)).toHaveCount(0)
    await expect(contenuPrincipal(page)).toContainText(`Échéance ${proche.echeance} · ${proche.joursRestants} j restants`)
    await convoquerLAg(page)
  })
})

test.describe('Ordonnances & missions, données réelles', () => {
  test.use({ mode: 'reel' })

  /** Mandat créé par Fixy depuis l'ordonnance fictive, puis écran des missions sur sa copropriété. */
  async function mandatDepuisOrdonnance(page: Page, ordonnance: OrdonnanceFictive): Promise<void> {
    await ouvrirFixyTableau(page)
    await creerMandatDepuisOrdonnance(page, ordonnance)
    await ouvrirEcran(page, ...ECRAN)
    await choisirCopro(page, ordonnance.nom)
    await verifierCoproChoisie(page, ordonnance.nom)
  }

  test('mission expirée sans requête datée ; requête déposée avant le terme, puis après : suite affichée, gardée après rechargement', async ({ page }) => {
    const { nom, rg, dateFr, echeance } = ORDONNANCE_EXPIREE
    await mandatDepuisOrdonnance(page, ORDONNANCE_EXPIREE)
    const alerte = alerteMissionExpiree(page, nom)
    await expect(alerte).toBeVisible()
    await expect(alerteExpirees(page)).toHaveCount(1)
    await expect(alerte).toContainText(/aucune requête datée/i)
    await expect(contenuPrincipal(page)).toContainText(`Échéance ${echeance} · expirée`)
    await expect(convoquerAg(page)).toHaveCount(0)
    await verifierDossier(page, nom, { rg, ordonnance: dateFr, echeance })

    // Requête déposée au greffe avant le terme : ordonnance attendue.
    await saisirRequeteProrogation(page, nom, REQUETE_AVANT_TERME)
    await ouvrirEcran(page, ...ECRAN)
    await verifierCoproChoisie(page, nom)
    await expect(alerte).toContainText(REQUETE_AVANT_TERME)
    await expect(alerte).toContainText('ordonnance attendue')
    await expect(alerte).not.toContainText(/aucune requête datée/i)

    // Requête déposée après le terme : prorogation contestable.
    await saisirRequeteProrogation(page, nom, REQUETE_APRES_TERME)
    await ouvrirEcran(page, ...ECRAN)
    await verifierCoproChoisie(page, nom)
    const verifierApresTerme = async () => {
      await expect(alerte).toContainText(REQUETE_APRES_TERME)
      await expect(alerte).toContainText('après le terme')
      await expect(alerte).not.toContainText('ordonnance attendue')
    }
    await verifierApresTerme()

    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: ECRAN[1], exact: true })).toBeVisible()
    await verifierCoproChoisie(page, nom)
    await verifierApresTerme()
  })

  test('échéance à moins de 90 jours : aucune alerte, jours restants, « Convoquer l’AG » ouvre l’AG élective', async ({ page }) => {
    const { nom, rg, dateFr, echeance, joursRestants } = ORDONNANCE_ECHEANCE_PROCHE
    await mandatDepuisOrdonnance(page, ORDONNANCE_ECHEANCE_PROCHE)
    await expect(alerteExpirees(page)).toHaveCount(0)
    await expect(contenuPrincipal(page)).toContainText(`Échéance ${echeance} · ${joursRestants} j restants`)
    await verifierDossier(page, nom, { rg, ordonnance: dateFr, echeance })
    await convoquerLAg(page)
  })
})
