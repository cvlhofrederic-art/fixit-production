import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createElement, type ComponentType, type ReactNode } from 'react'
import { expect, vi } from 'vitest'
import type { ModeTenueComptes } from '@/lib/administrateur-judiciaire/domain/comptes-bancaires'
import type { JournalEncaissement } from '@/lib/administrateur-judiciaire/domain/encaissements-pieces'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'

/**
 * Aide des essais de l'écran « Encaissements » en données réelles (encaissements-ecran-reel.test.tsx) : chargement des
 * modules après le choix du mode (lu au chargement, comme appels-de-fonds-ecran-reel), base fictive, rendu, utilitaires.
 * Jour figé au 20/01/2027 (seule la date est simulée : la base locale garde ses minuteries). Données fictives : syndicat
 * « ACAC », lots 1 à 3 (450, 350 et 200 millièmes), comptes c1 à c3, compte bancaire b1 (IBAN d'exemple déjà utilisé par
 * les tests du dépôt), exercices 2026 et 2027, appels du 01/10/2026 (600,00 €) et du 01/01/2027 (1 000,01 € de
 * provisions, 50,00 € de fonds de travaux) écrits : mise en place de encaissements-db.test.ts, recopiée sans le modifier.
 */

export { CLE_STOCKAGE_MODE }
export const AUJOURDHUI = '2027-01-20'
export const IBAN_COURANT = 'FR1420041010050500013M02606'
const IBAN_SOUS_COMPTE = 'DE89370400440532013000'
const SUIVI = { createdAt: '2027-01-02T09:00:00.000Z', updatedAt: '2027-01-02T09:00:00.000Z', createdBy: null, updatedBy: null }
const SAISIE_COPRO = { nom: 'Résidence des Acacias', adresse: '1 rue de l’Exemple, 75000 Paris', nbLots: 3, rg: '26/00001', fondement: 'L. 1965 art. 29-1' }

type Push = (options: { kind?: string; title?: ReactNode; desc?: ReactNode }) => number | undefined

interface Modules {
  EncaissementsModule: ComponentType
  ToastContext: typeof import('@/components/administrateur-judiciaire/ui/toast').ToastContext
  useDonneesStore: typeof import('@/lib/administrateur-judiciaire/db/donnees-store').useDonneesStore
  useSelectionDossier: typeof import('@/lib/administrateur-judiciaire/selection').useSelectionDossier
  ajDb: typeof import('@/lib/administrateur-judiciaire/db/schema').ajDb
  viderBaseLocale: () => Promise<void>
  appelsDb: typeof import('@/lib/administrateur-judiciaire/db/appels-de-fonds')
  encaissementsDb: typeof import('@/lib/administrateur-judiciaire/db/encaissements')
  repos: typeof import('@/lib/administrateur-judiciaire/db/repositories')
  d2: typeof import('@/lib/administrateur-judiciaire/domain/identites-positions')
  segmentComptableSyndicat: typeof import('@/lib/administrateur-judiciaire/domain/journal-traitements').segmentComptableSyndicat
}

let modules: Modules | null = null
/** Modules chargés en mode « Données réelles » (après chargerModules). */
export const m = (): Modules => {
  if (!modules) throw new Error('chargerModules() d’abord')
  return modules
}

/** À appeler dans beforeAll : pose le mode « Données réelles » et le jour, puis recharge les modules. */
export async function chargerModules(): Promise<void> {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2027, 0, 20, 10, 0, 0))
  localStorage.setItem(CLE_STOCKAGE_MODE, 'reel')
  vi.resetModules()
  const [ecran, toast, store, selection, schema, reset, appelsDb, encaissementsDb, repos, d2, journal, mode] = await Promise.all([
    import('@/components/administrateur-judiciaire/modules/finances/EncaissementsModule'),
    import('@/components/administrateur-judiciaire/ui/toast'),
    import('@/lib/administrateur-judiciaire/db/donnees-store'),
    import('@/lib/administrateur-judiciaire/selection'),
    import('@/lib/administrateur-judiciaire/db/schema'),
    import('@/lib/administrateur-judiciaire/db/reset'),
    import('@/lib/administrateur-judiciaire/db/appels-de-fonds'),
    import('@/lib/administrateur-judiciaire/db/encaissements'),
    import('@/lib/administrateur-judiciaire/db/repositories'),
    import('@/lib/administrateur-judiciaire/domain/identites-positions'),
    import('@/lib/administrateur-judiciaire/domain/journal-traitements'),
    import('@/lib/administrateur-judiciaire/mode'),
  ])
  expect(mode.MODE_ACTIF).toBe('reel')
  expect(mode.AUJOURDHUI_ISO).toBe(AUJOURDHUI)
  modules = {
    EncaissementsModule: ecran.EncaissementsModule,
    ToastContext: toast.ToastContext,
    useDonneesStore: store.useDonneesStore,
    useSelectionDossier: selection.useSelectionDossier,
    ajDb: schema.ajDb,
    viderBaseLocale: reset.viderBaseLocale,
    appelsDb,
    encaissementsDb,
    repos,
    d2,
    segmentComptableSyndicat: journal.segmentComptableSyndicat,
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
export const segment = (): string => m().segmentComptableSyndicat(copro().code)
/** Journal que l'écran propose pour le premier paiement du compte b1 (numérotation provisoire, qenc-04 option A). */
export const journalB1 = (): JournalEncaissement => ({ code: 'B1', banqueId: 'b1', compteEncaissement: `${segment()}.51200.00000.0` })

/** `compte` : série du compte qui tient le lot (le sien par défaut ; un autre : ce compte a deux lots, aucun compte n'est créé). */
async function titulaire(n: string, compte = n): Promise<void> {
  const { d2, repos } = m()
  const { id: _i, ...identite } = d2.creerIdentite({ id: `i${n}`, nature: 'physique', civilite: '', nom: `Personne ${n}`, prenom: null, telecoms: [] })
  await repos.repoIdentites.create(identite, { id: `i${n}` })
  if (compte === n) {
    const { id: _c, ...fiche } = d2.creerCompteCoproprietaire({ id: `c${n}`, coproprieteId: copro().id, serie: n, libelle: `Copropriétaire ${n} (fictif)` })
    await repos.repoComptesCoproprietaires.create(fiche, { id: `c${n}` })
  }
  const { id: _p, ...position } = d2.creerPosition({
    id: `p${n}`,
    identiteId: `i${n}`,
    lotId: `L${n}`,
    compteId: `c${compte}`,
    qualite: 'Copropriétaire',
    part: { numerateur: 1, denominateur: 1 },
    statut: 'En place',
    dateEntree: '2020-01-01',
    dateSortie: null,
  })
  await repos.repoPositions.create(position, { id: `p${n}` })
}

/**
 * Base fictive : syndicat choisi en haut de page, mandat au mode de tenue donné (« compte séparé » par défaut), compte
 * courant b1 (et le sous-compte b-sc en mode « compte centralisateur »), exercices 2026 et 2027, lots et comptes, les
 * deux appels écrits (pièces n° 1 et 2). `reprise` : le compte c2 reprend une ancienne fiche avec 120,00 € dus.
 * `lot3AuCompte1` : le lot 3 est tenu par le compte c1, qui a alors deux lots (pas de compte c3).
 */
export async function installerBase({
  mode = 'compte_separe_syndicat',
  reprise = false,
  lot3AuCompte1 = false,
}: { mode?: ModeTenueComptes; reprise?: boolean; lot3AuCompte1?: boolean } = {}): Promise<void> {
  const { viderBaseLocale, useSelectionDossier, useDonneesStore, ajDb, appelsDb } = m()
  await viderBaseLocale()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
  useDonneesStore.setState({ loaded: false, loading: false, erreur: null, coproprietes: [], mandats: [], lots: [], coproprietaires: [] })
  await useDonneesStore.getState().loadAll()
  const creee = await useDonneesStore.getState().createCopropriete(SAISIE_COPRO)
  // Code fictif « ACAC » (segment comptable des numéros de compte), posé en base puis relu par le store.
  await ajDb.coproprietes.update(creee.id, { code: 'ACAC' })
  useDonneesStore.setState({ loaded: false, loading: false })
  await useDonneesStore.getState().loadAll()
  coproCourante = { ...creee, code: 'ACAC' }
  const { id, mandatId } = copro()
  useSelectionDossier.setState({ code: copro().code, coproprietaireId: null })
  await ajDb.mandats.update(mandatId, { modeComptesBancaires: mode })
  await ajDb.banques.add({ id: 'b1', coproprieteId: id, nature: 'courant', libelle: 'Compte courant b1 (fictif)', iban: IBAN_COURANT, actif: true, ...SUIVI })
  if (mode === 'centralisateur_cabinet')
    await ajDb.banques.add({ id: 'b-sc', coproprieteId: id, nature: 'sous_compte_centralisateur', libelle: 'Sous-compte (fictif)', iban: IBAN_SOUS_COMPTE, actif: true, ...SUIVI })
  await ajDb.lots.bulkAdd(
    [
      ['L1', '1', 450],
      ['L2', '2', 350],
      ['L3', '3', 200],
    ].map(([lotId, numero, numerateur]) => ({ id: String(lotId), coproprieteId: id, numero: String(numero), tantiemes: { numerateur: Number(numerateur), denominateur: 1000 }, ...SUIVI })),
  )
  for (const n of ['1', '2']) await titulaire(n)
  await titulaire('3', lot3AuCompte1 ? '1' : '3')
  await appelsDb.ouvrirExercice(id, { ouverture: '2026-01-01', cloture: '2026-12-31' })
  await appelsDb.ouvrirExercice(id, { ouverture: '2027-01-01', cloture: '2027-12-31' })
  const { cle } = await appelsDb.enregistrerNouvelAppel(id, { libelle: 'Provisions T4 2026', nature: 'budget', exigibilite: '2026-10-01', montantCentimes: 60_000, cleId: null })
  await appelsDb.enregistrerNouvelAppel(id, { libelle: 'Provisions T1 2027', nature: 'budget', exigibilite: '2027-01-01', montantCentimes: 100_001, cleId: cle.id })
  await appelsDb.enregistrerNouvelAppel(id, { libelle: 'Fonds de travaux T1 2027', nature: 'fonds_travaux', exigibilite: '2027-01-01', montantCentimes: 5_000, cleId: cle.id })
  await appelsDb.ecrireAppelDeFonds(id, { jusquAu: '2026-10-01', mandatId })
  await appelsDb.ecrireAppelDeFonds(id, { jusquAu: '2027-01-01', mandatId })
  if (reprise) await ajDb.comptesCoproprietaires.update('c2', { reprise: { coproprietaireId: 'f2', soldeDuCentimes: 12_000, statutFiche: 'Impayé', releveLe: '2026-11-01' } })
}

/** Virement écrit par la couche de données, hors de l'écran (journal B1 du compte b1) ; `options` : celles de l'écriture. */
export function ecrireVirement(compteId: string, montantCentimes: number, date: string, id: string, options: { reimputerDansLOrdreDesDates?: boolean } = {}) {
  return m().encaissementsDb.ecrireEncaissements(copro().id, [{ id, compteId, montantCentimes, piece: { mode: 'Virement', numero: `VIR-${id}` } }], {
    date,
    mandatId: copro().mandatId,
    journal: journalB1(),
    aujourdhui: AUJOURDHUI,
    ...options,
  })
}

/** Retire l'exercice 2027 de la base : le 20/01/2027 et les jours voisins sortent des exercices du syndicat. */
export async function retirerLExercice2027(): Promise<void> {
  const { ajDb } = m()
  const exercice = (await ajDb.exercices.toArray()).find((e) => e.ouverture === '2027-01-01')
  if (!exercice) throw new Error('Exercice 2027 introuvable')
  await ajDb.exercices.delete(exercice.id)
}

/**
 * Lot 1 vendu : le compte 4 entre. Le 18/01/2027 (par défaut), après les deux appels : le compte 1 reste redevable, sans
 * écart. Le 15/12/2026, avant l'appel du 01/01/2027 déjà écrit : les comptes 1 et 4 passent en écart.
 */
export async function vendreLeLot1(le = '2027-01-18'): Promise<void> {
  const { ajDb, d2, repos } = m()
  await ajDb.positions.update('p1', { dateSortie: le })
  const { id: _i, ...identite } = d2.creerIdentite({ id: 'i4', nature: 'physique', civilite: '', nom: 'Personne 4', prenom: null, telecoms: [] })
  await repos.repoIdentites.create(identite, { id: 'i4' })
  const { id: _c, ...compte } = d2.creerCompteCoproprietaire({ id: 'c4', coproprieteId: copro().id, serie: '4', libelle: 'Copropriétaire 4 (fictif)' })
  await repos.repoComptesCoproprietaires.create(compte, { id: 'c4' })
  const { id: _p, ...position } = d2.creerPosition({
    id: 'p4',
    identiteId: 'i4',
    lotId: 'L1',
    compteId: 'c4',
    qualite: 'Copropriétaire',
    part: { numerateur: 1, denominateur: 1 },
    statut: 'En place',
    dateEntree: le,
    dateSortie: null,
  })
  await repos.repoPositions.create(position, { id: 'p4' })
  await ajDb.positions.update('p4', { natureMutation: 'onereuse' })
}

/** Ce qu'un affichage, un aperçu ou un refus ne doit pas changer. */
export async function compter(): Promise<Record<string, number>> {
  const { ajDb } = m()
  return {
    pieces: await ajDb.traitements.count(),
    encaissements: await ajDb.encaissements.count(),
    exercices: await ajDb.exercices.count(),
    journal: await ajDb.activityLog.count(),
  }
}

/** Laisse s'écouler un délai réel (fake-indexeddb planifie ses requêtes hors des microtâches). */
export const patienter = () =>
  act(async () => {
    await new Promise((resoudre) => setTimeout(resoudre, 30))
  })

let pushCourant: ReturnType<typeof vi.fn<Push>> | null = null
export const toasts = () => pushCourant?.mock.calls.map(([options]) => options) ?? []
export const dernierToast = () => toasts().at(-1)

/** Rend l'écran sous un fournisseur de messages espion, puis attend la fin de la lecture. */
export async function rendreEcran(): Promise<void> {
  const { ToastContext, EncaissementsModule } = m()
  const push = vi.fn<Push>(() => undefined)
  pushCourant = push
  await act(async () => {
    render(createElement(ToastContext.Provider, { value: { push, dismiss: vi.fn() } }, createElement(EncaissementsModule)))
  })
  await patienter()
  await waitFor(() => expect(screen.queryByText('Chargement…')).toBeNull())
}

export const panneau = (titre: string): HTMLElement => screen.getByRole('heading', { level: 3, name: titre }).closest('.panel') as HTMLElement
/** Fenêtre du dessus (la dernière ouverte). */
export const dialogue = () => within(screen.getAllByRole('dialog').at(-1) as HTMLElement)
export const texteDe = (element: Element | null | undefined): string => element?.textContent ?? ''

/** Clique un bouton (de la fenêtre du dessus s'il y en a une, de l'écran sinon), puis laisse la base répondre. */
export async function cliquerEtAttendre(nom: string | RegExp): Promise<void> {
  const ou = screen.queryAllByRole('dialog').length > 0 ? dialogue() : screen
  const bouton = ou.getByRole('button', { name: nom })
  // Comme un vrai clic : le bouton prend le focus (les fenêtres rendent le focus à l'élément d'où l'on vient).
  bouton.focus()
  await act(async () => {
    fireEvent.click(bouton)
  })
  await patienter()
}

/** Saisit une valeur dans un champ de la fenêtre du dessus, par son libellé. */
export function saisir(libelle: string | RegExp, valeur: string): void {
  fireEvent.change(dialogue().getByLabelText(libelle), { target: { value: valeur } })
}
