// Mêmes gestes dans l'éditeur actuel et dans les tableaux du design final : le brouillon enregistré et ce que reçoit le PDF
// sont les mêmes, au champ près. La liste et la facturation relisent ce brouillon.
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const langue = vi.hoisted(() => ({ locale: 'fr' as 'fr' | 'pt' }))
vi.mock('@/lib/i18n/context', async (original) => ({
  traducteurPour: (await original<typeof import('@/lib/i18n/context')>()).traducteurPour,
  useTranslation: () => ({ t: (cle: string) => cle, locale: langue.locale }),
  useLocale: () => langue.locale,
}))
vi.mock('@/lib/supabase', async () => (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/mocks-formulaires-devis')).synchroMuette())
vi.mock('@/lib/fetch-authentifie', async () => (await import('../helpers/mocks-formulaires-devis')).fetchAuthentifieVide())
// PDF simulé : on garde ce que chaque éditeur lui transmet
const pdf = vi.hoisted(() => ({ entrees: [] as unknown[] }))
vi.mock('@/lib/pdf/devis-pdf-v3', () => ({
  generateDevisPdfV3: vi.fn(async (entree: unknown) => { pdf.entrees.push(JSON.parse(JSON.stringify(entree))); return { filename: 'x.pdf', fichier: new Uint8Array() } }),
}))

import { banc, brouillonEnregistre, chiffrer, cliquer, ecrire, ligne, ouvrir, ouvrirLActuel, SOCIETE_FR, SOCIETE_PT, tableau, type Ouverture } from '../helpers/editeur-lignes'
import { formulaireIsoleParTest } from '../helpers/mocks-formulaires-devis'

formulaireIsoleParTest()
beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: new Date('2026-12-26T10:00:00Z') }) })
afterEach(() => { vi.useRealTimers() })

/** Ligne `rang` du tableau `n` de l'éditeur actuel : ses champs, dans l'ordre des colonnes. */
function actuelle(n: number, rang = 1) {
  const rangee = document.querySelectorAll('.dv-presta-table')[n].querySelectorAll<HTMLElement>(':scope > tbody > tr')[rang - 1]
  const saisies = (colonne: number) => rangee.children[colonne].querySelector<HTMLElement>('input, select')!
  return { designation: rangee.querySelector<HTMLElement>('td:first-child input')!, quantite: saisies(1), unite: saisies(2), prix: saisies(3) }
}

interface Saisie { designation: string; quantite: string; unite: string; prix: string }
const REMPLIR: Saisie = { designation: 'Dépose', quantite: '3', unite: 'm2', prix: '33,33' }

function remplirActuelle(n: number, saisie: Saisie) {
  ecrire(actuelle(n).designation, saisie.designation)
  chiffrer(actuelle(n).quantite, saisie.quantite)
  ecrire(actuelle(n).unite, saisie.unite)
  chiffrer(actuelle(n).prix, saisie.prix)
}
function remplirFinale(nom: string, isPt: boolean, saisie: Saisie) {
  const table = tableau(nom)
  if (table.queryByText(isPt ? 'vazia' : 'vide')) cliquer(isPt ? 'Linha' : 'Ligne', table)
  ecrire(table.getByLabelText(isPt ? 'Designação, linha 1' : 'Désignation, ligne 1'), saisie.designation)
  chiffrer(table.getByLabelText(isPt ? 'Quantidade, linha 1' : 'Quantité, ligne 1'), saisie.quantite)
  ecrire(table.getByLabelText(isPt ? 'Unidade, linha 1' : 'Unité, ligne 1'), saisie.unite)
  chiffrer(table.getByLabelText(isPt ? 'Preço unitário sem IVA, linha 1' : 'Prix unitaire HT, ligne 1'), saisie.prix)
}

/** Demande l'aperçu PDF, et rend ce que le générateur a reçu. */
async function entreeDuPdf(demander: () => unknown): Promise<unknown> {
  pdf.entrees.length = 0
  await act(async () => { demander(); await vi.advanceTimersByTimeAsync(3000) })
  return pdf.entrees[0]
}

/** Sans les identifiants tirés de l'heure et du hasard : ceux des étapes et des tableaux ajoutés. */
const sansIdentifiant = (contenu: unknown) => JSON.parse(JSON.stringify(contenu).replaceAll(/"(etape|ct|custom)_\w+"/g, '"$1"')) as unknown

async function comparer(ouverture: Ouverture, dansLActuel: () => void, dansLeFinal: () => void) {
  await ouvrirLActuel(ouverture)
  dansLActuel()
  const attendu = await brouillonEnregistre()
  const pdfAttendu = await entreeDuPdf(() => fireEvent.click(document.querySelector('.dv-apercu')!))
  cleanup()
  localStorage.clear()
  await ouvrir(ouverture)
  dansLeFinal()
  const obtenu = await brouillonEnregistre()
  const pdfObtenu = await entreeDuPdf(() => banc.ed.generatePdf('preview'))
  expect(attendu).toBeDefined()
  expect(pdfAttendu).toBeDefined()
  return { attendu: sansIdentifiant({ brouillon: attendu, pdf: pdfAttendu }), obtenu: sansIdentifiant({ brouillon: obtenu, pdf: pdfObtenu }) }
}

describe.each([
  ['fr', 'française', SOCIETE_FR, ["Main d'œuvre", 'Matériaux', 'Frais annexes']],
  ['pt', 'portugaise', SOCIETE_PT, ['Mão de obra', 'Materiais', 'Despesas acessórias']],
  ['fr', 'portugaise', SOCIETE_PT, null],
] as const)('écran %s, société %s', (locale, _pays, societe, noms) => {
  beforeEach(() => { langue.locale = locale })

  it.each(['devis', 'facture'] as const)('%s : les trois tableaux remplis enregistrent la même chose', async (genre) => {
    const isPt = locale === 'pt'
    const { attendu, obtenu } = await comparer({ societe, genre }, () => {
      for (const n of [0, 1, 2]) remplirActuelle(n, { ...REMPLIR, designation: `Dépose ${n}` })
    }, () => {
      const presents = noms ?? screen.getAllByRole('region').slice(0, 3).map((bloc) => bloc.getAttribute('aria-label') ?? '')
      presents.forEach((nom, n) => remplirFinale(nom, isPt, { ...REMPLIR, designation: `Dépose ${n}` }))
    })
    expect(obtenu).toEqual(attendu)
  })
})

describe('autres gestes', () => {
  beforeEach(() => { langue.locale = 'fr' })
  const ouvert = { docType: 'devis', status: 'brouillon', lines: [ligne(1, 'Ravalement', { priceHT: 100 })], materialLines: [], fraisLines: [] }

  it('description, étapes, notes, paiement et déchets', async () => {
    const etape = 'Lavage'
    const { attendu, obtenu } = await comparer({ ouvert }, () => {
      ecrire(screen.getByPlaceholderText('Description de la prestation…'), 'Deux passes')
      fireEvent.click(screen.getAllByText('+ étape')[0])
      ecrire(screen.getByPlaceholderText('Ex : Diagnostic visuel'), etape)
      ecrire(screen.getByDisplayValue(/Virement/), 'Chèque')
      ecrire(screen.getByPlaceholderText(/^Notes optionnelles/), 'Accès par la cour')
    }, () => {
      ecrire(screen.getByLabelText('Description, ligne 1'), 'Deux passes')
      cliquer('Ajouter une étape à la ligne 1')
      ecrire(screen.getByLabelText('Étape 1, ligne 1'), etape)
      ecrire(screen.getByLabelText(/^Mode de paiement/), 'Chèque')
      ecrire(screen.getByLabelText('Notes complémentaires'), 'Accès par la cour')
    })
    expect(obtenu).toEqual(attendu)
  })

  it('tableau ajouté, puis rempli', async () => {
    const { attendu, obtenu } = await comparer({ ouvert }, () => {
      fireEvent.click(screen.getByText('+ Ajouter une table'))
      fireEvent.click(screen.getByText(/Nouvelle table « Main/))
      const nom = screen.getByPlaceholderText('Ex : Électricité')
      ecrire(nom, 'Électricité')
      fireEvent.keyDown(nom, { key: 'Enter' })
      const tables = document.querySelectorAll('.dv-presta-table')
      remplirActuelle(tables.length - 1, REMPLIR)
    }, () => {
      cliquer('Ajouter un tableau')
      const fenetre = within(screen.getByRole('dialog'))
      ecrire(fenetre.getByLabelText(/^Nom/), 'Électricité')
      cliquer('Créer le tableau', fenetre)
      remplirFinale('ÉLECTRICITÉ', false, REMPLIR)
    })
    expect(obtenu).toEqual(attendu)
  })
})
