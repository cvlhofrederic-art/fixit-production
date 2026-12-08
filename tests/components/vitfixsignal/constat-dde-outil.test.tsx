// tests/components/vitfixsignal/constat-dde-outil.test.tsx
//
// Outil du constat amiable dégât des eaux, hors de la page (décision du 07/12/2026) :
//   - les signatures tracées partent dans le document, avec les réponses, et ne sont jamais enregistrées sur l'appareil ;
//   - « Modifier mes réponses » revient à la dernière étape et libère le document créé ;
//   - création impossible : texte fixe à l'écran, rien dans la console (aucune valeur saisie ne sort par une erreur) ;
//   - appareil qui refuse l'enregistrement : la personne est prévenue, l'outil continue ;
//   - copropriété sans adresse : l'explication ne promet que les coordonnées du cabinet ;
//   - lien de retour selon l'écran d'où l'outil a été ouvert ;
//   - corrections du 08/12/2026 : réponses coupées nommées à l'écran du document ; seule la modification d'une réponse
//     date le constat ; un constat par QR code ; signature redessinée au retour sur l'étape ; focus sur le titre.
// Modèle et remplissage du PDF simulés ici (ils ont leurs propres tests) ; données fictives.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

const simul = vi.hoisted(() => ({ modele: vi.fn(), remplir: vi.fn(), oublier: vi.fn() }))
vi.mock('@/lib/vitfixsignal/constat-dde/modele', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/vitfixsignal/constat-dde/modele')>()), chargerModeleConstatDde: simul.modele, oublierModeleConstatDde: simul.oublier,
}))
vi.mock('@/lib/vitfixsignal/constat-dde/pdf', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/vitfixsignal/constat-dde/pdf')>()), remplirConstatDde: simul.remplir,
}))

import OutilConstatDdeQr from '@/components/vitfixsignal/constat-dde/OutilConstatDdeQr'
import { ETAPES_CONSTAT_DDE } from '@/lib/vitfixsignal/constat-dde/formulaire'
import { cleBrouillonConstatDde, enregistrerBrouillonConstatDde, lireBrouillonConstatDde } from '@/lib/vitfixsignal/constat-dde/stockage'
import { TEXTES_CONSTAT_DDE as T } from '@/lib/vitfixsignal/constat-dde/textes'

const JETON = '0123456789abcdef0123456789abcdef'
const CLE_BROUILLON_CONSTAT_DDE = cleBrouillonConstatDde(JETON)
const JOUR = 24 * 60 * 60 * 1000
const dessine = vi.fn()

/** Image du navigateur simulée : « chargée » dès que sa source est posée (jsdom ne décode pas les images). */
class ImageSimulee {
  onload: (() => void) | null = null
  width = 4
  height = 4
  #src = ''
  get src() { return this.#src }
  set src(valeur: string) {
    this.#src = valeur
    this.onload?.()
  }
}
const DERNIERE = ETAPES_CONSTAT_DDE.length - 1
const SIGNATURE = 'data:image/png;base64,AAAA'
const MODELE = new ArrayBuffer(8)
const onRetour = vi.fn()
const onEfface = vi.fn()
let journal: unknown[][] = []

function rendre(sur: Partial<Parameters<typeof OutilConstatDdeQr>[0]> = {}) {
  return render(
    <OutilConstatDdeQr
      jeton={JETON} cabinetNom="Cabinet Exemple" cabinetAdresse="1 place Fictive, 75000 Paris" adresseImmeuble="12 rue Fictive, 75000 Paris"
      logoAffiche={false} retour="confirmation" onRetour={onRetour} onEfface={onEfface} {...sur}
    />,
  )
}

/** Constat resté à la dernière étape (signatures), repris depuis la page d'aide. */
function reprendreAuxSignatures(sur: Parameters<typeof rendre>[0] = {}) {
  enregistrerBrouillonConstatDde({ jeton: JETON, etape: DERNIERE, valeurs: { A_nom: 'Camille Exemple', faita: 'Paris' } })
  const rendu = rendre(sur)
  fireEvent.click(screen.getByRole('button', { name: T.aide.reprendre }))
  expect(screen.getByRole('heading', { name: ETAPES_CONSTAT_DDE[DERNIERE].titre })).toBeInTheDocument()
  return rendu
}

beforeEach(() => {
  vi.clearAllMocks()
  journal = []
  localStorage.clear()
  sessionStorage.clear()
  simul.modele.mockResolvedValue(MODELE)
  simul.remplir.mockResolvedValue({ octets: new Uint8Array([37, 80, 68, 70]), coupes: [] })
  vi.stubGlobal('Image', ImageSimulee)
  URL.createObjectURL = vi.fn(() => 'blob:constat-exemple')
  URL.revokeObjectURL = vi.fn()
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
  // jsdom ne dessine pas : un contexte 2D dont un pixel est tracé.
  const data = new Uint8ClampedArray(4 * 4 * 4)
  data[3] = 255
  const contexte = new Proxy({ getImageData: () => ({ data }), drawImage: dessine } as Record<string, unknown>, { get: (cible, cle) => (cle in cible ? cible[cle as string] : () => undefined), set: () => true })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => contexte) as unknown as HTMLCanvasElement['getContext'])
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(SIGNATURE)
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 4, height: 4 } as DOMRect)
  for (const niveau of ['log', 'info', 'warn', 'error', 'debug'] as const) vi.spyOn(console, niveau).mockImplementation((...args: unknown[]) => { journal.push(args) })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('signatures et document', () => {
  it('la signature tracée part dans le document avec les réponses ; elle n’est jamais enregistrée sur l’appareil', async () => {
    reprendreAuxSignatures()
    const zone = screen.getByRole('img', { name: 'Zone de signature de la partie A' })
    fireEvent.pointerDown(zone, { clientX: 1, clientY: 1, pointerId: 1 })
    fireEvent.pointerUp(zone, { pointerId: 1 })
    expect(screen.getByText(T.signature.signee)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: T.etapes.versDocument }))
    await screen.findByRole('link', { name: T.document.telecharger })
    expect(simul.remplir).toHaveBeenCalledTimes(1)
    expect(simul.remplir).toHaveBeenCalledWith(MODELE, { A_nom: 'Camille Exemple', faita: 'Paris' }, { A: SIGNATURE })
    expect(localStorage.getItem(CLE_BROUILLON_CONSTAT_DDE)).not.toContain('AAAA')
    expect(sessionStorage).toHaveLength(0)
  })

  it('retour sur l’étape des signatures (« Modifier mes réponses ») : la signature déjà tracée est redessinée dans sa zone', async () => {
    reprendreAuxSignatures()
    const zone = screen.getByRole('img', { name: 'Zone de signature de la partie A' })
    fireEvent.pointerDown(zone, { clientX: 1, clientY: 1, pointerId: 1 })
    fireEvent.pointerUp(zone, { pointerId: 1 })
    const images = () => dessine.mock.calls.map(([i]) => i).filter((i): i is ImageSimulee => i instanceof ImageSimulee)
    expect(images()).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: T.etapes.versDocument }))
    await screen.findByRole('link', { name: T.document.telecharger })
    fireEvent.click(screen.getByRole('button', { name: T.document.modifier }))
    expect(screen.getByText(T.signature.signee)).toBeInTheDocument()
    expect(images().map((i) => i.src)).toEqual([SIGNATURE])
  })

  it('réponses trop longues pour leur case : l’écran du document nomme les questions coupées', async () => {
    simul.remplir.mockResolvedValueOnce({ octets: new Uint8Array([37, 80, 68, 70]), coupes: ['A_assureur', 'rechqui'] })
    reprendreAuxSignatures()
    fireEvent.click(screen.getByRole('button', { name: T.etapes.versDocument }))
    await screen.findByRole('link', { name: T.document.telecharger })
    expect(screen.getByRole('alert')).toHaveTextContent('Certaines réponses sont trop longues pour leur case et sont coupées dans le document : « Partie A — assurance : Assureur », « Cause du dégât des eaux : Par qui ? ». Raccourcissez-les, ou complétez à la main après impression.')
    // Guillemets tenus à leur libellé par des espaces insécables : jamais un « seul en fin de ligne.
    expect(screen.getByRole('alert').textContent).toContain('« Partie A — assurance : Assureur », « Cause du dégât des eaux : Par qui ? »')
    // Document suivant sans réponse coupée : plus d'avertissement.
    fireEvent.click(screen.getByRole('button', { name: T.document.modifier }))
    fireEvent.click(screen.getByRole('button', { name: T.etapes.versDocument }))
    await screen.findByRole('link', { name: T.document.telecharger })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('« Modifier mes réponses » : retour à la dernière étape, le document créé est libéré', async () => {
    reprendreAuxSignatures()
    fireEvent.click(screen.getByRole('button', { name: T.etapes.versDocument }))
    await screen.findByRole('link', { name: T.document.telecharger })
    fireEvent.click(screen.getByRole('button', { name: T.document.modifier }))
    expect(screen.getByRole('heading', { name: ETAPES_CONSTAT_DDE[DERNIERE].titre })).toBeInTheDocument()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:constat-exemple')
    expect(screen.queryByRole('link', { name: T.document.telecharger })).toBeNull()
  })

  it('le document créé est libéré quand l’outil se ferme', async () => {
    const { unmount } = reprendreAuxSignatures()
    fireEvent.click(screen.getByRole('button', { name: T.etapes.versDocument }))
    await screen.findByRole('link', { name: T.document.telecharger })
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    unmount()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:constat-exemple')
  })

  it('création impossible : texte fixe à l’écran, « Réessayer », rien dans la console', async () => {
    simul.remplir.mockRejectedValueOnce(new Error('Camille Exemple : valeur refusée'))
    reprendreAuxSignatures()
    fireEvent.click(screen.getByRole('button', { name: T.etapes.versDocument }))
    expect(await screen.findByText(T.erreurs.creation)).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('valeur refusée')
    expect(journal).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: T.erreurs.reessayer }))
    await screen.findByRole('link', { name: T.document.telecharger })
    expect(simul.remplir).toHaveBeenCalledTimes(2)
  })
})

describe('mention sur le rôle du cabinet', () => {
  const mentions = (container: HTMLElement) => [...container.querySelectorAll('[data-mention-logo]')].map((e) => e.textContent)
  const MENTION = 'Outil mis à disposition par Cabinet Exemple, qui gère l’immeuble. Cabinet Exemple ne remplit pas le constat, ne le vérifie pas, ne le signe pas et n’en reçoit pas copie. Son logo ne vaut ni accord ni avis sur les causes du sinistre.'

  it('logo affiché : la mention l’accompagne sur chaque écran de l’outil (explications, questions, document)', async () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: DERNIERE, valeurs: { faita: 'Paris' } })
    const { container } = rendre({ logoAffiche: true })
    expect(mentions(container)).toEqual([MENTION])
    fireEvent.click(screen.getByRole('button', { name: T.aide.reprendre }))
    expect(mentions(container)).toEqual([MENTION])
    fireEvent.click(screen.getByRole('button', { name: T.etapes.versDocument }))
    await screen.findByRole('link', { name: T.document.telecharger })
    expect(mentions(container)).toEqual([MENTION])
  })

  it('logo non affiché : aucune mention de logo, sur aucun écran', async () => {
    const { container } = reprendreAuxSignatures()
    expect(mentions(container)).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: T.etapes.versDocument }))
    await screen.findByRole('link', { name: T.document.telecharger })
    expect(mentions(container)).toEqual([])
  })
})

describe('durée de garde : seule la modification d’une réponse date le constat', () => {
  it('reprendre le constat et changer d’étape ne repoussent pas son effacement ; modifier une réponse, si', () => {
    const debut = Date.now() - 20 * JOUR
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: DERNIERE, valeurs: { faita: 'Paris' } }, debut)
    rendre()
    fireEvent.click(screen.getByRole('button', { name: T.aide.reprendre }))
    expect(lireBrouillonConstatDde(JETON)).toMatchObject({ etape: DERNIERE, modifieLe: debut })
    fireEvent.click(screen.getByRole('button', { name: T.etapes.precedent }))
    expect(lireBrouillonConstatDde(JETON)).toMatchObject({ etape: DERNIERE - 1, modifieLe: debut })
    fireEvent.click(screen.getByRole('button', { name: T.etapes.suivant }))
    fireEvent.change(screen.getByLabelText('Fait à'), { target: { value: 'Lyon' } })
    const apres = lireBrouillonConstatDde(JETON)
    expect(apres?.valeurs).toEqual({ faita: 'Lyon' })
    expect(apres?.modifieLe).toBeGreaterThan(debut + 19 * JOUR)
  })

  it('parcourir les étapes sans rien modifier n’enregistre rien : pas de constat « en cours »', () => {
    rendre()
    fireEvent.click(screen.getByRole('button', { name: T.aide.commencer }))
    fireEvent.click(screen.getByRole('button', { name: T.etapes.suivant }))
    fireEvent.click(screen.getByRole('button', { name: T.etapes.precedent }))
    fireEvent.click(screen.getByRole('button', { name: T.etapes.retourAide }))
    expect(localStorage).toHaveLength(0)
    expect(screen.getByRole('button', { name: T.aide.commencer })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: T.effacement.bouton })).toBeNull()
  })

  it('un constat par QR code : celui d’un autre immeuble n’est ni repris, ni écrasé, ni effacé', () => {
    const AUTRE = 'f'.repeat(32)
    enregistrerBrouillonConstatDde({ jeton: AUTRE, etape: 3, valeurs: { adresse: 'Autre immeuble fictif', A_nom: 'Voisin Fictif' } })
    rendre()
    // Pas de reprise : l'outil part des valeurs de cet immeuble.
    fireEvent.click(screen.getByRole('button', { name: T.aide.commencer }))
    expect(screen.getByLabelText('Adresse complète du lieu du sinistre')).toHaveValue('12 rue Fictive, 75000 Paris')
    fireEvent.change(screen.getByLabelText('Date du dégât des eaux'), { target: { value: '2026-12-01' } })
    expect(lireBrouillonConstatDde(JETON)?.valeurs).toMatchObject({ date: '2026-12-01' })
    expect(lireBrouillonConstatDde(AUTRE)).toMatchObject({ etape: 3, valeurs: { adresse: 'Autre immeuble fictif', A_nom: 'Voisin Fictif' } })
    fireEvent.click(screen.getByRole('button', { name: T.effacement.bouton }))
    fireEvent.click(screen.getByRole('button', { name: T.effacement.confirmer }))
    expect(lireBrouillonConstatDde(JETON)).toBeNull()
    expect(lireBrouillonConstatDde(AUTRE)).not.toBeNull()
  })
})

describe('focus (lecteurs d’écran, clavier)', () => {
  it('à l’ouverture, le titre de l’outil ; à chaque étape, à l’écran du document et après l’effacement, le titre de l’écran', async () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: DERNIERE, valeurs: { faita: 'Paris' } })
    rendre()
    expect(screen.getByRole('heading', { name: T.aide.titre })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: T.aide.reprendre }))
    expect(screen.getByRole('heading', { name: ETAPES_CONSTAT_DDE[DERNIERE].titre })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: T.etapes.precedent }))
    expect(screen.getByRole('heading', { name: ETAPES_CONSTAT_DDE[DERNIERE - 1].titre })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: T.etapes.suivant }))
    fireEvent.click(screen.getByRole('button', { name: T.etapes.versDocument }))
    expect(screen.getByRole('heading', { name: T.document.titre })).toHaveFocus()
    await screen.findByRole('link', { name: T.document.telecharger })
    fireEvent.click(screen.getByRole('button', { name: T.effacement.bouton }))
    fireEvent.click(screen.getByRole('button', { name: T.effacement.confirmer }))
    expect(screen.getByRole('heading', { name: T.aide.titre })).toHaveFocus()
  })

  it('« Retirer ma réponse » : le focus va au premier choix de la question', () => {
    rendre()
    fireEvent.click(screen.getByRole('button', { name: T.aide.commencer }))
    const retirer = screen.getByRole('button', { name: `${T.etapes.retirerReponse} : S’agit-il` })
    retirer.focus()
    fireEvent.click(retirer)
    expect(screen.getByLabelText('D’une maison particulière')).toHaveFocus()
    expect(screen.getByLabelText('D’un immeuble en copropriété')).not.toBeChecked()
  })
})

describe('enregistrement, explications, retour', () => {
  it('appareil qui refuse l’enregistrement : la personne est prévenue, l’outil continue', () => {
    rendre()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('quota', 'QuotaExceededError') })
    fireEvent.click(screen.getByRole('button', { name: T.aide.commencer }))
    fireEvent.change(screen.getByLabelText('Date du dégât des eaux'), { target: { value: '2026-12-01' } })
    expect(screen.getByText(T.erreurs.enregistrement)).toBeInTheDocument()
    expect(screen.getByLabelText('Date du dégât des eaux')).toHaveValue('2026-12-01')
    expect(journal).toEqual([])
  })

  it('copropriété sans adresse : l’explication ne promet que les coordonnées du cabinet, l’adresse du sinistre reste vide', () => {
    rendre({ adresseImmeuble: '' })
    expect(screen.queryByText(/L’adresse de l’immeuble et les coordonnées/)).toBeNull()
    expect(screen.getByText(/Les coordonnées de Cabinet Exemple sont déjà remplies/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: T.aide.commencer }))
    expect(screen.getByLabelText('Adresse complète du lieu du sinistre')).toHaveValue('')
  })

  it('lien de retour selon l’écran d’ouverture ; « Effacer » absent tant que rien n’est commencé', () => {
    const { unmount } = rendre()
    expect(screen.queryByRole('button', { name: T.effacement.bouton })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: T.aide.retour }))
    expect(onRetour).toHaveBeenCalledTimes(1)
    unmount()
    rendre({ retour: 'signalement' })
    expect(screen.getByRole('button', { name: T.aide.retourSignalement })).toBeInTheDocument()
  })

  it('effacer prévient la page (la carte « constat en cours » disparaît)', () => {
    reprendreAuxSignatures()
    fireEvent.click(screen.getByRole('button', { name: T.effacement.bouton }))
    fireEvent.click(screen.getByRole('button', { name: T.effacement.annuler }))
    expect(onEfface).not.toHaveBeenCalled()
    expect(localStorage.getItem(CLE_BROUILLON_CONSTAT_DDE)).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: T.effacement.bouton }))
    fireEvent.click(screen.getByRole('button', { name: T.effacement.confirmer }))
    expect(onEfface).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(CLE_BROUILLON_CONSTAT_DDE)).toBeNull()
    expect(screen.getByRole('heading', { name: T.aide.titre })).toBeInTheDocument()
    // Le modèle (fichier public, sans donnée de la personne) reste en mémoire : un nouveau document n'émet aucune requête.
    expect(simul.oublier).not.toHaveBeenCalled()
    // Le texte rappelle le PDF déjà téléchargé, que l'outil ne peut pas supprimer.
    expect(screen.getByRole('status')).toHaveTextContent('le fichier PDF reste dans les téléchargements de votre téléphone : supprimez-le vous-même')
  })
})
