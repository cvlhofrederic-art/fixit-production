import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ComponentType, ReactNode } from 'react'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Décision du 30/11/2026 (questions produit, F109) à l'écran « Appels de fonds » EN MODE DONNÉES RÉELLES : l'aperçu de
 * l'écriture montre une ligne de débit 450 par compte et par échéance (aucune autre mise en page) ; « Écrire l'appel »
 * enregistre ces lignes avec leur origine ; une pièce déjà enregistrée avec un seul débit par compte reste lue par l'écran
 * et par la lecture des postes. Même montage que appels-de-fonds-ecran-reel.test.tsx (mode lu au chargement des modules,
 * jour figé au 01/12/2026). Données fictives.
 */

const CLE_STOCKAGE_MODE = 'vitfix.aj.mode'

type Push = (options: { kind?: string; title?: ReactNode; desc?: ReactNode }) => number | undefined

let AppelsDeFondsModule: ComponentType
let ToastContext: typeof import('@/components/administrateur-judiciaire/ui/toast').ToastContext
let useDonneesStore: typeof import('@/lib/administrateur-judiciaire/db/donnees-store').useDonneesStore
let useSelectionDossier: typeof import('@/lib/administrateur-judiciaire/selection').useSelectionDossier
let ajDb: typeof import('@/lib/administrateur-judiciaire/db/schema').ajDb
let viderBaseLocale: () => Promise<void>
let appelsDb: typeof import('@/lib/administrateur-judiciaire/db/appels-de-fonds')
let encaissementsDb: typeof import('@/lib/administrateur-judiciaire/db/encaissements')
let repos: typeof import('@/lib/administrateur-judiciaire/db/repositories')
let d2: typeof import('@/lib/administrateur-judiciaire/domain/identites-positions')
let segmentComptableSyndicat: typeof import('@/lib/administrateur-judiciaire/domain/journal-traitements').segmentComptableSyndicat

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 1, 10, 0, 0))
  localStorage.setItem(CLE_STOCKAGE_MODE, 'reel')
  vi.resetModules()
  ;({ AppelsDeFondsModule } = await import('@/components/administrateur-judiciaire/modules/finances/AppelsDeFondsModule'))
  ;({ ToastContext } = await import('@/components/administrateur-judiciaire/ui/toast'))
  ;({ useDonneesStore } = await import('@/lib/administrateur-judiciaire/db/donnees-store'))
  ;({ useSelectionDossier } = await import('@/lib/administrateur-judiciaire/selection'))
  ;({ ajDb } = await import('@/lib/administrateur-judiciaire/db/schema'))
  ;({ viderBaseLocale } = await import('@/lib/administrateur-judiciaire/db/reset'))
  appelsDb = await import('@/lib/administrateur-judiciaire/db/appels-de-fonds')
  encaissementsDb = await import('@/lib/administrateur-judiciaire/db/encaissements')
  repos = await import('@/lib/administrateur-judiciaire/db/repositories')
  d2 = await import('@/lib/administrateur-judiciaire/domain/identites-positions')
  ;({ segmentComptableSyndicat } = await import('@/lib/administrateur-judiciaire/domain/journal-traitements'))
  const { MODE_ACTIF } = await import('@/lib/administrateur-judiciaire/mode')
  expect(MODE_ACTIF).toBe('reel')
  // Chargement de tout le module après resetModules : plus de 10 s sur un poste chargé, cache de transformation froid.
}, 60_000)

afterAll(() => {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  vi.useRealTimers()
})

const SAISIE_COPRO = { nom: 'Parc Bois Fictif', adresse: '1 rue de l’Exemple, 75000 Paris', nbLots: 3, rg: '26/00001', fondement: 'L. 1965 art. 29-1' }
let copro: Awaited<ReturnType<ReturnType<typeof useDonneesStore.getState>['createCopropriete']>>
let segment: string

beforeEach(async () => {
  await viderBaseLocale()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
  useDonneesStore.setState({ loaded: false, loading: false, erreur: null, coproprietes: [], mandats: [], lots: [], coproprietaires: [] })
  await useDonneesStore.getState().loadAll()
  copro = await useDonneesStore.getState().createCopropriete(SAISIE_COPRO)
  useSelectionDossier.setState({ code: copro.code, coproprietaireId: null })
  segment = segmentComptableSyndicat(copro.code)
  const suivi = { createdAt: '2026-12-01T09:00:00.000Z', updatedAt: '2026-12-01T09:00:00.000Z', createdBy: null, updatedBy: null }
  await ajDb.lots.bulkAdd(
    [
      ['L1', '1', 450],
      ['L2', '2', 350],
      ['L3', '3', 200],
    ].map(([id, numero, numerateur]) => ({ id: String(id), coproprieteId: copro.id, numero: String(numero), tantiemes: { numerateur: Number(numerateur), denominateur: 1000 }, ...suivi })),
  )
  for (const n of ['1', '2', '3']) {
    const { id: _i, ...identite } = d2.creerIdentite({ id: `i${n}`, nature: 'physique', civilite: '', nom: `Personne ${n}`, prenom: null, telecoms: [] })
    await repos.repoIdentites.create(identite, { id: `i${n}` })
    const { id: _c, ...compte } = d2.creerCompteCoproprietaire({ id: `c${n}`, coproprieteId: copro.id, serie: n, libelle: `Copropriétaire ${n} (fictif)` })
    await repos.repoComptesCoproprietaires.create(compte, { id: `c${n}` })
    const { id: _p, ...position } = d2.creerPosition({
      id: `p${n}`,
      identiteId: `i${n}`,
      lotId: `L${n}`,
      compteId: `c${n}`,
      qualite: 'Copropriétaire',
      part: { numerateur: 1, denominateur: 1 },
      statut: 'En place',
      dateEntree: '2020-01-01',
      dateSortie: null,
    })
    await repos.repoPositions.create(position, { id: `p${n}` })
  }
  await appelsDb.ouvrirExercice(copro.id, { ouverture: '2027-01-01', cloture: '2027-12-31' })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const BUDGET = { libelle: 'Provisions T1 2027', nature: 'budget' as const, exigibilite: '2027-01-01', montantCentimes: 100_001, cleId: null }
const FONDS = { libelle: 'Fonds de travaux T1 2027', nature: 'fonds_travaux' as const, exigibilite: '2027-01-01', montantCentimes: 3_000 }
const TRAVAUX = { libelle: 'Toiture — appel n° 1', nature: 'travaux' as const, exigibilite: '2027-01-01', montantCentimes: 20_000 }

/** Trois échéances « Prévu » au 01/01/2027, sur la clé générale (créée avec la première). */
async function troisEcheances() {
  const { cle } = await appelsDb.enregistrerNouvelAppel(copro.id, BUDGET)
  await appelsDb.enregistrerNouvelAppel(copro.id, { ...FONDS, cleId: cle.id })
  await appelsDb.enregistrerNouvelAppel(copro.id, { ...TRAVAUX, cleId: cle.id })
  return cle
}

/** Laisse s'écouler un délai réel (fake-indexeddb planifie ses requêtes hors des microtâches). */
const patienter = () =>
  act(async () => {
    await new Promise((resoudre) => setTimeout(resoudre, 30))
  })

let pushCourant: ReturnType<typeof vi.fn<Push>> | null = null

async function rendre() {
  const push = vi.fn<Push>(() => undefined)
  pushCourant = push
  await act(async () => {
    render(
      <ToastContext.Provider value={{ push, dismiss: vi.fn() }}>
        <AppelsDeFondsModule />
      </ToastContext.Provider>,
    )
  })
  await patienter()
  await waitFor(() => expect(screen.queryByText('Chargement…')).toBeNull())
}

const panneau = (titre: string): HTMLElement => screen.getByRole('heading', { level: 3, name: titre }).closest('.panel') as HTMLElement
const avis = () => within(panneau('Avis d’appel par copropriétaire'))
const texteDe = (element: Element) => (element.textContent ?? '').replaceAll(/[  ]/g, ' ')
/** Lignes de l'aperçu de l'écriture : « compte · D ou C montant », dans l'ordre de l'écran. */
const lignesEcriture = (): string[] => {
  const bloc = avis().getByRole('heading', { level: 4, name: 'Écriture « Appel de fonds »' }).parentElement as HTMLElement
  return Array.from(bloc.querySelectorAll(':scope > div.mono')).map((ligne) => Array.from(ligne.children).map(texteDe).join(' · '))
}
const erreursDeCle = (espion: { mock: { calls: unknown[][] } }) => espion.mock.calls.filter((appel) => /same key/i.test(String(appel[0])))

describe('F109 à l’écran — aperçu de l’écriture « Appel de fonds »', () => {
  it('une échéance : une ligne par compte, comme avant', async () => {
    await appelsDb.enregistrerNouvelAppel(copro.id, BUDGET)
    await rendre()
    expect(lignesEcriture()).toEqual([
      `${segment}.45000.00001.0 · D 450,01 €`,
      `${segment}.45000.00002.0 · D 350,00 €`,
      `${segment}.45000.00003.0 · D 200,00 €`,
      `${segment}.70100.00000.0 · C 1 000,01 €`,
    ])
  })

  it('plusieurs échéances sur plusieurs comptes : une ligne de débit par compte et par échéance, sans clé de rendu en double', async () => {
    const erreurs = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await troisEcheances()
    await rendre()
    expect(lignesEcriture()).toEqual([
      `${segment}.45000.00001.0 · D 450,01 €`,
      `${segment}.45000.00001.0 · D 13,50 €`,
      `${segment}.45000.00001.0 · D 90,00 €`,
      `${segment}.45000.00002.0 · D 350,00 €`,
      `${segment}.45000.00002.0 · D 10,50 €`,
      `${segment}.45000.00002.0 · D 70,00 €`,
      `${segment}.45000.00003.0 · D 200,00 €`,
      `${segment}.45000.00003.0 · D 6,00 €`,
      `${segment}.45000.00003.0 · D 40,00 €`,
      `${segment}.70100.00000.0 · C 1 000,01 €`,
      `${segment}.10500.00000.0 · C 30,00 €`,
      `${segment}.10200.00000.0 · C 200,00 €`,
    ])
    expect(texteDe(panneau('Avis d’appel par copropriétaire'))).toMatch(/Débit = crédit : 1 230,01 €/)
    expect(erreursDeCle(erreurs)).toEqual([])
  })

  it('« Écrire l’appel » enregistre une ligne par compte et par échéance, chaque débit avec son origine', async () => {
    await troisEcheances()
    await rendre()
    fireEvent.click(avis().getByRole('button', { name: 'Écrire l’appel' }))
    const toasts = pushCourant?.mock.calls.length ?? 0
    await act(async () => {
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Écrire l’appel' }))
    })
    await waitFor(() => expect(pushCourant?.mock.calls.length ?? 0).toBeGreaterThan(toasts))
    await patienter()
    expect(pushCourant?.mock.calls.at(-1)?.[0]).toMatchObject({ kind: 'success', title: 'Appel écrit' })
    const [piece] = await ajDb.traitements.toArray()
    expect(piece.nbLignes).toBe(12)
    const echeances = await ajDb.echeancesAppel.toArray()
    const typeDe = new Map(echeances.map((e) => [e.id, e.nature]))
    const debits = piece.traitement.mouvements.filter((m) => m.sens === 'debit')
    expect(debits).toHaveLength(9)
    for (const m of debits) {
      expect(m.origine?.type).toBe('appel')
      if (m.origine?.type !== 'appel') continue
      expect(typeDe.has(m.origine.appelId)).toBe(true)
      expect(m.origine.typeAppel).toBe({ budget: 'Budget', fonds_travaux: 'Fonds travaux', travaux: 'Travaux' }[typeDe.get(m.origine.appelId) as 'budget'])
    }
    expect(piece.traitement.mouvements.filter((m) => m.sens === 'credit').every((m) => m.origine === undefined)).toBe(true)
    expect(echeances.map((e) => e.statut)).toEqual(['Appelé', 'Appelé', 'Appelé'])
    // Lecture des postes sur la pièce nouvelle : aucun écart, un poste par échéance et par lot.
    const etat = await encaissementsDb.lireEtatDesComptes(copro.id)
    expect(etat.ecarts).toEqual([])
    expect(etat.postes).toHaveLength(9)
  })
})

describe('F109 — une pièce d’appel déjà enregistrée avec un seul débit par compte reste lue', () => {
  it('l’échéancier affiche la pièce, la lecture des postes ne signale aucun écart, l’appel suivant se prépare', async () => {
    const erreurs = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const cle = await troisEcheances()
    await appelsDb.ecrireAppelDeFonds(copro.id, { jusquAu: '2027-01-01', mandatId: copro.mandatId as string })
    // Pièce ramenée à la forme d'avant la décision : un débit par compte, toutes échéances confondues, sans origine.
    const [piece] = await ajDb.traitements.toArray()
    const parCompte = new Map<string, number>()
    for (const m of piece.traitement.mouvements) if (m.sens === 'debit') parCompte.set(m.compte, (parCompte.get(m.compte) ?? 0) + m.montantCentimes)
    const anciens = [
      ...[...parCompte].map(([compte, montantCentimes]) => ({ compte, sens: 'debit' as const, montantCentimes, traitementId: piece.id })),
      ...piece.traitement.mouvements.filter((m) => m.sens === 'credit'),
    ]
    await ajDb.traitements.put({ ...piece, nbLignes: anciens.length, traitement: { ...piece.traitement, mouvements: anciens } })
    expect((await ajDb.traitements.get(piece.id))?.traitement.mouvements.map((m) => m.origine)).toEqual([undefined, undefined, undefined, undefined, undefined, undefined])
    await appelsDb.enregistrerNouvelAppel(copro.id, { libelle: 'Provisions T2 2027', nature: 'budget', exigibilite: '2027-04-01', montantCentimes: 60_000, cleId: cle.id })

    const etat = await encaissementsDb.lireEtatDesComptes(copro.id)
    expect(etat.ecarts).toEqual([])
    expect(etat.postes).toHaveLength(9)
    expect(etat.soldes.map((s) => s.soldeCentimes)).toEqual([55_351, 43_050, 24_600])

    await rendre()
    expect(screen.queryByText(/Données illisibles/)).toBeNull()
    const lignes = within(panneau('Échéancier des appels')).getAllByRole('row').slice(1).map(texteDe)
    expect(lignes.filter((l) => l.includes('Appelé') && l.includes('n° 1'))).toHaveLength(3)
    expect(lignes.filter((l) => l.includes('Prévu'))).toHaveLength(1)
    // L'appel suivant (une seule échéance) : une ligne par compte.
    expect(lignesEcriture()).toEqual([
      `${segment}.45000.00001.0 · D 270,00 €`,
      `${segment}.45000.00002.0 · D 210,00 €`,
      `${segment}.45000.00003.0 · D 120,00 €`,
      `${segment}.70100.00000.0 · C 600,00 €`,
    ])
    expect(erreursDeCle(erreurs)).toEqual([])
  })
})
