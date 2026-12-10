// tests/components/vitfixsignal/signaleau-page-lien.test.tsx
//
// Constat Signal'Eau (plan du 09/12/2026, tâche 14 ; arbitrages 27, 28 et 35) : page de la personne invitée par un lien
// (le voisin, ou le cabinet qui gère l'immeuble), /<identifiant>/constat/#<jeton>.
//   - jeton lu dans le fragment, effacé de l'adresse AVANT tout appel ; lecture et réponse en POST, jeton dans le corps ;
//   - introduction : nom du résident présenté comme déclaré, date, adresse, informations utiles de sa partie ;
//   - étapes de la partie invitée (A ou B, celle du lien) ; cabinet : qualité « Syndic ou gérant » cochée d'office ;
//   - correction du tour 1 (arbitrage 41) : avant de signer, tout ce que le résident a indiqué, étape par étape, en
//     libellés neutres, sans identifiant ni réponse masquée ; lecture et réponse portent l'identifiant du chemin ;
//   - envoi : seules les clés de cette partie (questions affichées) et la signature ; sans signature, refusé à l'écran ;
//   - états du lien (expiré, annulé, déjà utilisé, introuvable) avec les textes de la v2 ; échecs d'envoi en phrases
//     fixes, réponses gardées ; rien n'est gardé sur l'appareil ;
//   - page (serveur) : rendue à la demande, noindex, no-referrer, identifiant hors format → lien non valable, sans lecture.
// Réseau simulé (fetch) ; données fictives.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import PageLienSignalEauQr from '@/components/vitfixsignal/signaleau/PageLienSignalEauQr'
import { dateHeureLienSignalEau } from '@/components/vitfixsignal/signaleau/LienSignalEauQr'
import { remplir } from '@/lib/coproprietaire/textes'
import { projectionPourLien } from '@/lib/vitfixsignal/constat-dde/liens'
import { etapesPartieInvitee, etapesSignalEau, type PartieSignalEau, type ValeursSignalEau } from '@/lib/vitfixsignal/signaleau/modele'
import { TEXTES_SIGNALEAU as T } from '@/lib/vitfixsignal/signaleau/textes'

const ID = 'cabinet-exemple'
const JETON = 'e'.repeat(64)
const CABINET = 'Cabinet Exemple'
const NOM = 'Camille Exemple'
/** Vrai PNG d'un pixel : le schéma de la réponse relit l'en-tête de l'image (audit du lot 2, B4). */
const SIGNATURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const ECHEANCE = '2027-01-08T09:00:00.000Z'
const CONTACT = 'contact@cabinet-exemple.test'
const POLITIQUE = 'https://cabinet-exemple.test/confidentialite'
const TI = T.invite

/** Instantané d'un constat « fuite chez le voisin » : le résident tient la partie A, le voisin est invité pour la B. */
const INSTANTANE_VOISIN: ValeursSignalEau = {
  origin: 'voisin', me: 'A', s_adr: '12 rue Fictive', s_cp: '75000', s_ville: 'Paris', s_date: '2026-12-08', s_type: 'copro',
  a_nom: NOM, a_qual: 'locataire', a_etage: '3', a_ass: 'Assureur Fictif', a_contrat: 'C-123', c_orig: 'B',
}
const LIEN_VOISIN = {
  partie: 'B', role: 'voisin', createurNom: NOM, instantane: INSTANTANE_VOISIN, expireLe: ECHEANCE,
  habillage: { couleurPrincipale: null, couleurAccent: null }, cabinetNom: CABINET, logo: false, contact: CONTACT, politiqueUrl: POLITIQUE,
}
/** Fuite venue des parties communes : le cabinet est invité pour la partie B. */
const LIEN_CABINET = {
  ...LIEN_VOISIN, role: 'syndic', instantane: { ...INSTANTANE_VOISIN, origin: 'communes', syn_nom: CABINET },
}
/** Fuite venue de chez le résident : il tient la partie B, le voisin est invité pour la A. */
const INSTANTANE_CHEZ_MOI: ValeursSignalEau = {
  origin: 'chezmoi', me: 'B', s_adr: '12 rue Fictive', s_date: '2026-12-08', b_nom: NOM, b_qual: 'proprietaire', c_orig: 'B',
}
const LIEN_PARTIE_A = { ...LIEN_VOISIN, partie: 'A', instantane: INSTANTANE_CHEZ_MOI }

type Reponse = { status: number; corps: unknown } | 'reseau'
/** Réponses simulées, par route (fin du chemin après /constat/) ; une liste se consomme dans l'ordre, la dernière reste. */
let reponses: Record<string, Reponse | Reponse[]> = {}
/** Adresse de la page au moment de chaque appel : le fragment doit déjà en être effacé. */
let adressesAuxAppels: string[] = []
const ok = (corps: unknown, status = 200): Reponse => ({ status, corps })

function routeur(url: string): Reponse {
  const r = reponses[url.replace('/api/vitfixsignal/constat/', '')]
  if (Array.isArray(r)) return r.length > 1 ? (r.shift() as Reponse) : r[0]
  return r ?? ok({ error: 'serveur' }, 500)
}
const reseau = vi.fn(async (url: string) => {
  adressesAuxAppels.push(window.location.href)
  const r = routeur(url)
  if (r === 'reseau') throw new TypeError('Failed to fetch')
  return new Response(JSON.stringify(r.corps), { status: r.status, headers: { 'content-type': 'application/json' } })
})
/** Corps envoyés à une route, dans l'ordre. */
const envois = (route: string): Array<Record<string, unknown>> =>
  reseau.mock.calls.filter(([url]) => url === `/api/vitfixsignal/constat/${route}`)
    .map((appel) => JSON.parse(String((appel as unknown as [string, RequestInit])[1].body)))

/** Page ouverte à /<identifiant>/constat/<fragment>. */
function ouvrir(fragment = `#${JETON}`, identifiant: string | null = ID) {
  window.history.replaceState(null, '', `/${ID}/constat/${fragment}`)
  return render(<PageLienSignalEauQr identifiant={identifiant} />)
}
const bouton = (nom: string | RegExp) => screen.getByRole('button', { name: nom })
const titre = (nom: string) => screen.getByRole('heading', { name: nom })

/** Lien lu, puis « Voir et remplir ma partie ». */
async function commencer(lien: unknown = LIEN_VOISIN) {
  reponses['liens/lire'] = ok(lien)
  const rendu = ouvrir()
  fireEvent.click(await screen.findByRole('button', { name: TI.intro.commencer }))
  return rendu
}
const suivant = () => fireEvent.click(bouton(T.etapes.suivant))
/** Va jusqu'à l'étape de la signature (la dernière) depuis la première étape. */
function jusquALaSignature(partie: PartieSignalEau, instantane: ValeursSignalEau) {
  const etapes = etapesPartieInvitee(partie, instantane)
  for (let i = 0; i < etapes.length - 1; i++) suivant()
  expect(titre(etapes[etapes.length - 1].titre)).toBeInTheDocument()
}
function signer(partie: PartieSignalEau = 'B') {
  const zone = screen.getByRole('img', { name: `Zone de signature de la partie ${partie}` })
  fireEvent.pointerDown(zone, { clientX: 1, clientY: 1, pointerId: 1 })
  fireEvent.pointerUp(zone, { pointerId: 1 })
}
/** Clés des réponses de l'étape affichée (nom des champs, qui porte la clé du modèle). */
const clesAffichees = (): string[] =>
  Array.from(document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')).map((el) => el.name)

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  sessionStorage.clear()
  reponses = {}
  adressesAuxAppels = []
  vi.stubGlobal('fetch', reseau)
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
  // jsdom ne dessine pas : un contexte 2D dont un pixel est tracé (zone de signature).
  const data = new Uint8ClampedArray(4 * 4 * 4)
  data[3] = 255
  const contexte = new Proxy({ getImageData: () => ({ data }) } as Record<string, unknown>, {
    get: (cible, cle) => (cle in cible ? cible[cle as string] : () => undefined), set: () => true,
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => contexte) as unknown as HTMLCanvasElement['getContext'])
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(SIGNATURE)
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 4, height: 4 } as DOMRect)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

describe('ouverture du lien', () => {
  it('jeton lu dans le fragment, effacé de l’adresse avant tout appel ; envoyé dans le corps, jamais dans une adresse', async () => {
    reponses['liens/lire'] = ok(LIEN_VOISIN)
    ouvrir()
    await screen.findByRole('heading', { name: TI.intro.titre })
    expect(window.location.hash).toBe('')
    expect(window.location.pathname).toBe(`/${ID}/constat/`)
    expect(adressesAuxAppels).toHaveLength(1)
    expect(adressesAuxAppels[0]).not.toContain(JETON)
    expect(reseau.mock.calls.map(([url]) => url)).toEqual(['/api/vitfixsignal/constat/liens/lire'])
    expect(envois('liens/lire')).toEqual([{ jeton: JETON, identifiant: ID }])
  })

  // Audit du lot 2, B3 : le routeur de Next garde l'adresse d'arrivée (fragment compris) dans son état, et peut la remettre.
  // Il ne met son état à jour que sur un replaceState d'état nul, une fois installé : d'où le second effacement, au retour.
  it('fragment remis dans l’adresse pendant la lecture (état du routeur) : effacé de nouveau au retour, avec un état nul', async () => {
    reponses['liens/lire'] = ok(LIEN_VOISIN)
    reseau.mockImplementationOnce(async () => {
      window.history.replaceState({ __NA: true }, '', `/${ID}/constat/?essai=1#${JETON}`)
      return new Response(JSON.stringify(LIEN_VOISIN), { status: 200, headers: { 'content-type': 'application/json' } })
    })
    const effacements = vi.spyOn(window.history, 'replaceState')
    ouvrir()
    await screen.findByRole('heading', { name: TI.intro.titre })
    expect(window.location.hash).toBe('')
    expect(window.location.href).not.toContain(JETON)
    expect(effacements).toHaveBeenLastCalledWith(null, '', `/${ID}/constat/?essai=1`)
  })

  it('lecture échouée, ou lien sans jeton : l’adresse est effacée de la même façon, avec un état nul', async () => {
    reponses['liens/lire'] = ok({ error: 'expire' }, 410)
    window.history.replaceState({ __NA: true }, '', `/${ID}/constat/#${JETON}`)
    const effacements = vi.spyOn(window.history, 'replaceState')
    render(<PageLienSignalEauQr identifiant={ID} />)
    await screen.findByRole('heading', { name: TI.erreurs.expire.titre })
    expect(effacements).toHaveBeenLastCalledWith(null, '', `/${ID}/constat/`)
    expect(window.location.hash).toBe('')
  })

  it('introduction : nom présenté comme déclaré, date, adresse, informations utiles de la partie A, information de la personne invitée ; focus sur le titre', async () => {
    reponses['liens/lire'] = ok(LIEN_VOISIN)
    ouvrir()
    const entete = await screen.findByRole('heading', { name: TI.intro.titre })
    await waitFor(() => expect(entete).toHaveFocus())
    expect(screen.getByText(remplir(TI.intro.demande, {
      nom: NOM, date: remplir(T.lien.messageDate, { date: '08/12/2026' }),
      adresse: remplir(T.lien.messageAdresse, { adresse: '12 rue Fictive, 75000 Paris' }), partie: 'B',
    }))).toBeInTheDocument()
    const carte = screen.getByRole('region', { name: remplir(TI.intro.partieResident, { partie: 'A', nom: NOM }) })
    for (const [question, reponse] of [[TI.intro.resume.qual, 'Locataire'], [TI.intro.resume.etage, '3'], [TI.intro.resume.ass, 'Assureur Fictif'], [TI.intro.resume.contrat, 'C-123']]) {
      expect(within(carte).getByText(question)).toBeInTheDocument()
      expect(within(carte).getByText(reponse)).toBeInTheDocument()
    }
    // Relecture juridique de la tâche 16 (I8) : la page n'est à remplir que par la personne concernée.
    expect(screen.getByText(TI.intro.concerne)).toBeInTheDocument()
    // Aucune formule qui affirme ce que seul le résident déclare (v2 : « <nom> vous a envoyé un constat »).
    expect(document.body.textContent).not.toMatch(/vous a envoyé un constat/)
  })

  // Relecture juridique de la tâche 16 (B1, B2 ; décisions 57 et 58) : information due à la personne invitée (RGPD,
  // art. 13), à l'emplacement d'avant (sous le bouton), complète à elle seule ; le lien vers la politique vient en plus.
  it('voisin invité : information complète (responsable, base, destinataire, effacement, droits et contact du cabinet), lien vers sa politique', async () => {
    reponses['liens/lire'] = ok(LIEN_VOISIN)
    ouvrir()
    await screen.findByRole('heading', { name: TI.intro.titre })
    const jetons = { cabinet: CABINET, echeance: dateHeureLienSignalEau(ECHEANCE), contact: CONTACT }
    expect(TI.intro.information.voisin).toHaveLength(4)
    for (const paragraphe of TI.intro.information.voisin) expect(screen.getByText(remplir(paragraphe, jetons))).toBeInTheDocument()
    expect(screen.getByText(remplir(TI.intro.information.droits, jetons))).toBeInTheDocument()
    const politique = screen.getByRole('link', { name: remplir(TI.intro.information.politique, jetons) })
    expect(politique.getAttribute('href')).toBe(POLITIQUE)
    expect(politique.getAttribute('target')).toBe('_blank')
    expect(politique.getAttribute('rel')).toBe('noopener noreferrer')
    expect(document.body.textContent).not.toMatch(/\{[a-z]+\}/)
    // L'information reste sous le bouton (emplacement inchangé).
    const bouton0 = bouton(TI.intro.commencer)
    expect(bouton0.compareDocumentPosition(politique) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  // Revue finale de la branche (D1) : « numéro et rue » porte souvent l'adresse entière de l'immeuble (pré-remplie).
  it('présentation, adresse entière dans « numéro et rue », code postal et ville remplis : « 75000 Paris » une seule fois', async () => {
    reponses['liens/lire'] = ok({ ...LIEN_VOISIN, instantane: { ...INSTANTANE_VOISIN, s_adr: '12 rue Fictive, 75000 Paris' } })
    ouvrir()
    await screen.findByRole('heading', { name: TI.intro.titre })
    const demande = screen.getByText(remplir(TI.intro.demande, {
      nom: NOM, date: remplir(T.lien.messageDate, { date: '08/12/2026' }),
      adresse: remplir(T.lien.messageAdresse, { adresse: '12 rue Fictive, 75000 Paris' }), partie: 'B',
    }))
    expect((demande.textContent ?? '').split('75000 Paris')).toHaveLength(2)
    expect(document.body.textContent ?? '').not.toContain('75000 Paris, 75000 Paris')
  })

  it('cabinet sans contact ni politique valables : les droits sans adresse, aucun lien', async () => {
    reponses['liens/lire'] = ok({ ...LIEN_VOISIN, contact: null, politiqueUrl: null })
    ouvrir()
    await screen.findByRole('heading', { name: TI.intro.titre })
    expect(screen.getByText(remplir(TI.intro.information.droitsSansContact, { cabinet: CABINET }))).toBeInTheDocument()
    expect(screen.queryByRole('link')).toBeNull()
    expect(document.body.textContent).not.toMatch(/\{[a-z]+\}/)
  })

  it('cabinet invité (rôle syndic) : il est le responsable du traitement ; à qui vont ses réponses et quand elles sont effacées, rien d’autre', async () => {
    reponses['liens/lire'] = ok(LIEN_CABINET)
    ouvrir()
    await screen.findByRole('heading', { name: TI.intro.titre })
    const jetons = { cabinet: CABINET, echeance: dateHeureLienSignalEau(ECHEANCE), contact: CONTACT }
    expect(TI.intro.information.syndic).toHaveLength(2)
    for (const paragraphe of TI.intro.information.syndic) expect(screen.getByText(remplir(paragraphe, jetons))).toBeInTheDocument()
    expect(screen.queryByText(remplir(TI.intro.information.droits, jetons))).toBeNull()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('étapes : seulement les champs de la partie invitée, « Vous êtes » ; focus sur le titre de chaque étape ; « Retour » vers l’introduction', async () => {
    await commencer()
    const etapes = etapesPartieInvitee('B', INSTANTANE_VOISIN)
    expect(etapes.map((e) => e.cle)).toEqual(['b_identite', 'b_assurance', 'b_situation', 'recvsign'])
    for (const [i, etape] of etapes.entries()) {
      await waitFor(() => expect(titre(etape.titre)).toHaveFocus())
      expect(clesAffichees().every((cle) => /(^|-)b_[a-z_]+$/.test(cle)), clesAffichees().join(', ')).toBe(true)
      if (etape.cle === 'b_situation') expect(screen.getByRole('group', { name: 'Vous êtes' })).toBeInTheDocument()
      if (i < etapes.length - 1) suivant()
    }
    expect(bouton(TI.etapes.envoyer)).toBeInTheDocument()
    fireEvent.click(bouton(remplir(T.etapes.aller, { n: 1, titre: etapes[0].titre })))
    await waitFor(() => expect(titre(etapes[0].titre)).toHaveFocus())
    fireEvent.click(bouton(TI.etapes.retour))
    await waitFor(() => expect(titre(TI.intro.titre)).toHaveFocus())
  })

  it.each([
    [410, 'expire', TI.erreurs.expire],
    [410, 'annule', TI.erreurs.annule],
    [410, 'utilise', TI.erreurs.utilise],
    [404, 'introuvable', TI.erreurs.introuvable],
  ])('lien %i %s : titre et texte de la v2, sans données ; focus sur le titre', async (status, code, attendu) => {
    reponses['liens/lire'] = ok({ error: code }, status)
    ouvrir()
    const entete = await screen.findByRole('heading', { name: attendu.titre })
    expect(screen.getByText(attendu.texte)).toBeInTheDocument()
    await waitFor(() => expect(entete).toHaveFocus())
    expect(screen.queryByRole('button', { name: TI.intro.commencer })).toBeNull()
    expect(screen.queryByRole('button', { name: TI.reessayer })).toBeNull()
  })

  it('textes de la v2 (recvErr) pour les liens finis', () => {
    // Relecture juridique de la tâche 16 (m5) : « la personne qui vous a invité » (le cabinet a reçu son lien par un
    // e-mail de Vitfix Signal, pas d'une personne).
    expect(TI.erreurs.expire).toEqual({ titre: 'Ce lien a expiré', texte: 'Il était valable 30 jours. Demandez un nouveau lien à la personne qui vous a invité.' })
    expect(TI.erreurs.annule).toEqual({ titre: 'Ce lien a été annulé', texte: 'La personne qui vous a invité l’a annulé. Contactez-la si besoin.' })
    expect(TI.erreurs.utilise).toEqual({ titre: 'Ce lien a déjà été utilisé', texte: 'La partie du constat a déjà été remplie avec ce lien.' })
    expect(TI.erreurs.introuvable.titre).toBe('Lien introuvable')
    expect(TI.erreurs.reseau).toEqual({ titre: 'Pas de connexion', texte: 'Le constat ne peut pas s’ouvrir sans Internet. Réessayez dans un instant.' })
  })

  it.each([
    ['débit (429)', ok({ error: 'Trop de requêtes' }, 429), TI.erreurs.debit],
    ['réseau coupé', 'reseau' as const, TI.erreurs.reseau],
    ['erreur du service (500)', ok({ error: 'serveur' }, 500), TI.erreurs.serveur],
  ])('lecture en échec (%s) : phrase fixe, « Réessayer » relit le lien', async (_cas, echec, attendu) => {
    reponses['liens/lire'] = [echec, ok(LIEN_VOISIN)]
    ouvrir()
    expect(await screen.findByRole('heading', { name: attendu.titre })).toBeInTheDocument()
    expect(screen.getByText(attendu.texte)).toBeInTheDocument()
    fireEvent.click(bouton(TI.reessayer))
    expect(await screen.findByRole('heading', { name: TI.intro.titre })).toBeInTheDocument()
    expect(envois('liens/lire')).toEqual([{ jeton: JETON, identifiant: ID }, { jeton: JETON, identifiant: ID }])
  })

  it.each([
    ['fragment absent', '', ID],
    ['fragment hors forme', `#${JETON.slice(1)}`, ID],
    ['fragment en majuscules', `#${JETON.toUpperCase()}`, ID],
    ['identifiant hors format (page)', `#${JETON}`, null],
  ])('%s : lien non valable, aucune requête, fragment effacé', async (_cas, fragment, identifiant) => {
    ouvrir(fragment, identifiant)
    expect(await screen.findByRole('heading', { name: TI.erreurs.non_valable.titre })).toBeInTheDocument()
    expect(screen.getByText(TI.erreurs.non_valable.texte)).toBeInTheDocument()
    expect(window.location.hash).toBe('')
    expect(reseau).not.toHaveBeenCalled()
  })

  it('rendu du serveur (le fragment ne lui parvient jamais) : « Ouverture du constat… », aucune requête', () => {
    const html = renderToStaticMarkup(<PageLienSignalEauQr identifiant={ID} />)
    expect(html).toContain(TI.lecture)
    expect(html).toContain('role="status"')
    expect(reseau).not.toHaveBeenCalled()
  })

  it('lecture en cours : « Ouverture du constat… »', () => {
    reseau.mockImplementationOnce(() => new Promise<Response>(() => undefined))
    ouvrir()
    expect(screen.getByRole('status')).toHaveTextContent(TI.lecture)
  })
})

/** Paires [question, réponse] d'un bloc rendu par RecapSignalEauQr. */
const paires = (bloc: HTMLElement): Array<[string, string]> =>
  Array.from(bloc.querySelectorAll('dt')).map((dt) => [dt.textContent ?? '', dt.nextElementSibling?.textContent ?? ''])
/** Bloc « Ce que {nom} a indiqué » de l'étape de signature. */
const blocDeclarations = (): HTMLDetailsElement => {
  const bloc = screen.getByText(remplir(TI.etapes.declarations, { nom: NOM })).closest('details')
  if (!bloc) throw new Error('bloc des déclarations absent')
  return bloc
}

describe('déclarations du résident avant la signature (correction du tour 1, arbitrage 41)', () => {
  /** Constat du résident : réponses communes, ses coordonnées, deux réponses masquées (gardées, jamais montrées), « Fait à ». */
  const INSTANTANE_COMPLET: ValeursSignalEau = {
    ...INSTANTANE_VOISIN, a_tel: '0600000000', a_mail: 'camille@exemple.test', a_meme: true, a_adr: 'Adresse masquée',
    syn_nom: CABINET, c_rech: 'non', c_rech_par: 'Recherche masquée', c_ident: 'oui', c_rep: 'non', n_infil: true,
    n_infil_t: ['toiture', 'facade'], t_oui: 'non', sig_lieu: 'Lieu de signature', sig_date: '2026-12-09',
  }

  it('au-dessus de la signature, bloc ouvert « Ce que {nom} a indiqué » : tout le constat hors la partie invitée, dont l’origine de la fuite', async () => {
    await commencer({ ...LIEN_VOISIN, instantane: INSTANTANE_COMPLET })
    jusquALaSignature('B', INSTANTANE_COMPLET)
    const bloc = blocDeclarations()
    expect(bloc).toHaveAttribute('open')
    const zone = screen.getByRole('img', { name: 'Zone de signature de la partie B' })
    expect(bloc.compareDocumentPosition(zone) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // Étapes du constat, sans la partie invitée, ni signatures, ni récapitulatif ; titres neutres.
    const attendues = etapesSignalEau(INSTANTANE_COMPLET, 'neutre').filter((e) => e.partie !== 'B' && e.cle !== 'sign' && e.cle !== 'recap')
    expect(attendues.map((e) => e.cle)).toEqual(['sinistre', 'syndic', 'a_identite', 'a_assurance', 'a_situation', 'cause', 'nature', 'tiers'])
    for (const [i, e] of attendues.entries()) expect(within(bloc).getByText(`${i + 1}. ${e.titre}`)).toBeInTheDocument()
    expect(within(bloc).getByText('3. Partie A — identité')).toBeInTheDocument()
    expect(paires(bloc)).toEqual(expect.arrayContaining([
      ['Origine de la fuite', 'Chez B'], ['La cause est-elle identifiée ?', 'Oui'], ['La fuite est-elle réparée ?', 'Non'],
      ['Adresse (numéro et rue)', '12 rue Fictive'], ['Type d’immeuble', 'Immeuble en copropriété'], ['Date du sinistre', '08/12/2026'],
      ['Nom', CABINET], ['Nom et prénom', NOM], ['Téléphone', '0600000000'], ['Adresse e-mail', 'camille@exemple.test'],
      ['Même adresse que le sinistre', 'Oui'], ['Qualité', 'Locataire'], ['Assureur', 'Assureur Fictif'],
      ['Infiltrations', 'Oui'], ['Infiltrations par', 'Toiture, Façade'],
    ]))
    // Lu seulement : aucun bouton « Modifier ».
    expect(within(bloc).queryByRole('button')).toBeNull()
    // Aide à la signature : elle porte sur tout le constat ; signer à la main reste possible (tour 2).
    expect(screen.getByText(TI.etapes.aideSignature.voisin)).toBeInTheDocument()
  })

  it('le bloc montre la projection du lien, une ligne par réponse : même périmètre que l’empreinte et le retrait de la signature (tour 2, arbitrage 43)', async () => {
    await commencer({ ...LIEN_VOISIN, instantane: INSTANTANE_COMPLET })
    jusquALaSignature('B', INSTANTANE_COMPLET)
    const projection = projectionPourLien(INSTANTANE_COMPLET, 'B')
    expect(paires(blocDeclarations())).toHaveLength(projection.length)
    expect(projection.map(([cle]) => cle)).toEqual(expect.not.arrayContaining(['sig_lieu', 'sig_date', 'a_adr', 'c_rech_par', 'origin', 'me']))
  })

  it('cabinet invité (rôle syndic) : l’aide à la signature nomme la personne qui a commencé le constat, jamais « la personne qui vous a envoyé ce lien »', async () => {
    await commencer(LIEN_CABINET)
    jusquALaSignature('B', LIEN_CABINET.instantane)
    expect(screen.getByText(remplir(TI.etapes.aideSignature.syndic, { nom: NOM }))).toBeInTheDocument()
    expect(screen.queryByText(TI.etapes.aideSignature.voisin)).toBeNull()
  })

  // Relecture juridique de la tâche 16 (m6) : le cabinet invité inscrit le syndicat qu'il représente, jamais un gestionnaire.
  it('cabinet invité : à l’étape « identité », l’aide dit qui inscrire ; le voisin ne la voit pas', async () => {
    const { unmount } = await commencer(LIEN_CABINET)
    const aide = remplir(TI.etapes.identiteCabinet, { cabinet: CABINET })
    expect(aide).toBe('Inscrivez le syndicat des copropriétaires, représenté par Cabinet Exemple, les coordonnées du cabinet et l’assureur de l’immeuble.')
    expect(screen.getByText(aide)).toBeInTheDocument()
    suivant()
    expect(screen.queryByText(aide)).toBeNull()
    unmount()
    await commencer(LIEN_VOISIN)
    expect(screen.queryByText(aide)).toBeNull()
  })

  it('aucune réponse masquée, aucun identifiant, aucune formule vue de chez le résident ; ni sa signature ni « Fait à »', async () => {
    await commencer({ ...LIEN_VOISIN, instantane: INSTANTANE_COMPLET })
    jusquALaSignature('B', INSTANTANE_COMPLET)
    const texte = blocDeclarations().textContent ?? ''
    for (const absent of ['Adresse masquée', 'Recherche masquée', 'Lieu de signature', 'Fait à', 'Signatures', 'Récapitulatif', 'Partie B']) {
      expect(texte, absent).not.toContain(absent)
    }
    // Identifiants de champ ou d'option (c_orig, s_type, copro, locataire, voisin), jamais affichés.
    expect(texte).not.toMatch(/\b[a-z]+_[a-z_]+\b|\bcopro\b|\blocataire\b|\bvoisin\b|\bfacade\b/)
    expect(texte).not.toMatch(/chez moi|chez le voisin|Vous êtes/)
  })

  it('partie invitée A (fuite venue de chez le résident) : le bloc montre la partie B du résident, jamais la A', async () => {
    reponses['liens/lire'] = ok(LIEN_PARTIE_A)
    ouvrir()
    fireEvent.click(await screen.findByRole('button', { name: TI.intro.commencer }))
    jusquALaSignature('A', INSTANTANE_CHEZ_MOI)
    const bloc = blocDeclarations()
    expect(within(bloc).getByText('3. Partie B — identité')).toBeInTheDocument()
    expect(bloc.textContent).not.toContain('Partie A')
    expect(paires(bloc)).toEqual(expect.arrayContaining([['Origine de la fuite', 'Chez B'], ['Nom et prénom', NOM], ['Qualité', 'Propriétaire']]))
  })
})

describe('envoi de la partie', () => {
  beforeEach(() => {
    reponses['liens/reponse'] = ok({ statut: 'ok' }, 201)
  })

  it('sans signature : refusé à l’écran, relié au bouton et à la zone de signature ; aucune requête', async () => {
    await commencer()
    jusquALaSignature('B', INSTANTANE_VOISIN)
    fireEvent.click(bouton(TI.etapes.envoyer))
    const alerte = await screen.findByRole('alert')
    expect(alerte).toHaveTextContent(TI.etapes.signatureRequise)
    expect(bouton(TI.etapes.envoyer).getAttribute('aria-describedby')?.split(' ')).toContain(alerte.id)
    expect(screen.getByRole('group', { name: remplir(T.signature.titre, { partie: 'B' }) }).getAttribute('aria-describedby')?.split(' ')).toContain(alerte.id)
    expect(envois('liens/reponse')).toHaveLength(0)
  })

  it('même refus deux fois de suite : la demande de focus ne reste pas en attente, elle ne déplace rien plus tard (tâche 16)', async () => {
    await commencer()
    jusquALaSignature('B', INSTANTANE_VOISIN)
    fireEvent.click(bouton(TI.etapes.envoyer))
    await screen.findByRole('alert')
    await waitFor(() => expect(bouton(TI.etapes.envoyer)).toHaveFocus())
    // Même phrase : rien ne change à l'écran. Le focus, déjà sur le bouton, n'a pas à y être ramené plus tard.
    fireEvent.click(bouton(TI.etapes.envoyer))
    const precedent = bouton(T.etapes.precedent)
    precedent.focus()
    signer('B')
    expect(precedent).toHaveFocus()
    expect(envois('liens/reponse')).toHaveLength(0)
  })

  it('envoi : seules les clés de la partie B des questions affichées, et la signature ; écran de fin, focus sur son titre ; rien sur l’appareil', async () => {
    await commencer()
    fireEvent.change(screen.getByLabelText('Nom et prénom'), { target: { value: 'Dominique Exemple' } })
    fireEvent.change(screen.getByLabelText('Adresse'), { target: { value: '14 rue Fictive' } })
    // « Même adresse » cochée ensuite : l'adresse saisie n'est plus affichée, elle ne part pas.
    fireEvent.click(screen.getByLabelText('Même adresse que le sinistre'))
    suivant()
    suivant()
    fireEvent.click(within(screen.getByRole('group', { name: 'Vous êtes' })).getByLabelText('Locataire'))
    fireEvent.change(screen.getByLabelText('Propriétaire : nom'), { target: { value: 'Nom du propriétaire' } })
    // Qualité changée : la question du propriétaire disparaît, sa réponse ne part pas.
    fireEvent.click(within(screen.getByRole('group', { name: 'Vous êtes' })).getByLabelText('Propriétaire'))
    suivant()
    signer('B')
    fireEvent.click(bouton(TI.etapes.envoyer))
    const fin = await screen.findByRole('heading', { name: TI.envoyee.titre })
    await waitFor(() => expect(fin).toHaveFocus())
    expect(screen.getByText(TI.envoyee.texte)).toBeInTheDocument()
    expect(envois('liens/reponse')).toEqual([{
      jeton: JETON, identifiant: ID,
      reponse: { valeurs: { b_nom: 'Dominique Exemple', b_meme: true, b_qual: 'proprietaire' }, signature: SIGNATURE },
    }])
    expect(adressesAuxAppels.every((adresse) => !adresse.includes(JETON))).toBe(true)
    expect(localStorage).toHaveLength(0)
    expect(sessionStorage).toHaveLength(0)
  })

  it('cabinet invité (rôle syndic) : qualité « Syndic ou gérant » cochée d’office, envoyée avec la réponse', async () => {
    await commencer(LIEN_CABINET)
    suivant()
    suivant()
    expect(within(screen.getByRole('group', { name: 'Vous êtes' })).getByLabelText('Syndic ou gérant')).toBeChecked()
    suivant()
    signer('B')
    fireEvent.click(bouton(TI.etapes.envoyer))
    await screen.findByRole('heading', { name: TI.envoyee.titre })
    expect(envois('liens/reponse')[0]).toEqual({ jeton: JETON, identifiant: ID, reponse: { valeurs: { b_qual: 'syndic' }, signature: SIGNATURE } })
  })

  it('voisin invité : aucune qualité cochée d’office', async () => {
    await commencer()
    suivant()
    suivant()
    for (const choix of within(screen.getByRole('group', { name: 'Vous êtes' })).getAllByRole('radio')) expect(choix).not.toBeChecked()
  })

  it('partie invitée A (l’eau vient de chez le résident) : étapes et envoi de la seule partie A ; la carte montre la partie B du résident', async () => {
    reponses['liens/lire'] = ok(LIEN_PARTIE_A)
    ouvrir()
    await screen.findByRole('heading', { name: TI.intro.titre })
    expect(screen.getByText(remplir(TI.intro.partieResident, { partie: 'B', nom: NOM }))).toBeInTheDocument()
    expect(screen.getByText('Propriétaire')).toBeInTheDocument()
    fireEvent.click(bouton(TI.intro.commencer))
    const etapes = etapesPartieInvitee('A', INSTANTANE_CHEZ_MOI)
    expect(etapes.map((e) => e.cle)).toEqual(['a_identite', 'a_assurance', 'a_situation', 'recvsign'])
    await waitFor(() => expect(titre(etapes[0].titre)).toHaveFocus())
    expect(clesAffichees().every((cle) => /(^|-)a_[a-z_]+$/.test(cle)), clesAffichees().join(', ')).toBe(true)
    fireEvent.change(screen.getByLabelText('Nom et prénom'), { target: { value: 'Dominique Exemple' } })
    jusquALaSignature('A', INSTANTANE_CHEZ_MOI)
    signer('A')
    fireEvent.click(bouton(TI.etapes.envoyer))
    await screen.findByRole('heading', { name: TI.envoyee.titre })
    expect(envois('liens/reponse')[0]).toEqual({ jeton: JETON, identifiant: ID, reponse: { valeurs: { a_nom: 'Dominique Exemple' }, signature: SIGNATURE } })
  })

  it('réponse « utilise » (deuxième envoi, autre onglet) : écran « déjà envoyée »', async () => {
    reponses['liens/reponse'] = ok({ error: 'utilise' }, 409)
    await commencer()
    jusquALaSignature('B', INSTANTANE_VOISIN)
    signer('B')
    fireEvent.click(bouton(TI.etapes.envoyer))
    const entete = await screen.findByRole('heading', { name: TI.erreurs.deja.titre })
    expect(screen.getByText(TI.erreurs.deja.texte)).toBeInTheDocument()
    await waitFor(() => expect(entete).toHaveFocus())
  })

  it('réponse « trop_lourd » (413) : phrase qui invite à retracer la signature ; réponses gardées, nouvel envoi possible', async () => {
    reponses['liens/reponse'] = [ok({ error: 'trop_lourd' }, 413), ok({ statut: 'ok' }, 201)]
    await commencer()
    fireEvent.change(screen.getByLabelText('Nom et prénom'), { target: { value: 'Dominique Exemple' } })
    jusquALaSignature('B', INSTANTANE_VOISIN)
    signer('B')
    fireEvent.click(bouton(TI.etapes.envoyer))
    const alerte = await screen.findByRole('alert')
    expect(alerte).toHaveTextContent(TI.etapes.tropLourd)
    expect(TI.etapes.tropLourd).toMatch(/signature/)
    expect(TI.etapes.tropLourd).toMatch(/gardées/)
    await waitFor(() => expect(bouton(TI.etapes.envoyer)).toHaveFocus())
    expect(bouton(TI.etapes.envoyer).getAttribute('aria-describedby')?.split(' ')).toContain(alerte.id)
    const etapes = etapesPartieInvitee('B', INSTANTANE_VOISIN)
    fireEvent.click(bouton(remplir(T.etapes.aller, { n: 1, titre: etapes[0].titre })))
    expect(screen.getByLabelText('Nom et prénom')).toHaveValue('Dominique Exemple')
    jusquALaSignature('B', INSTANTANE_VOISIN)
    fireEvent.click(bouton(TI.etapes.envoyer))
    await screen.findByRole('heading', { name: TI.envoyee.titre })
    expect(envois('liens/reponse')).toHaveLength(2)
  })

  it('signature trop lourde mesurée avant l’envoi : même phrase, aucune requête (la limite par adresse IP n’est pas entamée)', async () => {
    vi.mocked(HTMLCanvasElement.prototype.toDataURL).mockReturnValue(`data:image/png;base64,${'A'.repeat(90_000)}`)
    await commencer()
    jusquALaSignature('B', INSTANTANE_VOISIN)
    signer('B')
    fireEvent.click(bouton(TI.etapes.envoyer))
    expect(await screen.findByRole('alert')).toHaveTextContent(TI.etapes.tropLourd)
    expect(envois('liens/reponse')).toHaveLength(0)
  })

  // Audit du lot 2, B4 : la route n'accepte qu'un vrai PNG aux dimensions de la zone ; refusé ici, avant tout envoi.
  it.each([
    ['un autre contenu sous l’étiquette « image/png »', 'data:image/png;base64,QkJC'],
    ['un PNG plus grand que la zone', `data:image/png;base64,${btoa(String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0xea, 0x60, 0, 0, 0xea, 0x60, 8, 6, 0, 0, 0, 0, 0, 0, 0))}`],
  ])('signature qui n’est pas l’image de la zone (%s) : phrase qui invite à la retracer, aucune requête', async (_cas, image) => {
    vi.mocked(HTMLCanvasElement.prototype.toDataURL).mockReturnValue(image)
    await commencer()
    jusquALaSignature('B', INSTANTANE_VOISIN)
    signer('B')
    fireEvent.click(bouton(TI.etapes.envoyer))
    expect(await screen.findByRole('alert')).toHaveTextContent(TI.etapes.signatureIllisible)
    expect(TI.etapes.signatureIllisible).toMatch(/gardées/)
    expect(envois('liens/reponse')).toHaveLength(0)
  })

  it('réponse que la route refuserait (caractère que la base ne garde pas) : phrase des données refusées, aucune requête', async () => {
    await commencer()
    fireEvent.change(screen.getByLabelText('Nom et prénom'), { target: { value: 'Dominique\u0000Exemple' } })
    jusquALaSignature('B', INSTANTANE_VOISIN)
    signer('B')
    fireEvent.click(bouton(TI.etapes.envoyer))
    expect(await screen.findByRole('alert')).toHaveTextContent(T.erreursEnvoi.invalide)
    expect(envois('liens/reponse')).toHaveLength(0)
  })

  it.each([
    ['débit (429)', ok({ error: 'Trop de requêtes' }, 429), T.erreursEnvoi.debit],
    ['réseau coupé', 'reseau' as const, T.erreursEnvoi.reseau],
    ['données refusées (400)', ok({ error: 'invalide' }, 400), T.erreursEnvoi.invalide],
    ['erreur du service (500)', ok({ error: 'serveur' }, 500), T.erreursEnvoi.serveur],
  ])('envoi en échec (%s) : phrase fixe, réponses gardées, bouton de nouveau utilisable', async (_cas, echec, attendu) => {
    reponses['liens/reponse'] = [echec, ok({ statut: 'ok' }, 201)]
    await commencer()
    jusquALaSignature('B', INSTANTANE_VOISIN)
    signer('B')
    fireEvent.click(bouton(TI.etapes.envoyer))
    expect(await screen.findByRole('alert')).toHaveTextContent(attendu)
    expect(bouton(TI.etapes.envoyer)).toBeEnabled()
    fireEvent.click(bouton(TI.etapes.envoyer))
    await screen.findByRole('heading', { name: TI.envoyee.titre })
    expect(envois('liens/reponse')).toHaveLength(2)
  })

  it.each([
    [410, 'expire', TI.erreurs.expire],
    [410, 'annule', TI.erreurs.annule],
    [404, 'introuvable', TI.erreurs.introuvable],
  ])('lien devenu inutilisable pendant la saisie (%i %s) : écran du lien', async (status, code, attendu) => {
    reponses['liens/reponse'] = ok({ error: code }, status)
    await commencer()
    jusquALaSignature('B', INSTANTANE_VOISIN)
    signer('B')
    fireEvent.click(bouton(TI.etapes.envoyer))
    expect(await screen.findByRole('heading', { name: attendu.titre })).toBeInTheDocument()
  })

  it('double appui pendant l’envoi : une seule requête', async () => {
    let terminer: (r: Response) => void = () => undefined
    await commencer()
    reseau.mockImplementationOnce(() => new Promise<Response>((r) => { terminer = r }))
    jusquALaSignature('B', INSTANTANE_VOISIN)
    signer('B')
    fireEvent.click(bouton(TI.etapes.envoyer))
    fireEvent.click(bouton(TI.etapes.envoyer))
    expect(await screen.findByText(TI.etapes.envoi)).toBeInTheDocument()
    terminer(new Response(JSON.stringify({ statut: 'ok' }), { status: 201 }))
    await screen.findByRole('heading', { name: TI.envoyee.titre })
    expect(envois('liens/reponse')).toHaveLength(1)
  })
})

describe('apparence', () => {
  it('couleurs du cabinet sur la racine ; logo du chemin, sans version ni adresse d’origine, avec la mention de son rôle', async () => {
    reponses['liens/lire'] = ok({ ...LIEN_VOISIN, logo: true, habillage: { couleurPrincipale: '#1b5e20', couleurAccent: null } })
    const { container } = ouvrir()
    await screen.findByRole('heading', { name: TI.intro.titre })
    const racine = container.querySelector<HTMLElement>('[data-signaleau]')
    expect(racine?.style.getPropertyValue('--se-principale')).toBe('#1b5e20')
    const logo = screen.getByRole('img', { name: CABINET })
    expect(logo.getAttribute('src')).toBe(`/api/vitfixsignal/logo/${ID}/`)
    expect(logo.getAttribute('referrerpolicy')).toBe('no-referrer')
    expect(screen.getByText(remplir(T.entete.mentionLogo, { cabinet: CABINET }))).toBeInTheDocument()
    expect(screen.queryByText(remplir(T.entete.mentionSansLogo, { cabinet: CABINET }))).toBeNull()
  })

  // Relecture juridique de la tâche 16 (B1, I6) : sans logo, la personne invitée lit quand même de qui vient la page.
  it('logo non accordé : aucune image ni mention du logo, mais le nom du cabinet dans une ligne de l’en-tête ; titre de la page en h1', async () => {
    reponses['liens/lire'] = ok(LIEN_VOISIN)
    ouvrir()
    await screen.findByRole('heading', { name: TI.intro.titre })
    expect(screen.queryByRole('img', { name: CABINET })).toBeNull()
    expect(screen.queryByText(remplir(T.entete.mentionLogo, { cabinet: CABINET }))).toBeNull()
    const ligne = screen.getByText(remplir(T.entete.mentionSansLogo, { cabinet: CABINET }))
    expect(ligne).toHaveTextContent('Outil mis à disposition par Cabinet Exemple, qui gère l’immeuble.')
    // Dans l'en-tête de la page : avant le titre de l'écran.
    expect(ligne.compareDocumentPosition(titre(TI.intro.titre)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(`${T.entete.nom}${T.entete.complement}`)
  })

  it('cabinet invité : ni mention du logo ni ligne « mis à disposition » (il lit son propre nom)', async () => {
    for (const logo of [true, false]) {
      reponses['liens/lire'] = ok({ ...LIEN_CABINET, logo })
      const { unmount } = ouvrir()
      await screen.findByRole('heading', { name: TI.intro.titre })
      expect(screen.queryByText(remplir(T.entete.mentionLogo, { cabinet: CABINET }))).toBeNull()
      expect(screen.queryByText(remplir(T.entete.mentionSansLogo, { cabinet: CABINET }))).toBeNull()
      unmount()
    }
  })

  // Relecture juridique de la tâche 16 (I6) : de qui vient l'outil, et ce qu'il n'est pas, en bas de chaque écran d'un lien lu.
  it.each([[true], [false]])('mention finale en bas de la page (logo : %s) : introduction, étapes et écran de fin', async (logo) => {
    const mention = remplir(T.aide.mentionFinale, { cabinet: CABINET })
    await commencer({ ...LIEN_VOISIN, logo })
    expect(screen.getByText(mention)).toBeInTheDocument()
    fireEvent.click(bouton(TI.etapes.retour))
    const bas = screen.getByText(mention)
    expect(bouton(TI.intro.commencer).compareDocumentPosition(bas) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.click(bouton(TI.intro.commencer))
    jusquALaSignature('B', INSTANTANE_VOISIN)
    signer()
    reponses['liens/reponse'] = ok({ statut: 'ok' }, 201)
    fireEvent.click(bouton(TI.etapes.envoyer))
    await screen.findByRole('heading', { name: TI.envoyee.titre })
    expect(screen.getByText(mention)).toBeInTheDocument()
  })

  it('lien qui ne s’ouvre pas : aucune mention finale (le cabinet de la page n’est pas connu)', async () => {
    reponses['liens/lire'] = ok({ error: 'expire' }, 410)
    ouvrir()
    await screen.findByRole('heading', { name: TI.erreurs.expire.titre })
    expect(screen.queryByText(/Cet outil est proposé par/)).toBeNull()
  })

  it('écran de fin : le voisin est invité à prévenir son propre assureur ; le cabinet invité ne lit pas cette phrase', async () => {
    for (const [lien, attendu] of [[LIEN_VOISIN, true], [LIEN_CABINET, false]] as const) {
      const { unmount } = await commencer(lien)
      jusquALaSignature('B', lien.instantane)
      signer()
      reponses['liens/reponse'] = ok({ statut: 'ok' }, 201)
      fireEvent.click(bouton(TI.etapes.envoyer))
      await screen.findByRole('heading', { name: TI.envoyee.titre })
      expect(screen.getByText(TI.envoyee.texte)).toBeInTheDocument()
      expect(screen.queryByText(TI.envoyee.assureur) !== null).toBe(attendu)
      unmount()
    }
  })
})

describe('textes et sources', () => {
  const lire = (chemin: string): string => readFileSync(join(process.cwd(), chemin), 'utf8')
  const PAGE = 'app/(sans-coquille)/cabinet/[identifiant]/constat/page.tsx'
  const COMPOSANT = 'components/vitfixsignal/signaleau/PageLienSignalEauQr.tsx'

  it('rien gardé sur l’appareil, aucun script tiers ni mesure d’audience', () => {
    for (const chemin of [PAGE, COMPOSANT]) {
      expect(lire(chemin), chemin).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|next\/script|gtag|googletagmanager|cloudflareinsights/)
    }
  })

  it('déclarations du résident présentées comme indiquées par lui, jamais comme des faits (correction du tour 1)', () => {
    expect(TI.intro.demande).toMatch(/^Une personne qui indique s’appeler \{nom\} déclare un dégât des eaux\{date\}\{adresse\} et vous invite à /)
    expect(TI.intro.partieResident).toBe('Partie {partie}, d’après {nom}')
    expect(TI.etapes.declarations).toBe('Ce que {nom} a indiqué')
    // Phrase de l'arbitrage 41, puis la signature à la main (tour 2) : le cabinet n'a pas reçu le lien d'une personne.
    // Relecture juridique de la tâche 16 (I4, décision 60) : portée de la signature, lieu et date inscrits par l'autre
    // (la date peut précéder la signature), quoi faire en cas de désaccord, signer à la main = écrire sur le papier.
    expect(TI.etapes.aideSignature.voisin).toBe(
      'Votre signature vaut pour tout le constat : ces déclarations et vos réponses. Le lieu et la date du constat sont inscrits par la personne qui vous a invité : la date peut être antérieure à votre signature. Si vous n’êtes pas d’accord avec une déclaration, ne signez pas et dites-le-lui. Pour signer à la main, demandez-lui un constat imprimé : vous y écrirez vos réponses.',
    )
    expect(TI.etapes.aideSignature.syndic).toBe(
      'Votre signature vaut pour tout le constat : ces déclarations et vos réponses. Le lieu et la date du constat sont inscrits par {nom}, qui a commencé ce constat : la date peut être antérieure à votre signature. Si vous n’êtes pas d’accord avec une déclaration, ne signez pas et dites-le-lui. Pour signer à la main, demandez-lui un constat imprimé : vous y écrirez vos réponses.',
    )
    expect(TI.intro.concerne).toBe('Remplissez cette page seulement si cette partie vous concerne, ou si vous représentez la personne concernée.')
  })

  it('« la personne qui vous a invité », jamais « qui vous a envoyé ce lien » : le cabinet a reçu le sien par un e-mail (m5)', () => {
    const feuilles = (v: unknown): string[] => (typeof v === 'string' ? [v] : Object.values(v as object).flatMap(feuilles))
    for (const t of feuilles(TI)) expect(t).not.toMatch(/vous (l[’']a|a) envoyé/)
    expect(TI.erreurs.non_valable.texte).toBe('Ce lien est incomplet. Ouvrez de nouveau le lien reçu, en entier, ou demandez-en un nouveau à la personne qui vous a invité.')
    expect(TI.erreurs.deja.texte).toMatch(/contactez la personne qui vous a invité\.$/)
  })

  it('mention du logo : une seule pour tous les cas, vraie aussi pour ce que l’autre partie déclare (I6, décision 61)', () => {
    expect(T.entete.mentionLogo).toBe('Outil mis à disposition par {cabinet}, qui gère l’immeuble. Son logo n’est ni une signature, ni un accord, ni un avis sur ce qui est déclaré.')
  })

  it('information de la personne invitée (RGPD, art. 13) : textes de la relecture juridique de la tâche 16, exacts sur l’effacement', () => {
    const info = TI.intro.information
    expect(info.voisin).toEqual([
      'Vos réponses et votre signature servent à établir ce constat amiable, et à rien d’autre. Rien ne vous oblige à répondre.',
      '{cabinet}, qui gère l’immeuble, propose cet outil : il est responsable du traitement de vos données. Vitfix fait fonctionner l’outil pour lui. {cabinet} n’a pas accès à vos réponses par cet outil. Ce traitement repose sur l’intérêt de {cabinet} à aider les occupants de l’immeuble à établir un constat.',
      // Correction du tour 1 : le résident est invité à remettre un exemplaire au cabinet, qui est donc un destinataire.
      'Vos réponses et votre signature sont remises à la personne qui vous a invité. Elle les garde sur son téléphone et dans le constat, qu’elle transmet aux assureurs et, en copropriété, à {cabinet}.',
      'En ligne, elles sont effacées dès que cette personne enregistre le constat avec votre signature, ou annule le lien. Sinon, le lien expire le {echeance} : elles ne peuvent plus être lues, puis elles sont supprimées lors du nettoyage quotidien. Cette page ne garde rien sur votre appareil.',
    ])
    expect(info.syndic).toEqual([
      'Vos réponses et votre signature servent à établir ce constat amiable. Elles sont remises à la personne qui a commencé le constat. Elle les garde sur son téléphone et dans le document, qu’elle transmet aux assureurs.',
      info.voisin[3],
    ])
    // Correction du tour 1 : le droit à la limitation est dû aussi (RGPD, art. 13, § 2, b) ; la portabilité ne l'est pas
    // (art. 20 : la base n'est ni le consentement ni un contrat).
    expect(info.droits).toBe('Vous pouvez demander à {cabinet} l’accès à vos données, leur correction, leur effacement ou la limitation de leur traitement, ou vous opposer à leur traitement : {contact}. Vous pouvez aussi saisir la CNIL (cnil.fr).')
    expect(`${info.droits} ${info.droitsSansContact}`).not.toMatch(/portabilité/)
    expect(info.droitsSansContact).toBe(info.droits.replace(' : {contact}', ''))
    expect(info.politique).toBe('Politique de confidentialité de {cabinet}')
    // L'effacement suit la reprise, qui part quand le PDF signé est enregistré (audit de sécurité du lot 2, M1) : jamais
    // « crée le constat ». La copie gardée par la personne qui invite est dite.
    for (const t of [...info.voisin, ...info.syndic]) expect(t).not.toMatch(/crée le constat/)
  })

  it('fin : la personne qui invite enregistre le constat signé ; une copie est à lui demander, sans promesse d’envoi', () => {
    expect(TI.envoyee.texte).toBe('Elle n’est pas encore dans le constat : la personne qui vous a invité la reprend, puis enregistre le constat signé. Aucun exemplaire n’est envoyé depuis cette page : demandez-lui une copie.')
    // Relecture juridique de la tâche 16 (I5) : le délai de déclaration de la personne invitée court aussi.
    expect(TI.envoyee.assureur).toBe('Si vous êtes assuré, prévenez aussi votre propre assureur sans attendre : le délai est celui de votre contrat.')
    expect(TI.envoyee.texte).toMatch(/demandez-lui une copie/)
    expect(TI.envoyee.texte).not.toMatch(/vous (sera|recevrez)|vous l[’']enverra|doit vous/)
  })
})

describe('page (serveur)', () => {
  it('rendue à la demande, noindex, no-referrer, titre sans VitFix', async () => {
    const { metadata, dynamic } = await import('@/app/(sans-coquille)/cabinet/[identifiant]/constat/page')
    expect(dynamic).toBe('force-dynamic')
    expect(metadata.robots).toEqual({ index: false, follow: false, noarchive: true })
    expect(metadata.referrer).toBe('no-referrer')
    expect(String(metadata.title)).not.toMatch(/vitfix/i)
  })

  it('identifiant hors format ou réservé → lien non valable ; sinon l’identifiant du chemin ; aucune lecture de données', async () => {
    const { default: Page } = await import('@/app/(sans-coquille)/cabinet/[identifiant]/constat/page')
    for (const identifiant of ['Pas_Valable', 'ab', 'vitfixsignal']) {
      expect((await Page({ params: Promise.resolve({ identifiant }) })).props, identifiant).toEqual({ identifiant: null })
    }
    expect((await Page({ params: Promise.resolve({ identifiant: ID }) })).props).toEqual({ identifiant: ID })
    const source = readFileSync(join(process.cwd(), 'app/(sans-coquille)/cabinet/[identifiant]/constat/page.tsx'), 'utf8')
    const imports = source.split('\n').filter((ligne) => ligne.startsWith('import '))
    expect(imports.join('\n')).not.toMatch(/supabase|serveur|email/)
    expect(source).not.toMatch(/fetch\(|cookies\(|headers\(/)
    expect(reseau).not.toHaveBeenCalled()
  })
})
