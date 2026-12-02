import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ComponentType, ReactNode } from 'react'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Écran « Banque et recouvrement », panneau « Comptes bancaires du mandat », EN MODE DONNÉES RÉELLES : saisie des
 * données de l'immeuble lues par l'obligation du fonds de travaux (décision du 30/11/2026, point 6 de la PR 758) —
 * destination, date de réception des travaux de construction, lots de bureaux. Aucune case « fonds constitué », rien
 * n'est déduit d'un compte. L'écran de la saisie reste au choix du référent métier : cette variante (formulaire ouvert
 * depuis le bandeau de l'obligation) est celle proposée, soumise en captures. Le mode est lu au chargement des modules :
 * il est posé dans le stockage, puis les modules sont rechargés (comme comptes-bancaires-ecran-reel).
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
  const { MODE_ACTIF } = await import('@/lib/administrateur-judiciaire/mode')
  expect(MODE_ACTIF).toBe('reel')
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

/** Remplit le formulaire ouvert ; un champ non cité garde sa valeur. */
function remplir(champs: { destination?: string; reception?: string; bureaux?: string }) {
  const boite = dialogue()
  if (champs.destination !== undefined) fireEvent.change(boite.getByLabelText('Destination de l’immeuble'), { target: { value: champs.destination } })
  if (champs.reception !== undefined)
    fireEvent.change(boite.getByLabelText('Réception des travaux de construction'), { target: { value: champs.reception } })
  if (champs.bureaux !== undefined) fireEvent.change(boite.getByLabelText('Lots de bureaux'), { target: { value: champs.bureaux } })
}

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
    expect(texte).toContain(
      "Destination de l'immeuble à renseigner : le fonds n'est obligatoire que si l'immeuble est, même en partie, à usage d'habitation. Le contrôle « fonds de travaux à ouvrir » n'est donc pas lancé.",
    )
    expect(texte).not.toContain("n'existe pas encore")
    expect(within(bandeau(NON_ETABLIE) as HTMLElement).getByRole('button', { name: 'Renseigner l’immeuble' })).toBeInTheDocument()
    expect(dansPanneau().queryByLabelText(/Destination/)).toBeNull()
  })

  it('formulaire : trois champs, tous vides, aucune case à cocher (pas de « fonds constitué »)', async () => {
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
    expect(boite.getByLabelText('Lots de bureaux')).toHaveValue(null)
    expect(boite.queryAllByRole('checkbox')).toHaveLength(0)
    expect(screen.getByRole('dialog').textContent).not.toMatch(/constitué/i)
  })

  it('aides des champs : la destination est celle du règlement de copropriété ; les lots de bureaux ne sont pas dits « comptés »', async () => {
    await rendre()
    ouvrirSaisie()
    const aides = Array.from(screen.getByRole('dialog').querySelectorAll('.field-hint')).map((aide) => aide.textContent)
    expect(aides).toEqual([
      'Destination de l’immeuble selon le règlement de copropriété, pas l’usage de fait des lots. Le fonds de travaux n’est obligatoire que si elle est d’habitation, en totalité ou en partie.',
      'Le fonds devient obligatoire dix ans après. Vide : inconnue.',
      'Enregistrés, pas encore pris en compte : les lots de logements et de commerces ne sont pas saisis. Vide : inconnu.',
    ])
    // L. 1965 art. 14-2-1, I : « à destination totale ou partielle d'habitation », pas l'usage ; et tant que logements
    // et commerces ne sont pas lus, le nombre de lots principaux reste inconnu : l'aide ne promet pas le contraire.
    expect(screen.getByRole('dialog').textContent).not.toMatch(/à usage d’habitation|Comptés avec/)
  })

  it('habitation et réception de plus de dix ans : enregistré dans « immeubles », fonds obligatoire, compte à ouvrir signalé', async () => {
    await comptesDb.enregistrerCompteBancaire(copro.id, { nature: 'courant', libelle: '', iban: IBAN_A, bic: '', etablissement: '' })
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
      donneesFondsTravaux: { destination: 'habitation_totale', dateReception: '1975-06-30', lotsBureaux: 0 },
    })
    expect(titresAlertes()).not.toContain(NON_ETABLIE)
    const texte = bandeau(OBLIGATOIRE)?.textContent ?? ''
    expect(texte).toContain('Fonds de travaux obligatoire au plus tard depuis le 01/01/2025')
    expect(texte).toContain('Saisi : Habitation, en totalité · réception le 30/06/1975 · aucun lot de bureaux.')
    expect(texte).toContain('Fondement : L. 1965 art. 14-2-1, I')
    // Obligation établie : le contrôle « fonds de travaux à ouvrir » est lancé (aucun compte du fonds).
    expect(titresAlertes()).toContain(COMPTE_A_OUVRIR)
    expect(titresAlertes()).not.toContain('Comptes conformes au mode appliqué.')
  })

  it('fonds obligatoire et compte du fonds de travaux ouvert : comptes conformes', async () => {
    await comptesDb.enregistrerCompteBancaire(copro.id, { nature: 'courant', libelle: '', iban: IBAN_A, bic: '', etablissement: '' })
    await comptesDb.enregistrerCompteBancaire(copro.id, { nature: 'fonds_travaux', libelle: '', iban: IBAN_B, bic: '', etablissement: '' })
    await immeubleDb.enregistrerDonneesFondsTravauxImmeuble(copro.id, { destination: 'habitation_partielle', dateReception: '1975-06-30', lotsBureaux: 2 })
    await rendre()
    expect(titresAlertes()).toContain(OBLIGATOIRE)
    expect(titresAlertes()).toContain('Comptes conformes au mode appliqué.')
    expect(titresAlertes()).not.toContain(COMPTE_A_OUVRIR)
  })

  it('fonds obligatoire et placement réservé au fonds (J71) : il tient le fonds, comptes conformes, aucun compte à ouvrir', async () => {
    await comptesDb.enregistrerCompteBancaire(copro.id, { nature: 'courant', libelle: '', iban: IBAN_A, bic: '', etablissement: '' })
    await comptesDb.enregistrerCompteBancaire(copro.id, {
      nature: 'placement',
      libelle: '',
      iban: IBAN_B,
      bic: '',
      etablissement: '',
      reserveAuFondsTravaux: true,
    })
    await immeubleDb.enregistrerDonneesFondsTravauxImmeuble(copro.id, { destination: 'habitation_totale', dateReception: '1975-06-30', lotsBureaux: 0 })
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
    expect(texte).toContain('Date de réception des travaux de construction à renseigner : le fonds est obligatoire 10 ans après.')
    expect(texte).toContain('Saisi : Habitation, en partie (immeuble mixte) · réception non renseignée · lots de bureaux non renseignés.')
    expect((await ajDb.immeubles.toArray())[0].donneesFondsTravaux).toEqual({
      destination: 'habitation_partielle',
      dateReception: null,
      lotsBureaux: null,
    })
  })

  it('aucune habitation : fonds non obligatoire, contrôle « fonds à ouvrir » non lancé', async () => {
    await comptesDb.enregistrerCompteBancaire(copro.id, { nature: 'courant', libelle: '', iban: IBAN_A, bic: '', etablissement: '' })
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
    await immeubleDb.enregistrerDonneesFondsTravauxImmeuble(copro.id, { destination: 'habitation_totale', dateReception: '2020-03-10', lotsBureaux: 0 })
    await rendre()
    expect(titresAlertes()).not.toContain(NON_OBLIGATOIRE)
    expect(bandeau(PAS_ENCORE)?.textContent).toContain('Fonds de travaux pas encore obligatoire : il le sera le 10/03/2030, 10 ans après la réception.')
  })

  it('« Modifier ces données » : formulaire pré-rempli, nouvelle saisie enregistrée sur la même ligne', async () => {
    await immeubleDb.enregistrerDonneesFondsTravauxImmeuble(copro.id, { destination: 'habitation_totale', dateReception: '1975-06-30', lotsBureaux: 3 })
    await rendre()
    fireEvent.click(dansPanneau().getByRole('button', { name: 'Modifier ces données' }))
    const boite = dialogue()
    expect(boite.getByLabelText('Destination de l’immeuble')).toHaveDisplayValue('Habitation, en totalité')
    expect(boite.getByLabelText('Réception des travaux de construction')).toHaveValue('1975-06-30')
    expect(boite.getByLabelText('Lots de bureaux')).toHaveValue(3)
    remplir({ destination: '', reception: '', bureaux: '' })
    await enregistrer()
    expect(await ajDb.immeubles.count()).toBe(1)
    expect((await ajDb.immeubles.toArray())[0].donneesFondsTravaux).toEqual({ destination: null, dateReception: null, lotsBureaux: null })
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

  it('lots de bureaux : un nombre à virgule est refusé', async () => {
    await rendre()
    ouvrirSaisie()
    remplir({ bureaux: '1.5' })
    await enregistrer()
    expect(dernierToast()).toMatchObject({ kind: 'warn', title: 'Enregistrement impossible' })
    expect(String(dernierToast()?.desc)).toContain('Nombre de lots de bureaux invalide (1.5)')
    expect(await ajDb.immeubles.count()).toBe(0)
  })

  it('lots de bureaux : une saisie que le navigateur ne lit pas comme un nombre (« 3e ») est refusée, sans écraser la valeur enregistrée', async () => {
    await immeubleDb.enregistrerDonneesFondsTravauxImmeuble(copro.id, { destination: 'habitation_totale', dateReception: '1975-06-30', lotsBureaux: 3 })
    await rendre()
    fireEvent.click(dansPanneau().getByRole('button', { name: 'Modifier ces données' }))
    const champ = dialogue().getByLabelText('Lots de bureaux') as HTMLInputElement
    // Comme un navigateur : un champ numérique dont la saisie est invalide rend une valeur vide et « badInput ».
    fireEvent.change(champ, { target: { value: '' } })
    Object.defineProperty(champ, 'validity', { configurable: true, value: { badInput: true } })
    await enregistrer()
    expect(dernierToast()).toMatchObject({ kind: 'warn', title: 'Enregistrement impossible' })
    expect(String(dernierToast()?.desc)).toContain("Nombre de lots de bureaux invalide (la saisie n'est pas un nombre)")
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect((await ajDb.immeubles.toArray())[0].donneesFondsTravaux).toEqual({ destination: 'habitation_totale', dateReception: '1975-06-30', lotsBureaux: 3 })
  })

  it('lots de bureaux : un champ vraiment vide reste « non renseigné »', async () => {
    await immeubleDb.enregistrerDonneesFondsTravauxImmeuble(copro.id, { destination: 'habitation_totale', dateReception: '1975-06-30', lotsBureaux: 3 })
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
    await immeubleDb.enregistrerDonneesFondsTravauxImmeuble(copro.id, { destination: 'habitation_totale', dateReception: '1975-06-30', lotsBureaux: 0 })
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
