// tests/components/vitfixsignal/signaleau-outil.test.tsx
//
// Constat Signal'Eau, écrans du résident (plan Signal'Eau du 09/12/2026, tâche 12), hors de la page :
//   - ouverture : seules l'adresse de l'immeuble, « immeuble en copropriété » et la rubrique du syndic sont remplies ;
//   - parcours jusqu'au récapitulatif, puis « Créer le PDF » : le document est fait avec les réponses, dans le navigateur ;
//   - « Effacer mes réponses » ne laisse aucune clé de l'outil sur l'appareil ;
//   - couleurs du cabinet posées en variables sur la racine de l'outil ;
//   - sans preuve de signalement valable, ni lien ni devis : une phrase l'explique ;
//   - aucune requête réseau à l'ouverture (relecture juridique du 07/12/2026, condition 14) ;
//   - à l'écran, le libellé des questions, jamais leur identifiant ;
//   - corrections du 10/12/2026 : la preuve n'est écrite à l'ouverture que sur un constat commencé (sinon elle attend la
//     première réponse) ; une origine inconnue n'est pas un constat en cours ; textes repris de l'ancien outil soumis aux
//     mêmes gardes ; focus des questions de confirmation.
// Remplissage du PDF simulé ici (il a ses propres tests) ; données fictives.

import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

const simul = vi.hoisted(() => ({ remplir: vi.fn() }))
vi.mock('@/lib/vitfixsignal/signaleau/pdf', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/vitfixsignal/signaleau/pdf')>()), remplirSignalEau: simul.remplir,
}))

import OutilSignalEauQr from '@/components/vitfixsignal/signaleau/OutilSignalEauQr'
import { styleHabillageSignalEau } from '@/components/vitfixsignal/signaleau/habillage'
import { contrasteCouleursQr } from '@/lib/vitfixsignal/constat-dde/couleurs'
import { NOM_FICHIER_CONSTAT_DDE } from '@/lib/vitfixsignal/constat-dde/pdf'
import {
  PREFIXE_CLES_CONSTAT_DDE, cleBrouillonConstatDde, enregistrerBrouillonConstatDde, lireBrouillonConstatDde,
} from '@/lib/vitfixsignal/constat-dde/stockage'
import { TEXTES_CONSTAT_DDE as TC } from '@/lib/vitfixsignal/constat-dde/textes'
import { ORIGINES_SIGNALEAU, etapesSignalEau, type ValeursSignalEau } from '@/lib/vitfixsignal/signaleau/modele'
import { TEXTES_SIGNALEAU as T } from '@/lib/vitfixsignal/signaleau/textes'

const JETON = '0123456789abcdef0123456789abcdef'
const ADRESSE = '12 rue Fictive, 75000 Paris'
const CABINET = 'Cabinet Exemple'
const ADRESSE_CABINET = '1 place Fictive, 75000 Paris'
/** Preuve de signalement de forme valable (sa signature n'est vérifiée que par le serveur) ; expiration en secondes. */
const preuveJusquA = (secondes: number) =>
  `11111111-2222-4333-8444-555555555555.66666666-7777-4888-8999-aaaaaaaaaaaa.${secondes}.${'a'.repeat(64)}`
const PREUVE = preuveJusquA(4_102_444_800)
const PREUVE_EXPIREE = preuveJusquA(1_700_000_000)
const VOISIN: ValeursSignalEau = { origin: 'voisin', me: 'A' }
const ETAPES = etapesSignalEau(VOISIN)
const RECAP = ETAPES.length - 1
const SIGNATURE = 'data:image/png;base64,AAAA'
const JOUR = 24 * 60 * 60 * 1000
/** Lien d'invitation de l'autre partie, de forme valable (tâche 13). */
const LIEN = {
  id: '11111111-2222-4333-8444-555555555555', suivi: 'd'.repeat(64), role: 'voisin' as const, partie: 'B' as const,
  jeton: 'e'.repeat(64), creeLe: '2026-12-07T10:00:00.000Z', expireLe: '2027-01-06T10:00:00.000Z',
}
const onRetour = vi.fn()
const onEfface = vi.fn()
let journal: unknown[][] = []

type Props = Parameters<typeof OutilSignalEauQr>[0]
function rendre(sur: Partial<Props> = {}) {
  return render(
    <OutilSignalEauQr
      jeton={JETON} cabinetNom={CABINET} cabinetAdresse={ADRESSE_CABINET} adresseImmeuble={ADRESSE}
      logoAffiche={false} retour="confirmation" onRetour={onRetour} onEfface={onEfface}
      preuve={null} habillage={{ couleurPrincipale: null, couleurAccent: null }} lienActif={false} devisActif {...sur}
    />,
  )
}

const clesOutil = (): string[] =>
  [localStorage, sessionStorage].flatMap((s) => Array.from({ length: s.length }, (_, i) => s.key(i) ?? '')).filter((c) => c.startsWith(PREFIXE_CLES_CONSTAT_DDE))
    .sort((a, b) => a.localeCompare(b))
const titre = (n: number) => screen.getByRole('heading', { name: ETAPES[n].titre })
const recapitulatif = () => document.querySelector<HTMLElement>('[data-recap]') as HTMLElement
const suivant = () => fireEvent.click(screen.getByRole('button', { name: TC.etapes.suivant }))
const choisirOrigine = (cle: keyof typeof ORIGINES_SIGNALEAU) => fireEvent.click(screen.getByRole('button', { name: ORIGINES_SIGNALEAU[cle].titre }))

/** Constat resté au récapitulatif, repris depuis l'accueil de l'outil. */
function reprendreAuRecap(valeurs: ValeursSignalEau, preuve: string | null, sur: Partial<Props> = {}) {
  enregistrerBrouillonConstatDde({ jeton: JETON, etape: RECAP, valeurs: { ...VOISIN, s_adr: ADRESSE, ...valeurs }, ...(preuve === null ? {} : { preuve }) })
  const rendu = rendre(sur)
  fireEvent.click(screen.getByRole('button', { name: T.accueil.reprendre }))
  expect(titre(RECAP)).toBeInTheDocument()
  return rendu
}

beforeEach(() => {
  vi.clearAllMocks()
  journal = []
  localStorage.clear()
  sessionStorage.clear()
  simul.remplir.mockResolvedValue({ octets: new Uint8Array([37, 80, 68, 70]), coupes: [] })
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}')))
  URL.createObjectURL = vi.fn(() => 'blob:constat-exemple')
  URL.revokeObjectURL = vi.fn()
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
  // jsdom ne dessine pas : un contexte 2D dont un pixel est tracé (zones de signature).
  const data = new Uint8ClampedArray(4 * 4 * 4)
  data[3] = 255
  const contexte = new Proxy({ getImageData: () => ({ data }) } as Record<string, unknown>, { get: (cible, cle) => (cle in cible ? cible[cle as string] : () => undefined), set: () => true })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => contexte) as unknown as HTMLCanvasElement['getContext'])
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(SIGNATURE)
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 4, height: 4 } as DOMRect)
  for (const niveau of ['log', 'info', 'warn', 'error', 'debug'] as const) vi.spyOn(console, niveau).mockImplementation((...args: unknown[]) => { journal.push(args) })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('ouverture et parcours', () => {
  it('aucune requête réseau à l’ouverture ; le titre de l’accueil reçoit le focus', () => {
    rendre({ preuve: PREUVE, lienActif: true })
    expect(fetch).not.toHaveBeenCalled()
    const accueil = screen.getByRole('heading', { name: `${T.accueil.titre} ${T.accueil.titreAccent}` })
    expect(accueil).toHaveFocus()
    expect(screen.getByRole('heading', { name: T.accueil.origineTitre })).toBeInTheDocument()
  })

  it('adresse de l’immeuble et rubrique du syndic remplies ; « Créer le PDF » au récapitulatif fait le document avec les réponses', async () => {
    const { container } = rendre()
    choisirOrigine('voisin')
    expect(titre(0)).toHaveFocus()
    // Avancement par une variable CSS, jamais par une largeur écrite dans la page.
    expect(container.querySelector<HTMLElement>('[style*="--se-progression"]')?.style.getPropertyValue('--se-progression')).toBe('8%')
    expect(container.querySelector('[style*="width"]')).toBeNull()
    expect(screen.getByLabelText('Adresse (numéro et rue)')).toHaveValue(ADRESSE)
    expect(screen.getByLabelText('Immeuble en copropriété')).toBeChecked()
    expect(screen.getByLabelText('Date du sinistre')).toHaveValue('')
    suivant()
    expect(titre(1)).toHaveFocus()
    expect(screen.getByLabelText('Nom')).toHaveValue(CABINET)
    expect(screen.getByLabelText('Adresse')).toHaveValue(ADRESSE_CABINET)
    expect(screen.getByLabelText('Téléphone')).toHaveValue('')
    suivant()
    fireEvent.change(screen.getByLabelText('Nom et prénom'), { target: { value: 'Camille Exemple' } })
    for (let n = 3; n <= RECAP; n++) {
      suivant()
      expect(titre(n)).toHaveFocus()
    }
    expect(screen.queryByRole('button', { name: TC.etapes.suivant })).toBeNull()
    const recap = recapitulatif()
    expect(within(recap).getByText('Nom et prénom')).toBeInTheDocument()
    expect(within(recap).getByText('Camille Exemple')).toBeInTheDocument()
    // Jamais l'identifiant d'une question à l'écran.
    expect(recap.textContent).not.toMatch(/\b(s|syn|a|b|c|n|t|sig)_[a-z0-9_]+/)

    fireEvent.click(screen.getByRole('button', { name: T.fin.creer }))
    const lien = await screen.findByRole('link', { name: TC.document.telecharger })
    expect(lien).toHaveAttribute('href', 'blob:constat-exemple')
    expect(lien).toHaveAttribute('download', NOM_FICHIER_CONSTAT_DDE)
    expect(screen.getByText(T.fin.pret)).toBeInTheDocument()
    expect(simul.remplir).toHaveBeenCalledTimes(1)
    expect(simul.remplir).toHaveBeenCalledWith(
      expect.objectContaining({ origin: 'voisin', me: 'A', s_adr: ADRESSE, s_type: 'copro', syn_nom: CABINET, syn_adr: ADRESSE_CABINET, a_nom: 'Camille Exemple' }),
      {},
    )
    expect(fetch).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: TC.effacement.bouton })).toBeInTheDocument()
    expect(JSON.stringify(journal)).not.toContain('Camille Exemple')
  })

  it('« Imprimer pour signer à la main » : le document sans aucune signature, même tracée', async () => {
    reprendreAuRecap({}, null)
    fireEvent.click(screen.getByRole('button', { name: `${T.recap.modifier} : ${ETAPES[RECAP - 1].titre}` }))
    const zone = screen.getByRole('img', { name: 'Zone de signature de la partie A' })
    fireEvent.pointerDown(zone, { clientX: 1, clientY: 1, pointerId: 1 })
    fireEvent.pointerUp(zone, { pointerId: 1 })
    suivant()
    fireEvent.click(screen.getByRole('button', { name: T.fin.imprimer }))
    await screen.findByRole('link', { name: TC.document.telecharger })
    expect(simul.remplir).toHaveBeenLastCalledWith(expect.objectContaining({ origin: 'voisin' }), {})
    expect(screen.getByText(T.fin.pretSansSignature)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: T.fin.creer }))
    await screen.findByRole('link', { name: TC.document.telecharger })
    expect(simul.remplir).toHaveBeenLastCalledWith(expect.objectContaining({ origin: 'voisin' }), { A: SIGNATURE })
    expect(clesOutil()).toHaveLength(1)
    expect(localStorage.getItem(clesOutil()[0])).not.toContain('AAAA')
  })

  it('réponses coupées dans le document : nommées par le libellé de la question, jamais par son identifiant', async () => {
    simul.remplir.mockResolvedValue({ octets: new Uint8Array([37, 80, 68, 70]), coupes: ['s_adr', 'a_nom'] })
    reprendreAuRecap({ a_nom: 'Camille Exemple' }, null)
    fireEvent.click(screen.getByRole('button', { name: T.fin.creer }))
    await screen.findByRole('link', { name: TC.document.telecharger })
    const alerte = screen.getByText(/sont coupées dans le document/)
    expect(alerte.textContent).toContain('« Le sinistre : Adresse (numéro et rue) »')
    expect(alerte.textContent).toContain(`« ${ETAPES[2].titre} : Nom et prénom »`)
    expect(alerte.textContent).not.toMatch(/s_adr|a_nom/)
  })

  it('écran quitté pendant la création du document : aucune adresse locale n’est créée (rien ne resterait à libérer)', async () => {
    let finir: (resultat: { octets: Uint8Array; coupes: string[] }) => void = () => undefined
    simul.remplir.mockReturnValue(new Promise((ok) => { finir = ok }))
    const { unmount } = reprendreAuRecap({}, null)
    fireEvent.click(screen.getByRole('button', { name: T.fin.creer }))
    unmount()
    finir({ octets: new Uint8Array([37, 80, 68, 70]), coupes: [] })
    await new Promise((ok) => setTimeout(ok, 0))
    expect(URL.createObjectURL).not.toHaveBeenCalled()
    expect(journal).toEqual([])
  })

  it('création impossible : texte fixe à l’écran, rien dans la console', async () => {
    simul.remplir.mockRejectedValue(new Error('modele_indisponible'))
    reprendreAuRecap({ a_nom: 'Camille Exemple' }, null)
    fireEvent.click(screen.getByRole('button', { name: T.fin.creer }))
    expect(await screen.findByText(TC.erreurs.modele)).toBeInTheDocument()
    expect(journal).toEqual([])
  })

  it('image collée dans un champ de texte : refusée et expliquée sous le champ, rien d’enregistré', () => {
    rendre()
    choisirOrigine('voisin')
    const champ = screen.getByLabelText('Adresse (numéro et rue)')
    fireEvent.change(champ, { target: { value: SIGNATURE } })
    const erreur = screen.getByText(T.champ.imageRefusee)
    expect(champ.getAttribute('aria-describedby')?.split(' ')).toContain(erreur.id)
    expect(champ).toHaveValue(ADRESSE)
    expect(JSON.stringify(lireBrouillonConstatDde(JETON))).not.toContain('base64')
    fireEvent.change(champ, { target: { value: '14 rue Fictive' } })
    expect(screen.queryByText(T.champ.imageRefusee)).toBeNull()
    expect(lireBrouillonConstatDde(JETON)?.valeurs.s_adr).toBe('14 rue Fictive')
  })

  it('une réponse à choix peut être retirée ; le focus va au premier choix de la question', () => {
    rendre()
    choisirOrigine('voisin')
    fireEvent.click(screen.getByRole('button', { name: `${TC.etapes.retirerReponse} : Type d’immeuble` }))
    expect(screen.getByLabelText('Maison particulière')).toHaveFocus()
    expect(screen.getByLabelText('Immeuble en copropriété')).not.toBeChecked()
    expect(lireBrouillonConstatDde(JETON)?.valeurs.s_type).toBeUndefined()
  })

  it('réponses incohérentes de la partie B (même adresse cochée, adresse remplie) : le récapitulatif s’affiche sans l’adresse masquée', () => {
    reprendreAuRecap({ b_meme: true, b_adr: '7 rue Fictive' }, null)
    const recap = recapitulatif()
    expect(within(recap).getByText('Même adresse que le sinistre')).toBeInTheDocument()
    expect(recap.textContent).not.toContain('7 rue Fictive')
  })
})

describe('constat en cours', () => {
  it('ouverture sans constat commencé : rien n’est écrit ; la preuve part avec la première réponse (choix de l’origine)', () => {
    const { unmount } = rendre({ preuve: PREUVE })
    expect(clesOutil()).toEqual([])
    unmount()
    rendre({ preuve: PREUVE })
    expect(clesOutil()).toEqual([])
    expect(screen.queryByRole('button', { name: T.accueil.reprendre })).toBeNull()
    choisirOrigine('voisin')
    const brouillon = lireBrouillonConstatDde(JETON)
    expect(brouillon?.preuve).toBe(PREUVE)
    expect(brouillon?.valeurs.origin).toBe('voisin')
  })

  it('constats commencés sur C (le plus ancien) et D, outil ouvert sans réponse sur X, puis constat commencé sur Y : C reste', () => {
    const [c, d, x, y] = ['c', 'd', 'e', 'f'].map((l) => l.repeat(32))
    enregistrerBrouillonConstatDde({ jeton: c, etape: 2, valeurs: { ...VOISIN, a_nom: 'Camille Exemple' }, lien: LIEN }, Date.now() - 2 * JOUR)
    enregistrerBrouillonConstatDde({ jeton: d, etape: 1, valeurs: { ...VOISIN } }, Date.now() - JOUR)
    const surX = rendre({ jeton: x, preuve: PREUVE })
    surX.unmount()
    rendre({ jeton: y })
    choisirOrigine('voisin')
    expect(clesOutil()).toEqual([c, d, y].map(cleBrouillonConstatDde))
    expect(lireBrouillonConstatDde(c)?.lien).toEqual(LIEN)
    expect(lireBrouillonConstatDde(c)?.valeurs.a_nom).toBe('Camille Exemple')
  })

  it('origine inconnue dans le brouillon (donnée altérée) : aucun constat en cours ; une origine choisie commence un constat', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: { origin: 'bidon', me: 'A', a_nom: 'Camille Exemple' } })
    rendre({ preuve: PREUVE })
    expect(screen.queryByRole('button', { name: T.accueil.reprendre })).toBeNull()
    expect(lireBrouillonConstatDde(JETON)?.preuve).toBeNull()
    choisirOrigine('voisin')
    expect(screen.queryByRole('group', { name: T.nouveau.titre })).toBeNull()
    expect(titre(0)).toHaveFocus()
    expect(lireBrouillonConstatDde(JETON)?.valeurs).toMatchObject({ origin: 'voisin', s_adr: ADRESSE })
  })

  it('preuve reçue sur un constat déjà commencé : ajoutée sans changer la date de dernière modification', () => {
    const debut = Date.now() - 5 * JOUR
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: { ...VOISIN, a_nom: 'Camille Exemple' } }, debut)
    rendre({ preuve: PREUVE })
    const brouillon = lireBrouillonConstatDde(JETON)
    expect(brouillon?.preuve).toBe(PREUVE)
    expect(brouillon?.modifieLe).toBe(debut)
    expect(brouillon?.valeurs.a_nom).toBe('Camille Exemple')
  })

  it('appareil plein (trois constats d’autres QR codes) : une ouverture sans réponse n’écrit rien et ne retire aucun constat', () => {
    for (const lettre of ['c', 'd', 'e']) enregistrerBrouillonConstatDde({ jeton: lettre.repeat(32), etape: 1, valeurs: { ...VOISIN, a_nom: 'Voisin Fictif' } })
    const avant = clesOutil()
    rendre({ preuve: PREUVE })
    expect(clesOutil()).toEqual(avant)
    expect(lireBrouillonConstatDde(JETON)).toBeNull()
    // La preuve sert quand même : une réponse donnée l'enregistre avec le constat.
    choisirOrigine('voisin')
    expect(lireBrouillonConstatDde(JETON)?.preuve).toBe(PREUVE)
  })

  it('stockage plein (écriture refusée) : une ouverture sans réponse ne retire aucun constat', () => {
    for (const lettre of ['c', 'd']) enregistrerBrouillonConstatDde({ jeton: lettre.repeat(32), etape: 1, valeurs: { ...VOISIN, a_nom: 'Voisin Fictif' } })
    const avant = clesOutil()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('plein', 'QuotaExceededError') })
    rendre({ preuve: PREUVE })
    expect(clesOutil()).toEqual(avant)
    expect(journal).toEqual([])
  })

  it('lien d’invitation du brouillon gardé quand une réponse change', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: { ...VOISIN }, preuve: PREUVE, lien: LIEN })
    rendre()
    fireEvent.click(screen.getByRole('button', { name: T.accueil.reprendre }))
    fireEvent.change(screen.getByLabelText('Nom et prénom'), { target: { value: 'Camille Exemple' } })
    const brouillon = lireBrouillonConstatDde(JETON)
    expect(brouillon?.valeurs.a_nom).toBe('Camille Exemple')
    expect(brouillon?.lien).toEqual(LIEN)
    expect(brouillon?.preuve).toBe(PREUVE)
  })

  it('« Effacer mes réponses » oublie la preuve gardée avec le constat effacé', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: { ...VOISIN }, preuve: PREUVE })
    rendre()
    fireEvent.click(screen.getByRole('button', { name: TC.effacement.bouton }))
    fireEvent.click(screen.getByRole('button', { name: TC.effacement.confirmer }))
    choisirOrigine('voisin')
    expect(lireBrouillonConstatDde(JETON)?.preuve).toBeNull()
  })

  it('questions de confirmation : le focus va à la question, puis revient au bouton qui l’a ouverte', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: { ...VOISIN, a_nom: 'Camille Exemple' } })
    rendre()
    choisirOrigine('chezmoi')
    const nouveau = screen.getByRole('group', { name: T.nouveau.titre })
    expect(nouveau).toHaveFocus()
    // Tâche 16 : le groupe est décrit par la question et par ce que « Commencer un nouveau constat » efface.
    expect(nouveau).toHaveAccessibleDescription(`${T.nouveau.question} ${T.nouveau.avertissement}`)
    fireEvent.click(screen.getByRole('button', { name: T.nouveau.annuler }))
    expect(screen.getByRole('button', { name: ORIGINES_SIGNALEAU.chezmoi.titre })).toHaveFocus()
    // « Effacer mes réponses », depuis l'accueil puis depuis une étape.
    for (const ecran of ['accueil', 'etape'] as const) {
      if (ecran === 'etape') fireEvent.click(screen.getByRole('button', { name: T.accueil.reprendre }))
      fireEvent.click(screen.getByRole('button', { name: TC.effacement.bouton }))
      expect(screen.getByRole('group', { name: TC.effacement.question })).toHaveFocus()
      fireEvent.click(screen.getByRole('button', { name: TC.effacement.annuler }))
      expect(screen.getByRole('button', { name: TC.effacement.bouton })).toHaveFocus()
    }
    expect(lireBrouillonConstatDde(JETON)?.valeurs.a_nom).toBe('Camille Exemple')
  })

  it('autre origine choisie avec un constat en cours : confirmation ; un nouveau constat repart des réponses de départ et garde la preuve', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: { ...VOISIN, s_adr: ADRESSE, s_type: 'copro', a_nom: 'Camille Exemple' }, preuve: PREUVE })
    rendre()
    choisirOrigine('communes')
    expect(screen.getByRole('group', { name: T.nouveau.titre })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: T.nouveau.commencer }))
    const etapes = etapesSignalEau({ origin: 'communes', me: 'A' })
    expect(screen.getByRole('heading', { name: etapes[0].titre })).toHaveFocus()
    const brouillon = lireBrouillonConstatDde(JETON)
    expect(brouillon?.valeurs).toMatchObject({ origin: 'communes', s_adr: ADRESSE, syn_nom: CABINET, b_qual: 'syndic' })
    expect(brouillon?.valeurs.a_nom).toBeUndefined()
    expect(brouillon?.preuve).toBe(PREUVE)
  })

  it('« Continuer le constat en cours » : retour à l’étape gardée, réponses intactes', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: { ...VOISIN, a_nom: 'Camille Exemple' } })
    rendre()
    choisirOrigine('chezmoi')
    fireEvent.click(screen.getByRole('button', { name: T.nouveau.continuer }))
    expect(titre(2)).toHaveFocus()
    expect(screen.getByLabelText('Nom et prénom')).toHaveValue('Camille Exemple')
  })

  it('« Effacer mes réponses » ne laisse aucune clé de l’outil sur l’appareil', () => {
    localStorage.setItem('fixit_devis', 'conserve')
    rendre({ preuve: PREUVE })
    choisirOrigine('voisin')
    fireEvent.change(screen.getByLabelText('Date du sinistre'), { target: { value: '2026-12-01' } })
    expect(clesOutil()).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: TC.effacement.bouton }))
    fireEvent.click(screen.getByRole('button', { name: TC.effacement.confirmer }))
    expect(clesOutil()).toEqual([])
    expect(localStorage.getItem('fixit_devis')).toBe('conserve')
    expect(screen.getByText(TC.effacement.fait)).toBeInTheDocument()
    expect(onEfface).toHaveBeenCalledTimes(1)
    // Retour à l'accueil, dont le titre reprend le focus (le bouton cliqué a disparu) ; rien de gardé : l'origine se
    // choisit de nouveau.
    expect(screen.getByRole('heading', { name: `${T.accueil.titre} ${T.accueil.titreAccent}` })).toHaveFocus()
    choisirOrigine('voisin')
    expect(screen.getByLabelText('Date du sinistre')).toHaveValue('')
    // La preuve du dépôt qui vient d'être fait sur cette page reste.
    expect(lireBrouillonConstatDde(JETON)?.preuve).toBe(PREUVE)
  })
})

describe('preuve de signalement : lien et devis', () => {
  const sansOffre = () => {
    expect(screen.queryByRole('button', { name: /Faire remplir l’autre partie/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Demander un devis/ })).toBeNull()
  }

  it('sans preuve : ni lien ni devis, la phrase l’explique', () => {
    reprendreAuRecap({ a_dom: 'oui' }, null, { lienActif: true })
    sansOffre()
    expect(screen.getByText(T.sansPreuve)).toBeInTheDocument()
    expect(T.sansPreuve).toBe('Pour faire remplir l’autre partie ou demander un devis, déposez d’abord votre signalement sur cette page.')
  })

  it('preuve expirée : même chose, sans erreur', () => {
    reprendreAuRecap({ a_dom: 'oui' }, PREUVE_EXPIREE, { lienActif: true })
    sansOffre()
    expect(screen.getByText(T.sansPreuve)).toBeInTheDocument()
    expect(journal).toEqual([])
  })

  it('preuve valable gardée dans le brouillon (constat repris sans nouveau signalement) : pas de phrase d’explication', () => {
    reprendreAuRecap({ a_dom: 'oui' }, PREUVE, { lienActif: true })
    expect(screen.queryByText(T.sansPreuve)).toBeNull()
  })
})

describe('couleurs du cabinet', () => {
  it('couleur principale du cabinet posée sur la racine de l’outil ; accent = principale', () => {
    const { container } = rendre({ habillage: { couleurPrincipale: '#123456', couleurAccent: null } })
    const racine = container.querySelector<HTMLElement>('[data-signaleau]')
    expect(racine?.style.getPropertyValue('--se-principale')).toBe('#123456')
    expect(racine?.style.getPropertyValue('--se-accent')).toBe('#123456')
  })

  it('sans couleur : le bleu Signal’Eau ; couleur illisible ou mal formée : ignorée', () => {
    expect(styleHabillageSignalEau({ couleurPrincipale: null, couleurAccent: null })).toMatchObject({ '--se-principale': '#1565c0', '--se-accent': '#1565c0' })
    expect(styleHabillageSignalEau({ couleurPrincipale: '#ffff00', couleurAccent: 'rouge' })).toMatchObject({ '--se-principale': '#1565c0', '--se-accent': '#1565c0' })
  })

  it('variantes calculées : foncée, douce ; accent en texte lisible sur blanc (4,5 au moins)', () => {
    const style = styleHabillageSignalEau({ couleurPrincipale: '#1565c0', couleurAccent: '#2e9e5b' }) as Record<string, string>
    for (const cle of ['--se-principale-fonce', '--se-principale-doux', '--se-accent-texte', '--se-accent-doux']) expect(style[cle]).toMatch(/^#[0-9a-f]{6}$/)
    expect(contrasteCouleursQr(style['--se-principale-fonce'], '#ffffff')).toBeGreaterThan(contrasteCouleursQr('#1565c0', '#ffffff'))
    expect(contrasteCouleursQr(style['--se-principale-doux'], '#ffffff')).toBeLessThan(1.3)
    expect(contrasteCouleursQr(style['--se-accent-texte'], '#ffffff')).toBeGreaterThanOrEqual(4.5)
  })
})

describe('textes', () => {
  const feuilles = (v: unknown): string[] => {
    if (typeof v === 'string') return [v]
    if (Array.isArray(v)) return v.flatMap(feuilles)
    if (v && typeof v === 'object') return Object.values(v).flatMap(feuilles)
    return []
  }
  const TOUS = feuilles(T)

  it('« 5 jours ouvrés » seulement comme le minimum que la loi impose au contrat ; ni convention ni seuil', () => {
    for (const t of TOUS) {
      expect(t).not.toMatch(/irsi|convention|€/i)
      if (/5\s+jours/.test(t)) {
        expect(t).toMatch(/minimum|ne peut pas être inférieur/)
        expect(t).toMatch(/contrat/)
      }
      expect(t).not.toMatch(/sous 5 jours|dans les 5 jours/)
    }
  })

  it('le cabinet « gère l’immeuble » : « syndic » ne reste que dans « syndic ou gérant »', () => {
    // « syndicat des copropriétaires » : la personne morale que le cabinet invité inscrit (relecture juridique de la
    // tâche 16, m6), jamais une qualité donnée au cabinet.
    for (const t of TOUS) for (const m of t.match(/[^.;:]*syndic[^.;:]*/gi) ?? []) expect(m).toMatch(/syndic ou (du |au |le )?gérant|syndicat des copropriétaires, représenté par/i)
  })

  it('les écrans Signal’Eau ne prennent leurs textes que dans TEXTES_SIGNALEAU : les gardes valent pour tous ceux affichés', () => {
    const dossier = join(process.cwd(), 'components/vitfixsignal/signaleau')
    const ecrans = readdirSync(dossier).filter((nom) => nom.endsWith('.tsx'))
    expect(ecrans.length).toBeGreaterThanOrEqual(4)
    for (const nom of ecrans) expect(readFileSync(join(dossier, nom), 'utf8'), nom).not.toContain('TEXTES_CONSTAT_DDE')
    // Zone de signature reprise de l'ancien outil : elle affiche les textes de T.signature.
    expect(T.signature).toBe(TC.signature)
  })

  it('mention du logo propre à Signal’Eau : le rôle de fournisseur de l’outil, rien sur le remplissage, la signature ou la copie', () => {
    // Relecture juridique de la tâche 16 (I6, décision 61) : une seule mention, vraie aussi sur la page de la personne
    // invitée, qui lit sous ce logo ce qu'une autre a déclaré.
    expect(T.entete.mentionLogo).toBe('Outil mis à disposition par {cabinet}, qui gère l’immeuble. Son logo n’est ni une signature, ni un accord, ni un avis sur ce qui est déclaré.')
  })

  it('ni « rien n’a été envoyé », ni négation sur ce que fait le cabinet : vrai aussi quand un lien ou un devis part', () => {
    for (const t of TOUS) {
      expect(t).not.toMatch(/rien n[’']a été envoyé|rien n[’']est envoyé|n[’']envoie rien\s*[:.]/)
      expect(t).not.toMatch(/ne (le )?remplit pas|ne (le )?signe pas|n[’']en reçoit pas copie|ne voit pas/)
    }
    expect(T.fin.pret).toBe('Le document est prêt, sur votre téléphone.')
  })

  it('« L’outil de constat » : ce que l’outil envoie, vrai aussi avec le suivi automatique d’un lien (tâche 16)', () => {
    const paragraphes = T.sections.find((s) => s.titre === 'L’outil de constat')?.paragraphes ?? []
    const [premier, deuxieme] = paragraphes
    // Une fois le lien créé, l'outil interroge le service de lui-même : « rien sans une action de votre part » était faux.
    expect(premier).toBe('L’outil prépare un document sur votre téléphone. Il n’envoie vos réponses que si vous le demandez : en créant un lien pour l’autre partie, en invitant {cabinet} à remplir sa partie, ou en demandant un devis. Tant qu’un lien est en cours, il vérifie de lui-même si l’autre partie a répondu, sans envoyer vos réponses. C’est vous qui transmettez le document à votre assureur. En copropriété, remettez-en aussi un exemplaire à {cabinet}.')
    for (const t of TOUS) expect(t).not.toMatch(/sans une action de votre part/)
    // Relecture des tournures (tâche 16) : le moment de l'envoi est dit une fois, par le premier paragraphe.
    // Correction du tour 1 : ce qui part est dit pour chaque envoi ; la garde en ligne va jusqu'à la purge qui suit l'expiration.
    expect(deuxieme).toBe('Avec un lien, seules les réponses que l’autre partie doit lire sont envoyées ; avec une demande de devis, seules celles du formulaire. Les réponses envoyées pour un lien sont gardées en ligne jusqu’à la fermeture ou l’annulation du lien, et au plus tard jusqu’au lendemain de son expiration.')
    // Trois paragraphes propres à cet outil, puis la durée de garde et le pré-remplissage, communs avec la page du QR code.
    expect(paragraphes).toHaveLength(5)
    expect(paragraphes[3]).toContain('Vos réponses restent enregistrées sur ce téléphone, sauf les signatures.')
    expect(paragraphes[4]).toBe('{preRempli}')
  })

  it('aucune phrase sans écran : le code « reessayer », que les routes ne rendent plus, n’a plus de texte (tâche 16)', () => {
    expect(T.erreursEnvoi).not.toHaveProperty('reessayer')
  })

  it('« {cabinet} ne voit pas ce que vous écrivez » : reformulé, vrai aussi quand il est invité par un lien', () => {
    const outil = TOUS.join(' ')
    // Relecture juridique de la tâche 16 : m4 (il ne vérifie rien, invité ou non) et I1 (ce qui est gardé en ligne).
    expect(outil).toContain('ou si vous l’invitez par un lien à remplir sa partie. Dans tous les cas, il ne vérifie pas ce que vous déclarez.')
    expect(outil).not.toContain('Il ne le vérifie pas.')
    expect(outil).toContain('Les réponses envoyées pour un lien sont gardées en ligne jusqu’à la fermeture ou l’annulation du lien, et au plus tard jusqu’au lendemain de son expiration.')
    expect(outil).not.toContain('{cabinet} ne voit pas ce que vous écrivez')
    expect(outil).toContain('{cabinet} ne voit ce que vous écrivez dans le constat que si vous le lui remettez, ou si vous l’invitez par un lien à remplir sa partie.')
  })
})
