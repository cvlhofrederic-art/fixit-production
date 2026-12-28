import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createElement, type ComponentType, type ReactNode } from 'react'
import { expect, vi } from 'vitest'
// La constante est stable : elle est lue ici, avant le rechargement des modules (décision du 18/12/2026 : jamais la clé du
// stockage écrite en dur dans une aide de test, elle peut être renommée).
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'

/**
 * Aide des essais de l'écran « Lots & copropriétaires » en données réelles (lots-ecran-reel.test.tsx) : chargement des
 * modules après le choix du mode (lu au chargement, comme appels-de-fonds-ecran-reel), base fictive, rendu, utilitaires.
 * Jour figé au 18/12/2026 (seule la date est simulée : la base locale garde ses minuteries). Données fictives : syndicat
 * « ACAC » (« Résidence des Acacias »), lots 1 à 3 (450, 350 et 200 millièmes), personnes 1 à 3.
 */

export { CLE_STOCKAGE_MODE }
export const AUJOURDHUI = '2026-12-18'
const SUIVI = { createdAt: '2026-12-02T09:00:00.000Z', updatedAt: '2026-12-02T09:00:00.000Z', createdBy: null, updatedBy: null }
const SAISIE_COPRO = { nom: 'Résidence des Acacias', adresse: '1 rue de l’Exemple, 75000 Paris', nbLots: 3, rg: '26/00001', fondement: 'L. 1965 art. 29-1' }

type Push = (options: { kind?: string; title?: ReactNode; desc?: ReactNode }) => number | undefined

interface Modules {
  LotsCoproprietairesModule: ComponentType
  ToastContext: typeof import('@/components/administrateur-judiciaire/ui/toast').ToastContext
  useDonneesStore: typeof import('@/lib/administrateur-judiciaire/db/donnees-store').useDonneesStore
  useSelectionDossier: typeof import('@/lib/administrateur-judiciaire/selection').useSelectionDossier
  ajDb: typeof import('@/lib/administrateur-judiciaire/db/schema').ajDb
  viderBaseLocale: () => Promise<void>
  appelsDb: typeof import('@/lib/administrateur-judiciaire/db/appels-de-fonds')
  lotsDb: typeof import('@/lib/administrateur-judiciaire/db/lots')
  repos: typeof import('@/lib/administrateur-judiciaire/db/repositories')
  d2: typeof import('@/lib/administrateur-judiciaire/domain/identites-positions')
  mode: typeof import('@/lib/administrateur-judiciaire/mode')
}

let modules: Modules | null = null
/** Modules chargés dans le mode demandé (après chargerModules). */
export const m = (): Modules => {
  if (!modules) throw new Error('chargerModules() d’abord')
  return modules
}

/** À appeler dans beforeAll : pose le mode (« Données réelles » par défaut) et le jour, puis recharge les modules. */
export async function chargerModules(modeVoulu: 'reel' | 'demo' = 'reel'): Promise<void> {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 18, 10, 0, 0))
  if (modeVoulu === 'reel') localStorage.setItem(CLE_STOCKAGE_MODE, 'reel')
  else localStorage.removeItem(CLE_STOCKAGE_MODE)
  vi.resetModules()
  const [ecran, toast, store, selection, schema, reset, appelsDb, lotsDb, repos, d2, mode] = await Promise.all([
    import('@/components/administrateur-judiciaire/modules/patrimoine/LotsCoproprietairesModule'),
    import('@/components/administrateur-judiciaire/ui/toast'),
    import('@/lib/administrateur-judiciaire/db/donnees-store'),
    import('@/lib/administrateur-judiciaire/selection'),
    import('@/lib/administrateur-judiciaire/db/schema'),
    import('@/lib/administrateur-judiciaire/db/reset'),
    import('@/lib/administrateur-judiciaire/db/appels-de-fonds'),
    import('@/lib/administrateur-judiciaire/db/lots'),
    import('@/lib/administrateur-judiciaire/db/repositories'),
    import('@/lib/administrateur-judiciaire/domain/identites-positions'),
    import('@/lib/administrateur-judiciaire/mode'),
  ])
  expect(mode.MODE_ACTIF).toBe(modeVoulu)
  if (modeVoulu === 'reel') expect(mode.AUJOURDHUI_ISO).toBe(AUJOURDHUI)
  modules = {
    LotsCoproprietairesModule: ecran.LotsCoproprietairesModule,
    ToastContext: toast.ToastContext,
    useDonneesStore: store.useDonneesStore,
    useSelectionDossier: selection.useSelectionDossier,
    ajDb: schema.ajDb,
    viderBaseLocale: reset.viderBaseLocale,
    appelsDb,
    lotsDb,
    repos,
    d2,
    mode,
  }
}

/** À appeler dans afterAll. */
export function dechargerModules(): void {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  vi.useRealTimers()
}

type CoproCreee = Awaited<ReturnType<ReturnType<Modules['useDonneesStore']['getState']>['createCopropriete']>>
let coproCourante: CoproCreee | null = null
/** Syndicat fictif de la base installée. */
export const copro = (): CoproCreee => {
  if (!coproCourante) throw new Error('installerBase() d’abord')
  return coproCourante
}

/** Personne fictive « Personne n » (identité i<n>), sans lot ni compte. */
export async function personne(n: string): Promise<void> {
  const { d2, repos } = m()
  const { id: _i, ...identite } = d2.creerIdentite({ id: `i${n}`, nature: 'physique', civilite: '', nom: `Personne ${n}`, prenom: null, telecoms: [] })
  await repos.repoIdentites.create(identite, { id: `i${n}` })
}

/** La personne n tient le lot n, sur son compte c<n> (série n). */
export async function titulaire(n: string): Promise<void> {
  const { d2, repos } = m()
  await personne(n)
  const { id: _c, ...compte } = d2.creerCompteCoproprietaire({ id: `c${n}`, coproprieteId: copro().id, serie: n, libelle: `Personne ${n}` })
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

/** Lot fictif posé en base (hors de l'écran), puis relu par le store. */
export async function poserLot(id: string, numero: string, numerateur: number, denominateur = 1000): Promise<void> {
  const { ajDb, useDonneesStore } = m()
  await ajDb.lots.add({ id, coproprieteId: copro().id, numero, tantiemes: { numerateur, denominateur }, ...SUIVI })
  useDonneesStore.setState({ loaded: false, loading: false })
  await useDonneesStore.getState().loadAll()
}

/**
 * Base fictive : syndicat « ACAC » choisi en haut de page, 3 lots saisis sur sa fiche. `lots` (vrai par défaut) : lots 1
 * à 3 (450, 350 et 200 millièmes) ; `titulaires` : numéros des lots tenus (tous par défaut).
 */
export async function installerBase({ lots = true, titulaires = ['1', '2', '3'] }: { lots?: boolean; titulaires?: string[] } = {}): Promise<void> {
  const { viderBaseLocale, useSelectionDossier, useDonneesStore, ajDb } = m()
  await viderBaseLocale()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
  useDonneesStore.setState({ loaded: false, loading: false, erreur: null, coproprietes: [], mandats: [], lots: [], coproprietaires: [] })
  await useDonneesStore.getState().loadAll()
  const creee = await useDonneesStore.getState().createCopropriete(SAISIE_COPRO)
  // Code fictif « ACAC », posé en base puis relu par le store.
  await ajDb.coproprietes.update(creee.id, { code: 'ACAC' })
  coproCourante = { ...creee, code: 'ACAC' }
  if (lots)
    await ajDb.lots.bulkAdd(
      [
        ['L1', '1', 450],
        ['L2', '2', 350],
        ['L3', '3', 200],
      ].map(([lotId, numero, numerateur]) => ({ id: String(lotId), coproprieteId: creee.id, numero: String(numero), tantiemes: { numerateur: Number(numerateur), denominateur: 1000 }, ...SUIVI })),
    )
  useDonneesStore.setState({ loaded: false, loading: false })
  await useDonneesStore.getState().loadAll()
  useSelectionDossier.setState({ code: 'ACAC', coproprietaireId: null })
  if (lots) for (const n of titulaires) await titulaire(n)
}

/** « Nouvel appel de fonds » sur la clé générale : crée la clé 001 depuis les lots et une échéance « Prévu ». */
export async function creerCleGenerale() {
  return m().appelsDb.enregistrerNouvelAppel(copro().id, { libelle: 'Provisions T1 2027', nature: 'budget', exigibilite: '2027-01-01', montantCentimes: 100_001, cleId: null })
}

/** Exercice 2027 ouvert, clé 001 créée, appel du 01/01/2027 écrit : la clé 001 est verrouillée. */
export async function ecrireUnAppel(): Promise<void> {
  const { appelsDb } = m()
  await appelsDb.ouvrirExercice(copro().id, { ouverture: '2027-01-01', cloture: '2027-12-31' })
  await creerCleGenerale()
  await appelsDb.ecrireAppelDeFonds(copro().id, { jusquAu: '2027-01-01', mandatId: copro().mandatId })
}

/** Ce qu'un affichage, une fenêtre ouverte ou un refus ne doit pas changer. */
export async function compter(): Promise<Record<string, number>> {
  const { ajDb } = m()
  return {
    lots: await ajDb.lots.count(),
    cles: await ajDb.clesRepartition.count(),
    positions: await ajDb.positions.count(),
    comptes: await ajDb.comptesCoproprietaires.count(),
    journal: await ajDb.activityLog.count(),
  }
}

/**
 * Laisse la base simulée répondre. fake-indexeddb avance d'un cran par setImmediate : on compte des tours (20 suffisent),
 * car un délai seul devient trop court quand la machine est chargée. Le délai réel reste, pour les minuteries de l'écran.
 */
export const patienter = () =>
  act(async () => {
    for (let tour = 0; tour < 200; tour++) await new Promise((resoudre) => setImmediate(resoudre))
    await new Promise((resoudre) => setTimeout(resoudre, 30))
  })

let pushCourant: ReturnType<typeof vi.fn<Push>> | null = null
export const toasts = () => pushCourant?.mock.calls.map(([options]) => options) ?? []
export const dernierToast = () => toasts().at(-1)

/** Rend l'écran sous un fournisseur de messages espion, puis attend la fin de la lecture. */
export async function rendreEcran(): Promise<void> {
  const { ToastContext, LotsCoproprietairesModule } = m()
  const push = vi.fn<Push>(() => undefined)
  pushCourant = push
  await act(async () => {
    render(createElement(ToastContext.Provider, { value: { push, dismiss: vi.fn() } }, createElement(LotsCoproprietairesModule)))
  })
  await patienter()
  await waitFor(() => expect(screen.queryByText('Chargement…')).toBeNull())
}

/** Fenêtre du dessus (la dernière ouverte). */
export const dialogue = () => within(screen.getAllByRole('dialog').at(-1) as HTMLElement)
export const texteDe = (element: Element | null | undefined): string => element?.textContent ?? ''

/** Clique un bouton (de la fenêtre du dessus s'il y en a une, de l'écran sinon), puis laisse la base répondre. */
export async function cliquerEtAttendre(nom: string | RegExp, dans?: HTMLElement): Promise<void> {
  const ou = dans ? within(dans) : screen.queryAllByRole('dialog').length > 0 ? dialogue() : screen
  const bouton = ou.getByRole('button', { name: nom })
  // Comme un vrai clic : le bouton prend le focus (les fenêtres rendent le focus à l'élément d'où l'on vient).
  bouton.focus()
  await act(async () => {
    fireEvent.click(bouton)
  })
  // Deux temps : l'écriture, puis la relecture de l'écran.
  await patienter()
  await patienter()
}

/** Saisit une valeur dans un champ de la fenêtre du dessus, par son libellé. */
export function saisir(libelle: string | RegExp, valeur: string): void {
  fireEvent.change(dialogue().getByLabelText(libelle), { target: { value: valeur } })
}

/** Ouvre un onglet de l'écran. */
export async function ouvrirOnglet(nom: string | RegExp): Promise<void> {
  await act(async () => {
    fireEvent.click(screen.getByRole('tab', { name: nom }))
  })
}

/** Lignes du tableau nommé (sans l'en-tête). */
export const lignesDuTableau = (nom: string): HTMLElement[] => within(screen.getByRole('table', { name: nom })).getAllByRole('row').slice(1)
export const kpi = (libelle: string, partie = '.num'): string => texteDe(screen.getByText(libelle, { selector: '.kpi .lbl' }).closest('.kpi')?.querySelector(partie))
