// tests/components/vitfixsignal/signaleau-lien.test.tsx
//
// Constat Signal'Eau (plan du 09/12/2026, tâche 13, arbitrages 30 et 34) : lien de l'autre partie et demande de devis
// sur les écrans du résident.
//   - choix de la personne invitée : le cabinet seulement quand la fuite vient des parties communes ;
//   - création : écran d'envoi (message, SMS, WhatsApp, e-mail, copie), adresse /<identifiant>/constat/#<jeton> ;
//   - suivi : au plus toutes les 10 secondes, seulement page visible ; échéance affichée ; « Reprendre la partie B »
//     lit la réponse, la reprise (qui l'efface du serveur) n'est envoyée qu'APRÈS le PDF ; lien oublié ensuite ;
//   - « Effacer mes réponses » et « Commencer un nouveau constat » annulent le lien avant d'effacer ;
//   - tâche 14, tour 2 (arbitrages 42 à 44) : la signature de l'invité n'est importée que si ce qu'il a vu (empreinte
//     posée à la création du lien) est encore ce que dit le constat ; « Fait à », « Le » et une réponse masquée n'y
//     comptent pas ;
//   - devis : seulement avec des dommages déclarés ; formulaire contrôlé à l'écran, corps sans rien de l'autre partie.
// Remplissage du PDF simulé ; réseau simulé (fetch) ; données fictives.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const simul = vi.hoisted(() => ({ remplir: vi.fn() }))
vi.mock('@/lib/vitfixsignal/signaleau/pdf', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/vitfixsignal/signaleau/pdf')>()), remplirSignalEau: simul.remplir,
}))

import { remplir } from '@/lib/coproprietaire/textes'
import OutilSignalEauQr from '@/components/vitfixsignal/signaleau/OutilSignalEauQr'
import { dateHeureLienSignalEau } from '@/components/vitfixsignal/signaleau/LienSignalEauQr'
import { TEXTES_CONSTAT_DDE as TC } from '@/lib/vitfixsignal/constat-dde/textes'
import { empreintePourLien } from '@/lib/vitfixsignal/constat-dde/liens'
import { enregistrerBrouillonConstatDde, lireBrouillonConstatDde, type LienBrouillonConstatDde } from '@/lib/vitfixsignal/constat-dde/stockage'
import { ORIGINES_SIGNALEAU, etapesSignalEau, type ValeursSignalEau } from '@/lib/vitfixsignal/signaleau/modele'
import { TEXTES_SIGNALEAU as T } from '@/lib/vitfixsignal/signaleau/textes'

const JETON = '0123456789abcdef0123456789abcdef'
const CABINET = 'Cabinet Exemple'
const ADRESSE = '12 rue Fictive'
const PREUVE = `11111111-2222-4333-8444-555555555555.66666666-7777-4888-8999-aaaaaaaaaaaa.4102444800.${'a'.repeat(64)}`
const ID = '11111111-2222-4333-8444-555555555555'
const JETON_LIEN = 'e'.repeat(64)
const SUIVI = 'd'.repeat(64)
const SIGNATURE_B = 'data:image/png;base64,QkJC'
const ETAPES = etapesSignalEau({ origin: 'voisin', me: 'A' })
const RECAP = ETAPES.length - 1
const VOISIN: ValeursSignalEau = { origin: 'voisin', me: 'A', s_adr: ADRESSE, s_date: '2026-12-08', a_nom: 'Camille Exemple', a_tel: '0600000000' }
/** Lien d'un brouillon d'avant l'empreinte (tâche 14, tour 2) : sans elle, la signature de l'invité n'est jamais importée. */
const LIEN: LienBrouillonConstatDde = {
  id: ID, suivi: SUIVI, role: 'voisin', partie: 'B', jeton: JETON_LIEN, creeLe: '2026-12-09T10:00:00.000Z', expireLe: '2027-01-08T09:00:00.000Z',
}
/** Lien créé sur ces réponses : empreinte de ce que l'invité a vu. */
const lienSur = (valeurs: ValeursSignalEau): LienBrouillonConstatDde => ({ ...LIEN, empreinte: empreintePourLien(valeurs, 'B') })
const LIEN_VOISIN = lienSur(VOISIN)
/** Constat « fuite chez le voisin » où l'origine de la fuite est déjà répondue. */
const COMMUN: ValeursSignalEau = { ...VOISIN, c_orig: 'B' }

type Reponse = { status: number; corps: unknown }
/** Réponses simulées, par route (fin du chemin après /constat/) ; une liste se consomme dans l'ordre, la dernière reste. */
let reponses: Record<string, Reponse | Reponse[]> = {}
const ok = (corps: unknown, status = 200): Reponse => ({ status, corps })

function routeur(url: string): Reponse {
  const route = url.replace('/api/vitfixsignal/constat/', '')
  const r = reponses[route]
  if (Array.isArray(r)) return r.length > 1 ? (r.shift() as Reponse) : r[0]
  return r ?? ok({ error: 'serveur' }, 500)
}
const reseau = vi.fn(async (url: string) => {
  const { status, corps } = routeur(url)
  return new Response(JSON.stringify(corps), { status, headers: { 'content-type': 'application/json' } })
})
/** Corps envoyés à une route, dans l'ordre. */
const envois = (route: string): Array<Record<string, unknown>> =>
  reseau.mock.calls.filter(([url]) => url === `/api/vitfixsignal/constat/${route}`).map((appel) => JSON.parse(String((appel as unknown as [string, RequestInit])[1].body)))

type Props = Parameters<typeof OutilSignalEauQr>[0]
function rendre(sur: Partial<Props> = {}) {
  return render(
    <OutilSignalEauQr
      jeton={JETON} cabinetNom={CABINET} cabinetAdresse="1 place Fictive, 75000 Paris" adresseImmeuble={ADRESSE}
      logoAffiche={false} retour="confirmation" onRetour={vi.fn()} onEfface={vi.fn()}
      preuve={null} habillage={{ couleurPrincipale: null, couleurAccent: null }} lienActif {...sur}
    />,
  )
}

/** Constat resté au récapitulatif, avec une preuve valable gardée, repris depuis l'accueil de l'outil. */
function auRecap(valeurs: ValeursSignalEau = VOISIN, lien: LienBrouillonConstatDde | null = null, sur: Partial<Props> = {}) {
  enregistrerBrouillonConstatDde({ jeton: JETON, etape: RECAP, valeurs, preuve: PREUVE, lien })
  rendre(sur)
  fireEvent.click(screen.getByRole('button', { name: T.accueil.reprendre }))
}
const bouton = (nom: string | RegExp) => screen.getByRole('button', { name: nom })
/** Va à l'étape `n` (index) par la navigation des étapes. */
const allerA = (n: number) => fireEvent.click(bouton(remplir(T.etapes.aller, { n: n + 1, titre: ETAPES[n].titre })))
const ouvrirLien = () => fireEvent.click(bouton(T.lien.ouvrir))
const choixCabinet = remplir(T.lien.cabinet, { cabinet: CABINET })

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  sessionStorage.clear()
  reponses = {}
  vi.stubGlobal('fetch', reseau)
  window.history.replaceState(null, '', `/cabinet-exemple/signalement/${JETON}/`)
  simul.remplir.mockResolvedValue({ octets: new Uint8Array([37, 80, 68, 70]), coupes: [] })
  URL.createObjectURL = vi.fn(() => 'blob:constat-exemple')
  URL.revokeObjectURL = vi.fn()
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

describe('lien de l’autre partie : création', () => {
  it('fuite chez le voisin : pas de choix du cabinet ; aucune requête avant « Créer le lien » ; prévenu que la reprise ne se fait que depuis ce téléphone', async () => {
    auRecap()
    ouvrirLien()
    expect(screen.queryByRole('radio', { name: choixCabinet })).toBeNull()
    expect(screen.getByRole('radio', { name: T.lien.voisin })).toBeChecked()
    expect(screen.getByText(T.lien.appareil)).toBeInTheDocument()
    expect(screen.getByText(T.lien.unique)).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('heading', { name: T.lien.ouvrir })).toHaveFocus())
    expect(reseau).not.toHaveBeenCalled()
  })

  it('création pour le voisin : écran d’envoi, adresse /<identifiant>/constat/#<jeton>, SMS, WhatsApp, e-mail ; partie B, sans aucune réponse de la partie B', async () => {
    reponses = { liens: ok({ id: ID, jeton: JETON_LIEN, suivi: SUIVI }, 201) }
    auRecap({ ...VOISIN, b_nom: 'Nom saisi pour B' })
    ouvrirLien()
    fireEvent.click(bouton(T.lien.creer))
    const titreEnvoi = await screen.findByRole('heading', { name: T.lien.envoiTitre })
    await waitFor(() => expect(titreEnvoi).toHaveFocus())
    const adresse = `${window.location.origin}/cabinet-exemple/constat/#${JETON_LIEN}`
    const message = screen.getByLabelText(T.lien.messageLibelle) as HTMLTextAreaElement
    expect(message.value).toContain(adresse)
    expect(message.value).toContain('Camille Exemple vous envoie le constat amiable du dégât des eaux du 08/12/2026 (12 rue Fictive)')
    expect(screen.getByRole('link', { name: T.lien.sms }).getAttribute('href')).toBe(`sms:?&body=${encodeURIComponent(message.value)}`)
    expect(screen.getByRole('link', { name: T.lien.whatsapp }).getAttribute('href')).toBe(`https://wa.me/?text=${encodeURIComponent(message.value)}`)
    expect(screen.getByRole('link', { name: T.lien.email }).getAttribute('href')).toContain('mailto:?subject=')
    const [corps] = envois('liens')
    expect(corps).toMatchObject({ preuve: PREUVE, role: 'voisin', partie: 'B', createurNom: 'Camille Exemple' })
    expect(Object.keys(corps.instantane as object).filter((cle) => cle.startsWith('b_'))).toHaveLength(0)
    // Lien gardé avec le constat, sans changer sa date de dernière modification.
    const brouillon = lireBrouillonConstatDde(JETON)
    expect(brouillon?.lien).toMatchObject({ id: ID, suivi: SUIVI, role: 'voisin', partie: 'B', jeton: JETON_LIEN })
    // Empreinte de ce que l'invité voit, calculée sur les réponses de la création (jamais sur l'instantané relu).
    expect(brouillon?.lien?.empreinte).toBe(empreintePourLien({ ...VOISIN, b_nom: 'Nom saisi pour B' }, 'B'))
    fireEvent.click(bouton(T.lien.termine))
    await waitFor(() => expect(screen.getByRole('heading', { name: remplir(T.lien.suiviTitre, { partie: 'B' }) })).toHaveFocus())
    expect(screen.getByText(remplir(T.lien.dates, {
      cree: dateHeureLienSignalEau(brouillon?.lien?.creeLe ?? ''), echeance: dateHeureLienSignalEau(brouillon?.lien?.expireLe ?? ''),
    }))).toBeInTheDocument()
  })

  it('copie du message : presse-papiers absent ou refusé, la phrase propose de copier soi-même ; sinon « Message copié. »', async () => {
    reponses = { liens: ok({ id: ID, jeton: JETON_LIEN, suivi: SUIVI }, 201) }
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
    auRecap()
    ouvrirLien()
    fireEvent.click(bouton(T.lien.creer))
    await screen.findByRole('heading', { name: T.lien.envoiTitre })
    fireEvent.click(bouton(T.lien.copier))
    expect(screen.getByText(T.lien.copieImpossible)).toBeInTheDocument()
    const ecrire = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: ecrire }, configurable: true })
    fireEvent.click(bouton(T.lien.copier))
    expect(await screen.findByText(T.lien.copie)).toBeInTheDocument()
    expect(ecrire).toHaveBeenCalledWith((screen.getByLabelText(T.lien.messageLibelle) as HTMLTextAreaElement).value)
    ecrire.mockRejectedValueOnce(new DOMException('refus', 'NotAllowedError'))
    fireEvent.click(bouton(T.lien.copier))
    expect(await screen.findByText(T.lien.copieImpossible)).toBeInTheDocument()
  })

  it('fuite chez moi : le lien invite la partie A', async () => {
    reponses = { liens: ok({ id: ID, jeton: JETON_LIEN, suivi: SUIVI }, 201) }
    auRecap({ origin: 'chezmoi', me: 'B', s_adr: ADRESSE, b_nom: 'Camille Exemple' })
    ouvrirLien()
    expect(screen.getByRole('group', { name: remplir(T.lien.question, { partie: 'A' }) })).toBeInTheDocument()
    fireEvent.click(bouton(T.lien.creer))
    await screen.findByRole('heading', { name: T.lien.envoiTitre })
    expect(envois('liens')[0]).toMatchObject({ partie: 'A', createurNom: 'Camille Exemple' })
    expect(lireBrouillonConstatDde(JETON)?.lien?.partie).toBe('A')
  })

  it('parties communes : « {cabinet}, qui gère l’immeuble » proposé ; invitation envoyée par e-mail, confirmée à l’écran', async () => {
    reponses = { liens: ok({ id: ID, jeton: null, suivi: SUIVI }, 201) }
    auRecap({ origin: 'communes', me: 'A', s_adr: ADRESSE, a_nom: 'Camille Exemple' })
    ouvrirLien()
    fireEvent.click(screen.getByRole('radio', { name: choixCabinet }))
    fireEvent.click(bouton(remplir(T.lien.inviter, { cabinet: CABINET })))
    expect(await screen.findByText(`Invitation envoyée par e-mail à ${CABINET}.`)).toBeInTheDocument()
    expect(envois('liens')[0]).toMatchObject({ role: 'syndic', partie: 'B' })
    expect(screen.queryByRole('heading', { name: T.lien.envoiTitre })).toBeNull()
    expect(lireBrouillonConstatDde(JETON)?.lien).toMatchObject({ role: 'syndic', jeton: null })
  })

  it('cabinet injoignable : phrase de repli (autre personne ou impression) ; rien de gardé', async () => {
    reponses = { liens: ok({ error: 'syndic_injoignable' }, 409) }
    auRecap({ origin: 'communes', me: 'A', s_adr: ADRESSE, a_nom: 'Camille Exemple' })
    ouvrirLien()
    fireEvent.click(bouton(remplir(T.lien.inviter, { cabinet: CABINET })))
    expect(await screen.findByRole('alert')).toHaveTextContent(remplir(T.erreursEnvoi.syndic_injoignable, { cabinet: CABINET }))
    expect(lireBrouillonConstatDde(JETON)?.lien).toBeNull()
  })

  it('invitation du cabinet déjà enregistrée : dite « enregistrée », pas « partie »', async () => {
    reponses = { liens: ok({ error: 'syndic_deja_invite' }, 409) }
    auRecap({ origin: 'communes', me: 'A', s_adr: ADRESSE, a_nom: 'Camille Exemple' })
    ouvrirLien()
    fireEvent.click(bouton(remplir(T.lien.inviter, { cabinet: CABINET })))
    expect(await screen.findByRole('alert')).toHaveTextContent(`Une invitation à ${CABINET} est déjà enregistrée pour ce signalement.`)
  })

  it('sans nom du résident : création impossible, la phrase l’explique', () => {
    auRecap({ ...VOISIN, a_nom: '' })
    ouvrirLien()
    expect(screen.getByText(T.lien.nomRequis)).toBeInTheDocument()
    expect(bouton(T.lien.creer)).toBeDisabled()
  })

  it('bouton désactivé pendant l’envoi : un seul envoi', async () => {
    let liberer: (r: Response) => void = () => undefined
    reseau.mockImplementationOnce(() => new Promise<Response>((r) => { liberer = r }))
    auRecap()
    ouvrirLien()
    fireEvent.click(bouton(T.lien.creer))
    expect(bouton(T.lien.creer)).toBeDisabled()
    fireEvent.click(bouton(T.lien.creer))
    expect(reseau).toHaveBeenCalledTimes(1)
    await act(async () => { liberer(new Response(JSON.stringify({ id: ID, jeton: JETON_LIEN, suivi: SUIVI }), { status: 201 })) })
    expect(await screen.findByRole('heading', { name: T.lien.envoiTitre })).toBeInTheDocument()
  })
})

describe('lien de l’autre partie : suivi et reprise', () => {
  it('réponse reçue : « Reprendre la partie B » copie ses réponses et sa signature ; la reprise n’est envoyée qu’après le PDF, puis le lien est oublié', async () => {
    const reponse = { valeurs: { b_nom: 'Dominique Exemple', b_tel: '0611111111', a_nom: 'Ignoré' }, signature: SIGNATURE_B }
    reponses = { suivi: [ok({ etat: 'repondu', reponse }), ok({ etat: 'repondu', reponse }), ok({ etat: 'repris' })] }
    auRecap(VOISIN, LIEN_VOISIN)
    expect(await screen.findByText(remplir(T.lien.repondu, { partie: 'B' }))).toBeInTheDocument()
    expect(screen.getByText(remplir(T.lien.avantEcheance, { echeance: dateHeureLienSignalEau(LIEN.expireLe) }))).toBeInTheDocument()
    fireEvent.click(bouton(remplir(T.lien.reprendre, { partie: 'B' })))
    expect(await screen.findByText(remplir(T.lien.copiee, { partie: 'B' }))).toBeInTheDocument()
    const brouillon = lireBrouillonConstatDde(JETON)
    expect(brouillon?.valeurs).toMatchObject({ b_nom: 'Dominique Exemple', b_tel: '0611111111', a_nom: 'Camille Exemple' })
    // Signature jamais gardée sur l'appareil ; lien encore là, aucune reprise envoyée.
    expect(JSON.stringify(brouillon)).not.toContain(SIGNATURE_B)
    expect(brouillon?.lien).toEqual(LIEN_VOISIN)
    expect(envois('suivi').map((c) => c.action)).toEqual(['lire', 'lire'])
    fireEvent.click(bouton(T.fin.creer))
    expect(await screen.findByText(remplir(T.lien.ferme, { partie: 'B' }))).toBeInTheDocument()
    expect(simul.remplir).toHaveBeenCalledWith(expect.objectContaining({ b_nom: 'Dominique Exemple' }), expect.objectContaining({ B: SIGNATURE_B }))
    expect(envois('suivi').map((c) => c.action)).toEqual(['lire', 'lire', 'reprise'])
    expect(envois('suivi')[2]).toEqual({ id: ID, suivi: SUIVI, action: 'reprise' })
    expect(lireBrouillonConstatDde(JETON)?.lien).toBeNull()
  })

  it('PDF « à signer à la main » (sans signature) : aucune reprise', async () => {
    const reponse = { valeurs: { b_nom: 'Dominique Exemple' }, signature: SIGNATURE_B }
    reponses = { suivi: ok({ etat: 'repondu', reponse }) }
    auRecap(VOISIN, LIEN_VOISIN)
    fireEvent.click(await screen.findByRole('button', { name: remplir(T.lien.reprendre, { partie: 'B' }) }))
    await screen.findByText(remplir(T.lien.copiee, { partie: 'B' }))
    fireEvent.click(bouton(T.fin.imprimer))
    await screen.findByText(T.fin.pretSansSignature)
    expect(envois('suivi').map((c) => c.action)).not.toContain('reprise')
    expect(lireBrouillonConstatDde(JETON)?.lien).toEqual(LIEN_VOISIN)
  })

  it('PDF lancé avant la copie de la réponse : ignoré et sans reprise ; « Reprendre » désactivé pendant la création d’un PDF', async () => {
    const reponse = { valeurs: { b_nom: 'Dominique Exemple' }, signature: SIGNATURE_B }
    // La lecture de « Reprendre » est simulée à part (réponse retenue) : le routeur ne sert que le suivi et la reprise.
    reponses = { suivi: [ok({ etat: 'repondu', reponse }), ok({ etat: 'repris' })] }
    const PDF = { octets: new Uint8Array([37, 80, 68, 70]), coupes: [] }
    auRecap(VOISIN, LIEN_VOISIN)
    const reprendre = await screen.findByRole('button', { name: remplir(T.lien.reprendre, { partie: 'B' }) })
    // PDF en cours : « Reprendre » attend.
    let finirPremier: (r: typeof PDF) => void = () => undefined
    simul.remplir.mockImplementationOnce(() => new Promise((r) => { finirPremier = r }))
    fireEvent.click(bouton(T.fin.creer))
    expect(reprendre).toBeDisabled()
    await act(async () => { finirPremier(PDF) })
    await screen.findByText(T.fin.pret)
    // Lecture de la réponse lancée, puis un PDF lancé AVANT que la copie ne se fasse : ce PDF ne compte pas.
    let finirLecture: (r: Response) => void = () => undefined
    reseau.mockImplementationOnce(() => new Promise<Response>((r) => { finirLecture = r }))
    fireEvent.click(reprendre)
    let finirSecond: (r: typeof PDF) => void = () => undefined
    simul.remplir.mockImplementationOnce(() => new Promise((r) => { finirSecond = r }))
    fireEvent.click(bouton(T.fin.creer))
    await act(async () => { finirLecture(new Response(JSON.stringify({ etat: 'repondu', reponse }), { status: 200 })) })
    await screen.findByText(remplir(T.lien.copiee, { partie: 'B' }))
    await act(async () => { finirSecond(PDF) })
    expect(screen.queryByText(T.fin.pret)).toBeNull()
    expect(envois('suivi').map((c) => c.action)).toEqual(['lire', 'lire'])
    // Un PDF lancé après la copie porte la partie B : la reprise part.
    fireEvent.click(bouton(T.fin.creer))
    expect(await screen.findByText(remplir(T.lien.ferme, { partie: 'B' }))).toBeInTheDocument()
    expect(simul.remplir).toHaveBeenLastCalledWith(expect.objectContaining({ b_nom: 'Dominique Exemple' }), expect.objectContaining({ B: SIGNATURE_B }))
    expect(envois('suivi').map((c) => c.action)).toEqual(['lire', 'lire', 'reprise'])
  })

  it('copie, « Modifier », puis retour au récapitulatif : la copie reste (rien ne la réécrit), et le PDF signé envoie la reprise', async () => {
    const reponse = { valeurs: { b_nom: 'Dominique Exemple' }, signature: SIGNATURE_B }
    reponses = { suivi: [ok({ etat: 'repondu', reponse }), ok({ etat: 'repondu', reponse }), ok({ etat: 'repris' })] }
    auRecap(VOISIN, LIEN_VOISIN)
    fireEvent.click(await screen.findByRole('button', { name: remplir(T.lien.reprendre, { partie: 'B' }) }))
    await screen.findByText(remplir(T.lien.copiee, { partie: 'B' }))
    fireEvent.click(screen.getAllByRole('button', { name: /^Modifier/ })[0])
    expect(screen.queryByText(remplir(T.lien.copiee, { partie: 'B' }))).toBeNull()
    allerA(RECAP)
    expect(await screen.findByText(remplir(T.lien.copiee, { partie: 'B' }))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: remplir(T.lien.reprendre, { partie: 'B' }) })).toBeNull()
    fireEvent.click(bouton(T.fin.creer))
    expect(await screen.findByText(remplir(T.lien.ferme, { partie: 'B' }))).toBeInTheDocument()
    expect(simul.remplir).toHaveBeenCalledWith(expect.objectContaining({ b_nom: 'Dominique Exemple' }), expect.objectContaining({ B: SIGNATURE_B }))
    expect(envois('suivi').map((c) => c.action)).toEqual(['lire', 'lire', 'reprise'])
  })

  it('copie, puis une réponse de la partie B changée : sa signature est retirée, une note le dit ; le PDF signé n’envoie pas de reprise', async () => {
    const reponse = { valeurs: { b_nom: 'Dominique Exemple' }, signature: SIGNATURE_B }
    reponses = { suivi: [ok({ etat: 'repondu', reponse }), ok({ etat: 'repondu', reponse })] }
    auRecap(VOISIN, LIEN_VOISIN)
    fireEvent.click(await screen.findByRole('button', { name: remplir(T.lien.reprendre, { partie: 'B' }) }))
    await screen.findByText(remplir(T.lien.copiee, { partie: 'B' }))
    allerA(ETAPES.findIndex((e) => e.cle === 'b_identite'))
    fireEvent.change(screen.getByLabelText('Nom et prénom'), { target: { value: 'Dominique Exemple-Corrigé' } })
    expect(screen.getByText(remplir(T.lien.signatureRetiree, { partie: 'B' }))).toBeInTheDocument()
    allerA(RECAP)
    expect(screen.getByText(remplir(T.lien.signatureRetiree, { partie: 'B' }))).toBeInTheDocument()
    fireEvent.click(bouton(T.fin.creer))
    await screen.findByText(T.fin.pret)
    const [, signatures] = simul.remplir.mock.lastCall as [ValeursSignalEau, Record<string, string | null | undefined>]
    expect(signatures.B ?? null).toBeNull()
    expect(envois('suivi').map((c) => c.action)).not.toContain('reprise')
    expect(lireBrouillonConstatDde(JETON)?.lien).toEqual(LIEN_VOISIN)
  })

  it.each([
    ['une réponse commune (origine de la fuite)', 'cause', () => fireEvent.click(screen.getByLabelText('Chez A (chez moi)'))],
    ['une réponse du résident (son téléphone)', 'a_identite', () => fireEvent.change(screen.getByLabelText('Téléphone'), { target: { value: '0699999999' } })],
  ])('copie, puis %s changée (arbitrage 40 : l’invité a signé tout le constat) : sa signature est retirée, une note le dit ; aucune reprise', async (_cas, cle, changer) => {
    const reponse = { valeurs: { b_nom: 'Dominique Exemple' }, signature: SIGNATURE_B }
    reponses = { suivi: [ok({ etat: 'repondu', reponse }), ok({ etat: 'repondu', reponse })] }
    auRecap(COMMUN, lienSur(COMMUN))
    fireEvent.click(await screen.findByRole('button', { name: remplir(T.lien.reprendre, { partie: 'B' }) }))
    await screen.findByText(remplir(T.lien.copiee, { partie: 'B' }))
    allerA(ETAPES.findIndex((e) => e.cle === cle))
    changer()
    expect(screen.getByText(remplir(T.lien.signatureRetiree, { partie: 'B' }))).toBeInTheDocument()
    allerA(RECAP)
    fireEvent.click(bouton(T.fin.creer))
    await screen.findByText(T.fin.pret)
    const [, signatures] = simul.remplir.mock.lastCall as [ValeursSignalEau, Record<string, string | null | undefined>]
    expect(signatures.B ?? null).toBeNull()
    expect(envois('suivi').map((c) => c.action)).not.toContain('reprise')
  })

  it('copie, puis une réponse remise à l’identique (rien de changé) : la signature importée reste', async () => {
    const reponse = { valeurs: { b_nom: 'Dominique Exemple' }, signature: SIGNATURE_B }
    reponses = { suivi: [ok({ etat: 'repondu', reponse }), ok({ etat: 'repondu', reponse })] }
    auRecap(COMMUN, lienSur(COMMUN))
    fireEvent.click(await screen.findByRole('button', { name: remplir(T.lien.reprendre, { partie: 'B' }) }))
    await screen.findByText(remplir(T.lien.copiee, { partie: 'B' }))
    allerA(ETAPES.findIndex((e) => e.cle === 'cause'))
    fireEvent.click(screen.getByLabelText('Chez B (chez le voisin)'))
    expect(screen.queryByText(remplir(T.lien.signatureRetiree, { partie: 'B' }))).toBeNull()
  })

  it('copie, puis « Fait à » rempli et « Le » changé (arbitrage 43 : ni l’un ni l’autre n’est montré à l’invité) : la signature importée reste ; la reprise part après le PDF', async () => {
    const reponse = { valeurs: { b_nom: 'Dominique Exemple' }, signature: SIGNATURE_B }
    reponses = { suivi: [ok({ etat: 'repondu', reponse }), ok({ etat: 'repondu', reponse }), ok({ etat: 'repris' })] }
    auRecap({ ...COMMUN, sig_date: '2026-12-08' }, lienSur(COMMUN))
    fireEvent.click(await screen.findByRole('button', { name: remplir(T.lien.reprendre, { partie: 'B' }) }))
    await screen.findByText(remplir(T.lien.copiee, { partie: 'B' }))
    allerA(ETAPES.findIndex((e) => e.cle === 'sign'))
    fireEvent.change(screen.getByLabelText('Fait à'), { target: { value: 'Ville Exemple' } })
    fireEvent.change(screen.getByLabelText('Le'), { target: { value: '2026-12-10' } })
    expect(screen.queryByText(remplir(T.lien.signatureRetiree, { partie: 'B' }))).toBeNull()
    allerA(RECAP)
    expect(await screen.findByText(remplir(T.lien.copiee, { partie: 'B' }))).toBeInTheDocument()
    fireEvent.click(bouton(T.fin.creer))
    expect(await screen.findByText(remplir(T.lien.ferme, { partie: 'B' }))).toBeInTheDocument()
    expect(simul.remplir).toHaveBeenLastCalledWith(
      expect.objectContaining({ sig_lieu: 'Ville Exemple', sig_date: '2026-12-10' }), expect.objectContaining({ B: SIGNATURE_B }),
    )
    expect(envois('suivi').map((c) => c.action)).toEqual(['lire', 'lire', 'reprise'])
  })

  it('textes de la copie (arbitrages 40 et 43) : une réponse vue ou donnée par l’invité retire sa signature importée, pas « Fait à » ni « Le »', () => {
    expect(T.lien.copiee).toBe(
      'La partie {partie} est dans votre constat, avec sa signature. Créez le PDF sans changer ses réponses ni les vôtres : le lien sera fermé ensuite. Sa signature porte sur le constat tel qu’elle l’a lu : si vous changez une réponse qu’elle a lue ou donnée, sa signature sera retirée. « Fait à » et « Le » peuvent changer.',
    )
    expect(T.lien.signatureRetiree).toMatch(/^Une réponse du constat a changé après la signature de la partie \{partie\}/)
    expect(T.lien.signatureAnterieure).toBe(
      'La partie {partie} est dans votre constat, sans sa signature : elle a signé une version antérieure du constat, changée depuis la création du lien. Elle doit signer à nouveau, sur papier ou par un nouveau lien.',
    )
    expect(T.lien.partage).toMatch(/Avant de signer, elle voit vos réponses/)
  })

  it('lien expiré au suivi : oublié, la phrase le dit', async () => {
    reponses = { suivi: ok({ etat: 'expire' }) }
    auRecap(VOISIN, LIEN)
    expect(await screen.findByText(T.lien.expire)).toBeInTheDocument()
    expect(lireBrouillonConstatDde(JETON)?.lien).toBeNull()
  })

  it('suivi : une lecture à l’ouverture, puis au plus une toutes les 10 secondes, et seulement page visible', async () => {
    vi.useFakeTimers()
    reponses = { suivi: ok({ etat: 'en_attente' }) }
    auRecap(VOISIN, LIEN)
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(envois('suivi')).toHaveLength(1)
    expect(screen.getByText(T.lien.enAttente)).toBeInTheDocument()
    await act(async () => { await vi.advanceTimersByTimeAsync(9_999) })
    expect(envois('suivi')).toHaveLength(1)
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
    expect(envois('suivi')).toHaveLength(2)
    // Page masquée : plus aucune lecture ; à son retour, la lecture reprend.
    const visibilite = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    await act(async () => { await vi.advanceTimersByTimeAsync(120_000) })
    expect(envois('suivi')).toHaveLength(2)
    visibilite.mockReturnValue('visible')
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(envois('suivi')).toHaveLength(3)
  })

  it('« Annuler le lien » : question, puis annulation au serveur ; lien oublié', async () => {
    reponses = { suivi: [ok({ etat: 'en_attente' }), ok({ etat: 'annule' })] }
    auRecap(VOISIN, LIEN)
    await screen.findByText(T.lien.enAttente)
    fireEvent.click(bouton(T.lien.annuler))
    const question = screen.getByRole('group', { name: T.lien.annulerQuestion })
    await waitFor(() => expect(question).toHaveFocus())
    fireEvent.click(within(question).getByRole('button', { name: T.lien.annulerConfirmer }))
    expect(await screen.findByText(T.lien.annule)).toBeInTheDocument()
    expect(envois('suivi').at(-1)).toEqual({ id: ID, suivi: SUIVI, action: 'annuler' })
    expect(lireBrouillonConstatDde(JETON)?.lien).toBeNull()
  })
})

// Tâche 14, correction du tour 2 (arbitrages 42 et 44) : la réponse de l'invité porte sur ce qu'il a vu à l'ouverture du
// lien. À la reprise, sa signature n'est importée que si les déclarations du constat sont encore celles-là (empreinte
// posée à la création) ; sinon, ses réponses sont copiées sans elle, une note le dit et aucun PDF n'envoie la reprise.
describe('lien de l’autre partie : réponse sur une version antérieure du constat', () => {
  const REPONSE = { valeurs: { b_nom: 'Dominique Exemple', b_tel: '0611111111' }, signature: SIGNATURE_B }
  const groupe = (question: string) => within(screen.getByRole('group', { name: question }))

  /** Lien créé depuis le récapitulatif, puis `ensuite` (réponses changées ou non) ; l'outil est fermé, constat et lien gardés. */
  async function creerLien(valeurs: ValeursSignalEau, ensuite: () => void = () => undefined) {
    reponses = { liens: ok({ id: ID, jeton: JETON_LIEN, suivi: SUIVI }, 201) }
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: RECAP, valeurs, preuve: PREUVE })
    const vue = rendre()
    fireEvent.click(screen.getByRole('button', { name: T.accueil.reprendre }))
    ouvrirLien()
    fireEvent.click(bouton(T.lien.creer))
    fireEvent.click(await screen.findByRole('button', { name: T.lien.termine }))
    ensuite()
    vue.unmount()
  }
  /** Outil rouvert plus tard : la réponse de l'invité est lue à l'ouverture, puis « Reprendre la partie B ». */
  async function rouvrirEtReprendre() {
    reponses = { suivi: [ok({ etat: 'repondu', reponse: REPONSE }), ok({ etat: 'repondu', reponse: REPONSE }), ok({ etat: 'repris' })] }
    rendre()
    fireEvent.click(screen.getByRole('button', { name: T.accueil.reprendre }))
    allerA(RECAP)
    fireEvent.click(await screen.findByRole('button', { name: remplir(T.lien.reprendre, { partie: 'B' }) }))
  }
  /** Signatures passées au dernier PDF. */
  const signaturesDuPdf = () => (simul.remplir.mock.lastCall as [ValeursSignalEau, Record<string, string | null | undefined>])[1]

  it('création, puis l’origine de la fuite changée, puis « Reprendre » : réponses copiées, signature non importée, une note le dit ; le PDF signé n’envoie pas de reprise', async () => {
    await creerLien(COMMUN, () => {
      allerA(ETAPES.findIndex((e) => e.cle === 'cause'))
      fireEvent.click(screen.getByLabelText('Chez A (chez moi)'))
    })
    await rouvrirEtReprendre()
    const note = await screen.findByText(remplir(T.lien.signatureAnterieure, { partie: 'B' }))
    await waitFor(() => expect(note).toHaveFocus())
    expect(screen.queryByText(remplir(T.lien.copiee, { partie: 'B' }))).toBeNull()
    expect(screen.queryByRole('button', { name: remplir(T.lien.reprendre, { partie: 'B' }) })).toBeNull()
    expect(lireBrouillonConstatDde(JETON)?.valeurs).toMatchObject({ b_nom: 'Dominique Exemple', b_tel: '0611111111', c_orig: 'A' })
    fireEvent.click(bouton(T.fin.creer))
    await screen.findByText(T.fin.pret)
    expect(simul.remplir).toHaveBeenLastCalledWith(expect.objectContaining({ b_nom: 'Dominique Exemple' }), expect.anything())
    expect(signaturesDuPdf().B ?? null).toBeNull()
    expect(envois('suivi').map((c) => c.action)).not.toContain('reprise')
    expect(lireBrouillonConstatDde(JETON)?.lien).toMatchObject({ id: ID })
  })

  it('création, puis « Reprendre » sans rien changer : signature importée ; la reprise part après le PDF signé', async () => {
    await creerLien(COMMUN)
    await rouvrirEtReprendre()
    expect(await screen.findByText(remplir(T.lien.copiee, { partie: 'B' }))).toBeInTheDocument()
    expect(screen.queryByText(remplir(T.lien.signatureAnterieure, { partie: 'B' }))).toBeNull()
    fireEvent.click(bouton(T.fin.creer))
    expect(await screen.findByText(remplir(T.lien.ferme, { partie: 'B' }))).toBeInTheDocument()
    expect(signaturesDuPdf().B).toBe(SIGNATURE_B)
    expect(envois('suivi').map((c) => c.action)).toEqual(['lire', 'lire', 'reprise'])
  })

  it('création, puis « Fait à », « Le » et une réponse masquée qui le reste changés (arbitrage 43) : signature importée', async () => {
    await creerLien({ ...COMMUN, c_rech: 'non', sig_date: '2026-12-08' }, () => {
      allerA(ETAPES.findIndex((e) => e.cle === 'sign'))
      fireEvent.change(screen.getByLabelText('Fait à'), { target: { value: 'Ville Exemple' } })
      fireEvent.change(screen.getByLabelText('Le'), { target: { value: '2026-12-10' } })
      allerA(ETAPES.findIndex((e) => e.cle === 'cause'))
      const recherche = 'Une recherche de fuite a-t-elle été faite ?'
      fireEvent.click(groupe(recherche).getByLabelText('Oui'))
      fireEvent.change(screen.getByLabelText('Par qui ?'), { target: { value: 'Réponse masquée ensuite' } })
      fireEvent.click(groupe(recherche).getByLabelText('Non'))
      expect(screen.queryByLabelText('Par qui ?')).toBeNull()
    })
    expect(lireBrouillonConstatDde(JETON)?.valeurs).toMatchObject({ sig_lieu: 'Ville Exemple', sig_date: '2026-12-10', c_rech_par: 'Réponse masquée ensuite' })
    await rouvrirEtReprendre()
    expect(await screen.findByText(remplir(T.lien.copiee, { partie: 'B' }))).toBeInTheDocument()
    expect(screen.queryByText(remplir(T.lien.signatureAnterieure, { partie: 'B' }))).toBeNull()
  })

  it('brouillon d’avant l’empreinte (lien sans elle) : réponses copiées, signature non importée, une note le dit ; ni plantage ni reprise', async () => {
    reponses = { suivi: [ok({ etat: 'repondu', reponse: REPONSE }), ok({ etat: 'repondu', reponse: REPONSE })] }
    auRecap(VOISIN, LIEN)
    fireEvent.click(await screen.findByRole('button', { name: remplir(T.lien.reprendre, { partie: 'B' }) }))
    expect(await screen.findByText(remplir(T.lien.signatureAnterieure, { partie: 'B' }))).toBeInTheDocument()
    expect(lireBrouillonConstatDde(JETON)?.valeurs).toMatchObject({ b_nom: 'Dominique Exemple' })
    fireEvent.click(bouton(T.fin.creer))
    await screen.findByText(T.fin.pret)
    expect(signaturesDuPdf().B ?? null).toBeNull()
    expect(envois('suivi').map((c) => c.action)).not.toContain('reprise')
  })
})

describe('effacer ou recommencer avec un lien en cours', () => {
  it('« Effacer mes réponses » : la question annonce l’annulation ; le lien est annulé au serveur AVANT l’effacement', async () => {
    reponses = { suivi: ok({ etat: 'annule' }) }
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: VOISIN, preuve: PREUVE, lien: LIEN })
    rendre()
    fireEvent.click(bouton(TC.effacement.bouton))
    expect(screen.getByText(T.lien.effacementAnnule)).toBeInTheDocument()
    fireEvent.click(bouton(TC.effacement.confirmer))
    expect(bouton(TC.effacement.confirmer)).toBeDisabled()
    // Tant que l'annulation n'a pas répondu, rien n'est effacé.
    expect(lireBrouillonConstatDde(JETON)).not.toBeNull()
    await waitFor(() => expect(lireBrouillonConstatDde(JETON)).toBeNull())
    expect(envois('suivi')).toEqual([{ id: ID, suivi: SUIVI, action: 'annuler' }])
    expect(screen.queryByText(remplir(T.lien.annulationEchouee, { echeance: dateHeureLienSignalEau(LIEN.expireLe) }))).toBeNull()
  })

  it('réseau coupé : l’effacement se fait quand même, et l’écran dit que le lien reste utilisable jusqu’à son échéance', async () => {
    reseau.mockImplementationOnce(async () => { throw new TypeError('Failed to fetch') })
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: VOISIN, preuve: PREUVE, lien: LIEN })
    rendre()
    fireEvent.click(bouton(TC.effacement.bouton))
    fireEvent.click(bouton(TC.effacement.confirmer))
    expect(await screen.findByText(remplir(T.lien.annulationEchouee, { echeance: dateHeureLienSignalEau(LIEN.expireLe) }))).toBeInTheDocument()
    expect(lireBrouillonConstatDde(JETON)).toBeNull()
  })

  it('« Commencer un nouveau constat » : l’avertissement annonce l’annulation ; annulation puis nouveau constat sans lien', async () => {
    reponses = { suivi: ok({ etat: 'annule' }) }
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: 2, valeurs: VOISIN, preuve: PREUVE, lien: LIEN })
    rendre()
    fireEvent.click(bouton(ORIGINES_SIGNALEAU.voisin.titre))
    const groupe = screen.getByRole('group', { name: T.nouveau.titre })
    expect(within(groupe).getByText(T.lien.effacementAnnule)).toBeInTheDocument()
    fireEvent.click(within(groupe).getByRole('button', { name: T.nouveau.commencer }))
    await waitFor(() => expect(envois('suivi')).toEqual([{ id: ID, suivi: SUIVI, action: 'annuler' }]))
    await waitFor(() => expect(lireBrouillonConstatDde(JETON)?.lien).toBeNull())
    expect(lireBrouillonConstatDde(JETON)?.valeurs.a_nom).toBeUndefined()
  })
})

describe('demande de devis', () => {
  it('pas de dommages déclarés par le résident : pas de bloc devis', () => {
    auRecap({ ...VOISIN, a_dom: 'non' })
    expect(screen.queryByRole('button', { name: T.devis.ouvrir })).toBeNull()
  })

  it('dommages déclarés : formulaire pré-rempli et modifiable ; envoyé à Vitfix, sans rien de l’autre partie ; confirmation', async () => {
    reponses = { devis: ok({ ok: true }, 201) }
    auRecap({ ...VOISIN, a_dom: 'oui', a_dom_nat: 'Plafond taché', a_meme: true, s_cp: '75000', s_ville: 'Paris', a_ass: 'Assureur Fictif', b_nom: 'Dominique Exemple', b_tel: '0611111111' })
    fireEvent.click(bouton(T.devis.ouvrir))
    expect(screen.getByText(remplir(T.devis.destinataire, { cabinet: CABINET }))).toBeInTheDocument()
    expect(screen.getByLabelText(T.devis.champs.nom)).toHaveValue('Camille Exemple')
    expect(screen.getByLabelText(T.devis.champs.telephone)).toHaveValue('0600000000')
    expect(screen.getByLabelText(T.devis.champs.adresse)).toHaveValue('12 rue Fictive, 75000 Paris')
    expect(screen.getByLabelText(T.devis.champs.dommages)).toHaveValue('Plafond taché')
    expect(screen.getByLabelText(T.devis.champs.assureur)).toHaveValue('Assureur Fictif')
    fireEvent.change(screen.getByLabelText(T.devis.champs.dommages), { target: { value: 'Plafond taché, parquet gonflé' } })
    fireEvent.click(bouton(T.devis.envoyer))
    const envoyee = await screen.findByText(T.devis.envoyee)
    await waitFor(() => expect(envoyee).toHaveFocus())
    const [corps] = envois('devis')
    expect(corps).toEqual({
      preuve: PREUVE, nom: 'Camille Exemple', telephone: '0600000000', adresse: '12 rue Fictive, 75000 Paris',
      dommages: 'Plafond taché, parquet gonflé', assureur: 'Assureur Fictif',
    })
    expect(JSON.stringify(corps)).not.toContain('Dominique')
    expect(Object.keys(corps).some((cle) => cle.startsWith('b_'))).toBe(false)
  })

  it('contrôle à l’écran avec le schéma de la route : champ vide ou e-mail faux, aucune requête ; erreur reliée au champ, focus sur le premier', async () => {
    auRecap({ ...VOISIN, a_dom: 'oui', a_tel: '' })
    fireEvent.click(bouton(T.devis.ouvrir))
    fireEvent.change(screen.getByLabelText(T.devis.champs.email), { target: { value: 'pas-une-adresse' } })
    fireEvent.click(bouton(T.devis.envoyer))
    expect(reseau).not.toHaveBeenCalled()
    const telephone = screen.getByLabelText(T.devis.champs.telephone)
    await waitFor(() => expect(telephone).toHaveFocus())
    expect(telephone).toHaveAttribute('aria-invalid', 'true')
    expect(telephone).toHaveAccessibleDescription(T.devis.aRemplir)
    expect(screen.getByLabelText(T.devis.champs.email)).toHaveAccessibleDescription(T.devis.emailInvalide)
  })

  it('limite du jour atteinte : la phrase le dit, sans le texte du serveur', async () => {
    reponses = { devis: ok({ error: 'plafond_devis' }, 429) }
    auRecap({ ...VOISIN, a_dom: 'oui', a_dom_nat: 'Plafond taché', a_adr: '3 allée Fictive' })
    fireEvent.click(bouton(T.devis.ouvrir))
    fireEvent.click(bouton(T.devis.envoyer))
    expect(await screen.findByRole('alert')).toHaveTextContent(T.erreursEnvoi.plafond_devis)
    expect(T.erreursEnvoi.plafond_devis).toMatch(/par jour/)
  })

  it('service momentanément indisponible (503) : phrase fixe qui propose d’imprimer le constat', async () => {
    reponses = { devis: ok({ error: 'indisponible' }, 503) }
    auRecap({ ...VOISIN, a_dom: 'oui', a_dom_nat: 'Plafond taché', a_adr: '3 allée Fictive' })
    fireEvent.click(bouton(T.devis.ouvrir))
    fireEvent.click(bouton(T.devis.envoyer))
    expect(await screen.findByRole('alert')).toHaveTextContent(T.erreursEnvoi.indisponible)
    expect(T.erreursEnvoi.indisponible).toMatch(/imprimez le constat/)
  })
})
