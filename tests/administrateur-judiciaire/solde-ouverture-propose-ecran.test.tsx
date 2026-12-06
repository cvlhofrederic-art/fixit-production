import './fuseau-paris'
import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TresorerieModule } from '@/components/administrateur-judiciaire/modules/finances/TresorerieModule'
import { ToastContext, type ToastApi } from '@/components/administrateur-judiciaire/ui/toast'
import { annulerReleveImporte } from '@/lib/administrateur-judiciaire/db/annulation-releve'
import { enregistrerCompteBancaire } from '@/lib/administrateur-judiciaire/db/comptes-bancaires'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { ouvrirArreteCompte } from '@/lib/administrateur-judiciaire/db/rapprochements'
import { importerReleveSurCompte } from '@/lib/administrateur-judiciaire/db/releves-bancaires'
import { listerRelevesImportes } from '@/lib/administrateur-judiciaire/db/releves-importes'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { lireReleve } from '@/lib/administrateur-judiciaire/domain/import/lecture-releve'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'

/**
 * Écran « Banque et recouvrement », fenêtre « Modifier » d'un compte : solde d'ouverture proposé depuis le premier relevé
 * importé (décision du 28/11/2026, #858 · 8, choix A du référent métier). Sans solde d'ouverture lisible, la fenêtre
 * propose l'ancien solde du premier relevé importé sur le compte, montant et date tels quels (#848 · 2, choix B) ;
 * « Reprendre ce solde » remplit les deux champs, et rien n'est gardé avant « Enregistrer ». Base de démonstration (Le
 * Clos des Vignes, C2 ; date figée au 04/06/2026), fichiers fictifs.
 */

const dossier = join(__dirname, 'fixtures', 'releves')
const CAMT = readFileSync(join(dossier, 'releve-nominal.camt053.xml'), 'utf8')
/** Relevé 1 du fichier camt.053 seul. */
const CAMT_UN_RELEVE = CAMT.slice(0, CAMT.lastIndexOf('<Stmt>')) + CAMT.slice(CAMT.lastIndexOf('</Stmt>') + '</Stmt>'.length)
/** Le même relevé daté avant le jour de la démonstration : ancien solde 1 250,00 € au 30/04/2026, relevé clos le 05/05/2026. */
const CAMT_MAI = CAMT_UN_RELEVE.replaceAll('2026-10-', '2026-05-').replaceAll('2026-09-30', '2026-04-30')
const IBAN_FIXTURE = 'FR76 1234 5000 1000 0123 4567 849'

const TITRE = 'Solde d’ouverture proposé : 1 250,00 € au 30/04/2026'
const TEXTE =
  'Ancien solde du premier relevé importé sur ce compte (relevé du 30/04/2026 au 05/05/2026). « Reprendre ce solde » remplit les deux champs ; il n’est gardé qu’après « Enregistrer ».'

const patienter = () =>
  act(async () => {
    await new Promise((resoudre) => setTimeout(resoudre, 30))
  })

let banqueId: string

beforeEach(async () => {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  await viderBaseLocale()
  await initialiserBaseDemo()
  useDonneesStore.setState({ loaded: false, loading: false })
  await useDonneesStore.getState().loadAll()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
  banqueId = (await enregistrerCompteBancaire('C2', { nature: 'courant', libelle: 'Compte principal', intitule: null, iban: IBAN_FIXTURE, bic: null, etablissement: null })).id
})

afterEach(() => cleanup())

let pushCourant: ReturnType<typeof vi.fn<ToastApi['push']>>

async function rendre() {
  pushCourant = vi.fn<ToastApi['push']>(() => undefined)
  await act(async () => {
    render(
      <ToastContext.Provider value={{ push: pushCourant, dismiss: vi.fn() }}>
        <TresorerieModule />
      </ToastContext.Provider>,
    )
  })
  await patienter()
  await waitFor(() => expect(screen.queryByText('Chargement…')).toBeNull())
}

/** Importe un relevé structuré hors de l'écran, en entier, comme le ferait « Importer N lignes ». */
async function importerHorsEcran(texte: string, compteId = banqueId) {
  const releves = lireReleve(texte).releves.map((releve) => ({ releve, repris: releve.mouvements }))
  await importerReleveSurCompte(
    'C2',
    compteId,
    releves.flatMap((releve) => releve.repris),
    releves,
  )
}

const panneauComptes = () => screen.getByRole('heading', { level: 3, name: 'Comptes bancaires du mandat' }).closest('.panel') as HTMLElement
const lignesComptes = () => within(panneauComptes()).queryAllByRole('row').slice(1)
const dialogue = () => within(screen.getByRole('dialog'))
const dernierToast = () => pushCourant.mock.calls.at(-1)?.[0]
/** Bandeau de la proposition dans la fenêtre ; undefined : aucune proposition. */
const proposition = () =>
  Array.from(screen.getByRole('dialog').querySelectorAll('.alert')).find((alerte) => alerte.querySelector('b')?.textContent?.startsWith('Solde d’ouverture proposé'))

async function ouvrirModifier() {
  await act(async () => {
    fireEvent.click(within(lignesComptes()[0]).getByRole('button', { name: /^Modifier/ }))
  })
  await patienter()
}

async function enregistrer() {
  const avant = pushCourant.mock.calls.length
  await act(async () => {
    fireEvent.click(dialogue().getByRole('button', { name: 'Enregistrer' }))
  })
  await waitFor(() => expect(pushCourant.mock.calls.length).toBeGreaterThan(avant))
  await patienter()
}

describe('« Modifier » : solde d’ouverture proposé depuis le premier relevé importé (décision du 28/11/2026, #858 · 8, choix A)', () => {
  it('compte sans solde d’ouverture : la proposition est montrée, « Reprendre ce solde » remplit les deux champs, « Enregistrer » le garde', async () => {
    await importerHorsEcran(CAMT_MAI)
    await rendre()
    await ouvrirModifier()
    const bandeau = proposition()
    expect(bandeau).toBeDefined()
    expect(bandeau?.querySelector('b')?.textContent).toBe(TITRE)
    expect(bandeau?.querySelector('p')?.textContent).toBe(`${TEXTE}Reprendre ce solde`)
    // Juste sous « Solde d'ouverture » et « au ».
    const champAu = dialogue().getByLabelText('au').closest('.field') as HTMLElement
    expect(champAu.compareDocumentPosition(bandeau as Element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(champAu.parentElement?.nextElementSibling).toBe(bandeau)
    // Une proposition, pas une saisie : les champs restent vides tant qu'elle n'est pas reprise.
    expect(dialogue().getByLabelText('Solde d’ouverture')).toHaveValue('')
    expect(dialogue().getByLabelText('au')).toHaveValue('')
    fireEvent.click(dialogue().getByRole('button', { name: 'Reprendre ce solde' }))
    expect(dialogue().getByLabelText('Solde d’ouverture')).toHaveValue('1250,00')
    expect(dialogue().getByLabelText('au')).toHaveValue('2026-04-30')
    // Rien n'est écrit avant « Enregistrer ».
    expect(await ajDb.banques.get(banqueId)).not.toHaveProperty('soldeOuvertureCentimes')
    await enregistrer()
    expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Compte modifié' })
    expect(await ajDb.banques.get(banqueId)).toMatchObject({ soldeOuvertureCentimes: 125_000, soldeOuvertureAu: '2026-04-30' })
    // Le solde du compte rejoint le nouveau solde du relevé.
    expect(lignesComptes()[0].textContent).toContain('dont ouverture 1 250,00 € au 30/04/2026')
    // Solde d'ouverture lisible désormais : plus de proposition.
    await ouvrirModifier()
    expect(proposition()).toBeUndefined()
  })

  it('proposition non reprise : « Enregistrer » ne garde aucun solde d’ouverture ; reprise puis « Annuler » : rien n’est gardé non plus', async () => {
    await importerHorsEcran(CAMT_MAI)
    await rendre()
    await ouvrirModifier()
    fireEvent.change(dialogue().getByLabelText('Libellé'), { target: { value: 'Compte de gestion' } })
    await enregistrer()
    const modifie = await ajDb.banques.get(banqueId)
    expect(modifie).toMatchObject({ libelle: 'Compte de gestion' })
    expect(modifie).not.toHaveProperty('soldeOuvertureCentimes')
    await ouvrirModifier()
    fireEvent.click(dialogue().getByRole('button', { name: 'Reprendre ce solde' }))
    fireEvent.click(dialogue().getByRole('button', { name: 'Annuler' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(await ajDb.banques.get(banqueId)).not.toHaveProperty('soldeOuvertureCentimes')
  })

  it('solde d’ouverture illisible : proposé aussi ; le reprendre et l’enregistrer remplace les champs illisibles', async () => {
    await importerHorsEcran(CAMT_MAI)
    await ajDb.banques.update(banqueId, { soldeOuvertureCentimes: 100_000 })
    await rendre()
    await ouvrirModifier()
    expect(proposition()?.querySelector('b')?.textContent).toBe(TITRE)
    fireEvent.click(dialogue().getByRole('button', { name: 'Reprendre ce solde' }))
    await enregistrer()
    expect(await ajDb.banques.get(banqueId)).toMatchObject({ soldeOuvertureCentimes: 125_000, soldeOuvertureAu: '2026-04-30' })
  })

  it('aucun relevé importé, ou seul relevé annulé : rien n’est proposé', async () => {
    await rendre()
    await ouvrirModifier()
    expect(proposition()).toBeUndefined()
    expect(dialogue().queryByRole('button', { name: 'Reprendre ce solde' })).toBeNull()

    cleanup()
    await importerHorsEcran(CAMT_MAI)
    const [garde] = await listerRelevesImportes('C2')
    await annulerReleveImporte('C2', garde.id, { motif: 'mauvaise_fiche' })
    await rendre()
    await ouvrirModifier()
    expect(proposition()).toBeUndefined()
  })

  it('solde d’ouverture lisible déjà saisi : rien n’est proposé', async () => {
    await importerHorsEcran(CAMT_MAI)
    await enregistrerCompteBancaire(
      'C2',
      { nature: 'courant', libelle: 'Compte principal', intitule: null, iban: IBAN_FIXTURE, bic: null, etablissement: null, soldeOuverture: { montant: '0', au: '2026-04-01' } },
      { id: banqueId },
    )
    await rendre()
    await ouvrirModifier()
    expect(proposition()).toBeUndefined()
  })

  it('arrêté du compte daté avant l’ancien solde : rien n’est proposé (le solde d’ouverture serait refusé)', async () => {
    await importerHorsEcran(CAMT_MAI)
    await ouvrirArreteCompte(banqueId, { dateArrete: '2026-04-15', soldeBanqueCentimes: 0 })
    await rendre()
    await ouvrirModifier()
    expect(proposition()).toBeUndefined()
  })

  it('« Nouveau compte » : rien n’est proposé', async () => {
    await importerHorsEcran(CAMT_MAI)
    await rendre()
    await act(async () => {
      fireEvent.click(within(panneauComptes()).getByRole('button', { name: /Nouveau compte/ }))
    })
    await patienter()
    expect(proposition()).toBeUndefined()
  })
})
