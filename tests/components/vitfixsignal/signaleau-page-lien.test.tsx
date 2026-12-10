// tests/components/vitfixsignal/signaleau-page-lien.test.tsx
//
// Constat Signal'Eau (plan du 09/12/2026, tâche 14 ; arbitrages 27, 28 et 35) : page de la personne invitée par un lien
// (le voisin, ou le cabinet qui gère l'immeuble), /<identifiant>/constat/#<jeton>.
//   - jeton lu dans le fragment, effacé de l'adresse AVANT tout appel ; lecture et réponse en POST, jeton dans le corps ;
//   - introduction : nom du résident présenté comme déclaré, date, adresse, informations utiles de sa partie ;
//   - étapes de la partie invitée (A ou B, celle du lien) ; cabinet : qualité « Syndic ou gérant » cochée d'office ;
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
import { etapesPartieInvitee, type PartieSignalEau, type ValeursSignalEau } from '@/lib/vitfixsignal/signaleau/modele'
import { TEXTES_SIGNALEAU as T } from '@/lib/vitfixsignal/signaleau/textes'

const ID = 'cabinet-exemple'
const JETON = 'e'.repeat(64)
const CABINET = 'Cabinet Exemple'
const NOM = 'Camille Exemple'
const SIGNATURE = 'data:image/png;base64,QkJC'
const ECHEANCE = '2027-01-08T09:00:00.000Z'
const TI = T.invite

/** Instantané d'un constat « fuite chez le voisin » : le résident tient la partie A, le voisin est invité pour la B. */
const INSTANTANE_VOISIN: ValeursSignalEau = {
  origin: 'voisin', me: 'A', s_adr: '12 rue Fictive', s_cp: '75000', s_ville: 'Paris', s_date: '2026-12-08', s_type: 'copro',
  a_nom: NOM, a_qual: 'locataire', a_etage: '3', a_ass: 'Assureur Fictif', a_contrat: 'C-123', c_orig: 'B',
}
const LIEN_VOISIN = {
  partie: 'B', role: 'voisin', createurNom: NOM, instantane: INSTANTANE_VOISIN, expireLe: ECHEANCE,
  habillage: { couleurPrincipale: null, couleurAccent: null }, cabinetNom: CABINET, logo: false,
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
    expect(envois('liens/lire')).toEqual([{ jeton: JETON }])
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
    expect(screen.getByText(remplir(TI.intro.information, { echeance: dateHeureLienSignalEau(ECHEANCE) }))).toBeInTheDocument()
    // Aucune formule qui affirme ce que seul le résident déclare (v2 : « <nom> vous a envoyé un constat »).
    expect(document.body.textContent).not.toMatch(/vous a envoyé un constat/)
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
    expect(TI.erreurs.expire).toEqual({ titre: 'Ce lien a expiré', texte: 'Il était valable 30 jours. Demandez un nouveau lien à la personne qui vous l’a envoyé.' })
    expect(TI.erreurs.annule).toEqual({ titre: 'Ce lien a été annulé', texte: 'La personne qui vous l’a envoyé l’a annulé. Contactez-la si besoin.' })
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
    expect(envois('liens/lire')).toEqual([{ jeton: JETON }, { jeton: JETON }])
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
      jeton: JETON,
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
    expect(envois('liens/reponse')[0]).toEqual({ jeton: JETON, reponse: { valeurs: { b_qual: 'syndic' }, signature: SIGNATURE } })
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
    expect(envois('liens/reponse')[0]).toEqual({ jeton: JETON, reponse: { valeurs: { a_nom: 'Dominique Exemple' }, signature: SIGNATURE } })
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
  })

  it('logo non accordé : aucune image, aucune mention ; titre de la page en h1', async () => {
    reponses['liens/lire'] = ok(LIEN_VOISIN)
    ouvrir()
    await screen.findByRole('heading', { name: TI.intro.titre })
    expect(screen.queryByRole('img', { name: CABINET })).toBeNull()
    expect(screen.queryByText(remplir(T.entete.mentionLogo, { cabinet: CABINET }))).toBeNull()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(`${T.entete.nom}${T.entete.complement}`)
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

  it('fin : la personne qui invite crée le constat signé ; une copie est à lui demander, sans promesse d’envoi', () => {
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
