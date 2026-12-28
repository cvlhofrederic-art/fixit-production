/**
 * Aides des parcours « Ordonnances & missions » du second lot (ordonnances.spec.ts). En données réelles, le mandat naît de
 * l'ordonnance fictive lue par Fixy (onglet « Tableau », panneau « Nouveau mandat depuis une ordonnance ») : l'assistant
 * « Enregistrer une ordonnance » de l'écran est encore simulé. Rien n'est saisi dans l'onglet « Assistant » (il
 * appellerait l'agent IA, que le filet réseau des fixtures refuse). Textes d'ordonnance : donnees-fictives.ts.
 * Sélecteurs faute de mieux (écrans inchangés, voir la description de la PR) : la carte d'une copropriété n'a ni rôle ni
 * nom, ses boutons « Modifier » n'ont pas de nom propre à la copropriété ; les onglets de Fixy n'ont pas de rôle.
 */
import type { Locator, Page } from '@playwright/test'
import { expect, attendreToast, champ, CHEMIN_MODULE, ouvrirEcran, panneau } from './fixtures'
import type { OrdonnanceFictive } from './donnees-fictives'

/** Contenu principal de la page (hors en-tête et menu). */
export const contenuPrincipal = (page: Page): Locator => page.getByRole('main', { name: 'Contenu principal' })

/** Fixy, onglet « Tableau » (l'écran s'ouvre sur « Assistant », sans titre de page). */
export async function ouvrirFixyTableau(page: Page): Promise<void> {
  await page.goto(`${CHEMIN_MODULE}#fixy`)
  await contenuPrincipal(page).getByRole('button', { name: 'Tableau', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Fixy', exact: true })).toBeVisible()
}

/**
 * Fixy lit l'ordonnance fictive, sans champ à compléter, puis « Créer le mandat avec cette source » crée la copropriété
 * et son mandat (échéance calculée depuis la date et la durée lues).
 */
export async function creerMandatDepuisOrdonnance(page: Page, ordonnance: OrdonnanceFictive): Promise<void> {
  const lecture = panneau(page, 'Nouveau mandat depuis une ordonnance')
  // Apostrophe droite ou courbe : ces libellés peuvent passer à l'apostrophe courbe sans que le parcours change.
  await lecture.getByLabel(/^Texte de l[’']ordonnance$/).fill(ordonnance.texte)
  await lecture.getByRole('button', { name: /^Lire l[’']ordonnance$/ }).click()
  await expect(lecture.getByText('Champs non trouvés dans le texte')).toHaveCount(0)
  await lecture.getByRole('button', { name: 'Créer le mandat avec cette source' }).click()
  await attendreToast(page, 'Mandat créé')
  await expect(lecture.getByText(`Mandat créé : ${ordonnance.nom} (`)).toBeVisible()
}

/**
 * Écran « Copropriétés » : « Modifier » sur la carte de la copropriété, date de dépôt au greffe de la requête en
 * prorogation saisie (JJ/MM/AAAA), puis enregistrée.
 */
export async function saisirRequeteProrogation(page: Page, nom: string, deposeeLe: string): Promise<void> {
  await ouvrirEcran(page, 'copros', 'Copropriétés')
  await page.locator('.panel.entity-card').filter({ hasText: nom }).getByRole('button', { name: 'Modifier', exact: true }).click()
  const boite = page.getByRole('dialog', { name: `Modifier ${nom}` })
  await champ(boite, 'Requête en prorogation déposée au greffe le').fill(deposeeLe)
  await boite.getByRole('button', { name: 'Enregistrer' }).click()
  await attendreToast(page, 'Copropriété modifiée')
  await expect(boite).toBeHidden()
}

/**
 * Écran « Ordonnances & missions » : alerte « Mission expirée : <nom> » (titre et texte). L'alerte n'a pas de rôle :
 * trouvée par sa classe et son titre ; la tuile des missions expirées reprend une partie de son texte.
 */
export const alerteMissionExpiree = (page: Page, nom: string): Locator =>
  contenuPrincipal(page)
    .locator('.alert')
    .filter({ has: page.getByText(`Mission expirée : ${nom}`, { exact: true }) })

/** « Ouvrir le dossier » de la seule mission affichée : la fiche porte le nom de la copropriété ; rend la fiche ouverte. */
export async function ouvrirDossierMission(page: Page, nom: string): Promise<Locator> {
  await contenuPrincipal(page).getByRole('button', { name: 'Ouvrir le dossier', exact: true }).click()
  const fiche = page.getByRole('dialog', { name: nom })
  await expect(fiche).toBeVisible()
  return fiche
}
