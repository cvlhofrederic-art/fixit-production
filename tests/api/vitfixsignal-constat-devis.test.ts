// tests/api/vitfixsignal-constat-devis.test.ts
//
// POST /api/vitfixsignal/constat/devis — demande de devis adressée à Vitfix depuis le constat Signal'Eau (plan du
// 09/12/2026, tâche 7 ; décisions du 10/12/2026). Route publique, sans compte ni pièce jointe : seule la preuve de
// signalement rendue par le dépôt l'ouvre ; elle doit désigner un signalement existant de sa copropriété, dont le cabinet
// a activé le constat (aucun autre réglage : le lien d'invitation n'y est pour rien). Base simulée, données fictives.
//   - 201 { ok: true } : un message à contact@vitfix.io, réponse au résident s'il a donné une adresse e-mail valide,
//     fait des seuls champs du formulaire et du numéro du signalement ; rien n'est écrit en base ;
//   - 400 invalide · 403 preuve_invalide (preuve fausse ou expirée, signalement inconnu ou d'une autre copropriété,
//     copropriété désactivée ou sans cabinet, constat inactif au cabinet : même réponse) · 413 trop_lourd · 429 (3 par
//     adresse IP et par heure, avant toute lecture ; 2 par signalement et par jour, plafond_devis, avant tout envoi) ·
//     500 serveur · 502 envoi_impossible ;
//   - journal sans nom, téléphone, adresse ni e-mail.
// Vague de correction du lot 1 (10/12/2026), plafonds de volume en plus des deux limites ci-dessus, avant tout envoi :
// 5 demandes par copropriété et 50 pour tout le service, sur 24 heures (429 plafond_devis) ; du plus étroit au plus
// large, pour qu'un refus n'entame pas les plafonds plus larges. Adresse IPv6 ramenée à son préfixe /64.
// Tour 2 du lot 1 (10/12/2026) : le plafond global est LU avant l'envoi et décompté seulement une fois l'e-mail parti
// (un envoi refusé ne l'entame pas) ; plafond de la copropriété ou du service atteint : avertissement à Sentry, le nom
// du plafond seul ; en production sans stockage partagé des débits : 503 indisponible, rien lu ni envoyé.
// Revue finale de la branche (I2, décision 70) : le devis est derrière un interrupteur du service, éteint par défaut.
// Variable serveur VITFIXSIGNAL_DEVIS_ACTIF : seule la valeur exacte « 1 » l'allume ; sans elle, 404 sans corps, comme
// une route absente, avant toute limite, toute lecture du corps ou de la base et tout envoi.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

/** Limiteur qui compte vraiment : chaque clé a la limite et la fenêtre que la route lui donne. */
const limiteur = vi.hoisted(() => ({
  ip: '203.0.113.7',
  appels: [] as Array<{ cle: string; limite: number; fenetre: number }>,
  /** Clés lues sans être décomptées (rateLimitDisponible). */
  lectures: [] as string[],
  comptes: new Map<string, number>(),
  /** Clé dont le décompte lève (limiteur en panne), ou null. */
  panne: null as string | null,
}))

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn(), captureMessage: vi.fn() }))
vi.mock('@/lib/supabase-server', async () => ({ supabaseAdmin: (await import('../helpers/vitfixsignal-base')).baseQr.client }))
vi.mock('@/lib/supabase-server-component', async () => (await import('../helpers/vitfixsignal-routes')).mockCookies())
vi.mock('@/lib/auth-helpers', async () => (await import('../helpers/vitfixsignal-routes')).mockAuth())
vi.mock('@/lib/rate-limit', async () => ({
  ...(await import('../helpers/vitfixsignal-routes')).mockLimites(),
  checkRateLimit: vi.fn(async (cle: string, limite = 20, fenetre = 60_000) => {
    limiteur.appels.push({ cle, limite, fenetre })
    if (cle === limiteur.panne) throw new Error('limiteur en panne')
    const n = (limiteur.comptes.get(cle) ?? 0) + 1
    limiteur.comptes.set(cle, n)
    return n <= limite
  }),
  // Lecture sans décompte : reste-t-il une place sous la limite ?
  rateLimitDisponible: vi.fn(async (cle: string, limite = 20) => {
    limiteur.lectures.push(cle)
    return (limiteur.comptes.get(cle) ?? 0) < limite
  }),
  getClientIP: vi.fn(() => limiteur.ip),
}))
vi.mock('@/lib/email', async () => (await import('../helpers/vitfixsignal-routes')).mockEmail())
vi.mock('@/lib/logger', async () => (await import('../helpers/vitfixsignal-routes')).mockLogger())

const { baseQr } = await import('../helpers/vitfixsignal-base')
const { messagesEnvoyesQr, reinitialiserSimulQr, requeteQr, simulQr, texteJournalServeurQr } = await import('../helpers/vitfixsignal-routes')
const { POST } = await import('@/app/api/vitfixsignal/constat/devis/route')
const { reinitialiserReplisQr } = await import('@/lib/vitfixsignal/serveur')
const { MIGRATION_CONSTAT_DDE_QR, reinitialiserReplisConstatDdeQr } = await import('@/lib/vitfixsignal/constat-dde/serveur')
const { signerPreuveConstatQr } = await import('@/lib/vitfixsignal/constat-dde/preuve')
const { reinitialiserPlafondsConstatQr } = await import('@/lib/vitfixsignal/constat-dde/plafonds')
const { ANCIENS_NOMS_VARIABLES_QR } = await import('@/lib/vitfixsignal/ancien-nom')
const { VARIABLE_DEVIS_CONSTAT_QR, devisConstatActifQr } = await import('@/lib/vitfixsignal/variables')
const Sentry = await import('@sentry/nextjs')

const CHEMIN = '/api/vitfixsignal/constat/devis'
const CLE = 'cle-de-test-pour-les-liens-du-constat-dde'
const CAB = 'ca000000-0000-4000-8000-000000000001'
const COPRO = 'c0000000-0000-4000-8000-000000000001'
const COPRO_AUTRE = 'c0000000-0000-4000-8000-000000000002'
const SIG = '5f000000-0000-4000-8000-000000000001'
const SIG_AUTRE = '5f000000-0000-4000-8000-000000000002'
const JETON_QR = '0123456789abcdef0123456789abcdef'
const DATE = '2026-12-07T10:00:00+00:00'
const JOUR = 86_400_000
const HEURE = 3_600_000
const NOM = 'Résident Exemple'
const TEL = '06 00 00 00 00'
const EMAIL = 'resident@exemple.test'
const ADRESSE = '12 rue Fictive, 75000 Paris'
const DOMMAGES = 'Plafond de la cuisine taché.'
const ASSUREUR = 'Assurance Exemple'
/**
 * N° de contrat : retiré de la demande de devis (relecture juridique de la tâche 16, décision 59 : il ne sert pas à
 * chiffrer une réparation). Une page restée ouverte peut encore l'envoyer : il est écarté, jamais transmis.
 */
const CONTRAT = 'CT-0042'
/** Données du résident : jamais au journal. */
const DONNEES_RESIDENT = [NOM, TEL, EMAIL, ADRESSE, '12 rue Fictive', DOMMAGES, ASSUREUR, CONTRAT]
const CLE_IP = 'qr_constat_devis_ip_'
const CLE_SIGNALEMENT = 'qr_constat_devis_sig_'
const CLE_COPRO = 'qr_constat_devis_copro_'
const CLE_GLOBALE = 'qr_constat_devis_global'

let preuve = ''
const env = { VITFIXSIGNAL_CLE_LIENS_DIFFUSION: CLE }
const signer = async (signalementId: string, coproprieteId: string, maintenant?: number) =>
  (await signerPreuveConstatQr({ signalementId, coproprieteId, maintenant }, env)) ?? ''

const corps = (sur: Record<string, unknown> = {}) => ({
  preuve, nom: NOM, telephone: TEL, email: EMAIL, adresse: ADRESSE, dommages: DOMMAGES, assureur: ASSUREUR, contrat: CONTRAT, ...sur,
})
const demander = (c: unknown = corps()) => POST(requeteQr(CHEMIN, 'POST', c))
const cabinet = () => baseQr.table('signalements_qr_cabinets')[0]
const appelsDe = (prefixe: string) => limiteur.appels.filter((a) => a.cle.startsWith(prefixe))
/** Avertissements envoyés à Sentry (message, options). */
const alertes = () => vi.mocked(Sentry.captureMessage).mock.calls

/**
 * Requête POST dont le corps part par morceaux de 16 Kio, SANS Content-Length (envoi « chunked ») ; morceauxTires compte
 * les morceaux que la route a demandés au flux (un lecteur borné s'arrête peu après la limite).
 */
function requeteParMorceaux(texte: string): { requete: NextRequest; morceauxTires: () => number } {
  const octets = new TextEncoder().encode(texte)
  const MORCEAU = 16 * 1024
  let position = 0
  let tires = 0
  const flux = new ReadableStream<Uint8Array>({
    pull(controleur) {
      if (position >= octets.byteLength) {
        controleur.close()
        return
      }
      controleur.enqueue(octets.slice(position, position + MORCEAU))
      position += MORCEAU
      tires += 1
    },
  })
  // duplex : exigé par Request (undici) pour un corps en flux ; absent du type RequestInit de TypeScript.
  const init = { method: 'POST', headers: { 'content-type': 'application/json' }, body: flux, duplex: 'half' }
  const requete = new NextRequest(`https://vitfix.io${CHEMIN}`, init as ConstructorParameters<typeof NextRequest>[1])
  expect(requete.headers.get('content-length')).toBeNull()
  return { requete, morceauxTires: () => tires }
}

beforeEach(async () => {
  reinitialiserSimulQr()
  simulQr.user = null
  limiteur.ip = '203.0.113.7'
  limiteur.appels = []
  limiteur.lectures = []
  limiteur.comptes.clear()
  limiteur.panne = null
  vi.mocked(Sentry.captureMessage).mockClear()
  reinitialiserPlafondsConstatQr()
  reinitialiserReplisQr()
  reinitialiserReplisConstatDdeQr()
  baseQr.reinitialiser()
  vi.unstubAllEnvs()
  vi.stubEnv('VITFIXSIGNAL_CLE_LIENS_DIFFUSION', CLE)
  vi.stubEnv(ANCIENS_NOMS_VARIABLES_QR.VITFIXSIGNAL_CLE_LIENS_DIFFUSION, '')
  // Devis allumé pour tous les cas ci-dessous ; l'interrupteur éteint a son bloc, en fin de fichier.
  vi.stubEnv('VITFIXSIGNAL_DEVIS_ACTIF', '1')
  const t = baseQr.etat.tables
  t.signalements_qr_cabinets = [{
    id: CAB, nom: 'Cabinet Exemple', identifiant: 'cabinet-exemple', langue: 'fr',
    constat_dde_active_le: DATE, constat_dde_logo_le: null, constat_dde_adresse: '1 place Fictive, 75000 Paris',
    constat_dde_couleur_principale: null, constat_dde_couleur_accent: null, constat_dde_lien_active_le: DATE,
  }]
  t.signalements_qr_coproprietes = [
    { id: COPRO, nom: 'Résidence Test', adresse: '12 rue Fictive', jeton: JETON_QR, actif: true, cabinet_id: CAB, emails_destinataires: ['syndic.un@exemple.test'] },
    { id: COPRO_AUTRE, nom: 'Résidence Deux', adresse: '3 rue Fictive', jeton: 'f'.repeat(32), actif: true, cabinet_id: CAB, emails_destinataires: [] },
  ]
  t.signalements_qr = [{ id: SIG, copropriete_id: COPRO }, { id: SIG_AUTRE, copropriete_id: COPRO_AUTRE }]
  preuve = await signer(SIG, COPRO)
})

describe('POST /api/vitfixsignal/constat/devis : envoi', () => {
  it('preuve valable, constat actif → 201 { ok: true } ; un message à contact@vitfix.io, réponse au résident, seuls champs du formulaire ; rien écrit', async () => {
    const res = await demander()
    expect(res.status).toBe(201)
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(await res.json()).toEqual({ ok: true })

    expect(simulQr.lots).toHaveLength(1)
    expect(simulQr.emailsSimples).toEqual([])
    const [message] = messagesEnvoyesQr()
    expect(message.to).toBe('contact@vitfix.io')
    expect(message.replyTo).toBe(EMAIL)
    expect(message.subject).toBe('Demande de devis – dégât des eaux – Paris')
    expect(message.tags).toEqual([{ name: 'type', value: 'vitfixsignal-constat-devis' }])
    expect('attachments' in message).toBe(false)
    for (const valeur of [NOM, TEL, EMAIL, ADRESSE, DOMMAGES, ASSUREUR, 'signalement n° 5F000000']) expect(message.html).toContain(valeur)
    // Le n° de contrat, envoyé ici comme par une page d'avant, n'atteint pas l'e-mail.
    for (const valeur of [CONTRAT, 'N° de contrat', 'contrat']) expect(message.html).not.toContain(valeur)
    // Ni la preuve, ni le cabinet, ni la copropriété.
    for (const valeur of [preuve, preuve.split('.')[3], 'Cabinet Exemple', 'Résidence Test', JETON_QR]) {
      expect(message.subject).not.toContain(valeur)
      expect(message.html).not.toContain(valeur)
    }
    expect(baseQr.etat.ecritures).toEqual([])
  })

  it('un champ b_nom (ou tout autre champ hors du formulaire) ajouté au corps n’apparaît pas dans l’e-mail', async () => {
    const res = await demander(corps({
      b_nom: 'Voisin Exemple', b_tel: '07 11 11 11 11', instantane: { b_nom: 'Voisin Exemple' }, cabinetNom: 'Cabinet Pirate',
    }))
    expect(res.status).toBe(201)
    const [message] = messagesEnvoyesQr()
    for (const valeur of ['Voisin Exemple', '07 11 11 11 11', 'Cabinet Pirate', 'b_nom']) {
      expect(message.subject).not.toContain(valeur)
      expect(message.html).not.toContain(valeur)
    }
  })

  it('champs facultatifs vides ou absents : envoyé, sans adresse de réponse ni ligne vide', async () => {
    const res = await demander(corps({ email: '', assureur: '  ' }))
    expect(res.status).toBe(201)
    const [message] = messagesEnvoyesQr()
    expect('replyTo' in message).toBe(false)
    expect(message.html).not.toContain('Assureur')
    expect(message.html).not.toContain('N° de contrat')
  })

  it('bornes du formulaire atteintes, sans les dépasser → 201', async () => {
    const res = await demander(corps({
      nom: 'n'.repeat(120), telephone: '0'.repeat(30), adresse: 'a'.repeat(300), dommages: 'd'.repeat(1000),
      assureur: 'a'.repeat(120),
    }))
    expect(res.status).toBe(201)
  })

  it.each([
    ['de 61 caractères', 'c'.repeat(61)],
    ['sur deux lignes', 'CT\n0042'],
    ['d’un type inattendu', 42],
  ])('n° de contrat %s : champ hors du formulaire, écarté sans refuser la demande → 201, absent de l’e-mail', async (_cas, contrat) => {
    const res = await demander(corps({ contrat }))
    expect(res.status).toBe(201)
    const [message] = messagesEnvoyesQr()
    expect(message.html).not.toContain('contrat')
    expect(message.html).not.toContain('cccc')
    expect(message.html).not.toContain('0042')
  })

  it('le lien d’invitation éteint au cabinet n’empêche pas la demande (aucun réglage du cabinet pour le devis)', async () => {
    cabinet().constat_dde_lien_active_le = null
    expect((await demander()).status).toBe(201)
  })
})

describe('POST …/constat/devis : refus', () => {
  it.each([
    ['texte quelconque', async () => 'pas-une-preuve'],
    ['jeton du QR code seul', async () => JETON_QR],
    ['preuve signée par une autre clé', async () => (await signerPreuveConstatQr({ signalementId: SIG, coproprieteId: COPRO }, {
      VITFIXSIGNAL_CLE_LIENS_DIFFUSION: 'autre-cle-de-test-pour-les-liens-du-constat',
    })) ?? ''],
    ['preuve expirée (dépôt d’il y a 31 jours)', async () => signer(SIG, COPRO, Date.now() - 31 * JOUR)],
    ['signalement inconnu', async () => signer('5f000000-0000-4000-8000-0000000000ff', COPRO)],
    ['signalement d’une autre copropriété', async () => signer(SIG_AUTRE, COPRO)],
  ])('preuve invalide (%s) → 403 preuve_invalide, rien envoyé, plafond du signalement intact', async (_cas, fabriquer) => {
    const res = await demander(corps({ preuve: await fabriquer() }))
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'preuve_invalide' })
    expect(simulQr.lots).toEqual([])
    expect(appelsDe(CLE_SIGNALEMENT)).toEqual([])
  })

  it.each([
    ['constat inactif au cabinet', () => { cabinet().constat_dde_active_le = null }],
    ['copropriété désactivée', () => { baseQr.table('signalements_qr_coproprietes')[0].actif = false }],
    ['copropriété sans cabinet', () => { baseQr.table('signalements_qr_coproprietes')[0].cabinet_id = null }],
    ['cabinet introuvable', () => { baseQr.etat.tables.signalements_qr_cabinets = [] }],
  ])('%s → 403 preuve_invalide (même réponse : l’état du cabinet n’est pas révélé), rien envoyé', async (_cas, poser) => {
    poser()
    const res = await demander()
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'preuve_invalide' })
    expect(simulQr.lots).toEqual([])
    expect(appelsDe(CLE_SIGNALEMENT)).toEqual([])
  })

  it('troisième demande du même signalement le même jour → 429 plafond_devis, rien envoyé ; un autre signalement n’est pas touché', async () => {
    for (const [i, ip] of ['203.0.113.1', '203.0.113.2'].entries()) {
      limiteur.ip = ip
      expect((await demander()).status, `demande ${i + 1}`).toBe(201)
    }
    limiteur.ip = '203.0.113.3'
    const res = await demander()
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ error: 'plafond_devis' })
    expect(messagesEnvoyesQr()).toHaveLength(2)
    // Une clé par signalement : 2 demandes sur 24 heures.
    expect(appelsDe(CLE_SIGNALEMENT)).toEqual(Array.from({ length: 3 }, () => ({ cle: `${CLE_SIGNALEMENT}${SIG}`, limite: 2, fenetre: JOUR })))

    limiteur.ip = '203.0.113.4'
    expect((await demander(corps({ preuve: await signer(SIG_AUTRE, COPRO_AUTRE) }))).status).toBe(201)
    expect(messagesEnvoyesQr()).toHaveLength(3)
  })

  it('plafond de 5 demandes par copropriété sur 24 heures : la sixième → 429 plafond_devis, rien envoyé ; une autre copropriété n’est pas touchée', async () => {
    // Cinq autres signalements de la même copropriété, chacun depuis une autre adresse IP.
    const signalements = Array.from({ length: 6 }, (_, i) => `5f000000-0000-4000-8000-0000000001${String(i).padStart(2, '0')}`)
    baseQr.table('signalements_qr').push(...signalements.map((id) => ({ id, copropriete_id: COPRO })))
    for (const [i, id] of signalements.slice(0, 5).entries()) {
      limiteur.ip = `203.0.113.${10 + i}`
      expect((await demander(corps({ preuve: await signer(id, COPRO) }))).status, `demande ${i + 1}`).toBe(201)
    }
    limiteur.ip = '203.0.113.20'
    const res = await demander(corps({ preuve: await signer(signalements[5], COPRO) }))
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ error: 'plafond_devis' })
    expect(messagesEnvoyesQr()).toHaveLength(5)
    expect(appelsDe(CLE_COPRO)).toEqual(Array.from({ length: 6 }, () => ({ cle: `${CLE_COPRO}${COPRO}`, limite: 5, fenetre: JOUR })))
    // Refusée par le plafond de la copropriété : le plafond global n'est pas entamé.
    expect(appelsDe(CLE_GLOBALE)).toHaveLength(5)
    expect(simulQr.logger.warn).toHaveBeenCalledWith(expect.stringContaining('copropriété'), { copropriete: COPRO })

    limiteur.ip = '203.0.113.21'
    expect((await demander(corps({ preuve: await signer(SIG_AUTRE, COPRO_AUTRE) }))).status).toBe(201)
    expect(messagesEnvoyesQr()).toHaveLength(6)
  })

  it('plafond global de 50 demandes sur 24 heures : la cinquante et unième → 429 plafond_devis, rien envoyé', async () => {
    expect((await demander()).status).toBe(201)
    expect(appelsDe(CLE_GLOBALE)).toEqual([{ cle: CLE_GLOBALE, limite: 50, fenetre: JOUR }])
    limiteur.comptes.set(CLE_GLOBALE, 50)
    limiteur.ip = '203.0.113.30'
    const res = await demander(corps({ preuve: await signer(SIG_AUTRE, COPRO_AUTRE) }))
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ error: 'plafond_devis' })
    expect(messagesEnvoyesQr()).toHaveLength(1)
    expect(simulQr.logger.warn).toHaveBeenCalledWith(expect.stringContaining('plafond global'))
  })

  it('ordre des plafonds : signalement, copropriété, puis global ; un refus n’entame pas les suivants ; une preuve refusée n’en entame aucun', async () => {
    expect((await demander()).status).toBe(201)
    expect(limiteur.appels.map((a) => a.cle)).toEqual([`${CLE_IP}203.0.113.7`, `${CLE_SIGNALEMENT}${SIG}`, `${CLE_COPRO}${COPRO}`, CLE_GLOBALE])

    limiteur.appels = []
    limiteur.comptes.set(`${CLE_SIGNALEMENT}${SIG}`, 2)
    expect((await demander()).status).toBe(429)
    expect(limiteur.appels.map((a) => a.cle)).toEqual([`${CLE_IP}203.0.113.7`, `${CLE_SIGNALEMENT}${SIG}`])

    limiteur.appels = []
    expect((await demander(corps({ preuve: 'pas-une-preuve' }))).status).toBe(403)
    expect(limiteur.appels.map((a) => a.cle)).toEqual([`${CLE_IP}203.0.113.7`])
  })

  it('adresse IPv6 : la limite par adresse IP porte sur son préfixe /64 (une autre adresse du même /64 la partage)', async () => {
    limiteur.ip = '2001:db8:aaaa:bbbb:1:2:3:4'
    await demander()
    limiteur.ip = '2001:0DB8:AAAA:BBBB:ffff::1'
    await demander(corps({ preuve: await signer(SIG_AUTRE, COPRO_AUTRE) }))
    expect(appelsDe(CLE_IP).map((a) => a.cle)).toEqual(Array.from({ length: 2 }, () => `${CLE_IP}2001:db8:aaaa:bbbb::/64`))
  })

  it('quatrième demande de la même adresse IP dans l’heure → 429, avant toute lecture de la base ou du plafond du signalement', async () => {
    const preuveAutre = await signer(SIG_AUTRE, COPRO_AUTRE)
    for (const p of [preuve, preuveAutre, preuve]) expect((await demander(corps({ preuve: p }))).status).toBe(201)
    const lectures = baseQr.etat.lectures.length
    const plafondsSignalement = appelsDe(CLE_SIGNALEMENT).length

    const res = await demander(corps({ preuve: preuveAutre }))
    expect(res.status).toBe(429)
    expect(messagesEnvoyesQr()).toHaveLength(3)
    expect(baseQr.etat.lectures).toHaveLength(lectures)
    expect(appelsDe(CLE_SIGNALEMENT)).toHaveLength(plafondsSignalement)
    expect(appelsDe(CLE_IP)).toEqual(Array.from({ length: 4 }, () => ({ cle: `${CLE_IP}203.0.113.7`, limite: 3, fenetre: HEURE })))
  })

  it.each([
    ['nom absent', { nom: undefined }],
    ['nom vide', { nom: '   ' }],
    ['nom de 121 caractères', { nom: 'n'.repeat(121) }],
    ['nom sur deux lignes', { nom: 'Résident\nExemple' }],
    ['téléphone absent', { telephone: undefined }],
    ['téléphone de 31 caractères', { telephone: '0'.repeat(31) }],
    ['e-mail invalide', { email: 'pas-une-adresse' }],
    ['e-mail avec un saut de ligne', { email: 'resident@exemple.test\r\nBcc: espion@exemple.test' }],
    ['adresse absente', { adresse: undefined }],
    ['adresse de 301 caractères', { adresse: 'a'.repeat(301) }],
    ['dommages absents', { dommages: undefined }],
    ['dommages de 1 001 caractères', { dommages: 'd'.repeat(1001) }],
    ['caractère de contrôle dans les dommages', { dommages: 'Fuite\u0007' }],
    ['assureur de 121 caractères', { assureur: 'a'.repeat(121) }],
    ['preuve absente', { preuve: undefined }],
    ['champ d’un type inattendu', { nom: 42 }],
  ])('%s → 400 invalide, rien lu ni envoyé', async (_cas, sur) => {
    const res = await demander(corps(sur))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('invalide')
    expect(baseQr.etat.lectures).toEqual([])
    expect(simulQr.lots).toEqual([])
  })

  it('corps non JSON → 400 invalide, rien lu', async () => {
    const res = await POST(new NextRequest(`https://vitfix.io${CHEMIN}`, { method: 'POST', body: 'pas du json' }))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('invalide')
    expect(baseQr.etat.lectures).toEqual([])
  })

  it('corps annoncé trop lourd → 413 trop_lourd sans lecture', async () => {
    const res = await POST(new NextRequest(`https://vitfix.io${CHEMIN}`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'content-length': String(20 * 1024) }, body: JSON.stringify(corps()),
    }))
    expect(res.status).toBe(413)
    expect(await res.json()).toEqual({ error: 'trop_lourd' })
    expect(baseQr.etat.lectures).toEqual([])
    expect(simulQr.lots).toEqual([])
  })

  it('corps envoyé par morceaux, sans Content-Length, au-delà de 16 Kio → 413 trop_lourd sans lecture ni envoi ; lecture arrêtée', async () => {
    const { requete, morceauxTires } = requeteParMorceaux(JSON.stringify(corps({ dommages: 'x'.repeat(1024 * 1024) })))
    const res = await POST(requete)
    expect(res.status).toBe(413)
    expect(await res.json()).toEqual({ error: 'trop_lourd' })
    expect(baseQr.etat.lectures).toEqual([])
    expect(simulQr.lots).toEqual([])
    expect(appelsDe(CLE_SIGNALEMENT)).toEqual([])
    // 65 morceaux de 16 Kio envoyés : la lecture s'arrête au deuxième (16 Kio dépassés), à un morceau d'avance près.
    expect(morceauxTires()).toBeLessThanOrEqual(4)
  })

  it('corps valable envoyé par morceaux, sans Content-Length → 201, un envoi', async () => {
    const { requete } = requeteParMorceaux(JSON.stringify(corps()))
    const res = await POST(requete)
    expect(res.status).toBe(201)
    expect(messagesEnvoyesQr()).toHaveLength(1)
  })
})

describe('POST …/constat/devis : envoi refusé, base en panne ou incomplète', () => {
  it('envoi refusé par le service d’e-mail → 502 envoi_impossible ; journal sans donnée du résident', async () => {
    simulQr.resultatsLots = [{ sent: 0, failed: 1, errors: [`refus pour ${EMAIL}`] }]
    const res = await demander()
    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({ error: 'envoi_impossible' })
    expect(simulQr.logger.error.mock.calls.some((c) => String(c[0]).includes('demande de devis'))).toBe(true)
    const journal = texteJournalServeurQr()
    for (const donnee of DONNEES_RESIDENT) expect(journal).not.toContain(donnee)
  })

  it('demande envoyée : rien au journal qui nomme le résident', async () => {
    expect((await demander()).status).toBe(201)
    const journal = texteJournalServeurQr()
    for (const donnee of DONNEES_RESIDENT) expect(journal).not.toContain(donnee)
  })

  it.each([
    ['lecture du signalement', 'signalements_qr'],
    ['lecture de la copropriété', 'signalements_qr_coproprietes'],
    ['lecture du réglage', 'signalements_qr_cabinets'],
  ])('autre erreur de la base (%s) → 500 serveur, code seul au journal, rien envoyé', async (_cas, table) => {
    baseQr.etat.erreursPonctuelles[table] = { code: 'XX000', message: `panne simulée : ${EMAIL}` }
    const res = await demander()
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'serveur' })
    expect(simulQr.lots).toEqual([])
    expect(simulQr.logger.error.mock.calls.some((c) => (c[1] as { code?: string } | undefined)?.code === 'XX000')).toBe(true)
    expect(texteJournalServeurQr()).not.toMatch(/panne simulée|resident@exemple/)
  })

  it('colonnes du constat absentes (migration du 07/12/2026) → 403 preuve_invalide, repli journalisé une fois, rien envoyé', async () => {
    baseQr.etat.colonnesAbsentes.signalements_qr_cabinets = ['constat_dde_active_le', 'constat_dde_logo_le', 'constat_dde_adresse']
    for (let i = 0; i < 2; i += 1) {
      limiteur.ip = `203.0.113.${10 + i}`
      const res = await demander()
      expect(res.status).toBe(403)
      expect(await res.json()).toEqual({ error: 'preuve_invalide' })
    }
    expect(simulQr.lots).toEqual([])
    const replis = simulQr.logger.warn.mock.calls.filter((c) => String(c[0]).includes('migration du 07/12/2026 absente'))
    expect(replis).toHaveLength(1)
    expect(replis[0][1]).toEqual({ migration: MIGRATION_CONSTAT_DDE_QR, code: '42703' })
  })
})

describe('POST …/constat/devis : saisie, preuve et cache (vague de correction du lot 1)', () => {
  const INVISIBLE = /[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff\u00ad\u3164]/
  const PRIVE = 'private, no-store'

  it('caractères invisibles retirés de tous les champs : ni dans l’objet ni dans le corps de l’e-mail', async () => {
    const res = await demander(corps({
      nom: 'Rési\u202edent\u200b Exemple', telephone: '06\u200b 00 00 00 00', adresse: '12 rue Fictive,\u2066 75000 Pa\u202eris\u2069',
      dommages: 'Plafond de la cuisine\u200d taché\ufeff.', assureur: 'Assurance\u00ad Exemple', contrat: 'CT-\u200b0042',
    }))
    expect(res.status).toBe(201)
    const [message] = messagesEnvoyesQr()
    expect(message.subject).toBe('Demande de devis – dégât des eaux – Paris')
    expect(message.subject).not.toMatch(INVISIBLE)
    expect(message.html).not.toMatch(INVISIBLE)
    for (const valeur of [NOM, TEL, '12 rue Fictive, 75000 Paris', DOMMAGES, ASSUREUR]) expect(message.html).toContain(valeur)
  })

  it.each([
    ['nom', { nom: '\u200b\u202e' }],
    ['téléphone', { telephone: ' \ufeff ' }],
    ['adresse', { adresse: '\u200b\u202e' }],
    ['dommages', { dommages: '\u2066\u2069' }],
  ])('champ obligatoire fait de ces seuls caractères (%s) → 400 invalide, rien lu ni envoyé', async (_cas, sur) => {
    const res = await demander(corps(sur))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('invalide')
    expect(baseQr.etat.lectures).toEqual([])
    expect(simulQr.lots).toEqual([])
  })

  it('champ facultatif fait de ces seuls caractères : absent, la demande part', async () => {
    const res = await demander(corps({ assureur: '\u200b' }))
    expect(res.status).toBe(201)
    const [message] = messagesEnvoyesQr()
    expect(message.html).not.toContain('Assureur')
    expect(message.html).not.toContain('N° de contrat')
  })

  it('longueur comptée après le retrait : 120 caractères visibles et un invisible → 201', async () => {
    expect((await demander(corps({ nom: `${'n'.repeat(120)}\u200b` }))).status).toBe(201)
  })

  it('signalement au statut « annulee » → 403 preuve_invalide, rien envoyé, aucun plafond entamé', async () => {
    baseQr.table('signalements_qr')[0].statut = 'annulee'
    const res = await demander()
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'preuve_invalide' })
    expect(simulQr.lots).toEqual([])
    expect(limiteur.appels.map((a) => a.cle)).toEqual([`${CLE_IP}203.0.113.7`])
  })

  it.each(['en_attente', 'en_cours', 'terminee'])('signalement au statut « %s » → 201', async (statut) => {
    baseQr.table('signalements_qr')[0].statut = statut
    expect((await demander()).status).toBe(201)
  })

  const CAS: ReadonlyArray<readonly [string, number, () => Promise<Response>]> = [
    ['demande envoyée', 201, () => demander()],
    ['corps invalide', 400, () => demander(corps({ nom: '' }))],
    ['preuve invalide', 403, () => demander(corps({ preuve: 'pas-une-preuve' }))],
    ['corps trop lourd', 413, () => POST(new NextRequest(`https://vitfix.io${CHEMIN}`, {
      method: 'POST', headers: { 'content-length': String(17 * 1024) }, body: '{}',
    }))],
    ['limite par adresse IP', 429, () => { limiteur.comptes.set(`${CLE_IP}203.0.113.7`, 3); return demander() }],
    ['plafond du signalement', 429, () => { limiteur.comptes.set(`${CLE_SIGNALEMENT}${SIG}`, 2); return demander() }],
    ['plafond global', 429, () => { limiteur.comptes.set(CLE_GLOBALE, 50); return demander() }],
    ['base en panne', 500, () => { baseQr.etat.erreursPonctuelles.signalements_qr = { code: 'XX000', message: 'panne simulée' }; return demander() }],
    ['envoi refusé', 502, () => { simulQr.resultatsLots = [{ sent: 0, failed: 1, errors: ['refus simulé'] }]; return demander() }],
  ]

  it.each(CAS)('aucune réponse en cache — %s (%i) : Cache-Control private, no-store', async (_cas, statut, appeler) => {
    const res = await appeler()
    expect(res.status).toBe(statut)
    expect(res.headers.get('Cache-Control')).toBe(PRIVE)
  })
})

describe('POST …/constat/devis : plafond global après l’envoi, alertes, stockage partagé des débits (tour 2 du lot 1)', () => {
  const REFUS_ENVOI = { sent: 0, failed: 1, errors: ['refus simulé'] }
  const alerte = (plafond: string) => [
    `Vitfix Signal, constat : plafond atteint (${plafond})`, { level: 'warning', tags: { module: 'vitfixsignal-constat', plafond } },
  ]

  it('plafond global : lu avant l’envoi, décompté une fois l’e-mail parti', async () => {
    expect((await demander()).status).toBe(201)
    expect(limiteur.lectures).toEqual([CLE_GLOBALE])
    expect(limiteur.appels.at(-1)).toEqual({ cle: CLE_GLOBALE, limite: 50, fenetre: JOUR })
    expect(limiteur.comptes.get(CLE_GLOBALE)).toBe(1)
  })

  it('envoi refusé → 502 : le plafond global, lu, n’est pas entamé', async () => {
    simulQr.resultatsLots = [{ ...REFUS_ENVOI }]
    expect((await demander()).status).toBe(502)
    expect(limiteur.lectures).toEqual([CLE_GLOBALE])
    expect(appelsDe(CLE_GLOBALE)).toEqual([])
    expect(limiteur.comptes.has(CLE_GLOBALE)).toBe(false)
  })

  it('plafond global atteint → 429 : lu, jamais décompté ; aucun envoi', async () => {
    limiteur.comptes.set(CLE_GLOBALE, 50)
    expect((await demander()).status).toBe(429)
    expect(limiteur.lectures).toEqual([CLE_GLOBALE])
    expect(appelsDe(CLE_GLOBALE)).toEqual([])
    expect(limiteur.comptes.get(CLE_GLOBALE)).toBe(50)
    expect(simulQr.lots).toEqual([])
  })

  it('décompte impossible après l’envoi (limiteur en panne) → 201 quand même : l’e-mail est parti ; avertissement au journal', async () => {
    limiteur.panne = CLE_GLOBALE
    const res = await demander()
    expect(res.status).toBe(201)
    expect(messagesEnvoyesQr()).toHaveLength(1)
    expect(simulQr.logger.warn).toHaveBeenCalledWith(expect.stringContaining('décompte'), { exception: 'Error' })
  })

  it('plafond de la copropriété atteint → avertissement à Sentry : le nom du plafond, aucun identifiant', async () => {
    limiteur.comptes.set(`${CLE_COPRO}${COPRO}`, 5)
    expect((await demander()).status).toBe(429)
    expect(alertes()).toEqual([alerte('devis_copropriete')])
    const texte = JSON.stringify(alertes())
    for (const identifiant of [COPRO, SIG, CAB, '203.0.113.7', ...DONNEES_RESIDENT]) expect(texte).not.toContain(identifiant)
  })

  it('plafond global atteint → avertissement à Sentry (devis_service)', async () => {
    limiteur.comptes.set(CLE_GLOBALE, 50)
    expect((await demander()).status).toBe(429)
    expect(alertes()).toEqual([alerte('devis_service')])
  })

  it('même plafond atteint plusieurs fois de suite : une seule alerte', async () => {
    limiteur.comptes.set(CLE_GLOBALE, 50)
    for (let i = 0; i < 3; i += 1) {
      limiteur.ip = `203.0.113.${40 + i}`
      expect((await demander()).status).toBe(429)
    }
    expect(alertes()).toHaveLength(1)
  })

  it('limite du signalement ou de l’adresse IP, envoi réussi ou refusé : aucune alerte', async () => {
    expect((await demander()).status).toBe(201)
    simulQr.resultatsLots = [{ ...REFUS_ENVOI }]
    expect((await demander()).status).toBe(502)
    expect((await demander()).status).toBe(429) // signalement : 2 par jour
    limiteur.comptes.set(`${CLE_IP}203.0.113.7`, 3)
    expect((await demander()).status).toBe(429)
    expect(alertes()).toEqual([])
  })

  /** Worker de production : NODE_ENV production, variables du stockage partagé des débits telles que données. */
  const enProduction = (adresse: string, jeton: string) => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('UPSTASH_REDIS_REST_URL', adresse)
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', jeton)
  }
  const ADRESSE_STOCKAGE = 'https://stockage.exemple.test'
  const JETON_STOCKAGE = 'jeton-fictif'

  it.each([
    ['aucune variable', '', ''],
    ['adresse seule', ADRESSE_STOCKAGE, ''],
    ['jeton seul', '', JETON_STOCKAGE],
  ])('production, stockage partagé des débits absent (%s) → 503 indisponible ; rien lu, compté ni envoyé', async (_cas, adresse, jeton) => {
    enProduction(adresse, jeton)
    baseQr.etat.lectures = []
    const res = await demander()
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'indisponible' })
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(limiteur.appels).toEqual([])
    expect(limiteur.lectures).toEqual([])
    expect(baseQr.etat.lectures).toEqual([])
    expect(simulQr.lots).toEqual([])
    expect(simulQr.logger.error).toHaveBeenCalledWith(expect.stringContaining('stockage partagé des débits'))
    const journal = texteJournalServeurQr()
    for (const donnee of [...DONNEES_RESIDENT, ADRESSE_STOCKAGE, JETON_STOCKAGE]) expect(journal).not.toContain(donnee)
  })

  it('production, stockage absent : l’erreur n’est écrite qu’une fois au journal', async () => {
    enProduction('', '')
    for (let i = 0; i < 3; i += 1) expect((await demander()).status).toBe(503)
    expect(simulQr.logger.error.mock.calls.filter((c) => String(c[0]).includes('stockage partagé des débits'))).toHaveLength(1)
  })

  it('production, stockage partagé configuré → 201', async () => {
    enProduction(ADRESSE_STOCKAGE, JETON_STOCKAGE)
    expect((await demander()).status).toBe(201)
    expect(messagesEnvoyesQr()).toHaveLength(1)
  })

  it('hors production, sans stockage partagé → 201 : rien ne change', async () => {
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '')
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '')
    expect((await demander()).status).toBe(201)
    expect(simulQr.logger.error).not.toHaveBeenCalled()
  })
})

// Revue finale de la branche (I2, décision 70 du coordinateur) : tant que la demande de devis n'est pas décidée, elle
// est éteinte pour tout le service. Ce n'est pas un réglage de cabinet.
describe('POST …/constat/devis : interrupteur du service (VITFIXSIGNAL_DEVIS_ACTIF)', () => {
  /** Rien n'a été lu, compté ni envoyé. */
  const rienFait = () => {
    expect(limiteur.appels).toEqual([])
    expect(limiteur.lectures).toEqual([])
    expect(baseQr.etat.lectures).toEqual([])
    expect(baseQr.etat.ecritures).toEqual([])
    expect(simulQr.lots).toEqual([])
    expect(simulQr.emailsSimples).toEqual([])
  }

  it('le nom de la variable ; seule la valeur exacte « 1 » allume le devis', () => {
    expect(VARIABLE_DEVIS_CONSTAT_QR).toBe('VITFIXSIGNAL_DEVIS_ACTIF')
    expect(devisConstatActifQr({ VITFIXSIGNAL_DEVIS_ACTIF: '1' })).toBe(true)
    for (const valeur of [undefined, '', '0', 'true', 'oui', 'on', '01', '1 ', ' 1', '1\n', '11', 'TRUE']) {
      expect(devisConstatActifQr({ VITFIXSIGNAL_DEVIS_ACTIF: valeur })).toBe(false)
    }
    expect(devisConstatActifQr({})).toBe(false)
  })

  it('variable absente → 404 sans corps ni détail, jamais en cache ; rien lu, compté ni envoyé', async () => {
    vi.stubEnv('VITFIXSIGNAL_DEVIS_ACTIF', '')
    baseQr.etat.lectures = []
    const res = await demander()
    expect(res.status).toBe(404)
    expect(await res.text()).toBe('')
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    rienFait()
    // Ni journal (une route absente n'en écrit pas), ni donnée du résident.
    expect(simulQr.logger.error).not.toHaveBeenCalled()
    expect(simulQr.logger.warn).not.toHaveBeenCalled()
    const journal = texteJournalServeurQr()
    for (const donnee of DONNEES_RESIDENT) expect(journal).not.toContain(donnee)
  })

  it.each(['0', 'true', 'oui', '1 ', ' 1', '01'])('valeur « %s » → 404 : le devis reste éteint', async (valeur) => {
    vi.stubEnv('VITFIXSIGNAL_DEVIS_ACTIF', valeur)
    baseQr.etat.lectures = []
    expect((await demander()).status).toBe(404)
    rienFait()
  })

  it('éteint : le corps n’est pas lu (envoi par morceaux, corps intact), même au-delà de 16 Kio', async () => {
    vi.stubEnv('VITFIXSIGNAL_DEVIS_ACTIF', '')
    const { requete, morceauxTires } = requeteParMorceaux(JSON.stringify(corps({ dommages: 'x'.repeat(64 * 1024) })))
    const res = await POST(requete)
    expect(res.status).toBe(404)
    expect(await res.text()).toBe('')
    // Le flux prépare de lui-même un morceau d'avance à sa création ; la route n'en demande aucun (5 morceaux à lire).
    expect(requete.bodyUsed).toBe(false)
    expect(morceauxTires()).toBeLessThanOrEqual(1)
    rienFait()
  })

  it('éteint, en production sans stockage partagé des débits : 404 quand même, pas 503 (rien ne distingue la route d’une route absente)', async () => {
    vi.stubEnv('VITFIXSIGNAL_DEVIS_ACTIF', '')
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '')
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '')
    baseQr.etat.lectures = []
    const res = await demander()
    expect(res.status).toBe(404)
    expect(simulQr.logger.error).not.toHaveBeenCalled()
    rienFait()
  })

  it('la variable est lue à chaque requête : éteinte puis allumée sans recharger la route → 404 puis 201', async () => {
    vi.stubEnv('VITFIXSIGNAL_DEVIS_ACTIF', '')
    expect((await demander()).status).toBe(404)
    vi.stubEnv('VITFIXSIGNAL_DEVIS_ACTIF', '1')
    const res = await demander()
    expect(res.status).toBe(201)
    expect(await res.json()).toEqual({ ok: true })
    expect(messagesEnvoyesQr()).toHaveLength(1)
  })
})
