// tests/lib/vitfixsignal-constat-dde-api-liens.test.ts
//
// Constat Signal'Eau (plan du 09/12/2026, tâche 13) : appels du navigateur pour le lien de l'autre partie, son suivi,
// la demande de devis et la page de l'invité. fetch injecté ; aucune fonction ne lève, chaque échec rend un code.
// Données fictives.

import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  adresseLienConstat, creerLienConstat, demanderDevisConstat, echeanceLienConstat, envoyerReponseLienConstat, lireLienConstat,
  suivreLienConstat,
} from '@/lib/vitfixsignal/constat-dde/api-liens'
import { DUREE_LIEN_CONSTAT_JOURS } from '@/lib/vitfixsignal/constat-dde/liens'

const PREUVE = `11111111-2222-4333-8444-555555555555.66666666-7777-4888-8999-aaaaaaaaaaaa.4102444800.${'a'.repeat(64)}`
const ID = '11111111-2222-4333-8444-555555555555'
const JETON = 'e'.repeat(64)
const CABINET = 'cabinet-exemple'
const SUIVI = 'd'.repeat(64)
/** Vrai PNG d'un pixel : une réponse n'est admise qu'avec une vraie image aux dimensions de la zone (audit du lot 2, B4). */
const SIGNATURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
/** Un autre contenu sous l'étiquette « image/png », et l'en-tête d'un PNG de 60 000 pixels de côté. */
const FAUX_PNG = 'data:image/png;base64,AAAA'
const PNG_TROP_GRAND = `data:image/png;base64,${btoa(String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0xea, 0x60, 0, 0, 0xea, 0x60, 8, 6, 0, 0, 0, 0, 0, 0, 0))}`
const INSTANTANE = { origin: 'voisin', me: 'A', a_nom: 'Camille Exemple', s_adr: '12 rue Fictive' }
const CREATION = { preuve: PREUVE, role: 'voisin' as const, partie: 'B' as const, createurNom: 'Camille Exemple', instantane: INSTANTANE }

const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'content-type': 'application/json' } })
const reponseDe = (corps: unknown, status = 200) => vi.fn(async () => json(corps, status)) as unknown as typeof fetch & ReturnType<typeof vi.fn>
const coupe = (async () => { throw new TypeError('Failed to fetch') }) as unknown as typeof fetch
/** Échéance telle que la route la rend (30 jours moins une minute après la création). */
const ECHEANCE = '2027-01-09T08:59:00.000Z'

/** Corps envoyé au n-ième appel. */
const corpsEnvoye = (f: ReturnType<typeof vi.fn>, n = 0): unknown => JSON.parse(String((f.mock.calls[n][1] as RequestInit).body))

afterEach(() => {
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/')
})

describe('création du lien', () => {
  it('POST de la route des liens, corps tel quel, jamais en cache ni avec les cookies de session ; 201 → identifiant, jeton, clé de suivi, échéance', async () => {
    const f = reponseDe({ id: ID, jeton: JETON, suivi: SUIVI, expireLe: ECHEANCE }, 201)
    expect(await creerLienConstat(CREATION, f)).toEqual({ ok: true, id: ID, jeton: JETON, suivi: SUIVI, expireLe: ECHEANCE })
    expect(f).toHaveBeenCalledTimes(1)
    const [url, init] = f.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/vitfixsignal/constat/liens')
    expect(init).toMatchObject({ method: 'POST', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', headers: { 'Content-Type': 'application/json' } })
    expect(corpsEnvoye(f)).toEqual(CREATION)
  })

  it('échéance rendue par la route (tâche 16) : gardée si c’est une date lisible, écrite en ISO ; absente ou illisible : null, l’écran prend son estimation', async () => {
    const cree = (expireLe: unknown) => creerLienConstat(CREATION, reponseDe({ id: ID, jeton: JETON, suivi: SUIVI, ...(expireLe === undefined ? {} : { expireLe }) }, 201))
    expect(await cree('2027-01-09T08:59:00+00:00')).toEqual({ ok: true, id: ID, jeton: JETON, suivi: SUIVI, expireLe: ECHEANCE })
    for (const illisible of [undefined, null, '', 'bientôt', 1_800_000_000_000, { date: ECHEANCE }]) {
      expect(await cree(illisible), JSON.stringify(illisible)).toEqual({ ok: true, id: ID, jeton: JETON, suivi: SUIVI, expireLe: null })
    }
  })

  it('cabinet invité : jeton null (le lien part par e-mail) ; un jeton rendu pour lui est une réponse d’une autre forme', async () => {
    const syndic = { ...CREATION, role: 'syndic' as const }
    expect(await creerLienConstat(syndic, reponseDe({ id: ID, jeton: null, suivi: SUIVI, expireLe: ECHEANCE }, 201))).toEqual({ ok: true, id: ID, jeton: null, suivi: SUIVI, expireLe: ECHEANCE })
    expect(await creerLienConstat(syndic, reponseDe({ id: ID, jeton: JETON, suivi: SUIVI }, 201))).toEqual({ ok: false, code: 'serveur' })
    expect(await creerLienConstat(CREATION, reponseDe({ id: ID, jeton: null, suivi: SUIVI }, 201))).toEqual({ ok: false, code: 'serveur' })
    expect(await creerLienConstat(CREATION, reponseDe({ id: ID, jeton: 'court', suivi: SUIVI }, 201))).toEqual({ ok: false, code: 'serveur' })
    expect(await creerLienConstat(CREATION, reponseDe({ id: '', jeton: JETON, suivi: SUIVI }, 201))).toEqual({ ok: false, code: 'serveur' })
    expect(await creerLienConstat(CREATION, reponseDe(null, 201))).toEqual({ ok: false, code: 'serveur' })
  })

  it.each([
    [403, { error: 'preuve_invalide' }, 'preuve_invalide'],
    [403, { error: 'lien_inactif' }, 'lien_inactif'],
    [400, { error: 'role_refuse' }, 'role_refuse'],
    [409, { error: 'trop_de_liens' }, 'trop_de_liens'],
    [409, { error: 'syndic_injoignable' }, 'syndic_injoignable'],
    [409, { error: 'syndic_deja_invite' }, 'syndic_deja_invite'],
    [409, { error: 'migration_requise' }, 'migration_requise'],
    [413, { error: 'trop_lourd' }, 'trop_lourd'],
    [429, { error: 'plafond_liens' }, 'plafond_liens'],
    [429, { error: 'plafond_syndic' }, 'plafond_syndic'],
    // Limite par adresse IP (rateLimitResponse) : son texte n'est jamais repris.
    [429, { error: 'Too many requests. Please wait before retrying.' }, 'debit'],
    [500, { error: 'serveur' }, 'serveur'],
    [502, { error: 'envoi_impossible' }, 'envoi_impossible'],
    // Seconde vague de correction (10/12/2026) : service qui ne peut pas garantir ses limites d'envoi.
    [503, { error: 'indisponible' }, 'indisponible'],
    [400, { error: 'invalide', details: 'createurNom: Too small' }, 'invalide'],
    [400, { error: 'invalide', details: 'instantane: ni signature ni photo' }, 'image_refusee'],
    [503, null, 'serveur'],
    [418, { error: 'inconnu' }, 'invalide'],
    // « reessayer » : les routes ne le rendent plus (lot 1) ; ce n'est plus un code connu (tâche 16).
    [409, { error: 'reessayer' }, 'invalide'],
  ])('réponse %i %j : code %s', async (status, corps, code) => {
    expect(await creerLienConstat(CREATION, reponseDe(corps, status))).toEqual({ ok: false, code })
  })

  it('image collée dans une réponse (data URL) : refusée sans requête', async () => {
    const f = reponseDe({ id: ID, jeton: JETON, suivi: SUIVI }, 201)
    expect(await creerLienConstat({ ...CREATION, instantane: { ...INSTANTANE, s_adr: SIGNATURE } }, f)).toEqual({ ok: false, code: 'image_refusee' })
    expect(f).not.toHaveBeenCalled()
  })

  it('réseau coupé : code reseau, jamais d’exception', async () => {
    await expect(creerLienConstat(CREATION, coupe)).resolves.toEqual({ ok: false, code: 'reseau' })
  })
})

describe('suivi du lien', () => {
  it.each(['lire', 'reprise', 'annuler'] as const)('%s : POST de la route de suivi, identifiant et clé dans le corps', async (action) => {
    const f = reponseDe({ etat: 'en_attente' })
    expect(await suivreLienConstat(ID, SUIVI, action, f)).toEqual({ ok: true, etat: 'en_attente', reponse: null })
    expect(f.mock.calls[0][0]).toBe('/api/vitfixsignal/constat/suivi')
    expect(corpsEnvoye(f)).toEqual({ id: ID, suivi: SUIVI, action })
  })

  it('répondu : la réponse de l’invité, relue (réponses et signature) ; illisible : serveur', async () => {
    const reponse = { valeurs: { b_nom: 'Dominique Exemple', b_meme: true }, signature: SIGNATURE }
    expect(await suivreLienConstat(ID, SUIVI, 'lire', reponseDe({ etat: 'repondu', reponse }))).toEqual({ ok: true, etat: 'repondu', reponse })
    // Signature qui n'est pas un vrai PNG aux dimensions de la zone : jamais rendue à l'écran, donc ni affichée ni mise
    // dans un PDF (audit du lot 2, B4).
    for (const illisible of [
      undefined, { valeurs: {} }, { valeurs: { b_nom: 3 }, signature: SIGNATURE }, { valeurs: {}, signature: 'data:image/jpeg;base64,AAAA' },
      { valeurs: {}, signature: FAUX_PNG }, { valeurs: {}, signature: PNG_TROP_GRAND },
    ]) {
      expect(await suivreLienConstat(ID, SUIVI, 'lire', reponseDe({ etat: 'repondu', reponse: illisible }))).toEqual({ ok: false, code: 'serveur' })
    }
    // Hors de l'état « repondu », une réponse n'est jamais rendue.
    expect(await suivreLienConstat(ID, SUIVI, 'lire', reponseDe({ etat: 'repris', reponse }))).toEqual({ ok: true, etat: 'repris', reponse: null })
  })

  it.each(['repris', 'expire', 'annule'] as const)('état %s rendu tel quel', async (etat) => {
    expect(await suivreLienConstat(ID, SUIVI, 'lire', reponseDe({ etat }))).toEqual({ ok: true, etat, reponse: null })
  })

  it('404 « introuvable » (identifiant inconnu ou mauvaise clé) : un état, pas un échec ; état inconnu : serveur', async () => {
    expect(await suivreLienConstat(ID, SUIVI, 'lire', reponseDe({ etat: 'introuvable' }, 404))).toEqual({ ok: true, etat: 'introuvable', reponse: null })
    expect(await suivreLienConstat(ID, SUIVI, 'lire', reponseDe({ etat: 'perdu' }))).toEqual({ ok: false, code: 'serveur' })
    expect(await suivreLienConstat(ID, SUIVI, 'lire', reponseDe({ error: 'Too many requests. Please wait before retrying.' }, 429))).toEqual({ ok: false, code: 'debit' })
    expect(await suivreLienConstat(ID, SUIVI, 'lire', coupe)).toEqual({ ok: false, code: 'reseau' })
  })
})

describe('demande de devis', () => {
  const DEMANDE = { preuve: PREUVE, nom: 'Camille Exemple', telephone: '0600000000', adresse: '12 rue Fictive', dommages: 'Plafond taché' }

  it('POST de la route du devis ; 201 → ok', async () => {
    const f = reponseDe({ ok: true }, 201)
    expect(await demanderDevisConstat(DEMANDE, f)).toEqual({ ok: true })
    expect(f.mock.calls[0][0]).toBe('/api/vitfixsignal/constat/devis')
    expect(corpsEnvoye(f)).toEqual(DEMANDE)
  })

  it.each([
    [429, { error: 'plafond_devis' }, 'plafond_devis'],
    [429, { error: 'Too many requests. Please wait before retrying.' }, 'debit'],
    [403, { error: 'preuve_invalide' }, 'preuve_invalide'],
    [502, { error: 'envoi_impossible' }, 'envoi_impossible'],
    [413, { error: 'trop_lourd' }, 'trop_lourd'],
    [503, { error: 'indisponible' }, 'indisponible'],
  ])('réponse %i %j : code %s', async (status, corps, code) => {
    expect(await demanderDevisConstat(DEMANDE, reponseDe(corps, status))).toEqual({ ok: false, code })
  })

  // Revue finale (I2) : devis éteint pour le service alors que la page, ouverte avant, propose encore la carte. La route
  // répond 404 sans corps : c'est le service qui n'est pas disponible, pas « un lien » (phrase du code introuvable).
  it('404 sans corps (devis éteint depuis l’ouverture de la page) : indisponible', async () => {
    const f = vi.fn(async () => new Response(null, { status: 404 })) as unknown as typeof fetch
    expect(await demanderDevisConstat(DEMANDE, f)).toEqual({ ok: false, code: 'indisponible' })
  })

  it('image collée dans un champ : refusée sans requête ; réseau coupé : reseau', async () => {
    const f = reponseDe({ ok: true }, 201)
    expect(await demanderDevisConstat({ ...DEMANDE, dommages: SIGNATURE }, f)).toEqual({ ok: false, code: 'image_refusee' })
    expect(f).not.toHaveBeenCalled()
    expect(await demanderDevisConstat(DEMANDE, coupe)).toEqual({ ok: false, code: 'reseau' })
  })
})

describe('page de l’invité (tâche 14)', () => {
  const LU = {
    partie: 'B', role: 'voisin', createurNom: 'Camille Exemple', instantane: INSTANTANE, expireLe: '2027-01-08T10:00:00.000Z',
    habillage: { couleurPrincipale: '#1565c0', couleurAccent: null }, cabinetNom: 'Cabinet Exemple', logo: false,
    contact: 'contact@cabinet-exemple.test', politiqueUrl: 'https://cabinet-exemple.test/confidentialite',
  }

  it('lecture : le jeton et l’identifiant du chemin dans le corps, jamais dans l’adresse ; ce que l’écran affiche, rien d’autre', async () => {
    const f = reponseDe({ ...LU, interne: 'jamais rendu' })
    expect(await lireLienConstat(JETON, CABINET, f)).toEqual({ ok: true, lien: LU })
    expect(f.mock.calls[0][0]).toBe('/api/vitfixsignal/constat/liens/lire')
    expect(String(f.mock.calls[0][0])).not.toContain(JETON)
    expect(corpsEnvoye(f)).toEqual({ jeton: JETON, identifiant: CABINET })
  })

  it.each([
    [404, { error: 'introuvable' }, 'introuvable'],
    [410, { error: 'expire' }, 'expire'],
    [410, { error: 'annule' }, 'annule'],
    [410, { error: 'utilise' }, 'utilise'],
  ])('lecture, réponse %i %j : code %s', async (status, corps, code) => {
    expect(await lireLienConstat(JETON, CABINET, reponseDe(corps, status))).toEqual({ ok: false, code })
  })

  // Relecture juridique de la tâche 16 (B1) : contact et politique du cabinet, jamais une valeur hors de leur forme
  // (la politique devient l'adresse d'un lien de la page).
  it('contact ou politique absents ou hors forme : null, le lien reste lisible', async () => {
    for (const [contact, politiqueUrl] of [[null, null], [undefined, undefined], [3, {}], ['Contact <c@cabinet-exemple.test>', 'javascript:alert(1)'], ['c@cabinet-exemple.test\n', 'http://cabinet-exemple.test/']]) {
      expect(await lireLienConstat(JETON, CABINET, reponseDe({ ...LU, contact, politiqueUrl }))).toEqual({ ok: true, lien: { ...LU, contact: null, politiqueUrl: null } })
    }
  })

  it('lecture d’une autre forme : serveur', async () => {
    for (const autre of [{ ...LU, partie: 'C' }, { ...LU, instantane: { a: 3 } }, { ...LU, habillage: { couleurPrincipale: 'red', couleurAccent: null } }, { ...LU, logo: 'oui' }]) {
      expect(await lireLienConstat(JETON, CABINET, reponseDe(autre))).toEqual({ ok: false, code: 'serveur' })
    }
  })

  it('réponse de l’invité : jeton, identifiant du chemin et réponse dans le corps ; 201 → ok ; 409 utilise ; image collée refusée sans requête', async () => {
    const reponse = { valeurs: { b_nom: 'Dominique Exemple' }, signature: SIGNATURE }
    const f = reponseDe({ statut: 'ok' }, 201)
    expect(await envoyerReponseLienConstat(JETON, CABINET, reponse, f)).toEqual({ ok: true })
    expect(f.mock.calls[0][0]).toBe('/api/vitfixsignal/constat/liens/reponse')
    expect(corpsEnvoye(f)).toEqual({ jeton: JETON, identifiant: CABINET, reponse })
    expect(await envoyerReponseLienConstat(JETON, CABINET, reponse, reponseDe({ error: 'utilise' }, 409))).toEqual({ ok: false, code: 'utilise' })
    const g = reponseDe({ statut: 'ok' }, 201)
    expect(await envoyerReponseLienConstat(JETON, CABINET, { ...reponse, valeurs: { b_adr: SIGNATURE } }, g)).toEqual({ ok: false, code: 'image_refusee' })
    expect(g).not.toHaveBeenCalled()
  })
})

describe('adresse et échéance du lien', () => {
  it('adresse : /<identifiant>/constat/#<jeton>, l’identifiant lu dans l’adresse de la page du QR code', () => {
    window.history.replaceState(null, '', `/cabinet-exemple/signalement/${'0123456789abcdef'.repeat(2)}/`)
    expect(adresseLienConstat(JETON)).toBe(`${window.location.origin}/cabinet-exemple/constat/#${JETON}`)
  })

  it('page qui n’est pas celle d’un cabinet : aucune adresse', () => {
    window.history.replaceState(null, '', `/fr/signalement/${'0123456789abcdef'.repeat(2)}/`)
    expect(adresseLienConstat(JETON)).toBeNull()
  })

  it('échéance : 30 jours après la création, moins une heure de prudence (horloge du téléphone)', () => {
    const cree = Date.UTC(2026, 11, 10, 9, 0, 0)
    expect(echeanceLienConstat(cree)).toBe(new Date(cree + DUREE_LIEN_CONSTAT_JOURS * 24 * 3_600_000 - 3_600_000).toISOString())
  })
})
