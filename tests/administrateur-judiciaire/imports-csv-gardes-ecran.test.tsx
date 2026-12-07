import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TresorerieModule } from '@/components/administrateur-judiciaire/modules/finances/TresorerieModule'
import {
  lignesRelevesImportes,
  textesAnnulationReleve,
} from '@/components/administrateur-judiciaire/modules/finances/tresorerie/releves-importes-vue'
import { ToastContext, type ToastApi } from '@/components/administrateur-judiciaire/ui/toast'
import { enregistrerCompteBancaire } from '@/lib/administrateur-judiciaire/db/comptes-bancaires'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { importerReleveSurCompte } from '@/lib/administrateur-judiciaire/db/releves-bancaires'
import { listerRelevesImportes } from '@/lib/administrateur-judiciaire/db/releves-importes'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { importCsvGarde } from '@/lib/administrateur-judiciaire/domain/import/releves-importes'
import { AUJOURDHUI_ISO, CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'

/**
 * Écran « Banque et recouvrement », panneau « Importer un relevé » : trace de chaque import CSV (décision du 02/12/2026 du
 * référent métier, point #913 · 5, choix A). Un CSV importé depuis l'écran apparaît dans la liste « Relevés importés »
 * (format CSV et nom du fichier, période de ses lignes, nombre de lignes, jour de l'import ; pas de solde) et s'annule
 * avec le bouton, la confirmation et les refus d'un relevé CFONB 120 ou camt.053 ; le refus d'un encaissement imputé
 * reste celui de #913. Les imports CSV faits avant n'ont pas de trace : rien ne change pour eux. Base de démonstration
 * (Le Clos des Vignes, C2 ; jour figé au 04/06/2026), données fictives.
 */

const IBAN_FIXTURE = 'FR76 1234 5000 1000 0123 4567 849'
const AUJOURDHUI_FR = AUJOURDHUI_ISO.split('-').reverse().join('/')
const CSV_MAI = 'Date;Libellé;Montant\n12/05/2026;PRLV FOURNISSEUR EAU;-45,50\n20/05/2026;VIR DIVERS RECU;120,00'
const PHRASE_AVANT =
  'Relevés CFONB 120 et camt.053 gardés pour cette copropriété, du dernier importé au premier. Un import CSV n’est pas gardé : il n’apparaît pas ici.'
const PHRASE_APRES =
  'Relevés CFONB 120, camt.053 et CSV gardés pour cette copropriété, du dernier importé au premier. ' +
  'Un CSV importé avant la mise à jour de cet écran n’est pas gardé : il n’apparaît pas ici.'
const REFUS_IMPUTE =
  '1 encaissement de ce relevé est imputé à un copropriétaire (contrepartie 450). Cet écran ne défait pas encore une imputation : le relevé ne peut pas être annulé pour l’instant.'

const patienter = () =>
  act(async () => {
    await new Promise((resoudre) => setTimeout(resoudre, 30))
  })

let banqueId: string
let pushCourant: ReturnType<typeof vi.fn<ToastApi['push']>>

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

async function rendre() {
  pushCourant = vi.fn<ToastApi['push']>(() => pushCourant.mock.calls.length)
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

const panneauImport = () => screen.getByRole('heading', { level: 3, name: 'Importer un relevé' }).closest('.panel') as HTMLElement
const dansImport = () => within(panneauImport())
const tableau = () => dansImport().getByRole('table', { name: 'Relevés importés' })
const lignes = () => within(tableau()).getAllByRole('row').slice(1)
const cellules = (ligne: HTMLElement) => within(ligne).getAllByRole('cell')
const textes = (ligne: HTMLElement) => cellules(ligne).map((cellule) => (cellule.textContent ?? '').replaceAll('⁠', ''))
const boutonsAnnuler = () => dansImport().queryAllByRole('button', { name: /^Annuler le relevé du / }) as HTMLButtonElement[]
const fenetre = () => screen.getByRole('dialog', { name: 'Annuler le relevé' })
const titreLignes = () => screen.getByRole('heading', { level: 3, name: /^Lignes de relevé/ }).textContent
const dernierToast = () => pushCourant.mock.calls.at(-1)?.[0]

async function cliquer(element: HTMLElement, attendreMessage = false) {
  const avant = pushCourant.mock.calls.length
  await act(async () => {
    fireEvent.click(element)
  })
  if (attendreMessage) await waitFor(() => expect(pushCourant.mock.calls.length).toBeGreaterThan(avant), { timeout: 5000 })
  await patienter()
}

/** Colle le texte, analyse, puis importe : attend le message de l'import et la liste relue. */
async function collerEtImporter(texte: string) {
  fireEvent.change(dansImport().getByLabelText('Relevé bancaire'), { target: { value: texte } })
  fireEvent.click(dansImport().getByRole('button', { name: /Analyser/ }))
  await cliquer(dansImport().getByRole('button', { name: /^Importer \d+ ligne/ }), true)
}

/** Choisit un fichier, analyse, puis importe. */
async function choisirEtImporter(texte: string, nom: string) {
  await act(async () => {
    fireEvent.change(dansImport().getByLabelText('Fichier de relevé'), { target: { files: [new File([texte], nom, { type: 'text/csv' })] } })
  })
  await waitFor(() => expect((dansImport().getByLabelText('Relevé bancaire') as HTMLTextAreaElement).value).toBe(texte))
  fireEvent.click(dansImport().getByRole('button', { name: /Analyser/ }))
  await cliquer(dansImport().getByRole('button', { name: /^Importer \d+ ligne/ }), true)
}

describe('un import CSV fait depuis l’écran laisse une trace dans « Relevés importés »', () => {
  it('fichier choisi : une ligne de la liste (compte, période des lignes, « CSV » et le nom du fichier, lignes, pas de solde, jour, bouton)', async () => {
    await rendre()
    await choisirEtImporter(CSV_MAI, 'releve-mai.csv')
    expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Relevé importé' })
    await waitFor(() => expect(dansImport().getByRole('heading', { level: 4, name: 'Relevés importés (1)' })).toBeInTheDocument())
    // Texte exact, espace insécable avant « : » compris (getByText ramène les espaces à des espaces simples).
    const phrase = dansImport().getByText(PHRASE_APRES.replaceAll(' ', ' '))
    expect(phrase.textContent?.replaceAll(/\s+/g, (blanc) => (blanc === ' ' ? blanc : ' '))).toBe(PHRASE_APRES)
    expect(dansImport().queryByText(PHRASE_AVANT.replaceAll(' ', ' '))).toBeNull()
    const [ligne] = lignes()
    expect(textes(ligne)).toEqual([
      'Compte principal · …7849',
      'du 12/05/2026 au 20/05/2026',
      'CSVreleve-mai.csv',
      '2',
      '—',
      '—',
      AUJOURDHUI_FR,
      'Annuler ce relevé',
    ])
    // Le nom du fichier, sous le format, sur sa propre ligne : il peut se couper (nom long, fiche du téléphone).
    const [format, fichier] = Array.from(cellules(ligne)[2].querySelectorAll('span > span')) as HTMLElement[]
    expect([format.textContent, fichier.textContent]).toEqual(['CSV', 'releve-mai.csv'])
    expect(fichier.style.overflowWrap).toBe('anywhere')
    expect(boutonsAnnuler().map((bouton) => bouton.getAttribute('aria-label'))).toEqual([
      'Annuler le relevé du 12/05/2026 au 20/05/2026, Compte principal · …7849',
    ])
    expect(dansImport().queryAllByRole('button', { name: /^Annuler tout l’import / })).toEqual([])
    const [garde] = await listerRelevesImportes('C2')
    expect(garde).toMatchObject({ format: 'csv', nomFichier: 'releve-mai.csv', banqueId })
  })

  it('texte collé ou modifié à la main : « CSV » seul, sans nom de fichier', async () => {
    await rendre()
    await collerEtImporter(CSV_MAI)
    await waitFor(() => expect(lignes()).toHaveLength(1))
    expect(textes(lignes()[0])[2]).toBe('CSV')
    // Fichier choisi, puis texte retouché : le texte n'est plus celui du fichier, son nom n'est pas gardé.
    await act(async () => {
      fireEvent.change(dansImport().getByLabelText('Fichier de relevé'), {
        target: { files: [new File(['Date;Libellé;Montant\n21/05/2026;VIR AUTRE;10,00'], 'autre.csv', { type: 'text/csv' })] },
      })
    })
    await waitFor(() => expect((dansImport().getByLabelText('Relevé bancaire') as HTMLTextAreaElement).value).toContain('VIR AUTRE'))
    await collerEtImporter('Date;Libellé;Montant\n22/05/2026;VIR AUTRE RETOUCHE;10,00')
    await waitFor(() => expect(lignes()).toHaveLength(2))
    expect(lignes().map((ligne) => textes(ligne)[2])).toEqual(['CSV', 'CSV'])
    expect((await listerRelevesImportes('C2')).map((garde) => ('nomFichier' in garde ? garde.nomFichier : 'structuré'))).toEqual([null, null])
  })

  it('import CSV fait avant (lignes sans trace) : rien de nouveau à l’écran, la liste n’apparaît pas', async () => {
    await importerReleveSurCompte('C2', banqueId, [{ date: '2026-05-20', libelle: 'VIR ANCIEN', montant: 10 }])
    await rendre()
    expect(titreLignes()).toBe('Lignes de relevé (1)')
    expect(dansImport().queryByRole('table', { name: 'Relevés importés' })).toBeNull()
  })
})

describe('annulation d’un import CSV : le bouton, la confirmation et les refus d’un relevé', () => {
  it('confirmation d’un relevé (résumé « CSV · 2 lignes ») ; confirmé : « Annulé le … », lignes retirées de « Lignes de relevé »', async () => {
    await rendre()
    await choisirEtImporter(CSV_MAI, 'releve-mai.csv')
    await waitFor(() => expect(boutonsAnnuler()).toHaveLength(1))
    expect(titreLignes()).toBe('Lignes de relevé (2)')
    await cliquer(boutonsAnnuler()[0])
    await screen.findByRole('dialog', { name: 'Annuler le relevé' }, { timeout: 5000 })
    const contenu = fenetre().textContent ?? ''
    expect(contenu).toContain('Relevé du 12/05/2026 au 20/05/2026')
    expect(contenu).toContain(`CSV · 2 lignes · importé le ${AUJOURDHUI_FR}`)
    expect(contenu).toContain(
      'Les 2 lignes de ce relevé sont annulées par des écritures contraires. Elles ne comptent plus dans le solde du compte et ne sont plus affichées. ' +
        'Le relevé reste dans la liste, marqué « Annulé ». Le fichier pourra être importé de nouveau, sur ce compte ou sur un autre. Sans retour depuis cet écran.',
    )
    fireEvent.change(within(fenetre()).getByLabelText(/^Motif/), { target: { value: 'mauvaise_fiche' } })
    await cliquer(within(fenetre()).getByRole('button', { name: 'Annuler le relevé' }), true)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(dernierToast()).toEqual({
      kind: 'success',
      title: 'Relevé annulé',
      desc: 'Relevé du 12/05/2026 au 20/05/2026 : 2 lignes annulées sur « Compte principal · …⁠7849 ». Il reste dans la liste, marqué « Annulé ».',
    })
    await waitFor(() => expect(textes(lignes()[0])[7]).toBe(`Annulé le ${AUJOURDHUI_FR}Importé sur la mauvaise fiche de compte`))
    expect(textes(lignes()[0])[2]).toBe('CSVreleve-mai.csv')
    expect(boutonsAnnuler()).toEqual([])
    expect(titreLignes()).toBe('Lignes de relevé (0)')
  })

  it('encaissement imputé à l’import : « Annulation refusée », avec le refus de #913 tel quel ; la fenêtre ne s’ouvre pas', async () => {
    const lots = new Set(useDonneesStore.getState().lots.filter((lot) => lot.coproprieteId === 'C2').map((lot) => lot.id)),
      personne = useDonneesStore.getState().coproprietaires.find((candidat) => lots.has(candidat.lotId)) as { nom: string }
    await rendre()
    await collerEtImporter(`Date;Libellé;Montant\n20/05/2026;VIR ${personne.nom.toUpperCase()};80,00`)
    expect((dernierToast() as { desc?: string }).desc).toContain('1 encaissement imputé')
    await waitFor(() => expect(boutonsAnnuler()).toHaveLength(1))
    await cliquer(boutonsAnnuler()[0], true)
    expect(dernierToast()).toEqual({ kind: 'warn', title: 'Annulation refusée', desc: REFUS_IMPUTE, duration: 0 })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect((await listerRelevesImportes('C2'))[0].annulation ?? null).toBeNull()
    expect((await ajDb.ecritures.toArray()).filter((ecriture) => ecriture.annulation)).toEqual([])
  })
})

describe('lignes de la liste et textes de la confirmation (fonctions pures)', () => {
  const csv = (nomFichier: string | null) => ({
    ...importCsvGarde({ id: 'I1', coproprieteId: 'C2', banqueId: 'B1', dateImport: '2026-11-20', importId: 'F1', nomFichier }, [
      { date: '2026-10-01' },
      { date: '2026-10-31' },
      { date: '2026-10-15' },
    ]),
    createdAt: '2026-11-20T10:00:00.000Z',
  })
  const fiche = { id: 'B1', libelle: 'Compte principal', iban: 'FR7612345000100001234567849', actif: true } as Parameters<typeof lignesRelevesImportes>[1][number]

  it('format « CSV », nom du fichier à part, pas de solde (« — »), jamais « Annuler tout l’import »', () => {
    const [ligne] = lignesRelevesImportes([csv('octobre.csv')], [fiche])
    expect(ligne).toMatchObject({
      periode: 'du 01/10/2026 au 31/10/2026',
      format: 'CSV',
      fichier: 'octobre.csv',
      lignes: '3',
      ancienSolde: '—',
      nouveauSolde: '—',
      importeLe: '20/11/2026',
      annulation: null,
      importEntier: null,
      nomBouton: 'Annuler le relevé du 01/10/2026 au 31/10/2026, Compte principal · …7849',
    })
    expect(lignesRelevesImportes([csv(null)], [fiche])[0].fichier).toBeNull()
  })

  it('confirmation : les textes d’un relevé, format CSV', () => {
    const [ligne] = lignesRelevesImportes([csv('octobre.csv')], [fiche])
    const constat = { lignes: 3, lignesDansLeSolde: 3, aVentiler: 0, refus: null, arreteEnCours: null, lignesArreteEnCours: 0, repriseEnPartie: false }
    expect(textesAnnulationReleve(ligne, constat)).toMatchObject({
      titre: 'Annuler le relevé',
      objet: 'Relevé du 01/10/2026 au 31/10/2026',
      resume: 'CSV · 3 lignes · importé le 20/11/2026',
    })
  })
})
