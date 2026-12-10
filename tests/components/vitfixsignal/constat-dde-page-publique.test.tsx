// tests/components/vitfixsignal/constat-dde-page-publique.test.tsx
//
// Proposition du constat amiable dégât des eaux sur la page publique du QR code (décision du 07/12/2026 ; conditions
// de la relecture juridique du même jour, section 5) :
//   - la carte ne s'affiche que si les quatre conditions sont réunies (français, logement, plomberie ou dégât des eaux,
//     cabinet qui l'a activée) ;
//   - RIEN n'est envoyé : le modèle (fichier statique, sans donnée) est chargé quand la carte s'affiche, puis l'outil
//     n'émet plus aucune requête, jusqu'au document créé ;
//   - seules l'adresse de l'immeuble, la case « copropriété » et la rubrique du syndic sont pré-remplies ; rien du
//     signalement n'est recopié ; rien n'est pré-coché, hors des déductions de l'origine choisie par le résident (cause
//     chez l'autre partie, date des signatures) ; une réponse peut être retirée ;
//   - réponses gardées sur l'appareil, hors du préfixe « fixit_ », un constat par QR code ; « Effacer mes réponses » ne
//     laisse aucune clé pour ce QR code ; 30 jours après la dernière modification : retirées à l'ouverture de la page ;
//   - le titre de l'outil reçoit le focus à son ouverture ;
//   - la preuve de signalement rendue au dépôt part avec la première réponse du constat ; outil ouvert sans réponse :
//     rien n'est écrit, aucune carte de reprise ; origine inconnue : aucune carte (corrections du 10/12/2026) ;
// Depuis le plan Signal'Eau du 09/12/2026 (tâche 12), l'outil ouvert est celui des écrans Signal'Eau : accueil
// « D'où vient l'eau ? », puis les étapes de lib/vitfixsignal/signaleau/modele.ts (origine « De chez un voisin » ici).
//   - le logo du cabinet ne reste au-dessus de l'outil que s'il l'a accordé, avec la mention sur son rôle ;
//   - aucune valeur saisie dans la console.
// Données fictives ; la page serveur est testée à part (elle transmet le réglage lu, ou rien).

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import AppSignalementQr from '@/components/vitfixsignal/AppSignalementQr'
import { TEXTES_SIGNALEMENT_QR } from '@/lib/vitfixsignal/textes'
import { remplir, textesCopro } from '@/lib/coproprietaire/textes'
import { dateHeureLienConstatQr } from '@/lib/vitfixsignal/constat-dde/annulation-lien'
import { CHEMIN_MODELE_CONSTAT_DDE, oublierModeleConstatDde } from '@/lib/vitfixsignal/constat-dde/modele'
import { NOM_FICHIER_CONSTAT_DDE } from '@/lib/vitfixsignal/constat-dde/pdf'
import {
  PREFIXE_CLES_CONSTAT_DDE, cleBrouillonConstatDde, enregistrerBrouillonConstatDde,
} from '@/lib/vitfixsignal/constat-dde/stockage'
import { TEXTES_CONSTAT_DDE as T } from '@/lib/vitfixsignal/constat-dde/textes'
import { ORIGINES_SIGNALEAU, etapesSignalEau } from '@/lib/vitfixsignal/signaleau/modele'
import { TEXTES_SIGNALEAU as TS } from '@/lib/vitfixsignal/signaleau/textes'

const tq = TEXTES_SIGNALEMENT_QR.fr
const t = textesCopro('fr')
const JETON = '0123456789abcdef0123456789abcdef'
const CLE_BROUILLON_CONSTAT_DDE = cleBrouillonConstatDde(JETON)
const PLOMBERIE = 'Plomberie (fuite, colonne, robinetterie)'
const DEGAT_DES_EAUX = 'Dégât des eaux (fuite, inondation)'
const AUTRE_SINISTRE = 'Incendie ou autre sinistre (bris de glace, tempête…)'
const COPRO = { nom: 'Résidence Les Tilleuls', adresse: '12 rue Fictive, 75000 Paris' }
const CONSTAT = {
  cabinetNom: 'Cabinet Exemple', cabinetAdresse: '1 place Fictive, 75000 Paris', logo: false, couleurPrincipale: null, couleurAccent: null, lien: false,
  devis: false,
}
const LOGO = { src: '/api/vitfixsignal/logo/cabinet-exemple/?v=0123456789abcdef', alt: 'Cabinet Exemple', largeur: 800, hauteur: 296 }
const DESCRIPTION = 'Fuite sous l’évier de la cuisine depuis ce matin'
const MODELE = readFileSync(join(process.cwd(), 'public', CHEMIN_MODELE_CONSTAT_DDE))
const JOUR = 24 * 60 * 60 * 1000

type Appel = { url: string; init?: RequestInit }
let appels: Appel[] = []
const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'content-type': 'application/json' } })
const REPONSE_OK = { signalement: { id: 'b1c2d3e4-0000-4000-8000-000000000000', numero: 'B1C2D3E4', creeLe: '2026-12-07T14:05:00.000Z', emailEnvoye: true } }
/** Preuve de signalement de forme valable (sa signature n'est vérifiée que par le serveur). */
const PREUVE = `11111111-2222-4333-8444-555555555555.66666666-7777-4888-8999-aaaaaaaaaaaa.4102444800.${'a'.repeat(64)}`
/** Réponse du serveur au dépôt ; certains tests y ajoutent la preuve du constat. */
let reponseDepot: object = REPONSE_OK
/** Constat commencé (origine choisie) : seul un constat commencé est proposé à la reprise. */
const COMMENCE = { origin: 'voisin', me: 'A' }
/** Lien d'invitation de l'autre partie en cours (Signal'Eau, tâche 13). */
const LIEN = {
  id: '11111111-2222-4333-8444-555555555555', suivi: 'd'.repeat(64), role: 'voisin' as const, partie: 'B' as const,
  jeton: 'e'.repeat(64), creeLe: '2026-12-09T10:00:00.000Z', expireLe: '2027-01-08T09:00:00.000Z',
}
/** Réponse de la route de suivi à l'annulation du lien ; 'coupe' : réseau coupé. Nombre de clés de l'outil à l'appel. */
let suiviLien: 'annule' | 'coupe' = 'annule'
let clesALAnnulation: number | null = null

const xhr = vi.fn()
const balise = vi.fn(() => true)
const consoleEspionnee = ['log', 'info', 'warn', 'error', 'debug'] as const
let journal: unknown[][] = []

beforeEach(() => {
  appels = []
  journal = []
  reponseDepot = REPONSE_OK
  suiviLien = 'annule'
  clesALAnnulation = null
  localStorage.clear()
  sessionStorage.clear()
  oublierModeleConstatDde()
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    appels.push({ url, init })
    if (url === CHEMIN_MODELE_CONSTAT_DDE) return new Response(MODELE.buffer.slice(MODELE.byteOffset, MODELE.byteOffset + MODELE.byteLength) as ArrayBuffer)
    if (url.startsWith('/api/vitfixsignal/similaires')) return json({ semblables: [] })
    if (url === '/api/vitfixsignal/constat/suivi') {
      clesALAnnulation = clesOutil().length
      if (suiviLien === 'coupe') throw new TypeError('Failed to fetch')
      return json({ etat: 'annule' })
    }
    return json(reponseDepot)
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

/** Étapes du constat pour l'origine choisie dans ces tests (« De chez un voisin ») ; la dernière est le récapitulatif. */
const ETAPES = etapesSignalEau({ origin: 'voisin', me: 'A' })
const RECAP = ETAPES.length - 1
const ACCUEIL_OUTIL = `${TS.accueil.titre} ${TS.accueil.titreAccent}`

/** Ouvre l'outil depuis la proposition et attend son accueil, dont le titre reçoit le focus. */
async function ouvrirOutil() {
  fireEvent.click(screen.getByRole('button', { name: T.proposition.bouton }))
  const titreOutil = await screen.findByRole('heading', { name: ACCUEIL_OUTIL }, { timeout: 20_000 })
  await waitFor(() => expect(titreOutil).toHaveFocus())
}
const suivant = () => fireEvent.click(screen.getByRole('button', { name: T.etapes.suivant }))
const titreEtape = (n: number) => screen.findByRole('heading', { name: ETAPES[n].titre })
/** « D'où vient l'eau ? » : de chez un voisin ; attend la première étape. */
async function commencer() {
  fireEvent.click(screen.getByRole('button', { name: ORIGINES_SIGNALEAU.voisin.titre }))
  await titreEtape(0)
}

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

  it('plomberie : le texte et le bouton directement, sans question ni phrase sur l’incendie', async () => {
    rendre()
    await signaler({ type: PLOMBERIE })
    const carte = (proposition() as HTMLElement).closest('section') as HTMLElement
    expect(within(carte).queryByRole('group')).toBeNull()
    expect(within(carte).getByText(T.proposition.texte)).toBeInTheDocument()
    expect(within(carte).getByRole('button', { name: T.proposition.bouton })).toBeInTheDocument()
    expect(carte.textContent).not.toMatch(/incendie/i)
  }, 60_000)
})

// Demande du 09/12/2026 : la liste « Quel est le type de problème ? » sépare le dégât des eaux des autres sinistres
// (incendie, bris de glace…), pour qui le constat amiable dégât des eaux ne convient pas. Plus de question dans la carte.
describe('liste du formulaire : dégât des eaux séparé des autres sinistres', () => {
  it('les deux lignes sont proposées, l’ancienne « Sinistre (dégât des eaux, incendie) » ne l’est plus', () => {
    rendre()
    const liste = screen.getByLabelText(t.demandes.typeProbleme)
    expect(within(liste).getByRole('option', { name: DEGAT_DES_EAUX })).toBeInTheDocument()
    expect(within(liste).getByRole('option', { name: AUTRE_SINISTRE })).toBeInTheDocument()
    expect(within(liste).queryByRole('option', { name: 'Sinistre (dégât des eaux, incendie)' })).toBeNull()
  })

  it('« dégât des eaux » : la carte et le bouton directement, le modèle est chargé, l’outil s’ouvre', async () => {
    rendre()
    await signaler({ type: DEGAT_DES_EAUX })
    const carte = (proposition() as HTMLElement).closest('section') as HTMLElement
    expect(within(carte).queryByRole('group')).toBeNull()
    expect(within(carte).getByText(T.proposition.texte)).toBeInTheDocument()
    expect(within(carte).getByText(/Ce signalement prévient Cabinet Exemple\. Il ne remplace pas la déclaration à votre propre assureur/)).toBeInTheDocument()
    await waitFor(() => expect(appelsModele()).toHaveLength(1))
    await ouvrirOutil()
  }, 60_000)

  it('« incendie ou autre sinistre » : aucune carte, rien de chargé', async () => {
    rendre()
    await signaler({ type: AUTRE_SINISTRE })
    expect(proposition()).toBeNull()
    expect(screen.queryByRole('button', { name: T.proposition.bouton })).toBeNull()
    expect(appelsModele()).toEqual([])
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
    await commencer()
    fireEvent.change(screen.getByLabelText('Date du sinistre'), { target: { value: '2026-12-01' } })
    suivant()
    await titreEtape(1)
    suivant()
    await titreEtape(2)
    fireEvent.change(screen.getByLabelText('Nom et prénom'), { target: { value: 'Camille Exemple' } })
    fireEvent.change(screen.getByLabelText('Adresse e-mail'), { target: { value: 'camille@exemple.test' } })
    for (let n = 3; n <= RECAP; n++) {
      suivant()
      await titreEtape(n)
      if (ETAPES[n].cle === 'sign') fireEvent.change(screen.getByLabelText('Fait à'), { target: { value: 'Paris' } })
    }
    fireEvent.click(screen.getByRole('button', { name: TS.fin.creer }))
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
    expect(screen.getByText(TS.fin.pret)).toBeInTheDocument()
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
    await commencer()
    for (let n = 1; n <= RECAP; n++) {
      suivant()
      await titreEtape(n)
    }
    const avant = appels.length
    fireEvent.click(screen.getByRole('button', { name: TS.fin.creer }))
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
    expect(screen.getByText(/Cabinet Exemple ne voit ce que vous écrivez dans le constat que si vous le lui remettez/)).toBeInTheDocument()
    // Lire l'accueil n'enregistre rien (aucune preuve de signalement reçue ici).
    expect(clesOutil()).toEqual([])
    await commencer()
    expect(screen.getByLabelText('Adresse (numéro et rue)')).toHaveValue(COPRO.adresse)
    expect(screen.getByLabelText('Immeuble en copropriété')).toBeChecked()
    expect(screen.getByLabelText('Date du sinistre')).toHaveValue('')
    suivant()
    await titreEtape(1)
    expect(screen.getByLabelText('Nom')).toHaveValue('Cabinet Exemple')
    expect(screen.getByLabelText('Adresse')).toHaveValue('1 place Fictive, 75000 Paris')
    expect(screen.getByLabelText('Téléphone')).toHaveValue('')

    // Déductions de l'origine choisie par le résident (« De chez un voisin ») : la fuite vient de chez B, date des signatures.
    const deduites = ['c_orig', 'sig_date']
    const deduite = (nom: string) => deduites.some((d) => nom === d || nom.endsWith(`-${d}`))
    const interdits = ['Marie', 'Durand', '06 12 34 56 78', 'marie.durand@exemple.test', DESCRIPTION, 'B1C2D3E4', JETON, 'Cabinet Exemple']
    for (let n = 2; n < RECAP; n++) {
      suivant()
      await titreEtape(n)
      const main = screen.getByRole('main')
      for (const saisie of main.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')) {
        if (deduite(saisie.name)) continue
        if (saisie instanceof HTMLInputElement && (saisie.type === 'radio' || saisie.type === 'checkbox')) expect(saisie.checked, `${ETAPES[n].cle} ${saisie.name}`).toBe(false)
        else expect(saisie.value, `${ETAPES[n].cle} ${saisie.name}`).toBe('')
      }
      // Ni le signalement ni le cabinet dans les étapes des parties, de la cause, de la nature, des signatures.
      for (const interdit of interdits) expect(main.textContent ?? '').not.toContain(interdit)
    }
    // Gardé sur l'appareil après le choix de l'origine : les réponses de départ et les déductions de ce choix, rien d'autre.
    expect(clesOutil()).toEqual([CLE_BROUILLON_CONSTAT_DDE])
    const gardees = JSON.parse(localStorage.getItem(CLE_BROUILLON_CONSTAT_DDE) ?? '{}').valeurs
    expect(Object.keys(gardees).sort((a, b) => a.localeCompare(b))).toEqual(['c_orig', 'me', 'origin', 's_adr', 's_type', 'sig_date', 'syn_adr', 'syn_nom'])
  }, 120_000)

  it('une réponse à choix peut être retirée : la question redevient sans réponse', async () => {
    rendre()
    await signaler()
    await ouvrirOutil()
    await commencer()
    const nature = ETAPES.findIndex((e) => e.cle === 'nature')
    for (let n = 1; n <= nature; n++) {
      suivant()
      await titreEtape(n)
    }
    expect(screen.queryByLabelText('Commune')).toBeNull()
    fireEvent.click(screen.getByLabelText('Canalisation'))
    const commune = screen.getByLabelText('Commune')
    const privative = screen.getByLabelText('Privative')
    expect(commune.compareDocumentPosition(privative) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(commune).not.toBeChecked()
    expect(privative).not.toBeChecked()
    fireEvent.click(privative)
    expect(JSON.parse(localStorage.getItem(CLE_BROUILLON_CONSTAT_DDE) ?? '{}').valeurs.n_canal_t).toBe('privative')
    fireEvent.click(screen.getByRole('button', { name: `${T.etapes.retirerReponse} : Canalisation` }))
    expect(screen.getByLabelText('Commune')).toHaveFocus()
    expect(screen.getByLabelText('Commune')).not.toBeChecked()
    expect(screen.getByLabelText('Privative')).not.toBeChecked()
    expect(JSON.parse(localStorage.getItem(CLE_BROUILLON_CONSTAT_DDE) ?? '{}').valeurs.n_canal_t).toBeUndefined()
  }, 120_000)
})

describe('enregistrement sur l’appareil et effacement', () => {
  it('réponses gardées hors du préfixe « fixit_ » ; « Effacer mes réponses » (à chaque étape) ne laisse aucune clé de l’outil', async () => {
    localStorage.setItem('fixit_devis', 'conserve')
    rendre()
    await signaler()
    expect(clesOutil()).toEqual([])
    await ouvrirOutil()
    // Lire l'accueil de l'outil n'enregistre rien.
    expect(clesOutil()).toEqual([])
    await commencer()
    fireEvent.change(screen.getByLabelText('Date du sinistre'), { target: { value: '2026-12-01' } })
    expect(clesOutil()).toEqual([CLE_BROUILLON_CONSTAT_DDE])
    expect(Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter((c) => c?.startsWith('fixit_'))).toEqual(['fixit_devis'])
    for (let n = 1; n <= RECAP; n++) {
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
    // Retour à l'accueil de l'outil, outil vide : la date saisie a disparu.
    await commencer()
    expect(screen.getByLabelText('Date du sinistre')).toHaveValue('')
  }, 120_000)

  it('dépôt qui porte une preuve : outil ouvert sans réponse, rien n’est écrit et aucune carte de reprise ensuite', async () => {
    reponseDepot = { ...REPONSE_OK, constatDde: { preuve: PREUVE } }
    const { unmount } = rendre()
    await signaler()
    await ouvrirOutil()
    expect(clesOutil()).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: T.aide.retour }))
    fireEvent.click(screen.getByRole('button', { name: tq.autreSignalement }))
    await screen.findAllByRole('heading', { name: tq.titre })
    expect(screen.queryByRole('heading', { name: T.reprise.titre })).toBeNull()
    // Page rouverte : toujours pas de carte, rien sur l'appareil.
    unmount()
    rendre()
    await screen.findAllByRole('heading', { name: tq.titre })
    expect(screen.queryByRole('heading', { name: T.reprise.titre })).toBeNull()
    expect(clesOutil()).toEqual([])
  }, 60_000)

  it('dépôt qui porte une preuve : elle part avec la première réponse du constat (chaîne serveur → page → outil → appareil)', async () => {
    reponseDepot = { ...REPONSE_OK, constatDde: { preuve: PREUVE } }
    rendre()
    await signaler()
    await ouvrirOutil()
    await commencer()
    const garde = JSON.parse(localStorage.getItem(CLE_BROUILLON_CONSTAT_DDE) ?? '{}')
    expect(garde.preuve).toBe(PREUVE)
    expect(garde.valeurs.origin).toBe('voisin')
    // Constat commencé : la page propose de le reprendre.
    fireEvent.click(screen.getByRole('button', { name: T.etapes.precedent }))
    fireEvent.click(screen.getByRole('button', { name: T.aide.retour }))
    fireEvent.click(screen.getByRole('button', { name: tq.autreSignalement }))
    expect(await screen.findByRole('heading', { name: T.reprise.titre })).toBeInTheDocument()
  }, 60_000)

  it('origine inconnue dans le brouillon (donnée altérée) : aucune carte de reprise', async () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: { origin: 'bidon', me: 'A', a_nom: 'Camille Exemple' } })
    rendre()
    await screen.findAllByRole('heading', { name: tq.titre })
    expect(screen.queryByRole('heading', { name: T.reprise.titre })).toBeNull()
  })

  it('« Effacer mes réponses » dans l’outil, puis retour et réouverture : la carte de reprise ne revient pas', async () => {
    reponseDepot = { ...REPONSE_OK, constatDde: { preuve: PREUVE } }
    rendre()
    await signaler()
    await ouvrirOutil()
    await commencer()
    fireEvent.change(screen.getByLabelText('Date du sinistre'), { target: { value: '2026-12-01' } })
    fireEvent.click(screen.getByRole('button', { name: T.effacement.bouton }))
    fireEvent.click(screen.getByRole('button', { name: T.effacement.confirmer }))
    expect(clesOutil()).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: T.aide.retour }))
    await ouvrirOutil()
    expect(screen.queryByRole('button', { name: TS.accueil.reprendre })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: T.aide.retour }))
    fireEvent.click(screen.getByRole('button', { name: tq.autreSignalement }))
    await screen.findAllByRole('heading', { name: tq.titre })
    expect(screen.queryByRole('heading', { name: T.reprise.titre })).toBeNull()
  }, 60_000)

  it('constat resté en cours : la page du QR code propose de le reprendre ou de l’effacer', async () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: { s_adr: COPRO.adresse, origin: 'voisin', me: 'A', a_nom: 'Camille Exemple' } })
    rendre()
    expect(await screen.findByRole('heading', { name: T.reprise.titre })).toBeInTheDocument()
    expect(screen.getByText(/gardées 30 jours au plus après votre dernière modification ; passé ce délai, elles sont effacées dès que vous rouvrez une page de signalement/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: T.reprise.reprendre }))
    const titreOutil = await screen.findByRole('heading', { name: ACCUEIL_OUTIL }, { timeout: 20_000 })
    await waitFor(() => expect(titreOutil).toHaveFocus())
    fireEvent.click(screen.getByRole('button', { name: TS.accueil.reprendre }))
    await titreEtape(2)
    expect(screen.getByLabelText('Nom et prénom')).toHaveValue('Camille Exemple')
  }, 60_000)

  it('reprendre le constat puis revenir : le signalement en cours de saisie n’est pas perdu, et rien n’est demandé au serveur', async () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: { ...COMMENCE, a_nom: 'Camille Exemple' } })
    rendre()
    await screen.findByRole('heading', { name: T.reprise.titre })
    await waitFor(() => expect(appelsModele()).toHaveLength(1))
    fireEvent.change(screen.getByLabelText(tq.prenom), { target: { value: 'Marie' } })
    fireEvent.change(screen.getByLabelText(t.demandes.decrivez), { target: { value: DESCRIPTION } })
    const avant = appels.length
    fireEvent.click(screen.getByRole('button', { name: T.reprise.reprendre }))
    await screen.findByRole('heading', { name: ACCUEIL_OUTIL }, { timeout: 20_000 })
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
    enregistrerBrouillonConstatDde({ jeton: AUTRE, etape: 1, valeurs: { ...COMMENCE, a_nom: 'Voisin Fictif' } })
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: { ...COMMENCE, a_nom: 'Camille Exemple' } })
    rendre()
    await screen.findByRole('heading', { name: T.reprise.titre })
    fireEvent.click(screen.getByRole('button', { name: T.reprise.effacer }))
    fireEvent.click(screen.getByRole('button', { name: T.effacement.confirmer }))
    await waitFor(() => expect(screen.queryByRole('heading', { name: T.reprise.titre })).toBeNull())
    expect(clesOutil()).toEqual([cleBrouillonConstatDde(AUTRE)])
  })

  it('« Effacer » depuis la page avec un lien en cours : la question l’annonce ; le lien est annulé, PUIS le brouillon effacé', async () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: { ...COMMENCE, a_nom: 'Camille Exemple' }, lien: LIEN })
    rendre()
    await screen.findByRole('heading', { name: T.reprise.titre })
    fireEvent.click(screen.getByRole('button', { name: T.reprise.effacer }))
    expect(screen.getByText(T.lienEnCours.effacement)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: T.effacement.confirmer }))
    await waitFor(() => expect(screen.queryByRole('heading', { name: T.reprise.titre })).toBeNull())
    const annulations = appels.filter((a) => a.url === '/api/vitfixsignal/constat/suivi')
    expect(annulations).toHaveLength(1)
    expect(JSON.parse(String(annulations[0].init?.body))).toEqual({ id: LIEN.id, suivi: LIEN.suivi, action: 'annuler' })
    expect(annulations[0].init).toMatchObject({ method: 'POST', credentials: 'omit', cache: 'no-store' })
    // Le brouillon était encore là quand l'annulation est partie ; il n'y est plus ensuite.
    expect(clesALAnnulation).toBe(1)
    expect(clesOutil()).toEqual([])
    expect(screen.queryByText(remplir(T.lienEnCours.annulationEchouee, { echeance: dateHeureLienConstatQr(LIEN.expireLe) }))).toBeNull()
  })

  it('« Effacer » depuis la page, réseau coupé : brouillon effacé quand même, l’échec est dit avec l’échéance du lien', async () => {
    suiviLien = 'coupe'
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: { ...COMMENCE, a_nom: 'Camille Exemple' }, lien: LIEN })
    rendre()
    await screen.findByRole('heading', { name: T.reprise.titre })
    fireEvent.click(screen.getByRole('button', { name: T.reprise.effacer }))
    fireEvent.click(screen.getByRole('button', { name: T.effacement.confirmer }))
    expect(await screen.findByText(remplir(T.lienEnCours.annulationEchouee, { echeance: dateHeureLienConstatQr(LIEN.expireLe) }))).toBeInTheDocument()
    expect(clesOutil()).toEqual([])
    expect(screen.queryByRole('heading', { name: T.reprise.titre })).toBeNull()
  })

  it('« Effacer » depuis la page sans lien : aucune requête, rien d’annoncé', async () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: { ...COMMENCE, a_nom: 'Camille Exemple' } })
    rendre()
    await screen.findByRole('heading', { name: T.reprise.titre })
    fireEvent.click(screen.getByRole('button', { name: T.reprise.effacer }))
    expect(screen.queryByText(T.lienEnCours.effacement)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: T.effacement.confirmer }))
    await waitFor(() => expect(screen.queryByRole('heading', { name: T.reprise.titre })).toBeNull())
    expect(appels.filter((a) => a.url === '/api/vitfixsignal/constat/suivi')).toHaveLength(0)
  })

  it('appareil qui refuse l’effacement : la carte reste, la personne est prévenue', async () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: { ...COMMENCE, a_nom: 'Camille Exemple' } })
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
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: { ...COMMENCE, a_nom: 'Camille Exemple' } }, Date.now() - 31 * JOUR)
    enregistrerBrouillonConstatDde({ jeton: 'd'.repeat(32), etape: 2, valeurs: { ...COMMENCE, a_nom: 'Voisin Fictif' } }, Date.now() - 40 * JOUR)
    expect(clesOutil()).toHaveLength(2)
    rendre({ constat: null })
    await waitFor(() => expect(clesOutil()).toEqual([]))
    expect(screen.queryByRole('heading', { name: T.reprise.titre })).toBeNull()
  })

  it('constat récent mais proposition désactivée, ou commencé depuis un autre QR code : pas de carte de reprise', async () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: { ...COMMENCE, a_nom: 'Camille Exemple' } })
    const { unmount } = rendre({ constat: null })
    await screen.findAllByRole('heading', { name: tq.titre })
    expect(screen.queryByRole('heading', { name: T.reprise.titre })).toBeNull()
    unmount()
    localStorage.clear()
    enregistrerBrouillonConstatDde({ jeton: 'f'.repeat(32), etape: 2, valeurs: { ...COMMENCE, a_nom: 'Camille Exemple' } })
    rendre()
    await screen.findAllByRole('heading', { name: tq.titre })
    expect(screen.queryByRole('heading', { name: T.reprise.titre })).toBeNull()
  })
})

// Revue finale de la branche (I2, décision 70) : la demande de devis est derrière un interrupteur du service, lu par la
// page serveur et passé par les props jusqu'à l'écran de fin.
describe('demande de devis : interrupteur du service', () => {
  /** Constat resté au récapitulatif, dommages déclarés par le résident, preuve de signalement valable gardée. */
  async function auRecapAvecDommages(devis: boolean) {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: RECAP, valeurs: { ...COMMENCE, s_adr: COPRO.adresse, a_nom: 'Camille Exemple', a_dom: 'oui' }, preuve: PREUVE })
    rendre({ constat: { ...CONSTAT, devis } })
    fireEvent.click(await screen.findByRole('button', { name: T.reprise.reprendre }))
    await screen.findByRole('heading', { name: ACCUEIL_OUTIL }, { timeout: 20_000 })
    fireEvent.click(screen.getByRole('button', { name: TS.accueil.reprendre }))
    await titreEtape(RECAP)
  }

  it('éteint (valeur par défaut du service) : la carte « Demander un devis » n’est pas proposée', async () => {
    await auRecapAvecDommages(false)
    expect(screen.queryByRole('button', { name: TS.devis.ouvrir })).toBeNull()
  }, 60_000)

  it('allumé : la carte est proposée, comme avant', async () => {
    await auRecapAvecDommages(true)
    expect(screen.getByRole('button', { name: TS.devis.ouvrir })).toBeInTheDocument()
  }, 60_000)
})

describe('logo du cabinet sur la page du constat', () => {
  it('accord enregistré : le logo reste au-dessus de l’outil, accompagné de la mention sur le rôle du cabinet', async () => {
    const { container } = rendre({ constat: { ...CONSTAT, logo: true }, logo: LOGO })
    await signaler()
    await ouvrirOutil()
    expect(screen.getByRole('img', { name: 'Cabinet Exemple' })).toBeInTheDocument()
    const mention = container.querySelector('[data-mention-logo]')
    expect(mention?.textContent).toBe('Outil mis à disposition par Cabinet Exemple, qui gère l’immeuble. Son logo n’est ni une signature, ni un accord, ni un avis sur ce qui est déclaré.')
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
