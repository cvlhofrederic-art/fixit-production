// tests/components/vitfixsignal/constat-dde-page-publique.test.tsx
//
// Proposition du constat amiable dégât des eaux sur la page publique du QR code (décision du 07/12/2026 ; conditions
// de la relecture juridique du même jour, section 5) :
//   - la carte ne s'affiche que si les quatre conditions sont réunies (français, logement, plomberie ou sinistre,
//     cabinet qui l'a activée) ;
//   - RIEN n'est envoyé : le modèle (fichier statique, sans donnée) est chargé quand la carte s'affiche, puis l'outil
//     n'émet plus aucune requête, jusqu'au document créé ;
//   - seules l'adresse de l'immeuble, la case « copropriété » et la rubrique du syndic sont pré-remplies ; rien du
//     signalement n'est recopié ; rien n'est pré-coché ; une réponse peut être retirée ;
//   - réponses gardées sur l'appareil, hors du préfixe « fixit_ », un constat par QR code ; « Effacer mes réponses » ne
//     laisse aucune clé pour ce QR code ; 30 jours après la dernière modification : retirées à l'ouverture de la page ;
//   - le titre de l'outil reçoit le focus à son ouverture ;
//   - le logo du cabinet ne reste au-dessus de l'outil que s'il l'a accordé, avec la mention sur son rôle ;
//   - aucune valeur saisie dans la console.
// Données fictives ; la page serveur est testée à part (elle transmet le réglage lu, ou rien).

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import AppSignalementQr from '@/components/vitfixsignal/AppSignalementQr'
import { TEXTES_SIGNALEMENT_QR } from '@/lib/vitfixsignal/textes'
import { textesCopro } from '@/lib/coproprietaire/textes'
import { ETAPES_CONSTAT_DDE } from '@/lib/vitfixsignal/constat-dde/formulaire'
import { CHEMIN_MODELE_CONSTAT_DDE, oublierModeleConstatDde } from '@/lib/vitfixsignal/constat-dde/modele'
import { NOM_FICHIER_CONSTAT_DDE } from '@/lib/vitfixsignal/constat-dde/pdf'
import {
  PREFIXE_CLES_CONSTAT_DDE, cleBrouillonConstatDde, enregistrerBrouillonConstatDde,
} from '@/lib/vitfixsignal/constat-dde/stockage'
import { TEXTES_CONSTAT_DDE as T } from '@/lib/vitfixsignal/constat-dde/textes'

const tq = TEXTES_SIGNALEMENT_QR.fr
const t = textesCopro('fr')
const JETON = '0123456789abcdef0123456789abcdef'
const CLE_BROUILLON_CONSTAT_DDE = cleBrouillonConstatDde(JETON)
const PLOMBERIE = 'Plomberie (fuite, colonne, robinetterie)'
const SINISTRE = 'Sinistre (dégât des eaux, incendie)'
const COPRO = { nom: 'Résidence Les Tilleuls', adresse: '12 rue Fictive, 75000 Paris' }
const CONSTAT = { cabinetNom: 'Cabinet Exemple', cabinetAdresse: '1 place Fictive, 75000 Paris', logo: false }
const LOGO = { src: '/api/vitfixsignal/logo/cabinet-exemple/?v=0123456789abcdef', alt: 'Cabinet Exemple', largeur: 800, hauteur: 296 }
const DESCRIPTION = 'Fuite sous l’évier de la cuisine depuis ce matin'
const MODELE = readFileSync(join(process.cwd(), 'public', CHEMIN_MODELE_CONSTAT_DDE))
const JOUR = 24 * 60 * 60 * 1000

type Appel = { url: string; init?: RequestInit }
let appels: Appel[] = []
const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'content-type': 'application/json' } })
const REPONSE_OK = { signalement: { id: 'b1c2d3e4-0000-4000-8000-000000000000', numero: 'B1C2D3E4', creeLe: '2026-12-07T14:05:00.000Z', emailEnvoye: true } }

const xhr = vi.fn()
const balise = vi.fn(() => true)
const consoleEspionnee = ['log', 'info', 'warn', 'error', 'debug'] as const
let journal: unknown[][] = []

beforeEach(() => {
  appels = []
  journal = []
  localStorage.clear()
  sessionStorage.clear()
  oublierModeleConstatDde()
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    appels.push({ url, init })
    if (url === CHEMIN_MODELE_CONSTAT_DDE) return new Response(MODELE.buffer.slice(MODELE.byteOffset, MODELE.byteOffset + MODELE.byteLength) as ArrayBuffer)
    if (url.startsWith('/api/vitfixsignal/similaires')) return json({ semblables: [] })
    return json(REPONSE_OK)
  }))
  vi.stubGlobal('XMLHttpRequest', xhr)
  Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: balise })
  URL.createObjectURL = vi.fn(() => 'blob:constat-exemple')
  URL.revokeObjectURL = vi.fn()
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
  for (const niveau of consoleEspionnee) vi.spyOn(console, niveau).mockImplementation((...args: unknown[]) => { journal.push(args) })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  xhr.mockClear()
  balise.mockClear()
})

const clesOutil = (): string[] =>
  [localStorage, sessionStorage].flatMap((s) => Array.from({ length: s.length }, (_, i) => s.key(i) ?? '')).filter((c) => c.startsWith(PREFIXE_CLES_CONSTAT_DDE))

interface Cas { langue?: 'fr' | 'pt'; lieu?: 'logement' | 'communes'; type?: string; constat?: typeof CONSTAT | null; logo?: typeof LOGO | null }

function rendre({ langue = 'fr', constat = CONSTAT, logo = null }: Cas = {}) {
  return render(<AppSignalementQr jeton={JETON} copropriete={COPRO} langue={langue} logo={logo} constatDde={constat} />)
}

/** Dépose un signalement (page en français) et attend l'écran de confirmation. */
async function signaler({ lieu = 'logement', type = PLOMBERIE }: Cas = {}) {
  const coordonnees = { prenom: 'Marie', nom: 'Durand', telephone: '06 12 34 56 78', email: 'marie.durand@exemple.test', batiment: 'B', etage: '4', numLot: '12' }
  for (const [champ, valeur] of Object.entries(coordonnees)) {
    const saisie = screen.getByLabelText(tq[champ as keyof typeof coordonnees])
    fireEvent.change(saisie, { target: { value: valeur } })
    fireEvent.blur(saisie)
  }
  if (lieu === 'logement') fireEvent.click(screen.getByLabelText(/Dans mon logement/))
  else {
    fireEvent.click(screen.getByLabelText(t.demandes.dansPartiesCommunes))
    fireEvent.change(screen.getByLabelText(t.demandes.zone), { target: { value: 'Escalier' } })
  }
  fireEvent.change(screen.getByLabelText(t.demandes.typeProbleme), { target: { value: type } })
  fireEvent.change(screen.getByLabelText(t.demandes.decrivez), { target: { value: DESCRIPTION } })
  fireEvent.click(screen.getByLabelText(t.demandes.urgenceGenant))
  await waitFor(() => expect(screen.getByRole('button', { name: tq.envoyer })).toBeEnabled())
  fireEvent.click(screen.getByRole('button', { name: tq.envoyer }))
  await screen.findByRole('button', { name: tq.autreSignalement })
}

const proposition = () => screen.queryByRole('heading', { name: T.proposition.titre })
const appelsModele = () => appels.filter((a) => a.url === CHEMIN_MODELE_CONSTAT_DDE)

/** Ouvre l'outil depuis la proposition et attend la page d'aide, dont le titre reçoit le focus. */
async function ouvrirOutil() {
  fireEvent.click(screen.getByRole('button', { name: T.proposition.bouton }))
  const titreOutil = await screen.findByRole('heading', { name: T.aide.titre }, { timeout: 20_000 })
  await waitFor(() => expect(titreOutil).toHaveFocus())
}
const suivant = () => fireEvent.click(screen.getByRole('button', { name: T.etapes.suivant }))
const titreEtape = (n: number) => screen.findByRole('heading', { name: ETAPES_CONSTAT_DDE[n].titre })

describe('proposition : conditions d’affichage (seize combinaisons)', () => {
  const combinaisons = (['fr', 'pt'] as const).flatMap((langue) => (['logement', 'communes'] as const).flatMap((lieu) =>
    [PLOMBERIE, 'Ascenseur'].flatMap((type) => [CONSTAT, null].map((constat) => ({ langue, lieu, type, constat, active: constat !== null })))))

  it.each(combinaisons)('langue $langue, lieu $lieu, type $type, cabinet actif $active', async ({ langue, lieu, type, constat }) => {
    const attendu = langue === 'fr' && lieu === 'logement' && type === PLOMBERIE && constat !== null
    if (langue === 'pt') {
      // Page en portugais : la carte n'existe pas, quel que soit le signalement (le formulaire portugais a ses propres libellés).
      rendre({ langue, constat })
      expect(proposition()).toBeNull()
      expect(appelsModele()).toEqual([])
      return
    }
    rendre({ langue, constat })
    await signaler({ lieu, type })
    expect(proposition() !== null).toBe(attendu)
    // Sans proposition, rien de l'outil n'est chargé.
    if (!attendu) expect(appelsModele()).toEqual([])
  }, 60_000)

  it('plomberie : pas de question, le bouton directement (carte inchangée)', async () => {
    rendre()
    await signaler({ type: PLOMBERIE })
    const carte = (proposition() as HTMLElement).closest('section') as HTMLElement
    expect(within(carte).queryByRole('group', { name: T.proposition.sinistre.legende })).toBeNull()
    expect(within(carte).getByText(T.proposition.texte)).toBeInTheDocument()
    expect(within(carte).getByText(T.proposition.autreSinistre)).toBeInTheDocument()
    expect(within(carte).getByRole('button', { name: T.proposition.bouton })).toBeInTheDocument()
  }, 60_000)
})

// Demande du 08/12/2026 : le type « sinistre » couvre aussi l'incendie, le bris de glace… ; le constat amiable dégât des
// eaux n'est proposé qu'une fois « Dégât des eaux » choisi. La réponse n'est ni envoyée ni gardée.
describe('type « sinistre » : la carte demande d’abord quel sinistre', () => {
  const carteSinistre = () => screen.getByRole('heading', { name: T.proposition.sinistre.titre }).closest('section') as HTMLElement
  const choisir = (cle: keyof typeof T.proposition.sinistre.options) =>
    fireEvent.click(screen.getByRole('radio', { name: T.proposition.sinistre.options[cle] }))

  it('sans réponse : la question, ni bouton ni chargement du modèle ; le rappel du délai reste', async () => {
    rendre()
    await signaler({ type: SINISTRE })
    expect(proposition()).toBeNull()
    const carte = carteSinistre()
    const groupe = within(carte).getByRole('group', { name: T.proposition.sinistre.legende })
    expect(within(groupe).getAllByRole('radio').map((r) => (r as HTMLInputElement).checked)).toEqual([false, false, false, false])
    expect(within(carte).queryByRole('button', { name: T.proposition.bouton })).toBeNull()
    expect(within(carte).getByText(/Ce signalement prévient Cabinet Exemple\. Il ne remplace pas la déclaration à votre propre assureur/)).toBeInTheDocument()
    expect(carte.textContent).not.toMatch(/IRSI|vous avez 5 jours/i)
    expect(appelsModele()).toEqual([])
  }, 60_000)

  it.each(['incendie', 'brisDeGlace', 'autre'] as const)('« %s » : le constat ne convient pas ; aucun bouton, rien de chargé', async (cle) => {
    rendre()
    await signaler({ type: SINISTRE })
    choisir(cle)
    const message = within(carteSinistre()).getByText(T.proposition.sinistre.sansConstat)
    expect(message.closest('[role="status"]')).not.toBeNull()
    expect(screen.queryByRole('button', { name: T.proposition.bouton })).toBeNull()
    expect(appelsModele()).toEqual([])
  }, 60_000)

  it('« dégât des eaux » : le texte et le bouton, le modèle est chargé, l’outil s’ouvre', async () => {
    rendre()
    await signaler({ type: SINISTRE })
    choisir('degatDesEaux')
    expect(within(carteSinistre()).getByText(T.proposition.texte)).toBeInTheDocument()
    expect(screen.queryByText(T.proposition.sinistre.sansConstat)).toBeNull()
    await waitFor(() => expect(appelsModele()).toHaveLength(1))
    await ouvrirOutil()
  }, 60_000)

  it('changer de réponse : « incendie » après « dégât des eaux » retire le bouton', async () => {
    rendre()
    await signaler({ type: SINISTRE })
    choisir('degatDesEaux')
    expect(screen.getByRole('button', { name: T.proposition.bouton })).toBeInTheDocument()
    choisir('incendie')
    expect(screen.queryByRole('button', { name: T.proposition.bouton })).toBeNull()
    expect(screen.getByText(T.proposition.sinistre.sansConstat)).toBeInTheDocument()
  }, 60_000)

  it('un nouveau signalement repart sans réponse', async () => {
    rendre()
    await signaler({ type: SINISTRE })
    choisir('incendie')
    fireEvent.click(screen.getByRole('button', { name: tq.autreSignalement }))
    await signaler({ type: SINISTRE })
    expect(within(carteSinistre()).getAllByRole('radio').map((r) => (r as HTMLInputElement).checked)).toEqual([false, false, false, false])
    expect(screen.queryByText(T.proposition.sinistre.sansConstat)).toBeNull()
  }, 60_000)
})

describe('rien n’est envoyé', () => {
  it('le modèle est chargé quand la carte s’affiche (fichier statique, sans donnée) ; ensuite, jusqu’au document créé, aucune requête', async () => {
    rendre()
    await signaler()
    await waitFor(() => expect(appelsModele()).toHaveLength(1))
    expect(appelsModele()[0].init).toEqual({ method: 'GET', credentials: 'omit', referrerPolicy: 'no-referrer' })
    const avant = appels.length

    await ouvrirOutil()
    fireEvent.click(screen.getByRole('button', { name: T.aide.commencer }))
    await titreEtape(0)
    fireEvent.change(screen.getByLabelText('Date du dégât des eaux'), { target: { value: '2026-12-01' } })
    suivant()
    await titreEtape(1)
    suivant()
    await titreEtape(2)
    fireEvent.change(screen.getByLabelText('Nom et prénom'), { target: { value: 'Camille Exemple' } })
    fireEvent.change(screen.getByLabelText('Mail'), { target: { value: 'camille@exemple.test' } })
    for (let n = 3; n < ETAPES_CONSTAT_DDE.length; n++) {
      suivant()
      await titreEtape(n)
    }
    fireEvent.change(screen.getByLabelText('Fait à'), { target: { value: 'Paris' } })
    fireEvent.click(screen.getByRole('button', { name: T.etapes.versDocument }))
    const lien = await screen.findByRole('link', { name: T.document.telecharger }, { timeout: 20_000 })

    expect(appels).toHaveLength(avant)
    expect(xhr).not.toHaveBeenCalled()
    expect(balise).not.toHaveBeenCalled()
    // Document remis par le navigateur lui-même : adresse locale, nom de fichier sans jeton, numéro ni nom.
    expect(lien).toHaveAttribute('href', 'blob:constat-exemple')
    expect(lien).toHaveAttribute('download', NOM_FICHIER_CONSTAT_DDE)
    const [blob] = (URL.createObjectURL as ReturnType<typeof vi.fn>).mock.calls[0] as [Blob]
    expect(blob.type).toBe('application/pdf')
    expect(blob.size).toBeGreaterThan(MODELE.byteLength)
    expect(screen.getByText(T.document.pret)).toBeInTheDocument()
    expect(screen.getByText(/C’est vous qui le transmettez : à votre assureur, à l’autre partie, et à Cabinet Exemple/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: T.effacement.bouton })).toBeInTheDocument()

    // Aucune valeur saisie dans la console (le suivi d'erreurs du navigateur la lit).
    const texte = JSON.stringify(journal)
    for (const valeur of ['Camille Exemple', 'camille@exemple.test', 'Marie', 'Durand', DESCRIPTION]) expect(texte).not.toContain(valeur)
  }, 120_000)

  it('modèle indisponible : message à l’écran, « Réessayer » ne redemande que le fichier statique, sans donnée', async () => {
    let coupe = true
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      appels.push({ url, init })
      if (url === CHEMIN_MODELE_CONSTAT_DDE) return coupe ? new Response('absent', { status: 503 }) : new Response(new Uint8Array(MODELE).buffer)
      if (url.startsWith('/api/vitfixsignal/similaires')) return json({ semblables: [] })
      return json(REPONSE_OK)
    }))
    rendre()
    await signaler()
    await ouvrirOutil()
    fireEvent.click(screen.getByRole('button', { name: T.aide.commencer }))
    for (let n = 1; n < ETAPES_CONSTAT_DDE.length; n++) {
      suivant()
      await titreEtape(n)
    }
    const avant = appels.length
    fireEvent.click(screen.getByRole('button', { name: T.etapes.versDocument }))
    expect(await screen.findByText(T.erreurs.modele)).toBeInTheDocument()
    coupe = false
    fireEvent.click(screen.getByRole('button', { name: T.erreurs.reessayer }))
    await screen.findByRole('link', { name: T.document.telecharger }, { timeout: 20_000 })
    const depuis = appels.slice(avant)
    expect(depuis.length).toBeGreaterThan(0)
    for (const appel of depuis) {
      expect(appel.url).toBe(CHEMIN_MODELE_CONSTAT_DDE)
      expect(appel.init).toEqual({ method: 'GET', credentials: 'omit', referrerPolicy: 'no-referrer' })
    }
  }, 120_000)
})

describe('neutralité : ce qui est pré-rempli', () => {
  it('l’adresse de l’immeuble, la case « copropriété » et la rubrique du syndic ; rien d’autre, rien du signalement', async () => {
    rendre()
    await signaler()
    await ouvrirOutil()
    expect(screen.getByText(/L’adresse de l’immeuble et les coordonnées de Cabinet Exemple sont déjà remplies/)).toBeInTheDocument()
    expect(screen.getByText(/Cabinet Exemple ne voit pas ce que vous écrivez dans le constat/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: T.aide.commencer }))
    await titreEtape(0)
    expect(screen.getByLabelText('Adresse complète du lieu du sinistre')).toHaveValue(COPRO.adresse)
    expect(screen.getByLabelText('D’un immeuble en copropriété')).toBeChecked()
    expect(screen.getByLabelText('Date du dégât des eaux')).toHaveValue('')
    suivant()
    await titreEtape(1)
    expect(screen.getByLabelText('Nom et adresse du syndic ou du gérant')).toHaveValue('Cabinet Exemple, 1 place Fictive, 75000 Paris')
    expect(screen.getByLabelText('Téléphone')).toHaveValue('')

    const interdits = ['Marie', 'Durand', '06 12 34 56 78', 'marie.durand@exemple.test', DESCRIPTION, 'B1C2D3E4', JETON, 'Cabinet Exemple']
    for (let n = 2; n < ETAPES_CONSTAT_DDE.length; n++) {
      suivant()
      await titreEtape(n)
      const main = screen.getByRole('main')
      for (const saisie of main.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')) {
        if (saisie instanceof HTMLInputElement && (saisie.type === 'radio' || saisie.type === 'checkbox')) expect(saisie.checked, `${ETAPES_CONSTAT_DDE[n].id} ${saisie.name}`).toBe(false)
        else expect(saisie.value, `${ETAPES_CONSTAT_DDE[n].id} ${saisie.name}`).toBe('')
      }
      // Ni le signalement ni le cabinet dans les étapes des parties, de la cause, de la nature, des signatures.
      for (const interdit of interdits) expect(main.textContent ?? '').not.toContain(interdit)
    }
    // Rien de modifié : rien n'est gardé sur l'appareil, pas même les trois rubriques pré-remplies.
    expect(clesOutil()).toEqual([])
  }, 120_000)

  it('une réponse à choix peut être retirée : la question redevient sans réponse', async () => {
    rendre()
    await signaler()
    await ouvrirOutil()
    fireEvent.click(screen.getByRole('button', { name: T.aide.commencer }))
    for (let n = 1; n <= 9; n++) {
      suivant()
      await titreEtape(n)
    }
    expect(ETAPES_CONSTAT_DDE[9].id).toBe('nature')
    expect(screen.queryByText('Canalisation')).toBeNull()
    fireEvent.click(screen.getByLabelText('Fuite sur canalisation'))
    const commune = screen.getByLabelText('Commune')
    const privative = screen.getByLabelText('Privative')
    expect(commune.compareDocumentPosition(privative) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(commune).not.toBeChecked()
    expect(privative).not.toBeChecked()
    fireEvent.click(privative)
    expect(JSON.parse(localStorage.getItem(CLE_BROUILLON_CONSTAT_DDE) ?? '{}').valeurs.canal1).toBe('privative')
    fireEvent.click(screen.getByRole('button', { name: `${T.etapes.retirerReponse} : Canalisation` }))
    expect(screen.getByLabelText('Commune')).toHaveFocus()
    expect(screen.getByLabelText('Commune')).not.toBeChecked()
    expect(screen.getByLabelText('Privative')).not.toBeChecked()
    expect(JSON.parse(localStorage.getItem(CLE_BROUILLON_CONSTAT_DDE) ?? '{}').valeurs.canal1).toBeUndefined()
  }, 120_000)
})

describe('enregistrement sur l’appareil et effacement', () => {
  it('réponses gardées hors du préfixe « fixit_ » ; « Effacer mes réponses » (à chaque étape) ne laisse aucune clé de l’outil', async () => {
    localStorage.setItem('fixit_devis', 'conserve')
    rendre()
    await signaler()
    expect(clesOutil()).toEqual([])
    await ouvrirOutil()
    // Lire les explications n'enregistre rien.
    expect(clesOutil()).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: T.aide.commencer }))
    await titreEtape(0)
    fireEvent.change(screen.getByLabelText('Date du dégât des eaux'), { target: { value: '2026-12-01' } })
    expect(clesOutil()).toEqual([CLE_BROUILLON_CONSTAT_DDE])
    expect(Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter((c) => c?.startsWith('fixit_'))).toEqual(['fixit_devis'])
    for (let n = 1; n < ETAPES_CONSTAT_DDE.length; n++) {
      expect(screen.getByRole('button', { name: T.effacement.bouton })).toBeInTheDocument()
      suivant()
      await titreEtape(n)
    }
    fireEvent.click(screen.getByRole('button', { name: T.effacement.bouton }))
    expect(screen.getByText(T.effacement.question)).toBeInTheDocument()
    expect(clesOutil()).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: T.effacement.confirmer }))
    expect(await screen.findByText(T.effacement.fait)).toBeInTheDocument()
    expect(clesOutil()).toEqual([])
    expect(localStorage.getItem('fixit_devis')).toBe('conserve')
    // Retour aux explications, outil vide : la date saisie a disparu.
    fireEvent.click(screen.getByRole('button', { name: T.aide.commencer }))
    await titreEtape(0)
    expect(screen.getByLabelText('Date du dégât des eaux')).toHaveValue('')
  }, 120_000)

  it('constat resté en cours : la page du QR code propose de le reprendre ou de l’effacer', async () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: { adresse: COPRO.adresse, A_nom: 'Camille Exemple' } })
    rendre()
    expect(await screen.findByRole('heading', { name: T.reprise.titre })).toBeInTheDocument()
    expect(screen.getByText(/gardées 30 jours au plus après votre dernière modification ; passé ce délai, elles sont effacées dès que vous rouvrez une page de signalement/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: T.reprise.reprendre }))
    const titreOutil = await screen.findByRole('heading', { name: T.aide.titre }, { timeout: 20_000 })
    await waitFor(() => expect(titreOutil).toHaveFocus())
    fireEvent.click(screen.getByRole('button', { name: T.aide.reprendre }))
    await titreEtape(2)
    expect(screen.getByLabelText('Nom et prénom')).toHaveValue('Camille Exemple')
  }, 60_000)

  it('reprendre le constat puis revenir : le signalement en cours de saisie n’est pas perdu, et rien n’est demandé au serveur', async () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: { A_nom: 'Camille Exemple' } })
    rendre()
    await screen.findByRole('heading', { name: T.reprise.titre })
    await waitFor(() => expect(appelsModele()).toHaveLength(1))
    fireEvent.change(screen.getByLabelText(tq.prenom), { target: { value: 'Marie' } })
    fireEvent.change(screen.getByLabelText(t.demandes.decrivez), { target: { value: DESCRIPTION } })
    const avant = appels.length
    fireEvent.click(screen.getByRole('button', { name: T.reprise.reprendre }))
    await screen.findByRole('heading', { name: T.aide.titre }, { timeout: 20_000 })
    // Le formulaire du signalement n'est plus à l'écran pendant l'outil (masqué, pas détruit).
    expect(screen.getByLabelText(tq.prenom)).not.toBeVisible()
    expect(screen.queryByRole('button', { name: tq.envoyer })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: T.aide.retourSignalement }))
    expect(screen.getByLabelText(tq.prenom)).toHaveValue('Marie')
    expect(screen.getByLabelText(t.demandes.decrivez)).toHaveValue(DESCRIPTION)
    expect(screen.getByRole('heading', { name: T.reprise.titre })).toBeInTheDocument()
    expect(appels).toHaveLength(avant)
  }, 60_000)

  it('« Effacer mes réponses » depuis la page du QR code : plus aucune clé pour ce QR code, la carte disparaît ; le constat d’un autre immeuble reste', async () => {
    const AUTRE = 'e'.repeat(32)
    enregistrerBrouillonConstatDde({ jeton: AUTRE, etape: 1, valeurs: { A_nom: 'Voisin Fictif' } })
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: { A_nom: 'Camille Exemple' } })
    rendre()
    await screen.findByRole('heading', { name: T.reprise.titre })
    fireEvent.click(screen.getByRole('button', { name: T.reprise.effacer }))
    fireEvent.click(screen.getByRole('button', { name: T.effacement.confirmer }))
    await waitFor(() => expect(screen.queryByRole('heading', { name: T.reprise.titre })).toBeNull())
    expect(clesOutil()).toEqual([cleBrouillonConstatDde(AUTRE)])
  })

  it('appareil qui refuse l’effacement : la carte reste, la personne est prévenue', async () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: { A_nom: 'Camille Exemple' } })
    rendre()
    await screen.findByRole('heading', { name: T.reprise.titre })
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new DOMException('refus', 'SecurityError') })
    fireEvent.click(screen.getByRole('button', { name: T.reprise.effacer }))
    fireEvent.click(screen.getByRole('button', { name: T.effacement.confirmer }))
    expect(await screen.findByText(T.effacement.incomplet)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: T.reprise.titre })).toBeInTheDocument()
    expect(clesOutil()).toEqual([CLE_BROUILLON_CONSTAT_DDE])
  })

  it('plus de 30 jours après la dernière modification : retiré à l’ouverture de la page (constats des autres QR codes compris), même si le cabinet a désactivé la proposition', async () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: { A_nom: 'Camille Exemple' } }, Date.now() - 31 * JOUR)
    enregistrerBrouillonConstatDde({ jeton: 'd'.repeat(32), etape: 2, valeurs: { A_nom: 'Voisin Fictif' } }, Date.now() - 40 * JOUR)
    expect(clesOutil()).toHaveLength(2)
    rendre({ constat: null })
    await waitFor(() => expect(clesOutil()).toEqual([]))
    expect(screen.queryByRole('heading', { name: T.reprise.titre })).toBeNull()
  })

  it('constat récent mais proposition désactivée, ou commencé depuis un autre QR code : pas de carte de reprise', async () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: { A_nom: 'Camille Exemple' } })
    const { unmount } = rendre({ constat: null })
    await screen.findAllByRole('heading', { name: tq.titre })
    expect(screen.queryByRole('heading', { name: T.reprise.titre })).toBeNull()
    unmount()
    localStorage.clear()
    enregistrerBrouillonConstatDde({ jeton: 'f'.repeat(32), etape: 2, valeurs: { A_nom: 'Camille Exemple' } })
    rendre()
    await screen.findAllByRole('heading', { name: tq.titre })
    expect(screen.queryByRole('heading', { name: T.reprise.titre })).toBeNull()
  })
})

describe('logo du cabinet sur la page du constat', () => {
  it('accord enregistré : le logo reste au-dessus de l’outil, accompagné de la mention sur le rôle du cabinet', async () => {
    const { container } = rendre({ constat: { ...CONSTAT, logo: true }, logo: LOGO })
    await signaler()
    await ouvrirOutil()
    expect(screen.getByRole('img', { name: 'Cabinet Exemple' })).toBeInTheDocument()
    const mention = container.querySelector('[data-mention-logo]')
    expect(mention?.textContent).toBe('Outil mis à disposition par Cabinet Exemple, qui gère l’immeuble. Cabinet Exemple ne remplit pas le constat, ne le vérifie pas, ne le signe pas et n’en reçoit pas copie. Son logo ne vaut ni accord ni avis sur les causes du sinistre.')
  }, 60_000)

  it('sans accord : pas de logo au-dessus de l’outil (ni mention) ; il revient avec la page de signalement', async () => {
    const { container } = rendre({ constat: CONSTAT, logo: LOGO })
    expect(screen.getByRole('img', { name: 'Cabinet Exemple' })).toBeInTheDocument()
    await signaler()
    expect(screen.getByRole('img', { name: 'Cabinet Exemple' })).toBeInTheDocument()
    await ouvrirOutil()
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('[data-mention-logo]')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: T.aide.retour }))
    expect(await screen.findByRole('img', { name: 'Cabinet Exemple' })).toBeInTheDocument()
    expect(proposition()).not.toBeNull()
  }, 60_000)
})
