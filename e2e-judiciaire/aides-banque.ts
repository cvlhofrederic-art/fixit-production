/**
 * Aides des parcours de l'écran « Banque et recouvrement » (#tresorerie) du second lot : comptes-bancaires.spec.ts et
 * rapprochement.spec.ts. Compte des relevés de test créé à l'écran, relevés envoyés comme des fichiers (vrai FileReader
 * du navigateur), solde d'ouverture repris du premier relevé, arrêtés de rapprochement. Données et montants attendus :
 * donnees-fictives.ts. Fichier à part : fixtures.ts (premier lot) ne change pas.
 * Après chaque action, l'état affiché est vérifié, pas seulement le message (toast) : un message de même titre resté
 * affiché quelques secondes ne prouve rien.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Locator, Page } from '@playwright/test'
import { expect, attendreToast, champ, panneau } from './fixtures'
import {
  camtDuSeulCompte,
  cfonbDuSeulCompte,
  IBAN_RELEVES,
  LIBELLE_COMPTE,
  regexMontant,
  regexSoldeCompte,
  regexTitreSoldeOuverturePropose,
} from './donnees-fictives'

const DOSSIER_RELEVES = join(__dirname, '..', 'tests', 'administrateur-judiciaire', 'fixtures', 'releves')

export interface FichierReleve {
  name: string
  mimeType: string
  buffer: Buffer
}

/** Relevé CFONB 120 de test, réduit au compte des relevés de test (2 relevés, 5 lignes). */
export const FICHIER_CFONB: FichierReleve = {
  name: 'releve-un-compte.cfonb120.txt',
  mimeType: 'text/plain',
  buffer: Buffer.from(cfonbDuSeulCompte(readFileSync(join(DOSSIER_RELEVES, 'releve-nominal.cfonb120.txt'), 'latin1')), 'latin1'),
}

/** Relevé camt.053 de test, réduit au compte des relevés de test (1 relevé, 4 lignes). */
export const FICHIER_CAMT: FichierReleve = {
  name: 'releve-un-compte.camt053.xml',
  mimeType: 'application/xml',
  buffer: Buffer.from(camtDuSeulCompte(readFileSync(join(DOSSIER_RELEVES, 'releve-nominal.camt053.xml'), 'utf8')), 'utf8'),
}

/** Date de l'arrêté proposée par « Nouvel arrêté » : le jour figé des données réelles. */
export const DATE_ARRETE = '01/12/2026'

/** Ligne du compte des relevés de test dans le tableau « Comptes bancaires du mandat ». */
export const ligneCompte = (page: Page): Locator =>
  panneau(page, 'Comptes bancaires du mandat')
    .getByRole('table', { name: 'Comptes bancaires du mandat' })
    .getByRole('row')
    .filter({ hasText: LIBELLE_COMPTE })

/**
 * Solde du compte affiché, lu en tête de la troisième cellule de sa ligne, « Solde » (colonnes Nature, IBAN, Solde,
 * Actions ; ordre vérifié par Vitest sur le vrai composant). Jamais dans le texte de la ligne : voir regexSoldeCompte.
 */
export async function verifierSoldeCompte(page: Page, montant: string): Promise<void> {
  await expect(ligneCompte(page).getByRole('cell').nth(2)).toHaveText(regexSoldeCompte(montant))
}

/** Panneau « Importer un relevé ». */
export const panneauImport = (page: Page): Locator => panneau(page, 'Importer un relevé')

/** Titre de la liste des relevés gardés de la copropriété. */
export const titreRelevesImportes = (page: Page, nombre: number): Locator =>
  panneauImport(page).getByRole('heading', { level: 4, name: `Relevés importés (${nombre})` })

/** Panneau du rapprochement, titré par l'arrêté affiché (« Rapprochement au JJ/MM/AAAA »), ou « Rapprochement bancaire ». */
export const panneauRapprochement = (page: Page, date: string | null = DATE_ARRETE): Locator =>
  panneau(page, date ? `Rapprochement au ${date}` : 'Rapprochement bancaire')

/** Nouveau compte, à l'IBAN des relevés de test ; `soldeOuverture` : saisi dans « Solde d'ouverture » et « au ». */
export async function creerCompte(page: Page, soldeOuverture?: { montant: string; auIso: string }): Promise<void> {
  await panneau(page, 'Comptes bancaires du mandat').getByRole('button', { name: 'Nouveau compte' }).click()
  const boite = page.getByRole('dialog', { name: 'Nouveau compte bancaire' })
  await champ(boite, 'Libellé').fill(LIBELLE_COMPTE)
  await champ(boite, 'IBAN').fill(IBAN_RELEVES)
  if (soldeOuverture) {
    await champ(boite, 'Solde d’ouverture').fill(soldeOuverture.montant)
    await champ(boite, 'Solde d’ouverture au').fill(soldeOuverture.auIso)
  }
  await boite.getByRole('button', { name: 'Enregistrer' }).click()
  await attendreToast(page, 'Compte enregistré')
  await expect(boite).toBeHidden()
  await expect(ligneCompte(page)).toBeVisible()
}

/** Relevé choisi comme fichier, puis « Analyser » : le format lu s'affiche. Rend le bouton « Importer N lignes ». */
export async function analyserReleve(page: Page, fichier: FichierReleve, format: string): Promise<Locator> {
  const importer = panneauImport(page)
  await champ(importer, 'Fichier de relevé').setInputFiles(fichier)
  await expect(champ(importer, 'Relevé bancaire')).not.toHaveValue('')
  await importer.getByRole('button', { name: 'Analyser' }).click()
  await expect(importer.getByText(`Format lu : ${format}`)).toBeVisible()
  return importer.getByRole('button', { name: /^Importer \d+ ligne/ })
}

/** Analyse puis import du relevé ; ses relevés s'ajoutent à la liste des relevés gardés. */
export async function importerReleve(
  page: Page,
  fichier: FichierReleve,
  attendu: { format: string; lignes: number; releves: number },
): Promise<void> {
  const bouton = await analyserReleve(page, fichier, attendu.format)
  await expect(bouton).toHaveText(`Importer ${attendu.lignes} lignes`)
  await bouton.click()
  await attendreToast(page, 'Relevé importé')
  await expect(titreRelevesImportes(page, attendu.releves)).toBeVisible()
}

/**
 * « Modifier » du compte : le solde d'ouverture proposé (ancien solde du premier relevé importé) est repris dans les deux
 * champs, puis enregistré ; la ligne du compte le porte ensuite. `ouverture` : montant affiché et texte du champ, date ISO
 * et affichée.
 */
export async function reprendreSoldeOuverturePropose(
  page: Page,
  ouverture: { montant: string; saisie: string; auIso: string; au: string },
): Promise<void> {
  await ligneCompte(page).getByRole('button', { name: `Modifier ${LIBELLE_COMPTE}`, exact: true }).click()
  const boite = page.getByRole('dialog', { name: `Modifier le compte — ${LIBELLE_COMPTE}` })
  const montant = regexMontant(ouverture.montant).source
  await expect(boite.getByText(regexTitreSoldeOuverturePropose(ouverture))).toBeVisible()
  // Une proposition, pas une saisie : les deux champs restent vides jusqu'au clic.
  await expect(champ(boite, 'Solde d’ouverture')).toHaveValue('')
  await boite.getByRole('button', { name: 'Reprendre ce solde' }).click()
  await expect(champ(boite, 'Solde d’ouverture')).toHaveValue(ouverture.saisie)
  await expect(champ(boite, 'Solde d’ouverture au')).toHaveValue(ouverture.auIso)
  await boite.getByRole('button', { name: 'Enregistrer' }).click()
  await attendreToast(page, 'Compte modifié')
  await expect(boite).toBeHidden()
  await expect(ligneCompte(page)).toContainText(new RegExp(`dont ouverture ${montant} au ${ouverture.au}`))
}

/** Solde banque proposé par « Nouvel arrêté » : texte du champ, et date du relevé dont il vient. */
export interface SoldeBanquePropose {
  saisie: string
  releveDu: string
}

/**
 * « Nouvel arrêté » au jour figé. `soldeBanque` : saisi dans « Solde banque » ; absent, le solde proposé est gardé.
 * `attendu` : solde compta montré par la fenêtre, solde banque proposé s'il y en a un, écart de l'arrêté ouvert. L'arrêté
 * s'affiche ensuite « En cours », avec cet écart.
 */
export async function ouvrirArrete(
  page: Page,
  { soldeBanque, attendu }: { soldeBanque?: string; attendu: { soldeCompta: string; soldeBanquePropose?: SoldeBanquePropose; ecart: string } },
): Promise<void> {
  await panneauRapprochement(page, null).getByRole('button', { name: 'Nouvel arrêté' }).click()
  const boite = page.getByRole('dialog', { name: `Nouvel arrêté — ${LIBELLE_COMPTE}` })
  await expect(champ(boite, 'Date de l’arrêté')).toHaveValue('2026-12-01')
  await expect(boite.getByText(new RegExp(`^Solde compta du compte au ${DATE_ARRETE} : ${regexMontant(attendu.soldeCompta).source}$`))).toBeVisible()
  await expect(champ(boite, 'Solde banque')).toHaveValue(attendu.soldeBanquePropose?.saisie ?? '')
  if (attendu.soldeBanquePropose) await expect(boite.getByText(`Solde de clôture du relevé du ${attendu.soldeBanquePropose.releveDu}`)).toBeVisible()
  if (soldeBanque !== undefined) await champ(boite, 'Solde banque').fill(soldeBanque)
  await boite.getByRole('button', { name: 'Enregistrer' }).click()
  await attendreToast(page, 'Arrêté ouvert')
  await expect(boite).toBeHidden()
  await verifierArrete(page, { statut: 'En cours', ecart: attendu.ecart })
}

/**
 * État de l'arrêté affiché : statut, écart, et le bouton qui va avec (« Clôturer l'arrêté » sur un arrêté en cours,
 * « Déclôturer l'arrêté » sur un arrêté clôturé).
 */
export async function verifierArrete(page: Page, { statut, ecart }: { statut: 'En cours' | 'Clôturé'; ecart: string }): Promise<void> {
  const rapprochement = panneauRapprochement(page)
  const cloturer = rapprochement.getByRole('button', { name: `Clôturer l’arrêté du ${DATE_ARRETE}`, exact: true })
  const decloturer = rapprochement.getByRole('button', { name: `Déclôturer l’arrêté du ${DATE_ARRETE}`, exact: true })
  await expect(rapprochement.getByText(statut, { exact: true })).toBeVisible()
  await expect(rapprochement).toContainText(new RegExp(String.raw`Écart\s?${regexMontant(ecart).source}`))
  await expect(statut === 'En cours' ? cloturer : decloturer).toBeVisible()
  await expect(statut === 'En cours' ? decloturer : cloturer).toHaveCount(0)
}

/** « Clôturer l'arrêté » à l'équilibre : l'arrêté est ensuite affiché « Clôturé ». */
export async function cloturerArrete(page: Page): Promise<void> {
  await panneauRapprochement(page).getByRole('button', { name: `Clôturer l’arrêté du ${DATE_ARRETE}`, exact: true }).click()
  await attendreToast(page, 'Arrêté clôturé')
  await verifierArrete(page, { statut: 'Clôturé', ecart: '0,00' })
}

/** « Déclôturer l'arrêté » : l'arrêté est ensuite de nouveau « En cours ». */
export async function decloturerArrete(page: Page): Promise<void> {
  await panneauRapprochement(page).getByRole('button', { name: `Déclôturer l’arrêté du ${DATE_ARRETE}`, exact: true }).click()
  await attendreToast(page, 'Arrêté déclôturé')
  await verifierArrete(page, { statut: 'En cours', ecart: '0,00' })
}
