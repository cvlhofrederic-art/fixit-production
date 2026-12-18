// tests/components/vitfixsignal/signaleau-lien.test.tsx
//
// Constat Signal'Eau (plan du 09/12/2026, tâche 13, arbitrages 30 et 34) : lien de l'autre partie et demande de devis
// sur les écrans du résident.
//   - choix de la personne invitée : le cabinet seulement quand la fuite vient des parties communes ;
//   - création : écran d'envoi (message, SMS, WhatsApp, e-mail, copie), adresse /<identifiant>/constat/#<jeton> ;
//   - suivi : au plus toutes les 15 secondes, seulement page visible ; échéance affichée ; « Reprendre la partie B »
//     lit la réponse ; la reprise (qui l'efface du serveur) n'est envoyée qu'au téléchargement du PDF signé qui la
//     porte, jamais à sa seule création (audit du lot 2, M1) ; lien oublié ensuite ;
//   - signature reçue par le lien : zone en lecture seule, « Retirer la signature reçue » ; aucune reprise si la
//     signature du constat n'est plus exactement celle reçue (audit du lot 2, M2) ;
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
import OutilSignalEauQr, { copiePourLien } from '@/components/vitfixsignal/signaleau/OutilSignalEauQr'
import { INTERVALLE_SUIVI_LIEN_MS, adresseSinistreSignalEau, dateHeureLienSignalEau } from '@/components/vitfixsignal/signaleau/LienSignalEauQr'
import { TEXTES_CONSTAT_DDE as TC } from '@/lib/vitfixsignal/constat-dde/textes'
import { empreintePourLien } from '@/lib/vitfixsignal/constat-dde/liens'
import {
  cleBrouillonConstatDde, enregistrerBrouillonConstatDde, enregistrerLienConstatDde, lireBrouillonConstatDde, type LienBrouillonConstatDde,
} from '@/lib/vitfixsignal/constat-dde/stockage'
import { ORIGINES_SIGNALEAU, etapesSignalEau, type ValeursSignalEau } from '@/lib/vitfixsignal/signaleau/modele'
import { TEXTES_SIGNALEAU as T } from '@/lib/vitfixsignal/signaleau/textes'

const JETON = '0123456789abcdef0123456789abcdef'
const CABINET = 'Cabinet Exemple'
const ADRESSE = '12 rue Fictive'
const PREUVE = `11111111-2222-4333-8444-555555555555.66666666-7777-4888-8999-aaaaaaaaaaaa.4102444800.${'a'.repeat(64)}`
const ID = '11111111-2222-4333-8444-555555555555'
const JETON_LIEN = 'e'.repeat(64)
const SUIVI = 'd'.repeat(64)
/** Vrai PNG d'un pixel : la réponse lue au suivi est relue par le schéma, qui contrôle l'image (audit du lot 2, B4). */
const SIGNATURE_B = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
/** Image rendue par une zone de signature tracée sur cet écran (contexte 2D simulé). */
const TRACE = 'data:image/png;base64,VFJBQ0U='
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
      preuve={null} habillage={{ couleurPrincipale: null, couleurAccent: null }} lienActif devisActif {...sur}
    />,
  )
}

/** Constat resté au récapitulatif, avec une preuve valable gardée, repris depuis l'accueil de l'outil. */
function auRecap(valeurs: ValeursSignalEau = VOISIN, lien: LienBrouillonConstatDde | null = null, sur: Partial<Props> = {}) {
  enregistrerBrouillonConstatDde({ jeton: JETON, etape: RECAP, valeurs, preuve: PREUVE, ...(lien ? { lien } : {}) })
  rendre(sur)
  fireEvent.click(screen.getByRole('button', { name: T.accueil.reprendre }))
}
const bouton = (nom: string | RegExp) => screen.getByRole('button', { name: nom })
/** Va à l'étape `n` (index) par la navigation des étapes. */
const allerA = (n: number) => fireEvent.click(bouton(remplir(T.etapes.aller, { n: n + 1, titre: ETAPES[n].titre })))
const ouvrirLien = () => fireEvent.click(bouton(T.lien.ouvrir))
/** Appui sur « Télécharger » du document affiché (jsdom ne télécharge rien : la navigation est retenue). */
function telecharger() {
  const lienPdf = screen.getByRole('link', { name: T.document.telecharger })
  lienPdf.addEventListener('click', (e) => e.preventDefault(), { once: true })
  fireEvent.click(lienPdf)
}
const actionsSuivi = () => envois('suivi').map((c) => c.action)
type CauseNote = 'signatureRetiree' | 'signatureRetireeParVous' | 'signatureAnterieure'
/** Note d'une signature reçue retirée ou non reprise : elle commence par sa cause (la suite dépend du rôle et du lien). */
const debutNote = (cause: CauseNote) => (texte: string) => texte.startsWith(remplir(T.lien[cause], { partie: 'B' }))
/** La même note, entière : la cause, puis comment faire signer de nouveau (relecture juridique de la tâche 16, I3). */
const noteEntiere = (cause: CauseNote, suite: keyof typeof T.lien.signerDeNouveau) =>
  `${remplir(T.lien[cause], { partie: 'B' })} ${remplir(T.lien.signerDeNouveau[suite], { cabinet: CABINET, echeance: dateHeureLienSignalEau(LIEN.expireLe) })}`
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

// Relecture juridique de la tâche 16 (I8) : on peut écrire ce qu'on sait de l'autre partie, comme sur le papier ; chacun
// signe lui-même. Le lien n'est cité que s'il existe ou peut être créé.
describe('première étape de l’autre partie : ce que la personne peut en faire', () => {
  const COMMUNES: ValeursSignalEau = { origin: 'communes', me: 'A', s_adr: ADRESSE, a_nom: 'Camille Exemple' }
  it.each([
    ['voisin, lien proposé', VOISIN, true, 'personne'],
    ['voisin, lien éteint par le cabinet', VOISIN, false, 'personneSansLien'],
    ['parties communes, lien proposé', COMMUNES, true, 'cabinet'],
    ['parties communes, lien éteint par le cabinet', COMMUNES, false, 'cabinetSansLien'],
  ] as const)('%s', (_cas, valeurs, lienActif, cle) => {
    auRecap(valeurs, null, { lienActif })
    const etapes = etapesSignalEau(valeurs)
    const n = etapes.findIndex((e) => e.partie === 'B')
    fireEvent.click(bouton(remplir(T.etapes.aller, { n: n + 1, titre: etapes[n].titre })))
    expect(screen.getByText(remplir(T.etapes.autrePartie[cle], { cabinet: CABINET }))).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/[{][a-z]+[}]/)
  })

  it('lien déjà en cours alors que le cabinet a éteint le lien depuis : il reste cité', () => {
    reponses = { suivi: ok({ etat: 'en_attente' }) }
    auRecap(VOISIN, LIEN_VOISIN, { lienActif: false })
    allerA(ETAPES.findIndex((e) => e.partie === 'B'))
    expect(screen.getByText(T.etapes.autrePartie.personne)).toBeInTheDocument()
  })

  it('textes : écrire ce qu’on sait, faire remplir, ou passer ; chacun signe lui-même', () => {
    expect(T.etapes.autrePartie).toEqual({
      personne: 'Cette partie concerne l’autre personne. Vous pouvez écrire ce que vous savez, la lui faire remplir sur ce téléphone ou par un lien, ou la passer. Dans tous les cas, c’est elle qui signe.',
      personneSansLien: 'Cette partie concerne l’autre personne. Vous pouvez écrire ce que vous savez, la lui faire remplir sur ce téléphone, ou la passer. Dans tous les cas, c’est elle qui signe.',
      cabinet: 'Cette partie concerne {cabinet}, qui gère l’immeuble. Vous pouvez écrire ce que vous savez, l’inviter à la remplir par un lien, ou la passer. Dans tous les cas, c’est {cabinet} qui signe.',
      cabinetSansLien: 'Cette partie concerne {cabinet}, qui gère l’immeuble. Vous pouvez écrire ce que vous savez, ou la passer. Dans tous les cas, c’est {cabinet} qui signe.',
    })
  })
})

// Demande du 11/12/2026 : à la dernière étape de sa propre partie, le résident apprend que le lien de l'autre partie se
// crée à la fin du constat ; sans cela, il ne le découvre qu'au récapitulatif.
describe('dernière étape de votre partie : le lien se crée à la fin du constat', () => {
  const COMMUNES: ValeursSignalEau = { origin: 'communes', me: 'A', s_adr: ADRESSE, a_nom: 'Camille Exemple' }
  const CHEZ_MOI: ValeursSignalEau = { origin: 'chezmoi', me: 'B', s_adr: ADRESSE }
  const INCONNUE: ValeursSignalEau = { origin: 'inconnu', me: 'A', s_adr: ADRESSE }
  const texte = (cle: keyof typeof T.etapes.lienEnFin) => remplir(T.etapes.lienEnFin[cle], { cabinet: CABINET, bouton: T.lien.ouvrir })
  /** Index de la dernière étape de `partie`. */
  const derniere = (valeurs: ValeursSignalEau, partie: 'A' | 'B') =>
    etapesSignalEau(valeurs).reduce((dernier, e, i) => (e.partie === partie ? i : dernier), -1)
  /** Va à l'étape `n` (index) des étapes de `valeurs`. */
  const aller = (valeurs: ValeursSignalEau, n: number) => {
    const etapes = etapesSignalEau(valeurs)
    fireEvent.click(bouton(remplir(T.etapes.aller, { n: n + 1, titre: etapes[n].titre })))
  }

  it.each([
    ['fuite chez le voisin : fin de la partie A, celle du résident', VOISIN, 'A', 'personne'],
    ['parties communes : fin de la partie A, invitation de {cabinet}', COMMUNES, 'A', 'cabinet'],
    ['fuite chez moi : fin de la partie B, celle du résident', CHEZ_MOI, 'B', 'personne'],
    ['origine inconnue : fin de la partie A, celle du résident', INCONNUE, 'A', 'personne'],
  ] as const)('%s', (_cas, valeurs, partie, cle) => {
    auRecap(valeurs)
    aller(valeurs, derniere(valeurs, partie))
    expect(screen.getByText(texte(cle))).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/[{][a-z]+[}]/)
  })

  it.each([
    ['résident en partie A', VOISIN, 'A'],
    ['résident en partie B', CHEZ_MOI, 'B'],
  ] as const)('sur cette étape seulement (%s)', (_cas, valeurs, partie) => {
    auRecap(valeurs)
    const cible = derniere(valeurs, partie)
    etapesSignalEau(valeurs).forEach((_e, n) => {
      aller(valeurs, n)
      if (n === cible) expect(screen.getByText(texte('personne'))).toBeInTheDocument()
      else expect(screen.queryByText(texte('personne'))).toBeNull()
    })
  })

  it('lien éteint par le cabinet : aucun avertissement', () => {
    auRecap(VOISIN, null, { lienActif: false })
    aller(VOISIN, derniere(VOISIN, 'A'))
    expect(screen.queryByText(texte('personne'))).toBeNull()
  })

  it('sans preuve de signalement : aucun avertissement (le lien ne pourrait pas être créé)', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: RECAP, valeurs: VOISIN })
    rendre()
    fireEvent.click(screen.getByRole('button', { name: T.accueil.reprendre }))
    aller(VOISIN, derniere(VOISIN, 'A'))
    expect(screen.queryByText(texte('personne'))).toBeNull()
  })

  it('lien déjà créé : aucun avertissement', () => {
    reponses = { suivi: ok({ etat: 'en_attente' }) }
    auRecap(VOISIN, LIEN_VOISIN)
    aller(VOISIN, derniere(VOISIN, 'A'))
    expect(screen.queryByText(texte('personne'))).toBeNull()
  })

  it('textes : aller jusqu’à la fin du constat, avec le nom du bouton', () => {
    expect(T.etapes.lienEnFin).toEqual({
      personne: 'Pour faire remplir sa partie à l’autre personne, sur son téléphone, allez jusqu’à la fin du constat : le lien se crée à la dernière étape, avec le bouton « {bouton} ».',
      cabinet: 'Pour inviter {cabinet} à remplir sa partie, allez jusqu’à la fin du constat : l’invitation se crée à la dernière étape, avec le bouton « {bouton} ».',
    })
  })
})

describe('lien de l’autre partie : création', () => {
  it('fuite chez le voisin : pas de choix du cabinet ; aucune requête avant « Créer le lien » ; prévenu que la reprise ne se fait que depuis ce téléphone', async () => {
    auRecap()
    ouvrirLien()
    expect(screen.queryByRole('radio', { name: choixCabinet })).toBeNull()
    expect(screen.getByRole('radio', { name: T.lien.voisin })).toBeChecked()
    expect(screen.getByText(T.lien.appareil)).toBeInTheDocument()
    expect(screen.getByText(T.lien.unique)).toBeInTheDocument()
    // Relecture juridique de la tâche 16 (I2) : avant de créer le lien, ce qui est gardé en ligne et la règle de retrait.
    expect(screen.getByText(remplir(T.lien.partage.voisin, { cabinet: CABINET }))).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('heading', { name: T.lien.ouvrir })).toHaveFocus())
    expect(reseau).not.toHaveBeenCalled()
  })

  it('création pour le voisin : écran d’envoi, adresse /<identifiant>/constat/#<jeton>, SMS, WhatsApp, e-mail ; partie B, sans aucune réponse de la partie B', async () => {
    reponses = { liens: ok({ id: ID, jeton: JETON_LIEN, suivi: SUIVI, expireLe: '2027-01-05T08:59:00.000Z' }, 201) }
    auRecap({ ...VOISIN, b_nom: 'Nom saisi pour B' })
    ouvrirLien()
    fireEvent.click(bouton(T.lien.creer))
    const titreEnvoi = await screen.findByRole('heading', { name: T.lien.envoiTitre })
    await waitFor(() => expect(titreEnvoi).toHaveFocus())
    const adresse = `${window.location.origin}/cabinet-exemple/constat/#${JETON_LIEN}`
    const message = screen.getByLabelText(T.lien.messageLibelle) as HTMLTextAreaElement
    expect(message.value).toContain(adresse)
    // Relecture juridique de la tâche 16 (I10) : une invitation, pas une demande ; rien n'est « envoyé » par ce message.
    expect(message.value).toContain('Bonjour, Camille Exemple prépare un constat amiable pour le dégât des eaux du 08/12/2026 (12 rue Fictive) et vous propose d’en remplir votre partie. Vous pouvez la remplir et la signer sur votre téléphone')
    expect(message.value).not.toMatch(/vous envoie le constat|Merci de/)
    expect(screen.getByText(T.lien.envoiSous)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: T.lien.sms }).getAttribute('href')).toBe(`sms:?&body=${encodeURIComponent(message.value)}`)
    // Audit du lot 2, B1 : plus de wa.me (le message, donc le jeton du lien, partait dans une adresse d'un site tiers) ;
    // sans partage natif, l'appli s'ouvre par son propre schéma, sans passer par un site.
    const whatsapp = screen.getByRole('link', { name: T.lien.whatsapp })
    expect(whatsapp.getAttribute('href')).toBe(`whatsapp://send?text=${encodeURIComponent(message.value)}`)
    expect(whatsapp.getAttribute('target')).toBeNull()
    expect(document.body.innerHTML).not.toContain('wa.me')
    expect(screen.getAllByRole('link').map((l) => l.getAttribute('href') ?? '').filter((href) => /^https?:/.test(href))).toEqual([])
    expect(screen.getByRole('link', { name: T.lien.email }).getAttribute('href')).toContain('mailto:?subject=')
    const [corps] = envois('liens')
    expect(corps).toMatchObject({ preuve: PREUVE, role: 'voisin', partie: 'B', createurNom: 'Camille Exemple' })
    expect(Object.keys(corps.instantane as object).filter((cle) => cle.startsWith('b_'))).toHaveLength(0)
    // Lien gardé avec le constat, sans changer sa date de dernière modification.
    const brouillon = lireBrouillonConstatDde(JETON)
    expect(brouillon?.lien).toMatchObject({ id: ID, suivi: SUIVI, role: 'voisin', partie: 'B', jeton: JETON_LIEN })
    // Échéance : celle que la route a écrite, plus une estimation faite sur l'horloge du téléphone (tâche 16).
    expect(brouillon?.lien?.expireLe).toBe('2027-01-05T08:59:00.000Z')
    // Empreinte de ce que l'invité voit, calculée sur les réponses de la création (jamais sur l'instantané relu).
    expect(brouillon?.lien?.empreinte).toBe(empreintePourLien({ ...VOISIN, b_nom: 'Nom saisi pour B' }, 'B'))
    fireEvent.click(bouton(T.lien.termine))
    await waitFor(() => expect(screen.getByRole('heading', { name: remplir(T.lien.suiviTitre, { partie: 'B' }) })).toHaveFocus())
    expect(screen.getByText(remplir(T.lien.dates, {
      cree: dateHeureLienSignalEau(brouillon?.lien?.creeLe ?? ''), echeance: dateHeureLienSignalEau(brouillon?.lien?.expireLe ?? ''),
    }))).toBeInTheDocument()
  })

  // Revue finale de la branche (D1) : « numéro et rue » est pré-rempli avec l'adresse ENTIÈRE de l'immeuble ; le code
  // postal et la ville saisis ensuite ne sont pas répétés (même contrôle que le PDF, une seule fonction).
  it('adresse du sinistre sur une ligne : code postal et ville déjà écrits dans « numéro et rue » jamais répétés', () => {
    const entiere = '12 rue Fictive, 75000 Paris'
    expect(adresseSinistreSignalEau({ s_adr: entiere, s_cp: '75000', s_ville: 'Paris' })).toBe(entiere)
    expect(adresseSinistreSignalEau({ s_adr: ` ${entiere} `, s_cp: ' 75000 ', s_ville: 'PARIS' })).toBe(entiere)
    expect(adresseSinistreSignalEau({ s_adr: entiere, s_cp: '75000' })).toBe(entiere)
    // Comme avant : parties vides sans séparateur, code postal et ville ajoutés quand ils manquent.
    expect(adresseSinistreSignalEau({ s_adr: '12 rue Fictive', s_cp: '75000', s_ville: 'Paris' })).toBe(entiere)
    expect(adresseSinistreSignalEau({ s_adr: '12 rue Fictive' })).toBe('12 rue Fictive')
    expect(adresseSinistreSignalEau({ s_cp: '75000', s_ville: 'Paris' })).toBe('75000 Paris')
    expect(adresseSinistreSignalEau({})).toBe('')
    // Une ville seule peut être le nom de la rue ; le code postal d'une autre ville n'est pas « déjà écrit ».
    expect(adresseSinistreSignalEau({ s_adr: '12 rue de Paris', s_cp: '75001', s_ville: 'Paris' })).toBe('12 rue de Paris, 75001 Paris')
    expect(adresseSinistreSignalEau({ s_adr: entiere, s_cp: '69000', s_ville: 'Lyon' })).toBe(`${entiere}, 69000 Lyon`)
  })

  it('message au voisin, adresse entière dans « numéro et rue », code postal et ville remplis : « 75000 Paris » une seule fois', async () => {
    reponses = { liens: ok({ id: ID, jeton: JETON_LIEN, suivi: SUIVI, expireLe: '2027-01-05T08:59:00.000Z' }, 201) }
    auRecap({ ...VOISIN, s_adr: '12 rue Fictive, 75000 Paris', s_cp: '75000', s_ville: 'Paris' })
    ouvrirLien()
    fireEvent.click(bouton(T.lien.creer))
    await screen.findByRole('heading', { name: T.lien.envoiTitre })
    const message = screen.getByLabelText(T.lien.messageLibelle) as HTMLTextAreaElement
    expect(message.value).toContain('dégât des eaux du 08/12/2026 (12 rue Fictive, 75000 Paris) et vous propose')
    expect(message.value.split('75000 Paris')).toHaveLength(2)
  })

  it('échéance absente de la réponse (page ouverte avant la mise en ligne) : estimée sur l’horloge du téléphone, 30 jours moins une heure', async () => {
    reponses = { liens: ok({ id: ID, jeton: JETON_LIEN, suivi: SUIVI }, 201) }
    auRecap()
    ouvrirLien()
    const avant = Date.now()
    fireEvent.click(bouton(T.lien.creer))
    await screen.findByRole('heading', { name: T.lien.envoiTitre })
    const expire = Date.parse(lireBrouillonConstatDde(JETON)?.lien?.expireLe ?? '')
    expect(expire).toBeGreaterThanOrEqual(avant + 30 * 24 * 3_600_000 - 3_600_000)
    expect(expire).toBeLessThanOrEqual(Date.now() + 30 * 24 * 3_600_000 - 3_600_000)
  })

  it('partage natif disponible : « WhatsApp » et « Envoyer avec une autre appli » passent par lui, aucun lien vers un site ; échec annoncé, abandon tu', async () => {
    reponses = { liens: ok({ id: ID, jeton: JETON_LIEN, suivi: SUIVI }, 201) }
    const partager = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'share', { value: partager, configurable: true })
    try {
      auRecap()
      ouvrirLien()
      fireEvent.click(bouton(T.lien.creer))
      await screen.findByRole('heading', { name: T.lien.envoiTitre })
      const message = (screen.getByLabelText(T.lien.messageLibelle) as HTMLTextAreaElement).value
      expect(screen.queryByRole('link', { name: T.lien.whatsapp })).toBeNull()
      expect(document.body.innerHTML).not.toContain('wa.me')
      expect(document.body.innerHTML).not.toContain('whatsapp://')
      fireEvent.click(bouton(T.lien.whatsapp))
      expect(partager).toHaveBeenLastCalledWith({ text: message })
      fireEvent.click(bouton(T.lien.partager))
      expect(partager).toHaveBeenCalledTimes(2)
      // Partage abandonné par la personne : rien à dire ; autre échec : la phrase propose les autres moyens.
      partager.mockRejectedValueOnce(new DOMException('abandon', 'AbortError'))
      fireEvent.click(bouton(T.lien.whatsapp))
      await act(async () => { await Promise.resolve() })
      expect(screen.queryByText(T.lien.partageImpossible)).toBeNull()
      partager.mockRejectedValueOnce(new DOMException('refus', 'NotAllowedError'))
      fireEvent.click(bouton(T.lien.whatsapp))
      expect(await screen.findByText(T.lien.partageImpossible)).toBeInTheDocument()
    } finally {
      Reflect.deleteProperty(navigator, 'share')
    }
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
    // Le cabinet invité ne « remplit pas sur son téléphone » : la phrase suit le choix.
    expect(screen.getByText(remplir(T.lien.partage.syndic, { cabinet: CABINET }))).toBeInTheDocument()
    expect(screen.queryByText(remplir(T.lien.partage.voisin, { cabinet: CABINET }))).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: T.lien.voisin }))
    expect(screen.getByText(remplir(T.lien.partage.voisin, { cabinet: CABINET }))).toBeInTheDocument()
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

  // Audit du lot 2, B5 : la page de l'invité montre ces textes sous l'en-tête du cabinet ; une adresse web y servirait à
  // de l'hameçonnage. La route la refuse ; l'outil la refuse avant tout envoi, en nommant la réponse à corriger.
  it.each([
    ['« :// » dans l’adresse du sinistre', { s_adr: '12 rue Fictive, voir https://exemple.test' }, ['Le sinistre : Adresse (numéro et rue)']],
    ['« www. » dans le nom du résident', { a_nom: 'Camille www.exemple.test' }, [`${ETAPES.find((e) => e.cle === 'a_identite')?.titre} : Nom et prénom`]],
    ['deux réponses', { s_adr: 'WWW.exemple.test', s_ville: 'ftp://exemple.test' }, ['Le sinistre : Adresse (numéro et rue)', 'Le sinistre : Ville']],
  ])('adresse web dans une réponse (%s) : aucune requête, la phrase nomme la réponse à corriger', async (_cas, sur, questions) => {
    auRecap({ ...VOISIN, ...sur })
    ouvrirLien()
    fireEvent.click(bouton(T.lien.creer))
    const alerte = await screen.findByRole('alert')
    expect(alerte).toHaveTextContent(remplir(T.lien.adresseWebRefusee, { questions: questions.map((q) => `« ${q} »`).join(', ') }))
    expect(T.lien.adresseWebRefusee).toMatch(/adresse (de site )?web/)
    expect(reseau).not.toHaveBeenCalled()
    expect(lireBrouillonConstatDde(JETON)?.lien).toBeNull()
  })

  it('adresse web dans une réponse que l’invité ne voit pas (réponse masquée, partie invitée) : rien n’est refusé, elle ne part pas', async () => {
    reponses = { liens: ok({ id: ID, jeton: JETON_LIEN, suivi: SUIVI }, 201) }
    auRecap({ ...VOISIN, b_nom: 'www.exemple.test', sig_lieu: 'https://exemple.test', a_qual: 'proprietaire', a_pr_nom: 'www.exemple.test' })
    ouvrirLien()
    fireEvent.click(bouton(T.lien.creer))
    await screen.findByRole('heading', { name: T.lien.envoiTitre })
    expect(JSON.stringify(envois('liens')[0])).not.toContain('exemple.test')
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
  it('réponse reçue : « Reprendre la partie B » copie ses réponses et sa signature ; la reprise n’est envoyée qu’au téléchargement du PDF signé, puis le lien est oublié', async () => {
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
    await screen.findByText(T.fin.pret)
    expect(simul.remplir).toHaveBeenCalledWith(expect.objectContaining({ b_nom: 'Dominique Exemple' }), expect.objectContaining({ B: SIGNATURE_B }))
    // PDF signé créé, pas encore téléchargé : la réponse reste en ligne, le lien n'est pas fermé (audit du lot 2, M1).
    expect(actionsSuivi()).toEqual(['lire', 'lire'])
    expect(screen.queryByText(remplir(T.lien.ferme, { partie: 'B' }))).toBeNull()
    expect(lireBrouillonConstatDde(JETON)?.lien).toEqual(LIEN_VOISIN)
    telecharger()
    expect(await screen.findByText(remplir(T.lien.ferme, { partie: 'B' }))).toBeInTheDocument()
    expect(actionsSuivi()).toEqual(['lire', 'lire', 'reprise'])
    expect(envois('suivi')[2]).toEqual({ id: ID, suivi: SUIVI, action: 'reprise' })
    expect(lireBrouillonConstatDde(JETON)?.lien).toBeNull()
    // Le même document téléchargé une seconde fois : plus rien n'est envoyé.
    telecharger()
    expect(envois('suivi')).toHaveLength(3)
  })

  it('PDF signé créé, puis écran quitté sans téléchargement : aucune reprise, la réponse reste en ligne (audit du lot 2, M1)', async () => {
    const reponse = { valeurs: { b_nom: 'Dominique Exemple' }, signature: SIGNATURE_B }
    reponses = { suivi: [ok({ etat: 'repondu', reponse }), ok({ etat: 'repondu', reponse }), ok({ etat: 'repris' })] }
    auRecap(VOISIN, LIEN_VOISIN)
    fireEvent.click(await screen.findByRole('button', { name: remplir(T.lien.reprendre, { partie: 'B' }) }))
    await screen.findByText(remplir(T.lien.copiee, { partie: 'B' }))
    fireEvent.click(bouton(T.fin.creer))
    await screen.findByText(T.fin.pret)
    // Écran quitté (« Modifier »), puis retrouvé : le document n'y est plus, rien n'a été envoyé.
    fireEvent.click(screen.getAllByRole('button', { name: /^Modifier/ })[0])
    allerA(RECAP)
    expect(await screen.findByText(remplir(T.lien.copiee, { partie: 'B' }))).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: T.document.telecharger })).toBeNull()
    expect(actionsSuivi()).toEqual(['lire', 'lire'])
    expect(lireBrouillonConstatDde(JETON)?.lien).toEqual(LIEN_VOISIN)
  })

  it('PDF signé créé, puis outil fermé sans téléchargement : aucune reprise', async () => {
    const reponse = { valeurs: { b_nom: 'Dominique Exemple' }, signature: SIGNATURE_B }
    reponses = { suivi: [ok({ etat: 'repondu', reponse }), ok({ etat: 'repondu', reponse }), ok({ etat: 'repris' })] }
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: RECAP, valeurs: VOISIN, preuve: PREUVE, lien: LIEN_VOISIN })
    const vue = rendre()
    fireEvent.click(screen.getByRole('button', { name: T.accueil.reprendre }))
    fireEvent.click(await screen.findByRole('button', { name: remplir(T.lien.reprendre, { partie: 'B' }) }))
    await screen.findByText(remplir(T.lien.copiee, { partie: 'B' }))
    fireEvent.click(bouton(T.fin.creer))
    await screen.findByText(T.fin.pret)
    vue.unmount()
    await act(async () => { await Promise.resolve() })
    expect(actionsSuivi()).toEqual(['lire', 'lire'])
    expect(lireBrouillonConstatDde(JETON)?.lien).toEqual(LIEN_VOISIN)
  })

  it('deux appuis sur « Télécharger » pendant la reprise : une seule reprise, aucune alerte de fermeture', async () => {
    const reponse = { valeurs: { b_nom: 'Dominique Exemple' }, signature: SIGNATURE_B }
    reponses = { suivi: [ok({ etat: 'repondu', reponse }), ok({ etat: 'repondu', reponse })] }
    auRecap(VOISIN, LIEN_VOISIN)
    fireEvent.click(await screen.findByRole('button', { name: remplir(T.lien.reprendre, { partie: 'B' }) }))
    await screen.findByText(remplir(T.lien.copiee, { partie: 'B' }))
    fireEvent.click(bouton(T.fin.creer))
    await screen.findByText(T.fin.pret)
    let finirReprise: (r: Response) => void = () => undefined
    reseau.mockImplementationOnce(() => new Promise<Response>((r) => { finirReprise = r }))
    telecharger()
    telecharger()
    await act(async () => { await Promise.resolve() })
    expect(actionsSuivi().filter((action) => action === 'reprise')).toHaveLength(1)
    expect(screen.queryByRole('alert')).toBeNull()
    await act(async () => { finirReprise(new Response(JSON.stringify({ etat: 'repris' }), { status: 200 })) })
    expect(await screen.findByText(remplir(T.lien.ferme, { partie: 'B' }))).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('reprise refusée au téléchargement (panne) : alerte, « Fermer le lien » la renvoie', async () => {
    const reponse = { valeurs: { b_nom: 'Dominique Exemple' }, signature: SIGNATURE_B }
    reponses = { suivi: [ok({ etat: 'repondu', reponse }), ok({ etat: 'repondu', reponse }), ok({ error: 'serveur' }, 500), ok({ etat: 'repris' })] }
    auRecap(VOISIN, LIEN_VOISIN)
    fireEvent.click(await screen.findByRole('button', { name: remplir(T.lien.reprendre, { partie: 'B' }) }))
    await screen.findByText(remplir(T.lien.copiee, { partie: 'B' }))
    fireEvent.click(bouton(T.fin.creer))
    await screen.findByText(T.fin.pret)
    telecharger()
    expect(await screen.findByRole('alert')).toHaveTextContent(remplir(T.lien.fermetureEchouee, { echeance: dateHeureLienSignalEau(LIEN.expireLe) }))
    expect(lireBrouillonConstatDde(JETON)?.lien).toEqual(LIEN_VOISIN)
    fireEvent.click(bouton(T.lien.fermer))
    expect(await screen.findByText(remplir(T.lien.ferme, { partie: 'B' }))).toBeInTheDocument()
    expect(actionsSuivi()).toEqual(['lire', 'lire', 'reprise', 'reprise'])
  })

  it('PDF « à signer à la main » (sans signature), même téléchargé : aucune reprise', async () => {
    const reponse = { valeurs: { b_nom: 'Dominique Exemple' }, signature: SIGNATURE_B }
    reponses = { suivi: ok({ etat: 'repondu', reponse }) }
    auRecap(VOISIN, LIEN_VOISIN)
    fireEvent.click(await screen.findByRole('button', { name: remplir(T.lien.reprendre, { partie: 'B' }) }))
    await screen.findByText(remplir(T.lien.copiee, { partie: 'B' }))
    fireEvent.click(bouton(T.fin.imprimer))
    await screen.findByText(T.fin.pretSansSignature)
    telecharger()
    await act(async () => { await Promise.resolve() })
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
    // Ce PDF, créé avant la copie, ne porte pas la partie B : son téléchargement n'envoie rien.
    telecharger()
    await act(async () => { await Promise.resolve() })
    expect(actionsSuivi()).toEqual(['lire'])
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
    // Un PDF lancé après la copie porte la partie B : la reprise part à son téléchargement.
    fireEvent.click(bouton(T.fin.creer))
    await screen.findByText(T.fin.pret)
    telecharger()
    expect(await screen.findByText(remplir(T.lien.ferme, { partie: 'B' }))).toBeInTheDocument()
    expect(simul.remplir).toHaveBeenLastCalledWith(expect.objectContaining({ b_nom: 'Dominique Exemple' }), expect.objectContaining({ B: SIGNATURE_B }))
    expect(envois('suivi').map((c) => c.action)).toEqual(['lire', 'lire', 'reprise'])
  })

  it('copie, « Modifier », puis retour au récapitulatif : la copie reste (rien ne la réécrit), et le PDF signé téléchargé envoie la reprise', async () => {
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
    await screen.findByText(T.fin.pret)
    telecharger()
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
    expect(screen.getByText(debutNote('signatureRetiree'))).toBeInTheDocument()
    allerA(RECAP)
    expect(screen.getByText(debutNote('signatureRetiree'))).toBeInTheDocument()
    fireEvent.click(bouton(T.fin.creer))
    await screen.findByText(T.fin.pret)
    const [, signatures] = simul.remplir.mock.lastCall as [ValeursSignalEau, Record<string, string | null | undefined>]
    expect(signatures.B ?? null).toBeNull()
    telecharger()
    await act(async () => { await Promise.resolve() })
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
    expect(screen.getByText(debutNote('signatureRetiree'))).toBeInTheDocument()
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
    expect(screen.queryByText(debutNote('signatureRetiree'))).toBeNull()
  })

  it('copie, puis « Fait à » rempli et « Le » changé (arbitrage 43 : ni l’un ni l’autre n’est montré à l’invité) : la signature importée reste ; la reprise part au téléchargement du PDF', async () => {
    const reponse = { valeurs: { b_nom: 'Dominique Exemple' }, signature: SIGNATURE_B }
    reponses = { suivi: [ok({ etat: 'repondu', reponse }), ok({ etat: 'repondu', reponse }), ok({ etat: 'repris' })] }
    auRecap({ ...COMMUN, sig_date: '2026-12-08' }, lienSur(COMMUN))
    fireEvent.click(await screen.findByRole('button', { name: remplir(T.lien.reprendre, { partie: 'B' }) }))
    await screen.findByText(remplir(T.lien.copiee, { partie: 'B' }))
    allerA(ETAPES.findIndex((e) => e.cle === 'sign'))
    fireEvent.change(screen.getByLabelText('Fait à'), { target: { value: 'Ville Exemple' } })
    fireEvent.change(screen.getByLabelText('Le'), { target: { value: '2026-12-10' } })
    expect(screen.queryByText(debutNote('signatureRetiree'))).toBeNull()
    allerA(RECAP)
    expect(await screen.findByText(remplir(T.lien.copiee, { partie: 'B' }))).toBeInTheDocument()
    fireEvent.click(bouton(T.fin.creer))
    await screen.findByText(T.fin.pret)
    telecharger()
    expect(await screen.findByText(remplir(T.lien.ferme, { partie: 'B' }))).toBeInTheDocument()
    expect(simul.remplir).toHaveBeenLastCalledWith(
      expect.objectContaining({ sig_lieu: 'Ville Exemple', sig_date: '2026-12-10' }), expect.objectContaining({ B: SIGNATURE_B }),
    )
    expect(envois('suivi').map((c) => c.action)).toEqual(['lire', 'lire', 'reprise'])
  })

  it('textes de la copie (arbitrages 40 et 43) : une réponse vue ou donnée par l’invité retire sa signature importée, pas « Fait à » ni « Le »', () => {
    expect(T.lien.copiee).toBe(
      'La partie {partie} est dans votre constat, avec sa signature. Créez le PDF, puis téléchargez-le : le lien sera fermé à ce moment-là. Sa signature porte sur le constat tel qu’elle l’a lu : si vous changez une réponse qu’elle a lue ou donnée, sa signature sera retirée. « Fait à » et « Le » peuvent changer.',
    )
    // Audit du lot 2, M1 : le lien se ferme au téléchargement, plus à la création du PDF ; les textes le disent.
    expect(T.lien.ferme).toBe('Le PDF téléchargé porte la partie {partie} et sa signature. Le lien est fermé : la réponse n’est plus gardée en ligne.')
    expect(T.lien.signatureRetiree).toBe('Une réponse du constat a changé après la signature de la partie {partie} : sa signature est retirée du constat.')
    expect(T.lien.signatureRetireeParVous).toBe('Vous avez retiré la signature reçue de la partie {partie}.')
    expect(T.lien.signatureAnterieure).toBe('La partie {partie} est dans votre constat, sans sa signature : elle a signé une version antérieure du constat, changée depuis la création du lien.')
  })

  // Relecture juridique de la tâche 16 (I3, décision 56) : « par un nouveau lien » n'était pas toujours possible (lien en
  // cours à annuler d'abord ; une seule invitation du cabinet par signalement), et la première réponse reste en ligne.
  it('signature à refaire : comment, selon le rôle du lien et selon qu’il est encore en cours ; la première réponse reste en ligne jusqu’à l’annulation', () => {
    expect(T.lien.signerDeNouveau).toEqual({
      voisin: 'Pour qu’elle signe de nouveau, imprimez le constat, ou annulez ce lien puis créez-en un nouveau (trois liens au plus par signalement). Tant que le lien n’est pas annulé, sa première réponse reste gardée en ligne, jusqu’au lendemain du {echeance} au plus tard.',
      syndic: 'Pour que {cabinet} signe de nouveau, imprimez le constat : une seule invitation par e-mail est possible pour un signalement. Annulez le lien pour effacer sa première réponse, gardée en ligne jusqu’au lendemain du {echeance} au plus tard.',
      voisinSansLien: 'Pour qu’elle signe de nouveau, imprimez le constat, ou créez un nouveau lien depuis le récapitulatif (trois liens au plus par signalement).',
      syndicSansLien: 'Pour que {cabinet} signe de nouveau, imprimez le constat : une seule invitation par e-mail est possible pour un signalement.',
      // Correction du tour 1 : aucun nouveau lien ne peut être créé (lien éteint par le cabinet, preuve expirée).
      voisinPapier: 'Pour qu’elle signe de nouveau, imprimez le constat : un nouveau lien n’est plus proposé. Annulez le lien pour effacer sa première réponse, gardée en ligne jusqu’au lendemain du {echeance} au plus tard.',
      voisinSansLienPapier: 'Pour qu’elle signe de nouveau, imprimez le constat : un nouveau lien n’est plus proposé.',
    })
    expect(T.lien.annulerQuestionSignature).toBe('Annuler le lien ? La première réponse de la partie {partie}, gardée en ligne, sera effacée. Ce qu’elle a répondu reste dans votre constat.')
    for (const t of [T.lien.signatureRetiree, T.lien.signatureRetireeParVous, T.lien.signatureAnterieure, ...Object.values(T.lien.signerDeNouveau)]) {
      expect(t).not.toMatch(/par un nouveau lien/)
    }
  })

  // Revue finale de la branche : la ligne d'un lien expiré n'est supprimée qu'au nettoyage quotidien qui suit. La durée
  // de garde annoncée est donc partout « au plus tard le lendemain de l'expiration », jamais l'échéance elle-même.
  it('durée de garde en ligne : aucune phrase ne l’arrête à l’échéance du lien', () => {
    const phrases = [...Object.values(T.lien.signerDeNouveau), T.lien.annulationEchouee, TC.lienEnCours.annulationEchouee, T.lien.partage.voisin, T.lien.partage.syndic]
    for (const t of phrases) expect(t).not.toMatch(/gardées? en ligne,? jusqu’au \{echeance\}/)
    for (const t of phrases.filter((p) => /gardées? en ligne/.test(p))) expect(t).toMatch(/lendemain/)
    expect(T.lien.annulationEchouee).toBe(TC.lienEnCours.annulationEchouee)
  })

  it('textes d’avant la création du lien (I2, I5, I8, I10) et de son annulation (m1)', () => {
    expect(T.lien.partage.voisin).toBe(
      'La personne invitée remplit sa partie sur son téléphone. Avant de signer, elle voit vos réponses, sans votre signature : sa signature vaut pour tout le constat. Ne changez plus vos réponses une fois le lien créé, sauf « Fait à » et « Le » : sinon sa signature ne sera pas reprise. Vos réponses sont gardées en ligne, pour le compte de {cabinet}, jusqu’à la fermeture ou l’annulation du lien, et au plus tard jusqu’au lendemain de son expiration.',
    )
    // Le cabinet invité reçoit un e-mail : il ne « remplit pas sur son téléphone », et c'est lui qui lit les réponses.
    expect(T.lien.partage.syndic).toBe(
      '{cabinet} reçoit l’invitation par e-mail. Avant de signer, il voit vos réponses, sans votre signature : sa signature vaut pour tout le constat. Ne changez plus vos réponses une fois l’invitation envoyée, sauf « Fait à » et « Le » : sinon sa signature ne sera pas reprise. Vos réponses sont gardées en ligne jusqu’à la fermeture ou l’annulation du lien, et au plus tard jusqu’au lendemain de son expiration.',
    )
    expect(T.lien.unique).toBe('Le lien est unique, valable 30 jours, pour une seule personne. Il n’ouvre que ce constat. N’attendez pas sa réponse pour déclarer le sinistre à votre assureur.')
    expect(T.lien.envoiSous).toBe('À l’autre personne, par le moyen de votre choix. Le message est déjà rédigé. Le lien est pour elle : ne remplissez pas et ne signez pas à sa place.')
    expect(T.lien.message).toBe('Bonjour, {nom} prépare un constat amiable pour le dégât des eaux{date}{adresse} et vous propose d’en remplir votre partie. Vous pouvez la remplir et la signer sur votre téléphone, sans rien installer, avec ce lien valable jusqu’au {echeance} : {url}')
    expect(T.lien.annulerQuestion).toBe('Annuler le lien ? La personne ne pourra plus l’ouvrir. Si elle a déjà répondu, sa réponse sera effacée.')
  })

  it('signature retirée, lien du voisin en cours : la note dit comment refaire signer ; la carte du lien propose d’elle-même de l’annuler, sans prendre le focus', async () => {
    const reponse = { valeurs: { b_nom: 'Dominique Exemple' }, signature: SIGNATURE_B }
    reponses = { suivi: [ok({ etat: 'repondu', reponse }), ok({ etat: 'repondu', reponse }), ok({ etat: 'annule' })] }
    auRecap(VOISIN, LIEN_VOISIN)
    fireEvent.click(await screen.findByRole('button', { name: remplir(T.lien.reprendre, { partie: 'B' }) }))
    await screen.findByText(remplir(T.lien.copiee, { partie: 'B' }))
    // Signature intacte : rien n'est proposé d'office.
    expect(screen.queryByRole('group', { name: remplir(T.lien.annulerQuestionSignature, { partie: 'B' }) })).toBeNull()
    allerA(ETAPES.findIndex((e) => e.cle === 'b_identite'))
    fireEvent.change(screen.getByLabelText('Nom et prénom'), { target: { value: 'Dominique Exemple-Corrigé' } })
    expect(screen.getByText(noteEntiere('signatureRetiree', 'voisin'))).toBeInTheDocument()
    allerA(RECAP)
    const question = screen.getByRole('group', { name: remplir(T.lien.annulerQuestionSignature, { partie: 'B' }) })
    expect(question).not.toHaveFocus()
    expect(screen.queryByRole('group', { name: T.lien.annulerQuestion })).toBeNull()
    // Jamais d'annulation d'office : rien n'est parti tant que la personne n'a pas confirmé.
    expect(actionsSuivi()).not.toContain('annuler')
    fireEvent.click(within(question).getByRole('button', { name: T.lien.annulerConfirmer }))
    expect(await screen.findByText(T.lien.annule)).toBeInTheDocument()
    expect(actionsSuivi().at(-1)).toBe('annuler')
    // Lien annulé : la note ne parle plus de l'annuler ni d'une réponse gardée en ligne.
    expect(screen.getByText(noteEntiere('signatureRetiree', 'voisinSansLien'))).toBeInTheDocument()
  })

  // Correction du tour 1 : la note ne promet un nouveau lien que s'il peut être créé (réglage du cabinet, preuve valable).
  it('signature retirée, lien éteint par le cabinet depuis : la note ne propose plus de créer un lien, en cours comme annulé', async () => {
    const reponse = { valeurs: { b_nom: 'Dominique Exemple' }, signature: SIGNATURE_B }
    reponses = { suivi: [ok({ etat: 'repondu', reponse }), ok({ etat: 'repondu', reponse }), ok({ etat: 'annule' })] }
    auRecap(VOISIN, LIEN_VOISIN, { lienActif: false })
    fireEvent.click(await screen.findByRole('button', { name: remplir(T.lien.reprendre, { partie: 'B' }) }))
    await screen.findByText(remplir(T.lien.copiee, { partie: 'B' }))
    allerA(ETAPES.findIndex((e) => e.cle === 'b_identite'))
    fireEvent.change(screen.getByLabelText('Nom et prénom'), { target: { value: 'Dominique Exemple-Corrigé' } })
    const note = screen.getByText(noteEntiere('signatureRetiree', 'voisinPapier'))
    expect(note).not.toHaveTextContent(/créez/)
    allerA(RECAP)
    const question = screen.getByRole('group', { name: remplir(T.lien.annulerQuestionSignature, { partie: 'B' }) })
    fireEvent.click(within(question).getByRole('button', { name: T.lien.annulerConfirmer }))
    expect(await screen.findByText(T.lien.annule)).toBeInTheDocument()
    expect(screen.getByText(noteEntiere('signatureRetiree', 'voisinSansLienPapier'))).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/créez un nouveau lien|créez-en un nouveau/)
  })

  it('signature retirée : « Garder le lien » referme la proposition, « Annuler le lien » la rouvre avec la même phrase', async () => {
    const reponse = { valeurs: { b_nom: 'Dominique Exemple' }, signature: SIGNATURE_B }
    reponses = { suivi: [ok({ etat: 'repondu', reponse }), ok({ etat: 'repondu', reponse })] }
    auRecap(VOISIN, LIEN_VOISIN)
    fireEvent.click(await screen.findByRole('button', { name: remplir(T.lien.reprendre, { partie: 'B' }) }))
    await screen.findByText(remplir(T.lien.copiee, { partie: 'B' }))
    allerA(ETAPES.findIndex((e) => e.cle === 'b_identite'))
    fireEvent.change(screen.getByLabelText('Nom et prénom'), { target: { value: 'Dominique Exemple-Corrigé' } })
    allerA(RECAP)
    const nomQuestion = remplir(T.lien.annulerQuestionSignature, { partie: 'B' })
    fireEvent.click(within(screen.getByRole('group', { name: nomQuestion })).getByRole('button', { name: T.lien.annulerGarder }))
    expect(screen.queryByRole('group', { name: nomQuestion })).toBeNull()
    await waitFor(() => expect(bouton(T.lien.annuler)).toHaveFocus())
    fireEvent.click(bouton(T.lien.annuler))
    expect(screen.getByRole('group', { name: nomQuestion })).toBeInTheDocument()
    expect(actionsSuivi()).not.toContain('annuler')
  })

  it('cabinet invité, signature non reprise : imprimer (une seule invitation par signalement) ; la carte propose d’annuler le lien pour effacer sa réponse', async () => {
    const reponse = { valeurs: { b_nom: 'Syndicat Exemple' }, signature: SIGNATURE_B }
    reponses = { suivi: [ok({ etat: 'repondu', reponse }), ok({ etat: 'repondu', reponse })] }
    // Lien sans empreinte (brouillon d'avant) : la signature n'est jamais importée.
    auRecap({ ...VOISIN, origin: 'communes' }, { ...LIEN, role: 'syndic', jeton: null })
    fireEvent.click(await screen.findByRole('button', { name: remplir(T.lien.reprendre, { partie: 'B' }) }))
    const note = await screen.findByText(noteEntiere('signatureAnterieure', 'syndic'))
    expect(note).toHaveTextContent('Pour que Cabinet Exemple signe de nouveau, imprimez le constat')
    expect(screen.getByRole('group', { name: remplir(T.lien.annulerQuestionSignature, { partie: 'B' }) })).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/\{[a-z]+\}/)
  })

  // Audit du lot 2, B4 : une signature qui n'est pas un vrai PNG aux dimensions de la zone n'arrive jamais à l'écran.
  it.each([
    ['un autre contenu sous l’étiquette « image/png »', 'data:image/png;base64,QkJC'],
    ['un PNG plus grand que la zone', `data:image/png;base64,${btoa(String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0xea, 0x60, 0, 0, 0xea, 0x60, 8, 6, 0, 0, 0, 0, 0, 0, 0))}`],
  ])('réponse dont la signature est %s : jamais proposée à la reprise, rien de copié', async (_cas, signature) => {
    reponses = { suivi: ok({ etat: 'repondu', reponse: { valeurs: { b_nom: 'Dominique Exemple' }, signature } }) }
    auRecap(VOISIN, LIEN_VOISIN)
    await waitFor(() => expect(envois('suivi')).toHaveLength(1))
    await act(async () => { await Promise.resolve() })
    expect(screen.queryByRole('button', { name: remplir(T.lien.reprendre, { partie: 'B' }) })).toBeNull()
    expect(screen.queryByText(remplir(T.lien.repondu, { partie: 'B' }))).toBeNull()
    expect(lireBrouillonConstatDde(JETON)?.valeurs).not.toHaveProperty('b_nom')
    expect(document.body.innerHTML).not.toContain(signature.slice(0, 40))
  })

  it('lien en cours alors que le cabinet a éteint le lien depuis : sa fin est annoncée quand même (tâche 16)', async () => {
    reponses = { suivi: ok({ etat: 'expire' }) }
    auRecap(VOISIN, LIEN, { lienActif: false })
    expect(await screen.findByText(T.lien.expire)).toBeInTheDocument()
    expect(lireBrouillonConstatDde(JETON)?.lien).toBeNull()
    // Lien éteint : rien n'en propose un nouveau.
    expect(screen.queryByRole('button', { name: T.lien.ouvrir })).toBeNull()
  })

  it('« Reprendre », puis écran quitté avant la fin de la lecture : rien n’est copié, la saisie faite entre-temps est gardée, la réponse reste à reprendre (tâche 16)', async () => {
    const reponse = { valeurs: { b_nom: 'Dominique Exemple' }, signature: SIGNATURE_B }
    reponses = { suivi: ok({ etat: 'repondu', reponse }) }
    auRecap(VOISIN, LIEN_VOISIN)
    const reprendre = await screen.findByRole('button', { name: remplir(T.lien.reprendre, { partie: 'B' }) })
    let finir: (r: Response) => void = () => undefined
    reseau.mockImplementationOnce(() => new Promise<Response>((r) => { finir = r }))
    fireEvent.click(reprendre)
    allerA(ETAPES.findIndex((e) => e.cle === 'b_identite'))
    fireEvent.change(screen.getByLabelText('Nom et prénom'), { target: { value: 'Nom saisi pendant la lecture' } })
    await act(async () => { finir(new Response(JSON.stringify({ etat: 'repondu', reponse }), { status: 200 })) })
    expect(screen.getByLabelText('Nom et prénom')).toHaveValue('Nom saisi pendant la lecture')
    expect(lireBrouillonConstatDde(JETON)?.valeurs.b_nom).toBe('Nom saisi pendant la lecture')
    // De retour au récapitulatif : rien n'a été copié ; au suivi suivant, la réponse reçue est de nouveau proposée.
    vi.useFakeTimers()
    allerA(RECAP)
    expect(screen.queryByText(remplir(T.lien.copiee, { partie: 'B' }))).toBeNull()
    await act(async () => { await vi.advanceTimersByTimeAsync(INTERVALLE_SUIVI_LIEN_MS) })
    expect(bouton(remplir(T.lien.reprendre, { partie: 'B' }))).toBeInTheDocument()
    expect(screen.queryByText(remplir(T.lien.copiee, { partie: 'B' }))).toBeNull()
  })

  it('lien expiré au suivi : oublié, la phrase le dit', async () => {
    reponses = { suivi: ok({ etat: 'expire' }) }
    auRecap(VOISIN, LIEN)
    expect(await screen.findByText(T.lien.expire)).toBeInTheDocument()
    expect(lireBrouillonConstatDde(JETON)?.lien).toBeNull()
  })

  it('suivi : une lecture à l’ouverture, puis au plus une toutes les 15 secondes, et seulement page visible', async () => {
    expect(INTERVALLE_SUIVI_LIEN_MS).toBe(15_000)
    vi.useFakeTimers()
    reponses = { suivi: ok({ etat: 'en_attente' }) }
    auRecap(VOISIN, LIEN)
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(envois('suivi')).toHaveLength(1)
    expect(screen.getByText(T.lien.enAttente)).toBeInTheDocument()
    await act(async () => { await vi.advanceTimersByTimeAsync(INTERVALLE_SUIVI_LIEN_MS - 1) })
    expect(envois('suivi')).toHaveLength(1)
    await act(async () => { await vi.advanceTimersByTimeAsync(1) })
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

// Revue finale de la branche (I1) : le lien et sa clé de suivi ne vivent que dans le brouillon gardé sur l'appareil. Un
// onglet resté ouvert ne connaît pas le lien créé depuis par un autre ; il ne doit ni l'écraser, ni le laisser ouvert
// quand il efface tout.
describe('deux onglets sur le même constat', () => {
  const NOM = 'Nom et prénom'
  /** L'onglet A est ouvert sur un constat sans lien ; l'onglet B, lui, crée le lien (écrit sur l'appareil). */
  function ongletAPuisLienCreeAilleurs() {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: RECAP, valeurs: VOISIN, preuve: PREUVE })
    rendre()
    fireEvent.click(bouton(T.accueil.reprendre))
    expect(enregistrerLienConstatDde(JETON, LIEN_VOISIN)).toBe(true)
  }

  it('l’onglet B crée un lien, puis l’onglet A change une réponse : le lien et sa clé de suivi restent sur l’appareil', () => {
    ongletAPuisLienCreeAilleurs()
    allerA(ETAPES.findIndex((e) => e.cle === 'a_identite'))
    fireEvent.change(screen.getByLabelText(NOM), { target: { value: 'Camille Exemple-Autre' } })
    const garde = lireBrouillonConstatDde(JETON)
    expect(garde?.valeurs.a_nom).toBe('Camille Exemple-Autre')
    expect(garde?.lien).toEqual(LIEN_VOISIN)
    expect(garde?.lien?.suivi).toBe(SUIVI)
    expect(garde?.preuve).toBe(PREUVE)
    expect(reseau).not.toHaveBeenCalled()
  })

  it('preuve reçue par l’onglet B seulement : une réponse changée dans l’onglet A ne l’efface pas', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: RECAP, valeurs: VOISIN })
    rendre()
    fireEvent.click(bouton(T.accueil.reprendre))
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: RECAP, valeurs: VOISIN, preuve: PREUVE })
    allerA(ETAPES.findIndex((e) => e.cle === 'a_identite'))
    fireEvent.change(screen.getByLabelText(NOM), { target: { value: 'Camille Exemple-Autre' } })
    expect(lireBrouillonConstatDde(JETON)?.preuve).toBe(PREUVE)
  })

  it('preuve plus récente écrite par l’onglet B : l’onglet A, ouvert avec l’ancienne, ne la remplace pas', () => {
    const recente = PREUVE.replace(/a{64}$/, 'b'.repeat(64))
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: RECAP, valeurs: VOISIN, preuve: PREUVE })
    rendre()
    fireEvent.click(bouton(T.accueil.reprendre))
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: RECAP, valeurs: VOISIN, preuve: recente })
    allerA(ETAPES.findIndex((e) => e.cle === 'a_identite'))
    fireEvent.change(screen.getByLabelText(NOM), { target: { value: 'Camille Exemple-Autre' } })
    expect(lireBrouillonConstatDde(JETON)?.preuve).toBe(recente)
  })

  /** Ce que le navigateur annonce aux AUTRES pages quand une page écrit le constat (jsdom ne le fait pas de lui-même). */
  const annoncerEcriture = (cle: string | null = cleBrouillonConstatDde(JETON)) =>
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: cle, storageArea: window.localStorage })) })

  it('l’onglet B crée un lien pendant que l’onglet A est au récapitulatif : A le suit aussitôt et ne propose plus d’en créer un', async () => {
    reponses = { suivi: ok({ etat: 'en_attente' }) }
    ongletAPuisLienCreeAilleurs()
    expect(bouton(T.lien.ouvrir)).toBeInTheDocument()
    annoncerEcriture()
    expect(await screen.findByText(T.lien.enAttente)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: T.lien.ouvrir })).toBeNull()
    expect(envois('suivi')).toEqual([{ id: ID, suivi: SUIVI, action: 'lire' }])
    expect(lireBrouillonConstatDde(JETON)?.lien).toEqual(LIEN_VOISIN)
  })

  it('écriture d’une autre clé (autre QR code, autre donnée du site) : rien ne change, aucune requête', () => {
    ongletAPuisLienCreeAilleurs()
    annoncerEcriture(cleBrouillonConstatDde('f'.repeat(32)))
    annoncerEcriture('fixit_devis')
    expect(bouton(T.lien.ouvrir)).toBeInTheDocument()
    expect(reseau).not.toHaveBeenCalled()
  })

  // Dernier commit de la revue finale (N1) : la page restée ouverte connaît son lien et sa preuve. Si le constat gardé
  // n'est plus lisible quand elle enregistre une réponse (plus de 30 jours sans modification, ou évincé par le constat
  // d'un quatrième QR code), elle les remet avec la réponse : rien n'est perdu, aucune annulation ne part.
  describe('page restée ouverte, constat gardé périmé ou évincé entre-temps', () => {
    const EN_COURS: LienBrouillonConstatDde = { ...LIEN_VOISIN, expireLe: new Date(Date.now() + 10 * 86_400_000).toISOString() }
    const changerUneReponse = () => {
      allerA(ETAPES.findIndex((e) => e.cle === 'a_identite'))
      fireEvent.change(screen.getByLabelText(NOM), { target: { value: 'Camille Exemple-Autre' } })
    }
    const annulationsEnvoyees = () => envois('suivi').filter((e) => e.action === 'annuler')

    it('constat repris, puis réponse changée plus de 30 jours après la dernière modification : le lien et la preuve restent, aucune annulation', async () => {
      reponses = { suivi: ok({ etat: 'en_attente' }) }
      auRecap(VOISIN, EN_COURS)
      await screen.findByText(T.lien.enAttente)
      const cle = cleBrouillonConstatDde(JETON)
      localStorage.setItem(cle, JSON.stringify({ ...JSON.parse(localStorage.getItem(cle) ?? '{}'), modifieLe: Date.now() - 31 * 86_400_000 }))
      changerUneReponse()
      await act(async () => { await Promise.resolve() })
      const garde = lireBrouillonConstatDde(JETON)
      expect(garde?.valeurs.a_nom).toBe('Camille Exemple-Autre')
      expect(garde?.lien).toEqual(EN_COURS)
      expect(garde?.preuve).toBe(PREUVE)
      expect(annulationsEnvoyees()).toEqual([])
    })

    it('constat évincé de l’appareil pendant que la page est ouverte : la réponse changée le remet avec son lien et sa preuve', async () => {
      reponses = { suivi: ok({ etat: 'en_attente' }) }
      auRecap(VOISIN, EN_COURS)
      await screen.findByText(T.lien.enAttente)
      localStorage.removeItem(cleBrouillonConstatDde(JETON))
      changerUneReponse()
      await act(async () => { await Promise.resolve() })
      expect(lireBrouillonConstatDde(JETON)).toMatchObject({ lien: EN_COURS, preuve: PREUVE })
      expect(annulationsEnvoyees()).toEqual([])
    })
  })

  it('l’onglet A suit déjà un lien : un autre lien écrit ailleurs ne le remplace pas à l’écran, et sa fin ici n’oublie que lui', async () => {
    const autre: LienBrouillonConstatDde = { ...LIEN_VOISIN, id: '99999999-2222-4333-8444-555555555555', suivi: 'c'.repeat(64) }
    reponses = { suivi: ok({ etat: 'en_attente' }) }
    auRecap(VOISIN, LIEN_VOISIN)
    await screen.findByText(T.lien.enAttente)
    const avant = envois('suivi').length
    act(() => { localStorage.setItem(cleBrouillonConstatDde(JETON), JSON.stringify({ ...lireBrouillonConstatDde(JETON), lien: autre })) })
    annoncerEcriture()
    expect(screen.getByText(T.lien.enAttente)).toBeInTheDocument()
    expect(envois('suivi').slice(avant).every((e) => e.id === ID)).toBe(true)
  })

  it('onglet A resté à l’accueil sans constat ; l’onglet B commence un constat et crée un lien : A propose de le reprendre, avec son lien', async () => {
    reponses = { suivi: ok({ etat: 'en_attente' }) }
    rendre()
    expect(screen.queryByRole('button', { name: T.accueil.reprendre })).toBeNull()
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: RECAP, valeurs: VOISIN, preuve: PREUVE, lien: LIEN_VOISIN })
    annoncerEcriture()
    fireEvent.click(await screen.findByRole('button', { name: T.accueil.reprendre }))
    expect(await screen.findByText(T.lien.enAttente)).toBeInTheDocument()
    expect(screen.getByText('Camille Exemple', { exact: false })).toBeInTheDocument()
    expect(lireBrouillonConstatDde(JETON)?.lien).toEqual(LIEN_VOISIN)
  })

  it('« Effacer mes réponses » dans l’onglet A : le lien créé par l’onglet B est annulé au serveur avant l’effacement', async () => {
    reponses = { suivi: ok({ etat: 'annule' }) }
    ongletAPuisLienCreeAilleurs()
    fireEvent.click(bouton(TC.effacement.bouton))
    fireEvent.click(bouton(TC.effacement.confirmer))
    await waitFor(() => expect(lireBrouillonConstatDde(JETON)).toBeNull())
    expect(envois('suivi')).toEqual([{ id: ID, suivi: SUIVI, action: 'annuler' }])
  })

  it('« Commencer un nouveau constat » dans l’onglet A : le lien créé par l’onglet B est annulé, puis oublié', async () => {
    reponses = { suivi: ok({ etat: 'annule' }) }
    ongletAPuisLienCreeAilleurs()
    allerA(0)
    fireEvent.click(bouton(T.etapes.precedent))
    fireEvent.click(bouton(ORIGINES_SIGNALEAU.voisin.titre))
    fireEvent.click(within(screen.getByRole('group', { name: T.nouveau.titre })).getByRole('button', { name: T.nouveau.commencer }))
    await waitFor(() => expect(envois('suivi')).toEqual([{ id: ID, suivi: SUIVI, action: 'annuler' }]))
    await waitFor(() => expect(lireBrouillonConstatDde(JETON)?.valeurs.a_nom).toBeUndefined())
    expect(lireBrouillonConstatDde(JETON)?.lien).toBeNull()
  })

  it('annulation voulue du lien : il est effacé de l’appareil, et une réponse changée ensuite ne le fait pas revenir', async () => {
    reponses = { suivi: [ok({ etat: 'en_attente' }), ok({ etat: 'annule' })] }
    auRecap(VOISIN, LIEN_VOISIN)
    await screen.findByText(T.lien.enAttente)
    fireEvent.click(bouton(T.lien.annuler))
    fireEvent.click(within(screen.getByRole('group', { name: T.lien.annulerQuestion })).getByRole('button', { name: T.lien.annulerConfirmer }))
    expect(await screen.findByText(T.lien.annule)).toBeInTheDocument()
    expect(lireBrouillonConstatDde(JETON)?.lien).toBeNull()
    allerA(ETAPES.findIndex((e) => e.cle === 'a_identite'))
    fireEvent.change(screen.getByLabelText(NOM), { target: { value: 'Camille Exemple-Autre' } })
    expect(lireBrouillonConstatDde(JETON)?.valeurs.a_nom).toBe('Camille Exemple-Autre')
    expect(lireBrouillonConstatDde(JETON)?.lien).toBeNull()
  })

  it('lien annulé ici alors qu’un autre onglet en a créé un autre depuis : seul le lien annulé est oublié', async () => {
    const autre: LienBrouillonConstatDde = { ...LIEN_VOISIN, id: '99999999-2222-4333-8444-555555555555', suivi: 'c'.repeat(64) }
    reponses = { suivi: [ok({ etat: 'en_attente' }), ok({ etat: 'annule' })] }
    auRecap(VOISIN, LIEN_VOISIN)
    await screen.findByText(T.lien.enAttente)
    expect(enregistrerLienConstatDde(JETON, autre)).toBe(true)
    fireEvent.click(bouton(T.lien.annuler))
    fireEvent.click(within(screen.getByRole('group', { name: T.lien.annulerQuestion })).getByRole('button', { name: T.lien.annulerConfirmer }))
    expect(await screen.findByText(T.lien.annule)).toBeInTheDocument()
    expect(envois('suivi').at(-1)).toEqual({ id: ID, suivi: SUIVI, action: 'annuler' })
    expect(lireBrouillonConstatDde(JETON)?.lien).toEqual(autre)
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
    const note = await screen.findByText(debutNote('signatureAnterieure'))
    await waitFor(() => expect(note).toHaveFocus())
    expect(screen.queryByText(remplir(T.lien.copiee, { partie: 'B' }))).toBeNull()
    expect(screen.queryByRole('button', { name: remplir(T.lien.reprendre, { partie: 'B' }) })).toBeNull()
    expect(lireBrouillonConstatDde(JETON)?.valeurs).toMatchObject({ b_nom: 'Dominique Exemple', b_tel: '0611111111', c_orig: 'A' })
    fireEvent.click(bouton(T.fin.creer))
    await screen.findByText(T.fin.pret)
    expect(simul.remplir).toHaveBeenLastCalledWith(expect.objectContaining({ b_nom: 'Dominique Exemple' }), expect.anything())
    expect(signaturesDuPdf().B ?? null).toBeNull()
    telecharger()
    await act(async () => { await Promise.resolve() })
    expect(envois('suivi').map((c) => c.action)).not.toContain('reprise')
    expect(lireBrouillonConstatDde(JETON)?.lien).toMatchObject({ id: ID })
  })

  it('création, puis « Reprendre » sans rien changer : signature importée ; la reprise part au téléchargement du PDF signé', async () => {
    await creerLien(COMMUN)
    await rouvrirEtReprendre()
    expect(await screen.findByText(remplir(T.lien.copiee, { partie: 'B' }))).toBeInTheDocument()
    expect(screen.queryByText(debutNote('signatureAnterieure'))).toBeNull()
    fireEvent.click(bouton(T.fin.creer))
    await screen.findByText(T.fin.pret)
    expect(signaturesDuPdf().B).toBe(SIGNATURE_B)
    telecharger()
    expect(await screen.findByText(remplir(T.lien.ferme, { partie: 'B' }))).toBeInTheDocument()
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
    expect(screen.queryByText(debutNote('signatureAnterieure'))).toBeNull()
  })

  it('brouillon d’avant l’empreinte (lien sans elle) : réponses copiées, signature non importée, une note le dit ; ni plantage ni reprise', async () => {
    reponses = { suivi: [ok({ etat: 'repondu', reponse: REPONSE }), ok({ etat: 'repondu', reponse: REPONSE })] }
    auRecap(VOISIN, LIEN)
    fireEvent.click(await screen.findByRole('button', { name: remplir(T.lien.reprendre, { partie: 'B' }) }))
    expect(await screen.findByText(debutNote('signatureAnterieure'))).toBeInTheDocument()
    expect(lireBrouillonConstatDde(JETON)?.valeurs).toMatchObject({ b_nom: 'Dominique Exemple' })
    fireEvent.click(bouton(T.fin.creer))
    await screen.findByText(T.fin.pret)
    expect(signaturesDuPdf().B ?? null).toBeNull()
    telecharger()
    await act(async () => { await Promise.resolve() })
    expect(envois('suivi').map((c) => c.action)).not.toContain('reprise')
  })
})

// Audit de sécurité du lot 2, M2 : la zone de la partie invitée porte la signature reçue par le lien. Un trait ajouté, ou
// un « Effacer » suivi d'un nouveau tracé, passerait pour la signature de la personne invitée, et la reprise effacerait du
// serveur la seule copie de la vraie. La zone est donc en lecture seule ; la signature reçue se retire, rien d'autre.
describe('signature reçue par le lien : lecture seule', () => {
  const REPONSE = { valeurs: { b_nom: 'Dominique Exemple' }, signature: SIGNATURE_B }
  const SIGN = ETAPES.findIndex((e) => e.cle === 'sign')
  const zone = (partie: 'A' | 'B') => screen.getByRole('img', { name: `Zone de signature de la partie ${partie}` })
  function tracer(partie: 'A' | 'B') {
    fireEvent.pointerDown(zone(partie), { clientX: 1, clientY: 1, pointerId: 1 })
    fireEvent.pointerMove(zone(partie), { clientX: 3, clientY: 3, pointerId: 1 })
    fireEvent.pointerUp(zone(partie), { pointerId: 1 })
  }
  const signaturesDuPdf = () => (simul.remplir.mock.lastCall as [ValeursSignalEau, Record<string, string | null | undefined>])[1]
  /** Réponse reprise (signature importée), puis écran des signatures. */
  async function copierPuisSignatures() {
    reponses = { suivi: [ok({ etat: 'repondu', reponse: REPONSE }), ok({ etat: 'repondu', reponse: REPONSE }), ok({ etat: 'repris' })] }
    auRecap(VOISIN, LIEN_VOISIN)
    fireEvent.click(await screen.findByRole('button', { name: remplir(T.lien.reprendre, { partie: 'B' }) }))
    await screen.findByText(remplir(T.lien.copiee, { partie: 'B' }))
    allerA(SIGN)
  }

  beforeEach(() => {
    // jsdom ne dessine pas : un contexte 2D dont un pixel est tracé, et l'image d'un tracé fait sur cet écran.
    const data = new Uint8ClampedArray(4 * 4 * 4)
    data[3] = 255
    const contexte = new Proxy({ getImageData: () => ({ data }) } as Record<string, unknown>, {
      get: (cible, cle) => (cle in cible ? cible[cle as string] : () => undefined), set: () => true,
    })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => contexte) as unknown as HTMLCanvasElement['getContext'])
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(TRACE)
    vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 4, height: 4 } as DOMRect)
  })

  it('zone de la partie invitée : ni tracé ni « Effacer », état annoncé ; un trait tenté n’y change rien, la reprise part avec la signature reçue', async () => {
    await copierPuisSignatures()
    const cadreB = zone('B').closest('div') as HTMLElement
    expect(within(cadreB).getByRole('status')).toHaveTextContent(T.lien.signatureRecue)
    expect(within(cadreB).queryByRole('button', { name: T.signature.effacer })).toBeNull()
    expect(within(cadreB).getByRole('button', { name: T.lien.retirerSignature })).toBeInTheDocument()
    tracer('B')
    // La zone du résident, elle, se trace toujours ; elle ne retire rien.
    tracer('A')
    expect(screen.queryByText(debutNote('signatureRetireeParVous'))).toBeNull()
    allerA(RECAP)
    expect(await screen.findByText(remplir(T.lien.copiee, { partie: 'B' }))).toBeInTheDocument()
    fireEvent.click(bouton(T.fin.creer))
    await screen.findByText(T.fin.pret)
    expect(signaturesDuPdf()).toEqual({ A: TRACE, B: SIGNATURE_B })
    telecharger()
    expect(await screen.findByText(remplir(T.lien.ferme, { partie: 'B' }))).toBeInTheDocument()
    // Lien fermé : la signature reçue reste celle du constat, toujours en lecture seule.
    allerA(SIGN)
    expect(within(zone('B').closest('div') as HTMLElement).queryByRole('button', { name: T.signature.effacer })).toBeNull()
  })

  it('« Retirer la signature reçue », puis un nouveau tracé dans la zone : note affichée, aucun texte « avec sa signature », aucune reprise au téléchargement', async () => {
    await copierPuisSignatures()
    fireEvent.click(bouton(T.lien.retirerSignature))
    expect(screen.getByText(debutNote('signatureRetireeParVous'))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: T.lien.retirerSignature })).toBeNull()
    // La zone redevient une zone ordinaire : la personne peut signer sur ce téléphone.
    tracer('B')
    expect(within(zone('B').closest('div') as HTMLElement).getByRole('button', { name: T.signature.effacer })).toBeInTheDocument()
    allerA(RECAP)
    expect(screen.queryByText(remplir(T.lien.copiee, { partie: 'B' }))).toBeNull()
    fireEvent.click(bouton(T.fin.creer))
    await screen.findByText(T.fin.pret)
    expect(signaturesDuPdf().B).toBe(TRACE)
    telecharger()
    await act(async () => { await Promise.resolve() })
    expect(actionsSuivi()).not.toContain('reprise')
    expect(lireBrouillonConstatDde(JETON)?.lien).toEqual(LIEN_VOISIN)
  })

  it('repère de la copie : « signée » seulement si la signature du constat est exactement celle reçue', () => {
    const copie = { id: ID, role: 'voisin' as const, partie: 'B' as const, signature: 'importee' as const, image: SIGNATURE_B }
    expect(copiePourLien(copie, LIEN_VOISIN, { B: SIGNATURE_B })).toBe('signee')
    // Trait ajouté, ou « Effacer » puis nouveau tracé : une autre image, ou plus d'image.
    expect(copiePourLien(copie, LIEN_VOISIN, { B: TRACE })).toBe('retiree')
    expect(copiePourLien(copie, LIEN_VOISIN, { A: SIGNATURE_B })).toBe('retiree')
    expect(copiePourLien(copie, LIEN_VOISIN, {})).toBe('retiree')
    expect(copiePourLien({ ...copie, signature: 'retiree' }, LIEN_VOISIN, { B: SIGNATURE_B })).toBe('retiree')
    expect(copiePourLien({ ...copie, signature: 'anterieure', image: '' }, LIEN_VOISIN, {})).toBe('anterieure')
    expect(copiePourLien(copie, { ...LIEN_VOISIN, id: 'autre' }, { B: SIGNATURE_B })).toBeNull()
    expect(copiePourLien(copie, null, { B: SIGNATURE_B })).toBeNull()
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
    // Tâche 16 : la phrase du lien fait partie de ce qui décrit la question.
    expect(groupe).toHaveAccessibleDescription(`${T.nouveau.question} ${T.nouveau.avertissement} ${T.lien.effacementAnnule}`)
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

  // Revue finale de la branche (I2, décision 70) : interrupteur du service, éteint tant que la variable serveur
  // VITFIXSIGNAL_DEVIS_ACTIF ne vaut pas « 1 ». Les autres cas de ce bloc sont rendus devis allumé.
  it('devis éteint pour le service : dommages déclarés, preuve valable, aucune carte de devis ni requête ; le lien reste proposé', () => {
    auRecap({ ...VOISIN, a_dom: 'oui', a_dom_nat: 'Plafond taché' }, null, { devisActif: false })
    expect(screen.queryByRole('button', { name: T.devis.ouvrir })).toBeNull()
    expect(screen.queryByText(T.devis.intro)).toBeNull()
    expect(bouton(T.lien.ouvrir)).toBeInTheDocument()
    expect(reseau).not.toHaveBeenCalled()
  })

  it('devis éteint, lien éteint par le cabinet, sans preuve : rien n’est proposé, donc aucune phrase n’invite à déposer un signalement', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: RECAP, valeurs: { ...VOISIN, a_dom: 'oui' } })
    rendre({ lienActif: false, devisActif: false })
    fireEvent.click(bouton(T.accueil.reprendre))
    expect(screen.queryByText(T.sansPreuve)).toBeNull()
    expect(screen.queryByText(T.sansPreuveSansDevis)).toBeNull()
  })

  // Dernier commit de la revue finale (N3) : devis éteint, la phrase n'invite pas à « demander un devis ».
  it('devis éteint, lien proposé par le cabinet, sans preuve : la phrase n’invite qu’à faire remplir l’autre partie, sans le mot « devis »', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: RECAP, valeurs: { ...VOISIN, a_dom: 'oui' } })
    rendre({ lienActif: true, devisActif: false })
    fireEvent.click(bouton(T.accueil.reprendre))
    expect(T.sansPreuveSansDevis).toBe('Pour faire remplir l’autre partie, déposez d’abord votre signalement sur cette page.')
    expect(screen.getByText(T.sansPreuveSansDevis)).toBeInTheDocument()
    expect(screen.queryByText(T.sansPreuve)).toBeNull()
    expect(screen.queryByText(/devis/i)).toBeNull()
  })

  it('devis allumé, lien proposé, sans preuve : la phrase d’origine, qui cite les deux', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: RECAP, valeurs: { ...VOISIN, a_dom: 'oui' } })
    rendre({ lienActif: true, devisActif: true })
    fireEvent.click(bouton(T.accueil.reprendre))
    expect(screen.getByText(T.sansPreuve)).toBeInTheDocument()
    expect(screen.queryByText(T.sansPreuveSansDevis)).toBeNull()
  })

  it('devis allumé, lien éteint par le cabinet, sans preuve : la phrase invite à déposer un signalement (comme avant)', () => {
    enregistrerBrouillonConstatDde({ jeton: JETON, etape: RECAP, valeurs: { ...VOISIN, a_dom: 'oui' } })
    rendre({ lienActif: false, devisActif: true })
    fireEvent.click(bouton(T.accueil.reprendre))
    expect(screen.getByText(T.sansPreuve)).toBeInTheDocument()
  })

  it('dommages déclarés : formulaire pré-rempli et modifiable ; envoyé à Vitfix, sans rien de l’autre partie ; confirmation', async () => {
    reponses = { devis: ok({ ok: true }, 201) }
    auRecap({ ...VOISIN, a_dom: 'oui', a_dom_nat: 'Plafond taché', a_meme: true, s_cp: '75000', s_ville: 'Paris', a_ass: 'Assureur Fictif', a_contrat: 'C-123', b_nom: 'Dominique Exemple', b_tel: '0611111111' })
    fireEvent.click(bouton(T.devis.ouvrir))
    expect(screen.getByText(remplir(T.devis.destinataire, { cabinet: CABINET }))).toBeInTheDocument()
    expect(screen.getByLabelText(T.devis.champs.nom)).toHaveValue('Camille Exemple')
    expect(screen.getByLabelText(T.devis.champs.telephone)).toHaveValue('0600000000')
    expect(screen.getByLabelText(T.devis.champs.adresse)).toHaveValue('12 rue Fictive, 75000 Paris')
    expect(screen.getByLabelText(T.devis.champs.dommages)).toHaveValue('Plafond taché')
    expect(screen.getByLabelText(T.devis.champs.assureur)).toHaveValue('Assureur Fictif')
    // Relecture juridique de la tâche 16 (décision 59) : le n° de contrat ne sert pas à chiffrer une réparation ; ni
    // demandé, ni repris de la partie du résident, ni envoyé.
    expect(Object.keys(T.devis.champs)).toEqual(['nom', 'telephone', 'email', 'adresse', 'dommages', 'assureur'])
    expect(screen.queryByLabelText(/contrat/i)).toBeNull()
    expect(screen.queryByDisplayValue('C-123')).toBeNull()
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
    expect(JSON.stringify(corps)).not.toContain('C-123')
    expect(Object.keys(corps).some((cle) => cle.startsWith('b_'))).toBe(false)
  })

  it('devis pré-rempli, « même adresse que le sinistre », adresse entière dans « numéro et rue » : « 75000 Paris » une seule fois, à l’écran et dans l’envoi (D1)', async () => {
    reponses = { devis: ok({ ok: true }, 201) }
    auRecap({ ...VOISIN, s_adr: '12 rue Fictive, 75000 Paris', s_cp: '75000', s_ville: 'Paris', a_meme: true, a_dom: 'oui', a_dom_nat: 'Plafond taché' })
    fireEvent.click(bouton(T.devis.ouvrir))
    expect(screen.getByLabelText(T.devis.champs.adresse)).toHaveValue('12 rue Fictive, 75000 Paris')
    fireEvent.click(bouton(T.devis.envoyer))
    await waitFor(() => expect(envois('devis')).toHaveLength(1))
    expect(envois('devis')[0].adresse).toBe('12 rue Fictive, 75000 Paris')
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

  it('texte refusé : « retour à la ligne » n’est cité que pour un champ d’une seule ligne (tâche 16)', async () => {
    auRecap({ ...VOISIN, a_dom: 'oui', a_dom_nat: 'Plafond taché' })
    fireEvent.click(bouton(T.devis.ouvrir))
    fireEvent.change(screen.getByLabelText(T.devis.champs.nom), { target: { value: 'Camille\u0007 Exemple' } })
    fireEvent.change(screen.getByLabelText(T.devis.champs.dommages), { target: { value: 'Plafond\u0007 taché\nParquet gonflé' } })
    fireEvent.click(bouton(T.devis.envoyer))
    expect(reseau).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.getByLabelText(T.devis.champs.nom)).toHaveAccessibleDescription(T.devis.refuse))
    // Adresse et dommages s'écrivent sur plusieurs lignes : leur phrase ne reproche pas un retour à la ligne.
    expect(screen.getByLabelText(T.devis.champs.dommages)).toHaveAccessibleDescription('Ce texte contient un caractère refusé.')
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
