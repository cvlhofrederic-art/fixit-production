import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ComponentType, ReactNode } from 'react'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES,
  type DonneesFondsTravauxImmeuble,
} from '@/lib/administrateur-judiciaire/domain/immeuble-juridique'

/**
 * Écran « Banque et recouvrement », panneau « Comptes bancaires du mandat », EN MODE DONNÉES RÉELLES : saisie des
 * données de l'immeuble lues par l'obligation du fonds de travaux (décision du 30/11/2026, point 6 de la PR 758) —
 * destination, date de réception des travaux de construction, lots de bureaux. Aucune case « fonds constitué », rien
 * n'est déduit d'un compte. Décisions du 02/12/2026 (réponses du référent métier, #920 · 1 à 5, choix A) : la saisie
 * reste dans le bandeau, toujours affiché ; trois champs de plus (année de construction, lots de logements, lots de
 * commerces) ; textes validés, avec deux retouches. Le mode est lu au chargement des modules : il est posé dans le
 * stockage, puis les modules sont rechargés (comme comptes-bancaires-ecran-reel).
 */

const CLE_STOCKAGE_MODE = 'vitfix.aj.mode'
// IBAN de test publiés (exemples déjà utilisés par les tests D-BANQUE) : clés valides, aucun compte réel.
const IBAN_A = 'FR76 3000 6000 0112 3456 7890 189'
const IBAN_B = 'FR14 2004 1010 0505 0001 3M02 606'

type Push = (options: { kind?: string; title?: ReactNode; desc?: ReactNode }) => number | undefined

let TresorerieModule: ComponentType
let ToastContext: typeof import('@/components/administrateur-judiciaire/ui/toast').ToastContext
let useDonneesStore: typeof import('@/lib/administrateur-judiciaire/db/donnees-store').useDonneesStore
let useSelectionDossier: typeof import('@/lib/administrateur-judiciaire/selection').useSelectionDossier
let ajDb: typeof import('@/lib/administrateur-judiciaire/db/schema').ajDb
let viderBaseLocale: () => Promise<void>
let comptesDb: typeof import('@/lib/administrateur-judiciaire/db/comptes-bancaires')
let immeubleDb: typeof import('@/lib/administrateur-judiciaire/db/immeuble-fonds-travaux')
let repoImmeubles: typeof import('@/lib/administrateur-judiciaire/db/repositories').repoImmeubles
/** Année du jour lu par l'écran (mode réel), fixée au chargement des modules. */
let anneeEnCours: number

beforeAll(async () => {
  localStorage.setItem(CLE_STOCKAGE_MODE, 'reel')
  vi.resetModules()
  ;({ TresorerieModule } = await import('@/components/administrateur-judiciaire/modules/finances/TresorerieModule'))
  ;({ ToastContext } = await import('@/components/administrateur-judiciaire/ui/toast'))
  ;({ useDonneesStore } = await import('@/lib/administrateur-judiciaire/db/donnees-store'))
  ;({ useSelectionDossier } = await import('@/lib/administrateur-judiciaire/selection'))
  ;({ ajDb } = await import('@/lib/administrateur-judiciaire/db/schema'))
  ;({ viderBaseLocale } = await import('@/lib/administrateur-judiciaire/db/reset'))
  comptesDb = await import('@/lib/administrateur-judiciaire/db/comptes-bancaires')
  immeubleDb = await import('@/lib/administrateur-judiciaire/db/immeuble-fonds-travaux')
  ;({ repoImmeubles } = await import('@/lib/administrateur-judiciaire/db/repositories'))
  const { DATE_DU_JOUR_ISO, MODE_ACTIF } = await import('@/lib/administrateur-judiciaire/mode')
  expect(MODE_ACTIF).toBe('reel')
  anneeEnCours = Number(DATE_DU_JOUR_ISO.slice(0, 4))
  // Délai explicite : le rechargement des modules de l'écran dépasse les 10 s par défaut sur un poste chargé.
}, 60_000)

afterAll(() => {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
})

/** Crée une copropriété et son mandat, puis la choisit dans le sélecteur du haut de page. */
async function creerCopro(nom: string) {
  const vue = await useDonneesStore.getState().createCopropriete({
    nom,
    adresse: '1 rue de l’Exemple, 75000 Paris',
    nbLots: 10,
    rg: '26/00001',
    fondement: 'art. 46 — carence',
  })
  useSelectionDossier.setState({ code: vue.code, coproprietaireId: null })
  return vue
}

let copro: Awaited<ReturnType<typeof creerCopro>>

beforeEach(async () => {
  await viderBaseLocale()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
  useDonneesStore.setState({ loaded: false, loading: false, erreur: null, coproprietes: [], mandats: [], journaux: [], ecritures: [] })
  await useDonneesStore.getState().loadAll()
  copro = await creerCopro('Résidence des Acacias')
})

afterEach(() => cleanup())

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
        <TresorerieModule />
      </ToastContext.Provider>,
    )
  })
  await patienter()
  await waitFor(() => expect(screen.queryByText('Chargement…')).toBeNull())
  return { push }
}

function panneau(): HTMLElement {
  const titre = screen.getByRole('heading', { level: 3, name: 'Comptes bancaires du mandat' })
  return titre.closest('.panel') as HTMLElement
}
const dansPanneau = () => within(panneau())
const dialogue = () => within(screen.getByRole('dialog'))
const titresAlertes = () => Array.from(panneau().querySelectorAll('.alert b')).map((b) => b.textContent ?? '')
const bandeau = (titre: string) =>
  Array.from(panneau().querySelectorAll('.alert')).find((alerte) => alerte.querySelector('b')?.textContent === titre) as HTMLElement | undefined
const dernierToast = () => pushCourant?.mock.calls.at(-1)?.[0]

const NON_ETABLIE = 'Obligation du fonds de travaux non établie'
const OBLIGATOIRE = 'Fonds de travaux obligatoire'
const NON_OBLIGATOIRE = 'Fonds de travaux non obligatoire'
const PAS_ENCORE = 'Fonds de travaux pas encore obligatoire'
const COMPTE_A_OUVRIR = 'Fonds de travaux : ouvrir un compte séparé, distinct de la trésorerie courante.'

const LIBELLES = {
  destination: 'Destination de l’immeuble',
  reception: 'Réception des travaux de construction',
  annee: 'Année de construction',
  logements: 'Lots de logements',
  bureaux: 'Lots de bureaux',
  commerces: 'Lots de commerces',
} as const
type Champ = keyof typeof LIBELLES

/** Remplit le formulaire ouvert ; un champ non cité garde sa valeur. */
function remplir(champs: Partial<Record<Champ, string>>) {
  const boite = dialogue()
  for (const [champ, value] of Object.entries(champs) as [Champ, string][])
    fireEvent.change(boite.getByLabelText(LIBELLES[champ]), { target: { value } })
}

const donnees = (surcharge: Partial<DonneesFondsTravauxImmeuble> = {}): DonneesFondsTravauxImmeuble => ({
  ...DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES,
  ...surcharge,
})
const enregistrerEnBase = (surcharge: Partial<DonneesFondsTravauxImmeuble>) =>
  immeubleDb.enregistrerDonneesFondsTravauxImmeuble(copro.id, donnees(surcharge))

async function enregistrer() {
  const toasts = pushCourant?.mock.calls.length ?? 0
  await act(async () => {
    fireEvent.click(dialogue().getByRole('button', { name: 'Enregistrer' }))
  })
  await waitFor(() => expect(pushCourant?.mock.calls.length ?? 0).toBeGreaterThan(toasts))
  await patienter()
}

const ouvrirSaisie = () => fireEvent.click(dansPanneau().getByRole('button', { name: 'Renseigner l’immeuble' }))

describe('Fonds de travaux — saisie des données de l’immeuble depuis le panneau des comptes bancaires', () => {
  it('rien de saisi : le bandeau « non établie » propose la saisie, sans champ dans le panneau', async () => {
    await rendre()
    const texte = bandeau(NON_ETABLIE)?.textContent ?? ''
    // Décision du 03/12/2026, point #920 · c4 A, retouche 3 : deux-points et guillemet ouvrant attachés à leur mot.
    expect(texte).toContain(
      "Destination de l'immeuble à renseigner\u00a0: le fonds n'est obligatoire que si l'immeuble est, même en partie, destiné à l'habitation. Le contrôle «\u00a0fonds de travaux à ouvrir\u00a0» n'est donc pas lancé.",
    )
    expect(texte).not.toContain("n'existe pas encore")
    expect(within(bandeau(NON_ETABLIE) as HTMLElement).getByRole('button', { name: 'Renseigner l’immeuble' })).toBeInTheDocument()
    expect(dansPanneau().queryByLabelText(/Destination/)).toBeNull()
  })

  it('formulaire : six champs, tous vides, aucune case à cocher (pas de « fonds constitué »)', async () => {
    await rendre()
    ouvrirSaisie()
    const boite = dialogue()
    expect(boite.getByRole('heading', { name: 'Immeuble — données du fonds de travaux' })).toBeInTheDocument()
    expect(boite.getByLabelText('Destination de l’immeuble')).toHaveDisplayValue('— À renseigner —')
    expect(
      within(boite.getByLabelText('Destination de l’immeuble'))
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['— À renseigner —', 'Habitation, en totalité', 'Habitation, en partie (immeuble mixte)', 'Aucune habitation (bureaux, commerces, autre destination)'])
    expect(boite.getByLabelText('Réception des travaux de construction')).toHaveValue('')
    for (const champ of ['annee', 'logements', 'bureaux', 'commerces'] as const)
      expect(boite.getByLabelText(LIBELLES[champ])).toHaveValue(null)
    expect(Array.from(screen.getByRole('dialog').querySelectorAll('label')).map((libelle) => libelle.textContent)).toEqual(Object.values(LIBELLES))
    expect(boite.queryAllByRole('checkbox')).toHaveLength(0)
    expect(screen.getByRole('dialog').textContent).not.toMatch(/constitué/i)
  })

  // Décision du 03/12/2026, point #920 · c1 B : une seule aide pour les trois nombres de lots, sous le dernier.
  it('aides des champs : destination du règlement de copropriété ; année à défaut de réception ; une seule aide pour les trois nombres de lots', async () => {
    await rendre()
    ouvrirSaisie()
    const aideDe = (champ: Element) => champ.querySelector('.field-hint')?.textContent ?? null
    const aides = Array.from(screen.getByRole('dialog').querySelectorAll('.field')).map((champ) => [
      champ.querySelector('label')?.textContent,
      aideDe(champ),
    ])
    expect(aides).toEqual([
      [
        LIBELLES.destination,
        'Destination de l’immeuble selon le règlement de copropriété, pas l’usage de fait des lots. Le fonds de travaux n’est obligatoire que si elle est d’habitation, en totalité ou en partie.',
      ],
      [LIBELLES.reception, 'Le fonds devient obligatoire dix ans après. Vide : inconnue.'],
      [
        LIBELLES.annee,
        'Prise en compte seulement si la date de réception est inconnue : réception supposée au plus tard le 31/12 de cette année, à confirmer. Vide : inconnue.',
      ],
      [LIBELLES.logements, null],
      [LIBELLES.bureaux, null],
      [
        LIBELLES.commerces,
        'Les trois nombres de lots servent ensemble : s’il en manque un, aucun n’est pris en compte. Aucun lot de ce type : saisir 0. Vide : inconnu.',
      ],
    ])
    // L. 1965 art. 14-2-1, I : « à destination totale ou partielle d'habitation », pas l'usage.
    expect(screen.getByRole('dialog').textContent).not.toMatch(/à usage d.habitation|pas encore pris en compte|Pris en compte avec les lots/)
  })

  it('habitation et réception de plus de dix ans : enregistré dans « immeubles », fonds obligatoire, compte à ouvrir signalé', async () => {
    await comptesDb.enregistrerCompteBancaire(copro.id, { nature: 'courant', libelle: '', intitule: null, iban: IBAN_A, bic: '', etablissement: '' })
    await rendre()
    expect(titresAlertes()).not.toContain(COMPTE_A_OUVRIR)
    ouvrirSaisie()
    remplir({ destination: 'habitation_totale', reception: '1975-06-30', bureaux: '0' })
    await enregistrer()
    expect(dernierToast()).toMatchObject({ kind: 'success', title: 'Données de l’immeuble enregistrées' })
    expect(screen.queryByRole('dialog')).toBeNull()
    const lignes = await ajDb.immeubles.toArray()
    expect(lignes).toHaveLength(1)
    expect(lignes[0]).toMatchObject({
      coproprieteId: copro.id,
      donneesFondsTravaux: donnees({ destination: 'habitation_totale', dateReception: '1975-06-30', lotsBureaux: 0 }),
    })
    expect(titresAlertes()).not.toContain(NON_ETABLIE)
    const texte = bandeau(OBLIGATOIRE)?.textContent ?? ''
    expect(texte).toContain('Fonds de travaux obligatoire au plus tard depuis le 01/01/2025')
    expect(texte).toContain('Saisi : Habitation, en totalité · réception le 30/06/1975 · année de construction non renseignée · lots de logements non renseignés · aucun lot de bureaux · lots de commerces non renseignés.')
    expect(texte).toContain('Fondement : L. 1965 art. 14-2-1, I')
    // Obligation établie : le contrôle « fonds de travaux à ouvrir » est lancé (aucun compte du fonds).
    expect(titresAlertes()).toContain(COMPTE_A_OUVRIR)
    expect(titresAlertes()).not.toContain('Comptes conformes au mode appliqué.')
  })

  it('fonds obligatoire et compte du fonds de travaux ouvert : comptes conformes', async () => {
    await comptesDb.enregistrerCompteBancaire(copro.id, { nature: 'courant', libelle: '', intitule: null, iban: IBAN_A, bic: '', etablissement: '' })
    await comptesDb.enregistrerCompteBancaire(copro.id, { nature: 'fonds_travaux', libelle: '', intitule: null, iban: IBAN_B, bic: '', etablissement: '' })
    await enregistrerEnBase({ destination: 'habitation_partielle', dateReception: '1975-06-30', lotsBureaux: 2 })
    await rendre()
    expect(titresAlertes()).toContain(OBLIGATOIRE)
    expect(titresAlertes()).toContain('Comptes conformes au mode appliqué.')
    expect(titresAlertes()).not.toContain(COMPTE_A_OUVRIR)
  })

  it('fonds obligatoire et placement réservé au fonds (J71) : il tient le fonds, comptes conformes, aucun compte à ouvrir', async () => {
    await comptesDb.enregistrerCompteBancaire(copro.id, { nature: 'courant', libelle: '', intitule: null, iban: IBAN_A, bic: '', etablissement: '' })
    await comptesDb.enregistrerCompteBancaire(copro.id, {
      nature: 'placement',
      libelle: '',
      intitule: null,
      iban: IBAN_B,
      bic: '',
      etablissement: '',
      reserveAuFondsTravaux: true,
    })
    await enregistrerEnBase({ destination: 'habitation_totale', dateReception: '1975-06-30', lotsBureaux: 0 })
    await rendre()
    expect(titresAlertes()).toContain(OBLIGATOIRE)
    expect(titresAlertes()).not.toContain(COMPTE_A_OUVRIR)
    expect(titresAlertes()).toContain('Comptes conformes au mode appliqué.')
  })

  it('destination seule : obligation toujours non établie, la réception est demandée, la saisie est rappelée', async () => {
    await rendre()
    ouvrirSaisie()
    remplir({ destination: 'habitation_partielle' })
    await enregistrer()
    const texte = bandeau(NON_ETABLIE)?.textContent ?? ''
    // Décision du 03/12/2026, point #920 · c4 A, retouches 2 et 3 : l'année de construction est demandée à défaut.
    expect(texte).toContain(
      'Date de réception des travaux de construction à renseigner (ou, à défaut, année de construction)\u00a0: le fonds est obligatoire 10 ans après la réception.',
    )
    expect(texte).toContain('Saisi : Habitation, en partie (immeuble mixte) · réception non renseignée · année de construction non renseignée · lots de logements non renseignés · lots de bureaux non renseignés · lots de commerces non renseignés.')
    expect((await ajDb.immeubles.toArray())[0].donneesFondsTravaux).toEqual(donnees({ destination: 'habitation_partielle' }))
  })

  it('les trois nombres de lots saisis : le bandeau donne la date de départ, sans « nombre de lots non renseigné »', async () => {
    await rendre()
    ouvrirSaisie()
    remplir({ destination: 'habitation_partielle', reception: '1975-06-30', logements: '60', bureaux: '2', commerces: '4' })
    await enregistrer()
    const texte = bandeau(OBLIGATOIRE)?.textContent ?? ''
    expect(texte).toContain('Fonds de travaux obligatoire depuis le 01/01/2024')
    expect(texte).not.toContain('nombre de lots à usage de logements, de bureaux ou de commerces non renseigné')
    expect(texte).toContain('60 lots de logements · 2 lots de bureaux · 4 lots de commerces.')
  })

  it('un nombre de lots manque : « au plus tard », nombre de lots dit non renseigné (comme avant)', async () => {
    await enregistrerEnBase({ destination: 'habitation_partielle', dateReception: '1975-06-30', lotsLogements: 60, lotsBureaux: 2 })
    await rendre()
    expect(bandeau(OBLIGATOIRE)?.textContent).toContain(
      'obligatoire au plus tard depuis le 01/01/2025 (nombre de lots à usage de logements, de bureaux ou de commerces non renseigné)',
    )
  })

  it('réception inconnue, année de construction saisie : le bandeau répond, à confirmer, et le compte à ouvrir est signalé', async () => {
    await comptesDb.enregistrerCompteBancaire(copro.id, { nature: 'courant', libelle: '', intitule: null, iban: IBAN_A, bic: '', etablissement: '' })
    await rendre()
    ouvrirSaisie()
    remplir({ destination: 'habitation_totale', annee: '1930' })
    await enregistrer()
    const texte = bandeau(OBLIGATOIRE)?.textContent ?? ''
    expect(texte).toContain("Réception supposée au plus tard le 31/12 de l'année de construction (1930) : à confirmer.")
    expect(texte).toContain('réception non renseignée · construction en 1930')
    expect(titresAlertes()).toContain(COMPTE_A_OUVRIR)
  })

  // Décision du 03/12/2026, point #920 · c4 A, retouche 1 : date tirée d'une réception supposée, « au plus tard ».
  it('réception inconnue, construction récente : la date annoncée est « au plus tard »', async () => {
    const lots = { lotsLogements: 30, lotsBureaux: 0, lotsCommerces: 0 }
    await enregistrerEnBase({ destination: 'habitation_totale', anneeConstruction: anneeEnCours - 6, ...lots })
    await rendre()
    expect(bandeau(PAS_ENCORE)?.textContent).toContain(
      `Fonds de travaux pas encore obligatoire : il le sera au plus tard le 31/12/${anneeEnCours + 4} (`,
    )
    cleanup()
    await enregistrerEnBase({ destination: 'habitation_totale', anneeConstruction: anneeEnCours - 11, ...lots })
    await rendre()
    expect(bandeau(OBLIGATOIRE)?.textContent).toContain(`Fonds de travaux obligatoire au plus tard depuis le 31/12/${anneeEnCours - 1} (`)
  })

  it('année de construction improbable (« 75 ») ou future : toast, formulaire resté ouvert, rien d’écrit', async () => {
    await rendre()
    ouvrirSaisie()
    for (const [annee, refus] of [
      ['75', 'année improbable'],
      ['2999', "postérieure à l'année en cours"],
    ]) {
      remplir({ annee })
      await enregistrer()
      expect(dernierToast()).toMatchObject({ kind: 'warn', title: 'Enregistrement impossible' })
      expect(String(dernierToast()?.desc)).toContain(refus)
    }
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(await ajDb.immeubles.count()).toBe(0)
  })

  it('année suivante saisie : refusée (l’enregistrement passe le jour courant au domaine), rien d’écrit', async () => {
    await rendre()
    ouvrirSaisie()
    remplir({ annee: String(anneeEnCours + 1) })
    await enregistrer()
    expect(dernierToast()).toMatchObject({ kind: 'warn', title: 'Enregistrement impossible' })
    expect(String(dernierToast()?.desc)).toContain(`postérieure à l'année en cours (${anneeEnCours})`)
    expect(await ajDb.immeubles.count()).toBe(0)
  })

  it('année suivante déjà en base (écrite hors de l’écran) : non renseignée, le bandeau reste affiché', async () => {
    await repoImmeubles.create({ coproprieteId: copro.id, donneesFondsTravaux: donnees({ destination: 'habitation_totale', anneeConstruction: anneeEnCours + 1 }) })
    await rendre()
    const texte = bandeau(NON_ETABLIE)?.textContent ?? ''
    expect(texte).toContain('Date de réception des travaux de construction à renseigner')
    expect(texte).toContain('année de construction non renseignée')
  })

  it('nombres de lots énormes : refusés par un toast, rien d’écrit, le bandeau reste affiché', async () => {
    await rendre()
    ouvrirSaisie()
    remplir({ destination: 'habitation_totale', reception: '1975-06-30', logements: '1e308', bureaux: '1e308', commerces: '0' })
    await enregistrer()
    expect(dernierToast()).toMatchObject({ kind: 'warn', title: 'Enregistrement impossible' })
    expect(String(dernierToast()?.desc)).toContain('Nombre de lots de logements invalide (1e+308) : entier positif ou nul attendu.')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(await ajDb.immeubles.count()).toBe(0)
    expect(titresAlertes()).toContain(NON_ETABLIE)
  })

  it('nombres de lots énormes déjà en base : lus non renseignés, l’écran ne tombe pas', async () => {
    await repoImmeubles.create({
      coproprieteId: copro.id,
      donneesFondsTravaux: donnees({ destination: 'habitation_totale', dateReception: '1975-06-30', lotsLogements: 1e308, lotsBureaux: 1e308, lotsCommerces: 0 }),
    })
    await rendre()
    expect(bandeau(OBLIGATOIRE)?.textContent).toContain('lots de logements non renseignés · lots de bureaux non renseignés · aucun lot de commerces.')
  })

  it('immeuble entièrement renseigné et compte du fonds ouvert : le bandeau reste affiché, avec « Modifier ces données »', async () => {
    await comptesDb.enregistrerCompteBancaire(copro.id, { nature: 'courant', libelle: '', intitule: null, iban: IBAN_A, bic: '', etablissement: '' })
    await comptesDb.enregistrerCompteBancaire(copro.id, { nature: 'fonds_travaux', libelle: '', intitule: null, iban: IBAN_B, bic: '', etablissement: '' })
    await enregistrerEnBase({
      destination: 'habitation_totale',
      dateReception: '1975-06-30',
      anneeConstruction: 1974,
      lotsLogements: 30,
      lotsBureaux: 0,
      lotsCommerces: 0,
    })
    await rendre()
    expect(titresAlertes()).toContain('Comptes conformes au mode appliqué.')
    const reste = within(bandeau(OBLIGATOIRE) as HTMLElement)
    expect(reste.getByRole('button', { name: 'Modifier ces données' })).toBeInTheDocument()
  })

  it('aucune habitation : fonds non obligatoire, contrôle « fonds à ouvrir » non lancé', async () => {
    await comptesDb.enregistrerCompteBancaire(copro.id, { nature: 'courant', libelle: '', intitule: null, iban: IBAN_A, bic: '', etablissement: '' })
    await rendre()
    ouvrirSaisie()
    remplir({ destination: 'sans_habitation', bureaux: '12' })
    await enregistrer()
    const texte = bandeau(NON_OBLIGATOIRE)?.textContent ?? ''
    expect(texte).toContain("Immeuble sans destination d'habitation : le fonds de travaux n'est pas obligatoire.")
    expect(texte).toContain('12 lots de bureaux')
    expect(titresAlertes()).not.toContain(COMPTE_A_OUVRIR)
    expect(titresAlertes()).toContain('Comptes conformes au mode appliqué.')
    // Sortie de l'obligation sans date : le titre « non obligatoire » lui est réservé.
    expect(titresAlertes()).not.toContain(PAS_ENCORE)
  })

  it('réception de moins de dix ans : titre « pas encore obligatoire » (et non « non obligatoire »), date annoncée', async () => {
    await enregistrerEnBase({ destination: 'habitation_totale', dateReception: '2020-03-10', lotsBureaux: 0 })
    await rendre()
    expect(titresAlertes()).not.toContain(NON_OBLIGATOIRE)
    expect(bandeau(PAS_ENCORE)?.textContent).toContain('Fonds de travaux pas encore obligatoire : il le sera le 10/03/2030, 10 ans après la réception.')
  })

  it('« Modifier ces données » : formulaire pré-rempli, nouvelle saisie enregistrée sur la même ligne', async () => {
    await enregistrerEnBase({
      destination: 'habitation_totale',
      dateReception: '1975-06-30',
      anneeConstruction: 1974,
      lotsLogements: 30,
      lotsBureaux: 3,
      lotsCommerces: 4,
    })
    await rendre()
    fireEvent.click(dansPanneau().getByRole('button', { name: 'Modifier ces données' }))
    const boite = dialogue()
    expect(boite.getByLabelText('Destination de l’immeuble')).toHaveDisplayValue('Habitation, en totalité')
    expect(boite.getByLabelText('Réception des travaux de construction')).toHaveValue('1975-06-30')
    expect(boite.getByLabelText('Lots de bureaux')).toHaveValue(3)
    expect(boite.getByLabelText('Année de construction')).toHaveValue(1974)
    expect(boite.getByLabelText('Lots de logements')).toHaveValue(30)
    expect(boite.getByLabelText('Lots de commerces')).toHaveValue(4)
    remplir({ destination: '', reception: '', annee: '', logements: '', bureaux: '', commerces: '' })
    await enregistrer()
    expect(await ajDb.immeubles.count()).toBe(1)
    expect((await ajDb.immeubles.toArray())[0].donneesFondsTravaux).toEqual(donnees())
    expect(titresAlertes()).toContain(NON_ETABLIE)
    // Tout est redevenu non renseigné : le bandeau ne rappelle aucune saisie.
    expect(bandeau(NON_ETABLIE)?.textContent).not.toContain('Saisi :')
  })

  it('saisie refusée par le domaine (réception future) : toast, formulaire resté ouvert, rien d’écrit', async () => {
    await rendre()
    ouvrirSaisie()
    remplir({ destination: 'habitation_totale', reception: '2999-01-01' })
    await enregistrer()
    expect(dernierToast()).toMatchObject({ kind: 'warn', title: 'Enregistrement impossible' })
    expect(String(dernierToast()?.desc)).toContain("postérieure à aujourd'hui")
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(await ajDb.immeubles.count()).toBe(0)
    expect(dialogue().getByRole('button', { name: 'Enregistrer' })).toBeEnabled()
  })

  it.each([
    ['logements', 'Nombre de lots de logements invalide (1.5)'],
    ['bureaux', 'Nombre de lots de bureaux invalide (1.5)'],
    ['commerces', 'Nombre de lots de commerces invalide (1.5)'],
    ['annee', 'Année de construction invalide (1.5)'],
  ] as const)('%s : un nombre à virgule est refusé', async (champ, refus) => {
    await rendre()
    ouvrirSaisie()
    remplir({ [champ]: '1.5' })
    await enregistrer()
    expect(dernierToast()).toMatchObject({ kind: 'warn', title: 'Enregistrement impossible' })
    expect(String(dernierToast()?.desc)).toContain(refus)
    expect(await ajDb.immeubles.count()).toBe(0)
  })

  it.each([
    ['logements', 'Nombre de lots de logements invalide'],
    ['bureaux', 'Nombre de lots de bureaux invalide'],
    ['commerces', 'Nombre de lots de commerces invalide'],
    ['annee', 'Année de construction invalide'],
  ] as const)('%s : une saisie que le navigateur ne lit pas comme un nombre (« 3e ») est refusée, sans écraser la valeur enregistrée', async (nom, refus) => {
    await enregistrerEnBase({ destination: 'habitation_totale', dateReception: '1975-06-30', lotsBureaux: 3 })
    await rendre()
    fireEvent.click(dansPanneau().getByRole('button', { name: 'Modifier ces données' }))
    const champ = dialogue().getByLabelText(LIBELLES[nom]) as HTMLInputElement
    // Comme un navigateur : un champ numérique dont la saisie est invalide rend une valeur vide et « badInput ».
    fireEvent.change(champ, { target: { value: '' } })
    Object.defineProperty(champ, 'validity', { configurable: true, value: { badInput: true } })
    await enregistrer()
    expect(dernierToast()).toMatchObject({ kind: 'warn', title: 'Enregistrement impossible' })
    expect(String(dernierToast()?.desc)).toContain(`${refus} (la saisie n'est pas un nombre)`)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect((await ajDb.immeubles.toArray())[0].donneesFondsTravaux).toEqual(
      donnees({ destination: 'habitation_totale', dateReception: '1975-06-30', lotsBureaux: 3 }),
    )
  })

  it('lots de bureaux : un champ vraiment vide reste « non renseigné »', async () => {
    await enregistrerEnBase({ destination: 'habitation_totale', dateReception: '1975-06-30', lotsBureaux: 3 })
    await rendre()
    fireEvent.click(dansPanneau().getByRole('button', { name: 'Modifier ces données' }))
    remplir({ bureaux: '' })
    await enregistrer()
    expect(dernierToast()).toMatchObject({ kind: 'success' })
    expect((await ajDb.immeubles.toArray())[0].donneesFondsTravaux).toMatchObject({ lotsBureaux: null })
  })

  it('« Annuler » : rien n’est écrit', async () => {
    await rendre()
    ouvrirSaisie()
    remplir({ destination: 'habitation_totale' })
    fireEvent.click(dialogue().getByRole('button', { name: 'Annuler' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(await ajDb.immeubles.count()).toBe(0)
    expect(titresAlertes()).toContain(NON_ETABLIE)
  })

  it('changement de copropriété : les données de l’autre immeuble ne sont pas montrées', async () => {
    await enregistrerEnBase({ destination: 'habitation_totale', dateReception: '1975-06-30', lotsBureaux: 0 })
    await rendre()
    expect(titresAlertes()).toContain(OBLIGATOIRE)
    await act(async () => {
      await creerCopro('Résidence des Tilleuls')
    })
    await patienter()
    await waitFor(() => expect(screen.queryByText('Chargement…')).toBeNull())
    expect(titresAlertes()).toContain(NON_ETABLIE)
    expect(titresAlertes()).not.toContain(OBLIGATOIRE)
  })

  it('lecture des données de l’immeuble impossible : toast et alerte, ni obligation affichée ni saisie proposée', async () => {
    const espion = vi.spyOn(ajDb.immeubles, 'toArray').mockRejectedValueOnce(new Error('Base verrouillée'))
    const { push } = await rendre()
    espion.mockRestore()
    expect(push).toHaveBeenCalledWith({ kind: 'warn', title: 'Données de l’immeuble illisibles', desc: 'Base verrouillée' })
    expect(titresAlertes()).toContain('Données de l’immeuble illisibles')
    expect(titresAlertes()).not.toContain(NON_ETABLIE)
    expect(dansPanneau().queryByRole('button', { name: 'Renseigner l’immeuble' })).toBeNull()
  })
})
