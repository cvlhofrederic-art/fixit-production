import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ComponentType, ReactNode } from 'react'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Décision du 30/11/2026 (questions produit, F109) à l'écran « Appels de fonds » EN MODE DONNÉES RÉELLES : « Écrire
 * l'appel » enregistre une ligne de débit 450 par compte et par échéance, avec son origine ; une pièce déjà enregistrée
 * avec un seul débit par compte reste lue par l'écran et par la lecture des postes. Décision du 02/12/2026 (points 1 et 2
 * de la page de validation de la PR) : l'aperçu regroupe ces lignes par compte (total, puis une ligne par échéance) et se
 * replie au-delà de trois comptes ; l'écriture enregistrée ne change pas. Même montage que appels-de-fonds-ecran-reel.test.tsx (mode lu au chargement des modules,
 * jour figé au 01/12/2026). Données fictives.
 */

const CLE_STOCKAGE_MODE = 'vitfix.aj.mode.v2'

type Push = (options: { kind?: string; title?: ReactNode; desc?: ReactNode }) => number | undefined

/** Modules rechargés après la pose du mode « réel » : le mode est lu au chargement. */
async function chargerModules() {
  vi.resetModules()
  const [ecran, toast, donnees, selection, schema, reset, appels, encaissements, depots, d2, journal, mode] = await Promise.all([
    import('@/components/administrateur-judiciaire/modules/finances/AppelsDeFondsModule'),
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
  return {
    AppelsDeFondsModule: ecran.AppelsDeFondsModule as ComponentType,
    ToastContext: toast.ToastContext,
    useDonneesStore: donnees.useDonneesStore,
    useSelectionDossier: selection.useSelectionDossier,
    ajDb: schema.ajDb,
    viderBaseLocale: reset.viderBaseLocale as () => Promise<void>,
    appelsDb: appels,
    encaissementsDb: encaissements,
    repos: depots,
    d2,
    segmentComptableSyndicat: journal.segmentComptableSyndicat,
  }
}

let { AppelsDeFondsModule, ToastContext, useDonneesStore, useSelectionDossier, ajDb, viderBaseLocale, appelsDb, encaissementsDb, repos, d2, segmentComptableSyndicat } =
  {} as Awaited<ReturnType<typeof chargerModules>>

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 1, 10, 0, 0))
  localStorage.setItem(CLE_STOCKAGE_MODE, 'reel')
  // Chargement de tout le module après resetModules : plus de 10 s sur un poste chargé, cache de transformation froid.
  ;({ AppelsDeFondsModule, ToastContext, useDonneesStore, useSelectionDossier, ajDb, viderBaseLocale, appelsDb, encaissementsDb, repos, d2, segmentComptableSyndicat } = await chargerModules())
}, 60_000)

afterAll(() => {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  vi.useRealTimers()
})

const SAISIE_COPRO = { nom: 'Parc Bois Fictif', adresse: '1 rue de l’Exemple, 75000 Paris', rg: '26/00001', fondement: 'L. 1965 art. 29-1' }
/** Tantièmes des lots, un compte par lot : lots 1, 2, 3… */
const TROIS_LOTS = [450, 350, 200]
const QUATRE_LOTS = [450, 350, 100, 100]
const DOUZE_LOTS = [120, 110, 100, 95, 90, 85, 80, 75, 70, 65, 60, 50]
const DATE_SUIVI = '2026-12-01T09:00:00.000Z'
let copro: Awaited<ReturnType<ReturnType<typeof useDonneesStore.getState>['createCopropriete']>>
let segment: string

/** Remet à zéro la base locale, le magasin de données et la sélection, puis crée la copropriété fictive. */
async function reinitialiserDossier(nbLots: number) {
  await viderBaseLocale()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
  useDonneesStore.setState({ loaded: false, loading: false, erreur: null, coproprietes: [], mandats: [], lots: [], coproprietaires: [] })
  await useDonneesStore.getState().loadAll()
  copro = await useDonneesStore.getState().createCopropriete({ ...SAISIE_COPRO, nbLots })
  useSelectionDossier.setState({ code: copro.code, coproprietaireId: null })
  segment = segmentComptableSyndicat(copro.code)
}

/** Sans l'identifiant : le dépôt le reçoit à part, en second argument. */
const sansId = <T extends { id: string }>({ id: _id, ...reste }: T) => reste

/** Copropriété fictive : un lot, une personne, un compte et une position par tantième ; exercice 2027 ouvert. */
async function preparerDossier(tantiemes: readonly number[]) {
  await reinitialiserDossier(tantiemes.length)
  const lots = tantiemes.map((numerateur, i) => ({ numero: String(i + 1), numerateur }))
  const suivi = { createdAt: DATE_SUIVI, updatedAt: DATE_SUIVI, createdBy: null, updatedBy: null }
  await ajDb.lots.bulkAdd(
    lots.map(({ numero, numerateur }) => ({
      id: `L${numero}`,
      coproprieteId: copro.id,
      numero,
      tantiemes: { numerateur, denominateur: 1000 },
      ...suivi,
    })),
  )
  for (const { numero: n } of lots) {
    const identite = d2.creerIdentite({ id: `i${n}`, nature: 'physique', civilite: '', nom: `Personne ${n}`, prenom: null, telecoms: [] })
    await repos.repoIdentites.create(sansId(identite), { id: identite.id })
    const compte = d2.creerCompteCoproprietaire({ id: `c${n}`, coproprieteId: copro.id, serie: n, libelle: `Copropriétaire ${n} (fictif)` })
    await repos.repoComptesCoproprietaires.create(sansId(compte), { id: compte.id })
    const position = d2.creerPosition({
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
    await repos.repoPositions.create(sansId(position), { id: position.id })
  }
  await appelsDb.ouvrirExercice(copro.id, { ouverture: '2027-01-01', cloture: '2027-12-31' })
}

beforeEach(() => preparerDossier(TROIS_LOTS))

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
  pushCourant = vi.fn<Push>(() => undefined)
  const fournisseur = { push: pushCourant, dismiss: vi.fn() }
  await act(async () => {
    render(
      <ToastContext.Provider value={fournisseur}>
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
const blocEcriture = () => avis().getByRole('heading', { level: 4, name: 'Écriture « Appel de fonds »' }).parentElement as HTMLElement
/** Lignes de l'aperçu : « compte · D ou C montant », « – échéance · D montant » sous son compte, dans l'ordre de l'écran. */
const texteLigne = (ligne: Element): string => {
  const detail = ligne.closest('ul')?.parentElement?.closest('li') ? '– ' : ''
  return detail + Array.from(ligne.children).map(texteDe).join(' · ')
}
const lignesEcriture = (): string[] => Array.from(blocEcriture().querySelectorAll('li > div.mono')).map(texteLigne)
/** Lignes de l'aperçu au-dessus et au-dessous d'un élément du bloc (le bouton de la liste), dans l'ordre de l'écran. */
const lignesAutourDe = (element: Element) => {
  const lignes = Array.from(blocEcriture().querySelectorAll('li > div.mono'))
  const apres = (ligne: Element) => (element.compareDocumentPosition(ligne) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
  return { dessus: lignes.filter((l) => !apres(l)).map(texteLigne), dessous: lignes.filter(apres).map(texteLigne) }
}
const boutonListe = (nom: string) => within(blocEcriture()).queryByRole('button', { name: nom })
const boutonEcrire = () => within(blocEcriture()).getByRole('button', { name: 'Écrire l’appel' }) as HTMLButtonElement
/** Confirme l'appel et rend la pièce enregistrée, avec ses lignes : compte, sens, centimes, échéance d'origine. */
async function ecrireLAppel() {
  fireEvent.click(boutonEcrire())
  const toasts = pushCourant?.mock.calls.length ?? 0
  await act(async () => {
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Écrire l’appel' }))
  })
  await waitFor(() => expect(pushCourant?.mock.calls.length ?? 0).toBeGreaterThan(toasts))
  await patienter()
  expect(pushCourant?.mock.calls.at(-1)?.[0]).toMatchObject({ kind: 'success', title: 'Appel écrit' })
  const [piece] = await ajDb.traitements.toArray()
  const echeances = await ajDb.echeancesAppel.toArray()
  const libelleDe = (id: string) => echeances.find((e) => e.id === id)?.libelle
  const lignes = piece.traitement.mouvements.map((m) => [
    m.compte.slice(segment.length + 1),
    m.sens,
    m.montantCentimes,
    m.origine?.type === 'appel' ? libelleDe(m.origine.appelId) : null,
  ])
  return { piece, echeances, lignes }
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

  it('plusieurs échéances : le total du compte, puis une ligne par échéance ; contreparties et total inchangés, sans clé de rendu en double', async () => {
    const erreurs = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await troisEcheances()
    await rendre()
    expect(lignesEcriture()).toEqual([
      `${segment}.45000.00001.0 · D 553,51 €`,
      '– Provisions T1 2027 · D 450,01 €',
      '– Fonds de travaux T1 2027 · D 13,50 €',
      '– Toiture — appel n° 1 · D 90,00 €',
      `${segment}.45000.00002.0 · D 430,50 €`,
      '– Provisions T1 2027 · D 350,00 €',
      '– Fonds de travaux T1 2027 · D 10,50 €',
      '– Toiture — appel n° 1 · D 70,00 €',
      `${segment}.45000.00003.0 · D 246,00 €`,
      '– Provisions T1 2027 · D 200,00 €',
      '– Fonds de travaux T1 2027 · D 6,00 €',
      '– Toiture — appel n° 1 · D 40,00 €',
      `${segment}.70100.00000.0 · C 1 000,01 €`,
      `${segment}.10500.00000.0 · C 30,00 €`,
      `${segment}.10200.00000.0 · C 200,00 €`,
    ])
    expect(texteDe(blocEcriture())).toMatch(/Débit = crédit : 1 230,01 €/)
    expect(erreursDeCle(erreurs)).toEqual([])
  })

  it('le total du compte est en gras ; une longue échéance passe à la ligne, le montant jamais (lisible à 375 px)', async () => {
    const { cle } = await appelsDb.enregistrerNouvelAppel(copro.id, BUDGET)
    const long = 'Ravalement des façades sur cour et sur rue, remplacement des descentes — appel n° 1 (30 %)'
    await appelsDb.enregistrerNouvelAppel(copro.id, { ...TRAVAUX, libelle: long, cleId: cle.id })
    await rendre()
    const [total, , detail] = Array.from(blocEcriture().querySelectorAll<HTMLElement>('li > div.mono'))
    expect(total.style.fontWeight).toBe('700')
    expect(detail.style.fontWeight).toBe('')
    const [libelle, montant] = Array.from(detail.children) as HTMLElement[]
    expect(libelle.textContent).toBe(long)
    expect(libelle.style.overflowWrap).toBe('anywhere')
    expect(montant.style.whiteSpace).toBe('nowrap')
  })

  it('« Écrire l’appel » enregistre une ligne par compte et par échéance, chaque débit avec son origine', async () => {
    await troisEcheances()
    await rendre()
    const { piece, echeances, lignes } = await ecrireLAppel()
    // Les douze lignes d'avant le regroupement, dans le même ordre : seul l'aperçu change (décision du 02/12/2026).
    expect(lignes).toEqual([
      ['45000.00001.0', 'debit', 45_001, 'Provisions T1 2027'],
      ['45000.00001.0', 'debit', 1_350, 'Fonds de travaux T1 2027'],
      ['45000.00001.0', 'debit', 9_000, 'Toiture — appel n° 1'],
      ['45000.00002.0', 'debit', 35_000, 'Provisions T1 2027'],
      ['45000.00002.0', 'debit', 1_050, 'Fonds de travaux T1 2027'],
      ['45000.00002.0', 'debit', 7_000, 'Toiture — appel n° 1'],
      ['45000.00003.0', 'debit', 20_000, 'Provisions T1 2027'],
      ['45000.00003.0', 'debit', 600, 'Fonds de travaux T1 2027'],
      ['45000.00003.0', 'debit', 4_000, 'Toiture — appel n° 1'],
      ['70100.00000.0', 'credit', 100_001, null],
      ['10500.00000.0', 'credit', 3_000, null],
      ['10200.00000.0', 'credit', 20_000, null],
    ])
    expect(piece.nbLignes).toBe(12)
    const natureDe = new Map(echeances.map((e) => [e.id, e.nature]))
    const types = piece.traitement.mouvements.flatMap((m) => (m.origine?.type === 'appel' ? [[natureDe.get(m.origine.appelId), m.origine.typeAppel]] : []))
    const attendus = [
      ['budget', 'Budget'],
      ['fonds_travaux', 'Fonds travaux'],
      ['travaux', 'Travaux'],
    ]
    expect(types).toEqual([...attendus, ...attendus, ...attendus])
    expect(echeances.map((e) => e.statut)).toEqual(['Appelé', 'Appelé', 'Appelé'])
    // Lecture des postes sur la pièce nouvelle : aucun écart, un poste par échéance et par lot.
    const etat = await encaissementsDb.lireEtatDesComptes(copro.id)
    expect(etat.ecarts).toEqual([])
    expect(etat.postes).toHaveLength(9)
  })
})

describe('Décision du 02/12/2026 — liste repliée au-delà de trois comptes', () => {
  const premiersComptes = () => [
    `${segment}.45000.00001.0 · D 147,61 €`,
    '– Provisions T1 2027 · D 120,01 €',
    '– Fonds de travaux T1 2027 · D 3,60 €',
    '– Toiture — appel n° 1 · D 24,00 €',
    `${segment}.45000.00002.0 · D 135,30 €`,
    '– Provisions T1 2027 · D 110,00 €',
    '– Fonds de travaux T1 2027 · D 3,30 €',
    '– Toiture — appel n° 1 · D 22,00 €',
    `${segment}.45000.00003.0 · D 123,00 €`,
    '– Provisions T1 2027 · D 100,00 €',
    '– Fonds de travaux T1 2027 · D 3,00 €',
    '– Toiture — appel n° 1 · D 20,00 €',
  ]
  /** Comptes crédités de l'écriture à douze comptes et trois échéances : budget, fonds de travaux, travaux. */
  const comptesCredites = () => [`${segment}.70100.00000.0 · C 1 000,01 €`, `${segment}.10500.00000.0 · C 30,00 €`, `${segment}.10200.00000.0 · C 200,00 €`]
  /** Le total (date comptable, débit = crédit) vient après toutes les lignes de l'aperçu. */
  const totalApresLesLignes = () => {
    const total = within(blocEcriture()).getByText(/Débit = crédit/)
    expect(lignesAutourDe(total).dessous).toEqual([])
  }
  /** Douze comptes et trois échéances, écran rendu ; rend la clé générale. */
  const rendreDouzeComptes = async () => {
    await preparerDossier(DOUZE_LOTS)
    const cle = await troisEcheances()
    await rendre()
    return cle
  }
  const deplier = () => {
    const bouton = boutonListe('Afficher les 12 comptes') as HTMLButtonElement
    fireEvent.click(bouton)
    return bouton
  }
  /** Le total et « Écrire l'appel » sont affichés, le bouton est actif. */
  const totalEtBoutonVisibles = () => {
    expect(texteDe(blocEcriture())).toMatch(/Débit = crédit : 1 230,01 €/)
    expect(boutonEcrire().disabled).toBe(false)
  }

  it('trois comptes : tout est affiché, sans bouton', async () => {
    await troisEcheances()
    await rendre()
    expect(lignesEcriture()).toHaveLength(15)
    expect(within(blocEcriture()).getAllByRole('button').map(texteDe)).toEqual(['Écrire l’appel'])
  })

  it('quatre comptes, une seule échéance : les trois premiers, « Afficher les 4 comptes », puis le compte crédité', async () => {
    await preparerDossier(QUATRE_LOTS)
    await appelsDb.enregistrerNouvelAppel(copro.id, BUDGET)
    await rendre()
    const bouton = boutonListe('Afficher les 4 comptes') as HTMLButtonElement
    expect(lignesAutourDe(bouton)).toEqual({
      dessus: [`${segment}.45000.00001.0 · D 450,01 €`, `${segment}.45000.00002.0 · D 350,00 €`, `${segment}.45000.00003.0 · D 100,00 €`],
      dessous: [`${segment}.70100.00000.0 · C 1 000,01 €`],
    })
    totalApresLesLignes()
  })

  it('douze comptes : le bouton affiche tout puis replie ; le total et « Écrire l’appel » restent visibles', async () => {
    const erreurs = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await rendreDouzeComptes()
    expect(lignesEcriture()).toEqual([...premiersComptes(), ...comptesCredites()])
    totalEtBoutonVisibles()

    deplier()
    const lignes = lignesEcriture()
    expect(lignes).toHaveLength(51)
    expect(lignes.slice(0, 12)).toEqual(premiersComptes())
    expect(lignes[44]).toBe(`${segment}.45000.00012.0 · D 61,50 €`)
    expect(lignes.slice(48)).toEqual(comptesCredites())
    totalEtBoutonVisibles()

    fireEvent.click(boutonListe('Replier la liste') as HTMLElement)
    expect(lignesEcriture()).toEqual([...premiersComptes(), ...comptesCredites()])
    expect(boutonListe('Afficher les 12 comptes')).not.toBeNull()
    expect(erreursDeCle(erreurs)).toEqual([])
  })

  it('décision du 03/12/2026, point #928 · c2 B : liste repliée, les comptes crédités restent visibles, sous le bouton et avant le total ; liste ouverte, rien ne change', async () => {
    await rendreDouzeComptes()
    const bouton = boutonListe('Afficher les 12 comptes') as HTMLButtonElement
    const replie = { dessus: premiersComptes(), dessous: comptesCredites() }
    expect(lignesAutourDe(bouton)).toEqual(replie)
    totalApresLesLignes()
    // Le bouton ne commande que la liste des comptes débités : les comptes crédités n'en font pas partie.
    const liste = document.getElementById(bouton.getAttribute('aria-controls') ?? '') as HTMLElement
    expect(within(liste).queryByText(`${segment}.70100.00000.0`)).toBeNull()

    deplier()
    // Liste ouverte : les comptes crédités à la fin de la liste, au-dessus de « Replier la liste », chacun une seule fois.
    const ouvert = lignesAutourDe(bouton)
    expect(ouvert.dessous).toEqual([])
    expect(ouvert.dessus).toHaveLength(51)
    expect(ouvert.dessus.slice(48)).toEqual(comptesCredites())
    expect(ouvert.dessus.filter((l) => l.includes(' · C '))).toEqual(comptesCredites())
    totalApresLesLignes()

    fireEvent.click(bouton)
    expect(texteDe(bouton)).toBe('Afficher les 12 comptes')
    expect(lignesAutourDe(bouton)).toEqual(replie)
  })

  it('au clavier : un vrai bouton, relié à la liste, qui dit s’il est ouvert, garde le focus et précède « Écrire l’appel »', async () => {
    await rendreDouzeComptes()
    const bouton = boutonListe('Afficher les 12 comptes') as HTMLButtonElement
    expect([bouton.tagName, bouton.type, bouton.disabled, bouton.tabIndex]).toEqual(['BUTTON', 'button', false, 0])
    expect(bouton.getAttribute('aria-expanded')).toBe('false')
    const liste = document.getElementById(bouton.getAttribute('aria-controls') ?? '') as HTMLElement
    expect(within(liste).getAllByRole('listitem').filter((e) => e.parentElement === liste)).toHaveLength(3)
    bouton.focus()
    deplier()
    expect(document.activeElement).toBe(bouton)
    expect(bouton.getAttribute('aria-expanded')).toBe('true')
    expect(texteDe(bouton)).toBe('Replier la liste')
    expect(Array.from(blocEcriture().querySelectorAll('button'))).toEqual([bouton, boutonEcrire()])
  })

  describe('« Replier la liste » : le bouton reste à l’écran', () => {
    /** Bas du bandeau resté collé en haut de l'écran, qui couvre ce qui passe dessous. */
    const BAS_BANDEAU = 48
    const HAUTEUR_BOUTON = 36
    const defiler = vi.fn()

    /**
     * jsdom ne calcule aucune mise en page : le bouton de la liste est à `hautOuvert` px du haut de l'écran tant qu'elle
     * est ouverte, à `hautReplie` px une fois repliée (la page a raccourci). Hors de l'écran, aucun point n'est trouvé.
     */
    const simulerEcran = (bouton: HTMLElement, hautReplie: number, hautOuvert = 400) => {
      vi.spyOn(bouton, 'getBoundingClientRect').mockImplementation(() => {
        const top = bouton.getAttribute('aria-expanded') === 'true' ? hautOuvert : hautReplie
        return { x: 0, y: top, left: 0, right: 160, top, bottom: top + HAUTEUR_BOUTON, width: 160, height: HAUTEUR_BOUTON, toJSON: () => ({}) }
      })
      const elementAuPoint = (_x: number, y: number): Element | null => {
        if (y < 0 || y > window.innerHeight) return null
        return y < BAS_BANDEAU ? document.body : bouton
      }
      Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: elementAuPoint })
      Object.defineProperty(bouton, 'scrollIntoView', { configurable: true, value: defiler })
    }
    /** Douze comptes, liste ouverte au clavier puis repliée ; rend le bouton. */
    const ouvrirPuisReplier = async (hautReplie: number) => {
      await rendreDouzeComptes()
      const bouton = boutonListe('Afficher les 12 comptes') as HTMLButtonElement
      simulerEcran(bouton, hautReplie)
      bouton.focus()
      deplier()
      expect(defiler).not.toHaveBeenCalled()
      fireEvent.click(bouton)
      expect(texteDe(bouton)).toBe('Afficher les 12 comptes')
      return bouton
    }

    beforeEach(() => defiler.mockReset())

    afterEach(() => {
      Reflect.deleteProperty(document, 'elementFromPoint')
    })

    it.each([
      ['au-dessus de l’écran', -98],
      ['coupé par le haut de l’écran', -10],
      ['sous le bandeau du haut', 8],
      ['à moitié sous le bandeau du haut', BAS_BANDEAU - 10],
      ['coupé par le bas de l’écran', window.innerHeight - 10],
    ])('bouton %s : il est ramené à l’écran, sans animation imposée, et garde le focus', async (_cas, hautReplie) => {
      const bouton = await ouvrirPuisReplier(hautReplie)
      // Ni « smooth » ni autre réglage : le défilement suit celui de la page, sans animation.
      expect(defiler.mock.calls).toEqual([[{ block: 'nearest' }]])
      expect(document.activeElement).toBe(bouton)
    })

    it('à l’ouverture, la page ne bouge pas, même si le bouton descend sous l’écran', async () => {
      await rendreDouzeComptes()
      const bouton = boutonListe('Afficher les 12 comptes') as HTMLButtonElement
      simulerEcran(bouton, 400, window.innerHeight + 500)
      deplier()
      expect(texteDe(bouton)).toBe('Replier la liste')
      expect(defiler).not.toHaveBeenCalled()
    })

    it.each([
      ['juste sous le bandeau du haut', BAS_BANDEAU],
      ['au milieu de l’écran', 300],
      ['tout en bas de l’écran', window.innerHeight - HAUTEUR_BOUTON],
    ])('bouton %s : la page ne bouge pas, le focus reste sur lui', async (_cas, hautReplie) => {
      const bouton = await ouvrirPuisReplier(hautReplie)
      expect(defiler).not.toHaveBeenCalled()
      expect(document.activeElement).toBe(bouton)
    })
  })

  it('un autre appel choisi : la liste est de nouveau repliée', async () => {
    await preparerDossier(DOUZE_LOTS)
    const cle = await troisEcheances()
    await appelsDb.enregistrerNouvelAppel(copro.id, { libelle: 'Provisions T2 2027', nature: 'budget', exigibilite: '2027-04-01', montantCentimes: 60_000, cleId: cle.id })
    await rendre()
    deplier()
    expect(lignesEcriture()).toHaveLength(51)
    fireEvent.change(avis().getByRole('combobox', { name: 'Appel' }), { target: { value: '2027-04-01' } })
    const bouton = boutonListe('Afficher les 12 comptes') as HTMLButtonElement
    expect(bouton.getAttribute('aria-expanded')).toBe('false')
    // Trois comptes : le total et quatre échéances chacun ; sous le bouton, les comptes crédités (#928 · c2 B).
    const { dessus, dessous } = lignesAutourDe(bouton)
    expect(dessus).toHaveLength(15)
    expect(dessous).toEqual([`${segment}.70100.00000.0 · C 1 600,01 €`, `${segment}.10500.00000.0 · C 30,00 €`, `${segment}.10200.00000.0 · C 200,00 €`])
  })

  it('liste repliée : « Écrire l’appel » enregistre quand même toutes les lignes de tous les comptes', async () => {
    await rendreDouzeComptes()
    // Douze lignes des trois premiers comptes, puis les trois comptes crédités (#928 · c2 B).
    expect(lignesEcriture()).toHaveLength(15)
    const { piece, lignes } = await ecrireLAppel()
    expect(piece.nbLignes).toBe(39)
    expect(lignes).toHaveLength(39)
    const debits = lignes.filter(([, sens]) => sens === 'debit')
    expect(new Set(debits.map(([compte]) => compte)).size).toBe(12)
    expect(debits.slice(-3)).toEqual([
      ['45000.00012.0', 'debit', 5_000, 'Provisions T1 2027'],
      ['45000.00012.0', 'debit', 150, 'Fonds de travaux T1 2027'],
      ['45000.00012.0', 'debit', 1_000, 'Toiture — appel n° 1'],
    ])
    expect(debits.reduce((s, [, , centimes]) => s + Number(centimes), 0)).toBe(123_001)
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
